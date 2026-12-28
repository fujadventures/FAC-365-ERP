import type { Employee, AttendanceRecord, LeaveRequest } from '@/types';

/**
 * Enterprise attendance calculation engine (shared by Daily, Weekly, Monthly,
 * Yearly and Calendar views so every number agrees with every other number).
 *
 * Principles:
 *  - Everything is derived from real stored records (punches, employees,
 *    approved leave, policy settings). No fabricated statistics.
 *  - Working hours are only computed when the punch pair is valid; identical
 *    check-in/check-out (a single punch) is a Pending Check-out / missing
 *    punch, never a completed zero-hour day.
 *  - An employee is only reported Absent once their scheduled workday has
 *    ended (workEnd + buffer); before that they are "No Record Yet".
 *  - Approved leave, public holidays and weekends are excluded from the
 *    expected-workday denominator of the attendance percentage.
 *  - Policy values come from erp_settings (attend* keys) with these defaults.
 */

export interface AttendancePolicy {
  workStart: string;           // official start time 'HH:mm'
  workEnd: string;             // official end time 'HH:mm'
  graceMinutes: number;        // late grace window
  weekendDays: string;         // e.g. 'Sat,Sun'
  halfDayMinutes: number;      // worked below this ⇒ Half Day
  standardMinutes: number;     // overtime accrues beyond this
  holidays: string[];          // public holidays 'YYYY-MM-DD'
  absentAfterMinutes: number;  // buffer after workEnd before Absent applies
}

export const DEFAULT_POLICY: AttendancePolicy = {
  workStart: '08:00',
  workEnd: '16:00',
  graceMinutes: 15,
  weekendDays: 'Sat,Sun',
  halfDayMinutes: 240,
  standardMinutes: 480,
  holidays: [],
  absentAfterMinutes: 30,
};

/** Policy sourced from the erp_settings attend* keys (see settings-store). */
export function policyFromSettings(map: Record<string, string> | null | undefined): AttendancePolicy {
  const s = map || {};
  const num = (k: string, d: number) => {
    const v = Number(s[k]);
    return Number.isFinite(v) && v >= 0 ? v : d;
  };
  return {
    workStart: s.attendWorkStart || DEFAULT_POLICY.workStart,
    workEnd: s.attendWorkEnd || DEFAULT_POLICY.workEnd,
    graceMinutes: num('attendGraceMinutes', DEFAULT_POLICY.graceMinutes),
    weekendDays: s.attendWeekendDays || DEFAULT_POLICY.weekendDays,
    halfDayMinutes: num('attendHalfDayMinutes', DEFAULT_POLICY.halfDayMinutes),
    standardMinutes: num('attendStandardMinutes', DEFAULT_POLICY.standardMinutes),
    holidays: (s.attendPublicHolidays || '').split(/[,;\s]+/).filter(Boolean),
    absentAfterMinutes: num('attendAbsentAfterMinutes', DEFAULT_POLICY.absentAfterMinutes),
  };
}

/* ───────────────────────── time & date helpers ───────────────────────── */

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseHM(s: string | undefined | null): number | null {
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(String(s).trim());
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  if (h > 24 || mm > 59) return null;
  return h * 60 + mm;
}

const p2 = (n: number): string => String(n).padStart(2, '0');
export const hm = (mins: number): string => `${p2(Math.floor(mins / 60) % 24)}:${p2(mins % 60)}`;
export const hours = (mins: number): number => Math.round((mins / 60) * 10) / 10;

/** Today by the office clock; the UTC date is still yesterday until 04:00 in the UAE. */
export function todayISO(): string {
  return isoDate(new Date());
}

/** Local calendar date (no UTC drift for office-bound reporting). */
export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

export function addDaysISO(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return isoDate(d);
}

/** Monday-based week start for any ISO date. */
export function weekStartISO(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  const dow = (d.getDay() + 6) % 7; // Mon = 0 … Sun = 6
  d.setDate(d.getDate() - dow);
  return isoDate(d);
}

export function isWeekend(iso: string, policy: AttendancePolicy): boolean {
  const day = DAYS[new Date(iso + 'T00:00:00').getDay()];
  return (policy.weekendDays || '').split(',').map(x => x.trim()).includes(day);
}

