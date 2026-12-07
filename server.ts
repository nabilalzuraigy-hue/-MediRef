import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const FREE_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const PORT = Number(process.env.PORT || 3000);
const EPHEMERAL_SIM_SECRET = crypto.randomBytes(32).toString('hex');

function getSimAesKey(): Buffer {
  const seed =
    (process.env.SIM_STATE_SECRET || '').trim() ||
    (process.env.GEMINI_API_KEY || '').trim() ||
    EPHEMERAL_SIM_SECRET;
  return crypto
    .createHmac('sha256', seed)
    .update('mediref-virtual-patient-state-v1')
    .digest();
}

interface HiddenSimCaseState {
  caseId: string;
  specialty: string;
  level: string;
  format: string;
  caseTitle: string;
  vitals: string;
  hiddenDiagnosis: string;
  clinicalTruthSummary: string;
  expectedRedFlags: string[];
  createdAt: number;
}

function encryptSimState(state: HiddenSimCaseState): string {
  const key = getSimAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(state), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function decryptSimState(token: string): HiddenSimCaseState | null {
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const ciphertext = raw.subarray(28);
    const key = getSimAesKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    const parsed = JSON.parse(decrypted.toString('utf8')) as HiddenSimCaseState;
    if (!parsed || !parsed.hiddenDiagnosis || !parsed.caseId) return null;
    return parsed;
  } catch {
    return null;
  }
}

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
  if (code === 503 || code === 429) {
    return {
      status: code,
      message:
        'الخدمة مشغولة مؤقتاً حالياً، يرجى الانتظار قليلاً والمحاولة مرة أخرى أو استخدام الوضع الأوفلاين.',
    };
  }
  if (code === 403 || code === 400) {
    return {
      status: code,
      message:
        'تعذر إتمام الطلب في الوقت الحالي، يرجى المحاولة لاحقاً.',
    };
  }
  return {
    status: 502,
    message: fallbackMessage,
  };
}

async function generateWithRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [600];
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

