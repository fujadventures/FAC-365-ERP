import { describe, it, expect } from 'vitest';
import { buildEmployeeProfile, tenureOf, type ProfileTables } from '@/lib/employee-profile';
import type { Scorecard } from '@/lib/kpi-scorecard';

const empty: ProfileTables = {
  employees: [], attendance: [], leaveRequests: [], leaveBalances: [], reviews: [], documents: [],
  assets: [], serviceRequests: [], docRequests: [], activities: [], payroll: [],
};

const card = (period: string, score: number | null): Scorecard => ({
  employee: { id: 'E1', name: 'Test Person', dept: 'Rangers', role: 'Inspector', jobCode: 'J1' },
  card: { code: 'J1', title: 'Inspector', unit: 'Rangers', reportsTo: 'Head' },
  period,
  lines: [{ id: 'x', index: 0, text: 'Inspections', target: 10, targetSource: 'set', direction: 'higher', actual: 9, note: '', status: 'approved', achievement: 90, rag: 'at', enteredBy: '', enteredAt: '', reviewedBy: '', reviewedAt: '', reviewNote: '' }],
  summary: { kpis: 1, withTarget: 1, submitted: 0, approved: 1, returned: 0, score, rag: score === null ? 'nu' : score >= 100 ? 'ok' : 'at' },
});

const tables = (): ProfileTables => ({
  ...empty,
  employees: [{ id: 'E1', name: 'Test Person', role: 'Inspector', dept: 'Rangers', status: 'Active', join: '2023-08-12', avatar: 'javascript:alert(1)' }],
  attendance: [
    { empId: 'E1', date: '2026-12-01', status: 'Present', overtime: 1.5 },
    { empId: 'E1', date: '2026-12-02', status: 'Late' },
    { empId: 'E1', date: '2026-12-03', status: 'Absent' },
    { empId: 'E1', date: '2026-11-30', status: 'Absent' },
    { empId: 'E2', date: '2026-12-01', status: 'Absent' },
  ],
  leaveBalances: [{ empId: 'E1', year: '2026', annual: JSON.stringify({ total: 30, used: 10, pending: 2 }), sick: '{"total":15,"used":0,"pending":0}', emergency: null }],
  leaveRequests: [
    { empId: 'E1', type: 'Annual Leave', from: '2027-01-05', to: '2027-01-09', days: 5, status: 'Approved' },
    { empId: 'E1', type: 'Sick Leave', from: '2026-12-25', to: '2026-12-25', days: 1, status: 'Pending', submittedDate: '2026-12-20' },
  ],
  reviews: [
    { empId: 'E1', reviewDate: '2026-03-01', overall: 'Good' },
    { empId: 'E1', reviewDate: '2026-09-15', overall: 'Excellent', managerFeedback: 'Strong year', targetsAchieved: 14, targetsTotal: 15 },
  ],
  documents: [
    { empId: 'E1', name: 'Passport', expiryDate: '2029-06-03', status: 'Active' },
    { empId: 'E1', name: 'Emirates ID', expiryDate: '2027-01-15', status: 'Active' },
    { empId: 'E1', name: 'Old visa', expiryDate: '2026-01-01', status: 'Deleted' },
  ],
  assets: [
    { id: 'A1', name: 'Laptop', custodian: 'test person', assetTag: 'IT-1' },
    { id: 'A2', name: 'Radio', assignedEmp: 'E1' },
    { id: 'A3', name: 'Car', custodian: 'Someone Else' },
  ],
  payroll: [
    { empId: 'E1', month: '10', year: 2026, basic: 1000, allowances: 500, deductions: 0, netPay: 1500 },
    { empId: 'E1', month: '11', year: 2026, basic: 1000, allowances: 600, deductions: 100, netPay: 1500 },
  ],
});

describe('employee profile', () => {
  const opts = { includePay: false, scorecards: [card('2026-Q4', 92), card('2026-Q3', 88)], manager: { id: 'E9', name: 'Boss', role: 'Head' }, today: '2026-12-22' };

  it('returns null for an unknown employee', () => {
    expect(buildEmployeeProfile('NOPE', tables(), opts)).toBeNull();
  });

  it('summarises KPIs, review, attendance and leave from existing tables', () => {
    const p = buildEmployeeProfile('E1', tables(), opts)!;
    expect(p.kpi.score).toBe(92);
    expect(p.kpi.trend.map(t => t.period)).toEqual(['2026-Q3', '2026-Q4']);
    expect(p.review?.rating).toBe('Excellent');
    expect(p.review?.targetsAchieved).toBe(14);
    expect(p.attendance).toMatchObject({ present: 1, late: 1, absent: 1, overtimeHours: 1.5, rate: 67 });
    expect(p.leave.buckets.find(b => b.key === 'annual')).toMatchObject({ total: 30, left: 18 });
    expect(p.leave.buckets.some(b => b.key === 'emergency')).toBe(false);
    expect(p.leave.next).toMatchObject({ from: '2027-01-05', days: 5 });
    expect(p.manager?.name).toBe('Boss');
    expect(p.tenure).toBe('3 yrs 4 mo');
  });

  it('lists active documents nearest expiry first and counts those due soon', () => {
    const p = buildEmployeeProfile('E1', tables(), opts)!;
    expect(p.documents.items.map(d => d.name)).toEqual(['Emirates ID', 'Passport']);
    expect(p.documents.expiringSoon).toBe(1);
    expect(p.documents.items[0].daysLeft).toBe(24);
  });

  it('matches assets by holder name or id, and lists open requests', () => {
    const p = buildEmployeeProfile('E1', tables(), opts)!;
    expect(p.assets.map(a => a.id).sort()).toEqual(['A1', 'A2']);
    expect(p.requests).toEqual([{ kind: 'Leave', type: 'Sick Leave', status: 'Pending', date: '2026-12-20' }]);
  });

  it('hides pay unless allowed, and shows the newest payroll when allowed', () => {
    expect(buildEmployeeProfile('E1', tables(), opts)!.pay).toBeNull();
    const p = buildEmployeeProfile('E1', tables(), { ...opts, includePay: true })!;
    expect(p.pay).toMatchObject({ period: 'Nov 2026', allowances: 600 });
  });

  it('never passes on a photo that is not an image data URL', () => {
    expect(buildEmployeeProfile('E1', tables(), opts)!.employee.avatar).toBe('');
    const t = tables();
    t.employees[0].avatar = 'data:image/png;base64,iVBORw0KGgo=';
    expect(buildEmployeeProfile('E1', t, opts)!.employee.avatar).toBe('data:image/png;base64,iVBORw0KGgo=');
  });

  it('works out tenure', () => {
    expect(tenureOf('2023-08-12', '2026-12-22')).toBe('3 yrs 4 mo');
    expect(tenureOf('2026-12-01', '2026-12-22')).toBe('Under a month');
    expect(tenureOf('', '2026-12-22')).toBe('');
  });
});
