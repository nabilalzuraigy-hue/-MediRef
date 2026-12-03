import type {
  ExamItem,
  GuidelineUpdate,
  LabOverride,
  Patient,
  PatientVisit,
} from '../types/medical';
import { ApprovedSources } from './validator';
import {
  FirestoreDoctorProfileService,
  FirestoreWeeklyUpdatesService,
} from './firestoreSync';

const KEYS = {
  registered: 'mediref_registered',
  doctorName: 'mediref_doctor_name',
  doctorPhone: 'mediref_doctor_phone',
  trialStart: 'mediref_trial_start',
  isSubscribed: 'mediref_subscribed',
  offlineLimited: 'mediref_offline_limited',
  guideSeen: 'mediref_guide_seen',
  patients: 'mediref_patients_v1',
  updates: 'mediref_updates_v1',
  labOverrides: 'mediref_lab_overrides_v1',
  unreadUpdates: 'mediref_unread_updates',
  lastUpdateCheck: 'mediref_last_update_check',
} as const;

export const TRIAL_DAYS = 15;

export const TrialService = {
  isRegistered(): boolean {
    return localStorage.getItem(KEYS.registered) === 'true';
  },

  hasSeenGuide(): boolean {
    return localStorage.getItem(KEYS.guideSeen) === 'true';
  },

  markGuideSeen(): void {
    localStorage.setItem(KEYS.guideSeen, 'true');
  },

  getDoctorName(): string {
    return localStorage.getItem(KEYS.doctorName) || 'دكتور';
  },

  getDoctorPhone(): string {
    return localStorage.getItem(KEYS.doctorPhone) || '';
  },

  startTrial(name: string, phone: string): void {
    const cleanName = name.trim();
    const cleanPhone = phone.trim();
    const trialStart = new Date().toISOString();
    localStorage.setItem(KEYS.registered, 'true');
    localStorage.setItem(KEYS.doctorName, cleanName);
    localStorage.setItem(KEYS.doctorPhone, cleanPhone);
    localStorage.setItem(KEYS.trialStart, trialStart);
    localStorage.setItem(KEYS.isSubscribed, 'false');
    localStorage.setItem(KEYS.offlineLimited, 'false');
    void FirestoreDoctorProfileService.syncDoctorProfile({
      doctorName: cleanName,
      phone: cleanPhone,
      trialStart,
    }).catch(() => undefined);
  },

  daysLeft(): number {
    if (this.isSubscribed()) return 365;
    const raw = localStorage.getItem(KEYS.trialStart);
    if (!raw) return 0;
    const used = Math.floor(
      (Date.now() - new Date(raw).getTime()) / (1000 * 60 * 60 * 24)
    );
    return Math.max(0, TRIAL_DAYS - used);
  },

  isTrialActive(): boolean {
    return this.isSubscribed() || this.daysLeft() > 0;
  },

  isSubscribed(): boolean {
    return localStorage.getItem(KEYS.isSubscribed) === 'true';
  },

  isOfflineLimited(): boolean {
    return localStorage.getItem(KEYS.offlineLimited) === 'true';
  },

  continueOfflineLimited(): void {
    localStorage.setItem(KEYS.offlineLimited, 'true');
  },

  activateSubscription(): void {
    localStorage.setItem(KEYS.isSubscribed, 'true');
    localStorage.setItem(KEYS.offlineLimited, 'false');
  },
};