export function isHoliday(iso: string, policy: AttendancePolicy): boolean {
  return policy.holidays.includes(iso);
}

export function isWorkingDay(iso: string, policy: AttendancePolicy): boolean {
  return !isWeekend(iso, policy) && !isHoliday(iso, policy);
}

/** Current minute-of-day (office-local) — used for "absent only after day end". */
export function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/* ───────────────────────── row normalisation ───────────────────────── */

export interface AttendanceRowLike {
  id?: string;
  empId: string;
  date: string;
  checkIn?: string;
  checkOut?: string;
  totalHours?: number | string;
  late?: boolean | number;
  early?: boolean | number;
  overtime?: number | string;
  status?: string;
  source?: string;
}

/**
 * Punch evaluation for one employee-day.
 * minutes === null ⇒ the punch pair is not usable (pending/missing).
 */
export interface Punches {
  hasPunches: boolean;
  checkIn: string;        // '' when absent
  checkOut: string;       // '' when absent
  worked: number | null;  // valid minutes or null
  pending: boolean;       // check-in without a (differing) check-out
  crossMidnight: boolean;
}

export function punchesOf(row: AttendanceRowLike | undefined): Punches {
  if (!row || (!row.checkIn && !row.checkOut)) {
    return { hasPunches: false, checkIn: '', checkOut: '', worked: null, pending: false, crossMidnight: false };
  }
  const inM = parseHM(row.checkIn);
  const outM = parseHM(row.checkOut);
  if (inM !== null && outM !== null && outM > inM) {
    return { hasPunches: true, checkIn: hm(inM), checkOut: hm(outM), worked: outM - inM, pending: false, crossMidnight: false };
  }
  if (inM !== null && outM !== null && outM < inM) {
    // Overnight shift: check-out rolls past midnight.
    return { hasPunches: true, checkIn: hm(inM), checkOut: hm(outM), worked: (24 * 60 - inM) + outM, pending: false, crossMidnight: true };
  }
  // Identical in/out or identical/missing-out: pending.
  const single = inM !== null ? hm(inM) : hm(outM as number);
  return { hasPunches: true, checkIn: single, checkOut: single, worked: null, pending: true, crossMidnight: false };
}

/* ───────────────────────── effective day status ───────────────────────── */

export type EffectiveStatus =
  | 'Present' | 'Late' | 'Half Day' | 'Absent'
  | 'Pending Check-out' | 'On Leave'
  | 'Public Holiday' | 'Weekly Off' | 'No Record Yet';

export interface DayDetail {
  empId: string;
  name: string;
  dept: string;
  designation: string;
  date: string;
  recordId: string;
  source: string;
  checkIn: string;
  checkOut: string;
  workedMinutes: number;   // 0 when the punch pair is not usable
  overtimeMinutes: number;
  late: boolean;
  early: boolean;
  status: EffectiveStatus;
  pendingCheckout: boolean;   // single/identical punch
  missingPunchAlert: boolean; // day ended and still pending
  crossMidnight: boolean;     // check-out rolled past midnight
  expected: boolean;          // scheduled to work this day
  displayStatus: string;      // what the tables show
}

/**
 * Employees on APPROVED leave covering `date` (other statuses are pending
 * workflows and never silently become "On Leave").
 */
function leaveCovering(leaves: LeaveRequest[], empId: string, date: string): LeaveRequest | null {
  for (const l of leaves) {
    if (l.empId !== empId) continue;
    if (String(l.status || '') !== 'Approved') continue;
    if (!l.from || !l.to) continue;
    if (date >= l.from && date <= l.to) return l;
  }
  return null;
}

function isEmpActive(emp: Employee): boolean {
  return String(emp.status || 'Active') !== 'Inactive';
}

