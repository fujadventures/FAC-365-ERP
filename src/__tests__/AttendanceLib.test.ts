import { describe, it, expect } from 'vitest';
import {
  DEFAULT_POLICY, policyFromSettings, parseHM, punchesOf, evaluateDay,
  buildDayIndex, summarizeRange, employeeSummaries, employeeHistory,
  calendarBuckets, isWorkingDay, weekStartISO, addDaysISO,
} from '@/lib/attendance';
import type {AttendanceRecord, Employee, LeaveRequest} from '@/types';

const T2026 = '2026-10-27'; // Tuesday

const emp = (id: string, name = id, dept = 'Ops', status = 'Active'): Employee =>
  ({ id, name, dept, role: 'Staff', status } as Employee);

const row = (empId: string, date: string, patch: Partial<AttendanceRecord> = {}): AttendanceRecord =>
  ({ id: `ATT-${empId}-${date}`, empId, date, checkIn: '', checkOut: '', totalHours: 0, late: 0, early: 0, overtime: 0, status: '', ...patch } as AttendanceRecord);

const leave = (empId: string, from: string, to: string): LeaveRequest =>
  ({ id: `LV-${empId}-${from}`, empId, empName: empId, dept: '', type: 'Annual Leave', from, to, days: 1, reason: '', status: 'Approved' } as LeaveRequest);

const detailFor = (idx: ReturnType<typeof buildDayIndex>, empId: string, date: string) =>
  idx.byKey.get(`${empId}|${date}`);

describe('time & date helpers', () => {
  it('parseHM rejects garbage and accepts HH:mm', () => {
    expect(parseHM('08:30')).toBe(510);
    expect(parseHM('9:5')).toBeNull();
    expect(parseHM('')).toBeNull();
    expect(parseHM('25:00')).toBeNull();
  });

  it('weekStartISO rolls back to Monday across month/year edges', () => {
    // 2026-01-01 is a Thursday ⇒ week starts 2025-12-29 (Monday).
    expect(weekStartISO('2026-01-01')).toBe('2025-12-29');
    expect(weekStartISO('2026-10-27')).toBe('2026-10-26'); // Tue.
  });

  it('isWorkingDay respects weekend policy and holidays', () => {
    const policy: typeof DEFAULT_POLICY = { ...DEFAULT_POLICY, holidays: ['2026-12-01'] };
    expect(isWorkingDay('2026-10-27', DEFAULT_POLICY)).toBe(true);   // Tue
    expect(isWorkingDay('2026-10-31', DEFAULT_POLICY)).toBe(false);  // Sat
    expect(isWorkingDay('2026-12-01', policy)).toBe(false);          // holiday
  });
});

