import type {
  ExamItem,
  GuidelineUpdate,
  LabOverride,
  Patient,
  PatientVisit,
  UserSubscriptionRecord,
} from '../types/medical';
import { ApprovedSources } from './validator';
import { FirestoreWeeklyUpdatesService } from './firestoreSync';
import { GeminiMedicalService } from './medicalAI';

const KEYS = {
  registered: 'mediref_registered',
  doctorUid: 'mediref_doctor_uid',
  doctorName: 'mediref_doctor_name',
  doctorEmail: 'mediref_doctor_email',
  doctorPhone: 'mediref_doctor_phone',
  trialStart: 'mediref_trial_start',
  isSubscribed: 'mediref_subscribed',
  paidUntil: 'mediref_paid_until',
  paymentRequested: 'mediref_payment_requested',
  offlineLimited: 'mediref_offline_limited',
  guideSeen: 'mediref_guide_seen',
  patients: 'mediref_patients_v1',
  updates: 'mediref_updates_v1',
  labOverrides: 'mediref_lab_overrides_v1',
  unreadUpdates: 'mediref_unread_updates',
  lastUpdateCheck: 'mediref_last_update_check',
} as const;

export const TRIAL_DAYS = 15;

function createSafeDoctorUid(): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/[^a-zA-Z0-9]/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `doc_${Date.now()}_${rand}`;
}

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

  getDoctorUid(): string {
    const existing = localStorage.getItem(KEYS.doctorUid);
    if (existing && /^[a-zA-Z0-9_\-]+$/.test(existing)) {
      return existing;
    }
    const created = createSafeDoctorUid();
    localStorage.setItem(KEYS.doctorUid, created);
    return created;
  },

  getDoctorName(): string {
    return localStorage.getItem(KEYS.doctorName) || 'دكتور';
  },

  getDoctorEmail(): string {
    return localStorage.getItem(KEYS.doctorEmail) || '';
  },

  getDoctorPhone(): string {
    return localStorage.getItem(KEYS.doctorPhone) || '';
  },

  isPaymentRequested(): boolean {
    return localStorage.getItem(KEYS.paymentRequested) === 'true';
  },

  getPaidUntilIso(): string | null {
    return localStorage.getItem(KEYS.paidUntil) || null;
  },

  ensureTrialStarted(name: string, phone: string): string {
    const uid = this.getDoctorUid();
    const cleanName = name.trim() || 'دكتور';
    const cleanPhone = phone.trim();
    localStorage.setItem(KEYS.registered, 'true');
    localStorage.setItem(KEYS.doctorName, cleanName);
    if (cleanPhone) {
      localStorage.setItem(KEYS.doctorPhone, cleanPhone);
    }
    if (!localStorage.getItem(KEYS.trialStart)) {
      localStorage.setItem(KEYS.trialStart, new Date().toISOString());
      localStorage.setItem(KEYS.isSubscribed, 'false');
      localStorage.setItem(KEYS.offlineLimited, 'false');
    }
    return uid;
  },

  signOutLocal(): void {
    localStorage.removeItem(KEYS.registered);
    localStorage.removeItem(KEYS.doctorUid);
    localStorage.removeItem(KEYS.doctorName);
    localStorage.removeItem(KEYS.doctorEmail);
    localStorage.removeItem(KEYS.doctorPhone);
    localStorage.removeItem(KEYS.isSubscribed);
    localStorage.removeItem(KEYS.paidUntil);
    localStorage.removeItem(KEYS.paymentRequested);
    localStorage.removeItem(KEYS.offlineLimited);
  },

  syncFromFirestoreUser(record: UserSubscriptionRecord): void {
    localStorage.setItem(KEYS.registered, 'true');
    if (record.uid && /^[a-zA-Z0-9_\-]+$/.test(record.uid)) {
      localStorage.setItem(KEYS.doctorUid, record.uid);
    }
    if (record.name) {
      localStorage.setItem(KEYS.doctorName, record.name);
    }
    if (record.email) {
      localStorage.setItem(KEYS.doctorEmail, record.email);
    }
    localStorage.setItem(KEYS.doctorPhone, record.phone || '');
    if (record.trialStartedAtIso) {
      localStorage.setItem(KEYS.trialStart, record.trialStartedAtIso);
    }
    localStorage.setItem(KEYS.isSubscribed, record.isPaid ? 'true' : 'false');
    if (record.paidUntilIso) {
      localStorage.setItem(KEYS.paidUntil, record.paidUntilIso);
    } else {
      localStorage.removeItem(KEYS.paidUntil);
    }
    localStorage.setItem(
      KEYS.paymentRequested,
      record.paymentRequested ? 'true' : 'false'
    );
    const activePaid =
      record.isPaid &&
      (!record.paidUntilIso || Date.parse(record.paidUntilIso) > Date.now());
    if (activePaid) {
      localStorage.setItem(KEYS.offlineLimited, 'false');
    }
  },

  markPaymentRequested(phone: string): void {
    localStorage.setItem(KEYS.doctorPhone, phone.trim());
    localStorage.setItem(KEYS.paymentRequested, 'true');
  },

  daysLeft(): number {
    if (this.isSubscribed()) {
      const paidUntil = this.getPaidUntilIso();
      if (!paidUntil) return 365;
      const ms = Date.parse(paidUntil) - Date.now();
      return Math.max(0, Math.ceil(ms / (1000 * 60 * 60 * 24)));
    }
    const raw = localStorage.getItem(KEYS.trialStart);
    if (!raw) return TRIAL_DAYS;
    const used = Math.floor(
      (Date.now() - new Date(raw).getTime()) / (1000 * 60 * 60 * 24)
    );
    return Math.max(0, TRIAL_DAYS - used);
  },

  isTrialActive(): boolean {
    return this.isSubscribed() || this.daysLeft() > 0;
  },

  isSubscribed(): boolean {
    if (localStorage.getItem(KEYS.isSubscribed) !== 'true') {
      return false;
    }
    const paidUntil = this.getPaidUntilIso();
    if (!paidUntil) return true;
    const parsed = Date.parse(paidUntil);
    return !Number.isNaN(parsed) && parsed > Date.now();
  },

  isOfflineLimited(): boolean {
    return localStorage.getItem(KEYS.offlineLimited) === 'true';
  },

  continueOfflineLimited(): void {
    localStorage.setItem(KEYS.offlineLimited, 'true');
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
      const doctorUid = TrialService.getDoctorUid();
      const remote =
        await FirestoreWeeklyUpdatesService.fetchUpdatesFromFirestore(doctorUid);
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
    const res = await GeminiMedicalService.fetchWeeklyUpdates();
    if (res.error) {
      return { updates: [], error: res.error };
    }
    const updates = res.updates;
    this.saveUpdates(updates);
    this.markCheckedNow();
    let syncedCount = 0;
    if (updates.length > 0) {
      const doctorUid = TrialService.getDoctorUid();
      syncedCount =
        await FirestoreWeeklyUpdatesService.saveUpdatesToFirestore(
          doctorUid,
          updates
        );
    }
    return { updates, syncedCount };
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

export const MedicalAIService = {
  analyzeCase: GeminiMedicalService.analyzeCase,
  analyzeMedicalExamBatch: GeminiMedicalService.analyzeMedicalExamBatch,
};