export function evaluateDay(
  emp: Employee,
  date: string,
  row: AttendanceRowLike | undefined,
  policy: AttendancePolicy,
  leaves: LeaveRequest[],
  today: string,
  currentMinute: number,
): DayDetail {
  const p = punchesOf(row); // punches are evaluated regardless of the day type
  const detail: DayDetail = {
    empId: emp.id, name: emp.name || emp.id, dept: String(emp.dept || ''),
    designation: String(emp.role || ''), date,
    recordId: row?.id || '', source: String(row?.source || ''),
    checkIn: p.checkIn, checkOut: p.checkOut, workedMinutes: 0, overtimeMinutes: 0,
    late: false, early: false, status: 'No Record Yet', pendingCheckout: false,
    missingPunchAlert: false, crossMidnight: p.crossMidnight, expected: false, displayStatus: '',
  };
  if (p.worked !== null) {
    detail.workedMinutes = p.worked;
    detail.overtimeMinutes = Math.max(0, p.worked - policy.standardMinutes, overtimeRecorded(row));
  }
  if (!isEmpActive(emp)) { detail.displayStatus = '—'; return detail; }

  const holiday = isHoliday(date, policy);
  const weekend = isWeekend(date, policy);
  const leave = leaveCovering(leaves, emp.id, date);
  const workingDay = !holiday && !weekend && !leave;
  detail.expected = workingDay;

  if (holiday) {
    detail.status = 'Public Holiday';
    detail.displayStatus = detail.workedMinutes > 0 ? 'Public Holiday · Worked' : 'Public Holiday';
    return detail;
  }
  if (weekend) {
    detail.status = 'Weekly Off';
    detail.displayStatus = detail.workedMinutes > 0 ? 'Weekly Off · Worked' : 'Weekly Off';
    return detail;
  }
  if (leave) {
    detail.status = detail.workedMinutes > 0 ? 'On Leave' : 'On Leave';
    detail.displayStatus = `On Leave · ${leave.type}`;
    return detail;
  }

  const dayEnded = date < today || (date === today && currentMinute >= parseHM(policy.workEnd)! + policy.absentAfterMinutes);

  /* HR's own correction (it carries a reason in the audit trail) beats what the punches suggest. */
  const manual = row?.source === 'manual' ? row.status : '';
  if (manual === 'Absent' || manual === 'Half Day' || (!p.hasPunches && (manual === 'Present' || manual === 'Late'))) {
    detail.status = detail.displayStatus = manual;
    detail.late = manual === 'Late';
    if (manual === 'Absent') { detail.workedMinutes = 0; detail.overtimeMinutes = 0; }
    return detail;
  }

  if (!p.hasPunches) {
    if (!dayEnded) { detail.status = 'No Record Yet'; detail.displayStatus = 'No Record Yet'; }
    else { detail.status = 'Absent'; detail.displayStatus = 'Absent'; }
    return detail;
  }

  const workStartM = parseHM(policy.workStart) as number;
  const workedEndM = parseHM(policy.workEnd) as number;

  if (p.pending) {
    detail.status = 'Pending Check-out';
    detail.displayStatus = 'Pending Check-out';
    detail.pendingCheckout = true;
    detail.missingPunchAlert = dayEnded; // day over, still no departure punch
    // Keep the single punch time as the check-in record.
    return detail;
  }

  const lateThreshold = workStartM + policy.graceMinutes;
  detail.late = p.worked !== null && parseHM(p.checkIn)! > lateThreshold;
  // Early departure: left at least 15 min before the official end.
  detail.early = parseHM(p.checkOut)! < workedEndM - 15;

  if (detail.workedMinutes > policy.halfDayMinutes) {
    detail.status = detail.late ? 'Late' : 'Present';
    detail.displayStatus = detail.status;
  } else {
    detail.status = 'Half Day';
    detail.displayStatus = 'Half Day';
  }
  return detail;
}

/** Explicitly recorded overtime (approved value), normalised to minutes. */
function overtimeRecorded(row: AttendanceRowLike | undefined): number {
  const o = Number(row?.overtime) || 0;
  if (o <= 0) return 0;
  return o <= 24 ? o * 60 : o; // ≤24 looks like hours, larger values are minutes
}

/* ───────────────────────── dataset indexes ───────────────────────── */

export interface DayIndex {
  byKey: Map<string, DayDetail>;        // `${empId}|${date}` → detail
  byDate: Map<string, DayDetail[]>;     // date → details (all employees)
  employees: Employee[];                // active only, name-sorted
}

