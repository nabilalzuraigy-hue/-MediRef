import React, { useState } from 'react';
import {
  Wifi,
  WifiOff,
  CheckCircle2,
  ArrowRight,
  Loader2,
  ShieldCheck,
  User,
  Phone,
} from 'lucide-react';
import { FirestoreUserService } from '../services/firestoreSync';
import { TrialService } from '../services/storage';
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
  const [step, setStep] = useState<'pledge' | 'register'>('pledge');
  const [name, setName] = useState(() =>
    TrialService.getDoctorName() === 'دكتور' ? '' : TrialService.getDoctorName()
  );
  const [phone, setPhone] = useState(() => TrialService.getDoctorPhone());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleEnterApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    if (cleanName.length < 2) {
      setError('يرجى كتابة اسم الطبيب.');
      return;
    }
    if (cleanPhone.length < 6) {
      setError('يرجى إدخال رقم تلفون صحيح.');
      return;
    }

    setLoading(true);
    const uid = TrialService.ensureTrialStarted(cleanName, cleanPhone);
    const profile = await FirestoreUserService.ensureUserProfile(
      uid,
      cleanName,
      cleanPhone
    );
    if (profile) {
      TrialService.syncFromFirestoreUser(profile);
    }
    setLoading(false);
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
              {/* Scientific Integrity Screen before registration — 90x90 centered at top */}
              <div className="flex flex-col items-center text-center space-y-3 pb-4 border-b border-slate-100">
                <MediRefIcon size={90} />
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    أمانة علمية - اقرأ بعناية
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    يرجى قراءة ضوابط الأمانة العلمية كاملة والموافقة عليها للمتابعة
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
                onClick={() => setStep('register')}
                className="w-full py-4 px-6 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                <CheckCircle2 className="w-5 h-5" />
                <span>قرأت ووافقت</span>
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleEnterApp(e)} className="space-y-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    أهلا بك دكتور - تسجيل سريع
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    تمت الموافقة على الأمانة العلمية · تجربة مجانية لمدة 15 يوم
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-doctor-name"
                    className="block text-xs font-bold text-slate-700"
                  >
                    اسم الطبيب
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-doctor-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="د. محمد أحمد"
                      className="w-full pr-10 pl-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00695C]"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-doctor-phone"
                    className="block text-xs font-bold text-slate-700"
                  >
                    رقم التلفون
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reg-doctor-phone"
                      type="tel"
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="77xxxxxxx"
                      className="w-full pr-10 pl-4 py-3 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00695C] text-right"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="bg-teal-50/60 border border-teal-200/80 rounded-2xl p-4 flex items-start gap-3 text-xs text-slate-700 leading-relaxed">
                <ShieldCheck className="w-5 h-5 text-[#00695C] shrink-0 mt-0.5" />
                <span>
                  يُحفظ ملف الاشتراك ونتائج الفحوصات المجهولة الهوية في Firestore، بينما تبقى صور الفحوصات وملفات المرضى في جهازك فقط.
                </span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-4 px-6 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] disabled:bg-slate-300 disabled:text-slate-500 rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-3"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>جاري تجهيز الحساب...</span>
                  </>
                ) : (
                  <span>دخول وبدء التجربة المجانية (15 يوم)</span>
                )}
              </button>

              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>أوفلاين: المكتبة + الأدوية + الحاسبات + ملفات المرضى</span>
                </div>
                <div className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-[#00897B] shrink-0" />
                  <span>أونلاين: التحليل + قراءة الصور + التحديثات الأسبوعية</span>
                </div>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
