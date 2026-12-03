import React, { useState } from 'react';
import {
  Phone,
  User,
  Wifi,
  WifiOff,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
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
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const canSubmit = name.trim().length > 0 && phone.trim().length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    TrialService.startTrial(name, phone);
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
                    يرجى قراءة ضوابط الأمانة العلمية كاملة والموافقة عليها للمتابعة إلى التسجيل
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
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    أهلا بك دكتور - تسجيل الدخول
                  </h2>
                  <p className="text-sm text-slate-600 mt-0.5">
                    تمت الموافقة على الأمانة العلمية · أدخل بياناتك لبدء التجربة المجانية الكاملة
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="doctor-name"
                    className="block text-sm font-semibold text-slate-800 mb-2"
                  >
                    اسم الدكتور *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="doctor-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="د. أحمد محمد"
                      className="w-full pr-10 pl-3.5 py-3 text-sm bg-white border border-slate-300 rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00897B] focus:border-[#00897B]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="doctor-phone"
                    className="block text-sm font-semibold text-slate-800 mb-2"
                  >
                    رقم الهاتف *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="doctor-phone"
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="77xxxxxxx"
                      dir="ltr"
                      className="w-full pr-10 pl-3.5 py-3 text-sm text-right bg-white border border-slate-300 rounded-2xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00897B] focus:border-[#00897B] tabular-nums"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={!canSubmit}
                className="w-full py-4 px-6 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] disabled:bg-slate-300 disabled:text-slate-500 disabled:cursor-not-allowed rounded-2xl shadow-sm transition-colors"
              >
                ابدأ تجربتك المجانية - 15 يوم
              </button>

              <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-600">
                <div className="flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>أوفلاين: المكتبة + الأدوية + الحاسبات + ملفات المرضى</span>
                </div>
                <div className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-[#00897B] shrink-0" />
                  <span>أونلاين: الذكاء + قراءة الصور + الجديد في الطب</span>
                </div>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
