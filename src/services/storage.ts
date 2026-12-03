import type {
  GuidelineUpdate,
  LabOverride,
  Patient,
  PatientVisit,
} from '../types/medical';
import { ApprovedSources } from './validator';

const KEYS = {
  trialStart: 'mediref_trial_start',
  doctorName: 'mediref_doctor_name',
  doctorPhone: 'mediref_doctor_phone',
  isSubscribed: 'mediref_is_subscribed',
  offlineMode: 'mediref_offline_only',
  guideSeen: 'mediref_guide_seen',
  patients: 'mediref_patients_v1',
  updates: 'mediref_guideline_updates',
  unreadUpdates: 'mediref_unread_updates',
  labOverrides: 'mediref_lab_overrides',
  lastUpdateCheck: 'mediref_last_update_check',
};

export const TrialService = {
  isRegistered(): boolean {
    return Boolean(localStorage.getItem(KEYS.doctorPhone));
  },

  hasSeenGuide(): boolean {
    return localStorage.getItem(KEYS.guideSeen) === 'true';
  },

  markGuideSeen(): void {
    localStorage.setItem(KEYS.guideSeen, 'true');
  },

  startTrial(name: string, phone: string): void {
    if (!localStorage.getItem(KEYS.trialStart)) {
      localStorage.setItem(KEYS.trialStart, new Date().toISOString());
    }
    localStorage.setItem(KEYS.doctorName, name.trim());
    localStorage.setItem(KEYS.doctorPhone, phone.trim());
    localStorage.removeItem(KEYS.offlineMode);
  },

  daysLeft(): number {
    const s = localStorage.getItem(KEYS.trialStart);
    if (!s) return 15;
    const diffDays = Math.floor(
      (Date.now() - new Date(s).getTime()) / (1000 * 60 * 60 * 24)
    );
    const left = 15 - diffDays;
    return left < 0 ? 0 : left;
  },

  isSubscribed(): boolean {
    return localStorage.getItem(KEYS.isSubscribed) === 'true';
  },

  isTrialActive(): boolean {
    if (this.isSubscribed()) return true;
    return this.daysLeft() > 0;
  },

  isOfflineLimited(): boolean {
    return localStorage.getItem(KEYS.offlineMode) === 'true';
  },

  setOfflineLimited(val: boolean): void {
    if (val) {
      localStorage.setItem(KEYS.offlineMode, 'true');
    } else {
      localStorage.removeItem(KEYS.offlineMode);
    }
  },

  setSubscribed(val: boolean): void {
    localStorage.setItem(KEYS.isSubscribed, val ? 'true' : 'false');
    if (val) {
      localStorage.removeItem(KEYS.offlineMode);
    }
  },

  getDoctorName(): string {
    return localStorage.getItem(KEYS.doctorName) || 'دكتور';
  },

  getDoctorPhone(): string {
    return localStorage.getItem(KEYS.doctorPhone) || '';
  },

  logout(): void {
    localStorage.removeItem(KEYS.doctorName);
    localStorage.removeItem(KEYS.doctorPhone);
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

  addPatient(patient: Omit<Patient, 'id' | 'createdAt' | 'visits'>): Patient {
    const newPatient: Patient = {
      ...patient,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      visits: [],
    };
    const all = this.getAll();
    all.unshift(newPatient);
    this.saveAll(all);
    return newPatient;
  },

  addVisit(patientId: string, visit: PatientVisit): Patient[] {
    const all = this.getAll();
    const updated = all.map((p) => {
      if (p.id !== patientId) return p;
      return {
        ...p,
        visits: [...p.visits, visit],
      };
    });
    this.saveAll(updated);
    return updated;
  },

  deletePatient(patientId: string): Patient[] {
    const updated = this.getAll().filter((p) => p.id !== patientId);
    this.saveAll(updated);
    return updated;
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
    return Number(localStorage.getItem(KEYS.unreadUpdates) || '0');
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

  async fetchWeeklyUpdates(): Promise<{
    updates: GuidelineUpdate[];
    error?: string;
  }> {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const res = await fetch(`${apiBase}/api/ai/weekly-updates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          updates: [],
          error: 'خدمة التحديثات تحتاج خادما مفعلا (server.ts) مع مفتاح Gemini API.',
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
      return { updates };
    } catch {
      return {
        updates: [],
        error: 'تعذر الاتصال بالخادم - هذه الميزة تحتاج إنترنت',
      };
    }
  },
};

export const MedicalAIService = {
  async analyzeCase(params: {
    age: string;
    sex: string;
    symptoms: string;
    labs: string;
    bp: string;
  }): Promise<{ text?: string; error?: string }> {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const res = await fetch(`${apiBase}/api/ai/analyze-case`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          error: 'خدمة الذكاء الطبي تحتاج ربط الخادم (server.ts) مع مفتاح Gemini API.',
        };
      }
      const data = await res.json();
      if (!res.ok) {
        return { error: data.error || `خطأ: ${res.status}` };
      }
      return { text: data.text || 'لا يوجد رد - راجع الطبيب' };
    } catch {
      return {
        error: 'تعذر الاتصال بالخادم - هذه الميزة تحتاج إنترنت - راجع الطبيب',
      };
    }
  },

  async analyzeMedicalImage(params: {
    imageBase64: string;
    mimeType: string;
    imageType: string;
  }): Promise<{ text?: string; error?: string }> {
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const res = await fetch(`${apiBase}/api/ai/analyze-image`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        return {
          error: 'خدمة قراءة الصور تحتاج ربط الخادم (server.ts) مع مفتاح Gemini API.',
        };
      }
      const data = await res.json();
      if (!res.ok) {
        return { error: data.error || `خطأ: ${res.status}` };
      }
      return { text: data.text || 'لا يوجد رد' };
    } catch {
      return {
        error: 'تعذر الاتصال بالخادم - هذه الميزة تحتاج إنترنت',
      };
    }
  },
};