describe('punch evaluation', () => {
  it('single (identical) punch is pending, never a completed zero-hour day', () => {
    const p = punchesOf(row('a', '2026-10-26', { checkIn: '08:25', checkOut: '08:25' }));
    expect(p.pending).toBe(true);
    expect(p.worked).toBeNull();
  });

  it('cross-midnight shift sums minutes around 24:00', () => {
    const p = punchesOf(row('a', '2026-10-26', { checkIn: '20:00', checkOut: '04:00' }));
    expect(p.worked).toBe(480);
    expect(p.crossMidnight).toBe(true);
  });

  it('clean full day with late arrival', () => {
    const r = row('a', '2026-10-26', { checkIn: '08:41', checkOut: '16:05' });
    const idx = buildDayIndex([r], [emp('a')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const d = detailFor(idx, 'a', '2026-10-26')!;
    expect(d.status).toBe('Late');            // 08:41 > 08:15 grace
    expect(d.workedMinutes).toBe(444);        // 08:41→16:05
    expect(d.overtimeMinutes).toBe(0);        // < 480 standard
  });

  it('overtime accrues beyond the standard policy minutes', () => {
    const r = row('a', '2026-10-26', { checkIn: '08:00', checkOut: '18:00' });
    const idx = buildDayIndex([r], [emp('a')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    expect(detailFor(idx, 'a', '2026-10-26')!.overtimeMinutes).toBe(120);
  });

  it('pending check-out: single 08:25 punch on a past day', () => {
    const r = row('a', '2026-10-26', { checkIn: '08:25', checkOut: '08:25' });
    const idx = buildDayIndex([r], [emp('a')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const d = detailFor(idx, 'a', '2026-10-26')!;
    expect(d.status).toBe('Pending Check-out');
    expect(d.missingPunchAlert).toBe(true);
    expect(d.workedMinutes).toBe(0);          // completed working hours NOT invented
  });
});

describe('absence discipline', () => {
  const full = (from: string, to: string) => ({ today: T2026, currentMinute: 600, scanRange: { from, to } });

  it('today before day end: no punch ⇒ No Record Yet, NOT Absent', () => {
    const idx = buildDayIndex([], [emp('a')], [], DEFAULT_POLICY, full('2026-10-26', T2026)); // 10:00 < 16:30
    expect(detailFor(idx, 'a', T2026)!.status).toBe('No Record Yet');
  });

  it('today after day end: no punch is Absent', () => {
    const idx = buildDayIndex([], [emp('a')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 17 * 60 + 1, scanRange: { from: '2026-10-26', to: T2026 } }); // past 16:30
    expect(detailFor(idx, 'a', T2026)!.status).toBe('Absent');
  });

  it('past date with no punches ⇒ Absent', () => {
    const idx = buildDayIndex([], [emp('a')], [], DEFAULT_POLICY, full('2026-10-26', T2026));
    expect(detailFor(idx, 'a', '2026-10-26')!.status).toBe('Absent');
  });

  it('approved leave covers the date and excludes it from expected', () => {
    const idx = buildDayIndex([], [emp('a')], [leave('a', '2026-10-26', '2026-10-27')], DEFAULT_POLICY, full('2026-10-26', T2026));
    const d = detailFor(idx, 'a', '2026-10-26')!;
    expect(d.status).toBe('On Leave');
    expect(d.displayStatus).toContain('Annual Leave');
    const s = summarizeRange(idx, DEFAULT_POLICY, '2026-10-26', '2026-10-26');
    expect(s.leaveEmployeeDays).toBe(1);
    expect(s.expectedEmployeeDays).toBe(0);
  });

  it('inactive employees are never evaluated', () => {
    const idx = buildDayIndex([row('x', '2026-10-26', { checkIn: '08:00', checkOut: '16:00' })], [emp('x', 'x', 'Ops', 'Inactive')], [], DEFAULT_POLICY, full('2026-10-26', T2026));
    expect(detailFor(idx, 'x', '2026-10-26')).toBeUndefined();
  });

  it('weekend punch still counts worked minutes but the day is not expected', () => {
    const r = row('a', '2026-10-31', { checkIn: '09:00', checkOut: '15:00' }); // Saturday
    const idx = buildDayIndex([r], [emp('a')], [], DEFAULT_POLICY, { ...full('2026-10-31', '2026-10-31') });
    const d = detailFor(idx, 'a', '2026-10-31')!;
    expect(d.status).toBe('Weekly Off');
    expect(d.workedMinutes).toBe(360);
    expect(d.expected).toBe(false);
  });
});

describe('duplication discipline', () => {
  it('duplicate punch rows for the same employee-day collapse to the best row', () => {
    const r1 = row('a', '2026-10-26', { checkIn: '08:00', checkOut: '12:00' });
    const r2 = row('a', '2026-10-26', { checkIn: '08:10', checkOut: '17:00' }); // more data
    const idx = buildDayIndex([r1, r2, r2], [emp('a')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const d = detailFor(idx, 'a', '2026-10-26')!;
    expect(d.checkIn).toBe('08:10');
    const s = summarizeRange(idx, DEFAULT_POLICY, '2026-10-26', '2026-10-26');
    expect(s.workMinutes).toBe(530);         // counted once, not 3×
    expect(s.presentEmployeeDays).toBe(1);   // employee-days, not row count
  });
});

describe('range correctness', () => {
  it('daily totals agree with the underlying rows', () => {
    const rows = [
      row('a', '2026-10-26', { checkIn: '08:00', checkOut: '16:00' }),
      row('b', '2026-10-26', { checkIn: '08:40', checkOut: '16:00' }),
      row('c', '2026-10-26', { checkIn: '08:00', checkOut: '16:00' }),
      row('d', '2026-10-26', { checkIn: '08:00', checkOut: '12:00' }),   // half day
      row('e', '2026-10-26', { checkIn: '08:25', checkOut: '08:25' }),   // pending
      row('e', '2026-10-27', { checkIn: '08:00', checkOut: '16:30' }),   // outside range
    ];
    const idx = buildDayIndex(rows, [emp('a'), emp('b'), emp('c'), emp('d'), emp('e')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const s = summarizeRange(idx, DEFAULT_POLICY, '2026-10-26', '2026-10-26');
    expect(s.presentEmployeeDays).toBe(2);
    expect(s.lateEmployeeDays).toBe(1);
    expect(s.halfDayEmployeeDays).toBe(1);
    expect(s.pendingEmployeeDays).toBe(1);
    expect(s.absentEmployeeDays).toBe(0);
    expect(s.uniqueEmployees).toBe(5);
    expect(s.workMinutes).toBe(480 + 440 + 480 + 240 + 0);
    expect(s.missingCheckouts).toBe(1);
  });

  it('year boundary: December 2026 and January 2027 stay separate', () => {
    const rows = [
      row('a', '2026-12-31', { checkIn: '08:00', checkOut: '16:00' }),
      row('a', '2027-01-01', { checkIn: '08:00', checkOut: '16:00' }),
    ];
    const idx = buildDayIndex(rows, [emp('a')], [], DEFAULT_POLICY, { today: '2027-06-01', currentMinute: 600 });
    const dec = summarizeRange(idx, DEFAULT_POLICY, '2026-12-01', '2026-12-31');
    const jan = summarizeRange(idx, DEFAULT_POLICY, '2027-01-01', '2027-01-31');
    expect(dec.presentEmployeeDays).toBe(1);
    expect(jan.presentEmployeeDays).toBe(1);
    const whole = summarizeRange(idx, DEFAULT_POLICY, '2027-01-01', '2026-12-31'); // inverted → empty
    expect(whole.presentEmployeeDays).toBe(0);
  });

  it('employee monthly summary: employee-days ≠ unique employees', () => {
    // One employee working 3 days is 3 employee-days and 1 unique employee.
    const rows = ['2026-10-26', '2026-10-27'].map(d => row('a', d, { checkIn: '08:00', checkOut: '16:00' }));
    rows.push(row('b', '2026-10-26', { checkIn: '08:00', checkOut: '16:00' }));
    const idx = buildDayIndex(rows, [emp('a'), emp('b')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const list = employeeSummaries(idx, '2026-10-26', '2026-10-27');
    expect(list.length).toBe(2);
    const a = list.find(x => x.empId === 'a')!;
    expect(a.presentDays).toBe(2);
    const s = summarizeRange(idx, DEFAULT_POLICY, '2026-10-26', '2026-10-27');
    expect(s.presentEmployeeDays + s.pendingEmployeeDays).toBe(3); // 3 employee-days
    expect(s.uniqueEmployees).toBe(2);                            // 2 unique employees
  });

  it('employee history returns only the requested employee in order', () => {
    const rows = [
      row('a', '2026-10-26', { checkIn: '08:00', checkOut: '16:00' }),
      row('a', '2026-10-27', { checkIn: '08:30', checkOut: '16:00' }),
      row('a', '2026-10-28', { checkIn: '09:00', checkOut: '16:00' }),
      row('b', '2026-10-26', { checkIn: '08:00', checkOut: '16:00' }),
    ];
    const idx = buildDayIndex(rows, [emp('a'), emp('b')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const hist = employeeHistory(idx, 'a', '2026-10-01', '2026-10-31');
    expect(hist.map(h => h.date)).toEqual(['2026-10-26', '2026-10-27', '2026-10-28']);
  });

  it('calendar buckets match the summaries for the same dates', () => {
    const rows = [row('a', '2026-10-26', { checkIn: '09:00', checkOut: '17:00' })];
    const idx = buildDayIndex(rows, [emp('a')], [], DEFAULT_POLICY, { today: T2026, currentMinute: 600 });
    const cal = calendarBuckets(idx, DEFAULT_POLICY, '2026-10-26', '2026-10-26');
    expect(cal.length).toBe(1);
    expect(cal[0].summary.lateEmployeeDays).toBe(1);
    expect(cal[0].details[0].empId).toBe('a');
  });
});

describe('policy from settings', () => {
  it('applies configured overrides end to end', () => {
    const policy = policyFromSettings({
      attendWorkStart: '09:00', attendWorkEnd: '17:00', attendGraceMinutes: '0',
      attendStandardMinutes: '480', attendHalfDayMinutes: '240',
    });
    const r = row('a', '2026-10-26', { checkIn: '09:10', checkOut: '17:00' });
    const idx = buildDayIndex([r], [emp('a')], [], policy, { today: T2026, currentMinute: 600 });
    expect(detailFor(idx, 'a', '2026-10-26')!.late).toBe(true); // grace 0
  });
});
