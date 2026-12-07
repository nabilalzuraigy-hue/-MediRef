import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Eraser,
  EyeOff,
  FileScan,
  FolderHeart,
  HardDrive,
  ImagePlus,
  Loader2,
  Lock,
  ShieldAlert,
  Stethoscope,
  Trash2,
  Undo2,
} from 'lucide-react';
import { IMAGE_TYPES } from '../data/labLibrary';
import {
  buildAnonymizedPatientRef,
  FirestoreCaseAnalysisService,
  FirestoreExamService,
  getTodayIsoDate,
} from '../services/firestoreSync';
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
  GamificationService,
  MedicalAIService,
  PatientService,
  TrialService,
  UsageLimitService,
} from '../services/storage';
import type {
  MedicalExamRecord,
  SavedCaseAnalysis,
  StoredLocalMedia,
} from '../types/medical';
import { MyCasesScreen } from './MyCasesScreen';
import { VirtualPatientSimulator } from './VirtualPatientSimulator';

interface ClinicalLabScreenProps {
  offlineLocked: boolean;
  onOpenSubscription: () => void;
}

type LabWorkspaceMode = 'case' | 'exam' | 'sim';
type LabSubTab = 'lab' | 'my_cases';

export const ClinicalLabScreen: React.FC<ClinicalLabScreenProps> = ({
  offlineLocked,
  onOpenSubscription,
}) => {
  const [subTab, setSubTab] = useState<LabSubTab>('lab');
  const patients = PatientService.getAll();
  const [selectedPatientId, setSelectedPatientId] = useState<string>('GENERAL');

  // Single Unified Top Input State
  const [unifiedText, setUnifiedText] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('ذكر');
  const [bp, setBp] = useState('');
  const [imageType, setImageType] = useState<string>(IMAGE_TYPES[0]);

  const [pages, setPages] = useState<PreparedExamPage[]>([]);
  const [activePageIdx, setActivePageIdx] = useState<number>(0);
  const [preparing, setPreparing] = useState(false);
  const [dragBox, setDragBox] = useState<RedactionBox | null>(null);

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Active Mode Below Buttons
  const [activeMode, setActiveMode] = useState<LabWorkspaceMode>('case');
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [isEscalatedHigh, setIsEscalatedHigh] = useState(false);
  const [error, setError] = useState('');
  const [limitNotice, setLimitNotice] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // Case analysis output
  const [caseOutput, setCaseOutput] = useState<SavedCaseAnalysis | null>(null);
  const [copied, setCopied] = useState(false);

  // Exam reading output
  const [examOutput, setExamOutput] = useState<MedicalExamRecord | null>(null);
  const [viewerMedia, setViewerMedia] = useState<StoredLocalMedia[]>([]);

  const handleLoadPatient = (patientId: string) => {
    setSelectedPatientId(patientId);
    const found = patients.find((p) => p.id === patientId);
    if (!found) return;
    setAge(found.age > 0 ? String(found.age) : '');
    setSex(found.sex || 'ذكر');
    const latestVisit = found.visits[found.visits.length - 1];
    if (latestVisit) {
      setBp(latestVisit.bp || '');
      const parts = [
        latestVisit.symptoms ? `الأعراض: ${latestVisit.symptoms}` : '',
        latestVisit.labs ? `التحاليل: ${latestVisit.labs}` : '',
      ].filter(Boolean);
      if (parts.length > 0) {
        setUnifiedText(parts.join('\n'));
      }
    }
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError('');
    setLimitNotice('');
    setSavedNotice('');
    setPreparing(true);

    try {
      const incoming = Array.from(fileList);
      const nextPages: PreparedExamPage[] = [...pages];

      for (const file of incoming) {
        const slotsLeft = MAX_EXAM_FILES_PER_DAY - nextPages.length;
        if (slotsLeft <= 0) {
          throw new Error(
            `يمكن رفع حتى ${MAX_EXAM_FILES_PER_DAY} صفحات أو صور فقط في المرة الواحدة.`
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

      if (nextPages.length > MAX_EXAM_FILES_PER_DAY) {
        throw new Error(
          `يمكن رفع حتى ${MAX_EXAM_FILES_PER_DAY} صفحات أو صور فقط في المرة الواحدة.`
        );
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

  const handleRunCaseAnalysis = async () => {
    setActiveMode('case');
    setError('');
    setLimitNotice('');
    setSavedNotice('');

    if (offlineLocked) {
      setError('تحليل الحالة متاح بعد تفعيل الحساب الكامل.');
      return;
    }
    if (!UsageLimitService.canUse('case')) {
      setLimitNotice(UsageLimitService.LIMIT_MESSAGE);
      return;
    }
    if (!unifiedText.trim() && !bp.trim()) {
      setError('يرجى كتابة الأعراض أو التحاليل أو الضغط في خانة الإدخال أولاً.');
      return;
    }

    setCaseOutput(null);
    setIsEscalatedHigh(false);
    setStatusMessage('جاري تحليل الحالة ومقارنتها بالمراجع المعتمدة...');
    setLoading(true);

    const res = await MedicalAIService.analyzeCase({
      age,
      sex,
      symptoms: unifiedText.trim(),
      labs: '',
      bp,
      onStatus: (msg, level) => {
        setStatusMessage(msg);
        if (level === 'HIGH') setIsEscalatedHigh(true);
      },
    });

    setLoading(false);

    if (res.error || !res.text) {
      setError(res.error || 'تعذر تحليل الحالة حالياً، يرجى المحاولة مرة أخرى.');
      return;
    }

    UsageLimitService.recordUse('case');
    const uid = TrialService.getDoctorUid();
    GamificationService.awardCaseAnalysis(uid);

    const saved = await FirestoreCaseAnalysisService.saveCaseAnalysis({
      doctorUid: uid,
      createdDate: getTodayIsoDate(),
      age,
      sex,
      bp,
      symptoms: unifiedText.trim(),
      labs: '',
      criticalFlag: Boolean(res.criticalFlag),
      criticalAlert: res.criticalAlert || '',
      resultText: res.text,
      thinkingLevelUsed: res.thinkingLevelUsed || 'MEDIUM',
    });

    setCaseOutput(saved);
    setSavedNotice('تم الحفظ في حالاتي');
  };

  const handleRunExamReading = async () => {
    setActiveMode('exam');
    setError('');
    setLimitNotice('');
    setSavedNotice('');

    if (offlineLocked) {
      setError('قراءة وترجمة الفحوصات متاحة بعد تفعيل الحساب الكامل.');
      return;
    }
    if (!UsageLimitService.canUse('exam')) {
      setLimitNotice(UsageLimitService.LIMIT_MESSAGE);
      return;
    }
    if (pages.length === 0) {
      setError('يرجى رفع صورة الفحص أو ملف PDF أو التصوير بالكاميرا أولاً (حتى 5 صفحات).');
      return;
    }

    setExamOutput(null);
    setIsEscalatedHigh(false);
    setStatusMessage('جاري ضغط الصور وقراءة الفحص وترجمته...');
    setLoading(true);

    try {
      const today = getTodayIsoDate();
      const patientRef = buildAnonymizedPatientRef(selectedPatientId);
      const savedLocalIds = await LocalMediaService.saveCompressedPages(
        patientRef,
        today,
        pages
      );

      const res = await MedicalAIService.analyzeMedicalExamBatch({
        images: pages.map((p) => ({
          imageBase64: p.base64,
          mimeType: p.mimeType,
        })),
        imageType: unifiedText.trim()
          ? `${imageType} (${unifiedText.trim().slice(0, 60)})`
          : imageType,
        onStatus: (msg, level) => {
          setStatusMessage(msg);
          if (level === 'HIGH') setIsEscalatedHigh(true);
        },
      });

      if (res.error || !res.data) {
        setError(res.error || 'تعذر قراءة الفحص.');
        setLoading(false);
        return;
      }

      UsageLimitService.recordUse('exam');
      const uid = TrialService.getDoctorUid();
      GamificationService.awardExamReading(uid);

      const selectedPatient = patients.find((p) => p.id === selectedPatientId);
      const saveResult = await FirestoreExamService.saveExamResult({
        doctorUid: uid,
        patientRef,
        patientLabel: selectedPatient ? selectedPatient.name : 'مريض عام',
        examDate: today,
        examType: imageType,
        filesCount: pages.length,
        thinkingLevelUsed: res.data.thinkingLevelUsed,
        criticalFlag: res.data.criticalFlag,
        criticalAlert: res.data.criticalAlert,
        items: res.data.items,
        summaryText: res.data.summaryText,
        localImageIds: savedLocalIds,
      });

      setExamOutput(saveResult.savedRecord);
      try {
        const media = await LocalMediaService.getMediaByIds(
          saveResult.savedRecord.localImageIds
        );
        setViewerMedia(media);
      } catch {
        setViewerMedia([]);
      }
      setPages([]);
      setActivePageIdx(0);
      setSavedNotice('تم الحفظ في حالاتي');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'حدث خطأ أثناء قراءة الفحص');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyCase = async () => {
    if (!caseOutput?.resultText) return;
    await navigator.clipboard.writeText(caseOutput.resultText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            مختبر الحالة السريرية
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            مكان واحد لكتابة الحالة أو تصويرها أو رفع ملفاتها، ثم اختيار التحليل أو قراءة الفحص أو محاكاة المريض الافتراضي
          </p>
        </div>
      </div>

      {/* Sub-tabs inside Clinical Lab: المختبر والمحاكاة | حالاتي */}
      <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1.5 rounded-2xl max-w-md">
        <button
          type="button"
          onClick={() => setSubTab('lab')}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
            subTab === 'lab'
              ? 'bg-white text-[#00695C] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <BrainCircuit className="w-4 h-4 shrink-0" />
          <span>المختبر والمحاكاة</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('my_cases')}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
            subTab === 'my_cases'
              ? 'bg-white text-[#00695C] shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FolderHeart className="w-4 h-4 shrink-0" />
          <span>حالاتي</span>
        </button>
      </div>

      {subTab === 'my_cases' ? (
        <MyCasesScreen />
      ) : (
        <>

      {/* Emergency Red Flags Banner */}
      <div className="bg-red-50/90 border border-red-200 rounded-2xl shadow-sm p-4 flex items-start gap-2.5 text-xs font-semibold text-red-900">
        <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
        <span>
          ⛔ إذا ألم صدر + تعرق + ضيق نفس، أو SpO2 أقل من 90، توجه للطوارئ فورا. للتدريب والتعليم المرجعي فقط وليس بديلاً عن الطبيب.
        </span>
      </div>

      {/* SINGLE UNIFIED TOP INPUT CARD */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {patients.length > 0 && (
            <div className="col-span-2 sm:col-span-1">
              <label
                htmlFor="lab-patient-select"
                className="block text-[11px] font-bold text-slate-600 mb-1"
              >
                تعبئة من ملف محلي
              </label>
              <select
                id="lab-patient-select"
                value={selectedPatientId}
                onChange={(e) => handleLoadPatient(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
              >
                <option value="GENERAL">مريض عام (بدون اسم)</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="lab-age"
              className="block text-[11px] font-bold text-slate-600 mb-1"
            >
              العمر
            </label>
            <input
              id="lab-age"
              type="number"
              min={0}
              max={120}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              placeholder="مثال: 45"
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl tabular-nums focus:outline-none focus:ring-2 focus:ring-[#00897B]"
            />
          </div>

          <div>
            <label
              htmlFor="lab-sex"
              className="block text-[11px] font-bold text-slate-600 mb-1"
            >
              الجنس
            </label>
            <select
              id="lab-sex"
              value={sex}
              onChange={(e) => setSex(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
            >
              <option value="ذكر">ذكر</option>
              <option value="أنثى">أنثى</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="lab-bp"
              className="block text-[11px] font-bold text-slate-600 mb-1"
            >
              الضغط / نوع الفحص
            </label>
            <div className="flex gap-1.5">
              <input
                id="lab-bp"
                type="text"
                dir="ltr"
                value={bp}
                onChange={(e) => setBp(e.target.value)}
                placeholder="130/80"
                className="w-1/2 px-2.5 py-2 text-xs text-right font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
              />
              <select
                aria-label="نوع الفحص"
                value={imageType}
                onChange={(e) => setImageType(e.target.value)}
                className="w-1/2 px-2 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
              >
                {IMAGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Single Writing Box + Camera + Upload PDF */}
        <div className="space-y-3">
          <textarea
            id="unified-clinical-input"
            rows={4}
            value={unifiedText}
            onChange={(e) => setUnifiedText(e.target.value)}
            placeholder="اكتب هنا الأعراض أو نتائج التحاليل أو وصف الحالة، أو صوّر بالكاميرا / ارفع ملف PDF أو صور الفحوصات (حتى 5 صفحات في المرة الواحدة)..."
            className="w-full px-4 py-3 text-sm bg-slate-50/70 border border-slate-300 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00897B] leading-relaxed"
          />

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

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={preparing || pages.length >= MAX_EXAM_FILES_PER_DAY}
                onClick={() => cameraInputRef.current?.click()}
                className="px-4 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl inline-flex items-center gap-1.5 transition-colors"
              >
                <Camera className="w-4 h-4 text-[#00695C]" />
                <span>كاميرا</span>
              </button>
              <button
                type="button"
                disabled={preparing || pages.length >= MAX_EXAM_FILES_PER_DAY}
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl inline-flex items-center gap-1.5 transition-colors"
              >
                {preparing ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#00695C]" />
                ) : (
                  <ImagePlus className="w-4 h-4 text-[#00695C]" />
                )}
                <span>رفع PDF أو صور</span>
              </button>
            </div>

            <span className="text-xs font-mono text-slate-500 tabular-nums">
              الملفات المرفوعة: {pages.length} / {MAX_EXAM_FILES_PER_DAY} صفحات
            </span>
          </div>

          {/* Preview & Privacy Redaction if pages attached */}
          {activePage && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3">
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
                    className="w-full max-h-64 object-contain mx-auto pointer-events-none select-none"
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

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="flex items-center gap-1 font-semibold text-[#00695C]">
                  <HardDrive className="w-3.5 h-3.5" />
                  ضغط تلقائي: {activePage.originalSizeKB} KB ← {activePage.compressedSizeKB} KB
                </span>
                <span>اسحب فوق اسم المريض لإخفائه قبل القراءة</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleMaskHeaderStrip()}
                  className="py-1.5 px-3 text-xs font-bold text-slate-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl inline-flex items-center gap-1.5"
                >
                  <EyeOff className="w-3.5 h-3.5 text-amber-700" />
                  <span>طمس أعلى الورقة (الاسم)</span>
                </button>
                <button
                  type="button"
                  disabled={activePage.redactions.length === 0}
                  onClick={() => void handleUndoRedaction()}
                  className="py-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 rounded-xl inline-flex items-center gap-1"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>تراجع</span>
                </button>
                <button
                  type="button"
                  disabled={activePage.redactions.length === 0}
                  onClick={() => void handleClearRedactions()}
                  className="py-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 rounded-xl inline-flex items-center gap-1"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>مسح</span>
                </button>
              </div>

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
                      className="w-14 h-14 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePage(idx)}
                      aria-label="حذف الصفحة"
                      className="absolute top-0.5 left-0.5 p-0.5 bg-slate-900/80 text-white rounded-md hover:bg-red-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 3 CLEAR ACTION BUTTONS BELOW THE SINGLE INPUT */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunCaseAnalysis()}
            className={`py-3.5 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-xs ${
              activeMode === 'case'
                ? 'bg-[#00695C] text-white'
                : 'bg-teal-50 text-[#00695C] border border-teal-200 hover:bg-teal-100'
            }`}
          >
            <BrainCircuit className="w-4 h-4 shrink-0" />
            <span>1. تحليل حالة</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunExamReading()}
            className={`py-3.5 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-xs ${
              activeMode === 'exam'
                ? 'bg-[#00695C] text-white'
                : 'bg-teal-50 text-[#00695C] border border-teal-200 hover:bg-teal-100'
            }`}
          >
            <FileScan className="w-4 h-4 shrink-0" />
            <span>2. قراءة وترجمة فحص</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setError('');
              setLimitNotice('');
              setSavedNotice('');
              setActiveMode('sim');
            }}
            className={`py-3.5 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-xs ${
              activeMode === 'sim'
                ? 'bg-[#00695C] text-white'
                : 'bg-teal-50 text-[#00695C] border border-teal-200 hover:bg-teal-100'
            }`}
          >
            <Stethoscope className="w-4 h-4 shrink-0" />
            <span>3. محاكاة مريض افتراضي</span>
          </button>
        </div>
      </div>

      {/* Notice / Error Area for Case & Exam Modes */}
      {activeMode !== 'sim' && limitNotice && (
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-amber-950">
            <Lock className="w-5 h-5 text-amber-700 shrink-0" />
            <span>{limitNotice}</span>
          </div>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="px-4 py-2 text-xs font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl transition-colors"
          >
            تفعيل الحساب الكامل
          </button>
        </div>
      )}

      {activeMode !== 'sim' && error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-sm text-red-800 flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* OUTPUT WORKSPACE BELOW */}
      {activeMode === 'case' && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 min-h-[260px] flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              نتيجة تحليل الحالة (مرجعي فقط)
            </h3>
            {caseOutput && (
              <div className="flex items-center gap-2">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-[#00695C] bg-teal-50 border border-teal-200 rounded-xl">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>تم الحفظ</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyCase()}
                  className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-10">
              <Loader2 className="w-8 h-8 animate-spin text-[#00897B]" />
              <p className="text-sm font-semibold text-slate-700">
                {statusMessage}
              </p>
              {isEscalatedHigh && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-xs font-bold text-red-800 max-w-md">
                  ⚠️ تم رصد مؤشرات حرجة — جاري التدقيق الأعمق الآن.
                </div>
              )}
            </div>
          ) : caseOutput ? (
            <div className="space-y-4">
              {caseOutput.criticalAlert && (
                <div className="bg-red-600 text-white rounded-2xl p-4 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <p className="text-xs font-bold leading-relaxed">
                    {caseOutput.criticalAlert}
                  </p>
                </div>
              )}
              <div className="text-sm text-slate-800 whitespace-pre-wrap leading-7 select-text">
                {caseOutput.resultText}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-center text-sm text-slate-500 py-10">
              اكتب الأعراض أو التحاليل في الخانة بالأعلى ثم اضغط &quot;1. تحليل حالة&quot; لعرض القراءة المرجعية وحفظها تلقائياً في حالاتي.
            </div>
          )}
        </div>
      )}

      {activeMode === 'exam' && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 min-h-[260px] flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              قراءة وترجمة الفحص بالعربي (مرجعي فقط)
            </h3>
            {examOutput && savedNotice && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-[#00695C] bg-teal-50 border border-teal-200 rounded-xl">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>تم الحفظ</span>
              </span>
            )}
          </div>

          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 py-10">
              <Loader2 className="w-8 h-8 animate-spin text-[#00897B]" />
              <p className="text-sm font-semibold text-slate-700">
                {statusMessage}
              </p>
              {isEscalatedHigh && (
                <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-xs font-bold text-red-800 max-w-md">
                  ⚠️ توجد قيم حرجة — جاري التدقيق الأعمق الآن.
                </div>
              )}
            </div>
          ) : examOutput ? (
            <div className="space-y-4">
              {examOutput.criticalFlag && (
                <div className="bg-red-600 text-white rounded-2xl p-4 flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold">تنبيه أحمر: قيم حرجة وخطيرة</p>
                    <p className="text-xs text-red-50 mt-0.5">
                      {examOutput.criticalAlert}
                    </p>
                  </div>
                </div>
              )}

              {examOutput.items.length > 0 && (
                <div className="space-y-3">
                  {examOutput.items.map((item, idx) => {
                    const badgeClass =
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
                            className={`px-2.5 py-0.5 text-xs font-bold border rounded-lg ${badgeClass}`}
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
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800 whitespace-pre-wrap leading-7">
                {examOutput.summaryText}
              </div>

              {viewerMedia.length > 0 && (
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
              )}
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-center text-sm text-slate-500 py-10">
              صوّر الفحص بالكاميرا أو ارفع صور/PDF (حتى 5 صفحات)، ثم اضغط &quot;2. قراءة وترجمة فحص&quot; لعرض النتائج وحفظها تلقائياً في حالاتي.
            </div>
          )}
        </div>
      )}

      {activeMode === 'sim' && (
        <VirtualPatientSimulator
          offlineLocked={offlineLocked}
          seedContext={unifiedText}
          onOpenSubscription={onOpenSubscription}
          onOpenMyCases={() => setSubTab('my_cases')}
        />
      )}
        </>
      )}
    </div>
  );
};