/** Dedupe policy: one evaluation per (empId, date); best row wins. */
export function pickRow(rows: AttendanceRowLike[]): AttendanceRowLike | undefined {
  if (!rows.length) return undefined;
  if (rows.length === 1) return rows[0];
  // More valid punch data wins; same completeness ⇒ the longer worked span.
  const score = (r: AttendanceRowLike): number => {
    const p = punchesOf(r);
    let s = (r.checkIn ? 2 : 0) + (r.checkOut && r.checkOut !== r.checkIn ? 2 : 0);
    if (p.worked !== null) s += p.worked / 10000;
    return s;
  };
  return [...rows].sort((a, b) => score(b) - score(a))[0];
}

export interface DayIndexOptions {
  today?: string;
  currentMinute?: number;
  /** Generate calendar-day entries for every active employee across this
   *  range (≤ 366 days) so absences/holidays appear even without punches. */
  scanRange?: { from: string; to: string };
}

export function buildDayIndex(
  rows: AttendanceRowLike[],
  employees: Employee[],
  leaves: LeaveRequest[],
  policy: AttendancePolicy,
  opts: DayIndexOptions = {},
): DayIndex {
  const today = opts.today || todayISO();
  const minute = opts.currentMinute ?? nowMinutes();
  const active = employees.filter(isEmpActive).sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  const rowsByEmpDate = new Map<string, AttendanceRowLike[]>();
  for (const r of rows) {
    if (!r.empId || !r.date) continue;
    if (opts.scanRange && (r.date < opts.scanRange.from || r.date > opts.scanRange.to)) continue;
    const k = `${r.empId}|${r.date}`;
    const arr = rowsByEmpDate.get(k) || [];
    arr.push(r);
    rowsByEmpDate.set(k, arr);
  }

  const byKey = new Map<string, DayDetail>();
  const byDate = new Map<string, DayDetail[]>();
  const push = (emp: Employee, date: string, rowForDay?: AttendanceRowLike): void => {
    const d = evaluateDay(emp, date, rowForDay, policy, leaves, today, minute);
    byKey.set(`${emp.id}|${date}`, d);
    const arr = byDate.get(date) || [];
    arr.push(d);
    byDate.set(date, arr);
  };

  if (opts.scanRange) {
    // All calendar days (missing-punch and absent discipline on every date).
    let n = 0;
    for (let date = opts.scanRange.from; date <= opts.scanRange.to && n < 400; date = addDaysISO(date, 1), n++) {
      for (const emp of active) {
        push(emp, date, pickRow(rowsByEmpDate.get(`${emp.id}|${date}`) || []));
      }
    }
  } else {
    for (const emp of active) {
      const dates = new Set<string>();
      for (const k of rowsByEmpDate.keys()) {
        if (k.startsWith(`${emp.id}|`)) dates.add(k.split('|')[1]);
      }
      for (const l of leaves) {
        if (l.empId !== emp.id || String(l.status) !== 'Approved') continue;
        let d = l.from; const end = l.to;
        while (d && end && d <= end && dates.size < 400) { dates.add(d); d = addDaysISO(d, 1); }
      }
      for (const date of dates) {
        push(emp, date, pickRow(rowsByEmpDate.get(`${emp.id}|${date}`) || []));
      }
    }
  }
  return { byKey, byDate, employees: active };
}

/* ───────────────────────── range summarisation ───────────────────────── */

export interface RangeSummary {
  from: string;
  to: string;
  presentEmployeeDays: number;
  lateEmployeeDays: number;
  absentEmployeeDays: number;
  halfDayEmployeeDays: number;
  leaveEmployeeDays: number;
  pendingEmployeeDays: number;
  noRecordEmployeeDays: number;   // past/future unscheduled blanks are NOT absent
  expectedEmployeeDays: number;   // scheduled working days (incl. absent)
  workMinutes: number;            // minutes summed over valid punch pairs
  overtimeMinutes: number;
  uniqueEmployees: number;        // unique employees with any detail in range
  attendancePct: number;          // (present + late + 0.5*half) / expected
  lateArrivalsOnExpected: number;
  missingCheckouts: number;
}

