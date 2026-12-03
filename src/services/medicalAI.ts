import type { ExamItem, GuidelineUpdate } from '../types/medical';

const PENDING_GEMINI_KEY_MESSAGE =
  'تم إلغاء Firebase AI Logic بنجاح. هذه الميزة ستُفعل فور ربط مفتاح Gemini الخاص بك في الخطوة القادمة.';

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

    return {
      error: PENDING_GEMINI_KEY_MESSAGE,
    };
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

    return {
      error: `${PENDING_GEMINI_KEY_MESSAGE} (تم ضغط ${params.images.length} صورة وحفظها محلياً في ذاكرة الهاتف بنجاح).`,
    };
  },

  async fetchWeeklyUpdates(): Promise<{
    updates: GuidelineUpdate[];
    error?: string;
  }> {
    return {
      updates: [],
      error: PENDING_GEMINI_KEY_MESSAGE,
    };
  },
};
