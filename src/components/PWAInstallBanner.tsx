import React from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MediRefIcon } from './MediRefIcon';

export const PWAInstallBanner: React.FC = () => {
  const {
    isInstalled,
    isIOS,
    installStatus,
    showSuccessModal,
    install,
    markInstallComplete,
    closeManualGuide,
    closeSuccessModal,
  } = usePWAInstall();

  const isInstalling = installStatus === 'installing';

  return (
    <>
      {/* Pinned banner: hidden automatically when running inside installed standalone mode */}
      {!isInstalled && (
        <section
          aria-label="تثبيت التطبيق على الشاشة الرئيسية"
          className="mb-5 rounded-2xl border border-teal-200 bg-gradient-to-l from-teal-50 via-white to-emerald-50/70 p-3.5 sm:p-4 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="shrink-0 rounded-xl bg-[#00695C] p-1.5 shadow-sm">
                <MediRefIcon size={32} />
              </div>
              <div className="text-right space-y-0.5">
                <p className="text-sm font-bold text-slate-900">
                  ثبّت التطبيق أيقونة على سطح الشاشة بسهولة
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  للوصول السريع والعمل حتى عند انقطاع الإنترنت، وننصح دائماً بفتحه عبر النقر على الأيقونة.
                </p>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end">
              <button
                type="button"
                onClick={() => void install()}
                disabled={isInstalling}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#00695C] px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm hover:bg-[#00564B] active:scale-[0.99] disabled:opacity-80 disabled:cursor-wait transition"
              >
                {isInstalling ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>جاري التثبيت في الخلفية...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4 shrink-0" />
                    <span>تثبيت أيقونة التطبيق</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {isInstalling && (
            <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-teal-100/70 px-3 py-2 text-xs font-medium text-[#00695C]">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>جاري التثبيت في الخلفية، يرجى الانتظار قليلاً...</span>
            </div>
          )}
        </section>
      )}

      {/* Guided install modal for iOS Safari or browsers without one-click prompt */}
      {installStatus === 'manual_guide' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl border border-slate-200 text-right">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="rounded-xl bg-teal-50 p-2 text-[#00695C]">
                  <Smartphone className="w-5 h-5" />
                </div>
                <h3
                  id="pwa-guide-title"
                  className="text-base sm:text-lg font-bold text-slate-900"
                >
                  إضافة أيقونة التطبيق إلى الشاشة
                </h3>
              </div>
              <button
                type="button"
                onClick={closeManualGuide}
                aria-label="إغلاق"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm text-slate-700 leading-relaxed">
              {isIOS ? (
                <ol className="space-y-2.5 rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#00695C] text-xs font-bold text-white">
                      1
                    </span>
                    <span>
                      اضغط على زر <strong>المشاركة</strong>{' '}
                      <Share className="inline w-4 h-4 text-[#00695C] mx-0.5" />{' '}
                      في شريط المتصفح بالأسفل.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#00695C] text-xs font-bold text-white">
                      2
                    </span>
                    <span>
                      مرّر للأسفل واختر{' '}
                      <strong>إضافة إلى الصفحة الرئيسية</strong> ثم اضغط{' '}
                      <strong>إضافة</strong>.
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2.5 rounded-xl bg-slate-50 p-3.5 border border-slate-100">
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#00695C] text-xs font-bold text-white">
                      1
                    </span>
                    <span>
                      افتح قائمة المتصفح{' '}
                      <MoreVertical className="inline w-4 h-4 text-[#00695C]" />{' '}
                      في أعلى الشاشة.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#00695C] text-xs font-bold text-white">
                      2
                    </span>
                    <span>
                      اختر <strong>تثبيت التطبيق</strong> أو{' '}
                      <strong>إضافة إلى الشاشة الرئيسية</strong>.
                    </span>
                  </li>
                </ol>
              )}

              <p className="rounded-xl bg-teal-50/80 px-3 py-2 text-xs font-medium text-[#00695C]">
                ننصح دائماً بفتح التطبيق عبر النقر على الأيقونة من سطح الشاشة بعد إضافتها.
              </p>
            </div>

            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={markInstallComplete}
                className="flex-1 rounded-xl bg-[#00695C] py-2.5 px-4 text-sm font-bold text-white hover:bg-[#00564B] transition"
              >
                تمت إضافة الأيقونة
              </button>
              <button
                type="button"
                onClick={closeManualGuide}
                className="rounded-xl border border-slate-200 bg-white py-2.5 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Completion modal shown once installation finishes */}
      {showSuccessModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-installed-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-teal-100 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <h3
              id="pwa-installed-title"
              className="text-lg font-bold text-slate-900"
            >
              تم تثبيت التطبيق
            </h3>

            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              أصبحت أيقونة <strong className="text-[#00695C]">MediRef AR</strong> جاهزة الآن على سطح شاشة جهازك.
            </p>

            <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs sm:text-sm font-semibold text-[#00695C] leading-relaxed">
              ننصح دائماً بفتح التطبيق عبر النقر على الأيقونة للوصول السريع والعمل بسلاسة حتى عند انقطاع الإنترنت.
            </div>

            <button
              type="button"
              onClick={closeSuccessModal}
              className="mt-5 w-full rounded-xl bg-[#00695C] py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#00564B] transition"
            >
              حسناً
            </button>
          </div>
        </div>
      )}
    </>
  );
};
