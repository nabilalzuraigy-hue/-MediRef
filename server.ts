import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FREE_MODEL = 'gemini-4-hydrogen';

const APPROVED_SOURCES = [
  'AHA',
  'ACC',
  'ADA',
  'KDIGO',
  'MAYO',
  'CLEVELAND',
  'WHO',
  'GINA',
  'GOLD',
  'ACR',
  'FDA',
  'EMA',
  'ESC',
];

function isApprovedSource(source: string): boolean {
  const upper = source.toUpperCase();
  return APPROVED_SOURCES.some((approved) => upper.includes(approved));
}

function sanitizeHttpUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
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

function getGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function cleanString(val: unknown, maxLen = 2000): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const ALLOWED_CORS_ORIGINS = new Set(
  [
    'https://mediref-ar.web.app',
    'https://mediref-ar.firebaseapp.com',
    process.env.ALLOWED_ORIGIN?.trim(),
  ].filter((origin): origin is string => Boolean(origin))
);

function buildGuardedCasePrompt(params: {
  age: string;
  sex: string;
  symptoms: string;
  labs: string;
  bp: string;
}): string {
  return `أنت مساعد طبي مرجعي في MediRef AR. قواعد صارمة لا تتجاوزها أبداً:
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
}

const examItemSchema = {
  type: Type.OBJECT,
  properties: {
    nameAr: {
      type: Type.STRING,
      description: 'اسم التحليل أو الفحص بالعربي البسيط (مع الاختصار الطبي إن لزم)',
    },
    resultValue: {
      type: Type.STRING,
      description: 'النتيجة المقروءة من الصورة مع الوحدة',
    },
    normalRange: {
      type: Type.STRING,
      description: 'القيمة الطبيعية المرجعية المعتمدة (Mayo / ADA / AHA / ACR)',
    },
    status: {
      type: Type.STRING,
      description: 'واحدة من القيم الثلاث فقط: مرتفعة أو منخفضة أو طبيعية',
    },
    explanation: {
      type: Type.STRING,
      description: 'شرح بسيط جداً باللغة العربية في سطرين فقط بدون أي أسئلة تعليمية',
    },
    isCritical: {
      type: Type.BOOLEAN,
      description: 'true فقط إذا كانت النتيجة حرجة وخطيرة وتستدعي تدخلاً عاجلاً',
    },
  },
  required: ['nameAr', 'resultValue', 'normalRange', 'status', 'explanation', 'isCritical'],
};

const examResponseSchema = {
  type: Type.OBJECT,
  properties: {
    criticalFlag: {
      type: Type.BOOLEAN,
      description: 'true فقط إذا احتوى الفحص على أي قيمة أو علامة حرجة وخطيرة',
    },
    criticalAlert: {
      type: Type.STRING,
      description: 'تنبيه أحمر مختصر باللغة العربية إذا كانت هناك قيمة حرجة وخطيرة، وإلا نص فارغ',
    },
    items: {
      type: Type.ARRAY,
      items: examItemSchema,
      description: 'قائمة التحاليل أو الملاحظات المستخرجة من الصور',
    },
    summaryText: {
      type: Type.STRING,
      description: 'ملخص عربي مبسط للقراءة المرجعية مع ذكر المصادر المعتمدة وسنتها فقط، وبدون أي أسئلة تعليمية',
    },
  },
  required: ['criticalFlag', 'criticalAlert', 'items', 'summaryText'],
};

const caseResponseSchema = {
  type: Type.OBJECT,
  properties: {
    criticalFlag: {
      type: Type.BOOLEAN,
      description: 'true فقط عند وجود علامات خطر أو قيم حرجة تستدعي طوارئ فورية',
    },
    criticalAlert: {
      type: Type.STRING,
      description: 'تنبيه طوارئ عربي مختصر إذا وجدت علامة خطر، وإلا نص فارغ',
    },
    reportText: {
      type: Type.STRING,
      description: 'النص السريري المرجعي المرتب: 1.ملخص 2.التحاليل مع Mayo 3.احتمالات 4.أدوية بدون جرعة 5.تحاليل إضافية 6.متى طوارئ 7.المصادر بسنتها. بدون أي أسئلة تعليمية.',
    },
  },
  required: ['criticalFlag', 'criticalAlert', 'reportText'],
};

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
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.post('/api/ai/analyze-case', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(500).json({
        error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى إضافته في إعدادات Secrets.',
      });
      return;
    }

    const age = cleanString(req.body?.age, 40);
    const sex = cleanString(req.body?.sex, 20);
    const symptoms = cleanString(req.body?.symptoms, 3000);
    const labs = cleanString(req.body?.labs, 3000);
    const bp = cleanString(req.body?.bp, 60);

    if (!symptoms && !labs && !bp) {
      res.status(400).json({
        error: 'يرجى إدخال الأعراض أو التحاليل أو الضغط على الأقل للتحليل المرجعي.',
      });
      return;
    }

    const wantsStream = (req.headers.accept || '').includes('application/x-ndjson');
    const prompt = buildGuardedCasePrompt({ age, sex, symptoms, labs, bp });

    if (wantsStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.write(
        JSON.stringify({
          type: 'progress',
          level: 'MEDIUM',
          message: 'جاري تحليل الحالة بمستوى التفكير المتوازن (Medium)...',
        }) + '\n'
      );
    }

    try {
      const mediumResp = await ai.models.generateContent({
        model: FREE_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: caseResponseSchema,
        },
      });

      const mediumParsed = parseJsonSafe(mediumResp.text, {
        criticalFlag: false,
        criticalAlert: '',
        reportText: mediumResp.text || 'لا يوجد رد - راجع الطبيب',
      });

      let finalParsed = mediumParsed;
      let thinkingLevelUsed: 'MEDIUM' | 'HIGH' = 'MEDIUM';

      if (mediumParsed.criticalFlag) {
        if (wantsStream) {
          res.write(
            JSON.stringify({
              type: 'escalated',
              level: 'HIGH',
              message:
                '⚠️ تم رصد مؤشرات حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التحليل المعمّق (High)...',
            }) + '\n'
          );
        }

        const highResp = await ai.models.generateContent({
          model: FREE_MODEL,
          contents: `${prompt}\n\nتوجد مؤشرات حرجة محتملة (${mediumParsed.criticalAlert}). دقّق التحليل بعمق أعلى، واذكر علامات الخطر بوضوح بدون أي أسئلة تعليمية.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: caseResponseSchema,
          },
        });

        finalParsed = parseJsonSafe(highResp.text, mediumParsed);
        thinkingLevelUsed = 'HIGH';
      }

      const payload = {
        text: finalParsed.reportText || 'لا يوجد رد - راجع الطبيب',
        criticalFlag: Boolean(finalParsed.criticalFlag),
        criticalAlert: cleanString(finalParsed.criticalAlert, 1000),
        thinkingLevelUsed,
      };

      if (wantsStream) {
        res.write(JSON.stringify({ type: 'result', data: payload }) + '\n');
        res.end();
      } else {
        res.json(payload);
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة الذكاء الطبي';
      const errMsg = `خطأ من خدمة الذكاء: ${message} - لا تعتمد على نتيجة غير مكتملة`;
      if (wantsStream) {
        res.write(JSON.stringify({ type: 'error', error: errMsg }) + '\n');
        res.end();
      } else {
        res.status(502).json({ error: errMsg });
      }
    }
  });

  app.post('/api/ai/analyze-image', async (req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(500).json({
        error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى إضافته في إعدادات Secrets.',
      });
      return;
    }

    const imageType = cleanString(req.body?.imageType, 120) || 'تحليل دم - Lab';

    // Support 1..5 compressed images or PDF pages in a single exam request
    const rawImages: Array<{ imageBase64?: unknown; mimeType?: unknown }> =
      Array.isArray(req.body?.images)
        ? req.body.images
        : req.body?.imageBase64
        ? [{ imageBase64: req.body.imageBase64, mimeType: req.body.mimeType }]
        : [];

    if (rawImages.length === 0) {
      res.status(400).json({ error: 'يرجى اختيار صورة أو ملف PDF للفحص أولا.' });
      return;
    }

    if (rawImages.length > 5) {
      res.status(400).json({
        error: 'الحد الأقصى للفحص الواحد هو 5 صور أو 5 صفحات PDF لنفس المريض في نفس اليوم.',
      });
      return;
    }

    const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
    for (const img of rawImages) {
      const base64 = cleanString(img?.imageBase64, 6_000_000);
      const mimeType = cleanString(img?.mimeType, 50) || 'image/jpeg';
      if (!base64) {
        res.status(400).json({ error: 'إحدى الصور المرفوعة فارغة أو تالفة.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
        res.status(400).json({
          error: 'صيغة الصورة غير مدعومة. استخدم JPEG أو PNG أو WEBP.',
        });
        return;
      }
      imageParts.push({ inlineData: { mimeType, data: base64 } });
    }

    const wantsStream = (req.headers.accept || '').includes('application/x-ndjson');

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
نوع الفحص: ${imageType}.`;

    if (wantsStream) {
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.write(
        JSON.stringify({
          type: 'progress',
          level: 'MEDIUM',
          message: 'جاري قراءة الفحص وترجمته بمستوى التفكير المتوازن (Medium)...',
        }) + '\n'
      );
    }

    try {
      const mediumResp = await ai.models.generateContent({
        model: FREE_MODEL,
        contents: {
          parts: [{ text: baseInstruction }, ...imageParts],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: examResponseSchema,
        },
      });

      const mediumParsed = parseJsonSafe(mediumResp.text, {
        criticalFlag: false,
        criticalAlert: '',
        items: [] as Array<Record<string, unknown>>,
        summaryText: mediumResp.text || 'لا يوجد رد',
      });

      let finalParsed = mediumParsed;
      let thinkingLevelUsed: 'MEDIUM' | 'HIGH' = 'MEDIUM';

      const hasCriticalItem =
        Boolean(mediumParsed.criticalFlag) ||
        (Array.isArray(mediumParsed.items) &&
          mediumParsed.items.some((it) => Boolean(it?.isCritical)));

      // Escalate to ThinkingLevel.HIGH ONLY when critical and dangerous values are found
      if (hasCriticalItem) {
        if (wantsStream) {
          res.write(
            JSON.stringify({
              type: 'escalated',
              level: 'HIGH',
              message:
                '⚠️ توجد قيم حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التحليل العميق (High)...',
            }) + '\n'
          );
        }

        const highResp = await ai.models.generateContent({
          model: FREE_MODEL,
          contents: {
            parts: [
              {
                text: `${baseInstruction}\n\nتنبيه: أظهر الفحص الأولي قيماً حرجة وخطيرة (${mediumParsed.criticalAlert || 'قيم خطيرة'}). أعد التدقيق المعمق لجميع الأرقام والصور للتأكد من الدقة، وصغ التنبيه الأحمر بوضوح تام، بدون أي أسئلة تعليمية.`,
              },
              ...imageParts,
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
            responseMimeType: 'application/json',
            responseSchema: examResponseSchema,
          },
        });

        finalParsed = parseJsonSafe(highResp.text, mediumParsed);
        thinkingLevelUsed = 'HIGH';
      }

      const normalizedItems = Array.isArray(finalParsed.items)
        ? finalParsed.items.slice(0, 30).map((it) => ({
            nameAr: cleanString(it?.nameAr, 160) || 'فحص',
            resultValue: cleanString(it?.resultValue, 120) || 'غير واضح',
            normalRange: cleanString(it?.normalRange, 160) || 'راجع المرجع',
            status: normalizeStatus(it?.status),
            explanation: cleanString(it?.explanation, 500) || 'قراءة مرجعية فقط.',
            isCritical: Boolean(it?.isCritical),
          }))
        : [];

      const finalCritical =
        Boolean(finalParsed.criticalFlag) ||
        normalizedItems.some((it) => it.isCritical);

      const payload = {
        criticalFlag: finalCritical,
        criticalAlert:
          cleanString(finalParsed.criticalAlert, 1000) ||
          (finalCritical
            ? 'تنبيه أحمر: توجد قيم حرجة وخطيرة تستدعي تقييماً طبياً عاجلاً.'
            : ''),
        items: normalizedItems,
        summaryText: cleanString(finalParsed.summaryText, 15000) || 'قراءة مرجعية مكتملة.',
        thinkingLevelUsed,
        filesCount: imageParts.length,
      };

      if (wantsStream) {
        res.write(JSON.stringify({ type: 'result', data: payload }) + '\n');
        res.end();
      } else {
        res.json(payload);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'تعذر تحليل الفحص';
      const errMsg = `خطأ: ${message}`;
      if (wantsStream) {
        res.write(JSON.stringify({ type: 'error', error: errMsg }) + '\n');
        res.end();
      } else {
        res.status(502).json({ error: errMsg });
      }
    }
  });

  app.post('/api/ai/weekly-updates', async (_req: Request, res: Response) => {
    const ai = getGenAIClient();
    if (!ai) {
      res.status(500).json({
        error: 'مفتاح Gemini API غير مهيأ على الخادم. يرجى إضافته في إعدادات Secrets.',
      });
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const prompt = `أنت محرر طبي علمي في MediRef AR.
ابحث في الإنترنت عن أحدث التحديثات الطبية العالمية في آخر 7 أيام فقط (حتى تاريخ ${today}) وتشمل:
- أدوية جديدة معتمدة أو تحذيرات دوائية جديدة
- بروتوكولات علاج جديدة أو قيم مخبرية معدلة
- تحذيرات منظمة الصحة العالمية (WHO)
المصادر المعتمدة فقط: WHO, FDA, EMA, AHA, ACC, ADA 2026, KDIGO 2024, GINA 2026, GOLD 2026, ESC, ACR, Mayo, Cleveland.
التزم بالفصحى البسيطة، ولا تستخدم كلمة "مو" أبداً، وممنوع منعاً باتاً توليد أي أسئلة تعليمية.
ترجم كل خبر للعربي ولخصه في 3 أسطر واضحة في حقل summary.
أعد مصفوفة JSON صالحة فقط بدون أي نص خارج JSON:
[{"title":"","category":"دواء جديد | بروتوكول علاج | تحذير WHO | تعديل مرجعي","summary":"ملخص عربي في 3 أسطر","oldValue":"","newValue":"","source":"","sourceUrl":"","date":"${today}","labName":""}]
لا تخترع أي خبر. إذا لم يوجد تحديث رسمي موثوق في آخر 7 أيام أعد [].`;

    try {
      const response = await ai.models.generateContent({
        model: FREE_MODEL,
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          tools: [{ googleSearch: {} }],
        },
      });

      let txt = (response.text || '[]').trim();
      const firstBracket = txt.indexOf('[');
      const lastBracket = txt.lastIndexOf(']');
      if (firstBracket !== -1 && lastBracket !== -1 && lastBracket >= firstBracket) {
        txt = txt.slice(firstBracket, lastBracket + 1);
      } else {
        txt = '[]';
      }

      let parsed: unknown[] = [];
      try {
        const raw = JSON.parse(txt);
        if (Array.isArray(raw)) {
          parsed = raw;
        }
      } catch {
        parsed = [];
      }

      const updates = parsed
        .filter(
          (item): item is Record<string, unknown> =>
            typeof item === 'object' && item !== null
        )
        .map((e) => {
          const summaryText =
            cleanString(e.summary, 1500) ||
            cleanString(e.whatChanged, 1500);
          return {
            title: cleanString(e.title, 250),
            category: cleanString(e.category, 80) || 'تحديث طبي',
            whatChanged: summaryText,
            summary: summaryText,
            oldValue: cleanString(e.oldValue, 300),
            newValue: cleanString(e.newValue, 300),
            source: cleanString(e.source, 120),
            sourceUrl: sanitizeHttpUrl(cleanString(e.sourceUrl, 500)),
            date: cleanString(e.date, 30) || today,
            labName: cleanString(e.labName, 80),
          };
        })
        .filter((u) => u.title && u.source && isApprovedSource(u.source));

      res.json({ updates });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'تعذر جلب التحديثات الأسبوعية';
      res.status(502).json({ error: `خطأ: ${message}` });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not found');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`MediRef AR server listening on port ${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
