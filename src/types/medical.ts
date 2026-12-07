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
  | 'clinical_lab'
  | 'my_cases'
  | 'library'
  | 'drugs'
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

export interface SavedCaseAnalysis {
  id: string;
  doctorUid: string;
  createdDate: string; // YYYY-MM-DD
  age: string;
  sex: string;
  bp: string;
  symptoms: string;
  labs: string;
  criticalFlag: boolean;
  criticalAlert: string;
  resultText: string;
  thinkingLevelUsed: 'MEDIUM' | 'HIGH';
  createdAtIso: string;
  synced?: boolean;
}

export type SimSpecialty = 'طوارئ' | 'باطنة' | 'أطفال' | 'نساء وولادة';
export type SimLevel = 'طالب سنة رابعة' | 'طبيب امتياز' | 'طبيب مقيم';
export type SimFormat = 'تدريب حر' | 'وضع OSCE';
export type SimConnectivity = 'أونلاين' | 'أوفلاين';

export type SimTestOrderId =
  | 'physical_exam'
  | 'ecg'
  | 'cbc'
  | 'cxr'
  | 'abg'
  | 'rft_lft'
  | 'urinalysis'
  | 'troponin'
  | 'glucose_electrolytes'
  | 'ultrasound';

export interface SimChatMessage {
  role: 'patient' | 'student' | 'system';
  text: string;
  timestampIso: string;
}

export interface SimTestResult {
  id: SimTestOrderId;
  label: string;
  result: string;
  orderedAtIso: string;
}

export interface SimReferenceItem {
  point: string;
  source: string;
}

export interface SimEvaluation {
  score: number;
  strengths: string[];
  redFlags: string[];
  references: SimReferenceItem[];
  correctDiagnosis: string;
  recommendedManagement: string;
  summaryFeedback: string;
}

export interface SavedSimulationRecord {
  id: string;
  doctorUid: string;
  simDate: string; // YYYY-MM-DD
  specialty: SimSpecialty;
  level: SimLevel;
  format: SimFormat;
  mode: SimConnectivity;
  caseTitle: string;
  messagesCount: number;
  orderedTests: SimTestResult[];
  studentDiagnosis: string;
  studentPlan: string;
  score: number;
  strengths: string[];
  redFlags: string[];
  references: SimReferenceItem[];
  correctDiagnosis: string;
  recommendedManagement: string;
  summaryFeedback: string;
  pointsEarned: number;
  createdAtIso: string;
  synced?: boolean;
}

export interface GamificationProfile {
  points: number;
  completedSimulations: number;
  completedAnalyses: number;
  completedExams: number;
  levelTitle: string;
  nextLevelPoints: number;
}
