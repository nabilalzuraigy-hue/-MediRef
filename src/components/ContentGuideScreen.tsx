import React, { useState } from 'react';
import {
  FlaskConical,
  Stethoscope,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { MediRefIcon } from './MediRefIcon';

interface ContentGuideScreenProps {
  onComplete: () => void;
  onLogoTap?: () => void;
}

export const ContentGuideScreen: React.FC<ContentGuideScreenProps> = ({
  onComplete,
  onLogoTap,
}) => {
  const [slide, setSlide] = useState(0);
  const totalSlides = 3;

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Header: 48x48 Icon + MediRef AR + مرجع سريري بالعربي on the right */}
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
        <button
          type="button"
          onClick={onComplete}
          className="px-4 py-2 text-xs font-bold text-white bg-white/15 hover:bg-white/25 rounded-xl transition-colors whitespace-nowrap shrink-0"
        >
          تخطي الدليل
        </button>
      </header>

      <main className="flex-1 bg-slate-50/50 flex items-center justify-center p-4 md:p-8">
        <div className="w-full max-w-2xl bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 md:p-10 space-y-8">
          {slide === 0 && (
            <div className="flex flex-col items-center text-center space-y-5 py-4">
              <div className="p-3 rounded-3xl bg-teal-50 border border-teal-100 shadow-sm">
                <MediRefIcon size={112} animate />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">
                  أهلاً بك في دليل المستخدم — MediRef AR
                </h2>
                <p className="text-sm md:text-base text-slate-600 max-w-lg leading-relaxed">
                  مرجع سريري عربي تعليمي يعتمد فقط على الأدلة الطبية المعتمدة (AHA و NICE و WHO و ADA و KDIGO و Mayo و GINA و GOLD)، ويساعد الطبيب والطالب على المراجعة السريعة بأمانة علمية.
                </p>
              </div>
              <div className="bg-teal-50/80 border border-teal-200 rounded-2xl px-4 py-3 text-xs md:text-sm font-semibold text-[#00695C]">
                للتدريب التعليمي والمرجعي فقط — ليس تشخيصاً نهائياً والقرار السريري للطبيب
              </div>
            </div>
          )}

          {slide === 1 && (
            <div className="flex flex-col items-center text-center space-y-5 py-4">
              <div className="w-20 h-20 rounded-2xl bg-teal-50 text-[#00695C] flex items-center justify-center">
                <Stethoscope className="w-10 h-10" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">
                  مختبر الحالة السريرية وتبويب حالاتي
                </h2>
                <p className="text-sm md:text-base text-slate-600 max-w-xl leading-relaxed">
                  مساحة سريرية موحدة تضم: تحليل الحالة المرجعي، وقراءة وترجمة الفحوصات والصور، ومحاكاة المريض الافتراضي عبر 5 مراحل سريرية (في التدريب الحر أو وضع OSCE، أونلاين أو عبر 30 حالة جاهزة بدون إنترنت)، مع تبويب فرعي لحفظ نتائجك في &quot;حالاتي&quot; وتحميل نسخة احتياطية.
                </p>
              </div>

              <div className="w-full max-w-lg bg-slate-50 border border-slate-200 rounded-2xl p-4 text-right space-y-2 text-xs md:text-sm text-slate-800">
                <p className="font-bold text-[#00695C]">
                  المسموح به في التجربة المجانية:
                </p>
                <ul className="space-y-1.5 list-disc list-inside">
                  <li>تحليل حالة سريرية: مرة واحدة في اليوم.</li>
                  <li>قراءة وترجمة فحص: مرة واحدة في اليوم (حتى 5 صفحات أو صور في المرة الواحدة).</li>
                  <li>محاكاة مريض افتراضي: جلسة واحدة في اليوم (حتى 30 رسالة في الجلسة).</li>
                </ul>
              </div>
            </div>
          )}

          {slide === 2 && (
            <div className="flex flex-col items-center text-center space-y-5 py-4">
              <div className="w-20 h-20 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center">
                <FlaskConical className="w-10 h-10" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">
                  المراجع الطبية وملفات المرضى بدون إنترنت
                </h2>
                <p className="text-sm md:text-base text-slate-600 max-w-lg leading-relaxed">
                  تعمل بدون اتصال بالإنترنت في أي وقت: المكتبة الطبية، دليل 42 دواء معتمداً، الحاسبات السريرية، وملفات مرضاك الخاصة المحفوظة على جهازك فقط، بالإضافة إلى حزمة 30 حالة تدريبية في المحاكي.
                </p>
              </div>
              <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-xs text-red-900 font-semibold">
                إذا ظهرت علامة خطر على مريض حقيقي، توجه للطوارئ فوراً ولا تعتمد على التطبيق وحده.
              </div>
            </div>
          )}

          {/* Slide Indicators & Controls */}
          <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
            <button
              type="button"
              disabled={slide === 0}
              onClick={() => setSlide((s) => Math.max(0, s - 1))}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 disabled:cursor-not-allowed rounded-xl transition-colors"
            >
              <ArrowRight className="w-4 h-4" />
              <span>السابق</span>
            </button>

            <div className="flex items-center gap-2" aria-label="تقدم الشرائح">
              {Array.from({ length: totalSlides }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  aria-label={`الشريحة ${idx + 1}`}
                  onClick={() => setSlide(idx)}
                  className={`h-2.5 rounded-full transition-all ${
                    slide === idx ? 'w-7 bg-[#00695C]' : 'w-2.5 bg-slate-300'
                  }`}
                />
              ))}
            </div>

            {slide < totalSlides - 1 ? (
              <button
                type="button"
                onClick={() => setSlide((s) => Math.min(totalSlides - 1, s + 1))}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl transition-colors"
              >
                <span>التالي</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onComplete}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>ابدأ الاستخدام</span>
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
