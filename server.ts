import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const FREE_MODEL = 'gemini-4-hydrogen';
const PORT = Number(process.env.PORT || 3000);

const APPROVED_SOURCE_KEYWORDS = [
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
  return APPROVED_SOURCE_KEYWORDS.some((kw) => upper.includes(kw));
}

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

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getErrorStatusCode(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null && 'status' in err) {
    const val = (err as { status?: unknown }).status;
    if (typeof val === 'number') return val;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  if (msg.includes('"code":503') || msg.includes('503')) return 503;
  if (msg.includes('"code":429') || msg.includes('429')) return 429;
  if (msg.includes('"code":403') || msg.includes('PERMISSION_DENIED')) return 403;
  if (msg.includes('"code":400') || msg.includes('API_KEY_INVALID')) return 400;
  return undefined;
}

function formatGeminiError(err: unknown, fallbackMessage: string): {
  status: number;
  message: string;
} {
  const code = getErrorStatusCode(err);
  if (code === 503) {
    return {
      status: 503,
      message:
        'نموذج الذكاء يواجه ضغطاً مرتفعاً مؤقتاً حالياً (503). يرجى المحاولة مرة أخرى بعد قليل.',
    };
  }
  if (code === 429) {
    return {
      status: 429,
      message:
        'تم تجاوز حد الحصة المتاح لمفتاح Gemini API حالياً (429). يمكنك الانتظار قليلاً أو مراجعة خطة المفتاح في Settings > Secrets.',
    };
  }
  if (code === 403 || code === 400) {
    return {
      status: code,
      message:
        'تعذر التحقق من مفتاح Gemini API أو صلاحيات النموذج. يرجى التحقق من المفتاح في Settings > Secrets.',
    };
  }
  const rawMsg = err instanceof Error ? err.message : fallbackMessage;
  return {
    status: 502,
    message: `${fallbackMessage}: ${rawMsg}`,
  };
}

