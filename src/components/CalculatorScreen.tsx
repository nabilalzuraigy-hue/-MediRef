import React, { useState } from 'react';
import { Calculator } from 'lucide-react';
import { FullLabLibrary } from '../data/labLibrary';

export const CalculatorScreen: React.FC = () => {
  const [weight, setWeight] = useState('');
  const [height, setHeight] = useState('');
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [hba1c, setHba1c] = useState('');
  const [fasting, setFasting] = useState('');
  const [computed, setComputed] = useState<{
    bmiText: string;
    bpText: string;
    diabetesText: string;
  } | null>(null);

  const handleCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    const w = parseFloat(weight) || 0;
    const h = parseFloat(height) || 0;
    const s = parseInt(sys, 10) || 0;
    const d = parseInt(dia, 10) || 0;
    const a1c = parseFloat(hba1c) || 0;
    const fast = parseFloat(fasting) || 0;

    let bmiText = 'أدخل الوزن والطول';
    if (w > 0 && h > 0) {
      const bmi = w / ((h / 100) * (h / 100));
      const cat =
        bmi < 18.5
          ? 'نقص وزن'
          : bmi < 25
          ? 'طبيعي'
          : bmi < 30
          ? 'زيادة وزن'
          : 'سمنة';
      bmiText = `${bmi.toFixed(1)} kg/m² - ${cat}`;
    }

    setComputed({
      bmiText,
      bpText: FullLabLibrary.getBloodPressureCategory(s, d),
      diabetesText: FullLabLibrary.getDiabetesStatus(a1c, fast),
    });
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          حاسبات طبية - أوفلاين - مرجعي فقط
        </h2>
        <p className="text-xs text-emerald-700 font-semibold mt-0.5">
          تعمل أوفلاين 100% · بدون إنترنت · مرجعي فقط، ليس تشخيصا
        </p>
      </div>

      <form
        onSubmit={handleCalculate}
        className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 space-y-6"
      >
        <div className="space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">
            BMI - مؤشر كتلة الجسم (WHO + AHA CKM 2026)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                الوزن (kg)
              </label>
              <input
                type="number"
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="مثال: 75"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                الطول (cm)
              </label>
              <input
                type="number"
                step="0.1"
                value={height}
                onChange={(e) => setHeight(e.target.value)}
                placeholder="مثال: 175"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">
            الضغط (2025 AHA/ACC)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                الانقباضي - مثال 135
              </label>
              <input
                type="number"
                value={sys}
                onChange={(e) => setSys(e.target.value)}
                placeholder="135"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                الانبساطي - مثال 85
              </label>
              <input
                type="number"
                value={dia}
                onChange={(e) => setDia(e.target.value)}
                placeholder="85"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <h3 className="text-sm font-bold text-slate-900">
            السكر (ADA 2026)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                HbA1c (%) - مثال 7.2
              </label>
              <input
                type="number"
                step="0.1"
                value={hba1c}
                onChange={(e) => setHba1c(e.target.value)}
                placeholder="7.2"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-600 mb-1">
                صائم (mg/dL) - مثال 130
              </label>
              <input
                type="number"
                step="0.1"
                value={fasting}
                onChange={(e) => setFasting(e.target.value)}
                placeholder="130"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-3.5 px-5 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] rounded-2xl shadow-sm hover:opacity-95 transition-opacity flex items-center justify-center gap-2"
        >
          <Calculator className="w-4 h-4" />
          <span>احسب الكل - أوفلاين</span>
        </button>
      </form>

      {computed && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-2xl shadow-sm p-5 space-y-3">
          <h3 className="text-sm font-bold text-teal-950">النتيجة المرجعية</h3>
          <div className="grid grid-cols-1 gap-2.5 text-sm">
            <div className="bg-white border border-teal-200/80 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span className="font-semibold text-slate-700">BMI:</span>
              <span className="font-bold text-slate-900 font-mono tabular-nums">
                {computed.bmiText}
              </span>
            </div>
            <div className="bg-white border border-teal-200/80 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span className="font-semibold text-slate-700">الضغط:</span>
              <span className="font-bold text-slate-900">{computed.bpText}</span>
            </div>
            <div className="bg-white border border-teal-200/80 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span className="font-semibold text-slate-700">السكر:</span>
              <span className="font-bold text-slate-900">
                {computed.diabetesText}
              </span>
            </div>
          </div>
          <p className="text-xs text-slate-600">
            المرجع: WHO + 2025 AHA/ACC + ADA 2026 - مرجعي فقط
          </p>
        </div>
      )}
    </div>
  );
};
