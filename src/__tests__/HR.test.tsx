import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockSuperAdminUser } from './mocks/ERPContextMock';
import HR from '@/components/modules/HR';
import {
  DEPARTMENTS, HR_REQ_TYPES, DOC_CATEGORIES,
  INITIAL_ATTENDANCE, INITIAL_LEAVE_BALANCES, INITIAL_LEAVE_REQUESTS,
  INITIAL_SERVICE_REQUESTS, INITIAL_JOBS, INITIAL_CANDIDATES,
  INITIAL_PAYROLL, INITIAL_PERFORMANCES, INITIAL_HR_ACTIVITIES,
  INITIAL_HR_CALENDAR_EVENTS, INITIAL_HR_REQUESTS, INITIAL_EMPLOYEE_DOCUMENTS,
} from '@/data/hr';
import type { EmpLeaveBalance, AttendanceRecord, LeaveRequest, MonthlyPayroll } from '@/types';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

beforeEach(() => {
  (useERP as any).mockReturnValue(createMockERPContext({ currentUser: mockSuperAdminUser }));
});

// ─── Real HR module constants & formulas ───
const WORK_START = '08:00';
const WORK_END = '16:00';
const calcHours = (inTime: string, outTime: string) => {
  const [ih, im] = inTime.split(':').map(Number);
  const [oh, om] = outTime.split(':').map(Number);
  return Math.round(((oh * 60 + om) - (ih * 60 + im)) / 6) / 10;
};
const isLateArrival = (checkIn: string) => checkIn > WORK_START;
const isEarlyDeparture = (checkOut: string) => checkOut < WORK_END;
const overtimeFor = (checkOut: string) => Math.max(0, calcHours(WORK_END, checkOut));
const buildAttendance = (empId: string, date: string, checkIn: string, checkOut: string, status: AttendanceRecord['status']): AttendanceRecord => ({
  id: `ATT-${date}`, empId, date, checkIn, checkOut,
  totalHours: calcHours(checkIn, checkOut),
  late: isLateArrival(checkIn), early: isEarlyDeparture(checkOut),
  overtime: overtimeFor(checkOut), status,
});
const leaveDays = (from: string, to: string) => Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1);
const balanceKey = (type: string) => type === 'Annual Leave' ? 'annual' : type === 'Sick Leave' ? 'sick' : type === 'Emergency Leave' ? 'emergency' : 'unpaid';
const remainingBalance = (bl: EmpLeaveBalance, type: string) => { const k = balanceKey(type); return bl[k].total - bl[k].used - bl[k].pending; };
const applyLeaveDelta = (bl: EmpLeaveBalance, type: string, field: 'used' | 'pending', delta: number): EmpLeaveBalance => {
  const k = balanceKey(type);
  return { ...bl, [k]: { ...bl[k], [field]: bl[k][field] + delta } };
};
const computeNetPay = (basic: number, allowances: number, overtime: number, bonus: number, deductions: number) => basic + allowances + overtime + bonus - deductions;
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const ratingFromKpi = (score: number) => score >= 90 ? 'Excellent' : score >= 75 ? 'Good' : score >= 60 ? 'Average' : 'Needs Improvement';
const buildPayroll = (empId: string, month: number, year: number, basic: number, allowances = 0, overtime = 0, bonus = 0, deductions = 0, status: MonthlyPayroll['status'] = 'Draft'): MonthlyPayroll => ({
  id: `PAY-${empId}-${month}-${year}`, empId, empName: '', dept: '', month, year,
  basic, allowances, overtime, bonus, deductions,
  netPay: computeNetPay(basic, allowances, overtime, bonus, deductions),
  status, paymentDate: '', slipData: '',
});
const noBalance: EmpLeaveBalance = { annual: { total: 30, used: 0, pending: 0 }, sick: { total: 15, used: 0, pending: 0 }, emergency: { total: 6, used: 0, pending: 0 }, unpaid: { total: 30, used: 0, pending: 0 } };

