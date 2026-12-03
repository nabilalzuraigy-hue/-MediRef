export interface LabReference {
  name: string;
  male: string;
  female: string;
  unit: string;
  source: string;
  lastUpdated: string; // YYYY-MM-DD
  note?: string;
}

export interface DrugInfo {
  name: string;
  disease: string;
  relatedLab: string;
  relatedImaging: string;
  use: string;
  warning: string;
  interaction: string;
  source: string;
  lastUpdated: string; // YYYY-MM-DD
  status: string;
}

export interface GuidelineUpdate {
  id?: string;
  title: string;
  category: string;
  whatChanged: string;
  summary?: string; // 3-line Arabic summary
  oldValue: string;
  newValue: string;
  source: string;
  sourceUrl: string;
  date: string; // YYYY-MM-DD
  labName: string;
}

export interface LabOverride {
  labName: string;
  newMale: string;
  newFemale: string;
  source: string;
  date: string;
}

export interface PatientVisit {
  date: string;
  symptoms: string;
  bp: string;
  pulse: string;
  labs: string;
  imaging: string;
  diagnosis: string;
  plan: string;
}

export interface Patient {
  id: string;
  name: string;
  phone: string;
  age: number;
  sex: string;
  bloodType: string;
  chronicDiseases: string;
  allergies: string;
  notes: string;
  createdAt: string;
  visits: PatientVisit[];
}

export type ExamResultStatus = 'مرتفعة' | 'منخفضة' | 'طبيعية';

export interface ExamItem {
  nameAr: string;
  resultValue: string;
  normalRange: string;
  status: ExamResultStatus;
  explanation: string;
  isCritical: boolean;
}

export interface MedicalExamRecord {
  id: string;
  patientRef: string;
  patientLabel?: string; // Local-only display label (never written to Firestore)
  examDate: string; // YYYY-MM-DD
  examType: string;
  filesCount: number;
  thinkingLevelUsed: 'MEDIUM' | 'HIGH';
  criticalFlag: boolean;
  criticalAlert: string;
  items: ExamItem[];
  summaryText: string;
  localImageIds: string[];
  syncedToFirestore?: boolean;
  createdAtIso: string;
}

export interface StoredLocalMedia {
  id: string;
  patientRef: string;
  examDate: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  base64: string;
  originalSizeKB: number;
  compressedSizeKB: number;
  createdAt: string;
}

export type ValidationLevel = 'restricted' | 'stale' | 'warning' | 'verified';

export interface ValidationStatus {
  level: ValidationLevel;
  label: string;
  daysSinceReview: number;
  trusted: boolean;
}

export type ActiveTab =
  | 'home'
  | 'analyze'
  | 'library'
  | 'drugs'
  | 'imaging'
  | 'patients'
  | 'calculators'
  | 'news';

export interface UserSubscriptionRecord {
  uid: string;
  name: string;
  phone: string;
  email: string;
  trialStartedAtIso: string;
  isPaid: boolean;
  paidUntilIso: string | null;
  paymentRequested: boolean;
  requestedAtIso: string | null;
}

