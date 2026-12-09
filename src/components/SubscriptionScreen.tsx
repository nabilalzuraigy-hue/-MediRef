import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Loader2,
  Lock,
  Phone,
  Wallet,
} from 'lucide-react';
import { FirestoreUserService } from '../services/firestoreSync';
import { TrialService } from '../services/storage';
import { MediRefIcon } from './MediRefIcon';

const JAIB_WALLET_NUMBER = '773143897';

interface SubscriptionScreenProps {
  doctorUid: string;
  doctorName: string;
  trialExpired: boolean;
  isSubscribed: boolean;
  paymentRequested: boolean;
  initialPhone?: string;
  onPaymentRequested: () => void;
  onContinueOffline: () => void;
  onBack?: () => void;
  onLogoTap?: () => void;
}

export const SubscriptionScreen: React.FC<SubscriptionScreenProps> = ({
  doctorUid,
  doctorName,
  trialExpired,
  isSubscribed,
  paymentRequested,
  initialPhone = '',
  onPaymentRequested,
  onContinueOffline,
  onBack,
  onLogoTap,
}) => {
  const [phone, setPhone] = useState(
    () => initialPhone || TrialService.getDoctorPhone()
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(paymentRequested);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(JAIB_WALLET_NUMBER);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleRequestActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmedPhone = phone.trim();
    if (trimmedPhone.length < 6) {
      setError('يرجى إدخال رقم التلفون للتواصل وتأكيد التفعيل.');
      return;
    }

    setSubmitting(true);
    const res = await FirestoreUserService.requestPaymentActivation(
      doctorUid,
      doctorName,
      trimmedPhone
    );
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'تعذر إرسال طلب التفعيل، يرجى المحاولة مرة أخرى.');
      return;
    }

    TrialService.markPaymentRequested(trimmedPhone);
    setSubmitted(true);
    onPaymentRequested();
  };

  const handleOfflineOnly = () => {
    TrialService.continueOfflineLimited();
    onContinueOffline();
  };

  const showPendingBanner = !isSubscribed && (submitted || paymentRequested);

  return (
    <div className="min-h-screen bg-white flex flex-col">
      <header className="sticky top-0 z-30 h-20 bg-[#00695C] text-white shadow-sm px-4 md:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 shrink-0">
          <div onClick={onLogoTap} className="cursor-pointer select-none">
            <MediRefIcon size={48} />
          </div>
          <div className="text-right">
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              MediRef AR
            </h1>
            <p className="text-xs text-teal-100">مرجع سريري بالعربي</p>
          </div>
        </div>
      </header>

      <div className="flex-1 bg-slate-50/50 flex items-center justify-center p-4 md:p-8">
        <div className="w-full max-w-xl bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 md:p-8 space-y-6">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للتطبيق</span>
            </button>
          )}

          <div className="flex flex-col items-center text-center space-y-2.5">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              {isSubscribed ? (
                <CheckCircle2 className="w-7 h-7 text-[#00897B]" />
              ) : (
                <Lock className="w-7 h-7" />
              )}
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              {isSubscribed
                ? 'اشتراكك السنوي مفعل'
                : trialExpired
                ? 'انتهت تجربتك المجانية'
                : 'الاشتراك السنوي الكامل'}
            </h2>
            <p className="text-sm text-slate-600">
              {isSubscribed
                ? 'جميع الميزات الأوفلاين والأونلاين متاحة لك بالكامل.'
                : 'للاستمرار في استخدام مختبر الحالة السريرية وقراءة الفحوصات والتحديثات الأسبوعية بعد انتهاء التجربة المجانية.'}
            </p>
          </div>

          <div className="bg-teal-50/80 border border-teal-200 rounded-2xl p-6 text-center space-y-3">
            <p className="text-xl md:text-2xl font-bold text-[#00695C] tabular-nums">
              اشتراك سنة كاملة: 10,000 ريال يمني فقط
            </p>
            <div className="bg-white border border-teal-200 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-center gap-2 text-sm font-bold text-slate-800">
                <Wallet className="w-4 h-4 text-[#00695C]" />
                <span>ادفع عبر محفظة جيب إلى الرقم:</span>
                <span className="font-mono text-base text-[#00695C]" dir="ltr">
                  {JAIB_WALLET_NUMBER}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyNumber()}
                  aria-label="نسخ رقم محفظة جيب"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-[#00695C] bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
                </button>
              </div>
              <p className="text-xs font-semibold text-slate-600">
                بعد الدفع، اضغط زر: لقد دفعت، اطلب التفعيل
              </p>
            </div>
            <p className="text-xs text-slate-700 pt-2 border-t border-teal-200/80 leading-relaxed">
              يشمل: مكتبة تحاليل محدثة + 42 دواء معتمدا + حاسبات سريرية + ملفات مرضى أوفلاين + مختبر الحالة السريرية والمحاكاة + قراءة الفحوصات + تحديثات أسبوعية من جهات معتمدة
            </p>
          </div>

          {showPendingBanner && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-start gap-3 text-sm font-bold text-emerald-900">
              <Clock className="w-5 h-5 text-[#00695C] shrink-0 mt-0.5" />
              <span>تم استلام طلبك، سيتم تفعيل حسابك خلال ساعات</span>
            </div>
          )}

          {!isSubscribed && (
            <form
              onSubmit={(e) => void handleRequestActivation(e)}
              className="space-y-3"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="doctor-phone"
                  className="block text-xs font-bold text-slate-700"
                >
                  رقم التلفون (للتواصل وتأكيد التفعيل)
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="doctor-phone"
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

              {error && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs font-semibold text-red-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-5 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] disabled:bg-slate-300 rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-5 h-5 animate-spin" />}
                <span>لقد دفعت، اطلب التفعيل</span>
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={handleOfflineOnly}
            className="w-full py-3 px-5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-2xl transition-colors"
          >
            أكمل في الوضع الأوفلاين المجاني - المكتبة فقط
          </button>
        </div>
      </div>
    </div>
  );
};