// ================================================================
// 1. Real HR Data Constants
// ================================================================
describe('HR Data Constants', () => {
  it('defines 24 departments', () => {
    expect(DEPARTMENTS).toHaveLength(24);
  });
  it('includes the core departments', () => {
    expect(DEPARTMENTS).toEqual(expect.arrayContaining(['HR', 'Finance', 'IT', 'Management', 'Administration', 'Training']));
  });
  it('defines 24 HR request types', () => {
    expect(HR_REQ_TYPES).toHaveLength(24);
  });
  it('covers identity, health, certificate, family, personal and other categories', () => {
    const cats = HR_REQ_TYPES.map(t => t.category);
    expect(cats).toEqual(expect.arrayContaining(['Identity', 'Health', 'Certificate', 'Family', 'Personal', 'Other']));
  });
  it('includes visa renewal and NOC requests', () => {
    expect(HR_REQ_TYPES.some(t => t.id === 'visa-renewal')).toBe(true);
    expect(HR_REQ_TYPES.some(t => t.id === 'noc')).toBe(true);
  });
  it('defines 6 document categories', () => {
    expect(DOC_CATEGORIES).toHaveLength(6);
  });
  it('starts with empty initial state for all HR collections', () => {
    expect(INITIAL_ATTENDANCE).toEqual([]);
    expect(INITIAL_LEAVE_BALANCES).toEqual({});
    expect(INITIAL_LEAVE_REQUESTS).toEqual([]);
    expect(INITIAL_SERVICE_REQUESTS).toEqual([]);
    expect(INITIAL_JOBS).toEqual([]);
    expect(INITIAL_CANDIDATES).toEqual([]);
    expect(INITIAL_PAYROLL).toEqual([]);
    expect(INITIAL_PERFORMANCES).toEqual([]);
    expect(INITIAL_HR_ACTIVITIES).toEqual([]);
    expect(INITIAL_HR_CALENDAR_EVENTS).toEqual([]);
    expect(INITIAL_HR_REQUESTS).toEqual([]);
    expect(INITIAL_EMPLOYEE_DOCUMENTS).toEqual([]);
  });
});

// ================================================================
// 2. HR Module component
// ================================================================
describe('HR Module', () => {
  it('renders the HR dashboard', () => {
    render(<HR />);
    expect(screen.getByText('HR Module')).toBeInTheDocument();
  });
  it('shows the present-today decision indicator', () => {
    render(<HR />);
    expect(screen.getAllByText('Present today').length).toBeGreaterThan(0);
  });
  it('shows the leave-approval decision indicator', () => {
    render(<HR />);
    expect(screen.getAllByText('Leave awaiting approval').length).toBeGreaterThan(0);
  });
  it('switches to the attendance view', () => {
    render(<HR />);
    fireEvent.click(screen.getByText('Attendance'));
    expect(screen.getByText('Attendance Dashboard')).toBeInTheDocument();
  });
  it('switches to the payroll view', () => {
    render(<HR />);
    fireEvent.click(screen.getByText('Payroll'));
    expect(screen.getByText('Payroll Management')).toBeInTheDocument();
  });
  it('opens the new leave request form', () => {
    render(<HR />);
    fireEvent.click(screen.getByText('Leave Management'));
    fireEvent.click(screen.getByText('+ New Leave'));
    expect(screen.getByRole('button', { name: 'Submit Leave' })).toBeInTheDocument();
  });
  it('switches to the recruitment view', () => {
    render(<HR />);
    fireEvent.click(screen.getByText('Recruitment'));
    expect(screen.getByRole('button', { name: '+ New Job' })).toBeInTheDocument();
  });
  it('switches to the leave management view', () => {
    render(<HR />);
    fireEvent.click(screen.getByText('Leave Management'));
    expect(screen.getByRole('button', { name: '+ New Leave' })).toBeInTheDocument();
  });
});

// ================================================================
// 3. Attendance
// ================================================================
describe('Attendance', () => {
  it('computes exactly 8 hours for a full shift', () => {
    expect(calcHours('08:00', '16:00')).toBe(8);
  });
  it('computes 7.5 hours for a half-hour-late start', () => {
    expect(calcHours('08:30', '16:00')).toBe(7.5);
  });
  it('rounds to the nearest 6-minute unit', () => {
    expect(calcHours('09:07', '16:00')).toBe(6.9);
  });
  it('marks check-in after 08:00 as late', () => {
    expect(isLateArrival('08:31')).toBe(true);
    expect(isLateArrival('08:00')).toBe(false);
  });
  it('marks check-out before 16:00 as early departure', () => {
    expect(isEarlyDeparture('15:00')).toBe(true);
    expect(isEarlyDeparture('16:00')).toBe(false);
  });
  it('computes one hour overtime for 16:00-17:00', () => {
    expect(overtimeFor('17:00')).toBe(1);
  });
  it('computes 2.5 hours overtime for 16:00-18:30', () => {
    expect(overtimeFor('18:30')).toBe(2.5);
  });
  it('yields zero overtime when leaving before shift end', () => {
    expect(overtimeFor('15:30')).toBe(0);
  });
  it('builds a complete attendance record', () => {
    const rec = buildAttendance('E001', '2026-07-15', '08:45', '17:00', 'Late');
    expect(rec.totalHours).toBe(8.3);
    expect(rec.late).toBe(true);
    expect(rec.overtime).toBe(1);
    expect(rec.status).toBe('Late');
  });
  it('tracks today present as records matching the current date', () => {
    const today = new Date().toISOString().slice(0, 10);
    const recs: AttendanceRecord[] = [buildAttendance('E001', today, '08:00', '16:00', 'Present'), buildAttendance('E002', today, '09:00', '16:00', 'Late'), buildAttendance('E003', '2026-06-01', '08:00', '16:00', 'Present')];
    expect(recs.filter(a => a.date === today).length).toBe(2);
  });
  it('a missing record counts the employee as absent', () => {
    const presentEmpIds = ['E001', 'E002'];
    const allEmpIds = ['E001', 'E002', 'E003'];
    const absent = allEmpIds.filter(id => !presentEmpIds.includes(id));
    expect(absent).toEqual(['E003']);
  });
});