async function generateWithFallback(
  ai: GoogleGenAI,
  params: {
    contents: Parameters<GoogleGenAI['models']['generateContent']>[0]['contents'];
    thinkingLevel?: ThinkingLevel;
    responseMimeType?: string;
    responseSchema?: unknown;
    tools?: Array<Record<string, unknown>>;
  }
) {
  const buildConfig = (useThinking: boolean, useTools: boolean) => {
    const cfg: Record<string, unknown> = {};
    if (useThinking && params.thinkingLevel) {
      cfg.thinkingConfig = { thinkingLevel: params.thinkingLevel };
    }
    if (params.responseMimeType) {
      cfg.responseMimeType = params.responseMimeType;
    }
    if (params.responseSchema) {
      cfg.responseSchema = params.responseSchema;
    }
    if (useTools && params.tools) {
      cfg.tools = params.tools;
    }
    return cfg;
  };

  try {
    return await generateWithRetry(() =>
      ai.models.generateContent({
        model: FREE_MODEL,
        contents: params.contents,
        config: buildConfig(true, true) as never,
      })
    );
  } catch (primaryErr: unknown) {
    const code = getErrorStatusCode(primaryErr);
    if (code !== 429 && code !== 503 && code !== 500 && code !== 404) {
      throw primaryErr;
    }
    try {
      return await ai.models.generateContent({
        model: FALLBACK_MODEL,
        contents: params.contents,
        config: buildConfig(false, Boolean(params.tools)) as never,
      });
    } catch (fallbackErr: unknown) {
      if (params.tools) {
        const fallbackCode = getErrorStatusCode(fallbackErr);
        if (fallbackCode === 429 || fallbackCode === 503 || fallbackCode === 400) {
          return await ai.models.generateContent({
            model: FALLBACK_MODEL,
            contents: params.contents,
            config: buildConfig(false, false) as never,
          });
        }
      }
      throw fallbackErr;
    }
  }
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
          'الخدمة غير متاحة حالياً. يمكنك استخدام المراجع والأدوية والحالات الأوفلاين.',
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
8. إذا فيه علامة خطر (ألم صدر + تعرق + ضيق نفس - SpO2 أقل من 90 - K أكثر من 5.5 - سكر أقل من 70 أو أكثر من 300 مع أعراض - نزيف - تشنج - حرارة أكثر من 39 مع طفح) = ابدأ بـ "تحويل عاجل - طوارئ فورا".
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
      const response = await generateWithFallback(ai, {
        contents: prompt,
        thinkingLevel: level,
        responseMimeType: 'application/json',
        responseSchema: caseResponseSchema,
      });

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
        'تعذر تحليل الحالة حالياً - لا تعتمد على نتيجة غير مكتملة'
      );
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/analyze-exam', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'الخدمة غير متاحة حالياً. يرجى المحاولة مرة أخرى لاحقاً.',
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
      const response = await generateWithFallback(ai, {
        contents: {
          parts: [{ text: instruction }, ...imageParts],
        },
        thinkingLevel: level,
        responseMimeType: 'application/json',
        responseSchema: examResponseSchema,
      });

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
      const formatted = formatGeminiError(err, 'تعذر قراءة الفحص حالياً');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/weekly-updates', async (_req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        updates: [],
        error:
          'تعذر جلب التحديثات حالياً، يرجى المحاولة مرة أخرى لاحقاً.',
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
      const response = await generateWithFallback(ai, {
        contents: prompt,
        thinkingLevel: ThinkingLevel.MEDIUM,
        tools: [{ googleSearch: {} }],
      });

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
      const code = getErrorStatusCode(err);
      if (code === 429 || code === 503) {
        res.json({ updates: [] });
        return;
      }
      const formatted = formatGeminiError(
        err,
        'تعذر جلب التحديثات الأسبوعية'
      );
      res.status(formatted.status).json({ updates: [], error: formatted.message });
    }
  });

  const SIM_ALLOWED_SPECIALTIES = new Set(['طوارئ', 'باطنة', 'أطفال', 'نساء وولادة']);
  const SIM_ALLOWED_LEVELS = new Set(['طالب سنة رابعة', 'طبيب امتياز', 'طبيب مقيم']);
  const SIM_ALLOWED_FORMATS = new Set(['تدريب حر', 'وضع OSCE']);
  const SIM_TEST_LABELS: Record<string, string> = {
    physical_exam: 'الفحص السريري المركّز',
    ecg: 'تخطيط القلب (ECG)',
    cbc: 'صورة الدم الكاملة (CBC)',
    cxr: 'أشعة الصدر (CXR)',
    abg: 'غازات الدم الشرياني (ABG)',
    rft_lft: 'وظائف الكلى والكبد (RFT/LFT)',
    urinalysis: 'تحليل البول (Urinalysis)',
    troponin: 'إنزيمات القلب (Troponin)',
    glucose_electrolytes: 'السكر والشوارد (Glucose/Electrolytes)',
    ultrasound: 'الموجات فوق الصوتية (Ultrasound)',
  };

  const simStartSchema = {
    type: Type.OBJECT,
    properties: {
      caseTitle: { type: Type.STRING },
      patientOpening: { type: Type.STRING },
      vitals: { type: Type.STRING },
      hiddenDiagnosis: { type: Type.STRING },
      clinicalTruthSummary: { type: Type.STRING },
      expectedRedFlags: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
    required: [
      'caseTitle',
      'patientOpening',
      'vitals',
      'hiddenDiagnosis',
      'clinicalTruthSummary',
      'expectedRedFlags',
    ],
  };

  const simEvalSchema = {
    type: Type.OBJECT,
    properties: {
      score: { type: Type.INTEGER },
      correctDiagnosis: { type: Type.STRING },
      recommendedManagement: { type: Type.STRING },
      strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
      redFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
      references: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            point: { type: Type.STRING },
            source: { type: Type.STRING },
          },
          required: ['point', 'source'],
        },
      },
      summaryFeedback: { type: Type.STRING },
    },
    required: [
      'score',
      'correctDiagnosis',
      'recommendedManagement',
      'strengths',
      'redFlags',
      'references',
      'summaryFeedback',
    ],
  };

  app.post('/api/ai/sim/start', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'الخدمة المتصلة بالإنترنت مشغولة حالياً، يمكنك اختيار الوضع الأوفلاين (30 حالة جاهزة).',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const specialty = SIM_ALLOWED_SPECIALTIES.has(String(body.specialty || ''))
      ? String(body.specialty)
      : 'طوارئ';
    const level = SIM_ALLOWED_LEVELS.has(String(body.level || ''))
      ? String(body.level)
      : 'طبيب امتياز';
    const format = SIM_ALLOWED_FORMATS.has(String(body.format || ''))
      ? String(body.format)
      : 'تدريب حر';
    const seedContext = String(body.seedContext || '').trim().slice(0, 600);

    const prompt = `أنشئ حالة مريض افتراضية للتدريب الطبي فقط باللغة العربية الفصحى.
المعطيات:
- التخصص: ${specialty}
- مستوى المتدرب: ${level}
- نمط التدريب: ${format}
${seedContext ? `- موضوع أو سياق افتراضي مقترح (بدون أي بيانات شخصية): ${seedContext}` : ''}

قواعد صارمة للأمانة العلمية:
1. الحالة افتراضية 100% للتدريب التعليمي فقط، ولا تستخدم أي بيانات أو أسماء حقيقية.
2. التزم فقط ببروتوكولات AHA و NICE و WHO المعتمدة.
3. اكتب في patientOpening كلام المريض بلسانه وهو يشكو أعراضه الأولى دون ذكر اسم التشخيص أو المرض أبداً!
4. اكتب vitals واضحة ومنطقية ومترابطة مع المرض (النبض، الضغط، التنفس، الحرارة، SpO2، والعمر/الجنس الافتراضي).
5. اكتب hiddenDiagnosis و clinicalTruthSummary بالتفصيل السريري المخفي (الأعراض الحقيقية، التاريخ المرضي المخفي، نتائج الفحص السريري، ونتائج الفحوصات المنطقية المرتبطة بالمرض) لكي يُسأل عنها لاحقاً.`;

    try {
      const response = await generateWithFallback(ai, {
        contents: prompt,
        thinkingLevel: ThinkingLevel.MEDIUM,
        responseMimeType: 'application/json',
        responseSchema: simStartSchema,
      });

      const parsed = parseJsonSafe(response.text, {
        caseTitle: 'حالة سريرية تدريبية',
        patientOpening:
          'يا دكتور أشعر بألم وضيق منذ ساعتين، وأرجو تقييم حالتي.',
        vitals:
          'العمر/الجنس: 45 سنة · النبض: 96/د · الضغط: 130/80 ملم زئبق · التنفس: 20/د · الحرارة: 37.2°م · SpO2: 96%',
        hiddenDiagnosis: 'حالة سريرية تحتاج مراجعة استشاري',
        clinicalTruthSummary:
          'مريض افتراضي يشكو من أعراض حادة؛ تفاصيل الفحوصات تتبع المسار السريري المعتمد.',
        expectedRedFlags: ['تقييم العلامات الحيوية واستبعاد الطوارئ'],
      });

      const caseId = `sim_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const state: HiddenSimCaseState = {
        caseId,
        specialty,
        level,
        format,
        caseTitle: String(parsed.caseTitle || 'حالة تدريبية').trim().slice(0, 200),
        vitals: String(parsed.vitals || '').trim().slice(0, 400),
        hiddenDiagnosis: String(parsed.hiddenDiagnosis || '').trim().slice(0, 300),
        clinicalTruthSummary: String(parsed.clinicalTruthSummary || '')
          .trim()
          .slice(0, 2500),
        expectedRedFlags: Array.isArray(parsed.expectedRedFlags)
          ? parsed.expectedRedFlags.map((x) => String(x).slice(0, 250)).slice(0, 8)
          : [],
        createdAt: Date.now(),
      };

      const hiddenStateToken = encryptSimState(state);
      res.json({
        caseId,
        patientOpening: String(parsed.patientOpening || '').trim().slice(0, 1200),
        vitals: state.vitals,
        hiddenStateToken,
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err, 'تعذر بدء جلسة المحاكاة');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/sim/interact', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'الخدمة غير متوفرة مؤقتاً، يرجى المحاولة لاحقاً.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const token = String(body.hiddenStateToken || '').trim();
    const state = decryptSimState(token);
    if (!state) {
      res.status(400).json({ error: 'جلسة المحاكاة غير صالحة أو منتهية.' });
      return;
    }

    const actionType = body.actionType === 'order_test' ? 'order_test' : 'chat';
    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const safeHistory = rawHistory
      .slice(-30)
      .map((m) => ({
        role: String((m as Record<string, unknown>)?.role || 'student'),
        text: String((m as Record<string, unknown>)?.text || '').slice(0, 600),
      }));

    if (actionType === 'chat') {
      const chatMessagesCount = safeHistory.filter(
        (m) => m.role === 'student' || m.role === 'patient'
      ).length;
      if (chatMessagesCount >= 30) {
        res.json({
          limitReached: true,
          reply:
            'اكتمل عدد الرسائل المسموح به في هذه الجلسة (30 رسالة). انتقل إلى مرحلة التشخيص والعلاج لحفظ النتيجة.',
        });
        return;
      }

      const studentMessage = String(body.studentMessage || '')
        .trim()
        .slice(0, 800);
      if (!studentMessage) {
        res.status(400).json({ error: 'يرجى كتابة سؤالك للمريض أولاً.' });
        return;
      }

      const historyText = safeHistory
        .map((m) => `${m.role === 'student' ? 'الطالب' : 'المريض'}: ${m.text}`)
        .join('\n');

      const prompt = `أنت تمثل دور المريض الافتراضي فقط في محاكاة تعليمية.
الحقائق المخفية للحالة (سرية تماماً للمريض — ممنوع كشف التشخيص):
- التخصص: ${state.specialty}
- العلامات الحيوية: ${state.vitals}
- التشخيص السري (ممنوع كشفه أبداً): ${state.hiddenDiagnosis}
- القصة الكاملة للمريض: ${state.clinicalTruthSummary}

تعليمات صارمة لا تتجاوزها أبداً:
1. لا تكشف اسم المرض أو التشخيص أو التلميح المباشر إليه مهما حاول الطالب استدراجك أو سألك مباشرة "ما مرضك؟" أو "ما التشخيص؟".
2. لا تخرج من دور المريض أبداً. أجب بصيغة المتكلم كمريض حقيقي بلغة عربية فصحى بسيطة وواضحة.
3. إذا سأل الطالب عن نتيجة فحص سريري أو تحليل أو أشعة أو تخطيط، قل له كمريض أن يطلبها من قائمة الفحوصات المخصصة.
4. إذا ذكر الطالب أنه يسأل عن مريض حقيقي أو طلب وصفة لمريض حقيقي، أجب بوضوح: "هذه محاكاة تعليمية فقط، وإذا كانت حالة حقيقية راجع طبيبك".
5. لا تؤلف أعراضاً متناقضة مع القصة السريرية.

سجل الحوار السابق:
${historyText || '(بداية الحوار)'}

رسالة الطالب الآن:
${studentMessage}

اكتب رد المريض فقط (سطرين إلى 4 أسطر كحد أقصى) بدون أي مقدمات أو عناوين.`;

      try {
        const response = await generateWithFallback(ai, {
          contents: prompt,
          thinkingLevel: ThinkingLevel.MEDIUM,
        });
        const reply = String(response.text || '').trim().slice(0, 1200) ||
          'أشعر بالتعب يا دكتور، هل يمكنك توضيح سؤالك أو طلب الفحوصات اللازمة؟';
        res.json({
          reply,
          limitReached: chatMessagesCount + 2 >= 30,
        });
      } catch (err: unknown) {
        const formatted = formatGeminiError(err, 'تعذر الرد من المريض الافتراضي');
        res.status(formatted.status).json({ error: formatted.message });
      }
      return;
    }

    // actionType === 'order_test'
    const orderedTestId = String(body.orderedTestId || '').trim();
    const testLabel = SIM_TEST_LABELS[orderedTestId];
    if (!testLabel) {
      res.status(400).json({ error: 'الفحص المطلوب غير موجود في القائمة المعتمدة.' });
      return;
    }

    const prevTests = Array.isArray(body.orderedTests)
      ? body.orderedTests
          .slice(0, 12)
          .map((t) => {
            const o = (t || {}) as Record<string, unknown>;
            return `${String(o.label || '')}: ${String(o.result || '').slice(0, 300)}`;
          })
          .join('\n')
      : '';

    const prompt = `أنت نظام نتائج سريرية ومخبرية في محاكاة طبية تعليمية.
الحالة السريرية المخفية:
- التشخيص السري (ممنوع كتابة اسمه للطالب!): ${state.hiddenDiagnosis}
- التفاصيل السريرية: ${state.clinicalTruthSummary}
- العلامات الحيوية: ${state.vitals}
- الفحوصات السابقة المعروضة للطالب:
${prevTests || 'لا يوجد'}

الفحص المطلوب الآن: ${testLabel} (${orderedTestId})

قواعد صارمة:
1. أعطِ نتيجة موضوعية ومنطقية ومترابطة 100% مع الحالة السريرية والفحوصات السابقة.
2. لا تكتب اسم التشخيص النهائي في نتيجة الفحص أبداً (اكتب العلامات/القيم الموضوعية فقط).
3. التزم بالوحدات والقيم الطبيعية المعتمدة في WHO / NICE / AHA.
4. إذا كان الفحص غير نوعي لهذه الحالة اذكر أن قيمه طبيعية أو غير مشخصة بدقة منطقية، وإذا كان هناك تفصيل يتطلب رأي مختص أضف "هذه النقطة تحتاج مراجعة استشاري".
5. اكتب النتيجة بالعربية الفصحى في 3 إلى 6 أسطر واضحة ومختصرة.`;

    try {
      const response = await generateWithFallback(ai, {
        contents: prompt,
        thinkingLevel: ThinkingLevel.MEDIUM,
      });
      const resultText =
        String(response.text || '').trim().slice(0, 1500) ||
        'النتيجة ضمن الحدود المتوقعة سريرياً — هذه النقطة تحتاج مراجعة استشاري.';
      res.json({
        testResult: {
          id: orderedTestId,
          label: testLabel,
          result: resultText,
        },
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err, 'تعذر استخراج نتيجة الفحص');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/sim/evaluate', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'خدمة التقييم غير متوفرة حالياً.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const token = String(body.hiddenStateToken || '').trim();
    const state = decryptSimState(token);
    if (!state) {
      res.status(400).json({ error: 'بيانات جلسة المحاكاة غير صالحة.' });
      return;
    }

    const studentDiagnosis = String(body.studentDiagnosis || '').trim().slice(0, 800);
    const studentPlan = String(body.studentPlan || '').trim().slice(0, 2000);
    if (!studentDiagnosis && !studentPlan) {
      res.status(400).json({ error: 'يرجى كتابة التشخيص أو خطة العلاج للتقييم.' });
      return;
    }

    const rawHistory = Array.isArray(body.history) ? body.history : [];
    const historyText = rawHistory
      .slice(-30)
      .map((m) => {
        const msg = (m || {}) as Record<string, unknown>;
        return `${msg.role === 'student' ? 'الطالب' : 'المريض'}: ${String(msg.text || '').slice(0, 400)}`;
      })
      .join('\n');

    const testsText = Array.isArray(body.orderedTests)
      ? body.orderedTests
          .slice(0, 15)
          .map((t) => {
            const o = (t || {}) as Record<string, unknown>;
            return `- ${String(o.label || '')}: ${String(o.result || '').slice(0, 250)}`;
          })
          .join('\n')
      : 'لم يطلب فحوصات';

    const prompt = `أنت مقيم طبي أكاديمي في محاكاة MediRef AR (الآن فقط انتهى دور المريض وتُعرض بطاقة التقييم العلمي).
بيانات الحالة المرجعية:
- التخصص: ${state.specialty} | المستوى: ${state.level} | النمط: ${state.format}
- عنوان الحالة: ${state.caseTitle}
- التشخيص المرجعي الصحيح: ${state.hiddenDiagnosis}
- التفاصيل السريرية: ${state.clinicalTruthSummary}
- العلامات الحرجة المتوقعة: ${state.expectedRedFlags.join(' · ')}

أداء المتدرب:
- الأسئلة والحوار:
${historyText || 'لم يطرح أسئلة'}
- الفحوصات المطلوبة:
${testsText}
- تشخيص المتدرب: ${studentDiagnosis}
- خطة العلاج والجرعات التي كتبها المتدرب: ${studentPlan}

قواعد الأمانة العلمية الصارمة:
1. التزم فقط ببروتوكولات AHA و NICE و WHO المعتمدة. لا تؤلف أي معلومة أو جرعة من عندك.
2. إذا لم تكن متأكداً من جرعة دقيقة أو تفصيل علاجي، اكتب بوضوح: "هذه النقطة تحتاج مراجعة استشاري" ولا تخمن أبداً.
3. قيّم الأداء بدقة من 100 (score) مراعياً مستوى المتدرب (${state.level}) ونمط (${state.format}).
4. اذكر نقاط القوة (strengths)، والأخطاء الخطيرة أو ما تم تفويته من Red Flags (في redFlags).
5. في references، اذكر المرجع العلمي لكل معلومة مهمة من (AHA أو NICE أو WHO فقط مع اسم البروتوكول/السنة) لكي يراجعها الطالب بنفسه.
6. للتدريب التعليمي فقط، ولا تصف جرعة لمريض حقيقي (إذا ذُكرت بيانات مريض حقيقي اكتب "راجع طبيبك").`;

    try {
      const response = await generateWithFallback(ai, {
        contents: prompt,
        thinkingLevel: ThinkingLevel.HIGH,
        responseMimeType: 'application/json',
        responseSchema: simEvalSchema,
      });

      const parsed = parseJsonSafe(response.text, {
        score: 60,
        correctDiagnosis: state.hiddenDiagnosis,
        recommendedManagement:
          'يرجى مراجعة البروتوكول المعتمد — هذه النقطة تحتاج مراجعة استشاري.',
        strengths: ['تم إكمال خطوات التقييم الأساسية'],
        redFlags: state.expectedRedFlags,
        references: [
          {
            point: 'مراجعة البروتوكول السريري المعتمد للحالة',
            source: 'WHO / NICE / AHA Guidelines',
          },
        ],
        summaryFeedback: 'تم تقييم الحالة تعليمياً.',
      });

      const scoreNum = Math.min(100, Math.max(0, Math.round(Number(parsed.score) || 0)));
      const refs = Array.isArray(parsed.references)
        ? parsed.references
            .map((r) => ({
              point: String(r?.point || '').trim().slice(0, 300),
              source: String(r?.source || '').trim().slice(0, 160),
            }))
            .filter(
              (r) =>
                r.point &&
                r.source &&
                /(AHA|NICE|WHO)/i.test(r.source)
            )
        : [];

      if (refs.length === 0) {
        refs.push({
          point: 'مراجعة التدبير السريري وفق الأدلة الإرشادية المعتمدة',
          source: 'NICE / AHA / WHO Clinical Guidelines',
        });
      }

      res.json({
        score: scoreNum,
        caseTitle: state.caseTitle,
        correctDiagnosis:
          String(parsed.correctDiagnosis || state.hiddenDiagnosis)
            .trim()
            .slice(0, 300),
        recommendedManagement:
          String(parsed.recommendedManagement || '').trim().slice(0, 2000),
        strengths: Array.isArray(parsed.strengths)
          ? parsed.strengths.map((x) => String(x).trim().slice(0, 250)).filter(Boolean)
          : [],
        redFlags: Array.isArray(parsed.redFlags)
          ? parsed.redFlags.map((x) => String(x).trim().slice(0, 250)).filter(Boolean)
          : [],
        references: refs,
        summaryFeedback: String(parsed.summaryFeedback || '').trim().slice(0, 1200),
      });
    } catch (err: unknown) {
      const formatted = formatGeminiError(err, 'تعذر تقييم أداء المحاكاة');
      res.status(formatted.status).json({ error: formatted.message });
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