export const PatientService = {
  getAll(): Patient[] {
    try {
      const raw = localStorage.getItem(KEYS.patients);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveAll(patients: Patient[]): void {
    localStorage.setItem(KEYS.patients, JSON.stringify(patients));
  },

  addPatient(
    patient: Omit<Patient, 'id' | 'createdAt' | 'visits'>
  ): Patient {
    const all = this.getAll();
    const created: Patient = {
      ...patient,
      id: `${Date.now()}`,
      createdAt: new Date().toISOString().split('T')[0],
      visits: [],
    };
    all.unshift(created);
    this.saveAll(all);
    return created;
  },

  addVisit(patientId: string, visit: Omit<PatientVisit, 'date'>): void {
    const all = this.getAll();
    const target = all.find((p) => p.id === patientId);
    if (!target) return;
    target.visits.push({
      ...visit,
      date: new Date().toISOString().split('T')[0],
    });
    this.saveAll(all);
  },

  deletePatient(patientId: string): void {
    const all = this.getAll().filter((p) => p.id !== patientId);
    this.saveAll(all);
  },
};

export const GuidelineUpdateService = {
  getSavedUpdates(): GuidelineUpdate[] {
    try {
      const raw = localStorage.getItem(KEYS.updates);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  getUnreadCount(): number {
    return Number(localStorage.getItem(KEYS.unreadUpdates) || '0') || 0;
  },

  markAllRead(): void {
    localStorage.setItem(KEYS.unreadUpdates, '0');
  },

  getAllOverrides(): LabOverride[] {
    try {
      const raw = localStorage.getItem(KEYS.labOverrides);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveLabOverride(override: LabOverride): void {
    const all = this.getAllOverrides().filter(
      (item) => item.labName.toLowerCase() !== override.labName.toLowerCase()
    );
    all.push(override);
    localStorage.setItem(KEYS.labOverrides, JSON.stringify(all));
  },

  saveUpdates(updates: GuidelineUpdate[]): number {
    const old = this.getSavedUpdates();
    let newCount = 0;

    for (const u of updates) {
      if (!ApprovedSources.isApproved(u.source)) continue;
      if (!old.some((o) => o.title === u.title)) {
        old.unshift(u);
        newCount++;
        if (u.labName && u.newValue) {
          this.saveLabOverride({
            labName: u.labName,
            newMale: u.newValue,
            newFemale: u.newValue,
            source: u.source,
            date: u.date,
          });
        }
      }
    }

    localStorage.setItem(KEYS.updates, JSON.stringify(old));
    if (newCount > 0) {
      const currentUnread = this.getUnreadCount();
      localStorage.setItem(KEYS.unreadUpdates, String(currentUnread + newCount));
    }
    return newCount;
  },

  shouldAutoCheck(): boolean {
    const last = localStorage.getItem(KEYS.lastUpdateCheck);
    if (!last) return true;
    const diffDays =
      (Date.now() - new Date(last).getTime()) / (1000 * 60 * 60 * 24);
    return Number.isNaN(diffDays) || diffDays >= 7;
  },

  markCheckedNow(): void {
    localStorage.setItem(KEYS.lastUpdateCheck, new Date().toISOString());
  },

  async syncFromFirestore(): Promise<GuidelineUpdate[]> {
    try {
      const remote =
        await FirestoreWeeklyUpdatesService.fetchUpdatesFromFirestore();
      if (remote.length > 0) {
        this.saveUpdates(remote);
      }
      return this.getSavedUpdates();
    } catch {
      return this.getSavedUpdates();
    }
  },

  async fetchWeeklyUpdates(): Promise<{
    updates: GuidelineUpdate[];
    syncedCount?: number;
    error?: string;
  }> {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(
        /\/$/,
        ''
      );
      const res = await fetch(`${apiBase}/api/ai/weekly-updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          updates: [],
          error:
            'خدمة التحديثات تحتاج ربط الخادم (server.ts) مع مفتاح Gemini API.',
        };
      }
      const data = await res.json();
      if (!res.ok) {
        return { updates: [], error: data.error || 'تعذر جلب التحديثات' };
      }
      const updates: GuidelineUpdate[] = Array.isArray(data.updates)
        ? data.updates.filter((u: GuidelineUpdate) =>
            ApprovedSources.isApproved(u.source)
          )
        : [];
      this.saveUpdates(updates);
      this.markCheckedNow();
      let syncedCount = 0;
      if (updates.length > 0) {
        syncedCount =
          await FirestoreWeeklyUpdatesService.saveUpdatesToFirestore(updates);
      }
      return { updates, syncedCount };
    } catch {
      return {
        updates: [],
        error: 'تعذر الاتصال بالخادم - هذه الميزة تحتاج إنترنت',
      };
    }
  },
};

export interface ExamAnalysisResponse {
  criticalFlag: boolean;
  criticalAlert: string;
  items: ExamItem[];
  summaryText: string;
  thinkingLevelUsed: 'MEDIUM' | 'HIGH';
  filesCount: number;
}

async function consumeNdjsonOrJson<T>(
  res: Response,
  onStatus?: (msg: string, level: 'MEDIUM' | 'HIGH') => void
): Promise<{ data?: T; error?: string }> {
  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/x-ndjson') && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalData: T | undefined;
    let streamError: string | undefined;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const evt = JSON.parse(trimmed) as {
            type?: string;
            level?: 'MEDIUM' | 'HIGH';
            message?: string;
            data?: T;
            error?: string;
          };
          if (
            (evt.type === 'progress' || evt.type === 'escalated') &&
            evt.message &&
            onStatus
          ) {
            onStatus(evt.message, evt.level || 'MEDIUM');
          } else if (evt.type === 'result') {
            finalData = evt.data;
          } else if (evt.type === 'error') {
            streamError = evt.error || 'تعذر إتمام التحليل';
          }
        } catch {
          // ignore malformed line fragment
        }
      }
    }

    if (streamError) return { error: streamError };
    if (finalData) return { data: finalData };
    return { error: 'لم يصل رد مكتمل من خدمة الذكاء.' };
  }

  if (!contentType.includes('application/json')) {
    return {
      error: 'خدمة الذكاء الطبي تحتاج ربط الخادم (server.ts) مع مفتاح Gemini API.',
    };
  }

  const json = await res.json();
  if (!res.ok) {
    return { error: json.error || `خطأ: ${res.status}` };
  }
  return { data: json as T };
}

export const MedicalAIService = {
  async analyzeCase(params: {
    age: string;
    sex: string;
    symptoms: string;
    labs: string;
    bp: string;
    onStatus?: (msg: string, level: 'MEDIUM' | 'HIGH') => void;
  }): Promise<{
    text?: string;
    criticalFlag?: boolean;
    criticalAlert?: string;
    thinkingLevelUsed?: 'MEDIUM' | 'HIGH';
    error?: string;
  }> {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(
        /\/$/,
        ''
      );
      const res = await fetch(`${apiBase}/api/ai/analyze-case`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson, application/json',
        },
        body: JSON.stringify({
          age: params.age,
          sex: params.sex,
          symptoms: params.symptoms,
          labs: params.labs,
          bp: params.bp,
        }),
      });
      const parsed = await consumeNdjsonOrJson<{
        text: string;
        criticalFlag?: boolean;
        criticalAlert?: string;
        thinkingLevelUsed?: 'MEDIUM' | 'HIGH';
      }>(res, params.onStatus);
      if (parsed.error) return { error: parsed.error };
      return parsed.data || { text: 'لا يوجد رد - راجع الطبيب' };
    } catch {
      return {
        error: 'تعذر الاتصال بالخادم - هذه الميزة تحتاج إنترنت - راجع الطبيب',
      };
    }
  },

  async analyzeMedicalExamBatch(params: {
    images: Array<{ imageBase64: string; mimeType: string }>;
    imageType: string;
    onStatus?: (msg: string, level: 'MEDIUM' | 'HIGH') => void;
  }): Promise<{ data?: ExamAnalysisResponse; error?: string }> {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(
        /\/$/,
        ''
      );
      const res = await fetch(`${apiBase}/api/ai/analyze-image`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson, application/json',
        },
        body: JSON.stringify({
          images: params.images,
          imageType: params.imageType,
        }),
      });

      return await consumeNdjsonOrJson<ExamAnalysisResponse>(
        res,
        params.onStatus
      );
    } catch {
      return {
        error: 'تعذر الاتصال بالخادم - هذه الميزة تحتاج إنترنت',
      };
    }
  },
};