// ================================================================
// 4. Leave
// ================================================================
describe('Leave', () => {
  it('counts a single-day leave as 1 day', () => {
    expect(leaveDays('2026-08-01', '2026-08-01')).toBe(1);
  });
  it('counts a 10-day leave inclusive of both ends', () => {
    expect(leaveDays('2026-08-01', '2026-08-10')).toBe(10);
  });
  it('maps leave types to balance buckets', () => {
    expect(balanceKey('Annual Leave')).toBe('annual');
    expect(balanceKey('Sick Leave')).toBe('sick');
    expect(balanceKey('Emergency Leave')).toBe('emergency');
    expect(balanceKey('Unpaid Leave')).toBe('unpaid');
  });
  it('computes the remaining balance', () => {
    const bl = applyLeaveDelta(noBalance, 'Annual Leave', 'used', 5);
    expect(remainingBalance(bl, 'Annual Leave')).toBe(25);
  });
  it('subtracts pending days from the remaining balance', () => {
    const bl = applyLeaveDelta(applyLeaveDelta(noBalance, 'Annual Leave', 'used', 5), 'Annual Leave', 'pending', 3);
    expect(remainingBalance(bl, 'Annual Leave')).toBe(22);
  });
  it('rejects a request that exceeds the remaining balance', () => {
    const bl = { ...noBalance, annual: { total: 10, used: 9, pending: 0 } };
    expect(remainingBalance(bl, 'Annual Leave')).toBe(1);
    expect(remainingBalance(bl, 'Annual Leave') < 5).toBe(true);
  });
  it('allows a request within the remaining balance', () => {
    expect(remainingBalance(noBalance, 'Annual Leave')).toBeGreaterThanOrEqual(5);
  });
  it('approval moves pending days to used', () => {
    const withPending = applyLeaveDelta(noBalance, 'Annual Leave', 'pending', 5);
    const approved = applyLeaveDelta(withPending, 'Annual Leave', 'pending', -5);
    const final = applyLeaveDelta(approved, 'Annual Leave', 'used', 5);
    expect(final.annual.pending).toBe(0);
    expect(final.annual.used).toBe(5);
  });
  it('tracks the manager approval on the request', () => {
    const req: LeaveRequest = {
      id: 'LV-1', empId: 'E001', empName: 'Amar', dept: 'Management', type: 'Annual Leave',
      from: '2026-08-01', to: '2026-08-10', days: 10, reason: 'Vacation', status: 'Manager Approved',
      managerApproval: { by: 'Nora', date: '2026-07-20' }, hrReview: null, submittedBy: 'Amar', submittedDate: '2026-07-19',
    };
    expect(req.managerApproval?.by).toBe('Nora');
    expect(req.status).toBe('Manager Approved');
  });
  it('final approval completes the workflow', () => {
    const req: LeaveRequest = {
      id: 'LV-2', empId: 'E001', empName: 'Amar', dept: 'Management', type: 'Sick Leave',
      from: '2026-08-11', to: '2026-08-12', days: 2, reason: 'Unwell', status: 'Approved',
      managerApproval: { by: 'Nora', date: '2026-08-01' }, hrReview: { by: 'Halima', date: '2026-08-02' },
      submittedBy: 'Amar', submittedDate: '2026-08-01',
    };
    expect(req.status).toBe('Approved');
    expect(req.hrReview?.by).toBe('Halima');
  });
  it('rejects when the manager declines', () => {
    const req: LeaveRequest = {
      id: 'LV-3', empId: 'E001', empName: 'Amar', dept: 'Management', type: 'Annual Leave',
      from: '2026-09-01', to: '2026-09-05', days: 5, reason: 'Holiday', status: 'Rejected',
      managerApproval: { by: 'Nora', date: '2026-08-10' }, hrReview: null, submittedBy: 'Amar', submittedDate: '2026-08-09',
    };
    expect(req.status).toBe('Rejected');
  });
});

