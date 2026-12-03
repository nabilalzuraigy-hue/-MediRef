import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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

function buildGuardedPrompt(params: {
  age: string;
  sex: string;
  symptoms: string;
  labs: string;
  bp: string;
}): string {
  return `أنت مساعد طبي مرجعي في MediRef AR. قواعد صارمة لا تتجاوزها أبدا، لأن مريض قد يجرب نصيحتك ويتأذى:
1. لا تستخدم إلا مصادر معتمدة: AHA - ACC - ADA 2026 - KDIGO 2024 - Mayo - Cleveland - WHO - GINA 2026 - GOLD 2026 - ACR - FDA - EMA - ESC.
2. أي معلومة بدون مصدر + سنة = لا تذكرها. قل: "لم أجد مصدرا رسميا - راجع الطبيب".
3. أي معلومة عمرها أكثر من 12 شهر أو تغيرت = اكتب في أول سطر: "قديم - تحقق - آخر مراجعة: [التاريخ] - القديم: [X] - الجديد: [Y]".
4. إذا دواء تغير تحذيره (Aspirin ليس للوقاية فوق 60 - Omeprazole يقلل Clopidogrel - Ciprofloxacin قد يقطع الأوتار - Ibuprofen خطر قلب وكلى) = اكتب "تحذير جديد" في أول سطر.
5. ليس تشخيصا نهائيا واحدا أبدا. قل: "احتمالات - راجع الطبيب للتأكيد".
6. ليس دواء بجرعة لشخص محدد أبدا. قل: "الجرعة يحددها الطبيب حسب الوزن والكلى والكبد والحساسية".
7. ليس تقريرا رسميا للأشعة. قل: "قراءة مرجعية - التقرير الرسمي للطبيب المختص فقط".
8. إذا فيه علامة خطر (ألم صدر + تعرق + ضيق نفس - SpO2 أقل من 90 - K أكثر من 5.5 - سكر أقل من 70 أو أكثر من 300 مع أعراض - نزيف - تشنج - حرارة أكثر من 39 مع طفل) = ابدأ بـ "تحويل عاجل - طوارئ فورا".
9. إذا لم تعرف، قل "لا أعرف" ولا تخمن.
10. في آخر كل إجابة: المصادر + سنة كل مصدر + تاريخ آخر مراجعة + هل المعلومة محدثة أم قديمة.
11. التزم بقواعد العربية الفصحى ("ليس" قبل الاسم والصفة و"لا" قبل الفعل المضارع)، ولا تستخدم كلمة "مو" أبدا في أي إجابة.

الحالة: العمر: ${params.age || 'غير محدد'}, الجنس: ${params.sex || 'غير محدد'}, الأعراض: ${params.symptoms || 'غير محددة'}, التحاليل: ${params.labs || 'غير مدخلة'}, الضغط: ${params.bp || 'غير مدخل'}.
أعد الإجابة بالعربي الفصيح البسيط:
1. ملخص
2. التحاليل مع Mayo + هل محدثة
3. احتمالات Differential
4. أدوية مرتبطة - بدون جرعة - مع حالتها
5. تحاليل إضافية
6. متى طوارئ
7. المصادر بسنتها.`;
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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.use('/api', (req: Request, res: Response, next) => {
    const origin = req.headers.origin;
    if (origin && ALLOWED_CORS_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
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

    const prompt = buildGuardedPrompt({ age, sex, symptoms, labs, bp });

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
      });

      res.json({
        text: response.text || 'لا يوجد رد - راجع الطبيب',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'تعذر الاتصال بخدمة الذكاء الطبي';
      res.status(502).json({
        error: `خطأ من خدمة الذكاء: ${message} - لا تعتمد على نتيجة غير مكتملة`,
      });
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

    const imageBase64 = cleanString(req.body?.imageBase64, 12_000_000);
    const mimeType = cleanString(req.body?.mimeType, 50) || 'image/jpeg';
    const imageType = cleanString(req.body?.imageType, 120) || 'تحليل دم - Lab';

    if (!imageBase64) {
      res.status(400).json({ error: 'يرجى اختيار صورة أولا.' });
      return;
    }

    if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
      res.status(400).json({ error: 'صيغة الصورة غير مدعومة. استخدم JPEG أو PNG أو WEBP.' });
      return;
    }

    const prompt = `أنت مساعد طبي مرجعي. قواعد صارمة: ليس تشخيصا نهائيا واحدا. ليس دواء بجرعة لشخص محدد. ليس تقريرا رسميا للأشعة، التقرير الرسمي للطبيب المختص فقط. أي معلومة بدون مصدر + سنة لا تذكرها. إذا علامة خطر ابدأ بـ "تحويل عاجل". إذا الصورة غير واضحة قل أعد التصوير. التزم بالفصحى ("ليس" قبل الاسم والصفة و"لا" قبل الفعل المضارع) ولا تستخدم كلمة "مو" أبدا. نوع الصورة: ${imageType}. اقرأ ما تراه بالعربي الفصيح البسيط، قارن مع Mayo + ADA 2026 + AHA 2026 + ACR + مصدر ADA. في الأخير: المصادر + هل المعلومة محدثة أم قديمة + قراءة مرجعية فقط.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      });

      res.json({
        text: response.text || 'لا يوجد رد',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'تعذر تحليل الصورة';
      res.status(502).json({ error: `خطأ: ${message}` });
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
    const prompt = `أنت محرر طبي. ابحث في الإنترنت عن أحدث تحديثات الإرشادات الطبية والتحذيرات الدوائية في آخر 7 أيام فقط (حتى تاريخ ${today}).
المصادر المسموحة فقط: AHA, ACC, ADA 2026, KDIGO, Mayo, Cleveland, WHO, GINA 2026, GOLD 2026, ESC, ACR, FDA, EMA.
التزم بالفصحى ولا تستخدم كلمة "مو" أبدا.
أعد مصفوفة JSON صالحة فقط بدون أي نص إضافي:
[{"title":"","category":"","whatChanged":"","oldValue":"","newValue":"","source":"","sourceUrl":"","date":"${today}","labName":""}]
لا تخترع أي تحديث. إذا لم يوجد تحديث رسمي موثوق في آخر 7 أيام أعد []. لا تغير قيمة إلا بمصدر رسمي + رابط.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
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
        .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
        .map((e) => ({
          title: cleanString(e.title, 200),
          category: cleanString(e.category, 80),
          whatChanged: cleanString(e.whatChanged, 800),
          oldValue: cleanString(e.oldValue, 300),
          newValue: cleanString(e.newValue, 300),
          source: cleanString(e.source, 120),
          sourceUrl: sanitizeHttpUrl(cleanString(e.sourceUrl, 500)),
          date: cleanString(e.date, 30) || today,
          labName: cleanString(e.labName, 80),
        }))
        .filter((u) => u.title && u.source && isApprovedSource(u.source));

      res.json({ updates });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'تعذر جلب التحديثات الأسبوعية';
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
