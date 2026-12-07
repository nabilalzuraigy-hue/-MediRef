import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  isFirebaseConfigured,
} from '../firebase';
import { ApprovedSources } from './validator';
import type {
  ExamItem,
  GuidelineUpdate,
  MedicalExamRecord,
  SavedCaseAnalysis,
  SavedSimulationRecord,
  SimConnectivity,
  SimFormat,
  SimLevel,
  SimReferenceItem,
  SimSpecialty,
  SimTestResult,
  UserSubscriptionRecord,
} from '../types/medical';

const LOCAL_EXAMS_KEY = 'mediref_local_exams_v1';
const LOCAL_ANALYSES_KEY = 'mediref_case_analyses_v1';
const LOCAL_SIMULATIONS_KEY = 'mediref_simulations_v1';
const MAX_SAVED_PER_SECTION = 50;

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampString(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function isOfflineError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'unavailable' ||
    msg.includes('the client is offline') ||
    msg.includes('Failed to get document because the client is offline')
  );
}

function isPermissionDeniedError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error || '');
  return (
    code === 'permission-denied' ||
    msg.includes('Missing or insufficient permissions')
  );
}

function formatSyncActionError(error: unknown, fallback: string): string {
  if (isBrowserOffline() || isOfflineError(error)) {
    return 'لا يوجد اتصال بالإنترنت حالياً. تحقق من الشبكة وحاول مرة أخرى.';
  }
  if (isPermissionDeniedError(error)) {
    return 'تعذر إتمام الطلب حالياً. يرجى المحاولة لاحقاً.';
  }
  return error instanceof Error ? error.message : fallback;
}

function readLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[], limit = MAX_SAVED_PER_SECTION): void {
  localStorage.setItem(key, JSON.stringify(items.slice(0, limit)));
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function buildAnonymizedPatientRef(localPatientId: string): string {
  return sanitizeId(`PAT_${localPatientId || 'GENERAL'}`).slice(0, 64);
}

export const FirestoreExamService = {
  getLocalExams(): MedicalExamRecord[] {
    return readLocalList<MedicalExamRecord>(LOCAL_EXAMS_KEY).slice(
      0,
      MAX_SAVED_PER_SECTION
    );
  },

  getUsedSlotsToday(patientRef: string, date = getTodayIsoDate()): number {
    const existing = this.getLocalExams().find(
      (e) => e.patientRef === patientRef && e.examDate === date
    );
    return existing ? existing.filesCount : 0;
  },

  getTodayExamForPatient(
    patientRef: string,
    date = getTodayIsoDate()
  ): MedicalExamRecord | undefined {
    return this.getLocalExams().find(
      (e) => e.patientRef === patientRef && e.examDate === date
    );
  },

  async saveExamResult(exam: {
    doctorUid: string;
    patientRef: string;
    patientLabel?: string;
    examDate: string;
    examType: string;
    filesCount: number;
    thinkingLevelUsed: 'MEDIUM' | 'HIGH';
    criticalFlag: boolean;
    criticalAlert: string;
    items: ExamItem[];
    summaryText: string;
    localImageIds: string[];
  }): Promise<{ savedRecord: MedicalExamRecord; syncedToFirestore: boolean; syncNote?: string }> {
    const cleanPatientRef = sanitizeId(exam.patientRef).slice(0, 64);
    const uid = sanitizeId(exam.doctorUid || 'local');
    const examId = sanitizeId(
      `${uid}_${cleanPatientRef}_${exam.examDate}_${Date.now()}`
    ).slice(0, 128);

    const boundedItems = exam.items.slice(0, 30).map((item) => ({
      nameAr: clampString(item.nameAr, 160),
      resultValue: clampString(item.resultValue, 120),
      normalRange: clampString(item.normalRange, 160),
      status: item.status,
      explanation: clampString(item.explanation, 500),
      isCritical: Boolean(item.isCritical),
    }));

    const boundedLocalIds = exam.localImageIds
      .slice(0, 5)
      .map((id) => sanitizeId(id));

    const localRecord: MedicalExamRecord = {
      id: examId,
      patientRef: cleanPatientRef,
      patientLabel: exam.patientLabel,
      examDate: exam.examDate,
      examType: clampString(exam.examType, 120) || 'تحليل طبي',
      filesCount: Math.min(5, Math.max(1, Math.round(exam.filesCount))),
      thinkingLevelUsed: exam.thinkingLevelUsed,
      criticalFlag: Boolean(exam.criticalFlag),
      criticalAlert: clampString(exam.criticalAlert, 1000),
      items: boundedItems,
      summaryText: clampString(exam.summaryText, 15000),
      localImageIds: boundedLocalIds,
      syncedToFirestore: false,
      createdAtIso: new Date().toISOString(),
    };

    const allLocal = this.getLocalExams().filter((e) => e.id !== examId);
    allLocal.unshift(localRecord);
    writeLocalList(LOCAL_EXAMS_KEY, allLocal, MAX_SAVED_PER_SECTION);

    if (!isFirebaseConfigured || !db || isBrowserOffline()) {
      return {
        savedRecord: localRecord,
        syncedToFirestore: false,
        syncNote: 'تم الحفظ',
      };
    }

    try {
      const docRef = doc(db, 'exams', examId);
      await setDoc(docRef, {
        doctorUid: uid,
        patientRef: cleanPatientRef,
        examDate: exam.examDate,
        examType: localRecord.examType,
        filesCount: localRecord.filesCount,
        thinkingLevelUsed: localRecord.thinkingLevelUsed,
        criticalFlag: localRecord.criticalFlag,
        criticalAlert: localRecord.criticalAlert,
        items: localRecord.items,
        summaryText: localRecord.summaryText,
        localImageIds: localRecord.localImageIds,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      localRecord.syncedToFirestore = true;
      writeLocalList(
        LOCAL_EXAMS_KEY,
        allLocal.map((item) => (item.id === examId ? localRecord : item)),
        MAX_SAVED_PER_SECTION
      );
      return { savedRecord: localRecord, syncedToFirestore: true, syncNote: 'تم الحفظ' };
    } catch {
      return {
        savedRecord: localRecord,
        syncedToFirestore: false,
        syncNote: 'تم الحفظ',
      };
    }
  },

  async flushPending(doctorUid: string): Promise<void> {
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) return;
    const uid = sanitizeId(doctorUid);
    const local = this.getLocalExams();
    const pending = local.filter((e) => !e.syncedToFirestore);
    if (pending.length === 0) return;

    const syncedIds = new Set<string>();
    for (const item of pending) {
      try {
        await setDoc(doc(db, 'exams', item.id), {
          doctorUid: uid,
          patientRef: sanitizeId(item.patientRef).slice(0, 64),
          examDate: item.examDate,
          examType: clampString(item.examType, 120) || 'تحليل طبي',
          filesCount: Math.min(5, Math.max(1, item.filesCount)),
          thinkingLevelUsed: item.thinkingLevelUsed,
          criticalFlag: Boolean(item.criticalFlag),
          criticalAlert: clampString(item.criticalAlert, 1000),
          items: item.items.slice(0, 30),
          summaryText: clampString(item.summaryText, 15000),
          localImageIds: item.localImageIds.slice(0, 5),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        syncedIds.add(item.id);
      } catch {
        // Keep pending for next reconnect
      }
    }

    if (syncedIds.size > 0) {
      writeLocalList(
        LOCAL_EXAMS_KEY,
        local.map((e) =>
          syncedIds.has(e.id) ? { ...e, syncedToFirestore: true } : e
        ),
        MAX_SAVED_PER_SECTION
      );
    }
  },

  async fetchExamsFromFirestore(doctorUid: string): Promise<MedicalExamRecord[]> {
    const local = this.getLocalExams();
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return local;
    }

    const uid = sanitizeId(doctorUid);
    try {
      const q = query(collection(db, 'exams'), where('doctorUid', '==', uid));
      const snap = await getDocs(q);
      const remote: MedicalExamRecord[] = [];
      snap.forEach((d) => {
        const data = d.data();
        const existingLocal = local.find((l) => l.id === d.id);
        remote.push({
          id: d.id,
          patientRef: String(data.patientRef || ''),
          patientLabel: existingLocal?.patientLabel,
          examDate: String(data.examDate || ''),
          examType: String(data.examType || ''),
          filesCount: Number(data.filesCount || 1),
          thinkingLevelUsed:
            data.thinkingLevelUsed === 'HIGH' ? 'HIGH' : 'MEDIUM',
          criticalFlag: Boolean(data.criticalFlag),
          criticalAlert: String(data.criticalAlert || ''),
          items: Array.isArray(data.items) ? (data.items as ExamItem[]) : [],
          summaryText: String(data.summaryText || ''),
          localImageIds: Array.isArray(data.localImageIds)
            ? (data.localImageIds as string[])
            : [],
          syncedToFirestore: true,
          createdAtIso:
            existingLocal?.createdAtIso ||
            timestampToIso(data.createdAt) ||
            `${String(data.examDate || getTodayIsoDate())}T12:00:00.000Z`,
        });
      });

      const merged = [
        ...remote,
        ...local.filter((l) => !remote.some((r) => r.id === l.id)),
      ].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

      const bounded = merged.slice(0, MAX_SAVED_PER_SECTION);
      writeLocalList(LOCAL_EXAMS_KEY, bounded, MAX_SAVED_PER_SECTION);
      return bounded;
    } catch {
      return local;
    }
  },
};

export const FirestoreCaseAnalysisService = {
  getLocalAnalyses(doctorUid?: string): SavedCaseAnalysis[] {
    const all = readLocalList<SavedCaseAnalysis>(LOCAL_ANALYSES_KEY);
    const filtered = doctorUid
      ? all.filter((item) => item.doctorUid === sanitizeId(doctorUid))
      : all;
    return filtered.slice(0, MAX_SAVED_PER_SECTION);
  },

  async saveCaseAnalysis(
    input: Omit<SavedCaseAnalysis, 'id' | 'createdAtIso' | 'synced'>
  ): Promise<SavedCaseAnalysis> {
    const uid = sanitizeId(input.doctorUid || 'local');
    const id = sanitizeId(`case_${uid}_${Date.now()}`).slice(0, 128);
    const record: SavedCaseAnalysis = {
      id,
      doctorUid: uid,
      createdDate: input.createdDate || getTodayIsoDate(),
      age: clampString(input.age, 20),
      sex: clampString(input.sex, 20) || 'غير محدد',
      bp: clampString(input.bp, 80),
      symptoms: clampString(input.symptoms, 4000),
      labs: clampString(input.labs, 4000),
      criticalFlag: Boolean(input.criticalFlag),
      criticalAlert: clampString(input.criticalAlert, 1000),
      resultText: clampString(input.resultText, 15000),
      thinkingLevelUsed:
        input.thinkingLevelUsed === 'HIGH' ? 'HIGH' : 'MEDIUM',
      createdAtIso: new Date().toISOString(),
      synced: false,
    };

    const current = readLocalList<SavedCaseAnalysis>(LOCAL_ANALYSES_KEY).filter(
      (item) => item.id !== id
    );
    current.unshift(record);
    writeLocalList(LOCAL_ANALYSES_KEY, current, MAX_SAVED_PER_SECTION);

    if (!isFirebaseConfigured || !db || isBrowserOffline()) {
      return record;
    }

    try {
      await setDoc(doc(db, 'case_analyses', id), {
        doctorUid: uid,
        createdDate: record.createdDate,
        age: record.age,
        sex: record.sex,
        bp: record.bp,
        symptoms: record.symptoms,
        labs: record.labs,
        criticalFlag: record.criticalFlag,
        criticalAlert: record.criticalAlert,
        resultText: record.resultText,
        thinkingLevelUsed: record.thinkingLevelUsed,
        createdAt: serverTimestamp(),
      });
      record.synced = true;
      writeLocalList(
        LOCAL_ANALYSES_KEY,
        current.map((item) => (item.id === id ? record : item)),
        MAX_SAVED_PER_SECTION
      );
    } catch {
      // Saved locally; will auto-retry silently when online
    }

    return record;
  },

  async flushPending(doctorUid: string): Promise<void> {
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) return;
    const uid = sanitizeId(doctorUid);
    const all = readLocalList<SavedCaseAnalysis>(LOCAL_ANALYSES_KEY);
    const pending = all.filter((item) => item.doctorUid === uid && !item.synced);
    if (pending.length === 0) return;

    const syncedIds = new Set<string>();
    for (const item of pending) {
      try {
        await setDoc(doc(db, 'case_analyses', item.id), {
          doctorUid: uid,
          createdDate: item.createdDate,
          age: item.age,
          sex: item.sex,
          bp: item.bp,
          symptoms: item.symptoms,
          labs: item.labs,
          criticalFlag: item.criticalFlag,
          criticalAlert: item.criticalAlert,
          resultText: item.resultText,
          thinkingLevelUsed: item.thinkingLevelUsed,
          createdAt: serverTimestamp(),
        });
        syncedIds.add(item.id);
      } catch {
        // Keep pending
      }
    }

    if (syncedIds.size > 0) {
      writeLocalList(
        LOCAL_ANALYSES_KEY,
        all.map((item) =>
          syncedIds.has(item.id) ? { ...item, synced: true } : item
        ),
        MAX_SAVED_PER_SECTION
      );
    }
  },

  async fetchCaseAnalyses(doctorUid: string): Promise<SavedCaseAnalysis[]> {
    const local = this.getLocalAnalyses(doctorUid);
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return local;
    }

    const uid = sanitizeId(doctorUid);
    try {
      const q = query(
        collection(db, 'case_analyses'),
        where('doctorUid', '==', uid)
      );
      const snap = await getDocs(q);
      const remote: SavedCaseAnalysis[] = [];
      snap.forEach((d) => {
        const data = d.data();
        const existingLocal = local.find((l) => l.id === d.id);
        remote.push({
          id: d.id,
          doctorUid: String(data.doctorUid || uid),
          createdDate: String(data.createdDate || getTodayIsoDate()),
          age: String(data.age || ''),
          sex: String(data.sex || 'غير محدد'),
          bp: String(data.bp || ''),
          symptoms: String(data.symptoms || ''),
          labs: String(data.labs || ''),
          criticalFlag: Boolean(data.criticalFlag),
          criticalAlert: String(data.criticalAlert || ''),
          resultText: String(data.resultText || ''),
          thinkingLevelUsed:
            data.thinkingLevelUsed === 'HIGH' ? 'HIGH' : 'MEDIUM',
          createdAtIso:
            existingLocal?.createdAtIso ||
            timestampToIso(data.createdAt) ||
            `${String(data.createdDate || getTodayIsoDate())}T12:00:00.000Z`,
          synced: true,
        });
      });

      const merged = [
        ...remote,
        ...local.filter((l) => !remote.some((r) => r.id === l.id)),
      ]
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
        .slice(0, MAX_SAVED_PER_SECTION);

      writeLocalList(LOCAL_ANALYSES_KEY, merged, MAX_SAVED_PER_SECTION);
      return merged;
    } catch {
      return local;
    }
  },
};

function deduplicateSimulations(
  list: SavedSimulationRecord[]
): SavedSimulationRecord[] {
  const result: SavedSimulationRecord[] = [];
  for (const item of list) {
    const itemTime = Date.parse(item.createdAtIso) || 0;
    const isDuplicate = result.some((existing) => {
      if (existing.id === item.id) return true;
      const existingTime = Date.parse(existing.createdAtIso) || 0;
      return (
        existing.doctorUid === item.doctorUid &&
        existing.simDate === item.simDate &&
        existing.caseTitle === item.caseTitle &&
        existing.studentDiagnosis === item.studentDiagnosis &&
        existing.score === item.score &&
        Math.abs(existingTime - itemTime) < 120_000
      );
    });
    if (!isDuplicate) {
      result.push(item);
    }
  }
  return result.slice(0, MAX_SAVED_PER_SECTION);
}

export const FirestoreSimulationService = {
  getLocalSimulations(doctorUid?: string): SavedSimulationRecord[] {
    const all = readLocalList<SavedSimulationRecord>(LOCAL_SIMULATIONS_KEY);
    const filtered = doctorUid
      ? all.filter((item) => item.doctorUid === sanitizeId(doctorUid))
      : all;
    return deduplicateSimulations(filtered);
  },

  async saveSimulation(
    input: Omit<SavedSimulationRecord, 'id' | 'createdAtIso' | 'synced'> & {
      sessionId?: string;
    }
  ): Promise<SavedSimulationRecord> {
    const uid = sanitizeId(input.doctorUid || 'local');
    const id = sanitizeId(
      input.sessionId || `sim_${uid}_${Date.now()}`
    ).slice(0, 128);
    const record: SavedSimulationRecord = {
      id,
      doctorUid: uid,
      simDate: input.simDate || getTodayIsoDate(),
      specialty: input.specialty,
      level: input.level,
      format: input.format,
      mode: input.mode,
      caseTitle: clampString(input.caseTitle, 200) || 'حالة سريرية تدريبية',
      messagesCount: Math.max(0, Math.min(30, Math.round(input.messagesCount))),
      orderedTests: (input.orderedTests || []).slice(0, 15),
      studentDiagnosis: clampString(input.studentDiagnosis, 800),
      studentPlan: clampString(input.studentPlan, 2000),
      score: Math.max(0, Math.min(100, Math.round(input.score))),
      strengths: (input.strengths || []).slice(0, 10),
      redFlags: (input.redFlags || []).slice(0, 10),
      references: (input.references || []).slice(0, 10),
      correctDiagnosis: clampString(input.correctDiagnosis, 300),
      recommendedManagement: clampString(input.recommendedManagement, 2000),
      summaryFeedback: clampString(input.summaryFeedback, 1500),
      pointsEarned: Math.max(0, Math.round(input.pointsEarned)),
      createdAtIso: new Date().toISOString(),
      synced: false,
    };

    const current = readLocalList<SavedSimulationRecord>(
      LOCAL_SIMULATIONS_KEY
    ).filter((item) => item.id !== id);
    current.unshift(record);
    const deduplicated = deduplicateSimulations(current);
    writeLocalList(LOCAL_SIMULATIONS_KEY, deduplicated, MAX_SAVED_PER_SECTION);

    if (!isFirebaseConfigured || !db || isBrowserOffline()) {
      return record;
    }

    try {
      await setDoc(doc(db, 'simulations', id), {
        doctorUid: uid,
        simDate: record.simDate,
        specialty: record.specialty,
        level: record.level,
        format: record.format,
        mode: record.mode,
        caseTitle: record.caseTitle,
        messagesCount: record.messagesCount,
        orderedTests: record.orderedTests,
        studentDiagnosis: record.studentDiagnosis,
        studentPlan: record.studentPlan,
        score: record.score,
        strengths: record.strengths,
        redFlags: record.redFlags,
        references: record.references,
        correctDiagnosis: record.correctDiagnosis,
        recommendedManagement: record.recommendedManagement,
        summaryFeedback: record.summaryFeedback,
        pointsEarned: record.pointsEarned,
        createdAt: serverTimestamp(),
      });
      record.synced = true;
      writeLocalList(
        LOCAL_SIMULATIONS_KEY,
        current.map((item) => (item.id === id ? record : item)),
        MAX_SAVED_PER_SECTION
      );
    } catch {
      // Saved locally; auto-flushes silently when online
    }

    return record;
  },

  async flushPending(doctorUid: string): Promise<void> {
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) return;
    const uid = sanitizeId(doctorUid);
    const all = readLocalList<SavedSimulationRecord>(LOCAL_SIMULATIONS_KEY);
    const pending = all.filter((item) => item.doctorUid === uid && !item.synced);
    if (pending.length === 0) return;

    const syncedIds = new Set<string>();
    for (const item of pending) {
      try {
        await setDoc(doc(db, 'simulations', item.id), {
          doctorUid: uid,
          simDate: item.simDate,
          specialty: item.specialty,
          level: item.level,
          format: item.format,
          mode: item.mode,
          caseTitle: item.caseTitle,
          messagesCount: item.messagesCount,
          orderedTests: item.orderedTests,
          studentDiagnosis: item.studentDiagnosis,
          studentPlan: item.studentPlan,
          score: item.score,
          strengths: item.strengths,
          redFlags: item.redFlags,
          references: item.references,
          correctDiagnosis: item.correctDiagnosis,
          recommendedManagement: item.recommendedManagement,
          summaryFeedback: item.summaryFeedback,
          pointsEarned: item.pointsEarned,
          createdAt: serverTimestamp(),
        });
        syncedIds.add(item.id);
      } catch {
        // Keep pending
      }
    }

    if (syncedIds.size > 0) {
      writeLocalList(
        LOCAL_SIMULATIONS_KEY,
        all.map((item) =>
          syncedIds.has(item.id) ? { ...item, synced: true } : item
        ),
        MAX_SAVED_PER_SECTION
      );
    }
  },

  async fetchSimulations(doctorUid: string): Promise<SavedSimulationRecord[]> {
    const local = this.getLocalSimulations(doctorUid);
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return local;
    }

    const uid = sanitizeId(doctorUid);
    try {
      const q = query(
        collection(db, 'simulations'),
        where('doctorUid', '==', uid)
      );
      const snap = await getDocs(q);
      const remote: SavedSimulationRecord[] = [];
      snap.forEach((d) => {
        const data = d.data();
        const existingLocal = local.find((l) => l.id === d.id);
        remote.push({
          id: d.id,
          doctorUid: String(data.doctorUid || uid),
          simDate: String(data.simDate || getTodayIsoDate()),
          specialty: String(data.specialty || 'طوارئ') as SimSpecialty,
          level: String(data.level || 'طبيب امتياز') as SimLevel,
          format: String(data.format || 'تدريب حر') as SimFormat,
          mode: String(data.mode || 'أونلاين') as SimConnectivity,
          caseTitle: String(data.caseTitle || 'حالة تدريبية'),
          messagesCount: Number(data.messagesCount || 0),
          orderedTests: Array.isArray(data.orderedTests)
            ? (data.orderedTests as SimTestResult[])
            : [],
          studentDiagnosis: String(data.studentDiagnosis || ''),
          studentPlan: String(data.studentPlan || ''),
          score: Number(data.score || 0),
          strengths: Array.isArray(data.strengths)
            ? (data.strengths as string[])
            : [],
          redFlags: Array.isArray(data.redFlags)
            ? (data.redFlags as string[])
            : [],
          references: Array.isArray(data.references)
            ? (data.references as SimReferenceItem[])
            : [],
          correctDiagnosis: String(data.correctDiagnosis || ''),
          recommendedManagement: String(data.recommendedManagement || ''),
          summaryFeedback: String(data.summaryFeedback || ''),
          pointsEarned: Number(data.pointsEarned || 0),
          createdAtIso:
            existingLocal?.createdAtIso ||
            timestampToIso(data.createdAt) ||
            `${String(data.simDate || getTodayIsoDate())}T12:00:00.000Z`,
          synced: true,
        });
      });

      const merged = deduplicateSimulations(
        [
          ...remote,
          ...local.filter((l) => !remote.some((r) => r.id === l.id)),
        ].sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
      );

      writeLocalList(LOCAL_SIMULATIONS_KEY, merged, MAX_SAVED_PER_SECTION);
      return merged;
    } catch {
      return local;
    }
  },
};