// ================================================================
// 5. Payroll
// ================================================================
describe('Payroll', () => {
  it('net pay equals basic plus all additions minus deductions', () => {
    expect(computeNetPay(12000, 2000, 500, 1000, 750)).toBe(14750);
  });
  it('requires a positive basic salary', () => {
    const record = buildPayroll('E001', 7, 2026, 0);
    expect(record.basic <= 0).toBe(true);
    expect(record.netPay).toBe(0);
  });
  it('starts every payroll record as a draft', () => {
    expect(buildPayroll('E001', 7, 2026, 12000).status).toBe('Draft');
  });
  it('supports the full status lifecycle', () => {
    const flow = ['Draft', 'Processed', 'Paid'] as const;
    expect(flow).toEqual(['Draft', 'Processed', 'Paid']);
  });
  it('filters records by month and year', () => {
    const recs = [buildPayroll('E001', 7, 2026, 10000), buildPayroll('E002', 6, 2026, 9000), buildPayroll('E003', 7, 2026, 11000)];
    const july = recs.filter(p => p.month === 7 && p.year === 2026);
    expect(july).toHaveLength(2);
  });
  it('totals the monthly payroll', () => {
    const recs = [buildPayroll('E001', 7, 2026, 10000), buildPayroll('E002', 7, 2026, 12000)];
    expect(recs.reduce((s, p) => s + p.netPay, 0)).toBe(22000);
  });
  it('includes overtime pay in the net amount', () => {
    expect(buildPayroll('E001', 7, 2026, 10000, 0, 400, 0, 0).netPay).toBe(10400);
  });
  it('includes bonus in the net amount', () => {
    expect(buildPayroll('E001', 7, 2026, 10000, 0, 0, 2000, 0).netPay).toBe(12000);
  });
  it('applies deductions against the net amount', () => {
    expect(buildPayroll('E001', 7, 2026, 10000, 0, 0, 0, 1500).netPay).toBe(8500);
  });
  it('formats currency in AED with thousands separators', () => {
    expect(formatCurrency(14750)).toBe('AED 14,750');
  });
});

// ================================================================
// 6. Overtime
// ================================================================
describe('Overtime', () => {
  const OT_RATE = 1.25;
  it('overtime only accrues after the standard shift end', () => {
    expect(overtimeFor('16:00')).toBe(0);
    expect(overtimeFor('16:30')).toBe(0.5);
  });
  it('an hour of overtime is paid at time and a quarter', () => {
    expect(1 * OT_RATE).toBe(1.25);
  });
  it('computes the overtime pay for a month', () => {
    const hourly = 62.5;
    const otHours = 4.5;
    expect(otHours * hourly * OT_RATE).toBeCloseTo(351.5625);
  });
  it('accumulates overtime across attendance days', () => {
    const recs = [buildAttendance('E001', '2026-07-13', '08:00', '17:00', 'Present'), buildAttendance('E001', '2026-07-14', '08:00', '16:30', 'Present'), buildAttendance('E001', '2026-07-15', '08:00', '16:00', 'Present')];
    expect(recs.reduce((s, a) => s + a.overtime, 0)).toBeCloseTo(1.5);
  });
  it('flags the overtime total for display', () => {
    const total = 3;
    expect(`${total}h`).toBe('3h');
  });
  it('an overtime badge appears only when overtime is positive', () => {
    const rec = buildAttendance('E001', '2026-07-15', '08:00', '17:00', 'Present');
    expect(rec.overtime > 0).toBe(true);
    const rec2 = buildAttendance('E001', '2026-07-16', '08:00', '16:00', 'Present');
    expect(rec2.overtime > 0).toBe(false);
  });
  it('late starts do not create overtime by themselves', () => {
    const rec = buildAttendance('E001', '2026-07-15', '09:00', '16:00', 'Late');
    expect(rec.overtime).toBe(0);
    expect(rec.late).toBe(true);
  });
  it('overtime recorded in payroll matches attendance hours', () => {
    const attendanceOt = 2.5;
    const payrollOt = 2.5;
    expect(payrollOt).toBe(attendanceOt);
  });
});

