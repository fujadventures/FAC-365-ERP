/* ══════════════════════════════════════════════════════════════
   Training Management Module — Types & Data
   ══════════════════════════════════════════════════════════════ */

/* ─── Trainer ─── */
export interface Trainer {
  id: string;
  name: string;
  nationality: string;
  contact: string;
  email: string;
  qualifications: string;
  certifications: string;
  expertise: string[];
  experience: number; // years
  status: 'Active' | 'Inactive' | 'On Leave';
  rating: number;
  sessionsCompleted: number;
}

/* ─── Student ─── */
export interface Student {
  id: string;
  name: string;
  gender: 'Male' | 'Female';
  nationality: string;
  idNumber: string; // Emirates ID / Passport
  mobile: string;
  email: string;
  company: string;
  emergencyContact: string;
  address: string;
  registrationDate: string;
}

/* ─── Training Program ─── */
export type TrainingLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type TrainingStatus = 'Draft' | 'Submitted' | 'Under Review' | 'Approved' | 'Scheduled' | 'Active' | 'Completed' | 'Archived';
export type TrainingMode = 'Online' | 'Offline';

export const TRAINING_CATEGORIES = [
  'Hiking Guide Training', 'Mountain Rescue Training', 'First Aid Training',
  'Adventure Leadership', 'Tourism Training', 'GIS Training', 'Safety Training',
  'Environmental Awareness', 'Customer Service', 'IT Training', 'Management Training',
];

export const TRAINING_LEVELS: TrainingLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
export const TRAINING_STATUSES: TrainingStatus[] = ['Draft', 'Submitted', 'Under Review', 'Approved', 'Scheduled', 'Active', 'Completed', 'Archived'];

export interface TrainingProgram {
  id: string;
  name: string;
  category: string;
  description: string;
  level: TrainingLevel;
  duration: string;
  startDate: string;
  endDate: string;
  mode: TrainingMode;
  venue: string;
  maxParticipants: number;
  enrolledCount: number;
  registrationDeadline: string;
  fee: number;
  revenue: number;
  trainerId: string;
  status: TrainingStatus;
  materials: string[];
  riskAssessment: string;
  equipment: string;
  completionRate: number;
}

/* ─── Attendance ─── */
export interface AttendanceRecord {
  id: string;
  programId: string;
  studentId: string;
  date: string;
  session: number;
  status: 'Present' | 'Absent' | 'Late' | 'Excused';
  verifiedBy: string;
  gpsLocation: string;
}

/* ─── Assessment ─── */
export type AssessmentType = 'Quiz' | 'Written Exam' | 'Practical Assessment' | 'Field Assessment' | 'Online Assessment';
export type ResultStatus = 'Pass' | 'Fail' | 'Distinction' | 'Merit';

export const ASSESSMENT_TYPES: AssessmentType[] = ['Quiz', 'Written Exam', 'Practical Assessment', 'Field Assessment', 'Online Assessment'];
export const RESULT_STATUSES: ResultStatus[] = ['Pass', 'Fail', 'Distinction', 'Merit'];

export interface Assessment {
  id: string;
  programId: string;
  name: string;
  type: AssessmentType;
  totalMarks: number;
  passingMarks: number;
  date: string;
  results: AssessmentResult[];
}

export interface AssessmentResult {
  studentId: string;
  marks: number;
  status: ResultStatus;
  trainerComments: string;
}

/* ─── Certificate ─── */
export type CertificateType = 'Completion' | 'Participation' | 'Safety' | 'Hiking Guide License' | 'Trainer' | 'Professional Certification';

export const CERTIFICATE_TYPES: CertificateType[] = ['Completion', 'Participation', 'Safety', 'Hiking Guide License', 'Trainer', 'Professional Certification'];

export interface Certificate {
  id: string;
  number: string;
  programId: string;
  studentId: string;
  trainerId: string;
  type: CertificateType;
  issueDate: string;
  expiryDate: string;
  status: 'Active' | 'Expired' | 'Revoked';
  qrCode: string;
}

/* ─── Training Material ─── */
export interface TrainingMaterial {
  id: string;
  programId: string;
  title: string;
  type: 'PDF' | 'Video' | 'Presentation' | 'Manual' | 'Policy' | 'Safety Guideline';
  url: string;
  uploadedAt: string;
  downloads: number;
  version: number;
}

/* ─── Revenue / Finance ─── */
export interface TrainingInvoice {
  id: string;
  studentId: string;
  programId: string;
  amount: number;
  paid: number;
  outstanding: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Refunded';
  issueDate: string;
  dueDate: string;
  discount: number;
}

/* ─── Employee Training Record ─── */
export interface EmployeeTrainingRecord {
  employeeId: string;
  employeeName: string;
  department: string;
  programId: string;
  programName: string;
  completionDate: string;
  certificateId: string;
  performanceScore: number;
  hours: number;
}

/* ─── Adventure Training ─── */
export interface AdventureSkill {
  id: string;
  studentId: string;
  skill: 'Mountain Hiking' | 'Rock Climbing' | 'Camping' | 'Survival Skills' | 'Navigation Skills' | 'Emergency Response';
  level: TrainingLevel;
  assessmentDate: string;
  passed: boolean;
  gpsTrackUrl: string;
  routeAssessment: string;
  safetyCompliance: boolean;
}

/* ─── Persistence ─── */
const LS = 'trn_';

export function loadData<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(LS + key); return s ? JSON.parse(s) : fallback; } catch { return fallback; }
}

export function saveData<T>(key: string, data: T) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(LS + key, JSON.stringify(data)); } catch {}
}

export const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const num = (n: number) => n.toLocaleString();
export const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
