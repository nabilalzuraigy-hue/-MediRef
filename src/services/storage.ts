import type {
  ExamItem,
  GamificationProfile,
  GuidelineUpdate,
  LabOverride,
  Patient,
  PatientVisit,
  UserSubscriptionRecord,
} from '../types/medical';
import { ApprovedSources } from './validator';
import {
  FirestoreWeeklyUpdatesService,
  getTodayIsoDate,
} from './firestoreSync';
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
  dailyUsage: 'mediref_daily_usage_v1',
  gamificationPrefix: 'mediref_gamification_v1_',
} as const;

export const TRIAL_DAYS = 30;
export const DAILY_TRIAL_LIMIT_MESSAGE =
  'التجربة المجانية تسمح بمرة واحدة فقط اليوم، يمكنك المحاولة غدا';

function normalizePhoneDigits(phone: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  let out = '';
  for (const ch of phone) {
    const aIdx = arabicDigits.indexOf(ch);
    if (aIdx !== -1) {
      out += String(aIdx);
      continue;
    }
    const pIdx = persianDigits.indexOf(ch);
    if (pIdx !== -1) {
      out += String(pIdx);
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      out += ch;
    }
  }
  return out;
}

function createSafeDoctorUid(phone = ''): string {
  const digits = normalizePhoneDigits(phone);
  if (digits.length >= 6) {
    return `doc_p_${digits.slice(-15)}`;
  }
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
    const savedPhone = localStorage.getItem(KEYS.doctorPhone) || '';
    const created = createSafeDoctorUid(savedPhone);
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
    const cleanName = name.trim() || 'دكتور';
    const cleanPhone = phone.trim();
    const digits = normalizePhoneDigits(cleanPhone);
    const uid =
      digits.length >= 6
        ? `doc_p_${digits.slice(-15)}`
        : this.getDoctorUid();

    localStorage.setItem(KEYS.doctorUid, uid);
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

export type TrialFeatureKey = 'case' | 'exam' | 'sim';

interface DailyUsageMap {
  [key: string]: number;
}

function readDailyUsageMap(): DailyUsageMap {
  try {
    const raw = localStorage.getItem(KEYS.dailyUsage);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as DailyUsageMap)
      : {};
  } catch {
    return {};
  }
}

export const UsageLimitService = {
  LIMIT_MESSAGE: DAILY_TRIAL_LIMIT_MESSAGE,

  _buildKey(feature: TrialFeatureKey): string {
    const uid = TrialService.getDoctorUid();
    const today = getTodayIsoDate();
    return `${uid}_${today}_${feature}`;
  },

  _hasSavedToday(feature: TrialFeatureKey): boolean {
    const uid = TrialService.getDoctorUid();
    const today = getTodayIsoDate();
    try {
      if (feature === 'sim') {
        const raw = localStorage.getItem('mediref_simulations_v1');
        if (!raw) return false;
        const list = JSON.parse(raw) as Array<{ doctorUid?: string; simDate?: string }>;
        return Array.isArray(list) && list.some((s) => s.doctorUid === uid && s.simDate === today);
      }
      if (feature === 'case') {
        const raw = localStorage.getItem('mediref_case_analyses_v1');
        if (!raw) return false;
        const list = JSON.parse(raw) as Array<{ doctorUid?: string; createdDate?: string }>;
        return Array.isArray(list) && list.some((c) => c.doctorUid === uid && c.createdDate === today);
      }
      if (feature === 'exam') {
        const raw = localStorage.getItem('mediref_local_exams_v1');
        if (!raw) return false;
        const list = JSON.parse(raw) as Array<{ examDate?: string }>;
        return Array.isArray(list) && list.some((e) => e.examDate === today);
      }
    } catch {
      return false;
    }
    return false;
  },

  getUsedToday(feature: TrialFeatureKey): number {
    const map = readDailyUsageMap();
    const recorded = Number(map[this._buildKey(feature)] || 0);
    if (recorded > 0) return recorded;
    return this._hasSavedToday(feature) ? 1 : 0;
  },

  canUse(feature: TrialFeatureKey): boolean {
    if (TrialService.isSubscribed()) return true;
    return this.getUsedToday(feature) < 1;
  },

  recordUse(feature: TrialFeatureKey): void {
    const map = readDailyUsageMap();
    const key = this._buildKey(feature);
    map[key] = (Number(map[key]) || 0) + 1;
    localStorage.setItem(KEYS.dailyUsage, JSON.stringify(map));
  },
};