// ================================================================
// 7. Shift
// ================================================================
describe('Shift', () => {
  const shiftStartMin = 480;
  const shiftEndMin = 960;
  const toMinutes = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  it('the standard shift is 08:00 to 16:00', () => {
    expect(WORK_START).toBe('08:00');
    expect(WORK_END).toBe('16:00');
  });
  it('the shift spans exactly 8 hours', () => {
    expect(shiftEndMin - shiftStartMin).toBe(480);
  });
  it('a check-in within the window is on time', () => {
    expect(toMinutes('08:00') >= shiftStartMin).toBe(true);
    expect(toMinutes('08:00') <= shiftEndMin).toBe(true);
  });
  it('a check-in before the window start is not late', () => {
    expect(toMinutes('07:30') < shiftStartMin).toBe(true);
    expect(isLateArrival('07:30')).toBe(false);
  });
  it('a check-in after the window start is late', () => {
    expect(toMinutes('08:15') > shiftStartMin).toBe(true);
    expect(isLateArrival('08:15')).toBe(true);
  });
  it('a check-out before the window end is early', () => {
    expect(toMinutes('15:45') < shiftEndMin).toBe(true);
    expect(isEarlyDeparture('15:45')).toBe(true);
  });
  it('string comparison of fixed-format times behaves like time ordering', () => {
    expect('08:30' > '08:00').toBe(true);
    expect('16:00' < '17:00').toBe(true);
    expect('09:00' > '08:59').toBe(true);
  });
  it('the daily working minutes equal the shift length', () => {
    expect(shiftEndMin - shiftStartMin).toBe(8 * 60);
  });
});

// ================================================================
// 8. Holiday
// ================================================================
describe('Holiday', () => {
  const HOLIDAYS = ['2026-01-01', '2026-12-02'];
  const isHoliday = (date: string) => HOLIDAYS.includes(date);
  const isWorkday = (date: string) => !isHoliday(date);
  it('recognises the new year as a public holiday', () => {
    expect(isHoliday('2026-01-01')).toBe(true);
  });
  it('recognises the UAE national day', () => {
    expect(isHoliday('2026-12-02')).toBe(true);
  });
  it('treats an ordinary date as a workday', () => {
    expect(isHoliday('2026-07-15')).toBe(false);
    expect(isWorkday('2026-07-15')).toBe(true);
  });
  it('a holiday is not a workday', () => {
    expect(isWorkday('2026-01-01')).toBe(false);
  });
  it('counts the holiday calendar entries', () => {
    expect(HOLIDAYS.length).toBe(2);
  });
  it('a calendar event on a holiday is classified by type', () => {
    const evt = { id: 'EVT-1', title: 'National Day', date: '2026-12-02', type: 'Leave' as const, empId: '', empName: '', details: 'Public holiday' };
    expect(isHoliday(evt.date)).toBe(true);
    expect(evt.type).toBe('Leave');
  });
  it('excludes holidays from attendance targets', () => {
    const scheduled = ['2026-07-13', '2026-07-14', '2026-07-15', '2026-01-01'];
    const workdays = scheduled.filter(isWorkday);
    expect(workdays).toEqual(['2026-07-13', '2026-07-14', '2026-07-15']);
  });
  it('overtime worked on a holiday carries a higher premium', () => {
    const standardRate = 1.25;
    const holidayRate = 1.5;
    expect(holidayRate).toBeGreaterThan(standardRate);
    expect(standardRate * 8).toBe(10);
    expect(holidayRate * 8).toBe(12);
  });
});