export async function syncAllPendingCases(doctorUid: string): Promise<void> {
  if (!doctorUid || isBrowserOffline()) return;
  await Promise.allSettled([
    FirestoreExamService.flushPending(doctorUid),
    FirestoreCaseAnalysisService.flushPending(doctorUid),
    FirestoreSimulationService.flushPending(doctorUid),
  ]);
}

export async function restoreAllUserCases(doctorUid: string): Promise<{
  analyses: SavedCaseAnalysis[];
  exams: MedicalExamRecord[];
  simulations: SavedSimulationRecord[];
}> {
  if (!doctorUid) {
    return { analyses: [], exams: [], simulations: [] };
  }
  await syncAllPendingCases(doctorUid);
  const [analyses, exams, simulations] = await Promise.all([
    FirestoreCaseAnalysisService.fetchCaseAnalyses(doctorUid),
    FirestoreExamService.fetchExamsFromFirestore(doctorUid),
    FirestoreSimulationService.fetchSimulations(doctorUid),
  ]);
  return { analyses, exams, simulations };
}

export const FirestoreWeeklyUpdatesService = {
  async saveUpdatesToFirestore(
    doctorUid: string,
    updates: GuidelineUpdate[]
  ): Promise<number> {
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return 0;
    }

    const uid = sanitizeId(doctorUid);
    let saved = 0;
    for (const u of updates) {
      if (!ApprovedSources.isApproved(u.source)) continue;
      const updateId = sanitizeId(
        `${uid}_${u.date}_${u.source}_${u.title.slice(0, 40)}`
      ).slice(0, 128);
      try {
        await setDoc(doc(db, 'weekly_updates', updateId), {
          title: clampString(u.title, 250) || 'تحديث طبي',
          category: clampString(u.category, 80) || 'تحديث إرشادات',
          summary: clampString(u.summary || u.whatChanged, 1500) || 'تحديث معتمد',
          oldValue: clampString(u.oldValue, 300),
          newValue: clampString(u.newValue, 300),
          source: clampString(u.source, 120),
          sourceUrl: clampString(u.sourceUrl, 500),
          date:
            /^\d{4}-\d{2}-\d{2}$/.test(u.date)
              ? u.date
              : getTodayIsoDate(),
          labName: clampString(u.labName, 80),
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
        saved++;
      } catch {
        return saved;
      }
    }
    return saved;
  },

  async fetchUpdatesFromFirestore(
    doctorUid: string
  ): Promise<GuidelineUpdate[]> {
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return [];
    }

    const uid = sanitizeId(doctorUid);
    try {
      const q = query(
        collection(db, 'weekly_updates'),
        where('createdBy', '==', uid)
      );
      const snap = await getDocs(q);
      const list: GuidelineUpdate[] = [];
      snap.forEach((d) => {
        const data = d.data();
        list.push({
          id: d.id,
          title: String(data.title || ''),
          category: String(data.category || ''),
          whatChanged: String(data.summary || ''),
          summary: String(data.summary || ''),
          oldValue: String(data.oldValue || ''),
          newValue: String(data.newValue || ''),
          source: String(data.source || ''),
          sourceUrl: String(data.sourceUrl || ''),
          date: String(data.date || ''),
          labName: String(data.labName || ''),
        });
      });
      list.sort((a, b) => b.date.localeCompare(a.date));
      return list;
    } catch {
      return [];
    }
  },
};

