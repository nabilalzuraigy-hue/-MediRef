import {
  collection,
  doc,
  getDoc,
  getDocs,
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
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../firebase';
import { ApprovedSources } from './validator';
import type {
  ExamItem,
  GuidelineUpdate,
  MedicalExamRecord,
  UserSubscriptionRecord,
} from '../types/medical';

const LOCAL_EXAMS_KEY = 'mediref_local_exams_v1';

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
    return 'تعذر الاتصال بقاعدة البيانات حالياً. تحقق من اتصال الإنترنت وحاول مرة أخرى.';
  }
  if (isPermissionDeniedError(error)) {
    return 'قواعد Firestore على مشروع mediref-ar تحتاج إلى تحديث لنشر القواعد الجديدة بدون تسجيل دخول Google.';
  }
  return error instanceof Error ? error.message : fallback;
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
    return 'تعذر الاتصال بقاعدة البيانات حالياً. تحقق من اتصال الإنترنت وحاول مرة أخرى.';
  }
  if (isPermissionDeniedError(error)) {
    return 'قواعد Firestore على مشروع mediref-ar تحتاج إلى تحديث لنشر القواعد الجديدة بدون تسجيل دخول Google.';
  }
  return error instanceof Error ? error.message : fallback;
}

function readLocalExams(): MedicalExamRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_EXAMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalExams(exams: MedicalExamRecord[]): void {
  localStorage.setItem(LOCAL_EXAMS_KEY, JSON.stringify(exams.slice(0, 100)));
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function buildAnonymizedPatientRef(localPatientId: string): string {
  return sanitizeId(`PAT_${localPatientId || 'GENERAL'}`).slice(0, 64);
}

export const FirestoreExamService = {
  getLocalExams(): MedicalExamRecord[] {
    return readLocalExams();
  },

  getUsedSlotsToday(patientRef: string, date = getTodayIsoDate()): number {
    const existing = readLocalExams().find(
      (e) => e.patientRef === patientRef && e.examDate === date
    );
    return existing ? existing.filesCount : 0;
  },

  getTodayExamForPatient(
    patientRef: string,
    date = getTodayIsoDate()
  ): MedicalExamRecord | undefined {
    return readLocalExams().find(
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
      `${uid}_${cleanPatientRef}_${exam.examDate}`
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

    const allLocal = readLocalExams().filter((e) => e.id !== examId);
    allLocal.unshift(localRecord);
    writeLocalExams(allLocal);

    if (!isFirebaseConfigured || !db || isBrowserOffline()) {
      return {
        savedRecord: localRecord,
        syncedToFirestore: false,
        syncNote: 'تم حفظ الفحص محلياً على الجهاز.',
      };
    }

    const docPath = `exams/${examId}`;
    try {
      const docRef = doc(db, 'exams', examId);
      const snap = await getDoc(docRef);
      const basePayload = {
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
        updatedAt: serverTimestamp(),
      };

      if (snap.exists()) {
        await setDoc(
          docRef,
          {
            ...basePayload,
            createdAt: snap.data().createdAt || serverTimestamp(),
          },
          { merge: false }
        );
      } else {
        await setDoc(docRef, {
          ...basePayload,
          createdAt: serverTimestamp(),
        });
      }

      localRecord.syncedToFirestore = true;
      writeLocalExams(
        allLocal.map((item) => (item.id === examId ? localRecord : item))
      );
      return { savedRecord: localRecord, syncedToFirestore: true };
    } catch (error) {
      if (isOfflineError(error)) {
        console.warn('Firestore offline during exam save; kept locally:', docPath);
        return {
          savedRecord: localRecord,
          syncedToFirestore: false,
          syncNote: 'تم حفظ الفحص محلياً على الجهاز (السحابة غير متاحة حالياً).',
        };
      }
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  },

  async fetchExamsFromFirestore(doctorUid: string): Promise<MedicalExamRecord[]> {
    const local = readLocalExams();
    if (!isFirebaseConfigured || !db || !doctorUid || isBrowserOffline()) {
      return local;
    }

    const uid = sanitizeId(doctorUid);
    const path = 'exams';
    try {
      const q = query(collection(db, path), where('doctorUid', '==', uid));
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
            existingLocal?.createdAtIso || new Date().toISOString(),
        });
      });

      remote.sort((a, b) => b.examDate.localeCompare(a.examDate));
      const merged = [
        ...remote,
        ...local.filter((l) => !remote.some((r) => r.id === l.id)),
      ];
      writeLocalExams(merged);
      return merged;
    } catch (error) {
      if (!isOfflineError(error) && !isPermissionDeniedError(error)) {
        console.warn('Firestore exams list error:', error);
      }
      return local;
    }
  },
};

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
      const docPath = `weekly_updates/${updateId}`;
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
      } catch (error) {
        if (isOfflineError(error)) {
          console.warn('Firestore offline during weekly_updates save:', docPath);
          return saved;
        }
        handleFirestoreError(error, OperationType.WRITE, docPath);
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
    const path = 'weekly_updates';
    try {
      const q = query(collection(db, path), where('createdBy', '==', uid));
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
    } catch (error) {
      if (!isOfflineError(error) && !isPermissionDeniedError(error)) {
        console.warn('Firestore weekly_updates list error:', error);
      }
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
    const docPath = `users/${uid}`;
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
    } catch (error) {
      if (isOfflineError(error) || isPermissionDeniedError(error)) {
        console.warn('Firestore users sync skipped:', docPath, error);
      } else {
        console.warn('Firestore users sync warning:', docPath, error);
      }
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
      (error) => {
        if (isOfflineError(error) || isPermissionDeniedError(error)) {
          console.warn(`Firestore users snapshot paused (users/${uid}):`, error);
        } else {
          console.warn(`Firestore users snapshot warning (users/${uid}):`, error);
        }
      }
    );
  },

  async requestPaymentActivation(
    doctorUid: string,
    name: string,
    phone: string
  ): Promise<{ ok: boolean; error?: string }> {
    if (!isFirebaseConfigured || !db) {
      return { ok: false, error: 'إعدادات Firebase غير متوفرة.' };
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
      return { users: [], error: 'إعدادات Firebase غير متوفرة.' };
    }
    if (isBrowserOffline()) {
      return {
        users: [],
        error: 'لا يوجد اتصال بالإنترنت حالياً لتحميل قائمة المستخدمين.',
      };
    }
    try {
      const snap = await getDocs(collection(db, 'users'));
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
      return { ok: false, error: 'إعدادات Firebase غير متوفرة.' };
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
      return { ok: false, error: 'إعدادات Firebase غير متوفرة.' };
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