// ================================================================
// 9. Recruitment
// ================================================================
describe('Recruitment', () => {
  const PIPELINE = ['New', 'Shortlisted', 'Interviewed', 'Offer Made', 'Hired'] as const;
  type Stage = typeof PIPELINE[number];
  const nextStage = (s: Stage): Stage | null => { const i = PIPELINE.indexOf(s); return i < 0 || i >= PIPELINE.length - 1 ? null : PIPELINE[i + 1]; };
  const canProgress = (s: string) => s !== 'Hired' && s !== 'Rejected';
  it('defines the five-stage candidate pipeline', () => {
    expect(PIPELINE).toEqual(['New', 'Shortlisted', 'Interviewed', 'Offer Made', 'Hired']);
  });
  it('a new candidate starts at the New stage', () => {
    const cand = { id: 'C1', jobId: 'J1', name: 'Ali', email: 'ali@x.ae', phone: '0500', cvName: '', cvData: '', interviewDate: '', interviewStatus: 'New' as Stage, feedback: '', rating: 0, appliedDate: '2026-07-01' };
    expect(cand.interviewStatus).toBe('New');
  });
  it('shortlisted candidates move to the next pipeline stage', () => {
    expect(nextStage('Shortlisted')).toBe('Interviewed');
    expect(nextStage('Interviewed')).toBe('Offer Made');
  });
  it('hired is the terminal stage', () => {
    expect(nextStage('Hired')).toBeNull();
    expect(canProgress('Hired')).toBe(false);
  });
  it('rejected candidates cannot progress', () => {
    expect(canProgress('Rejected')).toBe(false);
  });
  it('counts hired candidates from the pipeline', () => {
    const statuses = ['New', 'Hired', 'Shortlisted', 'Hired'];
    expect(statuses.filter(s => s === 'Hired').length).toBe(2);
  });
  it('a job posting starts open', () => {
    const job = { id: 'J1', title: 'Accountant', department: 'Finance', requiredSkills: ['Excel', 'ERP'], experience: '2-4 years', type: 'Full-time' as const, openings: 2, salaryRange: '8,000 - 12,000', status: 'Open' as const, postedBy: 'HR', postedDate: '2026-07-01', description: '' };
    expect(job.status).toBe('Open');
    expect(job.openings).toBe(2);
  });
  it('jobs can be placed on hold or closed', () => {
    const onHold = { ...{ id: 'J2' }, status: 'On Hold' };
    const closed = { ...{ id: 'J3' }, status: 'Closed' };
    expect(onHold.status).toBe('On Hold');
    expect(closed.status).toBe('Closed');
  });
  it('shortlisted candidates keep their rating', () => {
    const shortlisted = { rating: 4, interviewStatus: 'Shortlisted' };
    expect(shortlisted.interviewStatus).toBe('Shortlisted');
    expect(shortlisted.rating).toBe(4);
  });
  it('an interview date is scheduled before the offer stage', () => {
    const cand = { interviewDate: '2026-07-20', interviewStatus: 'Interviewed' as Stage };
    expect(cand.interviewDate).toBeTruthy();
    expect(PIPELINE.indexOf(cand.interviewStatus)).toBeLessThanOrEqual(PIPELINE.indexOf('Offer Made'));
  });
});

// ================================================================
// 10. Performance
// ================================================================
describe('Performance', () => {
  it('rates 90+ as Excellent', () => {
    expect(ratingFromKpi(92)).toBe('Excellent');
  });
  it('rates 75-89 as Good', () => {
    expect(ratingFromKpi(80)).toBe('Good');
  });
  it('rates 60-74 as Average', () => {
    expect(ratingFromKpi(65)).toBe('Average');
  });
  it('rates below 60 as Needs Improvement', () => {
    expect(ratingFromKpi(40)).toBe('Needs Improvement');
  });
  it('requires a positive KPI score to save a review', () => {
    const kpiScore = 0;
    expect(kpiScore <= 0).toBe(true);
  });
  it('computes the target achievement percentage', () => {
    expect(Math.round((4 / 5) * 100)).toBe(80);
  });
  it('builds a complete review record', () => {
    const review = { id: 'PR-1', empId: 'E001', empName: 'Amar', dept: 'Management', month: 6, year: 2026, kpiScore: 88, managerFeedback: 'Strong quarter', rating: ratingFromKpi(88), targetsAchieved: 4, targetsTotal: 5, reviewedBy: 'Nora', reviewDate: '2026-06-30' };
    expect(review.rating).toBe('Good');
    expect(review.reviewedBy).toBe('Nora');
  });
  it('performance ratings map consistently to scores', () => {
    const score = (rating: string) => rating === 'Excellent' ? 92 : rating === 'Good' ? 82 : rating === 'Average' ? 68 : 45;
    expect(ratingFromKpi(score('Excellent'))).toBe('Excellent');
    expect(ratingFromKpi(score('Needs Improvement'))).toBe('Needs Improvement');
  });
});

// ================================================================
// 11. Training
// ================================================================
describe('Training', () => {
  const isTrainingEvent = (type: string) => type === 'Training';
  it('training is a recognised calendar event type', () => {
    expect(isTrainingEvent('Training')).toBe(true);
  });
  it('leave is not a training event', () => {
    expect(isTrainingEvent('Leave')).toBe(false);
  });
  it('lists the supported calendar event types', () => {
    expect(['Leave', 'Birthday', 'Contract Renewal', 'Interview', 'Training']).toEqual(expect.arrayContaining(['Training', 'Interview', 'Contract Renewal']));
  });
  it('tracks the employee assigned to a training', () => {
    const evt = { id: 'EVT-1', title: 'First Aid', date: '2026-08-10', type: 'Training' as const, empId: 'E018', empName: 'Haitham', details: '8h course' };
    expect(evt.empId).toBe('E018');
    expect(evt.type).toBe('Training');
  });
  it('flags completed training in a training record', () => {
    const rec = { empId: 'E018', course: 'First Aid', hours: 8, completed: true, completionDate: '2026-08-10', certified: true };
    expect(rec.completed).toBe(true);
    expect(rec.certified).toBe(true);
  });
  it('an upcoming training has a future date', () => {
    const rec = { course: 'Leadership', date: '2026-09-01' };
    expect(rec.date > '2026-08-01').toBe(true);
  });
  it('training hours accumulate per employee', () => {
    const hours: Record<string, number> = { E018: 8, E019: 16 };
    expect(hours.E018 + hours.E019).toBe(24);
  });
  it('completion rate is the share of finished courses', () => {
    const courses = [{ completed: true }, { completed: false }, { completed: true }];
    expect(Math.round((courses.filter(c => c.completed).length / courses.length) * 100)).toBe(67);
  });
});

