/* ══════════════════════════════════════════════════════════════
   Training Operations Management — domain types, option lists, helpers
   ══════════════════════════════════════════════════════════════ */
export const uid = () => `TRN-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
export const today = () => new Date().toISOString().slice(0, 10);
export const nowStr = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
export const nextRef = (rows: readonly unknown[], key: string, prefix: string): string => {
  let max = 0;
  for (const r of rows) {
    const v = String((r as Record<string, unknown>)[key] || '');
    if (v.startsWith(prefix)) {
      const n = parseInt(v.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return `${prefix}${String(max + 1).padStart(4, '0')}`;
};
export const decodeRows = <T extends { id: string }>(rows: Record<string, unknown>[]): T[] =>
  rows.map(r => {
    const out: Record<string, unknown> = { ...r };
    for (const k of Object.keys(out)) {
      const v = out[k];
      if (typeof v === 'string') {
        const t = v.trim();
        if ((t.startsWith('[') && t.endsWith(']')) || (t.startsWith('{') && t.endsWith('}'))) {
          try { out[k] = JSON.parse(t); } catch { /* keep raw */ }
        }
      }
    }
    return out as unknown as T;
  });
export const formatMoney = (n: number): string => `AED ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const shortMoney = (n: number): number => Math.round((n || 0) * 100) / 100;
export const toNum = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const pct = (a: number, b: number): number => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
export const daysUntil = (d: string | undefined): number | null => {
  if (!d) return null;
  const diff = new Date(d).getTime() - new Date().setHours(0, 0, 0, 0);
  return Math.round(diff / 86400000);
};
export const addDays = (d: string, days: number): string => {
  const dt = new Date(d); dt.setDate(dt.getDate() + days); return dt.toISOString().slice(0, 10);
};
export const num = (n: number) => (n || 0).toLocaleString();
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ─── Persistence helpers (backward compat) ─── */
const LS = 'trn_';
export function loadData<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(LS + key); return s ? JSON.parse(s) : fallback; } catch { return fallback; }
}
export function saveData<T>(key: string, data: T) {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(LS + key, JSON.stringify(data)); } catch {}
}

/* ─── Enums / option lists ─── */
export const TRAINING_CATEGORIES = [
  'Hiking Guide Training', 'Mountain Rescue Training', 'First Aid Training',
  'Adventure Leadership', 'Tourism Training', 'GIS Training', 'Safety Training',
  'Environmental Awareness', 'Customer Service', 'IT Training', 'Management Training',
  'Outdoor Survival', 'Rock Climbing', 'Camping & Navigation',
];
export type TrainingLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export const TRAINING_LEVELS: TrainingLevel[] = ['Beginner', 'Intermediate', 'Advanced'];
export type TrainingStatus = 'Draft' | 'Published' | 'Enrollment Open' | 'Fully Booked' | 'In Progress' | 'Completed' | 'Archived';
export const TRAINING_STATUSES: TrainingStatus[] = ['Draft', 'Published', 'Enrollment Open', 'Fully Booked', 'In Progress', 'Completed', 'Archived'];
export type TrainingMode = 'Online' | 'Offline' | 'Hybrid';
export const TRAINING_MODES: TrainingMode[] = ['Online', 'Offline', 'Hybrid'];
export const COURSE_STATUSES = ['Draft', 'Published', 'Enrollment Open', 'Fully Booked', 'In Progress', 'Completed', 'Archived'];
export const BATCH_STATUSES = ['Planned', 'Open', 'In Progress', 'Completed', 'Cancelled'];
export const ENROLLMENT_STATUSES = ['Pending', 'Confirmed', 'Waitlisted', 'Cancelled', 'Completed', 'Withdrawn'];
export const PAYMENT_STATUSES = ['Unpaid', 'Partial', 'Paid', 'Refunded', 'Failed'];
export const SESSION_TYPES = ['Classroom', 'Practical', 'Online', 'Assessment'];
export const SESSION_STATUSES = ['Scheduled', 'In Progress', 'Completed', 'Cancelled', 'Rescheduled'];
export const ATTENDANCE_STATUSES = ['Present', 'Absent', 'Late', 'Excused'];
export const LOGBOOK_STATUSES = ['Draft', 'Submitted', 'In Review', 'Approved', 'Changes Requested', 'Rejected'];
export const ASSESSMENT_TYPES = ['Quiz', 'Written Exam', 'Practical Assessment', 'Field Assessment', 'Online Assessment', 'Competency Check'];
export const RESULT_STATUSES = ['Pass', 'Fail', 'Distinction', 'Merit', 'Not Attempted'];
export const CERTIFICATE_TYPES = ['Completion', 'Participation', 'Safety', 'Hiking Guide License', 'Trainer', 'Professional Certification'];
export const CERTIFICATE_STATUSES = ['Active', 'Expired', 'Revoked', 'Pending'];
export const MATERIAL_TYPES = ['PDF', 'Video', 'Presentation', 'Manual', 'Policy', 'Safety Guideline', 'Worksheet', 'Link'];
export const COMPETENCY_STATUSES = ['Not Started', 'In Progress', 'Achieved', 'Expired'];
export const TRAINER_STATUSES = ['Active', 'Inactive', 'On Leave'];
export const STUDENT_STATUSES = ['Active', 'Inactive', 'Graduated', 'Suspended'];
export const GENDERS = ['Male', 'Female', 'Other'];
export const NOTIFICATION_CATEGORIES = ['Enrollment', 'Payment', 'Session', 'Attendance', 'Logbook', 'Assessment', 'Certificate', 'Material', 'System'];
export const EXPENSE_CATEGORIES = ['Venue', 'Equipment', 'Materials', 'Trainer Fee', 'Transport', 'Safety', 'Catering', 'Marketing', 'Other'];
export const DISCOUNT_TYPES = ['None', 'Percentage', 'Fixed', 'Early Bird', 'Group', 'Scholarship'];
export const ROOMS = ['Classroom A', 'Classroom B', 'Classroom C', 'Lab 1', 'Lab 2', 'Outdoor Yard', 'Mountain Base', 'Online'];

