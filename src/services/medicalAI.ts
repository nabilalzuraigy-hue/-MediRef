import type { ExamItem, GuidelineUpdate } from '../types/medical';

interface AnalyzeCaseApiResponse {
  text?: string;
  criticalFlag?: boolean;
  criticalAlert?: string;
  thinkingLevelUsed?: 'MEDIUM' | 'HIGH';
  needsDeepReview?: boolean;
  error?: string;
}

interface AnalyzeExamApiResponse {
  criticalFlag?: boolean;
  criticalAlert?: string;
  items?: ExamItem[];
  summaryText?: string;
  thinkingLevelUsed?: 'MEDIUM' | 'HIGH';
  filesCount?: number;
  needsDeepReview?: boolean;
  error?: string;
}

interface WeeklyUpdatesApiResponse {
  updates?: GuidelineUpdate[];
  error?: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok && !data.error) {
    return { error: `تعذر الاتصال بالخادم (${res.status})` } as T;
  }
  return data;
}

export const GeminiMedicalService = {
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
    if (!params.symptoms.trim() && !params.labs.trim() && !params.bp.trim()) {
      return {
        error: 'يرجى إدخال الأعراض أو التحاليل أو الضغط على الأقل للتحليل المرجعي.',
      };
    }

    try {
      params.onStatus?.(
        'جاري تحليل الحالة ومقارنتها بالمراجع المعتمدة...',
        'MEDIUM'
      );

      const first = await postJson<AnalyzeCaseApiResponse>(
        '/api/ai/analyze-case',
        {
          age: params.age,
          sex: params.sex,
          symptoms: params.symptoms,
          labs: params.labs,
          bp: params.bp,
          deepAudit: false,
        }
      );

      if (first.error) {
        return { error: first.error };
      }

      if (first.needsDeepReview) {
        params.onStatus?.(
          '⚠️ تم رصد مؤشرات حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التحليل المعمّق (High)...',
          'HIGH'
        );

        const second = await postJson<AnalyzeCaseApiResponse>(
          '/api/ai/analyze-case',
          {
            age: params.age,
            sex: params.sex,
            symptoms: params.symptoms,
            labs: params.labs,
            bp: params.bp,
            deepAudit: true,
            preliminaryAlert: first.criticalAlert || '',
          }
        );

        if (!second.error && second.text) {
          return {
            text: second.text,
            criticalFlag: Boolean(second.criticalFlag),
            criticalAlert: second.criticalAlert || first.criticalAlert || '',
            thinkingLevelUsed: 'HIGH',
          };
        }
      }

      return {
        text: first.text || 'لا يوجد رد - راجع الطبيب',
        criticalFlag: Boolean(first.criticalFlag),
        criticalAlert: first.criticalAlert || '',
        thinkingLevelUsed: first.thinkingLevelUsed || 'MEDIUM',
      };
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة التحليل';
      return {
        error: `تعذر إتمام التحليل: ${msg} - لا تعتمد على نتيجة غير مكتملة`,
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
    if (params.images.length === 0) {
      return { error: 'يرجى اختيار صورة أو ملف PDF للفحص أولا.' };
    }
    if (params.images.length > 5) {
      return {
        error:
          'الحد الأقصى للفحص الواحد هو 5 صور أو 5 صفحات PDF لنفس المريض في نفس اليوم.',
      };
    }

    try {
      params.onStatus?.(
        'جاري قراءة الفحص ومقارنته بالمراجع المعتمدة...',
        'MEDIUM'
      );

      const first = await postJson<AnalyzeExamApiResponse>(
        '/api/ai/analyze-exam',
        {
          images: params.images,
          imageType: params.imageType,
          deepAudit: false,
        }
      );

      if (first.error) {
        return { error: first.error };
      }

      let finalRes = first;
      if (first.needsDeepReview) {
        params.onStatus?.(
          '⚠️ توجد قيم حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التحليل العميق (High)...',
          'HIGH'
        );

        const second = await postJson<AnalyzeExamApiResponse>(
          '/api/ai/analyze-exam',
          {
            images: params.images,
            imageType: params.imageType,
            deepAudit: true,
            preliminaryAlert: first.criticalAlert || '',
          }
        );

        if (!second.error && second.summaryText) {
          finalRes = second;
        }
      }

      return {
        data: {
          criticalFlag: Boolean(finalRes.criticalFlag),
          criticalAlert: finalRes.criticalAlert || '',
          items: Array.isArray(finalRes.items) ? finalRes.items : [],
          summaryText: finalRes.summaryText || 'قراءة مرجعية مكتملة.',
          thinkingLevelUsed:
            finalRes.thinkingLevelUsed === 'HIGH' ? 'HIGH' : 'MEDIUM',
          filesCount: finalRes.filesCount || params.images.length,
        },
      };
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'تعذر قراءة الفحص حالياً';
      return { error: `تعذر إتمام القراءة: ${msg}` };
    }
  },

  async fetchWeeklyUpdates(): Promise<{
    updates: GuidelineUpdate[];
    error?: string;
  }> {
    try {
      const res = await postJson<WeeklyUpdatesApiResponse>(
        '/api/ai/weekly-updates',
        {}
      );
      if (res.error) {
        return { updates: [], error: res.error };
      }
      return { updates: Array.isArray(res.updates) ? res.updates : [] };
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'تعذر جلب التحديثات الأسبوعية';
      return { updates: [], error: `خطأ: ${msg}` };
    }
  },

  async startSimulation(params: {
    specialty: string;
    level: string;
    format: string;
    seedContext?: string;
  }): Promise<{
    caseId?: string;
    patientOpening?: string;
    vitals?: string;
    hiddenStateToken?: string;
    error?: string;
  }> {
    try {
      return await postJson('/api/ai/sim/start', params);
    } catch (err: unknown) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'تعذر بدء جلسة المحاكاة، يرجى المحاولة مرة أخرى.',
      };
    }
  },

  async interactSimulation(params: {
    hiddenStateToken: string;
    actionType: 'chat' | 'order_test';
    studentMessage?: string;
    orderedTestId?: string;
    history: Array<{ role: string; text: string }>;
    orderedTests: Array<{ id: string; label: string; result: string }>;
  }): Promise<{
    reply?: string;
    testResult?: { id: string; label: string; result: string };
    limitReached?: boolean;
    error?: string;
  }> {
    try {
      return await postJson('/api/ai/sim/interact', params);
    } catch (err: unknown) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'تعذر التواصل مع المريض الافتراضي، يرجى المحاولة مرة أخرى.',
      };
    }
  },

  async evaluateSimulation(params: {
    hiddenStateToken: string;
    studentDiagnosis: string;
    studentPlan: string;
    history: Array<{ role: string; text: string }>;
    orderedTests: Array<{ id: string; label: string; result: string }>;
  }): Promise<{
    score?: number;
    caseTitle?: string;
    correctDiagnosis?: string;
    recommendedManagement?: string;
    strengths?: string[];
    redFlags?: string[];
    references?: Array<{ point: string; source: string }>;
    summaryFeedback?: string;
    error?: string;
  }> {
    try {
      return await postJson('/api/ai/sim/evaluate', params);
    } catch (err: unknown) {
      return {
        error:
          err instanceof Error
            ? err.message
            : 'تعذر تقييم المحاكاة، يرجى المحاولة مرة أخرى.',
      };
    }
  },
};