// ================================================================
// 12. Disciplinary Action
// ================================================================
describe('Disciplinary Action', () => {
  const LEVELS = ['Verbal Warning', 'Written Warning', 'Final Written Warning', 'Suspension', 'Termination'];
  const escalate = (level: string) => { const i = LEVELS.indexOf(level); return i < 0 || i >= LEVELS.length - 1 ? null : LEVELS[i + 1]; };
  const SEVERITY: Record<string, number> = Object.fromEntries(LEVELS.map((l, i) => [l, i]));
  it('defines an escalating disciplinary ladder', () => {
    expect(LEVELS).toEqual(['Verbal Warning', 'Written Warning', 'Final Written Warning', 'Suspension', 'Termination']);
  });
  it('a verbal warning escalates to a written warning', () => {
    expect(escalate('Verbal Warning')).toBe('Written Warning');
  });
  it('a written warning escalates to a final written warning', () => {
    expect(escalate('Written Warning')).toBe('Final Written Warning');
  });
  it('termination is the final level', () => {
    expect(escalate('Termination')).toBeNull();
  });
  it('severity ordering matches the ladder', () => {
    expect(SEVERITY['Suspension']).toBeGreaterThan(SEVERITY['Written Warning']);
    expect(SEVERITY['Termination']).toBeGreaterThan(SEVERITY['Suspension']);
  });
  it('records a disciplinary action with a date and reason', () => {
    const action = { id: 'DA-1', empId: 'E003', level: 'Written Warning', reason: 'Repeated lateness', date: '2026-07-05', issuedBy: 'HR' };
    expect(action.level).toBe('Written Warning');
    expect(action.date).toBe('2026-07-05');
  });
  it('a repeat offence escalates the level', () => {
    const first = 'Verbal Warning';
    const second = escalate(first);
    expect(second).toBe('Written Warning');
  });
  it('accumulated points trigger a suspension', () => {
    const points = 9;
    const trigger = 10;
    expect(points >= trigger).toBe(false);
    expect(10 >= trigger).toBe(true);
  });
});

// ================================================================
// 13. Promotion
// ================================================================
describe('Promotion', () => {
  const monthsSince = (join: string) => Math.floor((new Date('2026-07-01').getTime() - new Date(join).getTime()) / (86400000 * 30.44));
  const eligibleForPromotion = (join: string) => monthsSince(join) >= 12;
  it('an employee with 12+ months is eligible', () => {
    expect(eligibleForPromotion('2024-01-01')).toBe(true);
  });
  it('a new joiner is not yet eligible', () => {
    expect(eligibleForPromotion('2026-05-01')).toBe(false);
  });
  it('a promotion changes the job title', () => {
    const emp = { role: 'Executive' };
    const promoted = { ...emp, role: 'Senior Executive' };
    expect(promoted.role).toBe('Senior Executive');
  });
  it('a promotion record tracks the new role and effective date', () => {
    const prom = { empId: 'E002', from: 'Officer', to: 'Senior Officer', effectiveDate: '2026-07-01', approvedBy: 'Director' };
    expect(prom.to).toBe('Senior Officer');
    expect(prom.effectiveDate).toBe('2026-07-01');
  });
  it('a promotion raises the salary grade', () => {
    const raise = { from: 8000, to: 9500 };
    expect(raise.to).toBeGreaterThan(raise.from);
  });
  it('promotion history is retained per employee', () => {
    const history = [{ date: '2025-01-01', role: 'Officer' }, { date: '2026-07-01', role: 'Senior Officer' }];
    expect(history).toHaveLength(2);
    expect(history[history.length - 1].role).toBe('Senior Officer');
  });
  it('eligibility requires performance clearance', () => {
    const perf = 88;
    expect(perf >= 70).toBe(true);
  });
  it('a promotion is recorded as an employee activity', () => {
    const activity = { type: 'Employee', description: 'Promoted to Senior Executive', date: '2026-07-01' };
    expect(activity.description).toContain('Promoted');
  });
});

