'use client';
import { useEffect, useMemo, useState } from 'react';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2 from '@/components/proto-v2/PageV2';
import Icon from '@/components/proto-v2/icons';
import type { PageConfig, Tone } from '@/components/proto-v2/types';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import { apiFetch } from '@/lib/api-client';
import {
  addDaysISO, buildDayIndex, employeeSummaries, evaluateDay, hours, isoDate, nowMinutes, policyFromSettings, summarizeRange, todayISO, weekStartISO,
  type AttendancePolicy, type DayDetail, type DayIndex, type EmployeeRangeSummary, type RangeSummary,
} from '@/lib/attendance';
import { Bars, dayText, MonthView, Panel } from '../projects/shared';
import TabTable from './TabTable';

/** What the correction form opens with. */
export interface AttendanceDraft { empId: string; date: string; checkIn: string; checkOut: string; recorded: boolean }

/** An attendance row holds only the employee's number; the name comes from the register, the day's result from the shared engine. */
type Row = AttendanceRecord & { person?: Employee; day?: DayDetail };
const TONE: Record<string, Tone> = { Present: 'ok', Late: 'at', Absent: 'cr', 'On Leave': 'in', 'Half Day': 'at', 'Pending Check-out': 'at', 'No Record Yet': 'nu', 'Public Holiday': 'nu', 'Weekly Off': 'nu' };
const span = (n: number) => (Number(n) > 0 ? `${Number(n)} h` : '—');
const NONE = 'No attendance is recorded for this period.';

