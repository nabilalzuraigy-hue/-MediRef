import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cloud,
  Eraser,
  EyeOff,
  FileScan,
  FileText,
  HardDrive,
  ImagePlus,
  Loader2,
  Lock,
  ShieldAlert,
  Trash2,
  Undo2,
} from 'lucide-react';
import { IMAGE_TYPES } from '../data/labLibrary';
import { MedicalAIService, PatientService } from '../services/storage';
import {
  applyRedactionsToPage,
  LocalMediaService,
  MAX_EXAM_FILES_PER_DAY,
  prepareImageFile,
  preparePdfFile,
  type PreparedExamPage,
  type RedactionBox,
} from '../services/localMedia';
import {
  buildAnonymizedPatientRef,
  FirestoreExamService,
  getTodayIsoDate,
} from '../services/firestoreSync';
import { auth, isFirebaseConfigured, signInWithGoogle } from '../firebase';
import type { MedicalExamRecord, StoredLocalMedia } from '../types/medical';

interface ImageUploadScreenProps {
  offlineLocked: boolean;
  onOpenSubscription: () => void;
}

export const ImageUploadScreen: React.FC<ImageUploadScreenProps> = ({
  offlineLocked,
  onOpenSubscription,
}) => {
  const patients = PatientService.getAll();
  const [selectedPatientId, setSelectedPatientId] = useState<string>('GENERAL');
  const [imageType, setImageType] = useState<string>(IMAGE_TYPES[0]);
  const [pages, setPages] = useState<PreparedExamPage[]>([]);
  const [activePageIdx, setActivePageIdx] = useState<number>(0);

  const [preparing, setPreparing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [isEscalatedHigh, setIsEscalatedHigh] = useState(false);
  const [error, setError] = useState('');
  const [syncNotice, setSyncNotice] = useState('');

  const [currentExam, setCurrentExam] = useState<MedicalExamRecord | null>(null);
  const [savedExams, setSavedExams] = useState<MedicalExamRecord[]>(() =>
    FirestoreExamService.getLocalExams()
  );
  const [viewerMedia, setViewerMedia] = useState<StoredLocalMedia[]>([]);
  const [dragBox, setDragBox] = useState<RedactionBox | null>(null);

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const today = getTodayIsoDate();
  const patientRef = buildAnonymizedPatientRef(selectedPatientId);
  const usedToday = FirestoreExamService.getUsedSlotsToday(patientRef, today);
  const remainingSlots = Math.max(0, MAX_EXAM_FILES_PER_DAY - usedToday - pages.length);

  useEffect(() => {
    void FirestoreExamService.fetchExamsFromFirestore()
      .then((list) => setSavedExams(list))
      .catch(() => undefined);
  }, []);

  const loadViewerMedia = async (ids: string[]) => {
    try {
      const media = await LocalMediaService.getMediaByIds(ids);
      setViewerMedia(media);
    } catch {
      setViewerMedia([]);
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setSyncNotice('');
    setPreparing(true);

    try {
      const incoming = Array.from(fileList);
      const nextPages: PreparedExamPage[] = [...pages];

      for (const file of incoming) {
        const slotsLeft = MAX_EXAM_FILES_PER_DAY - usedToday - nextPages.length;
        if (slotsLeft <= 0) {
          throw new Error(
            `الحد الأقصى للفحص الواحد هو ${MAX_EXAM_FILES_PER_DAY} صور أو ${MAX_EXAM_FILES_PER_DAY} صفحات PDF لنفس المريض في نفس اليوم.`
          );
        }

        if (
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf')
        ) {
          const pdfPages = await preparePdfFile(file, slotsLeft);
          nextPages.push(...pdfPages);
        } else {
          const imgPage = await prepareImageFile(file);
          nextPages.push(imgPage);
        }
      }

      setPages(nextPages);
      setActivePageIdx(Math.max(0, nextPages.length - 1));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'تعذر تجهيز الملف');
    } finally {
      setPreparing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (cameraInputRef.current) cameraInputRef.current.value = '';
    }
  };

  const activePage = pages[activePageIdx];

  const updateActivePageRedactions = async (nextRedactions: RedactionBox[]) => {
    if (!activePage) return;
    const updated = await applyRedactionsToPage(activePage, nextRedactions);
    setPages((prev) =>
      prev.map((p, idx) => (idx === activePageIdx ? updated : p))
    );
  };

  const handleMaskHeaderStrip = async () => {
    if (!activePage) return;
    const headerBox: RedactionBox = { x: 0, y: 0, w: 1, h: 0.16 };
    await updateActivePageRedactions([...activePage.redactions, headerBox]);
  };

  const handleUndoRedaction = async () => {
    if (!activePage || activePage.redactions.length === 0) return;
    await updateActivePageRedactions(activePage.redactions.slice(0, -1));
  };

  const handleClearRedactions = async () => {
    if (!activePage) return;
    await updateActivePageRedactions([]);
  };

  const getRelativeCoords = (clientX: number, clientY: number) => {
    const el = imageContainerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePage) return;
    const coords = getRelativeCoords(e.clientX, e.clientY);
    if (!coords) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = coords;
    setDragBox({ x: coords.x, y: coords.y, w: 0, h: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    const coords = getRelativeCoords(e.clientX, e.clientY);
    if (!coords) return;
    const start = dragStartRef.current;
    setDragBox({
      x: Math.min(start.x, coords.x),
      y: Math.min(start.y, coords.y),
      w: Math.abs(coords.x - start.x),
      h: Math.abs(coords.y - start.y),
    });
  };

  const handlePointerUp = async () => {
    if (!dragStartRef.current || !activePage) {
      dragStartRef.current = null;
      setDragBox(null);
      return;
    }
    const box = dragBox;
    dragStartRef.current = null;
    setDragBox(null);
    if (box && box.w > 0.02 && box.h > 0.015) {
      await updateActivePageRedactions([...activePage.redactions, box]);
    }
  };

  const handleRemovePage = (idx: number) => {
    const next = pages.filter((_, i) => i !== idx);
    setPages(next);
    setActivePageIdx((prev) => Math.max(0, Math.min(prev, next.length - 1)));
  };

  const handleAnalyze = async () => {
    if (pages.length === 0) return;
    setLoading(true);
    setError('');
    setSyncNotice('');
    setIsEscalatedHigh(false);
    setStatusMessage('جاري حفظ الصور المضغوطة في ذاكرة الهاتف وإرسال الفحص...');

    try {
      // 1. Save compressed, redacted images locally in device IndexedDB first (works even on weak/offline internet)
      const savedLocalIds = await LocalMediaService.saveCompressedPages(
        patientRef,
        today,
        pages
      );

      // 2. Single request containing all 1..5 pages/images (no patient name sent!)
      const res = await MedicalAIService.analyzeMedicalExamBatch({
        images: pages.map((p) => ({
          imageBase64: p.base64,
          mimeType: p.mimeType,
        })),
        imageType,
        onStatus: (msg, level) => {
          setStatusMessage(msg);
          if (level === 'HIGH') {
            setIsEscalatedHigh(true);
          }
        },
      });

      if (res.error || !res.data) {
        setError(res.error || 'تعذر قراءة الفحص');
        setLoading(false);
        return;
      }

      const existingExam = FirestoreExamService.getTodayExamForPatient(
        patientRef,
        today
      );
      const mergedLocalIds = Array.from(
        new Set([...(existingExam?.localImageIds || []), ...savedLocalIds])
      ).slice(0, MAX_EXAM_FILES_PER_DAY);
      const totalFilesCount = Math.min(
        MAX_EXAM_FILES_PER_DAY,
        (existingExam?.filesCount || 0) + pages.length
      );

      const selectedPatient = patients.find((p) => p.id === selectedPatientId);
      const saveResult = await FirestoreExamService.saveExamResult({
        patientRef,
        patientLabel: selectedPatient ? selectedPatient.name : 'مريض عام',
        examDate: today,
        examType: imageType,
        filesCount: totalFilesCount,
        thinkingLevelUsed: res.data.thinkingLevelUsed,
        criticalFlag: res.data.criticalFlag,
        criticalAlert: res.data.criticalAlert,
        items: res.data.items,
        summaryText: res.data.summaryText,
        localImageIds: mergedLocalIds,
      });

      setCurrentExam(saveResult.savedRecord);
      setSavedExams(FirestoreExamService.getLocalExams());
      await loadViewerMedia(saveResult.savedRecord.localImageIds);
      setPages([]);
      setActivePageIdx(0);
      if (saveResult.syncNote) {
        setSyncNotice(saveResult.syncNote);
      } else if (saveResult.syncedToFirestore) {
        setSyncNotice('✅ تم حفظ النتيجة النصية في Firestore (exams) والصور المضغوطة في ذاكرة الهاتف.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء معالجة الفحص');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSyncSignIn = async () => {
    const res = await signInWithGoogle();
    if (res.error) {
      setError(res.error);
      return;
    }
    setSyncNotice('✅ تم ربط حساب Google للمزامنة التلقائية مع Firestore.');
    const list = await FirestoreExamService.fetchExamsFromFirestore();
    setSavedExams(list);
  };

  if (offlineLocked) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">
          قراءة وترجمة الفحوصات متاحة في الاشتراك الكامل
        </h2>
        <p className="text-sm text-slate-600">
          فعّل الاشتراك السنوي لقراءة صور التحاليل وملفات PDF والأشعة وتخطيط القلب.
        </p>
        <button
          type="button"
          onClick={onOpenSubscription}
          className="px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] rounded-xl hover:bg-[#00897B] transition-colors"
        >
          عرض الاشتراك السنوي
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            قراءة وترجمة الفحوصات (صور / PDF) - مرجعي فقط
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            ضغط الصور وحفظها في ذاكرة الهاتف · إخفاء اسم المريض للخصوصية · حفظ النصوص في Firestore (exams)
          </p>
        </div>

        {isFirebaseConfigured && !auth?.currentUser && (
          <button
            type="button"
            onClick={handleGoogleSyncSignIn}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-[#00695C] bg-teal-50 border border-teal-200 rounded-xl hover:bg-teal-100 transition-colors shrink-0"
          >
            <Cloud className="w-4 h-4" />
            <span>تسجيل دخول Google لحفظ الفحوصات سحابياً</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: Upload, Compress, Redact Patient Name */}
        <div className="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="exam-patient"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                ملف المريض (محلي فقط)
              </label>
              <select
                id="exam-patient"
                value={selectedPatientId}
                onChange={(e) => {
                  setSelectedPatientId(e.target.value);
                  setPages([]);
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
              >
                <option value="GENERAL">مريض عام (بدون اسم)</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="image-type"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                نوع الفحص
              </label>
              <select
                id="image-type"
                value={imageType}
                onChange={(e) => setImageType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
              >
                {IMAGE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Daily exam quota indicator */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-700 font-medium">
              فحص اليوم لهذا المريض (حد أقصى 5 صور / 5 صفحات PDF):
            </span>
            <span className="font-mono font-bold tabular-nums text-[#00695C]">
              {usedToday + pages.length} / {MAX_EXAM_FILES_PER_DAY}
            </span>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />

          {activePage ? (
            <div className="space-y-3">
              {/* Interactive Redaction Canvas Preview */}
              <div className="bg-slate-900 rounded-xl overflow-hidden border border-slate-200 select-none">
                <div
                  ref={imageContainerRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={() => void handlePointerUp()}
                  className="relative w-full cursor-crosshair touch-none"
                >
                  <img
                    src={activePage.compressedDataUrl}
                    alt="معاينة الفحص بعد الضغط وإخفاء الاسم"
                    className="w-full max-h-80 object-contain mx-auto pointer-events-none select-none"
                  />
                  {dragBox && (
                    <div
                      style={{
                        left: `${dragBox.x * 100}%`,
                        top: `${dragBox.y * 100}%`,
                        width: `${dragBox.w * 100}%`,
                        height: `${dragBox.h * 100}%`,
                      }}
                      className="absolute bg-slate-950/80 border-2 border-amber-400 pointer-events-none"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 bg-teal-50/70 border border-teal-200/70 rounded-xl px-3 py-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#00695C]">
                  <HardDrive className="w-3.5 h-3.5" />
                  ضغط تلقائي: {activePage.originalSizeKB} KB ← {activePage.compressedSizeKB} KB
                </span>
                <span>اسحب فوق اسم المريض لإخفائه قبل الإرسال</span>
              </div>

              {/* Privacy Redaction Controls */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleMaskHeaderStrip()}
                  className="flex-1 py-2 px-3 text-xs font-bold text-slate-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
                >
                  <EyeOff className="w-3.5 h-3.5 text-amber-700" />
                  <span>طمس أعلى الورقة (مكان الاسم)</span>
                </button>
                <button
                  type="button"
                  disabled={activePage.redactions.length === 0}
                  onClick={() => void handleUndoRedaction()}
                  className="py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-xl flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>تراجع</span>
                </button>
                <button
                  type="button"
                  disabled={activePage.redactions.length === 0}
                  onClick={() => void handleClearRedactions()}
                  className="py-2 px-3 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-xl flex items-center gap-1"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>مسح</span>
                </button>
              </div>

              {/* Pages Strip (up to 5) */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {pages.map((p, idx) => (
                  <div
                    key={p.tempId}
                    className={`relative shrink-0 rounded-xl border-2 overflow-hidden cursor-pointer ${
                      idx === activePageIdx
                        ? 'border-[#00695C]'
                        : 'border-slate-200'
                    }`}
                  >
                    <img
                      src={p.compressedDataUrl}
                      alt={p.fileName}
                      onClick={() => setActivePageIdx(idx)}
                      className="w-16 h-16 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePage(idx)}
                      aria-label="حذف الصفحة"
                      className="absolute top-0.5 left-0.5 p-1 bg-slate-900/80 text-white rounded-md hover:bg-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div
              onClick={() => {
                if (remainingSlots > 0) fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && remainingSlots > 0) {
                  fileInputRef.current?.click();
                }
              }}
              className="h-48 border border-dashed border-slate-300 rounded-2xl bg-slate-50 hover:bg-slate-100/80 transition-colors flex flex-col items-center justify-center gap-2 cursor-pointer text-slate-600 p-4 text-center"
            >
              {preparing ? (
                <>
                  <Loader2 className="w-8 h-8 animate-spin text-[#00897B]" />
                  <p className="text-sm font-medium">جاري ضغط وتجهيز الصفحات...</p>
                </>
              ) : (
                <>
                  <FileScan className="w-8 h-8 text-slate-400" />
                  <p className="text-sm font-semibold">
                    ارفع صور التحاليل أو ملف PDF (حتى {MAX_EXAM_FILES_PER_DAY} صفحات)
                  </p>
                  <p className="text-xs text-slate-500">
                    تُضغط الصور وتُحفظ في ذاكرة الهاتف قبل الإرسال للعمل مع الإنترنت الضعيف
                  </p>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={remainingSlots <= 0 || preparing}
              onClick={() => cameraInputRef.current?.click()}
              className="py-2.5 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>تصوير بالكاميرا</span>
            </button>
            <button
              type="button"
              disabled={remainingSlots <= 0 || preparing}
              onClick={() => fileInputRef.current?.click()}
              className="py-2.5 px-3 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl flex items-center justify-center gap-1.5 transition-colors"
            >
              <ImagePlus className="w-4 h-4" />
              <span>صور أو ملف PDF</span>
            </button>
          </div>

          <button
            type="button"
            disabled={pages.length === 0 || loading || preparing}
            onClick={() => void handleAnalyze()}
            className="w-full py-3.5 px-5 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] rounded-2xl shadow-sm hover:opacity-95 disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed transition-opacity flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري قراءة الفحص...</span>
              </>
            ) : (
              <span>
                قراءة وترجمة الفحص ({pages.length} ملف) - طلب واحد
              </span>
            )}
          </button>

          <div className="flex items-start gap-2 text-xs text-red-700 leading-relaxed pt-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              تنبيه: قراءة مرجعية تعليمية، وليس تقريرا رسميا للأشعة. التقرير الرسمي للطبيب المختص فقط.
            </span>
          </div>
        </div>

        {/* Right column: Structured Arabic Results & Saved Exams */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 min-h-[380px] flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 mb-4">
              <h3 className="text-sm font-bold text-slate-900">
                ترجمة وقراءة الفحص بالعربي
              </h3>
              {currentExam && (
                <span className="text-xs font-mono text-slate-500">
                  {currentExam.examDate} · {currentExam.filesCount} ملف · التفكير:{' '}
                  {currentExam.thinkingLevelUsed}
                </span>
              )}
            </div>

            {loading ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-10">
                <Loader2 className="w-8 h-8 animate-spin text-[#00897B]" />
                <p className="text-sm font-semibold text-slate-800 max-w-md">
                  {statusMessage || 'جاري قراءة الفحص ومقارنته بالمراجع المعتمدة...'}
                </p>
                {isEscalatedHigh && (
                  <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs font-bold text-red-800 max-w-md">
                    ⚠️ تنبيه للطبيب: تم رصد قيم حرجة وخطيرة — الفحص معقد وسيأخذ وقتاً أطول لإجراء التدقيق العميق (High).
                  </div>
                )}
              </div>
            ) : error ? (
              <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800">
                {error}
              </div>
            ) : currentExam ? (
              <div className="space-y-4">
                {syncNotice && (
                  <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#00695C] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{syncNotice}</span>
                  </div>
                )}

                {currentExam.thinkingLevelUsed === 'HIGH' && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5 text-xs font-bold text-amber-900">
                    تم التحليل بمستوى التفكير المرتفع (High) بسبب وجود قيم حرجة وخطيرة تتطلب تدقيقاً أعمق.
                  </div>
                )}

                {currentExam.criticalFlag && (
                  <div className="bg-red-600 text-white rounded-2xl p-4 flex items-start gap-3 shadow-sm">
                    <ShieldAlert className="w-6 h-6 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-sm font-bold">
                        🚨 تنبيه أحمر: قيم حرجة وخطيرة
                      </p>
                      <p className="text-xs leading-relaxed text-red-50">
                        {currentExam.criticalAlert ||
                          'توجد نتائج حرجة وخطيرة تستدعي التقييم الطبي العاجل ومراجعة الطبيب فوراً.'}
                      </p>
                    </div>
                  </div>
                )}

                {currentExam.items.length > 0 && (
                  <div className="space-y-3">
                    {currentExam.items.map((item, idx) => {
                      const statusBadgeClass =
                        item.status === 'مرتفعة'
                          ? 'bg-red-100 text-red-800 border-red-200'
                          : item.status === 'منخفضة'
                          ? 'bg-amber-100 text-amber-900 border-amber-200'
                          : 'bg-emerald-100 text-emerald-800 border-emerald-200';

                      return (
                        <div
                          key={`${item.nameAr}-${idx}`}
                          className={`border rounded-2xl p-4 space-y-2 ${
                            item.isCritical
                              ? 'border-red-300 bg-red-50/40'
                              : 'border-slate-200 bg-slate-50/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-sm font-bold text-slate-900">
                              {item.nameAr}
                            </h4>
                            <span
                              className={`px-2.5 py-0.5 text-xs font-bold border rounded-lg ${statusBadgeClass}`}
                            >
                              {item.status}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
                              <span className="text-slate-500">النتيجة: </span>
                              <span className="font-bold text-slate-900 font-mono" dir="ltr">
                                {item.resultValue}
                              </span>
                            </div>
                            <div className="bg-white border border-slate-200 rounded-xl px-3 py-2">
                              <span className="text-slate-500">القيمة الطبيعية: </span>
                              <span className="font-semibold text-slate-800 font-mono" dir="ltr">
                                {item.normalRange}
                              </span>
                            </div>
                          </div>

                          <p className="text-xs text-slate-700 leading-relaxed">
                            {item.explanation}
                          </p>

                          {item.isCritical && (
                            <p className="text-xs font-bold text-red-700">
                              ⛔ قيمة حرجة وخطيرة — تقييم عاجل
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 whitespace-pre-wrap leading-7">
                  {currentExam.summaryText}
                </div>

                {viewerMedia.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <HardDrive className="w-3.5 h-3.5 text-[#00897B]" />
                      <span>الصور المضغوطة المحفوظة في ذاكرة الهاتف ({viewerMedia.length}):</span>
                    </p>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {viewerMedia.map((m) => (
                        <img
                          key={m.id}
                          src={m.dataUrl}
                          alt={m.fileName}
                          className="w-20 h-20 object-cover rounded-xl border border-slate-200 shrink-0"
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center text-center text-sm text-slate-500 py-12">
                ارفع صور التحليل أو ملف PDF (حتى 5 صفحات)، اطمس اسم المريض للخصوصية، ثم اضغط قراءة الفحص.
              </div>
            )}
          </div>

          {/* Saved Exams History (from Firestore exams + local) */}
          {savedExams.length > 0 && (
            <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#00897B]" />
                <span>سجل الفحوصات المحفوظة (exams)</span>
              </h3>
              <div className="divide-y divide-slate-100">
                {savedExams.slice(0, 8).map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => {
                      setCurrentExam(ex);
                      void loadViewerMedia(ex.localImageIds);
                    }}
                    className="w-full py-3 px-2 text-right hover:bg-slate-50 rounded-xl flex items-center justify-between gap-3 transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {ex.examType} {ex.patientLabel ? `· ${ex.patientLabel}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 font-mono">
                        {ex.examDate} · {ex.filesCount} ملف · {ex.thinkingLevelUsed}
                        {ex.syncedToFirestore ? ' · Firestore ✓' : ' · محلي'}
                      </p>
                    </div>
                    {ex.criticalFlag && (
                      <span className="px-2 py-0.5 text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg shrink-0">
                        قيمة حرجة
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