/* ─── Core entities ─── */
export interface Trainer {
  id: string; name: string; nationality: string; contact: string; email: string;
  qualifications: string; certifications: string; expertise: string[];
  experience: number; status: 'Active' | 'Inactive' | 'On Leave'; rating: number;
  sessionsCompleted: number; competencyAreas: string[]; availability: string;
  qualificationExpiry: string; practicalAuthorized: number; notes: string;
  createdBy: string; createdDate: string; updatedDate: string; softDeleted?: number;
}
export interface Student {
  id: string; name: string; gender: 'Male' | 'Female' | 'Other'; nationality: string;
  idNumber: string; mobile: string; email: string; company: string;
  emergencyContact: string; address: string; registrationDate: string;
  status: 'Active' | 'Inactive' | 'Graduated' | 'Suspended'; notes: string;
  createdBy: string; createdDate: string; updatedDate: string;
  softDeleted?: number;
}
export interface TrainingCourse {
  id: string; code: string; name: string; category: string; description: string;
  syllabus: string; level: TrainingLevel; mode: TrainingMode; duration: string;
  classroomHours: number; practicalHours: number; capacity: number;
  price: number; registrationFee: number; classroomFee: number; practicalFee: number;
  materialsFee: number; assessmentFee: number; certificateFee: number;
  discount: number; discountType: string; tax: number; status: TrainingStatus;
  trainerId: string; prerequisites: string; competencies: string[];
  assessmentRequirements: string; certificationRules: string;
  startDate: string; endDate: string; registrationDeadline: string; venue: string;
  riskAssessment: string; equipment: string; materials: string[];
  enrolledCount: number; revenue: number; completionRate: number;
  createdBy: string; createdDate: string; updatedDate: string; updatedBy: string;
  softDeleted: number;
}
// backward-compat alias
export type TrainingProgram = TrainingCourse;
export interface TrainingBatch {
  id: string; courseId: string; courseName: string; name: string; code: string;
  startDate: string; endDate: string; capacity: number; enrolledCount: number;
  trainerId: string; trainerName: string; venue: string; status: string;
  notes: string; createdBy: string; createdDate: string; updatedDate: string; softDeleted?: number;
}
export interface Enrollment {
  id: string; studentId: string; studentName: string; courseId: string; courseName: string;
  batchId: string; batchName: string; enrollDate: string; status: string;
  priceBreakdown: string; discount: number; total: number; paid: number; outstanding: number;
  paymentStatus: string; notes: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface ClassroomSession {
  id: string; sessionId: string; courseId: string; courseName: string; batchId: string;
  trainerId: string; trainerName: string; roomId: string; title: string;
  date: string; startTime: string; endTime: string; duration: number; capacity: number;
  status: string; topic: string; notes: string; materials: string[];
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface PracticalSession {
  id: string; sessionId: string; courseId: string; courseName: string; batchId: string;
  trainerId: string; trainerName: string; location: string; route: string;
  date: string; startTime: string; endTime: string; duration: number; capacity: number;
  status: string; safetyChecklist: string; safetyApprovedBy: string; safetyApprovedDate: string;
  weather: string; emergencyContacts: string; equipment: string; notes: string;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface AttendanceRecord {
  id: string; sessionId: string; sessionType: string; studentId: string; studentName: string;
  date: string; status: 'Present' | 'Absent' | 'Late' | 'Excused'; checkIn: string;
  notes: string; verifiedBy: string; gpsLocation: string;
  createdBy: string; createdDate: string;
}
export interface LogbookEntry {
  id: string; studentId: string; studentName: string; courseId: string; courseName: string;
  activityDate: string; location: string; startTime: string; endTime: string; hours: number;
  description: string; outcomes: string; measurements: string; attachments: string;
  competencies: string[]; status: 'Draft' | 'Submitted' | 'In Review' | 'Approved' | 'Changes Requested' | 'Rejected';
  trainerComments: string; reviewedBy: string; reviewedDate: string; approvedHours: number;
  auditTrail: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface Assessment {
  id: string; courseId: string; courseName: string; batchId: string; name: string;
  type: string; totalMarks: number; passingMarks: number; date: string; trainerId: string;
  trainerName: string; status: string; instructions: string; weight: number;
  createdBy: string; createdDate: string; updatedDate: string;
}
export interface AssessmentResult {
  id: string; assessmentId: string; studentId: string; studentName: string;
  marks: number; status: string; trainerComments: string; date: string;
  createdBy: string; createdDate: string;
}
export interface Competency {
  id: string; code: string; name: string; description: string; courseId: string;
  courseName: string; required: number; category: string;
  createdBy: string; createdDate: string;
}
export interface StudentCompetency {
  id: string; studentId: string; competencyId: string; competencyName: string;
  status: 'Not Started' | 'In Progress' | 'Achieved' | 'Expired'; achievedDate: string;
  evidence: string; verifiedBy: string;
}
export interface Certificate {
  id: string; number: string; studentId: string; studentName: string; courseId: string;
  courseName: string; batchId: string; trainerId: string; trainerName: string;
  type: string; issueDate: string; expiryDate: string; status: 'Active' | 'Expired' | 'Revoked' | 'Pending';
  qrCode: string; verificationUrl: string; revokedReason: string; revokedBy: string; revokedDate: string;
  createdBy: string; createdDate: string;
}
export interface TrainingMaterial {
  id: string; courseId: string; courseName: string; batchId: string; title: string;
  type: string; url: string; uploadedBy: string; uploadedAt: string; version: number;
  downloads: number; accessRoles: string; description: string;
}
export interface TrainingInvoice {
  id: string; invoiceNo: string; studentId: string; studentName: string; courseId: string;
  courseName: string; enrollmentId: string; amount: number; paid: number; outstanding: number;
  status: string; issueDate: string; dueDate: string; discount: number; tax: number;
  lineItems: string; notes: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface TrainingPayment {
  id: string; invoiceId: string; amount: number; method: string; date: string;
  reference: string; status: string; createdBy: string; createdDate: string;
}
export interface TrainingExpense {
  id: string; courseId: string; courseName: string; batchId: string; category: string;
  description: string; amount: number; date: string; vendor: string; approvedBy: string;
  createdBy: string; createdDate: string;
}
export interface TrainingBudget {
  id: string; courseId: string; courseName: string; fiscalYear: string; planned: number;
  committed: number; actual: number; notes: string; createdBy: string; createdDate: string; updatedDate: string;
}
export interface TrainingNotification {
  id: string; recipientId: string; recipientType: string; category: string; title: string;
  message: string; link: string; read: number; createdDate: string;
}
export interface TrainingAuditEntry {
  id: string; entityType: string; entityId: string; action: string; actor: string;
  details: string; createdDate: string;
}
export interface TrainingSettings {
  id: string; key: string; value: string; updatedBy: string; updatedDate: string;
}

/* ─── Workflow guards ─── */
export interface WorkflowCheck { ok: boolean; missing: string[]; }
export function canIssueCertificate(input: {
  attendancePct: number; requiredAttendance: number; approvedHours: number; requiredHours: number;
  competenciesAchieved: number; requiredCompetencies: number; assessmentsPassed: number; requiredAssessments: number;
  outstanding: number;
}): WorkflowCheck {
  const missing: string[] = [];
  if (input.attendancePct < input.requiredAttendance) missing.push(`attendance ${input.attendancePct}% < ${input.requiredAttendance}%`);
  if (input.approvedHours < input.requiredHours) missing.push(`practical hours ${input.approvedHours} < ${input.requiredHours}`);
  if (input.competenciesAchieved < input.requiredCompetencies) missing.push(`competencies ${input.competenciesAchieved} < ${input.requiredCompetencies}`);
  if (input.assessmentsPassed < input.requiredAssessments) missing.push(`assessments ${input.assessmentsPassed} < ${input.requiredAssessments}`);
  if (input.outstanding > 0) missing.push('outstanding balance');
  return { ok: missing.length === 0, missing };
}
export function canApproveLogbook(e: LogbookEntry): WorkflowCheck {
  const missing: string[] = [];
  if (!e.description || !e.description.trim()) missing.push('description');
  if (!e.outcomes || !e.outcomes.trim()) missing.push('learning outcomes');
  if (!e.hours || e.hours <= 0) missing.push('valid hours');
  if (!e.activityDate) missing.push('activity date');
  return { ok: missing.length === 0, missing };
}

/* ─── Nationality grouping for registration reports ─── */
export type NationalityGroup = 'Emirati' | 'GCC' | 'Arab' | 'Other' | 'Not recorded';

const GCC_NAMES = ['saudi', 'kuwait', 'qatar', 'bahrain', 'oman', 'gcc'];
const ARAB_NAMES = [
  'egypt', 'jordan', 'lebanon', 'syria', 'iraq', 'palestine', 'yemen', 'sudan',
  'morocco', 'algeria', 'tunisia', 'libya', 'somalia', 'mauritania', 'djibouti', 'comoros',
];
const UAE_NAMES = ['uae', 'u.a.e', 'emirates', 'emirati', 'united arab emirates'];

/** Emirati (UAE national) is always reported separately from other residents. */
export function nationalityGroup(nationality: string): NationalityGroup {
  const value = (nationality || '').trim().toLowerCase();
  if (!value) return 'Not recorded';
  if (UAE_NAMES.some(name => value === name || value.includes(name))) return 'Emirati';
  if (GCC_NAMES.some(name => value.includes(name))) return 'GCC';
  if (ARAB_NAMES.some(name => value.includes(name))) return 'Arab';
  return 'Other';
}

/* ─── Status colors ─── */
export const statusColor = (s: string): string => {
  const m: Record<string, string> = {
    Active: '#3A89B3', Published: '#005172', 'Enrollment Open': '#A85622', 'Fully Booked': '#D97639',
    'In Progress': '#2578A0', Completed: '#1F6E43', Archived: '#767266', Draft: '#A7A296',
    Cancelled: '#B83128', Revoked: '#005172', Approved: '#3A89B3', Submitted: '#A85622',
    'Changes Requested': '#D97639', Rejected: '#B83128', Paid: '#3A89B3', Partial: '#005172',
    Unpaid: '#B83128', Present: '#3A89B3', Absent: '#005172', Late: '#D97639', Excused: '#767266',
    Achieved: '#3A89B3', 'In Progress2': '#005172', Pass: '#A85622', Fail: '#B83128',
    Distinction: '#2578A0', Merit: '#2779A2',
  };
  return m[s] || '#767266';
};
export const priorityColor = (p: string): string => ({ Low: '#767266', Medium: '#2779A2', High: '#D97639', Critical: '#B83128' }[p] || '#005172');

/* ─── AdventureSkill (legacy) ─── */
export interface AdventureSkill {
  id: string; studentId: string; skill: string; level: TrainingLevel;
  assessmentDate: string; passed: boolean; gpsTrackUrl: string; routeAssessment: string; safetyCompliance: boolean;
}
export interface EmployeeTrainingRecord {
  employeeId: string; employeeName: string; department: string; programId: string;
  programName: string; completionDate: string; certificateId: string; performanceScore: number; hours: number;
}