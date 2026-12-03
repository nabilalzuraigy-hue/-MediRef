import {
  getGenerativeModel,
  Schema,
  ThinkingLevel,
  type Part,
} from 'firebase/ai';
import { ai, auth } from '../firebase';
import { ApprovedSources } from './validator';
import type { ExamItem, GuidelineUpdate } from '../types/medical';

const FREE_MODEL = 'gemini-4-hydrogen';

const examItemSchema = Schema.object({
  properties: {
    nameAr: Schema.string({
      description: 'اسم التحليل أو الفحص بالعربي البسيط (مع الاختصار الطبي إن لزم)',
    }),
    resultValue: Schema.string({
      description: 'النتيجة المقروءة من الصورة مع الوحدة',
    }),
    normalRange: Schema.string({
      description: 'القيمة الطبيعية المرجعية المعتمدة (Mayo / ADA / AHA / ACR)',
    }),
    status: Schema.enumString({
      enum: ['مرتفعة', 'منخفضة', 'طبيعية'],
      description: 'هل النتيجة مرتفعة أم منخفضة أم طبيعية',
    }),
    explanation: Schema.string({
      description: 'شرح بسيط جداً باللغة العربية في سطرين فقط بدون أي أسئلة تعليمية',
    }),
    isCritical: Schema.boolean({
      description: 'true فقط إذا كانت القيمة حرجة وخطيرة وتستدعي تدخلاً عاجلاً',
    }),
  },
});

const examResponseSchema = Schema.object({
  properties: {
    criticalFlag: Schema.boolean({
      description: 'true فقط إذا احتوى الفحص على أي قيمة أو علامة حرجة وخطيرة',
    }),
    criticalAlert: Schema.string({
      description: 'تنبيه أحمر مختصر باللغة العربية إذا كانت هناك قيمة حرجة وخطيرة، وإلا نص فارغ',
    }),
    items: Schema.array({
      items: examItemSchema,
      description: 'قائمة التحاليل أو الملاحظات المستخرجة من الصور',
    }),
    summaryText: Schema.string({
      description: 'ملخص عربي مبسط للقراءة المرجعية مع ذكر المصادر المعتمدة وسنتها فقط، وبدون أي أسئلة تعليمية',
    }),
  },
});

const caseResponseSchema = Schema.object({
  properties: {
    criticalFlag: Schema.boolean({
      description: 'true فقط عند وجود علامات خطر أو قيم حرجة تستدعي طوارئ فورية',
    }),
    criticalAlert: Schema.string({
      description: 'تنبيه طوارئ عربي مختصر إذا وجدت علامة خطر، وإلا نص فارغ',
    }),
    reportText: Schema.string({
      description: 'النص السريري المرجعي المرتب: 1.ملخص 2.التحاليل مع Mayo 3.احتمالات 4.أدوية بدون جرعة 5.تحاليل إضافية 6.متى طوارئ 7.المصادر بسنتها. بدون أي أسئلة تعليمية.',
    }),
  },
});

const weeklyUpdatesSchema = Schema.array({
  items: Schema.object({
    properties: {
      title: Schema.string(),
      category: Schema.string(),
      summary: Schema.string({
        description: 'ملخص عربي واضح في 3 أسطر فقط لكل خبر بدون أي أسئلة تعليمية',
      }),
      oldValue: Schema.string(),
      newValue: Schema.string(),
      source: Schema.string(),
      sourceUrl: Schema.string(),
      date: Schema.string(),
      labName: Schema.string(),
    },
    optionalProperties: ['oldValue', 'newValue', 'sourceUrl', 'labName'],
  }),
});

function sanitizeHttpUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function normalizeStatus(raw: unknown): 'مرتفعة' | 'منخفضة' | 'طبيعية' {
  const s = String(raw || '').trim();
  if (s.includes('مرتفع') || s.toLowerCase().includes('high')) return 'مرتفعة';
  if (s.includes('منخفض') || s.toLowerCase().includes('low')) return 'منخفضة';
  return 'طبيعية';
}

