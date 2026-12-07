import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpenCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FlaskConical,
  Loader2,
  Lock,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  OFFLINE_SIM_CASES,
  SIM_TEST_CATALOG,
  type OfflineDiagnosisChoice,
  type OfflineHistoryChoice,
  type OfflinePlanChoice,
  type OfflineSimCase,
} from '../data/offlineCases';
import {
  FirestoreSimulationService,
  getTodayIsoDate,
} from '../services/firestoreSync';
import {
  GamificationService,
  MedicalAIService,
  SeenOfflineCasesService,
  TrialService,
  UsageLimitService,
} from '../services/storage';
import type {
  GamificationProfile,
  SavedSimulationRecord,
  SimChatMessage,
  SimConnectivity,
  SimEvaluation,
  SimFormat,
  SimLevel,
  SimSpecialty,
  SimTestOrderId,
  SimTestResult,
} from '../types/medical';

interface VirtualPatientSimulatorProps {
  offlineLocked: boolean;
  seedContext?: string;
  onOpenSubscription: () => void;
  onOpenMyCases: () => void;
}

const SPECIALTIES: SimSpecialty[] = ['طوارئ', 'باطنة', 'أطفال', 'نساء وولادة'];
const LEVELS: SimLevel[] = ['طالب سنة رابعة', 'طبيب امتياز', 'طبيب مقيم'];
const FORMATS: SimFormat[] = ['تدريب حر', 'وضع OSCE'];
const MAX_CHAT_MESSAGES = 30;
const OSCE_DURATION_SECONDS = 8 * 60;