type Period = 'week' | 'month' | 'year';
const monthEnd = (iso: string) => addDaysISO(`${addDaysISO(`${iso.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);
const bounds = (period: Period, at: string): [string, string] => period === 'week' ? [weekStartISO(at), addDaysISO(weekStartISO(at), 6)]
  : period === 'month' ? [`${at.slice(0, 7)}-01`, monthEnd(at)] : [`${at.slice(0, 4)}-01-01`, `${at.slice(0, 4)}-12-31`];
const move = (period: Period, at: string, by: 1 | -1) => { const [from, to] = bounds(period, at); return by > 0 ? addDaysISO(to, 1) : addDaysISO(from, -1); };
const periodText = (period: Period, at: string) => {
  const [from, to] = bounds(period, at);
  return period === 'week' ? `${dayText(from)} – ${dayText(to)}` : period === 'year' ? at.slice(0, 4)
    : new Date(`${from}T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
};

/** One set of figures for every tab, panel and tile. */
interface Book { today: string; index: (from: string, to: string) => DayIndex; policy: AttendancePolicy }

function Move({ label, onMove, children }: { label: string; onMove: (by: 1 | -1) => void; children: React.ReactNode }) {
  return (
    <>
      <button type="button" className="btn btn-secondary btn-xs" aria-label={`Previous ${label}`} onClick={() => onMove(-1)}><Icon name="left" size={15} /></button>
      {children}
      <button type="button" className="btn btn-secondary btn-xs" aria-label={`Next ${label}`} onClick={() => onMove(1)}><Icon name="right" size={15} /></button>
    </>
  );
}

type DayRow = DayDetail & { id: string };
function DayTable({ book, date, tools, onEdit, canEdit }: { book: Book; date: string; tools?: React.ReactNode; onEdit?: (d: AttendanceDraft) => void; canEdit: (empId: string) => boolean }) {
  const rows = useMemo<DayRow[]>(() => (book.index(date, date).byDate.get(date) || []).map(d => ({ ...d, id: d.empId })), [book, date]);
  return (
    <TabTable title="Daily Attendance" sub={`${dayText(date)} · working hours ${book.policy.workStart} – ${book.policy.workEnd}`} file={`attendance-${date}`} rows={rows} tools={tools}
      empty={date > book.today ? 'This day has not come yet.' : 'No attendance is recorded for this day.'}
      columns={[
        { label: 'ID', value: d => d.empId },
        { label: 'Department', value: d => d.dept || '—' },
        { label: 'Designation', value: d => d.designation || '—' },
        { label: 'Check-in', value: d => d.checkIn || '—' },
        { label: 'Check-out', value: d => (d.pendingCheckout ? '—' : d.checkOut || '—') },
        { label: 'Worked', value: d => span(hours(d.workedMinutes)) },
        { label: 'Overtime', value: d => span(hours(d.overtimeMinutes)) },
        { label: 'Status', value: d => d.displayStatus, tone: d => TONE[d.status] ?? 'nu' },
      ]}
      actions={onEdit ? [{ label: 'Correct', show: d => canEdit(d.empId), run: d => onEdit(draftOf(d)) }] : undefined} />
  );
}
const draftOf = (d: DayDetail): AttendanceDraft => ({ empId: d.empId, date: d.date, checkIn: d.checkIn, checkOut: d.pendingCheckout ? '' : d.checkOut, recorded: !!d.recordId });

function DailyTab({ book, ...rest }: { book: Book; onEdit?: (d: AttendanceDraft) => void; canEdit: (empId: string) => boolean }) {
  const [date, setDate] = useState(book.today);
  return <DayTable book={book} date={date} {...rest} tools={
    <Move label="day" onMove={by => setDate(addDaysISO(date, by))}>
      <input type="date" aria-label="Attendance date" value={date} max={book.today} style={{ height: 34, padding: '0 10px', border: '1px solid var(--line)', borderRadius: 10, font: 'inherit', fontSize: 14, color: 'var(--ink)' }} onChange={e => e.target.value && setDate(e.target.value)} />
    </Move>} />;
}

function PeriodTab({ book, period }: { book: Book; period: Period }) {
  const [at, setAt] = useState(book.today);
  const [from, to] = bounds(period, at);
  const { rows, sum } = useMemo(() => {
    const index = book.index(from, to);
    return { rows: employeeSummaries(index, from, to).map(e => ({ ...e, id: e.empId })), sum: summarizeRange(index, book.policy, from, to) };
  }, [book, from, to]);
  type Line = EmployeeRangeSummary & { id: string };
  const num = (label: string, value: (e: Line) => string | number) => ({ label, num: true, value });
  return (
    <TabTable title={`${{ week: 'Weekly', month: 'Monthly', year: 'Yearly' }[period]} Attendance`} file={`attendance-${period}-${from}`} rows={rows} empty={NONE}
      sub={rows.length ? `${periodText(period, at)} · ${sum.presentEmployeeDays + sum.lateEmployeeDays} days worked in full, ${sum.absentEmployeeDays} absent, ${sum.leaveEmployeeDays} on leave · ${hours(sum.workMinutes)} working hours` : periodText(period, at)}
      tools={<Move label={period} onMove={by => setAt(move(period, at, by))}><b aria-live="polite">{periodText(period, at)}</b></Move>}
      columns={[
        { label: 'Department', value: e => e.dept || '—' },
        num('Attendance %', e => (e.expectedDays ? `${e.attendancePct}%` : '—')), num('Expected Days', e => e.expectedDays), num('Present', e => e.presentDays), num('Late', e => e.lateDays), num('Absent', e => e.absentDays),
        num('Half Day', e => e.halfDays), num('On Leave', e => e.leaveDays), num('Pending Check-outs', e => e.pendingCheckouts),
        num('Working Hours', e => e.totalHours), num('Overtime Hours', e => e.overtimeHours),
      ]} />
  );
}

function CalendarTab({ book, ...rest }: { book: Book; onEdit?: (d: AttendanceDraft) => void; canEdit: (empId: string) => boolean }) {
  const [month, setMonth] = useState(book.today.slice(0, 7));
  const [day, setDay] = useState('');
  const items = useMemo(() => {
    const [from, to] = bounds('month', `${month}-01`);
    const index = book.index(from, to);
    return [...index.byDate.keys()].flatMap(date => {
      const s = summarizeRange(index, book.policy, date, date);
      return ([[s.presentEmployeeDays, 'present', 'ok'], [s.lateEmployeeDays, 'late', 'at'], [s.halfDayEmployeeDays, 'half day', 'at'], [s.pendingEmployeeDays, 'no check-out', 'at'], [s.absentEmployeeDays, 'absent', 'cr'], [s.leaveEmployeeDays, 'on leave', 'in']] as [number, string, Tone][])
        .filter(([n]) => n > 0).map(([n, word, tone]) => ({ id: `${date}:${word}`, date, title: `${n} ${word}`, tone, open: () => setDay(date) }));
    });
  }, [book, month]);
  return (
    <>
      <MonthView items={items} onMonth={m => { setMonth(m); setDay(''); }} />
      {day ? <div style={{ marginTop: 16 }}><DayTable book={book} date={day} {...rest} /></div> : <p className="muted">{items.length ? 'Click a figure to see the people of that day.' : NONE}</p>}
    </>
  );
}

const split = (s: RangeSummary) => {
  const all = s.presentEmployeeDays + s.lateEmployeeDays + s.halfDayEmployeeDays + s.absentEmployeeDays + s.leaveEmployeeDays + s.pendingEmployeeDays;
  const bar = (label: string, n: number, tone: Tone) => ({ label, share: all ? n / all : 0, text: String(n), tone });
  return { all, items: [bar('Present', s.presentEmployeeDays, 'ok'), bar('Late', s.lateEmployeeDays, 'at'), bar('Absent', s.absentEmployeeDays, 'cr'), bar('On Leave', s.leaveEmployeeDays, 'in')] };
};

interface SyncState { last: { ok: boolean; ranAt: string; inserted: number; updated: number; unmappedBadges?: string[]; error?: string } | null; device: { ok: boolean; ranAt: string; inserted: number; updated: number; failed: string | null } | null }
const SYNC_URL = '/api/attendance/biocloud/sync';

/** The last run of each source, in one line. */
function syncText({ last, device }: SyncState): string {
  const at = [last?.ranAt, device?.ranAt].filter(Boolean).sort().at(-1);
  if (!at) return 'Attendance device: no sync since the ERP was last started.';
  const part = (name: string, run: { ok: boolean; inserted: number; updated: number } | null, why?: string | null) =>
    `${name}: ${!run ? 'not run' : run.ok ? `${run.inserted} new, ${run.updated} updated` : `failed (${why || 'no answer'})`}`;
  const time = new Date(at);
  const unknown = last?.unmappedBadges?.length ? ` · Badges without an employee: ${last.unmappedBadges.join(', ')}` : '';
  return `Last sync ${dayText(isoDate(time))}, ${time.toTimeString().slice(0, 5)} · ${part('Device', device, device?.failed)} · ${part('BioCloud', last, last?.error)}${unknown}`;
}

/** Reads the state of the attendance device and starts a sync by hand. HR administration only. */
function useDeviceSync(onSynced?: () => void) {
  const [state, setState] = useState<SyncState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const on = !!onSynced;
  useEffect(() => {
    if (!on) return;
    let live = true;
    apiFetch(SYNC_URL).then(r => (r.ok ? r.json() : null)).then((out: SyncState | null) => { if (live && out) setState(out); }).catch(() => { /* the button still works */ });
    return () => { live = false; };
  }, [on]);
  const run = async () => {
    setBusy(true); setError('');
    try {
      const res = await apiFetch(SYNC_URL, { method: 'POST' });
      const out = await res.json().catch(() => null) as (SyncState & { error?: string }) | null;
      /* Both sources failing answers 502 and still says why for each. */
      if (out && (out.last || out.device)) setState(out);
      else setError(out?.error || 'The sync could not be started.');
      if (res.ok) { onSynced?.(); return { message: `Sync finished: ${(out?.last?.inserted || 0) + (out?.device?.inserted || 0)} new, ${(out?.last?.updated || 0) + (out?.device?.updated || 0)} updated` }; }
      return { error: 'Sync failed. The reason is at the top of the page.' };
    } catch { setError('The server could not be reached.'); return { error: 'Sync failed. The reason is at the top of the page.' }; } finally { setBusy(false); }
  };
  const failed = !!error || (!!state && !!(state.last || state.device) && !state.last?.ok && !state.device?.ok);
  return { busy, run, note: error || (busy ? 'Reading the attendance device and BioCloud. This can take a few minutes.' : state ? syncText(state) : ''), failed };
}

export default function HrAttendanceV2({ rows, employees, leaves = [], onNew, onEdit, canEdit = () => true, onSynced }: {
  rows: AttendanceRecord[];
  /** The people this user may see; anyone else would look absent. */
  employees: Employee[]; leaves?: LeaveRequest[]; onNew?: () => void;
  /** Opens the audited correction form. */
  onEdit?: (d: AttendanceDraft) => void; canEdit?: (empId: string) => boolean;
  /** HR administration only: shows the device sync, and is called when new records came in. */
  onSynced?: () => void;
}) {
  const sync = useDeviceSync(onSynced);
  const [policy, setPolicy] = useState(() => policyFromSettings(null));
  useEffect(() => {
    let live = true;
    apiFetch('/api/settings/public').then(r => (r.ok ? r.json() : null))
      .then((out: { settings?: Record<string, string> } | null) => { if (live && out?.settings) setPolicy(policyFromSettings(out.settings)); })
      .catch(() => { /* the standard working hours stay in use */ });
    return () => { live = false; };
  }, []);
  const today = todayISO();

  const book = useMemo<Book>(() => {
    const first = rows.reduce((min, r) => (r.date && (!min || r.date < min) ? r.date : min), '');
    const joined = new Map(employees.map(e => [e.id, String(e.join || '').slice(0, 10)]));
    return {
      today, policy,
      /* Nobody is absent before the first record, before joining, or on a day that has not come. */
      index: (from, to) => {
        const start = first && first > from ? first : from, end = to < today ? to : today;
        if (!first || start > end) return { byKey: new Map(), byDate: new Map(), employees: [] };
        const index = buildDayIndex(rows, employees, leaves, policy, { today, scanRange: { from: start, to: end } });
        const here = (d: DayDetail) => !(d.date < (joined.get(d.empId) || '')) || !!d.recordId;
        return { employees: index.employees, byKey: new Map([...index.byKey].filter(([, d]) => here(d))), byDate: new Map([...index.byDate].map(([date, list]) => [date, list.filter(here)])) };
      },
    };
  }, [rows, employees, leaves, policy, today]);

  const data = useMemo<Row[]>(() => {
    const people = new Map(employees.map(e => [e.id, e]));
    const minute = nowMinutes();
    return rows.map(r => {
      const person = people.get(r.empId);
      return { ...r, person, day: person && person.status !== 'Inactive' ? evaluateDay(person, r.date, r, policy, leaves, today, minute) : undefined };
    }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [rows, employees, leaves, policy, today]);

  const sums = useMemo(() => {
    const [weekFrom] = bounds('week', today), [monthFrom] = bounds('month', today), [yearFrom] = bounds('year', today);
    const index = book.index(weekFrom < yearFrom ? weekFrom : yearFrom, today);
    const from = (d: string) => summarizeRange(index, policy, d, today);
    const depts = new Map<string, { earned: number; expected: number }>();
    for (const e of employeeSummaries(index, yearFrom, today)) {
      const d = depts.get(e.dept || 'No department') || { earned: 0, expected: 0 };
      d.earned += e.presentDays + e.lateDays + (e.halfDays + e.pendingCheckouts) * 0.5; d.expected += e.expectedDays;
      depts.set(e.dept || 'No department', d);
    }
    return { day: from(today), week: from(weekFrom), month: from(monthFrom), year: from(yearFrom), depts: [...depts].filter(([, d]) => d.expected).map(([name, d]) => ({ name, share: d.earned / d.expected })).sort((a, b) => b.share - a.share) };
  }, [book, policy, today]);

  const { day, month } = sums;
  const statusOf = (r: Row) => String(r.day?.displayStatus || r.status || '—');
  const summaryPanel = (key: string, title: string, sub: string, s: RangeSummary) => {
    const { all, items } = split(s);
    return <Panel key={key} title={title} sub={`${sub}${s.expectedEmployeeDays ? ` · ${s.attendancePct}% attendance` : ''}`} icon="cal" empty={!all && NONE}><Bars items={items} /></Panel>;
  };
  const rest = { onEdit, canEdit };

  const config: PageConfig<Row> = {
    title: 'Attendance',
    purpose: 'Daily attendance, shifts and working hours.',
    crumb: 'Attendance',
    home: { label: 'HR', href: '/hr' },
    icon: 'clock',
    listTitle: 'Attendance records',
    listSub: 'Click a row to open it',
    columns: [
      { key: 'empName', label: 'Employee', kind: 'person', value: r => r.person?.name || r.empId },
      { key: 'date', label: 'Date', kind: 'date' },
      { key: 'empId', label: 'ID' },
      { key: 'dept', label: 'Department', value: r => r.person?.dept || '—' },
      { key: 'designation', label: 'Designation', value: r => r.person?.role || '—' },
      { key: 'checkIn', label: 'Check-in', value: r => r.checkIn || '—' },
      { key: 'checkOut', label: 'Check-out', value: r => (r.checkOut && r.checkOut !== r.checkIn ? r.checkOut : '—') },
      { key: 'worked', label: 'Worked', value: r => span(r.day ? hours(r.day.workedMinutes) : r.totalHours) },
      { key: 'overtime', label: 'Overtime', value: r => span(r.day ? hours(r.day.overtimeMinutes) : r.overtime) },
      { key: 'status', label: 'Status', kind: 'status', value: statusOf, tone: r => TONE[r.day?.status || r.status] ?? 'nu' },
    ],
    filters: [
      { key: 'dept', label: 'Department', value: r => r.person?.dept || '' },
      { key: 'status', label: 'Status', value: statusOf },
      { key: 'emp', label: 'Employee', value: r => r.person?.name || r.empId },
    ],
    dateOf: r => r.date,
    statusTone: TONE,
    kpis: () => [
      { label: 'Total Active Employees', value: String(employees.filter(e => e.status === 'Active').length), note: 'Active staff', tone: 'ok', icon: 'user' },
      { label: 'Expected Employees Today', value: String(day.expectedEmployeeDays), note: day.expectedEmployeeDays ? 'Not on leave or day off' : 'No working day today', tone: 'in', icon: 'clock' },
      { label: 'Present', value: String(day.presentEmployeeDays), note: 'Today', tone: 'ok', icon: 'check' },
      { label: 'Late', value: String(day.lateEmployeeDays), note: 'Today', tone: 'at', icon: 'clock' },
      { label: 'Absent', value: String(day.absentEmployeeDays), note: 'Counted after the day ends', tone: 'cr', icon: 'alert' },
      { label: 'On Leave', value: String(day.leaveEmployeeDays), note: 'Approved leave today', tone: 'in', icon: 'cal' },
      { label: 'Half Day', value: String(day.halfDayEmployeeDays), note: 'Today', tone: 'at', icon: 'clock' },
      { label: 'Pending Check-out', value: String(day.pendingEmployeeDays), note: 'Not checked out today', tone: 'at', icon: 'clock' },
      { label: 'Total Working Hours', value: String(hours(month.workMinutes)), note: 'This month', tone: 'in', icon: 'clock' },
      { label: 'Overtime Hours', value: String(hours(month.overtimeMinutes)), note: 'This month', tone: 'at', icon: 'clock' },
      { label: 'Present Employee-Days', value: String(month.presentEmployeeDays), note: 'This month', tone: 'ok', icon: 'check' },
      { label: 'Late Employee-Days', value: String(month.lateEmployeeDays), note: 'This month', tone: 'at', icon: 'clock' },
    ],
    noAllTab: true,
    firstTab: 'Dashboard',
    tabs: [
      { label: 'Dashboard', match: () => true },
      { label: 'Daily', render: () => <DailyTab book={book} {...rest} /> },
      { label: 'Shift Roster', render: () => <div className="empty"><Icon name="cal" size={22} /><b>Shifts are not recorded in the ERP yet</b><span>Everyone is measured against the working hours {policy.workStart} – {policy.workEnd}.</span></div> },
      { label: 'Weekly', render: () => <PeriodTab key="week" book={book} period="week" /> },
      { label: 'Monthly', render: () => <PeriodTab key="month" book={book} period="month" /> },
      { label: 'Yearly', render: () => <PeriodTab key="year" book={book} period="year" /> },
      { label: 'Calendar', render: () => <CalendarTab book={book} {...rest} /> },
    ],
    panels: () => [
      <Panel key="daily" title="Daily Attendance" sub="Today" icon="clock" empty={!split(day).all && 'No attendance is recorded for today.'}><Bars items={split(day).items} /></Panel>,
      <Panel key="guides" title="Guides needed vs on shift – next 7 days" sub="Coverage" icon="chart" empty="Shifts are not recorded in the ERP yet." />,
      <Panel key="gaps" title="Shift Gaps" sub="Gaps" icon="alert" empty="Shifts are not recorded in the ERP yet." />,
      summaryPanel('weekly', 'Weekly Attendance', 'This week', sums.week),
      summaryPanel('monthly', 'Monthly Attendance', 'This month', month),
      summaryPanel('yearly', 'Yearly Attendance', 'This year', sums.year),
      <Panel key="dept" title="Department-wise annual attendance" sub="Attendance % this year" icon="chart" empty={!sums.depts.length && NONE}>
        <Bars items={sums.depts.map(d => ({ label: d.name, share: d.share, text: `${Math.round(d.share * 100)}%`, tone: d.share >= 0.9 ? 'ok' : d.share >= 0.75 ? 'at' : 'cr' }))} />
      </Panel>,
      <Panel key="cal" title="Attendance Calendar" sub="Public holidays ahead" icon="cal" empty={!policy.holidays.some(d => d >= today) && 'No coming public holiday is recorded in the settings.'}>
        <ul className="ls">{policy.holidays.filter(d => d >= today).sort().slice(0, 4).map(d => <li key={d}>{dayText(d)}</li>)}</ul>
      </Panel>,
    ],
    notes: onSynced && sync.note ? [{ text: sync.note, tone: sync.failed ? 'cr' : 'in' }] : undefined,
    extraButtons: onSynced ? [{ label: sync.busy ? 'Syncing…' : 'Sync device', icon: 'refresh', run: sync.run, disabledReason: sync.busy ? 'The sync is running.' : undefined }] : undefined,
    onCreate: onNew,
    createLabel: 'Add Record',
    onEdit: onEdit ? r => onEdit({ empId: r.empId, date: r.date, checkIn: r.checkIn || '', checkOut: r.checkOut && r.checkOut !== r.checkIn ? r.checkOut : '', recorded: true }) : undefined,
    canEdit: r => canEdit(r.empId),
    idOf: r => String(r.id),
    statusOf,
    searchText: r => [r.person?.name, r.empId, r.person?.dept, statusOf(r), r.date].filter(Boolean).join(' '),
  };
  return <ProtoV2 label="Attendance"><PageV2 config={config} rows={data} /></ProtoV2>;
}