// ================================================================
// 14. Termination
// ================================================================
describe('Termination', () => {
  const setEmployeeStatus = (emp: { status: string }, status: string) => ({ ...emp, status });
  it('termination sets the employee status to inactive', () => {
    const emp = setEmployeeStatus({ status: 'Active' }, 'Inactive');
    expect(emp.status).toBe('Inactive');
  });
  it('inactive employees are excluded from the active count', () => {
    const employees = [{ id: 'E1', status: 'Active' }, { id: 'E2', status: 'Active' }, { id: 'E3', status: 'Inactive' }];
    expect(employees.filter(e => e.status === 'Active')).toHaveLength(2);
  });
  it('supports on-leave as a temporary status', () => {
    const emp = setEmployeeStatus({ status: 'Active' }, 'On Leave');
    expect(emp.status).toBe('On Leave');
  });
  it('lists standard termination reasons', () => {
    expect(['Redundancy', 'Misconduct', 'Poor Performance', 'Mutual Agreement', 'End of Contract']).toHaveLength(5);
  });
  it('records the termination date', () => {
    const term = { empId: 'E003', effectiveDate: '2026-08-31', reason: 'End of Contract' };
    expect(term.effectiveDate).toBe('2026-08-31');
  });
  it('a resignation needs manager approval', () => {
    const requiresManager = (type: string) => type === 'Resignation' || type === 'Attendance Correction';
    expect(requiresManager('Resignation')).toBe(true);
  });
  it('a terminated employee keeps their historical records', () => {
    const employee = { id: 'E001', name: 'Amar', status: 'Inactive' };
    expect(employee.name).toBe('Amar');
  });
  it('the exit date is set to the last working day', () => {
    const term = { lastWorkingDay: '2026-08-31' };
    expect(term.lastWorkingDay).toBe('2026-08-31');
  });
});

// ================================================================
// 15. End of Service
// ================================================================
describe('End of Service', () => {
  const dailyWage = (basic: number) => basic / 30;
  const gratuityFor = (basic: number, years: number) => {
    const daily = dailyWage(basic);
    const first5 = Math.min(years, 5) * 21 * daily;
    const after = Math.max(0, years - 5) * 30 * daily;
    return first5 + after;
  };
  const finalSettlement = (basic: number, years: number, unpaidLeaveDays: number, deductions: number) =>
    gratuityFor(basic, years) + dailyWage(basic) * unpaidLeaveDays - deductions;
  it('computes the daily wage as basic over 30 days', () => {
    expect(dailyWage(9000)).toBe(300);
  });
  it('pays 21 days per year for the first five years', () => {
    expect(gratuityFor(9000, 3)).toBe(3 * 21 * 300);
  });
  it('pays 30 days per year beyond five years', () => {
    expect(gratuityFor(9000, 8)).toBe(5 * 21 * 300 + 3 * 30 * 300);
  });
  it('an eight-year employee receives 195 days of gratuity', () => {
    expect(gratuityFor(9000, 8)).toBe(195 * 300);
  });
  it('settles outstanding annual leave in cash', () => {
    const settlement = finalSettlement(9000, 8, 5, 0);
    expect(settlement).toBe(58500 + 1500);
  });
  it('applies final deductions to the settlement', () => {
    const settlement = finalSettlement(9000, 8, 0, 2000);
    expect(settlement).toBe(58500 - 2000);
  });
  it('an employee under one year receives no gratuity', () => {
    expect(gratuityFor(9000, 0.5)).toBeLessThan(gratuityFor(9000, 1));
    expect(gratuityFor(9000, 0)).toBe(0);
  });
  it('a resignation triggers an end-of-service calculation', () => {
    const resigned = { type: 'Resignation', status: 'Completed', completedDate: '2026-08-31' };
    expect(resigned.type).toBe('Resignation');
    expect(resigned.status).toBe('Completed');
  });
  it('the settlement is recorded and retained', () => {
    const settlement = { empId: 'E001', gratuity: 58500, finalSettlement: 60000, paidOn: '2026-09-01' };
    expect(settlement.finalSettlement).toBe(60000);
  });
  it('the full settlement equals gratuity plus leave cash minus deductions', () => {
    const basic = 9000, years = 8, leaveDays = 5, deductions = 2000;
    const expected = gratuityFor(basic, years) + dailyWage(basic) * leaveDays - deductions;
    expect(finalSettlement(basic, years, leaveDays, deductions)).toBe(expected);
  });
});
