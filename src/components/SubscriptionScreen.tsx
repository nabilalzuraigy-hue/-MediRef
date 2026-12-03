import React from 'react';
import { Lock, CheckCircle2, ArrowRight } from 'lucide-react';
import { TrialService } from '../services/storage';
import { MediRefIcon } from './MediRefIcon';

interface SubscriptionScreenProps {
  trialExpired: boolean;
  isSubscribed: boolean;
  onSubscribed: () => void;
  onContinueOffline: () => void;
  onBack?: () => void;
}

export const SubscriptionScreen: React.FC<SubscriptionScreenProps> = ({
  trialExpired,
  isSubscribed,
  onSubscribed,
  onContinueOffline,
  onBack,
}) => {
  const handleSubscribe = () => {
    TrialService.activateSubscription();
    onSubscribed();
  };

  const handleOfflineOnly = () => {
    TrialService.continueOfflineLimited();
    onContinueOffline();
  };

  return (
    <div className="min-h-screen bg-white flex flex-col">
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
                : 'للاستمرار في استخدام الذكاء الطبي وقراءة الأشعة والتحديثات الأسبوعية، اشترك في السنة الكاملة.'}
            </p>
          </div>

          <div className="bg-teal-50/80 border border-teal-200 rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm font-bold text-[#00695C]">اشتراك سنوي</p>
            <p className="text-2xl md:text-3xl font-bold text-[#00695C] tabular-nums">
              10,000 ريال يمني في السنة
            </p>
            <p className="text-sm font-semibold text-teal-800">
              10,000 ريال في السنة - أقل من 833 ريال في الشهر
            </p>
            <p className="text-sm text-slate-700 pt-3 border-t border-teal-200/80 leading-relaxed">
              يشمل: مكتبة تحاليل محدثة + 42 دواء معتمدا + حاسبات سريرية + ملفات مرضى أوفلاين + تحليل ذكاء مرجعي + قراءة أشعة + تحديثات أسبوعية من جهات معتمدة
            </p>
          </div>

          <div className="space-y-3">
            {!isSubscribed && (
              <button
                type="button"
                onClick={handleSubscribe}
                className="w-full py-3.5 px-5 text-base font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-2xl shadow-sm transition-colors"
              >
                اشترك الآن - 10,000 ريال في السنة
              </button>
            )}

            <button
              type="button"
              onClick={handleOfflineOnly}
              className="w-full py-3 px-5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-2xl transition-colors"
            >
              أكمل في الوضع الأوفلاين المجاني - المكتبة فقط
            </button>
          </div>

          <p className="text-xs text-slate-500 text-center">
            ملاحظة: الدفع يربط لاحقا مع بوابات الدفع المعتمدة. التفعيل الآن تجريبي.
          </p>
        </div>
      </div>
    </div>
  );
};
