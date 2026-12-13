import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import { uniqueAttendance } from '@/lib/hr-analytics';
import { expiringVisas } from '@/lib/hr-editing';

// All dates are 'YYYY-MM-DD' strings. "today" is supplied by the caller (Dubai time).
// Date math uses UTC noon so no timezone can shift the day.
const DAY = 86400000;
const utc = (d: string) => new Date(d + 'T12:00:00Z');
const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(new Date(utc(d).getTime() + n * DAY));
const diffDays = (a: string, b: string) => Math.round((utc(b).getTime() - utc(a).getTime()) / DAY);
const validDate = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}/.test(d);
const isActive = (e: Employee) => e.status === 'Active';

const isoWeek = (d: string) => {
  const t = utc(d);
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const jan1 = Date.UTC(t.getUTCFullYear(), 0, 1);
  return Math.ceil(((t.getTime() - jan1) / DAY + 1) / 7);
};

export function initials(name: string) {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
}

export function attendanceHeatmap(attendance: readonly AttendanceRecord[], today: string, weeks = 6) {
  const byDay = new Map<string, { n: number; ok: number }>();
  for (const r of uniqueAttendance(attendance)) {
    const c = byDay.get(r.date) ?? { n: 0, ok: 0 };
    c.n++;
    if (r.status === 'Present' || r.status === 'Late' || r.status === 'Half Day') c.ok++;
    byDay.set(r.date, c);
  }
  const sunday = addDays(today, -utc(today).getUTCDay());
  let hasData = false;
  const out = Array.from({ length: weeks }, (_, i) => {
    const start = addDays(sunday, -7 * (weeks - 1 - i));
    const days = Array.from({ length: 5 }, (_, k) => {
      const date = addDays(start, k);
      const c = date <= today ? byDay.get(date) : undefined;
      if (c) hasData = true;
      return { date, pct: c ? Math.round((c.ok / c.n) * 100) : null };
    });
    return { label: 'W' + String(isoWeek(addDays(start, 4))).padStart(2, '0'), days };
  });
  return { weeks: out, hasData };
}

export function headcountByMonth(employees: readonly Employee[], today: string, months = 12) {
  const [y, m] = today.slice(0, 7).split('-').map(Number);
  const active = employees.filter(isActive).filter(e => validDate(e.join));
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    const month = iso(d).slice(0, 7);
    const end = iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
    return { month, count: active.filter(e => e.join.slice(0, 10) <= end).length };
  });
}

export function workforceByDepartment(employees: readonly Employee[], top = 6) {
  const counts = new Map<string, number>();
  for (const e of employees.filter(isActive)) {
    const k = e.dept || 'Unassigned';
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const rows = [...counts].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const head = rows.slice(0, top);
  const rest = rows.slice(top).reduce((n, r) => n + r.count, 0);
  return rest ? [...head, { label: 'Other', count: rest }] : head;
}

export function leaveTakenByType(leaves: readonly LeaveRequest[], today: string) {
  const year = today.slice(0, 4);
  const sums = new Map<string, number>();
  for (const l of leaves) {
    if (l.status !== 'Approved' || !validDate(l.from) || l.from.slice(0, 4) !== year) continue;
    sums.set(l.type, (sums.get(l.type) ?? 0) + (Number(l.days) || 0));
  }
  return [...sums].map(([type, days]) => ({ type, days })).sort((a, b) => b.days - a.days || a.type.localeCompare(b.type));
}

export function onLeaveToday(leaves: readonly LeaveRequest[], today: string) {
  return leaves.filter(l => l.status === 'Approved' && validDate(l.from) && validDate(l.to) && l.from.slice(0, 10) <= today && today <= l.to.slice(0, 10));
}

export type HrDocument = { type: string; expiryDate: string; empName?: string; empId?: string; employeeName?: string };
export type Deadline = { date: string; title: string; who: string; daysLeft: number; kind: 'probation' | 'leave' | 'visa' };

export function upcomingDeadlines(
  { employees, leaves, documents }: { employees: readonly Employee[]; leaves: readonly LeaveRequest[]; documents: readonly HrDocument[] },
  today: string, days = 14,
): Deadline[] {
  const end = addDays(today, days);
  const inWindow = (d?: string) => validDate(d) && d!.slice(0, 10) >= today && d!.slice(0, 10) <= end;
  const nameOf = new Map(employees.map(e => [e.id, e.name]));
  const out: Deadline[] = [];
  for (const e of employees) {
    if (isActive(e) && inWindow(e.probationEnd)) out.push({ date: e.probationEnd!.slice(0, 10), title: 'Probation ends', who: e.name, daysLeft: diffDays(today, e.probationEnd!.slice(0, 10)), kind: 'probation' });
  }
  for (const l of leaves) {
    if (l.status === 'Approved' && inWindow(l.from)) out.push({ date: l.from.slice(0, 10), title: l.type + ' starts', who: l.empName || nameOf.get(l.empId) || '', daysLeft: diffDays(today, l.from.slice(0, 10)), kind: 'leave' });
  }
  for (const d of expiringVisas(documents.map(x => ({ ...x })), today, days)) {
    out.push({ date: d.expiryDate, title: d.type + ' expires', who: d.empName || d.employeeName || (d.empId ? nameOf.get(d.empId) : '') || '', daysLeft: diffDays(today, d.expiryDate), kind: 'visa' });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.who.localeCompare(b.who));
}

type Key = 'present' | 'late' | 'halfDay' | 'onLeave' | 'absent';
const GROUPS: { key: Key; label: string }[] = [
  { key: 'present', label: 'In office' }, { key: 'late', label: 'Late' }, { key: 'halfDay', label: 'Half day' },
  { key: 'onLeave', label: 'On leave' }, { key: 'absent', label: 'Absent' },
];

export function teamOnDuty(attendance: readonly AttendanceRecord[], leaves: readonly LeaveRequest[], employees: readonly Employee[], today: string) {
  const active = new Map(employees.filter(isActive).map(e => [e.id, e]));
  const placed = new Map<string, Key>();
  const statusKey: Record<string, Key> = { Present: 'present', Late: 'late', 'Half Day': 'halfDay', Absent: 'absent' };
  for (const r of uniqueAttendance(attendance.filter(a => a.date === today))) {
    const k = statusKey[r.status];
    if (k && active.has(r.empId)) placed.set(r.empId, k);
  }
  // Approved leave covering today outranks an Absent mark, but not a real check-in.
  for (const l of onLeaveToday(leaves, today)) {
    if (active.has(l.empId) && (!placed.has(l.empId) || placed.get(l.empId) === 'absent')) placed.set(l.empId, 'onLeave');
  }
  return GROUPS.map(g => ({
    ...g,
    people: [...placed].filter(([, k]) => k === g.key).map(([id]) => ({ id, name: active.get(id)!.name, initials: initials(active.get(id)!.name) })),
  })).filter(g => g.people.length);
}
