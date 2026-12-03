import React, { useState } from 'react';
import {
  Wifi,
  WifiOff,
  CheckCircle2,
  ArrowRight,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { signInWithGoogle } from '../firebase';
import { MediRefIcon } from './MediRefIcon';

export const SCIENTIFIC_INTEGRITY_POINTS = [
  'هذا التطبيق مرجعي تعليمي فقط، وليس تشخيصا نهائيا، وليس بديلا عن الطبيب، وليس بديلا عن UpToDate.',
  'لا تصرف دواء بناء على التطبيق فقط. الجرعة يحددها الطبيب حسب وزن المريض وكليته وكبده وحساسيته.',
  'لا تستخدم التطبيق من نفسك كمريض. إذا عندك أعراض، راجع الطبيب أو الطوارئ.',
  'إذا ظهرت علامة خطر، توجه للطوارئ فورا، لا تنتظر التطبيق.',
  'قراءة الأشعة مرجعية، والتقرير الرسمي للطبيب المختص فقط.',
  'كل معلومة لها مصدر + سنة + تاريخ مراجعة. إذا ظهر "قديم - تحقق" لا تعتمد عليها وحدها.',
  'بيانات المرضى في جهازك فقط، ولا ترسل للإنترنت.',
] as const;

interface AuthScreenProps {
  onSuccess: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [step, setStep] = useState<'pledge' | 'google'>('pledge');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setLoading(true);
    const res = await signInWithGoogle();
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    onSuccess();
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Header: 48x48 Icon + MediRef AR + مرجع سريري بالعربي on the right */}
      <header className="sticky top-0 z-30 h-20 bg-[#00695C] text-white shadow-sm px-4 md:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 shrink-0">
          <MediRefIcon size={48} />
          <div className="text-right">
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              MediRef AR
            </h1>
            <p className="text-xs text-teal-100">مرجع سريري بالعربي</p>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 md:p-8 bg-slate-50/50">
        <div className="w-full max-w-3xl bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 md:p-10">
          {step === 'pledge' ? (
            <div className="space-y-6">
              {/* Place 3: Scientific Integrity Screen before registration — 90x90 centered at top */}
              <div className="flex flex-col items-center text-center space-y-3 pb-4 border-b border-slate-100">
                <MediRefIcon size={90} />
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    أمانة علمية - اقرأ بعناية
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    يرجى قراءة ضوابط الأمانة العلمية كاملة والموافقة عليها للمتابعة إلى تسجيل الدخول
                  </p>
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 md:p-6 space-y-3">
                <ol className="space-y-3 text-sm md:text-[15px] text-slate-800 leading-relaxed list-decimal list-inside">
                  {SCIENTIFIC_INTEGRITY_POINTS.map((point, idx) => (
                    <li key={idx} className="leading-7">
                      {point}
                    </li>
                  ))}
                </ol>
                <p className="text-xs text-slate-600 pt-3 border-t border-slate-200">
                  المراجع المعتمدة فقط: Mayo · AHA 2026 · ADA 2026 · KDIGO 2024 · WHO · GINA 2026 · GOLD 2026 · ACR · FDA · مصدر ADA.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setStep('google')}
                className="w-full py-4 px-6 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>قرأت ووافقت</span>
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    أهلا بك دكتور - تسجيل الدخول بحساب Google
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    تمت الموافقة على الأمانة العلمية · المصادقة عبر Firebase Auth (Google فقط)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('pledge')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00695C] hover:underline shrink-0"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>مراجعة الأمانة العلمية</span>
                </button>
              </div>

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-xs font-semibold text-red-800">
                  {error}
                </div>
              )}

              <div className="bg-teal-50/60 border border-teal-200/80 rounded-2xl p-5 flex items-start gap-3 text-xs text-slate-700 leading-relaxed">
                <ShieldCheck className="w-5 h-5 text-[#00695C] shrink-0 mt-0.5" />
                <span>
                  يُستخدم حساب Google للمصادقة الآمنة وتشغيل Firebase AI Logic وحفظ نصوص الفحوصات في Firestore (`exams` و`weekly_updates`)، بينما تبقى صور الفحوصات وملفات المرضى في جهازك فقط.
                </span>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleGoogleSignIn()}
                className="w-full py-4 px-6 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] disabled:bg-slate-300 disabled:text-slate-500 rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-3"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>جاري تسجيل الدخول عبر Google...</span>
                  </>
                ) : (
                  <span>تسجيل الدخول بحساب Google</span>
                )}
              </button>

              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>أوفلاين: المكتبة + الأدوية + الحاسبات + ملفات المرضى</span>
                </div>
                <div className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-[#00897B] shrink-0" />
                  <span>أونلاين: الذكاء + قراءة الصور + التحديثات الأسبوعية</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
