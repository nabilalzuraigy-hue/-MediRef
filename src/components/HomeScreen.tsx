import React, { useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  BrainCircuit,
  Calculator,
  ChevronDown,
  ChevronUp,
  FileScan,
  FlaskConical,
  Newspaper,
  Pill,
  ShieldCheck,
  Users,
  ArrowLeft,
} from 'lucide-react';
import { SCIENTIFIC_INTEGRITY_POINTS } from './AuthScreen';
import type { ActiveTab, GuidelineUpdate } from '../types/medical';

interface HomeScreenProps {
  unreadUpdates: number;
  latestUpdates: GuidelineUpdate[];
  onNavigate: (tab: ActiveTab) => void;
}

const QUICK_WORKSPACES: {
  tab: ActiveTab;
  title: string;
  subtitle: string;
  mode: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBg: string;
  iconColor: string;
}[] = [
  {
    tab: 'analyze',
    title: 'تحليل حالة بالذكاء',
    subtitle: 'تحليل سريري مرجعي للأعراض والتحاليل والضغط مع احتمالات وتنبيهات الطوارئ',
    mode: 'أونلاين · مرجعي فقط',
    icon: BrainCircuit,
    iconBg: 'bg-teal-50',
    iconColor: 'text-[#00897B]',
  },
  {
    tab: 'library',
    title: 'المكتبة الطبية الحية',
    subtitle: '9 أقسام تحاليل + 8 فحوصات أشعة مع مراجع Mayo و AHA و ADA و KDIGO',
    mode: 'أوفلاين محدث',
    icon: FlaskConical,
    iconBg: 'bg-sky-50',
    iconColor: 'text-sky-600',
  },
  {
    tab: 'drugs',
    title: 'دليل الأدوية المعتمد',
    subtitle: '42 دواء معتمدا لكل مرض وتحليل وفحص مع التحذيرات والتفاعلات بدون جرعات فردية',
    mode: 'أوفلاين · 42 دواء',
    icon: Pill,
    iconBg: 'bg-orange-50',
    iconColor: 'text-orange-600',
  },
  {
    tab: 'imaging',
    title: 'قراءة وترجمة الفحوصات',
    subtitle: 'ضغط وحفظ الصور بالهاتف حتى 5 صور أو 5 صفحات PDF مع إخفاء اسم المريض للخصوصية',
    mode: 'أونلاين · مرجعي فقط',
    icon: FileScan,
    iconBg: 'bg-purple-50',
    iconColor: 'text-purple-600',
  },
  {
    tab: 'patients',
    title: 'ملفات المرضى والزيارات',
    subtitle: 'إدارة ملفات المرضى والحساسية وتوثيق الزيارات والمتابعة محليا',
    mode: 'أوفلاين · في جهازك فقط',
    icon: Users,
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
  },
  {
    tab: 'calculators',
    title: 'الحاسبات السريرية',
    subtitle: 'حساب BMI وتصنيف الضغط (AHA/ACC 2025) وحالة السكر (ADA 2026)',
    mode: 'أوفلاين 100%',
    icon: Calculator,
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
  },
  {
    tab: 'news',
    title: 'التحديثات الأسبوعية',
    subtitle: 'أدوية وبروتوكولات جديدة وتحذيرات منظمة الصحة العالمية ملخصة في 3 أسطر بالعربي',
    mode: 'أونلاين · أسبوعي',
    icon: Newspaper,
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
  },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  unreadUpdates,
  latestUpdates,
  onNavigate,
}) => {
  const [pledgeExpanded, setPledgeExpanded] = useState(false);

  return (
    <div className="space-y-6">
      {/* Pinned Collapsible Scientific Integrity Bar */}
      <div className="sticky top-20 z-10 bg-teal-50/95 backdrop-blur-sm border border-teal-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-[#00695C]">
            <ShieldCheck className="w-5 h-5 shrink-0" />
            <span className="text-sm font-bold">
              مرجعي تعليمي فقط - ليس تشخيصا نهائيا - القرار للطبيب
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPledgeExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#00695C] bg-white border border-teal-200 rounded-xl hover:bg-teal-100/60 transition-colors whitespace-nowrap shrink-0"
          >
            <span>{pledgeExpanded ? 'إخفاء التفاصيل' : 'عرض التفاصيل'}</span>
            {pledgeExpanded ? (
              <ChevronUp className="w-4 h-4" />
            ) : (
              <ChevronDown className="w-4 h-4" />
            )}
          </button>
        </div>

        {pledgeExpanded && (
          <div className="px-5 pb-5 pt-3 bg-white border-t border-teal-200/80 space-y-2.5">
            <p className="text-xs font-bold text-[#00695C]">
              أمانة علمية - ضوابط الاستخدام المعتمدة:
            </p>
            <ol className="space-y-1.5 text-xs md:text-sm text-slate-700 leading-relaxed list-decimal list-inside">
              {SCIENTIFIC_INTEGRITY_POINTS.map((point, idx) => (
                <li key={idx}>{point}</li>
              ))}
            </ol>
            <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
              المراجع المعتمدة فقط: Mayo · AHA 2026 · ADA 2026 · KDIGO 2024 · WHO · GINA 2026 · GOLD 2026 · ACR · FDA · مصدر ADA.
            </p>
          </div>
        )}
      </div>

      {/* Emergency Red Flags Banner */}
      <div className="bg-red-50/90 border border-red-200 rounded-2xl shadow-sm p-5 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="text-sm font-bold text-red-900">
            تنبيه طوارئ فوري — إذا ظهرت علامة خطر توجه للطوارئ فورا
          </p>
          <p className="text-sm text-red-800 leading-relaxed">
            ⛔ إذا عندك: ألم صدر + تعرق + ضيق نفس / SpO2 أقل من 90 / نزيف / تشنج / حرارة أكثر من 39 مع طفل — توجه للطوارئ فورا، لا تنتظر التطبيق.
          </p>
        </div>
      </div>

      {unreadUpdates > 0 && (
        <button
          type="button"
          onClick={() => onNavigate('news')}
          className="w-full text-right bg-amber-50/90 border border-amber-200 rounded-2xl shadow-sm p-4 flex items-center justify-between gap-4 hover:bg-amber-50 transition-colors"
        >
          <div className="flex items-start gap-3">
            <BellRing className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900">
                يوجد <span className="font-mono tabular-nums">{unreadUpdates}</span> تحديث جديد من جهة معتمدة
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                {latestUpdates.length > 0
                  ? latestUpdates.map((u) => u.title).join(' · ')
                  : 'اضغط لمراجعة التحديثات الطبية المعتمدة'}
              </p>
            </div>
          </div>
          <ArrowLeft className="w-4 h-4 text-amber-700 shrink-0" />
        </button>
      )}

      {/* Offline vs Online Summary */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 grid grid-cols-1 md:grid-cols-3 gap-4 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-slate-100">
        <div className="pb-3 md:pb-0 md:pl-4">
          <p className="text-xs font-semibold text-slate-500">العمل بدون إنترنت</p>
          <p className="text-sm font-semibold text-slate-900 mt-1">
            المكتبة + 42 دواء + الحاسبات + ملفات المرضى
          </p>
        </div>
        <div className="py-3 md:py-0 md:px-4">
          <p className="text-xs font-semibold text-slate-500">الميزات السحابية</p>
          <p className="text-sm font-semibold text-slate-900 mt-1">
            تحليل الحالات + قراءة الأشعة + التحديث الأسبوعي
          </p>
        </div>
        <div className="pt-3 md:pt-0 md:pr-4">
          <p className="text-xs font-semibold text-slate-500">قاعدة التوثيق</p>
          <p className="text-sm font-semibold text-slate-900 mt-1">
            مصدر + سنة + تاريخ مراجعة + حالة التحديث لكل معلومة
          </p>
        </div>
      </div>

      {/* Clinical Workspaces Grid */}
      <section aria-labelledby="workspaces-heading" className="space-y-4">
        <h2 id="workspaces-heading" className="text-lg font-bold text-slate-900">
          الأقسام السريرية
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {QUICK_WORKSPACES.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                onClick={() => onNavigate(item.tab)}
                className="group text-right bg-white border border-slate-200/80 rounded-2xl shadow-sm hover:shadow-md hover:border-[#00897B] transition-all p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div
                      className={`w-12 h-12 rounded-2xl ${item.iconBg} ${item.iconColor} flex items-center justify-center transition-transform group-hover:scale-105`}
                    >
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-xs text-slate-500 font-medium">
                      {item.mode}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {item.subtitle}
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs font-bold text-[#00695C] pt-3 border-t border-slate-100">
                  <span>فتح القسم</span>
                  <ArrowLeft className="w-4 h-4" />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 flex items-center gap-3 text-sm text-slate-700">
        <ShieldCheck className="w-5 h-5 text-[#00897B] shrink-0" />
        <p>
          أمانة علمية: إذا رأيت معلومة بدون مصدر أو بدون تاريخ، لا تثق فيها. المريض أمانة، والقرار السريري النهائي للطبيب المختص.
        </p>
      </div>
    </div>
  );
};