async function generateWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [800, 1600];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastErr = err;
      const code = getErrorStatusCode(err);
      const isTransient = code === 503 || code === 500;
      if (!isTransient || attempt === delays.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
  throw lastErr;
}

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
      description:
        'النص السريري المرجعي المرتب: 1.ملخص 2.التحاليل مع Mayo 3.احتمالات 4.أدوية بدون جرعة 5.تحاليل إضافية 6.متى طوارئ 7.المصادر بسنتها. بدون أي أسئلة تعليمية.',
    },
  },
  required: ['criticalFlag', 'criticalAlert', 'reportText'],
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
      description:
        'تنبيه أحمر مختصر باللغة العربية إذا كانت هناك قيمة حرجة وخطيرة، وإلا نص فارغ',
    },
    items: {
      type: Type.ARRAY,
      description: 'قائمة التحاليل أو الملاحظات المستخرجة من الصور',
      items: {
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
            enum: ['مرتفعة', 'منخفضة', 'طبيعية'],
            description: 'هل النتيجة مرتفعة أم منخفضة أم طبيعية',
          },
          explanation: {
            type: Type.STRING,
            description:
              'شرح بسيط جداً باللغة العربية في سطرين فقط بدون أي أسئلة تعليمية',
          },
          isCritical: {
            type: Type.BOOLEAN,
            description:
              'true فقط إذا كانت القيمة حرجة وخطيرة وتستدعي تدخلاً عاجلاً',
          },
        },
        required: [
          'nameAr',
          'resultValue',
          'normalRange',
          'status',
          'explanation',
          'isCritical',
        ],
      },
    },
    summaryText: {
      type: Type.STRING,
      description:
        'ملخص عربي مبسط للقراءة المرجعية مع ذكر المصادر المعتمدة وسنتها فقط، وبدون أي أسئلة تعليمية',
    },
  },
  required: ['criticalFlag', 'criticalAlert', 'items', 'summaryText'],
};

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const keyConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    res.json({ ok: true, aiConfigured: keyConfigured });
  });

  app.post('/api/ai/analyze-case', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'مفتاح GEMINI_API_KEY غير مضبوط على الخادم. تأكد من حفظه في Settings > Secrets ثم أعد تشغيل الخادم.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const age = String(body.age || '').trim().slice(0, 20);
    const sex = String(body.sex || '').trim().slice(0, 20);
    const symptoms = String(body.symptoms || '').trim().slice(0, 4000);
    const labs = String(body.labs || '').trim().slice(0, 4000);
    const bp = String(body.bp || '').trim().slice(0, 100);
    const deepAudit = Boolean(body.deepAudit);
    const preliminaryAlert = String(body.preliminaryAlert || '').trim().slice(0, 1000);

    if (!symptoms && !labs && !bp) {
      res.status(400).json({
        error:
          'يرجى إدخال الأعراض أو التحاليل أو الضغط على الأقل للتحليل المرجعي.',
      });
      return;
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

الحالة (مجهولة الهوية تماماً): العمر: ${age || 'غير محدد'}, الجنس: ${sex || 'غير محدد'}, الأعراض: ${symptoms || 'غير محددة'}, التحاليل: ${labs || 'غير مدخلة'}, الضغط: ${bp || 'غير مدخل'}.${
      deepAudit && preliminaryAlert
        ? `\n\nتوجد مؤشرات حرجة محتملة (${preliminaryAlert}). دقّق التحليل بعمق أعلى واذكر علامات الخطر بوضوح بدون أي أسئلة تعليمية.`
        : ''
    }`;

    try {
      const level = deepAudit ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM;
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: FREE_MODEL,
          contents: prompt,
          config: {
            thinkingConfig: { thinkingLevel: level },
            responseMimeType: 'application/json',
            responseSchema: caseResponseSchema,
          },
        })
      );

      const rawText = response.text || '';
      const parsed = parseJsonSafe(rawText, {
        criticalFlag: false,
        criticalAlert: '',
        reportText: rawText || 'لا يوجد رد - راجع الطبيب',
      });

      const criticalFlag = Boolean(parsed.criticalFlag);
      res.json({
        text: String(parsed.reportText || 'لا يوجد رد - راجع الطبيب'),
        criticalFlag,
        criticalAlert: String(parsed.criticalAlert || '').trim().slice(0, 1000),
        thinkingLevelUsed: deepAudit ? 'HIGH' : 'MEDIUM',
        needsDeepReview: !deepAudit && criticalFlag,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(
        err,
        'تعذر تحليل الحالة عبر Gemini - لا تعتمد على نتيجة غير مكتملة'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/analyze-exam', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'مفتاح GEMINI_API_KEY غير مضبوط على الخادم. تأكد من حفظه في Settings > Secrets ثم أعد تشغيل الخادم.',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawImages = Array.isArray(body.images) ? body.images : [];
    const imageType = String(body.imageType || 'تحليل طبي').trim().slice(0, 120);
    const deepAudit = Boolean(body.deepAudit);
    const preliminaryAlert = String(body.preliminaryAlert || '').trim().slice(0, 1000);

    if (rawImages.length === 0) {
      res.status(400).json({ error: 'يرجى اختيار صورة أو ملف PDF للفحص أولا.' });
      return;
    }
    if (rawImages.length > 5) {
      res.status(400).json({
        error:
          'الحد الأقصى للفحص الواحد هو 5 صور أو 5 صفحات PDF لنفس المريض في نفس اليوم.',
      });
      return;
    }

    const imageParts: Array<{
      inlineData: { mimeType: string; data: string };
    }> = [];

    for (const item of rawImages) {
      const imgObj = (item || {}) as Record<string, unknown>;
      const data = String(imgObj.imageBase64 || '').trim();
      const mime = String(imgObj.mimeType || 'image/jpeg').trim();
      if (!data || data.length > 6_000_000) {
        res.status(400).json({ error: 'بيانات الصورة غير صالحة أو كبيرة جداً.' });
        return;
      }
      if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
        res.status(400).json({ error: 'نوع الصورة غير مدعوم.' });
        return;
      }
      imageParts.push({
        inlineData: {
          mimeType: mime,
          data,
        },
      });
    }

    const instruction = `أنت مساعد طبي مرجعي لقراءة وترجمة الفحوصات في MediRef AR.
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
نوع الفحص: ${imageType}.${
      deepAudit
        ? `\n\nتنبيه: أظهر الفحص الأولي قيماً حرجة وخطيرة (${preliminaryAlert || 'قيم خطيرة'}). أعد التدقيق المعمق لجميع الأرقام والصور للتأكد من الدقة، وصغ التنبيه الأحمر بوضوح تام، بدون أي أسئلة تعليمية.`
        : ''
    }`;

    try {
      const level = deepAudit ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM;
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: FREE_MODEL,
          contents: {
            parts: [{ text: instruction }, ...imageParts],
          },
          config: {
            thinkingConfig: { thinkingLevel: level },
            responseMimeType: 'application/json',
            responseSchema: examResponseSchema,
          },
        })
      );

      const rawText = response.text || '';
      const parsed = parseJsonSafe(rawText, {
        criticalFlag: false,
        criticalAlert: '',
        items: [] as Array<Record<string, unknown>>,
        summaryText: rawText || 'لا يوجد رد',
      });

      const normalizedItems = Array.isArray(parsed.items)
        ? parsed.items.slice(0, 30).map((it) => ({
            nameAr: String(it?.nameAr || 'فحص').trim().slice(0, 160),
            resultValue: String(it?.resultValue || 'غير واضح')
              .trim()
              .slice(0, 120),
            normalRange: String(it?.normalRange || 'راجع المرجع')
              .trim()
              .slice(0, 160),
            status: normalizeStatus(it?.status),
            explanation: String(it?.explanation || 'قراءة مرجعية فقط.')
              .trim()
              .slice(0, 500),
            isCritical: Boolean(it?.isCritical),
          }))
        : [];

      const criticalFlag =
        Boolean(parsed.criticalFlag) ||
        normalizedItems.some((it) => it.isCritical);

      const criticalAlert =
        String(parsed.criticalAlert || '').trim().slice(0, 1000) ||
        (criticalFlag
          ? 'تنبيه أحمر: توجد قيم حرجة وخطيرة تستدعي تقييماً طبياً عاجلاً.'
          : '');

      res.json({
        criticalFlag,
        criticalAlert,
        items: normalizedItems,
        summaryText: String(parsed.summaryText || 'قراءة مرجعية مكتملة.')
          .trim()
          .slice(0, 15000),
        thinkingLevelUsed: deepAudit ? 'HIGH' : 'MEDIUM',
        filesCount: imageParts.length,
        needsDeepReview: !deepAudit && criticalFlag,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err, 'تعذر تحليل الفحص عبر Gemini');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/weekly-updates', async (_req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        updates: [],
        error:
          'مفتاح GEMINI_API_KEY غير مضبوط على الخادم. تأكد من حفظه في Settings > Secrets ثم أعد تشغيل الخادم.',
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
لا تخترع أي خبر. إذا لم يوجد تحديث رسمي موثوق في آخر 7 أيام أعد [].

أرجع النتيجة بصيغة مصفوفة JSON صالحة فقط بدون أي نص إضافي، وتحتوي كل عنصر على المفاتيح التالية:
title, category, summary, oldValue, newValue, source, sourceUrl, date, labName`;

    try {
      const response = await generateWithRetry(() =>
        ai.models.generateContent({
          model: FREE_MODEL,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        })
      );

      const groundingChunks =
        response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const fallbackUrl =
        groundingChunks
          .map((chunk) => sanitizeHttpUrl(chunk?.web?.uri))
          .find(Boolean) || '';

      const rawText = response.text || '[]';
      const parsed = parseJsonSafe<Array<Record<string, unknown>>>(rawText, []);

      const updates = Array.isArray(parsed)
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
                sourceUrl:
                  sanitizeHttpUrl(String(e.sourceUrl || '')) || fallbackUrl,
                date: String(e.date || today).trim().slice(0, 30) || today,
                labName: String(e.labName || '').trim().slice(0, 80),
              };
            })
            .filter((u) => u.title && u.source && isApprovedSource(u.source))
        : [];

      res.json({ updates });
    } catch (err: unknown) {
      const formatted = formatGeminiError(
        err,
        'تعذر جلب التحديثات الأسبوعية'
      );
      res.status(formatted.status).json({ updates: [], error: formatted.message });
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
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MediRef AR server running on port ${PORT}`);
  });
}

void startServer();
