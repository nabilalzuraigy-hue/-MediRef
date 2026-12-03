import React, { useMemo, useState } from 'react';
import { Search, CheckCircle2, AlertTriangle, ShieldAlert, ScanLine } from 'lucide-react';
import { FullLabLibrary } from '../data/labLibrary';
import { GuidelineUpdateService } from '../services/storage';
import { KnowledgeValidator } from '../services/validator';
import type { LabOverride } from '../types/medical';

export const LibraryScreen: React.FC = () => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('الكل');

  const overridesMap = useMemo(() => {
    const all = GuidelineUpdateService.getAllOverrides();
    const map = new Map<string, LabOverride>();
    for (const o of all) {
      map.set(o.labName.toLowerCase(), o);
    }
    return map;
  }, []);

  const findOverride = (labName: string): LabOverride | undefined => {
    const key = labName.toLowerCase();
    if (overridesMap.has(key)) return overridesMap.get(key);
    for (const [k, v] of overridesMap.entries()) {
      if (key.includes(k) || k.includes(key)) return v;
    }
    return undefined;
  };

  const categories = useMemo(() => Object.keys(FullLabLibrary.all), []);
  const q = search.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    return categories
      .filter((cat) => selectedCategory === 'الكل' || cat === selectedCategory)
      .map((cat) => {
        const items = FullLabLibrary.all[cat].filter(
          (lab) =>
            !q ||
            lab.name.toLowerCase().includes(q) ||
            lab.source.toLowerCase().includes(q) ||
            (lab.note && lab.note.toLowerCase().includes(q))
        );
        return { category: cat, items };
      })
      .filter((group) => group.items.length > 0);
  }, [categories, selectedCategory, q]);

  const filteredImaging = useMemo(() => {
    return Object.entries(FullLabLibrary.imaging).filter(
      ([title, desc]) =>
        !q ||
        title.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q)
    );
  }, [q]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            المكتبة الطبية الحية - أوفلاين محدث
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            9 أقسام تحاليل · 8 فحوصات أشعة · التحقق التلقائي من تاريخ المراجعة والمصدر المعتمد
          </p>
        </div>

        {overridesMap.size > 0 && (
          <div className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 whitespace-nowrap">
            ✅ <span className="font-mono tabular-nums">{overridesMap.size}</span> تحليل محدث من جهة معتمدة
          </div>
        )}
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-4 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن تحليل أو فحص... HbA1c, Calcium, DEXA, Troponin"
            className="w-full pr-10 pl-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-600 focus:border-teal-600"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('الكل')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              selectedCategory === 'الكل'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            الكل
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === cat
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {filteredCategories.length === 0 && filteredImaging.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-600">
          لا توجد نتائج مطابقة للبحث &quot;{search}&quot;.
        </div>
      )}

      <div className="space-y-6">
        {filteredCategories.map(({ category, items }) => (
          <section
            key={category}
            className="bg-white border border-slate-200/80 rounded-2xl shadow-sm overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">{category}</h3>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                {items.length} تحاليل
              </span>
            </div>

            <div className="divide-y divide-slate-200">
              {items.map((lab) => {
                const ov = findOverride(lab.name);
                const displayMale = ov ? ov.newMale : lab.male;
                const displayFemale = ov ? ov.newFemale : lab.female;
                const validation = KnowledgeValidator.evaluate({
                  source: ov ? ov.source : lab.source,
                  lastUpdated: ov ? ov.date : lab.lastUpdated,
                  status: ov ? 'محدث' : 'معتمد',
                });

                return (
                  <div
                    key={`${category}-${lab.name}`}
                    className={`p-4 md:px-5 space-y-2 ${
                      ov ? 'bg-emerald-50/50' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900" dir="auto">
                          {lab.name}
                        </h4>
                        {ov && (
                          <span className="text-xs font-bold text-emerald-700">
                            · محدث من جهة معتمدة
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-mono text-slate-500">
                        {lab.unit}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-sm">
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                        <span className="text-xs text-slate-500 ml-2">رجال:</span>
                        <span className="font-mono tabular-nums text-slate-900 font-medium">
                          {displayMale}
                        </span>
                      </div>
                      <div className="bg-slate-50 border border-slate-200/80 rounded-lg px-3 py-2">
                        <span className="text-xs text-slate-500 ml-2">نساء:</span>
                        <span className="font-mono tabular-nums text-slate-900 font-medium">
                          {displayFemale}
                        </span>
                      </div>
                    </div>

                    {lab.note && (
                      <p className="text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">ملاحظة: </span>
                        {lab.note}
                      </p>
                    )}

                    {ov && (
                      <p className="text-xs text-emerald-800">
                        القديم: <span className="font-mono">{lab.male}</span> · تم التحديث تلقائيا من {ov.source}
                      </p>
                    )}

                    <div
                      className={`flex items-center gap-1.5 text-xs ${
                        validation.level === 'stale' || validation.level === 'warning'
                          ? 'text-amber-800 font-medium'
                          : validation.level === 'restricted'
                          ? 'text-red-700 font-bold'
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
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {filteredImaging.length > 0 && (
        <section className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-teal-700" />
            <h3 className="text-base font-bold text-slate-900">
              الأشعة والفحوصات - ACR + ADA - مرجعي فقط
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredImaging.map(([modality, summary]) => (
              <div
                key={modality}
                className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-1.5"
              >
                <h4 className="text-sm font-bold text-slate-900">{modality}</h4>
                <p className="text-sm text-slate-700 leading-relaxed">{summary}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
