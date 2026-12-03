import React, { useRef, useState } from 'react';
import {
  Camera,
  FileScan,
  ImagePlus,
  Loader2,
  Lock,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { IMAGE_TYPES } from '../data/labLibrary';
import { MedicalAIService } from '../services/storage';

interface ImageUploadScreenProps {
  offlineLocked: boolean;
  onOpenSubscription: () => void;
}

export const ImageUploadScreen: React.FC<ImageUploadScreenProps> = ({
  offlineLocked,
  onOpenSubscription,
}) => {
  const [imageType, setImageType] = useState<string>(IMAGE_TYPES[0]);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [base64Data, setBase64Data] = useState<string>('');
  const [mimeType, setMimeType] = useState<string>('image/jpeg');
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult('');

    if (!file.type.startsWith('image/')) {
      setError('يرجى اختيار ملف صورة صالح (JPEG, PNG, WEBP).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('حجم الصورة كبير جدا. الحد الأقصى 10 ميجابايت.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setPreviewUrl(dataUrl);
      const commaIdx = dataUrl.indexOf(',');
      const rawBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : '';
      setBase64Data(rawBase64);
      setMimeType(file.type || 'image/jpeg');
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze = async () => {
    if (!base64Data) return;
    setLoading(true);
    setError('');
    setResult('');

    const res = await MedicalAIService.analyzeMedicalImage({
      imageBase64: base64Data,
      mimeType,
      imageType,
    });

    setLoading(false);
    if (res.error) {
      setError(res.error);
    } else if (res.text) {
      setResult(res.text);
    }
  };

  const handleClear = () => {
    setPreviewUrl('');
    setBase64Data('');
    setResult('');
    setError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  if (offlineLocked) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          قراءة الصور والأشعة متاحة في الاشتراك الكامل
        </h2>
        <p className="text-sm text-slate-600">
          فعّل الاشتراك السنوي لقراءة صور التحاليل والأشعة والبانوراما وتخطيط القلب.
        </p>
        <button
          type="button"
          onClick={onOpenSubscription}
          className="px-5 py-2.5 text-sm font-bold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors"
        >
          عرض الاشتراك السنوي
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold text-slate-900">
          قراءة تحليل / أشعة - أونلاين - مرجعي فقط
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          ارفع صورة واضحة للمقارنة المرجعية مع Mayo · ADA 2026 · AHA 2026 · ACR · مصدر ADA
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-4">
          <div>
            <label
              htmlFor="image-type"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              نوع الصورة
            </label>
            <select
              id="image-type"
              value={imageType}
              onChange={(e) => setImageType(e.target.value)}
              className="w-full px-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              {IMAGE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />

          {previewUrl ? (
            <div className="relative border border-slate-200 rounded-xl overflow-hidden bg-slate-900">
              <img
                src={previewUrl}
                alt="معاينة الصورة الطبية"
                referrerPolicy="no-referrer"
                className="w-full max-h-72 object-contain mx-auto"
              />
              <button
                type="button"
                onClick={handleClear}
                aria-label="إزالة الصورة"
                className="absolute top-2.5 left-2.5 p-2 bg-slate-900/80 text-white rounded-lg hover:bg-red-600 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  fileInputRef.current?.click();
                }
              }}
              className="h-52 border border-dashed border-slate-300 rounded-xl bg-slate-50 hover:bg-slate-100/80 transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer text-slate-600 p-4 text-center"
            >
              <FileScan className="w-8 h-8 text-slate-400" />
              <p className="text-sm font-medium">لا توجد صورة بعد</p>
              <p className="text-xs text-slate-500">
                اضغط لاختيار صورة من جهازك أو استخدم الكاميرا أدناه
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="py-2.5 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>كاميرا</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center gap-1.5 transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              <span>من الاستوديو</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!base64Data || loading}
            onClick={handleAnalyze}
            className="w-full py-3.5 px-5 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] rounded-2xl shadow-sm hover:opacity-95 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري قراءة الصورة...</span>
              </>
            ) : (
              <span>قراءة الصورة بالذكاء - مرجعي فقط</span>
            )}
          </button>

          <div className="flex items-start gap-2 text-xs text-red-700 leading-relaxed pt-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              تنبيه: قراءة مرجعية تعليمية، وليس تقريرا رسميا للأشعة. التقرير الرسمي للطبيب المختص فقط. إذا ظهرت علامة خطر، توجه للطوارئ فورا.
            </span>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 min-h-[380px] flex flex-col">
          <h3 className="text-sm font-bold text-slate-900 pb-3 border-b border-slate-200 mb-4">
            القراءة المرجعية للصورة
          </h3>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-500 gap-3 py-12">
              <Loader2 className="w-7 h-7 animate-spin text-teal-600" />
              <p className="text-sm">جاري فحص الصورة ومقارنتها بالمراجع المعتمدة...</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">
              {error}
            </div>
          ) : result ? (
            <div className="text-sm text-slate-800 whitespace-pre-wrap leading-7 select-text">
              {result}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-center text-sm text-slate-500 py-12">
              اختر نوع الصورة وارفع صورة واضحة لعرض القراءة المرجعية.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
