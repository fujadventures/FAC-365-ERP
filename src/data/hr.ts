import type {
  AttendanceRecord, LeaveRequest, HRServiceRequest, JobPosting, Candidate,
  MonthlyPayroll, PerformanceReview, HRActivity, HRCalendarEvent, EmpLeaveBalance,
  HRDocRequest, EmployeeDocument,
} from '@/types';

export const DEPARTMENTS = ['Management', 'Finance', 'HR', 'Human Resources', 'Marketing', 'Events', 'Permits', 'Rangers', 'Projects', 'Strategy', 'IT', 'Support', 'Assets', 'Administration', 'Training', 'Exploration', 'Destination', 'Adventure', 'Designers', 'Photographers', 'KPI', 'Employee Strategy', 'Services', 'Documents'];

export const INITIAL_ATTENDANCE: AttendanceRecord[] = [];
export const INITIAL_LEAVE_BALANCES: Record<string, EmpLeaveBalance> = {};
export const INITIAL_LEAVE_REQUESTS: LeaveRequest[] = [];
export const INITIAL_SERVICE_REQUESTS: HRServiceRequest[] = [];
export const INITIAL_JOBS: JobPosting[] = [];
export const INITIAL_CANDIDATES: Candidate[] = [];
export const INITIAL_PAYROLL: MonthlyPayroll[] = [];
export const INITIAL_PERFORMANCES: PerformanceReview[] = [];
export const INITIAL_HR_ACTIVITIES: HRActivity[] = [];
export const INITIAL_HR_CALENDAR_EVENTS: HRCalendarEvent[] = [];

export const HR_REQ_TYPES: { id: string; label: string; category: string }[] = [
  { id: 'visa-renewal', label: 'Visa Renewal', category: 'Identity' },
  { id: 'visa-cancellation', label: 'Visa Cancellation', category: 'Identity' },
  { id: 'emirates-id-renewal', label: 'Emirates ID Renewal', category: 'Identity' },
  { id: 'emirates-id-replace', label: 'Emirates ID Replacement', category: 'Identity' },
  { id: 'passport-update', label: 'Passport Update', category: 'Identity' },
  { id: 'passport-renewal', label: 'Passport Renewal', category: 'Identity' },
  { id: 'labour-card-renewal', label: 'Labour Card Renewal', category: 'Identity' },
  { id: 'medical-test', label: 'Medical Test Request', category: 'Health' },
  { id: 'medical-insurance', label: 'Medical Insurance Request', category: 'Health' },
  { id: 'salary-certificate', label: 'Salary Certificate', category: 'Certificate' },
  { id: 'noc', label: 'No Objection Certificate (NOC)', category: 'Certificate' },
  { id: 'employment-cert', label: 'Employment Certificate', category: 'Certificate' },
  { id: 'leave-balance-letter', label: 'Leave Balance Letter', category: 'Certificate' },
  { id: 'bank-letter', label: 'Bank Letter', category: 'Certificate' },
  { id: 'experience-cert', label: 'Experience Certificate', category: 'Certificate' },
  { id: 'family-visa', label: 'Family Visa Request', category: 'Family' },
  { id: 'dependent-visa', label: 'Dependent Visa Request', category: 'Family' },
  { id: 'change-personal-info', label: 'Change Personal Information', category: 'Personal' },
  { id: 'change-bank-account', label: 'Change Bank Account', category: 'Personal' },
  { id: 'update-emergency-contact', label: 'Update Emergency Contact', category: 'Personal' },
  { id: 'uniform-request', label: 'Uniform Request', category: 'Other' },
  { id: 'business-card', label: 'Business Card Request', category: 'Other' },
  { id: 'hr-general', label: 'HR General Request', category: 'Other' },
  { id: 'other', label: 'Other Request', category: 'Other' },
];

export const INITIAL_HR_REQUESTS: HRDocRequest[] = [];

export const DOC_CATEGORIES = [
  'Identity Documents', 'Employment Documents', 'HR Documents',
  'Education', 'Personal Documents', 'Other Documents',
] as const;

export const INITIAL_EMPLOYEE_DOCUMENTS: EmployeeDocument[] = [];