export const VirtualPatientSimulator: React.FC<VirtualPatientSimulatorProps> = ({
  offlineLocked,
  seedContext,
  onOpenSubscription,
  onOpenMyCases,
}) => {
  const [specialty, setSpecialty] = useState<SimSpecialty>('طوارئ');
  const [level, setLevel] = useState<SimLevel>('طبيب امتياز');
  const [format, setFormat] = useState<SimFormat>('تدريب حر');
  const [mode, setMode] = useState<SimConnectivity>(() =>
    typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'أوفلاين'
      : offlineLocked
      ? 'أوفلاين'
      : 'أونلاين'
  );

  // Stage 0 = setup, 1 = reception/chat, 2 = exam & tests, 3 = diagnosis & plan, 4 = eval & saved
  const [stage, setStage] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [limitNotice, setLimitNotice] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  // Active online state
  const [hiddenStateToken, setHiddenStateToken] = useState('');
  const [vitals, setVitals] = useState('');
  const [messages, setMessages] = useState<SimChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [chatLimitReached, setChatLimitReached] = useState(false);

  // Active offline state
  const [offlineCase, setOfflineCase] = useState<OfflineSimCase | null>(null);
  const [askedHistoryIds, setAskedHistoryIds] = useState<string[]>([]);
  const [selectedDiagChoice, setSelectedDiagChoice] =
    useState<OfflineDiagnosisChoice | null>(null);
  const [selectedPlanChoice, setSelectedPlanChoice] =
    useState<OfflinePlanChoice | null>(null);

  // Shared Stage 2 & 3 & 4 state
  const [orderedTests, setOrderedTests] = useState<SimTestResult[]>([]);
  const [orderingTestId, setOrderingTestId] = useState<SimTestOrderId | null>(
    null
  );
  const [studentDiagnosis, setStudentDiagnosis] = useState('');
  const [studentPlan, setStudentPlan] = useState('');
  const [evaluation, setEvaluation] = useState<SimEvaluation | null>(null);
  const [earnedPoints, setEarnedPoints] = useState(0);
  const [savedRecord, setSavedRecord] = useState<SavedSimulationRecord | null>(
    null
  );

  // OSCE countdown
  const [osceSecondsLeft, setOsceSecondsLeft] = useState(OSCE_DURATION_SECONDS);

  // Gamification
  const [profile, setProfile] = useState<GamificationProfile>(() =>
    GamificationService.getProfile()
  );

  const chatEndRef = useRef<HTMLDivElement>(null);
  const sessionIdRef = useRef<string>('');
  const isFinalizingRef = useRef<boolean>(false);
  const sessionSavedRef = useRef<boolean>(false);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (stage < 1 || stage > 3 || format !== 'وضع OSCE') return;
    const timer = window.setInterval(() => {
      setOsceSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, format]);

  const formattedOsceTime = useMemo(() => {
    const mins = Math.floor(osceSecondsLeft / 60);
    const secs = osceSecondsLeft % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [osceSecondsLeft]);

  const resetSessionState = () => {
    sessionIdRef.current = '';
    isFinalizingRef.current = false;
    sessionSavedRef.current = false;
    setStage(0);
    setError('');
    setLimitNotice('');
    setSavedNotice('');
    setHiddenStateToken('');
    setVitals('');
    setMessages([]);
    setChatInput('');
    setSendingChat(false);
    setChatLimitReached(false);
    setOfflineCase(null);
    setAskedHistoryIds([]);
    setSelectedDiagChoice(null);
    setSelectedPlanChoice(null);
    setOrderedTests([]);
    setOrderingTestId(null);
    setStudentDiagnosis('');
    setStudentPlan('');
    setEvaluation(null);
    setEarnedPoints(0);
    setSavedRecord(null);
    setOsceSecondsLeft(OSCE_DURATION_SECONDS);
    setProfile(GamificationService.getProfile());
  };

  const persistAndFinalizeEvaluation = async (params: {
    caseTitle: string;
    evalData: SimEvaluation;
    diagText: string;
    planText: string;
    msgCount: number;
    tests: SimTestResult[];
  }) => {
    if (sessionSavedRef.current) {
      setStage(4);
      return;
    }
    sessionSavedRef.current = true;

    const uid = TrialService.getDoctorUid();
    const { pointsEarned, profile: updatedProfile } =
      GamificationService.awardSimulation(
        params.evalData.score,
        format === 'وضع OSCE',
        uid
      );
    setEarnedPoints(pointsEarned);
    setProfile(updatedProfile);
    setEvaluation(params.evalData);

    const record = await FirestoreSimulationService.saveSimulation({
      sessionId: sessionIdRef.current || `sim_${uid}_${Date.now()}`,
      doctorUid: uid,
      simDate: getTodayIsoDate(),
      specialty,
      level,
      format,
      mode,
      caseTitle: params.caseTitle,
      messagesCount: params.msgCount,
      orderedTests: params.tests,
      studentDiagnosis: params.diagText,
      studentPlan: params.planText,
      score: params.evalData.score,
      strengths: params.evalData.strengths,
      redFlags: params.evalData.redFlags,
      references: params.evalData.references,
      correctDiagnosis: params.evalData.correctDiagnosis,
      recommendedManagement: params.evalData.recommendedManagement,
      summaryFeedback: params.evalData.summaryFeedback,
      pointsEarned,
    });
    setSavedRecord(record);
    setSavedNotice('تم الحفظ في حالاتي');
    setStage(4);
  };

  const handleStartSimulation = async () => {
    if (loading) return;
    setError('');
    setLimitNotice('');
    setSavedNotice('');
    isFinalizingRef.current = false;
    sessionSavedRef.current = false;

    if (!UsageLimitService.canUse('sim')) {
      setLimitNotice(UsageLimitService.LIMIT_MESSAGE);
      return;
    }

    const uid = TrialService.getDoctorUid();
    sessionIdRef.current = `sim_${uid}_${Date.now()}`;

    if (mode === 'أونلاين') {
      if (offlineLocked) {
        setError('الوضع الأونلاين يتطلب اشتراكاً مفعلاً، يمكنك اختيار الوضع الأوفلاين (30 حالة جاهزة) مجاناً.');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setError('أنت غير متصل بالإنترنت حالياً. اختر الوضع الأوفلاين (30 حالة جاهزة) للعمل بدون إنترنت.');
        return;
      }

      setLoading(true);
      const res = await MedicalAIService.startSimulation({
        specialty,
        level,
        format,
        seedContext: seedContext?.trim() || undefined,
      });
      setLoading(false);

      if (res.error || !res.hiddenStateToken || !res.patientOpening) {
        setError(res.error || 'تعذر بدء جلسة المحاكاة، يرجى المحاولة مرة أخرى.');
        return;
      }

      UsageLimitService.recordUse('sim');
      setHiddenStateToken(res.hiddenStateToken);
      setVitals(res.vitals || '');
      setMessages([
        {
          role: 'patient',
          text: res.patientOpening,
          timestampIso: new Date().toISOString(),
        },
      ]);
      setOsceSecondsLeft(OSCE_DURATION_SECONDS);
      setStage(1);
      return;
    }

    // Offline 30-case bundle: strictly avoid repeating previously seen cases
    const pool = OFFLINE_SIM_CASES.filter((c) => c.specialty === specialty);
    const candidates = pool.length > 0 ? pool : OFFLINE_SIM_CASES;
    const seenIds = new Set(SeenOfflineCasesService.getSeenIds(uid));
    const savedTitles = new Set(
      FirestoreSimulationService.getLocalSimulations(uid).map((s) => s.caseTitle)
    );
    let unseen = candidates.filter(
      (c) => !seenIds.has(c.id) && !savedTitles.has(c.title)
    );
    if (unseen.length === 0) {
      unseen = candidates.filter((c) => !seenIds.has(c.id));
    }
    if (unseen.length === 0) {
      const lastId = SeenOfflineCasesService.getSeenIds(uid).slice(-1)[0] || '';
      unseen = candidates.filter((c) => c.id !== lastId);
      if (unseen.length === 0) unseen = candidates;
      SeenOfflineCasesService.resetExceptLast(lastId, uid);
    }

    const picked = unseen[Math.floor(Math.random() * unseen.length)];
    SeenOfflineCasesService.markSeen(picked.id, uid);
    UsageLimitService.recordUse('sim');
    setOfflineCase(picked);
    setVitals(picked.vitals);
    setMessages([
      {
        role: 'patient',
        text: `${picked.patientAgeSex}: ${picked.openingStatement}`,
        timestampIso: new Date().toISOString(),
      },
    ]);
    setOsceSecondsLeft(OSCE_DURATION_SECONDS);
    setStage(1);
  };

  const autoFinishOnlineAt30Messages = async (
    finalMessages: SimChatMessage[],
    currentTests: SimTestResult[]
  ) => {
    setLoading(true);
    const diag =
      studentDiagnosis.trim() ||
      'اكتمل عدد الرسائل المسموح به في المحادثة (30 رسالة) قبل إدخال التشخيص.';
    const plan =
      studentPlan.trim() ||
      'لم تُكتب خطة علاج نهائية قبل انتهاء الحد الأقصى للرسائل.';
    const evalRes = await MedicalAIService.evaluateSimulation({
      hiddenStateToken,
      studentDiagnosis: diag,
      studentPlan: plan,
      history: finalMessages.map((m) => ({ role: m.role, text: m.text })),
      orderedTests: currentTests.map((t) => ({
        id: t.id,
        label: t.label,
        result: t.result,
      })),
    });
    setLoading(false);

    if (evalRes.error) {
      await persistAndFinalizeEvaluation({
        caseTitle: 'جلسة محاكاة مكتملة',
        diagText: diag,
        planText: plan,
        msgCount: finalMessages.length,
        tests: currentTests,
        evalData: {
          score: 50,
          correctDiagnosis: 'هذه النقطة تحتاج مراجعة استشاري',
          recommendedManagement:
            'يرجى مراجعة بروتوكول AHA / NICE / WHO المناسب للحالة.',
          strengths: ['تم التفاعل في استقبال المريض وطلب الفحوصات'],
          redFlags: ['تعذر استكمال التقييم المفصل بسبب انقطاع الشبكة — تم حفظ الجلسة'],
          references: [
            {
              point: 'مراجعة التدبير السريري المعتمد',
              source: 'NICE / AHA / WHO Guidelines',
            },
          ],
          summaryFeedback: 'اكتملت الرسائل الثلاثون وتم حفظ الجلسة تلقائياً.',
        },
      });
      return;
    }

    await persistAndFinalizeEvaluation({
      caseTitle: evalRes.caseTitle || 'حالة محاكاة سريرية',
      diagText: diag,
      planText: plan,
      msgCount: finalMessages.length,
      tests: currentTests,
      evalData: {
        score: evalRes.score ?? 0,
        correctDiagnosis: evalRes.correctDiagnosis || '',
        recommendedManagement: evalRes.recommendedManagement || '',
        strengths: evalRes.strengths || [],
        redFlags: evalRes.redFlags || [],
        references: evalRes.references || [],
        summaryFeedback:
          evalRes.summaryFeedback ||
          'اكتملت الجلسة عند 30 رسالة وتم الحفظ تلقائياً.',
      },
    });
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = chatInput.trim();
    if (!clean || sendingChat || chatLimitReached) return;
    if (messages.length >= MAX_CHAT_MESSAGES) {
      setChatLimitReached(true);
      await autoFinishOnlineAt30Messages(messages, orderedTests);
      return;
    }

    setError('');
    setChatInput('');
    const studentMsg: SimChatMessage = {
      role: 'student',
      text: clean,
      timestampIso: new Date().toISOString(),
    };
    const nextHistory = [...messages, studentMsg];
    setMessages(nextHistory);
    setSendingChat(true);

    const res = await MedicalAIService.interactSimulation({
      hiddenStateToken,
      actionType: 'chat',
      studentMessage: clean,
      history: nextHistory.map((m) => ({ role: m.role, text: m.text })),
      orderedTests: orderedTests.map((t) => ({
        id: t.id,
        label: t.label,
        result: t.result,
      })),
    });

    setSendingChat(false);
    if (res.error) {
      setError(res.error);
      return;
    }

    const replyMsg: SimChatMessage = {
      role: 'patient',
      text: res.reply || 'هل يمكنك توضيح سؤالك يا دكتور؟',
      timestampIso: new Date().toISOString(),
    };
    const finalMessages = [...nextHistory, replyMsg].slice(0, MAX_CHAT_MESSAGES);
    setMessages(finalMessages);

    if (res.limitReached || finalMessages.length >= MAX_CHAT_MESSAGES) {
      setChatLimitReached(true);
      await autoFinishOnlineAt30Messages(finalMessages, orderedTests);
    }
  };

  const handleAskOfflineQuestion = (choice: OfflineHistoryChoice) => {
    if (askedHistoryIds.includes(choice.id)) return;
    setAskedHistoryIds((prev) => [...prev, choice.id]);
    const now = new Date().toISOString();
    setMessages((prev) => [
      ...prev,
      { role: 'student', text: choice.question, timestampIso: now },
      { role: 'patient', text: choice.patientAnswer, timestampIso: now },
    ]);
  };

  const handleOrderTest = async (testId: SimTestOrderId, label: string) => {
    if (orderedTests.some((t) => t.id === testId) || orderingTestId) return;
    setError('');

    if (mode === 'أوفلاين' && offlineCase) {
      const resultText =
        offlineCase.tests[testId] ||
        'النتيجة ضمن الحدود المتوقعة — هذه النقطة تحتاج مراجعة استشاري.';
      setOrderedTests((prev) => [
        ...prev,
        {
          id: testId,
          label,
          result: resultText,
          orderedAtIso: new Date().toISOString(),
        },
      ]);
      return;
    }

    setOrderingTestId(testId);
    const res = await MedicalAIService.interactSimulation({
      hiddenStateToken,
      actionType: 'order_test',
      orderedTestId: testId,
      history: messages.map((m) => ({ role: m.role, text: m.text })),
      orderedTests: orderedTests.map((t) => ({
        id: t.id,
        label: t.label,
        result: t.result,
      })),
    });
    setOrderingTestId(null);

    if (res.error || !res.testResult) {
      setError(res.error || 'تعذر الحصول على نتيجة الفحص.');
      return;
    }

    setOrderedTests((prev) => [
      ...prev,
      {
        id: testId,
        label: res.testResult?.label || label,
        result: res.testResult?.result || '',
        orderedAtIso: new Date().toISOString(),
      },
    ]);
  };

  const handleEvaluateOnline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFinalizingRef.current || sessionSavedRef.current || loading) return;
    if (!studentDiagnosis.trim() && !studentPlan.trim()) {
      setError('يرجى كتابة التشخيص وخطة العلاج والأدوية للتقييم.');
      return;
    }
    isFinalizingRef.current = true;
    setError('');
    setLoading(true);
    const res = await MedicalAIService.evaluateSimulation({
      hiddenStateToken,
      studentDiagnosis: studentDiagnosis.trim(),
      studentPlan: studentPlan.trim(),
      history: messages.map((m) => ({ role: m.role, text: m.text })),
      orderedTests: orderedTests.map((t) => ({
        id: t.id,
        label: t.label,
        result: t.result,
      })),
    });
    setLoading(false);

    if (res.error) {
      isFinalizingRef.current = false;
      setError(res.error);
      return;
    }

    await persistAndFinalizeEvaluation({
      caseTitle: res.caseTitle || 'حالة محاكاة سريرية',
      diagText: studentDiagnosis.trim(),
      planText: studentPlan.trim(),
      msgCount: messages.length,
      tests: orderedTests,
      evalData: {
        score: res.score ?? 0,
        correctDiagnosis: res.correctDiagnosis || '',
        recommendedManagement: res.recommendedManagement || '',
        strengths: res.strengths || [],
        redFlags: res.redFlags || [],
        references: res.references || [],
        summaryFeedback: res.summaryFeedback || '',
      },
    });
  };

  const handleEvaluateOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFinalizingRef.current || sessionSavedRef.current || loading) return;
    if (!offlineCase || !selectedDiagChoice || !selectedPlanChoice) {
      setError('يرجى اختيار التشخيص وخطة العلاج المناسبة قبل التقييم.');
      return;
    }
    isFinalizingRef.current = true;
    setLoading(true);
    setError('');

    let score = 0;
    const strengths: string[] = [];
    const redFlags: string[] = [];

    const highYieldAsked = offlineCase.historyOptions.filter(
      (h) => h.isHighYield && askedHistoryIds.includes(h.id)
    ).length;
    if (highYieldAsked >= 2) {
      score += 20;
      strengths.push('أخذ تاريخ مرضي مركز وشامل للأعراض والعوامل الخطرة');
    } else if (highYieldAsked === 1) {
      score += 10;
      strengths.push('طرح سؤال مهم في التاريخ المرضي');
    } else {
      redFlags.push('لم تُستكشف الأسئلة الجوهرية في التاريخ المرضي');
    }

    const askedPhysicalOrEssential = orderedTests.length;
    if (askedPhysicalOrEssential >= 2) {
      score += 20;
      strengths.push('طلب الفحوصات السريرية والمخبرية المترابطة مع الحالة');
    } else if (askedPhysicalOrEssential === 1) {
      score += 10;
    } else {
      redFlags.push('إغفال الفحص السريري والفحوصات الأولية قبل وضع الخطة');
    }

    if (selectedDiagChoice.isCorrect) {
      score += 30;
      strengths.push(`تحديد التشخيص الصحيح بدقة: ${offlineCase.correctDiagnosis}`);
    } else {
      redFlags.push(
        `تشخيص غير دقيق: تم اختيار "${selectedDiagChoice.label}" بينما الصحيح "${offlineCase.correctDiagnosis}"`
      );
    }

    if (selectedPlanChoice.isCorrect) {
      score += 30;
      strengths.push('اختيار خطة العلاج والجرعة الموافقة للبروتوكولات المعتمدة');
    } else if (selectedPlanChoice.isDangerousError) {
      redFlags.push(
        selectedPlanChoice.dangerNote ||
          'خطأ سريري خطير في خطة العلاج قد يضر المريض!'
      );
    } else {
      score += 10;
      redFlags.push('خطة العلاج المختارة غير مكتملة مقارنة بالبروتوكول المعتمد');
    }

    if (strengths.length === 0) {
      strengths.push('تم إكمال خطوات الحالة ومراجعتها');
    }

    const finalScore = Math.min(100, Math.max(0, score));

    await persistAndFinalizeEvaluation({
      caseTitle: offlineCase.title,
      diagText: selectedDiagChoice.label,
      planText: selectedPlanChoice.label,
      msgCount: messages.length,
      tests: orderedTests,
      evalData: {
        score: finalScore,
        correctDiagnosis: offlineCase.correctDiagnosis,
        recommendedManagement: offlineCase.recommendedManagement,
        strengths,
        redFlags,
        references: offlineCase.references,
        summaryFeedback:
          finalScore >= 80
            ? 'أداء سريري متميز ومتوافق مع الأدلة الإرشادية المعتمدة.'
            : finalScore >= 50
            ? 'أداء مقبول، راجع الملاحظات والـ Red Flags لتفادي الأخطاء الحرجة.'
            : 'تحتاج هذه الحالة إلى مراجعة مركّزة للبروتوكول العلاجي وعلامات الخطر.',
      },
    });
    setLoading(false);
  };

  const progressPct = Math.min(
    100,
    Math.round((profile.points / Math.max(1, profile.nextLevelPoints)) * 100)
  );

  return (
    <div className="space-y-5">
      {/* Fixed Mandatory Educational Banner on EVERY Simulator Screen */}
      <div className="bg-amber-50/90 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-amber-950">
          <ShieldCheck className="w-5 h-5 text-[#00695C] shrink-0" />
          <p className="text-xs md:text-sm font-bold">
            للتدريب التعليمي فقط، وليس بديلا عن الطبيب
          </p>
        </div>
        {stage >= 1 && stage <= 3 && format === 'وضع OSCE' && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-amber-300 rounded-xl text-xs font-mono font-bold text-red-700 tabular-nums shrink-0">
            <Clock className="w-3.5 h-3.5" />
            <span>OSCE {formattedOsceTime}</span>
          </div>
        )}
      </div>

      {/* Gamification Summary Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-teal-50 text-[#00695C] flex items-center justify-center shrink-0">
            <Trophy className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs text-slate-500 font-medium">المستوى التدريبي</p>
            <p className="text-sm font-bold text-slate-900">
              {profile.levelTitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-5 flex-wrap">
          <div className="text-right">
            <p className="text-xs text-slate-500">النقاط</p>
            <p className="text-base font-bold font-mono tabular-nums text-[#00695C]">
              {profile.points} نقطة
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">حالات مكتملة</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900">
              {profile.completedSimulations}
            </p>
          </div>
          <div className="w-36 hidden sm:block">
            <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1 font-mono tabular-nums">
              <span>التقدم</span>
              <span>
                {profile.points}/{profile.nextLevelPoints}
              </span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#00897B] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {limitNotice && (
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

      {/* 5-Stage Progress Indicator when active */}
      {stage > 0 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
          {[
            { num: 1, label: '1. استقبال المريض' },
            { num: 2, label: '2. الفحص والفحوصات' },
            { num: 3, label: '3. التشخيص والعلاج' },
            { num: 4, label: '4. بطاقة التقييم' },
            { num: 5, label: '5. حفظ في حالاتي' },
          ].map((s) => {
            const active = stage === s.num || (stage === 4 && s.num === 5);
            const done = stage > s.num || (stage === 4 && s.num === 5);
            return (
              <div
                key={s.num}
                className={`px-3 py-2 rounded-xl text-center font-bold transition-colors ${
                  active
                    ? 'bg-[#00695C] text-white'
                    : done
                    ? 'bg-teal-50 text-[#00695C] border border-teal-200'
                    : 'bg-slate-50 text-slate-500'
                }`}
              >
                {s.label}
              </div>
            );
          })}
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-start gap-2.5 text-sm text-red-800">
          <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* STAGE 0: SETUP */}
      {stage === 0 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                إعداد جلسة محاكاة المريض الافتراضي
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                جميع الحالات افتراضية للتدريب وتلتزم ببروتوكولات AHA و NICE و WHO المعتمدة
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Specialty */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                التخصص السريري
              </label>
              <div className="grid grid-cols-2 gap-2">
                {SPECIALTIES.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setSpecialty(sp)}
                    className={`py-2.5 px-3 text-xs font-bold rounded-xl border transition-all ${
                      specialty === sp
                        ? 'bg-[#00695C] text-white border-[#00695C]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {sp}
                  </button>
                ))}
              </div>
            </div>

            {/* Level */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                المستوى التدريبي
              </label>
              <div className="grid grid-cols-3 gap-2">
                {LEVELS.map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLevel(lv)}
                    className={`py-2.5 px-2 text-xs font-bold rounded-xl border transition-all ${
                      level === lv
                        ? 'bg-[#00695C] text-white border-[#00695C]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {lv}
                  </button>
                ))}
              </div>
            </div>

            {/* Format */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                النمط
              </label>
              <div className="grid grid-cols-2 gap-2">
                {FORMATS.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setFormat(fmt)}
                    className={`py-2.5 px-3 text-xs font-bold rounded-xl border transition-all ${
                      format === fmt
                        ? 'bg-[#00695C] text-white border-[#00695C]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            {/* Online vs Offline Mode */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                وضع المحاكاة
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMode('أونلاين')}
                  className={`py-2.5 px-3 text-xs font-bold rounded-xl border flex items-center justify-center gap-1.5 transition-all ${
                    mode === 'أونلاين'
                      ? 'bg-[#00695C] text-white border-[#00695C]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>أونلاين (تفاعل حر)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('أوفلاين')}
                  className={`py-2.5 px-3 text-xs font-bold rounded-xl border flex items-center justify-center gap-1.5 transition-all ${
                    mode === 'أوفلاين'
                      ? 'bg-[#00695C] text-white border-[#00695C]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>أوفلاين (30 حالة جاهزة)</span>
                </button>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
            {mode === 'أونلاين'
              ? 'الوضع الأونلاين يبتكر حالات لا نهائية مع حوار حر (حتى 30 رسالة في الجلسة) ولا يكشف التشخيص حتى مرحلة التقييم.'
              : 'الوضع الأوفلاين يحتوي على 30 حالة سريرية متكاملة تعمل بالاختيار من متعدد بدون إنترنت، للمراجعة في المواصلات وانقطاع الشبكة.'}
          </p>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleStartSimulation()}
            className="w-full py-3.5 px-6 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] hover:opacity-95 disabled:opacity-50 rounded-2xl shadow-sm transition-opacity flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري تجهيز المريض الافتراضي...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>بدء محاكاة المريض الافتراضي</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* STAGE 1: RECEPTION & INTERVIEW */}
      {stage === 1 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#00695C]" />
              <h3 className="text-sm font-bold text-slate-900">
                المرحلة 1: استقبال المريض وأخذ القصة المرضية ({specialty} · {level})
              </h3>
            </div>
            {mode === 'أونلاين' && (
              <span className="text-xs font-mono font-bold text-slate-600 tabular-nums">
                {messages.length} / {MAX_CHAT_MESSAGES} رسالة
              </span>
            )}
          </div>

          {/* Vitals Strip */}
          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3.5 text-xs md:text-sm text-slate-800">
            <span className="font-bold text-[#00695C]">العلامات الحيوية: </span>
            <span>{vitals}</span>
          </div>

          {/* Conversation Feed */}
          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 max-h-80 overflow-y-auto space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex ${
                  m.role === 'student' ? 'justify-start' : 'justify-end'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === 'student'
                      ? 'bg-[#00695C] text-white'
                      : 'bg-white border border-slate-200 text-slate-800 shadow-xs'
                  }`}
                >
                  <p className="text-[11px] font-bold opacity-80 mb-0.5">
                    {m.role === 'student' ? 'الطبيب المتدرب' : 'المريض الافتراضي'}
                  </p>
                  <p>{m.text}</p>
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {mode === 'أونلاين' ? (
            <form onSubmit={(e) => void handleSendChat(e)} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                disabled={sendingChat || chatLimitReached || loading}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="اسأل المريض أي سؤال سريري (مكان الألم، مدته، الأمراض المزمنة، الأدوية)..."
                className="flex-1 px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
              />
              <button
                type="submit"
                disabled={
                  !chatInput.trim() || sendingChat || chatLimitReached || loading
                }
                className="px-4 py-3 bg-[#00695C] hover:bg-[#00897B] disabled:bg-slate-300 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 transition-colors shrink-0"
              >
                {sendingChat ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>إرسال</span>
              </button>
            </form>
          ) : (
            offlineCase && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700">
                  اختر الأسئلة التي تريد طرحها على المريض:
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {offlineCase.historyOptions.map((opt) => {
                    const asked = askedHistoryIds.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={asked}
                        onClick={() => handleAskOfflineQuestion(opt)}
                        className={`text-right px-4 py-2.5 rounded-xl border text-xs font-semibold transition-all ${
                          asked
                            ? 'bg-teal-50 border-teal-200 text-[#00695C]'
                            : 'bg-white border-slate-200 hover:border-[#00897B] text-slate-800'
                        }`}
                      >
                        {asked ? `✓ ${opt.question}` : opt.question}
                      </button>
                    );
                  })}
                </div>
              </div>
            )
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={resetSessionState}
              className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
            >
              إلغاء والبدء من جديد
            </button>
            <button
              type="button"
              onClick={() => setStage(2)}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl flex items-center gap-2 transition-colors"
            >
              <FlaskConical className="w-4 h-4" />
              <span>الانتقال إلى الفحص السريري وطلب الفحوصات</span>
            </button>
          </div>
        </div>
      )}

      {/* STAGE 2: PHYSICAL EXAM & INVESTIGATIONS */}
      {stage === 2 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Stethoscope className="w-5 h-5 text-[#00695C]" />
              <h3 className="text-sm font-bold text-slate-900">
                المرحلة 2: الفحص السريري وطلب الفحوصات المناسبة
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              اختر الفحوصات اللازمة للحالة فقط
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {SIM_TEST_CATALOG.map((test) => {
              const ordered = orderedTests.some((t) => t.id === test.id);
              const busy = orderingTestId === test.id;
              return (
                <button
                  key={test.id}
                  type="button"
                  disabled={ordered || Boolean(orderingTestId)}
                  onClick={() => void handleOrderTest(test.id, test.label)}
                  className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold text-right flex items-center justify-between gap-2 transition-all ${
                    ordered
                      ? 'bg-teal-50 border-[#00897B] text-[#00695C]'
                      : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <span>{test.label}</span>
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#00897B] shrink-0" />
                  ) : ordered ? (
                    <CheckCircle2 className="w-4 h-4 text-[#00695C] shrink-0" />
                  ) : null}
                </button>
              );
            })}
          </div>

          {orderedTests.length > 0 && (
            <div className="space-y-3 pt-2">
              <h4 className="text-xs font-bold text-slate-700">
                نتائج الفحوصات المطلوبة:
              </h4>
              <div className="space-y-2.5">
                {orderedTests.map((t) => (
                  <div
                    key={t.id}
                    className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1"
                  >
                    <p className="text-xs font-bold text-[#00695C]">{t.label}</p>
                    <p className="text-sm text-slate-800 whitespace-pre-line leading-relaxed">
                      {t.result}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStage(1)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
            >
              العودة لسؤال المريض
            </button>
            <button
              type="button"
              onClick={() => setStage(3)}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl flex items-center gap-2 transition-colors"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>الانتقال إلى التشخيص والعلاج</span>
            </button>
          </div>
        </div>
      )}

      {/* STAGE 3: DIAGNOSIS & MANAGEMENT */}
      {stage === 3 && (
        <form
          onSubmit={(e) =>
            void (mode === 'أونلاين'
              ? handleEvaluateOnline(e)
              : handleEvaluateOffline(e))
          }
          className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 space-y-5"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <ClipboardCheck className="w-5 h-5 text-[#00695C]" />
            <h3 className="text-sm font-bold text-slate-900">
              المرحلة 3: التشخيص وخطة العلاج والأدوية والجرعات
            </h3>
          </div>

          {mode === 'أونلاين' ? (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="sim-diag-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  التشخيص النهائي للحالة الافتراضية
                </label>
                <input
                  id="sim-diag-input"
                  type="text"
                  value={studentDiagnosis}
                  onChange={(e) => setStudentDiagnosis(e.target.value)}
                  placeholder="اكتب التشخيص الأدق للحالة..."
                  className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="sim-plan-input"
                  className="block text-xs font-bold text-slate-700 mb-1.5"
                >
                  خطة العلاج والأدوية والجرعات والمتابعة
                </label>
                <textarea
                  id="sim-plan-input"
                  rows={5}
                  value={studentPlan}
                  onChange={(e) => setStudentPlan(e.target.value)}
                  placeholder="اكتب الإجراءات الإسعافية الأولية، الأدوية والجرعات المقترحة، ومتى يلزم تدخل استشاري أو تحويل..."
                  className="w-full px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00897B]"
                  required
                />
              </div>
            </div>
          ) : (
            offlineCase && (
              <div className="space-y-5">
                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    1. اختر التشخيص الأدق للحالة:
                  </p>
                  <div className="space-y-2">
                    {offlineCase.diagnosisOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedDiagChoice(opt)}
                        className={`w-full text-right px-4 py-3 rounded-xl border text-sm font-medium transition-all ${
                          selectedDiagChoice?.id === opt.id
                            ? 'bg-teal-50 border-[#00695C] text-[#00695C] font-bold'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-bold text-slate-700">
                    2. اختر خطة العلاج والأدوية والجرعات الصحيحة:
                  </p>
                  <div className="space-y-2">
                    {offlineCase.planOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedPlanChoice(opt)}
                        className={`w-full text-right px-4 py-3 rounded-xl border text-sm font-medium transition-all ${
                          selectedPlanChoice?.id === opt.id
                            ? 'bg-teal-50 border-[#00695C] text-[#00695C] font-bold'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setStage(2)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl"
            >
              العودة للفحوصات
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-3 text-sm font-bold text-white bg-gradient-to-l from-[#00695C] to-[#00897B] hover:opacity-95 disabled:opacity-50 rounded-xl flex items-center gap-2 transition-opacity"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التقييم والحفظ...</span>
                </>
              ) : (
                <>
                  <Award className="w-4 h-4" />
                  <span>عرض بطاقة التقييم وحفظ النتيجة</span>
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* STAGE 4 & 5: EVALUATION CARD & AUTO-SAVED IN MY CASES */}
      {stage === 4 && evaluation && (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-5 md:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#00695C] bg-teal-50 px-3 py-1 rounded-xl border border-teal-200 mb-2">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{savedNotice || 'تم الحفظ'}</span>
              </span>
              <h3 className="text-lg font-bold text-slate-900">
                بطاقة التقييم السريري: {savedRecord?.caseTitle || evaluation.correctDiagnosis}
              </h3>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-center bg-teal-50 border border-teal-200 rounded-2xl px-4 py-2.5">
                <p className="text-[11px] text-slate-600 font-semibold">الدرجة</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#00695C]">
                  {evaluation.score}/100
                </p>
              </div>
              <div className="text-center bg-amber-50 border border-amber-200 rounded-2xl px-4 py-2.5">
                <p className="text-[11px] text-amber-800 font-semibold">مكافأة النقاط</p>
                <p className="text-xl font-bold font-mono tabular-nums text-amber-900">
                  +{earnedPoints}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-teal-50/60 border border-teal-200 rounded-2xl p-4 space-y-1.5">
              <p className="text-xs font-bold text-[#00695C]">التشخيص المرجعي</p>
              <p className="text-sm font-bold text-slate-900">
                {evaluation.correctDiagnosis}
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1.5">
              <p className="text-xs font-bold text-slate-700">ملخص التقييم</p>
              <p className="text-sm text-slate-800 leading-relaxed">
                {evaluation.summaryFeedback}
              </p>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-1.5">
            <p className="text-xs font-bold text-slate-800">
              الخطة العلاجية والبروتوكول المعتمد
            </p>
            <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
              {evaluation.recommendedManagement}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Strengths */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-2">
              <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>نقاط القوة</span>
              </p>
              <ul className="space-y-1.5 text-sm text-emerald-950 list-disc list-inside">
                {evaluation.strengths.map((s, idx) => (
                  <li key={idx}>{s}</li>
                ))}
              </ul>
            </div>

            {/* Red Flags */}
            <div className="bg-red-50/70 border border-red-200 rounded-2xl p-4 space-y-2">
              <p className="text-xs font-bold text-red-900 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-red-700" />
                <span>الأخطاء الخطيرة وعلامات الخطر (Red Flags)</span>
              </p>
              {evaluation.redFlags.length === 0 ? (
                <p className="text-sm text-emerald-800 font-semibold">
                  لم تُسجل أخطاء خطيرة في هذه المحاكاة.
                </p>
              ) : (
                <ul className="space-y-1.5 text-sm text-red-900 list-disc list-inside">
                  {evaluation.redFlags.map((rf, idx) => (
                    <li key={idx}>{rf}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Scientific References */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
            <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <BookOpenCheck className="w-4 h-4 text-[#00695C]" />
              <span>المراجع العلمية المعتمدة للمراجعة (AHA / NICE / WHO)</span>
            </p>
            <div className="space-y-2">
              {evaluation.references.map((ref, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-xs md:text-sm"
                >
                  <p className="font-semibold text-slate-900">{ref.point}</p>
                  <p className="text-[#00695C] font-bold mt-0.5">{ref.source}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onOpenMyCases}
              className="px-5 py-2.5 text-sm font-bold text-[#00695C] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl transition-colors"
            >
              عرض النتيجة في حالاتي
            </button>
            <button
              type="button"
              onClick={resetSessionState}
              className="px-5 py-2.5 text-sm font-bold text-white bg-[#00695C] hover:bg-[#00897B] rounded-xl flex items-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>محاكاة حالة جديدة</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