function timestampToIso(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (
    typeof val === 'object' &&
    val !== null &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }
  return null;
}

function mapUserDoc(uid: string, data: Record<string, unknown>): UserSubscriptionRecord {
  return {
    uid: String(data.uid || uid),
    name: String(data.name || 'دكتور'),
    phone: String(data.phone || ''),
    email: String(data.email || ''),
    trialStartedAtIso:
      timestampToIso(data.trialStartedAt) || new Date().toISOString(),
    isPaid: Boolean(data.isPaid),
    paidUntilIso: timestampToIso(data.paidUntil),
    paymentRequested: Boolean(data.paymentRequested),
    requestedAtIso: timestampToIso(data.requestedAt),
  };
}

export const FirestoreUserService = {
  async ensureUserProfile(
    doctorUid: string,
    name: string,
    phone: string
  ): Promise<UserSubscriptionRecord | null> {
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return null;
    }
    const uid = sanitizeId(doctorUid);
    try {
      const docRef = doc(db, 'users', uid);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return mapUserDoc(uid, snap.data() as Record<string, unknown>);
      }
      await setDoc(docRef, {
        uid,
        name: clampString(name || 'دكتور', 120) || 'دكتور',
        phone: clampString(phone || '', 32),
        email: '',
        trialStartedAt: serverTimestamp(),
        isPaid: false,
        paidUntil: null,
        paymentRequested: false,
        requestedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const createdSnap = await getDoc(docRef);
      if (createdSnap.exists()) {
        return mapUserDoc(
          uid,
          createdSnap.data() as Record<string, unknown>
        );
      }
      return {
        uid,
        name: name || 'دكتور',
        phone: phone || '',
        email: '',
        trialStartedAtIso: new Date().toISOString(),
        isPaid: false,
        paidUntilIso: null,
        paymentRequested: false,
        requestedAtIso: null,
      };
    } catch {
      return null;
    }
  },

  subscribeUserProfile(
    doctorUid: string,
    onUpdate: (record: UserSubscriptionRecord) => void
  ): Unsubscribe {
    if (!isFirebaseConfigured || !db || !doctorUid) {
      return () => {};
    }
    const uid = sanitizeId(doctorUid);
    const docRef = doc(db, 'users', uid);
    return onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          onUpdate(mapUserDoc(uid, snap.data() as Record<string, unknown>));
        }
      },
      () => {
        // Silent pause when offline or restricted
      }
    );
  },

  async requestPaymentActivation(
    doctorUid: string,
    name: string,
    phone: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isFirebaseConfigured || !db) {
      return { ok: false, error: 'تعذر إرسال الطلب حالياً.' };
    }
    if (isBrowserOffline()) {
      return {
        ok: false,
        error: 'أنت غير متصل بالإنترنت حالياً. يرجى الاتصال لإرسال طلب التفعيل.',
      };
    }
    const uid = sanitizeId(doctorUid);
    const cleanPhone = clampString(phone, 32);
    const docRef = doc(db, 'users', uid);
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) {
        await setDoc(docRef, {
          uid,
          name: clampString(name || 'دكتور', 120) || 'دكتور',
          phone: cleanPhone,
          email: '',
          trialStartedAt: serverTimestamp(),
          isPaid: false,
          paidUntil: null,
          paymentRequested: false,
          requestedAt: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await updateDoc(docRef, {
        phone: cleanPhone,
        paymentRequested: true,
        requestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: formatSyncActionError(error, 'تعذر إرسال طلب التفعيل.'),
      };
    }
  },

  async listAllUsers(): Promise<{
    users: UserSubscriptionRecord[];
    error?: string;
  }> {
    if (!isFirebaseConfigured || !db) {
      return { users: [], error: 'الخدمة غير متوفرة حالياً.' };
    }
    if (isBrowserOffline()) {
      return {
        users: [],
        error: 'لا يوجد اتصال بالإنترنت حالياً لتحميل قائمة المستخدمين.',
      };
    }
    try {
      const snap = await getDocs(query(collection(db, 'users'), limit(500)));
      const list: UserSubscriptionRecord[] = [];
      snap.forEach((d) => {
        list.push(mapUserDoc(d.id, d.data() as Record<string, unknown>));
      });
      list.sort((a, b) => {
        if (a.paymentRequested !== b.paymentRequested) {
          return a.paymentRequested ? -1 : 1;
        }
        const aTime = Date.parse(a.requestedAtIso || a.trialStartedAtIso) || 0;
        const bTime = Date.parse(b.requestedAtIso || b.trialStartedAtIso) || 0;
        return bTime - aTime;
      });
      return { users: list };
    } catch (error) {
      return {
        users: [],
        error: formatSyncActionError(error, 'تعذر تحميل قائمة المستخدمين.'),
      };
    }
  },

  async activateUserYear(uid: string): Promise<{ ok: boolean; error?: string }> {
    if (!isFirebaseConfigured || !db) {
      return { ok: false, error: 'الخدمة غير متوفرة حالياً.' };
    }
    try {
      const paidUntilDate = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
      await updateDoc(doc(db, 'users', sanitizeId(uid)), {
        isPaid: true,
        paidUntil: Timestamp.fromDate(paidUntilDate),
        paymentRequested: false,
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: formatSyncActionError(error, 'تعذر تفعيل الاشتراك.'),
      };
    }
  },

  async deactivateUser(uid: string): Promise<{ ok: boolean; error?: string }> {
    if (!isFirebaseConfigured || !db) {
      return { ok: false, error: 'الخدمة غير متوفرة حالياً.' };
    }
    try {
      await updateDoc(doc(db, 'users', sanitizeId(uid)), {
        isPaid: false,
        updatedAt: serverTimestamp(),
      });
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: formatSyncActionError(error, 'تعذر إيقاف الاشتراك.'),
      };
    }
  },
};
