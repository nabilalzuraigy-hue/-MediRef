import React, { useMemo, useState } from 'react';
import { Search, AlertTriangle, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { DRUG_FILTER_CHIPS, DrugDatabaseV3 } from '../data/drugsDatabase';
import { KnowledgeValidator } from '../services/validator';

export const DrugsScreen: React.FC = () => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('الكل');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return DrugDatabaseV3.all.filter((drug) => {
      const matchesSearch =
        !q ||
        drug.name.toLowerCase().includes(q) ||
        drug.disease.toLowerCase().includes(q) ||
        drug.relatedLab.toLowerCase().includes(q) ||
        drug.relatedImaging.toLowerCase().includes(q);

      const matchesFilter =
        filter === 'الكل' ||
        drug.disease.includes(filter) ||
        drug.relatedLab.includes(filter);

      return matchesSearch && matchesFilter;
    });
  }, [search, filter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            الأدوية المعتمدة - 42 دواء
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            مرتبطة بالمرض والتحليل والفحص · بدون جرعات فردية عمدا
          </p>
        </div>
        <div className="text-xs text-slate-600 font-mono tabular-nums">
          النتائج: {filtered.length} / {DrugDatabaseV3.all.length}
        </div>
      </div>

      <div className="bg-red-50/90 border border-red-200 rounded-2xl shadow-sm p-4 flex items-start gap-2.5 text-xs text-red-900 leading-relaxed">
        <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
        <span>
          ⚠️ أمانة علمية: معلومات مرجعية فقط من FDA + WHO + ADA + AHA. الجرعة يحددها الطبيب حسب وزن المريض وكليته وكبده وحساسيته. لا تأخذ دواء من نفسك. إذا ظهر &quot;تحذير جديد&quot; أو &quot;قديم - تحقق&quot; لا تعتمد عليه وحده.
        </span>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-4 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالمرض أو التحليل أو الفحص أو الدواء... مثال: سكري، HbA1c، DEXA، أسنان"
            className="w-full pr-10 pl-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {DRUG_FILTER_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setFilter(chip)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                filter === chip
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {chip}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
          لا توجد أدوية مطابقة للبحث أو التصنيف المحدد.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((drug) => {
            const validation = KnowledgeValidator.evaluate({
              source: drug.source,
              lastUpdated: drug.lastUpdated,
              status: drug.status,
            });

            const isWarningOrRestricted =
              validation.level === 'restricted' ||
              validation.level === 'warning' ||
              validation.level === 'stale';

            return (
              <article
                key={drug.name}
                className={`border rounded-2xl shadow-sm p-5 space-y-3 ${
                  validation.level === 'restricted'
                    ? 'bg-red-50/60 border-red-200'
                    : isWarningOrRestricted
                    ? 'bg-amber-50/60 border-amber-200'
                    : 'bg-white border-slate-200/80'
                }`}
              >
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-slate-900" dir="auto">
                    {drug.name}
                  </h3>
                  <p className="text-xs text-slate-600">
                    المرض: <span className="font-semibold text-slate-800">{drug.disease}</span>
                    {drug.relatedLab && (
                      <>
                        {' · '}التحليل: <span className="font-mono text-slate-800">{drug.relatedLab}</span>
                      </>
                    )}
                    {drug.relatedImaging && (
                      <>
                        {' · '}الفحص: <span className="text-slate-800">{drug.relatedImaging}</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="space-y-1.5 text-sm leading-relaxed">
                  <p className="text-slate-800">
                    <span className="font-semibold text-slate-900">الاستخدام: </span>
                    {drug.use}
                  </p>
                  <p className="text-red-800">
                    <span className="font-bold">تحذير: </span>
                    {drug.warning}
                  </p>
                  <p className="text-amber-900">
                    <span className="font-semibold">تفاعل: </span>
                    {drug.interaction}
                  </p>
                  <p className="text-slate-900 font-semibold text-xs pt-1">
                    الجرعة: يحددها الطبيب - لا توجد جرعة هنا عمدا
                  </p>
                </div>

                <div
                  className={`pt-2.5 border-t border-slate-200/80 flex items-center gap-1.5 text-xs ${
                    validation.level === 'restricted'
                      ? 'text-red-700 font-bold'
                      : validation.level === 'warning' || validation.level === 'stale'
                      ? 'text-amber-800 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {validation.level === 'verified' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : validation.level === 'restricted' ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>{validation.label}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