export function summarizeRange(
  index: DayIndex,
  policy: AttendancePolicy,
  from: string,
  to: string,
): RangeSummary {
  const out: RangeSummary = {
    from, to,
    presentEmployeeDays: 0, lateEmployeeDays: 0, absentEmployeeDays: 0,
    halfDayEmployeeDays: 0, leaveEmployeeDays: 0, pendingEmployeeDays: 0,
    noRecordEmployeeDays: 0, expectedEmployeeDays: 0,
    workMinutes: 0, overtimeMinutes: 0, uniqueEmployees: 0,
    attendancePct: 0, lateArrivalsOnExpected: 0, missingCheckouts: 0,
  };
  const empSet = new Set<string>();
  let earned = 0;
  for (const [key, d] of index.byKey) {
    if (d.date < from || d.date > to) continue;
    empSet.add(d.empId);
    if (d.expected) out.expectedEmployeeDays++;
    if (d.pendingCheckout && d.expected) out.missingCheckouts++;
    switch (d.status) {
      case 'Present': out.presentEmployeeDays++; earned += 1; break;
      case 'Late': out.lateEmployeeDays++; earned += 1; break;
      case 'Half Day': out.halfDayEmployeeDays++; earned += 0.5; break;
      case 'Absent': out.absentEmployeeDays++; break;
      case 'On Leave': out.leaveEmployeeDays++; break;
      case 'Pending Check-out': out.pendingEmployeeDays++; break; // unknown length - no credit until punch data completes
      case 'No Record Yet': out.noRecordEmployeeDays++; break;
      default: break; // holidays / weekly off do not count as working days
    }
    out.workMinutes += d.workedMinutes;
    out.overtimeMinutes += d.overtimeMinutes;
    if (d.expected && d.late) out.lateArrivalsOnExpected++;
  }
  out.uniqueEmployees = empSet.size;
  out.attendancePct = out.expectedEmployeeDays > 0 ? Math.round((earned / out.expectedEmployeeDays) * 1000) / 10 : 0;
  return out;
}

/* ───────────────────────── per-employee summaries ───────────────────────── */

export interface EmployeeRangeSummary {
  empId: string;
  name: string;
  dept: string;
  designation: string;
  expectedDays: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  halfDays: number;
  leaveDays: number;
  pendingCheckouts: number;
  totalHours: number;        // decimal hours
  overtimeHours: number;
  attendancePct: number;
}

export function employeeSummaries(
  index: DayIndex,
  from: string,
  to: string,
): EmployeeRangeSummary[] {
  const map = new Map<string, EmployeeRangeSummary>();
  for (const [, d] of index.byKey) {
    if (d.date < from || d.date > to) continue;
    if (!map.has(d.empId)) {
      map.set(d.empId, {
        empId: d.empId, name: d.name, dept: d.dept, designation: d.designation,
        expectedDays: 0, presentDays: 0, lateDays: 0, absentDays: 0, halfDays: 0,
        leaveDays: 0, pendingCheckouts: 0, totalHours: 0, overtimeHours: 0, attendancePct: 0,
      });
    }
    const s = map.get(d.empId) as EmployeeRangeSummary;
    if (d.expected) s.expectedDays++;
    switch (d.status) {
      case 'Present': s.presentDays++; break;
      case 'Late': s.lateDays++; break;
      case 'Half Day': s.halfDays++; break;
      case 'Absent': s.absentDays++; break;
      case 'On Leave': s.leaveDays++; break;
      case 'Pending Check-out': s.pendingCheckouts++; break;
      default: break;
    }
    s.totalHours += d.workedMinutes / 60;
    s.overtimeHours += d.overtimeMinutes / 60;
  }
  const list = [...map.values()];
  for (const s of list) {
    s.totalHours = Math.round(s.totalHours * 10) / 10;
    s.overtimeHours = Math.round(s.overtimeHours * 10) / 10;
    const earned = s.presentDays + s.lateDays + s.halfDays * 0.5 + s.pendingCheckouts * 0.5;
    s.attendancePct = s.expectedDays > 0 ? Math.round((earned / s.expectedDays) * 1000) / 10 : 0;
  }
  return list.sort((a, b) => a.name.localeCompare(b.name));
}

