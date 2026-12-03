import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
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
} from '../types/medical';

const LOCAL_EXAMS_KEY = 'mediref_local_exams_v1';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}

function clampString(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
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
    const uid = auth?.currentUser?.uid || 'local';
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

    if (!isFirebaseConfigured || !db || !auth?.currentUser) {
      return {
        savedRecord: localRecord,
        syncedToFirestore: false,
        syncNote: isFirebaseConfigured
          ? 'تم الحفظ في الجهاز. سجّل الدخول بحساب Google لمزامنة النص في Firestore (exams).'
          : 'تم الحفظ محلياً في الجهاز. أضف إعدادات مشروع Firebase للمزامنة مع مجموعة exams في Firestore.',
      };
    }

    const docPath = `exams/${examId}`;
    try {
      const docRef = doc(db, 'exams', examId);
      const snap = await getDoc(docRef);
      const basePayload = {
        doctorUid: auth.currentUser.uid,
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
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  },

  async fetchExamsFromFirestore(): Promise<MedicalExamRecord[]> {
    const local = readLocalExams();
    if (!isFirebaseConfigured || !db || !auth?.currentUser) {
      return local;
    }

    const path = 'exams';
    try {
      const q = query(
        collection(db, path),
        where('doctorUid', '==', auth.currentUser.uid),
        orderBy('examDate', 'desc')
      );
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

      const merged = [
        ...remote,
        ...local.filter((l) => !remote.some((r) => r.id === l.id)),
      ];
      writeLocalExams(merged);
      return merged;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },
};

export const FirestoreWeeklyUpdatesService = {
  async saveUpdatesToFirestore(updates: GuidelineUpdate[]): Promise<number> {
    if (!isFirebaseConfigured || !db || !auth?.currentUser) {
      return 0;
    }

    let saved = 0;
    for (const u of updates) {
      if (!ApprovedSources.isApproved(u.source)) continue;
      const updateId = sanitizeId(
        `${auth.currentUser.uid}_${u.date}_${u.source}_${u.title.slice(0, 40)}`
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
          createdBy: auth.currentUser.uid,
          createdAt: serverTimestamp(),
        });
        saved++;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, docPath);
      }
    }
    return saved;
  },

  async fetchUpdatesFromFirestore(): Promise<GuidelineUpdate[]> {
    if (!isFirebaseConfigured || !db || !auth?.currentUser) {
      return [];
    }

    const path = 'weekly_updates';
    try {
      const q = query(
        collection(db, path),
        where('createdBy', '==', auth.currentUser.uid),
        orderBy('date', 'desc')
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
      return list;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  },
};

export const FirestoreDoctorProfileService = {
  async syncDoctorProfile(params: {
    doctorName: string;
    phone: string;
    trialStart: string;
  }): Promise<void> {
    if (!isFirebaseConfigured || !db || !auth?.currentUser) return;
    const uid = sanitizeId(auth.currentUser.uid);
    const docPath = `users/${uid}`;
    try {
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);
      await setDoc(ref, {
        uid: auth.currentUser.uid,
        doctorName: clampString(params.doctorName, 120) || 'طبيب',
        phone: clampString(params.phone, 32) || '000',
        trialStart: snap.exists()
          ? String(snap.data().trialStart || params.trialStart)
          : clampString(params.trialStart, 40),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  },
};
