import React, { useState } from 'react';
import {
  FlaskConical,
  BrainCircuit,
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
          {/* Slide Content */}
          {slide === 0 && (
            <div className="flex flex-col items-center text-center space-y-5 py-4">
              <div className="p-3 rounded-3xl bg-teal-50 border border-teal-100 shadow-sm">
                <MediRefIcon size={112} animate />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">
                  أهلا بك في دليل محتوى MediRef AR
                </h2>
                <p className="text-sm md:text-base text-slate-600 max-w-lg leading-relaxed">
                  مرجع سريري عربي مبني على الأمانة العلمية: لا معلومة بدون مصدر معتمد وسنة وتاريخ مراجعة، والقرار السريري دائما للطبيب.
                </p>
              </div>
              <div className="bg-teal-50/80 border border-teal-200 rounded-2xl px-4 py-3 text-xs md:text-sm font-semibold text-[#00695C]">
                مرجعي تعليمي فقط - ليس تشخيصا نهائيا - القرار للطبيب
              </div>
            </div>
          )}

          {slide === 1 && (
            <div className="flex flex-col items-center text-center space-y-5 py-4">
              <div className="w-20 h-20 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center">
                <FlaskConical className="w-10 h-10" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">
                  المكتبة والأدوية وملفات المرضى أوفلاين 100%
                </h2>
                <p className="text-sm md:text-base text-slate-600 max-w-lg leading-relaxed">
                  تعمل بدون إنترنت بالكامل: 9 أقسام تحاليل، 8 فحوصات أشعة، 42 دواء معتمدا بدون جرعات فردية، حاسبات BMI والضغط والسكر، وملفات المرضى المحفوظة في جهازك فقط.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 w-full max-w-md text-xs text-slate-700">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 font-semibold">
                  9 أقسام تحاليل + 8 فحوصات
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 font-semibold">
                  42 دواء معتمدا
                </div>
              </div>
            </div>
          )}

          {slide === 2 && (
            <div className="flex flex-col items-center text-center space-y-5 py-4">
              <div className="w-20 h-20 rounded-2xl bg-teal-50 text-[#00695C] flex items-center justify-center">
                <BrainCircuit className="w-10 h-10" />
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-bold text-slate-900">
                  التحليل الذكي وقراءة الصور والتحديث الأسبوعي
                </h2>
                <p className="text-sm md:text-base text-slate-600 max-w-lg leading-relaxed">
                  مقارنة الحالات وصور الأشعة والتحاليل مع Mayo و AHA و ADA و KDIGO و WHO و GINA و GOLD و ACR و FDA، مع تحديث أسبوعي تلقائي للمكتبة الأوفلاين.
                </p>
              </div>
              <div className="bg-red-50 border border-red-200 rounded-2xl px-4 py-3 text-xs text-red-900 font-semibold">
                إذا ظهرت علامة خطر، توجه للطوارئ فورا، لا تنتظر التطبيق.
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