/** Explicit employee-day series used for drill-down (employee full history). */
export function employeeHistory(
  index: DayIndex,
  empId: string,
  from: string,
  to: string,
): DayDetail[] {
  const out: DayDetail[] = [];
  for (const [key, d] of index.byKey) {
    if (d.empId !== empId) continue;
    if (d.date >= from && d.date <= to) out.push(d);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/* ───────────────────────── calendar helpers ───────────────────────── */

export interface DayBucket {
  date: string;
  dow: string;
  inMonth: boolean;
  summary: RangeSummary;
  details: DayDetail[];
}

export function calendarBuckets(
  index: DayIndex,
  policy: AttendancePolicy,
  from: string,
  to: string,
): DayBucket[] {
  const buckets: DayBucket[] = [];
  for (let d = from; d <= to; d = addDaysISO(d, 1)) {
    const details = (index.byDate.get(d) || [])
      .filter(x => x.status !== 'Public Holiday' && x.status !== 'Weekly Off');
    const s: RangeSummary = {
      from: d, to: d,
      presentEmployeeDays: 0, lateEmployeeDays: 0, absentEmployeeDays: 0,
      halfDayEmployeeDays: 0, leaveEmployeeDays: 0, pendingEmployeeDays: 0,
      noRecordEmployeeDays: 0, expectedEmployeeDays: 0,
      workMinutes: 0, overtimeMinutes: 0, uniqueEmployees: 0, attendancePct: 0,
      lateArrivalsOnExpected: 0, missingCheckouts: 0,
    };
    let earned = 0;
    for (const x of details) {
      if (x.expected) s.expectedEmployeeDays++;
      switch (x.status) {
        case 'Present': s.presentEmployeeDays++; earned += 1; break;
        case 'Late': s.lateEmployeeDays++; earned += 1; break;
        case 'Half Day': s.halfDayEmployeeDays++; earned += 0.5; break;
        case 'Absent': s.absentEmployeeDays++; break;
        case 'On Leave': s.leaveEmployeeDays++; break;
        case 'Pending Check-out': s.pendingEmployeeDays++; earned += 0.5; break;
        default: break;
      }
      s.workMinutes += x.workedMinutes;
      s.overtimeMinutes += x.overtimeMinutes;
      if (x.late) s.lateArrivalsOnExpected++;
      if (x.pendingCheckout && x.expected) s.missingCheckouts++;
    }
    s.uniqueEmployees = details.length;
    s.attendancePct = s.expectedEmployeeDays ? Math.round((earned / s.expectedEmployeeDays) * 1000) / 10 : 0;
    buckets.push({
      date: d,
      dow: DAYS[new Date(d + 'T00:00:00').getDay()],
      inMonth: true,
      summary: s,
      details,
    });
  }
  return buckets;
}

/* ───────────────────────── exportable exact rows ───────────────────────── */

export function detailRows(details: DayDetail[]): Record<string, string | number>[] {
  return details.map(d => ({
    Date: d.date,
    'Employee ID': d.empId,
    Employee: d.name,
    Department: d.dept,
    Designation: d.designation,
    'Check In': d.checkIn || '—',
    'Check Out': d.checkOut || '—',
    'Worked (h)': (d.workedMinutes / 60).toFixed(1),
    'Overtime (h)': (d.overtimeMinutes / 60).toFixed(1),
    Status: d.displayStatus,
    'Missing Punch': d.pendingCheckout ? 'Yes' : '',
  }));
}

export function summaryRows(list: EmployeeRangeSummary[], periodLabel: string): Record<string, string | number>[] {
  return list.map(s => ({
    Period: periodLabel,
    'Employee ID': s.empId,
    Employee: s.name,
    Department: s.dept,
    'Expected Days': s.expectedDays,
    'Present Days': s.presentDays,
    'Late Days': s.lateDays,
    'Absent Days': s.absentDays,
    'Half Days': s.halfDays,
    'Leave Days': s.leaveDays,
    'Pending Checkout': s.pendingCheckouts,
    'Worked Hours': s.totalHours,
    'Overtime Hours': s.overtimeHours,
    'Attendance %': s.attendancePct,
  }));
}