function parseJsonSafe<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const startObj = trimmed.indexOf('{');
    const startArr = trimmed.indexOf('[');
    const useArr = startArr !== -1 && (startObj === -1 || startArr < startObj);
    const start = useArr ? startArr : startObj;
    const end = useArr ? trimmed.lastIndexOf(']') : trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function ensureFirebaseAIReady(): string | null {
  if (!ai) {
    return 'خدمة Firebase AI Logic غير مهيأة.';
  }
  if (!auth?.currentUser) {
    return 'يرجى تسجيل الدخول بحساب Google أولا لاستخدام ميزات الذكاء الطبي.';
  }
  return null;
}

export const FirebaseAIService = {
  async analyzeCase(params: {
    age: string;
    sex: string;
    symptoms: string;
    labs: string;
    bp: string;
    onStatus?: (msg: string, level: 'MEDIUM' | 'HIGH') => void;
  }): Promise<{
    text?: string;
    criticalFlag?: boolean;
    criticalAlert?: string;
    thinkingLevelUsed?: 'MEDIUM' | 'HIGH';
    error?: string;
  }> {
    const authErr = ensureFirebaseAIReady();
    if (authErr || !ai) return { error: authErr || 'تعذر تهيئة Firebase AI Logic' };

    if (!params.symptoms.trim() && !params.labs.trim() && !params.bp.trim()) {
      return { error: 'يرجى إدخال الأعراض أو التحاليل أو الضغط على الأقل للتحليل المرجعي.' };
    }

    const prompt = `أنت مساعد طبي مرجعي في MediRef AR. قواعد صارمة لا تتجاوزها أبداً:
1. لا تستخدم إلا مصادر معتمدة: AHA - ACC - ADA 2026 - KDIGO 2024 - Mayo - Cleveland - WHO - GINA 2026 - GOLD 2026 - ACR - FDA - EMA - ESC.
2. أي معلومة بدون مصدر + سنة = لا تذكرها. قل: "لم أجد مصدرا رسميا - راجع الطبيب".
3. أي معلومة عمرها أكثر من 12 شهر أو تغيرت = اكتب في أول سطر: "قديم - تحقق - آخر مراجعة: [التاريخ] - القديم: [X] - الجديد: [Y]".
4. إذا دواء تغير تحذيره (Aspirin ليس للوقاية فوق 60 - Omeprazole يقلل Clopidogrel - Ciprofloxacin قد يقطع الأوتار - Ibuprofen خطر قلب وكلى) = اكتب "تحذير جديد" في أول سطر.
5. ليس تشخيصا نهائيا واحدا أبدا. قل: "احتمالات - راجع الطبيب للتأكيد".
6. ليس دواء بجرعة لشخص محدد أبدا. قل: "الجرعة يحددها الطبيب حسب الوزن والكلى والكبد والحساسية".
7. ليس تقريرا رسميا للأشعة. قل: "قراءة مرجعية - التقرير الرسمي للطبيب المختص فقط".
8. إذا فيه علامة خطر (ألم صدر + تعرق + ضيق نفس - SpO2 أقل من 90 - K أكثر من 5.5 - سكر أقل من 70 أو أكثر من 300 مع أعراض - نزيف - تشنج - حرارة أكثر من 39 مع طفل) = ابدأ بـ "تحويل عاجل - طوارئ فورا".
9. إذا لم تعرف، قل "لا أعرف" ولا تخمن.
10. التزم بقواعد العربية الفصحى ("ليس" قبل الاسم والصفة و"لا" قبل الفعل المضارع)، ولا تستخدم كلمة "مو" أبدا.
11. ممنوع منعاً باتاً توليد أي أسئلة تعليمية أو أسئلة اختبار للطبيب أو للمريض.

الحالة (مجهولة الهوية تماماً): العمر: ${params.age || 'غير محدد'}, الجنس: ${params.sex || 'غير محدد'}, الأعراض: ${params.symptoms || 'غير محددة'}, التحاليل: ${params.labs || 'غير مدخلة'}, الضغط: ${params.bp || 'غير مدخل'}.`;

    try {
      params.onStatus?.(
        'جاري تحليل الحالة عبر Firebase AI Logic بمستوى التفكير المتوازن (Medium)...',
        'MEDIUM'
      );

      const mediumModel = getGenerativeModel(ai, {
        model: FREE_MODEL,
        generationConfig: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: caseResponseSchema,
        },
      });

      const mediumResult = await mediumModel.generateContent(prompt);
      const mediumText = mediumResult.response.text();
      const mediumParsed = parseJsonSafe(mediumText, {
        criticalFlag: false,
        criticalAlert: '',
        reportText: mediumText || 'لا يوجد رد - راجع الطبيب',
      });

      let finalParsed = mediumParsed;
      let thinkingLevelUsed: 'MEDIUM' | 'HIGH' = 'MEDIUM';

      if (mediumParsed.criticalFlag) {
        params.onStatus?.(
          '⚠️ تم رصد مؤشرات حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التحليل المعمّق (High)...',
          'HIGH'
        );

        const highModel = getGenerativeModel(ai, {
          model: FREE_MODEL,
          generationConfig: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: caseResponseSchema,
          },
        });

        const highResult = await highModel.generateContent(
          `${prompt}\n\nتوجد مؤشرات حرجة محتملة (${mediumParsed.criticalAlert}). دقّق التحليل بعمق أعلى واذكر علامات الخطر بوضوح بدون أي أسئلة تعليمية.`
        );
        finalParsed = parseJsonSafe(highResult.response.text(), mediumParsed);
        thinkingLevelUsed = 'HIGH';
      }

      return {
        text: finalParsed.reportText || 'لا يوجد رد - راجع الطبيب',
        criticalFlag: Boolean(finalParsed.criticalFlag),
        criticalAlert: (finalParsed.criticalAlert || '').trim().slice(0, 1000),
        thinkingLevelUsed,
      };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة Firebase AI Logic';
      return {
        error: `خطأ من خدمة الذكاء: ${message} - لا تعتمد على نتيجة غير مكتملة`,
      };
    }
  },

  async analyzeMedicalExamBatch(params: {
    images: Array<{ imageBase64: string; mimeType: string }>;
    imageType: string;
    onStatus?: (msg: string, level: 'MEDIUM' | 'HIGH') => void;
  }): Promise<{
    data?: {
      criticalFlag: boolean;
      criticalAlert: string;
      items: ExamItem[];
      summaryText: string;
      thinkingLevelUsed: 'MEDIUM' | 'HIGH';
      filesCount: number;
    };
    error?: string;
  }> {
    const authErr = ensureFirebaseAIReady();
    if (authErr || !ai) return { error: authErr || 'تعذر تهيئة Firebase AI Logic' };

    if (params.images.length === 0) {
      return { error: 'يرجى اختيار صورة أو ملف PDF للفحص أولا.' };
    }
    if (params.images.length > 5) {
      return {
        error: 'الحد الأقصى للفحص الواحد هو 5 صور أو 5 صفحات PDF لنفس المريض في نفس اليوم.',
      };
    }

    const imageParts: Part[] = params.images.map((img) => ({
      type: 'inlineData' as const,
      inlineData: {
        mimeType: img.mimeType || 'image/jpeg',
        data: img.imageBase64,
      },
    }));

    const baseInstruction = `أنت مساعد طبي مرجعي لقراءة وترجمة الفحوصات في MediRef AR.
القواعد الصارمة:
1. المراجع المعتمدة فقط: Mayo Clinic, ADA 2026, AHA 2026, KDIGO 2024, ACR, WHO, FDA, EMA, ESC, GINA 2026, GOLD 2026.
2. اقرأ جميع الصفحات/الصور المرفوعة (${imageParts.length} ملف/صفحة) كفحص واحد وترجم النتائج إلى العربية الفصحى البسيطة.
3. لكل تحليل/نتيجة اذكر بدقة:
   - اسم التحليل بالعربي (nameAr)
   - النتيجة كما في الصورة (resultValue)
   - القيمة الطبيعية المرجعية (normalRange)
   - هل النتيجة: مرتفعة أم منخفضة أم طبيعية (status)
   - شرح بسيط جداً في سطرين فقط (explanation)
   - هل القيمة حرجة وخطيرة (isCritical)
4. إذا كانت هناك أي قيمة حرجة أو علامة خطر تستدعي طوارئ أو تدخل عاجل، ضع criticalFlag = true واكتب تنبيهاً أحمر واضحاً في criticalAlert.
5. لا تذكر اسم المريض أو أي بيانات شخصية حتى لو ظهر جزء منها، فالفحص مجهول الهوية.
6. ليس تشخيصاً نهائياً واحداً، وليس تقريراً رسمياً للأشعة (التقرير الرسمي للطبيب المختص فقط)، ولا توصف جرعة دواء لفرد محدد.
7. التزم بقواعد العربية ("ليس" قبل الاسم والصفة و"لا" قبل الفعل المضارع) ولا تستخدم كلمة "مو" أبداً.
8. ممنوع منعاً باتاً توليد أي أسئلة تعليمية أو أسئلة اختبار أو أسئلة متابعة للطبيب أو المريض.
نوع الفحص: ${params.imageType}.`;

    try {
      params.onStatus?.(
        'جاري قراءة الفحص عبر Firebase AI Logic بمستوى التفكير المتوازن (Medium)...',
        'MEDIUM'
      );

      const mediumModel = getGenerativeModel(ai, {
        model: FREE_MODEL,
        generationConfig: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: examResponseSchema,
        },
      });

      const mediumResult = await mediumModel.generateContent([
        { type: 'text', text: baseInstruction },
        ...imageParts,
      ]);

      const mediumRawText = mediumResult.response.text();
      const mediumParsed = parseJsonSafe(mediumRawText, {
        criticalFlag: false,
        criticalAlert: '',
        items: [] as Array<Record<string, unknown>>,
        summaryText: mediumRawText || 'لا يوجد رد',
      });

      let finalParsed = mediumParsed;
      let thinkingLevelUsed: 'MEDIUM' | 'HIGH' = 'MEDIUM';

      const hasCriticalItem =
        Boolean(mediumParsed.criticalFlag) ||
        (Array.isArray(mediumParsed.items) &&
          mediumParsed.items.some((it) => Boolean(it?.isCritical)));

      if (hasCriticalItem) {
        params.onStatus?.(
          '⚠️ توجد قيم حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التحليل العميق (High)...',
          'HIGH'
        );

        const highModel = getGenerativeModel(ai, {
          model: FREE_MODEL,
          generationConfig: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: examResponseSchema,
          },
        });

        const highResult = await highModel.generateContent([
          {
            type: 'text',
            text: `${baseInstruction}\n\nتنبيه: أظهر الفحص الأولي قيماً حرجة وخطيرة (${mediumParsed.criticalAlert || 'قيم خطيرة'}). أعد التدقيق المعمق لجميع الأرقام والصور للتأكد من الدقة، وصغ التنبيه الأحمر بوضوح تام، بدون أي أسئلة تعليمية.`,
          },
          ...imageParts,
        ]);

        finalParsed = parseJsonSafe(highResult.response.text(), mediumParsed);
        thinkingLevelUsed = 'HIGH';
      }

      const normalizedItems: ExamItem[] = Array.isArray(finalParsed.items)
        ? finalParsed.items.slice(0, 30).map((it) => ({
            nameAr: String(it?.nameAr || 'فحص').trim().slice(0, 160),
            resultValue: String(it?.resultValue || 'غير واضح').trim().slice(0, 120),
            normalRange: String(it?.normalRange || 'راجع المرجع').trim().slice(0, 160),
            status: normalizeStatus(it?.status),
            explanation: String(it?.explanation || 'قراءة مرجعية فقط.').trim().slice(0, 500),
            isCritical: Boolean(it?.isCritical),
          }))
        : [];

      const finalCritical =
        Boolean(finalParsed.criticalFlag) ||
        normalizedItems.some((it) => it.isCritical);

      return {
        data: {
          criticalFlag: finalCritical,
          criticalAlert:
            String(finalParsed.criticalAlert || '').trim().slice(0, 1000) ||
            (finalCritical
              ? 'تنبيه أحمر: توجد قيم حرجة وخطيرة تستدعي تقييماً طبياً عاجلاً.'
              : ''),
          items: normalizedItems,
          summaryText:
            String(finalParsed.summaryText || 'قراءة مرجعية مكتملة.').trim().slice(0, 15000),
          thinkingLevelUsed,
          filesCount: imageParts.length,
        },
      };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'تعذر تحليل الفحص عبر Firebase AI Logic';
      return { error: `خطأ: ${message}` };
    }
  },

  async fetchWeeklyUpdates(): Promise<{
    updates: GuidelineUpdate[];
    error?: string;
  }> {
    const authErr = ensureFirebaseAIReady();
    if (authErr || !ai) return { updates: [], error: authErr || 'تعذر تهيئة Firebase AI Logic' };

    const today = new Date().toISOString().split('T')[0];
    const prompt = `أنت محرر طبي علمي في MediRef AR.
ابحث في الإنترنت عن أحدث التحديثات الطبية العالمية في آخر 7 أيام فقط (حتى تاريخ ${today}) وتشمل:
- أدوية جديدة معتمدة أو تحذيرات دوائية جديدة
- بروتوكولات علاج جديدة أو قيم مخبرية معدلة
- تحذيرات منظمة الصحة العالمية (WHO)
المصادر المعتمدة فقط: WHO, FDA, EMA, AHA, ACC, ADA 2026, KDIGO 2024, GINA 2026, GOLD 2026, ESC, ACR, Mayo, Cleveland.
التزم بالفصحى البسيطة، ولا تستخدم كلمة "مو" أبداً، وممنوع منعاً باتاً توليد أي أسئلة تعليمية.
ترجم كل خبر للعربي ولخصه في 3 أسطر واضحة في حقل summary.
لا تخترع أي خبر. إذا لم يوجد تحديث رسمي موثوق في آخر 7 أيام أعد مصفوفة فارغة.`;

    try {
      const model = getGenerativeModel(ai, {
        model: FREE_MODEL,
        tools: [{ googleSearch: {} }],
        generationConfig: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: weeklyUpdatesSchema,
        },
      });

      const result = await model.generateContent(prompt);
      const rawText = result.response.text();
      const parsed = parseJsonSafe<Array<Record<string, unknown>>>(rawText, []);

      const updates: GuidelineUpdate[] = Array.isArray(parsed)
        ? parsed
            .filter(
              (item): item is Record<string, unknown> =>
                typeof item === 'object' && item !== null
            )
            .map((e) => {
              const summaryText = String(e.summary || '').trim().slice(0, 1500);
              return {
                title: String(e.title || '').trim().slice(0, 250),
                category: String(e.category || 'تحديث طبي').trim().slice(0, 80),
                whatChanged: summaryText,
                summary: summaryText,
                oldValue: String(e.oldValue || '').trim().slice(0, 300),
                newValue: String(e.newValue || '').trim().slice(0, 300),
                source: String(e.source || '').trim().slice(0, 120),
                sourceUrl: sanitizeHttpUrl(String(e.sourceUrl || '')),
                date: String(e.date || today).trim().slice(0, 30) || today,
                labName: String(e.labName || '').trim().slice(0, 80),
              };
            })
            .filter((u) => u.title && u.source && ApprovedSources.isApproved(u.source))
        : [];

      return { updates };
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'تعذر جلب التحديثات الأسبوعية';
      return { updates: [], error: `خطأ: ${message}` };
    }
  },
};
