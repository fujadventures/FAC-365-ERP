import type {
  AttendanceRecord, LeaveRequest, HRServiceRequest, JobPosting, Candidate,
  MonthlyPayroll, PerformanceReview, HRActivity, HRCalendarEvent, EmpLeaveBalance,
} from '@/types';

export const DEPARTMENTS = ['Management', 'Finance', 'HR', 'Marketing', 'Permits', 'Rangers', 'Projects', 'Strategy', 'IT', 'Support', 'Assets', 'Administration', 'Training', 'Exploration', 'Destination', 'Adventure', 'Designers', 'Photographers', 'KPI', 'Employee Strategy', 'Services', 'Documents'];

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
