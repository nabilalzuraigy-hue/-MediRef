import React, { useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Copy,
  Check,
  Lock,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { MedicalAIService, PatientService } from '../services/storage';

interface AnalyzeScreenProps {
  offlineLocked: boolean;
  onOpenSubscription: () => void;
}

export const AnalyzeScreen: React.FC<AnalyzeScreenProps> = ({
  offlineLocked,
  onOpenSubscription,
}) => {
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('ذكر');
  const [symptoms, setSymptoms] = useState('');
  const [labs, setLabs] = useState('');
  const [bp, setBp] = useState('');
  const [result, setResult] = useState('');
  const [criticalAlert, setCriticalAlert] = useState('');
  const [thinkingUsed, setThinkingUsed] = useState<'MEDIUM' | 'HIGH'>('MEDIUM');
  const [statusMessage, setStatusMessage] = useState('');
  const [isEscalatedHigh, setIsEscalatedHigh] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const patients = PatientService.getAll();

  const handleLoadPatient = (patientId: string) => {
    const found = patients.find((p) => p.id === patientId);
    if (!found) return;
    setAge(found.age > 0 ? String(found.age) : '');
    setSex(found.sex || 'ذكر');
    const latestVisit = found.visits[found.visits.length - 1];
    if (latestVisit) {
      setSymptoms(latestVisit.symptoms || '');
      setLabs(latestVisit.labs || '');
      setBp(latestVisit.bp || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResult('');
    setCriticalAlert('');
    setIsEscalatedHigh(false);
    setStatusMessage('جاري التحليل بمستوى التفكير المتوازن (Medium)...');
    setLoading(true);
    const res = await MedicalAIService.analyzeCase({
      age,
      sex,
      symptoms,
      labs,
      bp,
      onStatus: (msg, level) => {
        setStatusMessage(msg);
        if (level === 'HIGH') {
          setIsEscalatedHigh(true);
        }
      },
    });
    setLoading(false);
    if (res.error) {
      setError(res.error);
    } else if (res.text) {
      setResult(res.text);
      setCriticalAlert(res.criticalAlert || '');
      setThinkingUsed(res.thinkingLevelUsed || 'MEDIUM');
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (offlineLocked) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          تحليل الحالة بالذكاء متاح في الاشتراك الكامل
        </h2>
        <p className="text-sm text-slate-600">
          أنت تعمل حاليا في الوضع الأوفلاين المجاني (المكتبة والأدوية والحاسبات وملفات المرضى). فعّل الاشتراك السنوي للوصول لميزات الذكاء السحابية.
        </p>
        <button
          type="button"
          onClick={onOpenSubscription}
          className="px-5 py-2.5 text-sm font-bold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors"
        >
          عرض الاشتراك السنوي
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          تحليل حالة - أونلاين - مرجعي فقط
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          مقارنة سريرية مرجعية مقيدة بمصادر Mayo · AHA · ADA · KDIGO · WHO · GINA · GOLD (بدون أسئلة تعليمية)
        </p>
      </div>

      <div className="bg-red-50/90 border border-red-200 rounded-2xl shadow-sm p-4 flex items-start gap-2.5 text-xs font-semibold text-red-900">
        <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
        <span>
          ⛔ إذا ألم صدر + تعرق + ضيق نفس، أو SpO2 أقل من 90، توجه للطوارئ فورا، لا تنتظر الذكاء.
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-4"
        >
          {patients.length > 0 && (
            <div>
              <label
                htmlFor="load-patient"
                className="block text-xs font-semibold text-slate-600 mb-1.5"
              >
                تعبئة سريعة من ملفات المرضى (بدون إرسال الاسم)
              </label>
              <select
                id="load-patient"
                defaultValue=""
                onChange={(e) => handleLoadPatient(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="">اختر مريضا لتعبئة آخر بياناته...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.age} سنة)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="case-age"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                العمر
              </label>
              <input
                id="case-age"
                type="number"
                min={0}
                max={120}
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="مثال: 45"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="case-sex"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                الجنس
              </label>
              <select
                id="case-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              >
                <option value="ذكر">ذكر</option>
                <option value="أنثى">أنثى</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="case-bp"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              الضغط - مثال: 135/85
            </label>
            <input
              id="case-bp"
              type="text"
              value={bp}
              onChange={(e) => setBp(e.target.value)}
              placeholder="135/85"
              dir="ltr"
              className="w-full px-3 py-2 text-sm text-right font-mono tabular-nums bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label
              htmlFor="case-symptoms"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              الأعراض
            </label>
            <textarea
              id="case-symptoms"
              rows={3}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              placeholder="مثال: صداع، دوخة، إرهاق مستمر منذ أسبوع"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div>
            <label
              htmlFor="case-labs"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              التحاليل - مثال: HbA1c 7.2, Creatinine 1.4
            </label>
            <textarea
              id="case-labs"
              rows={3}
              value={labs}
              onChange={(e) => setLabs(e.target.value)}
              placeholder="HbA1c 7.2, Creatinine 1.4, Potassium 4.5"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-5 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] rounded-2xl shadow-sm hover:opacity-95 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري التحليل المرجعي...</span>
              </>
            ) : (
              <>
                <BrainCircuit className="w-4 h-4" />
                <span>تحليل بالذكاء - مرجعي فقط</span>
              </>
            )}
          </button>

          <p className="text-xs text-red-700 leading-relaxed">
            تنبيه: تحليل مرجعي تعليمي. ليس تشخيصا نهائيا. ليس دواء بجرعة لشخص محدد. القرار للطبيب.
          </p>
        </form>

        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 min-h-[360px] flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              نتيجة القراءة المرجعية
            </h3>
            {result && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-slate-500">
                  التفكير: {thinkingUsed}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ النص</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-600 gap-3 py-12 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
              <p className="text-sm font-semibold">{statusMessage}</p>
              {isEscalatedHigh && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-bold text-red-800 max-w-md">
                  ⚠️ الفحص معقد بسبب مؤشرات حرجة وخطيرة وسيأخذ وقتاً أطول لإجراء التحليل المعمّق.
                </div>
              )}
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">
              {error}
            </div>
          ) : result ? (
            <div className="space-y-4">
              {criticalAlert && (
                <div className="bg-red-600 text-white rounded-2xl p-4 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <p className="text-xs font-bold leading-relaxed">{criticalAlert}</p>
                </div>
              )}
              <div className="text-sm text-slate-800 whitespace-pre-wrap leading-7 select-text">
                {result}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-center text-sm text-slate-500 py-12">
              أدخل الأعراض أو التحاليل واضغط &quot;تحليل بالذكاء - مرجعي فقط&quot; لعرض الملخص والاحتمالات والمصادر.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
