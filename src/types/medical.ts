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
  title: string;
  category: string;
  whatChanged: string;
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