export const SeenOfflineCasesService = {
  _key(doctorUid?: string): string {
    const uid = doctorUid || TrialService.getDoctorUid();
    return `mediref_seen_offline_cases_v1_${uid}`;
  },

  getSeenIds(doctorUid?: string): string[] {
    try {
      const raw = localStorage.getItem(this._key(doctorUid));
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  },

  markSeen(caseId: string, doctorUid?: string): void {
    const existing = this.getSeenIds(doctorUid).filter((id) => id !== caseId);
    existing.push(caseId);
    localStorage.setItem(this._key(doctorUid), JSON.stringify(existing.slice(-60)));
  },

  resetExceptLast(lastCaseId: string, doctorUid?: string): void {
    localStorage.setItem(this._key(doctorUid), JSON.stringify([lastCaseId]));
  },
};

function computeLevelInfo(points: number): {
  levelTitle: string;
  nextLevelPoints: number;
} {
  if (points >= 1000) {
    return { levelTitle: 'استشاري محاكاة', nextLevelPoints: 1500 };
  }
  if (points >= 600) {
    return { levelTitle: 'مقيم أول', nextLevelPoints: 1000 };
  }
  if (points >= 300) {
    return { levelTitle: 'طبيب امتياز متميز', nextLevelPoints: 600 };
  }
  if (points >= 100) {
    return { levelTitle: 'طالب متمرس', nextLevelPoints: 300 };
  }
  return { levelTitle: 'متدرب سريري', nextLevelPoints: 100 };
}

export const GamificationService = {
  _storageKey(doctorUid?: string): string {
    const uid = doctorUid || TrialService.getDoctorUid();
    return `${KEYS.gamificationPrefix}${uid}`;
  },

  getProfile(doctorUid?: string): GamificationProfile {
    try {
      const raw = localStorage.getItem(this._storageKey(doctorUid));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GamificationProfile>;
        const points = Math.max(0, Number(parsed.points || 0));
        const lvl = computeLevelInfo(points);
        return {
          points,
          completedSimulations: Math.max(
            0,
            Number(parsed.completedSimulations || 0)
          ),
          completedAnalyses: Math.max(
            0,
            Number(parsed.completedAnalyses || 0)
          ),
          completedExams: Math.max(0, Number(parsed.completedExams || 0)),
          ...lvl,
        };
      }
    } catch {
      // ignore parse failure
    }
    return {
      points: 0,
      completedSimulations: 0,
      completedAnalyses: 0,
      completedExams: 0,
      ...computeLevelInfo(0),
    };
  },

  _save(profile: GamificationProfile, doctorUid?: string): GamificationProfile {
    const lvl = computeLevelInfo(profile.points);
    const updated: GamificationProfile = { ...profile, ...lvl };
    localStorage.setItem(this._storageKey(doctorUid), JSON.stringify(updated));
    return updated;
  },

  awardSimulation(
    score: number,
    isOsce: boolean,
    doctorUid?: string
  ): { pointsEarned: number; profile: GamificationProfile } {
    const base = 30 + Math.round(Math.max(0, Math.min(100, score)) / 2);
    const pointsEarned = base + (isOsce ? 15 : 0);
    const current = this.getProfile(doctorUid);
    const profile = this._save(
      {
        ...current,
        points: current.points + pointsEarned,
        completedSimulations: current.completedSimulations + 1,
      },
      doctorUid
    );
    return { pointsEarned, profile };
  },

  awardCaseAnalysis(doctorUid?: string): GamificationProfile {
    const current = this.getProfile(doctorUid);
    return this._save(
      {
        ...current,
        points: current.points + 15,
        completedAnalyses: current.completedAnalyses + 1,
      },
      doctorUid
    );
  },

  awardExamReading(doctorUid?: string): GamificationProfile {
    const current = this.getProfile(doctorUid);
    return this._save(
      {
        ...current,
        points: current.points + 15,
        completedExams: current.completedExams + 1,
      },
      doctorUid
    );
  },

  reconcileFromCounts(
    counts: {
      analysesCount: number;
      examsCount: number;
      simPointsSum: number;
      simulationsCount: number;
    },
    doctorUid?: string
  ): GamificationProfile {
    const current = this.getProfile(doctorUid);
    const computedMinPoints =
      counts.analysesCount * 15 +
      counts.examsCount * 15 +
      counts.simPointsSum;
    const next: GamificationProfile = {
      points: Math.max(current.points, computedMinPoints),
      completedSimulations: Math.max(
        current.completedSimulations,
        counts.simulationsCount
      ),
      completedAnalyses: Math.max(
        current.completedAnalyses,
        counts.analysesCount
      ),
      completedExams: Math.max(current.completedExams, counts.examsCount),
      ...computeLevelInfo(Math.max(current.points, computedMinPoints)),
    };
    return this._save(next, doctorUid);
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
  startSimulation: GeminiMedicalService.startSimulation,
  interactSimulation: GeminiMedicalService.interactSimulation,
  evaluateSimulation: GeminiMedicalService.evaluateSimulation,
};
