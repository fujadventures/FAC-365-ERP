'use client';
import { useMemo, useState } from 'react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  addDaysISO, buildDayIndex, calendarBuckets, summarizeRange, employeeHistory,
  hours, isHoliday, isWeekend, todayISO, weekStartISO, isoDate, type DayIndex,
  type AttendancePolicy, type DayDetail, type RangeSummary,
} from '@/lib/attendance';
import { AttBadge, exportPdf, exportXlsx, EmptyState, KpiCard, reportName, ViewHeader } from './widgets';
import { CorrectModal } from './CorrectModal';

const DOW_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const STATUS_FILTERS = ['Present', 'Late', 'Half Day', 'Absent', 'On Leave', 'Pending Check-out', 'Public Holiday', 'Weekly Off'];

type Mode = 'month' | 'week' | 'day' | 'year';

interface Bucket { date: string; details: DayDetail[]; s: RangeSummary; holiday: boolean; weekend: boolean }

/** Interactive attendance calendar: months/weeks/days plus a year overview. */
export default function CalendarView({ rows, employees, leaves, policy, cursor, onCursorChange, deptNames, isHRAdmin, canCorrect, ownEmpId }: {
  rows: AttendanceRecord[];
  employees: Employee[];
  leaves: LeaveRequest[];
  policy: AttendancePolicy;
  cursor: string;                       // focused date 'YYYY-MM-DD'
  onCursorChange: (d: string) => void;
  deptNames: string[];
  isHRAdmin: boolean;
  canCorrect: boolean;
  ownEmpId?: string;                    // self-service: restrict to own records
}) {
  const today = todayISO();
  const [mode, setMode] = useState<Mode>('month');
  const [dept, setDept] = useState('');
  const [empFilter, setEmpFilter] = useState('');
  const [status, setStatus] = useState('');
  const [correct, setCorrect] = useState<DayDetail | null>(null);
  const [peek, setPeek] = useState<DayDetail | null>(null);   // employee day clicked

  const year = Number(cursor.slice(0, 4));

  /* effective (scoped) datasets */
  const scoped = useMemo(() => ({
    rows: ownEmpId ? rows.filter(r => r.empId === ownEmpId) : rows,
    emps: ownEmpId ? employees.filter(e => e.id === ownEmpId) : employees,
    leaves: ownEmpId ? leaves.filter(l => l.empId === ownEmpId) : leaves,
  }), [rows, employees, leaves, ownEmpId]);

  /* window covered by the active view */
  const win = useMemo((): { from: string; to: string } => {
    if (mode === 'month') {
      const first = `${cursor.slice(0, 7)}-01`;
      const lastDay = new Date(year, Number(cursor.slice(5, 7)), 0).getDate();
      const last = `${cursor.slice(0, 7)}-${String(lastDay).padStart(2, '0')}`;
      return { from: weekStartISO(first), to: addDaysISO(weekStartISO(last), 6) };
    }
    if (mode === 'week') return { from: weekStartISO(cursor), to: addDaysISO(weekStartISO(cursor), 6) };
    if (mode === 'day') return { from: cursor, to: cursor };
    return { from: `${year}-01-01`, to: `${year}-12-31` };
  }, [mode, cursor, year]);

  const index: DayIndex = useMemo(
    () => buildDayIndex(scoped.rows, scoped.emps, scoped.leaves, policy, { today, scanRange: { from: win.from, to: win.to } }),
    [scoped, policy, win, today],
  );

  const buckets: Bucket[] = useMemo(() => {
    if (mode === 'year') return [];
    return calendarBuckets(index, policy, win.from, win.to).map(b => ({
      date: b.date,
      details: filterDay(b.details, dept, empFilter, status),
      s: summarizeRange(index, policy, b.date, b.date),
      holiday: isHoliday(b.date, policy),
      weekend: isWeekend(b.date, policy),
    }));
  }, [index, policy, win, mode, dept, empFilter, status]);

  const whole = useMemo(() => summarizeRange(index, policy, win.from, win.to), [index, policy, win]);
  const cursorDetails = useMemo(
    () => filterDay(index.byDate.get(cursor) || [], dept, empFilter, status),
    [index, cursor, dept, empFilter, status],
  );

  /* Year overview: month × employee-days strip. */
  const yearStrip = useMemo(() => {
    if (mode !== 'year') return null;
    const vals = [];
    for (let m = 1; m <= 12; m++) {
      const from = `${year}-${String(m).padStart(2, '0')}-01`;
      const to = `${year}-${String(m).padStart(2, '0')}-${String(new Date(year, m, 0).getDate()).padStart(2, '0')}`;
      const si = buildDayIndex(scoped.rows, scoped.emps, scoped.leaves, policy, { today, scanRange: { from, to } });
      vals.push(summarizeRange(si, policy, from, to));
    }
    return vals;
  }, [mode, year, scoped, policy, today]);

  /* Employee peek: history across the active window for one employee. */
  const peekHistory = useMemo(
    () => (peek ? employeeHistory(index, peek.empId, win.from, win.to) : []),
    [index, peek, win],
  );

  const previewRow = peekHistory.find(h => h.date === (peek?.date || ''));

  /* ── navigation ── */
  const prev = (): void => {
    if (mode === 'month') {
      const [y, m] = cursor.split('-').map(Number);
      onCursorChange(isoDate(new Date(y, m - 2, 1)));
    } else if (mode === 'week') onCursorChange(addDaysISO(cursor, -7));
    else if (mode === 'day') onCursorChange(addDaysISO(cursor, -1));
    else onCursorChange(`${year - 1}-01-01`);
  };
  const next = (): void => {
    if (mode === 'month') {
      const [y, m] = cursor.split('-').map(Number);
      onCursorChange(isoDate(new Date(y, m, 1)));
    } else if (mode === 'week') onCursorChange(addDaysISO(cursor, 7));
    else if (mode === 'day') onCursorChange(addDaysISO(cursor, 1));
    else onCursorChange(`${year + 1}-01-01`);
  };

  const exportRows = (): Record<string, string | number>[] =>
    buckets.flatMap(b => b.details.map(d => ({
      Date: d.date, 'Employee ID': d.empId, Employee: d.name, Department: d.dept,
      'Check In': d.checkIn || '—', 'Check Out': d.checkOut || '—',
      'Worked (h)': (d.workedMinutes / 60).toFixed(1),
      'Overtime (h)': (d.overtimeMinutes / 60).toFixed(1),
      Status: d.displayStatus,
      Exception: d.pendingCheckout ? 'Missing check-out' : d.missingPunchAlert ? 'Day ended pending' : '',
    })));

  return (
    <>
      <ViewHeader title="Attendance Calendar" subtitle={`${MODE_TITLE[mode]} · ${mode !== 'year' ? `${win.from} → ${win.to}` : `${year}`}${ownEmpId ? ' · own attendance only' : ''}`}>
        <div style={{ display: 'flex' }}>
          {(Object.keys(MODE_TITLE) as Mode[]).map((m, i) => (
            <button key={m} className="btn-outline" style={{
              fontSize: 12, padding: '4px 10px',
              borderRadius: i === 0 ? '8px 0 0 8px' : i === 3 ? '0 8px 8px 0' : 0,
              borderRight: i < 3 ? 'none' : undefined,
              background: mode === m ? '#005172' : undefined, color: mode === m ? '#fff' : undefined,
            }} onClick={() => setMode(m)}>{MODE_TITLE[m]}</button>
          ))}
        </div>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={prev}>← Prev</button>
        {mode !== 'year' && (
          <input type="date" className="form-input" style={{ width: 148, fontSize: 12, padding: '4px 8px' }} value={cursor} onChange={e => e.target.value && onCursorChange(e.target.value)} />
        )}
        {mode === 'month' && <span className="badge badge-teal" style={{ fontSize: 12 }}>{MONTH_SHORT[Number(cursor.slice(5, 7)) - 1]} {year}</span>}
        {mode !== 'year' && (
          <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={() => onCursorChange(today)}>Today</button>
        )}
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} onClick={next}
          disabled={mode === 'year' && year >= new Date().getFullYear()}>Next →</button>

        {!ownEmpId && (
          <>
            <select className="form-input" style={{ width: 148, fontSize: 12, padding: '4px 8px' }} value={dept} onChange={e => { setDept(e.target.value); setEmpFilter(''); }}>
              <option value="">Department: All</option>
              {deptNames.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
            <select className="form-input" style={{ width: 176, fontSize: 12, padding: '4px 8px' }} value={empFilter} onChange={e => setEmpFilter(e.target.value)}>
              <option value="">All Employees</option>
              {[...new Map(scoped.emps.filter(e => !dept || e.dept === dept).map(e => [e.id, e])).values()]
                .map(e => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </>
        )}
        <select className="form-input" style={{ width: 168, fontSize: 12, padding: '4px 8px' }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Status: All</option>
          {STATUS_FILTERS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!buckets.length} onClick={() => exportXlsx(exportRows(), reportName('calendar', win.from, win.to))}>⭳ Excel</button>
        <button className="btn-outline" style={{ fontSize: 12, padding: '4px 10px' }} disabled={!buckets.length}
          onClick={() => { void exportPdf(
            [['Date', 'Date'], ['Employee ID', 'Employee ID'], ['Employee', 'Employee'], ['Department', 'Department'], ['Check In', 'Check In'], ['Check Out', 'Check Out'], ['Worked (h)', 'Worked (h)'], ['Status', 'Status'], ['Exception', 'Exception']]
              .map(([h, k]) => ({ header: h, key: k })),
            exportRows(), `Attendance Calendar — ${MODE_TITLE[mode]}`, `${mode !== 'year' ? `${win.from} → ${win.to}` : year} · generated ${new Date().toISOString().slice(0, 10)}`, reportName('calendar', win.from, win.to)); }}>⭳ PDF</button>
      </ViewHeader>

      {mode !== 'year' && (
        <div className="att-summary-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(112px, 1fr))', gap: 8, marginBottom: 12 }}>
          <KpiCard label="Present Days" value={whole.presentEmployeeDays} tone="teal" />
          <KpiCard label="Late Days" value={whole.lateEmployeeDays} tone="gold" />
          <KpiCard label="Absent Days" value={whole.absentEmployeeDays} tone="red" />
          <KpiCard label="Half Days" value={whole.halfDayEmployeeDays} tone="indigo" />
          <KpiCard label="On Leave" value={whole.leaveEmployeeDays} tone="plum" />
          <KpiCard label="Pending Check-out" value={whole.pendingEmployeeDays} tone="sand" />
          <KpiCard label="Missing Punches" value={whole.missingCheckouts} tone="red" />
          <KpiCard label="Attendance %" value={`${whole.attendancePct}%`} tone="ocean" />
        </div>
      )}

      {mode !== 'year' && (
        <div className="att-analysis-grid" style={{ display: 'grid', gridTemplateColumns: mode === 'day' ? '1fr' : mode === 'week' ? '1.2fr 1fr' : '1.4fr 1fr', gap: 14, alignItems: 'start' }}>
          {/* left: the grid */}
          <div>
            {mode === 'month' && <MonthGrid buckets={buckets} cursor={cursor} today={today} onPick={onCursorChange} />}
            {(mode === 'week' || mode === 'day') && <DayList buckets={buckets} onPick={onCursorChange} onPeek={d => setPeek(d)} canCorrect={canCorrect && isHRAdmin} today={today} />}
          </div>
          {/* right: day detail for the cursor date */}
          <div>
            {mode === 'day' || buckets.some(b => b.date === cursor) ? (
              <DayDetailsPanel
                date={cursor}
                details={mode === 'day' ? cursorDetails : (buckets.find(b => b.date === cursor)?.details || [])}
                summary={mode === 'day' ? whole : buckets.find(b => b.date === cursor)?.s}
                holiday={isHoliday(cursor, policy)}
                weekend={isWeekend(cursor, policy)}
                onCorrect={canCorrect && isHRAdmin ? (d) => setCorrect(d) : undefined}
                onPeek={(d) => setPeek(d)}
                canCorrect={Boolean(canCorrect && isHRAdmin)}
                today={today}
              />
            ) : (
              <EmptyState
                title={cursor > today ? `Future date ${cursor}` : `No events on ${cursor}`}
                hint={isHoliday(cursor, policy) ? 'Public holiday' : isWeekend(cursor, policy) ? 'Weekly off' : 'Select a cell to load that day.'}
              />
            )}
          </div>
        </div>
      )}

      {mode === 'year' && yearStrip && (
        <div className="card" style={{ padding: 12 }}>
          <div className="card-title">{year} yearly overview (employee-days per month)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: 6 }}>
            {yearStrip.map((s, i) => {
              const denom = s.presentEmployeeDays + s.lateEmployeeDays + s.absentEmployeeDays + s.leaveEmployeeDays + s.pendingEmployeeDays;
              return (
                <button key={i} className="card-sm" onClick={() => { onCursorChange(`${year}-${String(i + 1).padStart(2, '0')}-01`); setMode('month'); }}
                  style={{ padding: 8, textAlign: 'left', borderTop: `3px solid ${s.absentEmployeeDays > 0 ? '#A32A22' : s.lateEmployeeDays > 0 ? '#A85622' : denom > 0 ? '#1F6E43' : 'var(--border)'}`, cursor: 'pointer' }}>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>{MONTH_SHORT[i]}</div>
                  <div style={{ fontSize: 12, color: '#1F6E43' }}>P {s.presentEmployeeDays}</div>
                  <div style={{ fontSize: 12, color: 'var(--fac-accent)' }}>L {s.lateEmployeeDays}</div>
                  <div style={{ fontSize: 12, color: 'var(--fac-danger)' }}>A {s.absentEmployeeDays}</div>
                  <div style={{ fontSize: 12, color: '#0A3E56' }}>Lv {s.leaveEmployeeDays}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{s.attendancePct}%</div>
                </button>
              );
            })}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 8 }}>
            P present · L late · A absent · Lv approved leave — employee-days, not unique employees. Click a month to open it.
          </div>
        </div>
      )}

      {/* employee day drill panel */}
      {peek && (
        <div className="card" style={{ padding: 12, marginTop: 14 }}>
          <div className="card-title">
            {peek.name || peek.empId} — recent days ({win.from} → {win.to})
            <button className="btn-sm" style={{ marginLeft: 'auto' }} onClick={() => setPeek(null)}>Close</button>
          </div>
          <div className="table-wrap" style={{ boxShadow: 'none', maxHeight: 320, overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead><tr style={{ borderBottom: '2px solid var(--border)', position: 'sticky', top: 0, background: 'var(--card)' }}>
                {['Date', 'Check In', 'Check Out', 'Worked', 'Overtime', 'Status', 'Exception', 'Source'].map(h =>
                  <th key={h} style={{ padding: '6px 8px', textAlign: 'left', fontSize: 12, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {peekHistory.map(d => (
                  <tr key={d.date} style={{ borderBottom: '1px solid var(--border)', background: d.date === peek.date ? 'var(--row-hover, #f5f3ea)' : undefined }}>
                    <td style={{ padding: '5px 8px', fontWeight: 600 }}>{d.date}</td>
                    <td style={{ padding: '5px 8px', fontVariantNumeric: 'tabular-nums' }}>{d.checkIn || '—'}</td>
                    <td style={{ padding: '5px 8px', fontVariantNumeric: 'tabular-nums' }}>{d.pendingCheckout ? `${d.checkOut || '—'} ⚠` : d.checkOut || '—'}</td>
                    <td style={{ padding: '5px 8px' }}>{d.workedMinutes ? `${(d.workedMinutes / 60).toFixed(1)} h` : '—'}</td>
                    <td style={{ padding: '5px 8px' }}>{d.overtimeMinutes ? `${(d.overtimeMinutes / 60).toFixed(1)} h` : '—'}</td>
                    <td style={{ padding: '5px 8px' }}><AttBadge status={d.displayStatus} /></td>
                    <td style={{ padding: '5px 8px', fontSize: 12, color: d.pendingCheckout ? '#A85622' : 'var(--text-sub)' }}>
                      {d.pendingCheckout ? 'Missing check-out' : d.missingPunchAlert ? 'Day ended pending' : ''}
                    </td>
                    <td style={{ padding: '5px 8px', fontSize: 12, color: 'var(--text-sub)' }}>{d.source || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!peekHistory.length && <EmptyState title="No records in this window for that employee." />}
          </div>
          {previewRow && canCorrect && isHRAdmin && previewRow.date <= today && (
            <div style={{ marginTop: 8 }}>
              <button className="btn-primary" style={{ fontSize: 12, padding: '5px 12px' }} onClick={() => setCorrect(peek)}>
                Correct {previewRow.date}
              </button>
            </div>
          )}
        </div>
      )}

      {correct && <CorrectModal detail={correct} onClose={() => setCorrect(null)} onSaved={() => setPeek(null)} />}
    </>
  );
}

const MODE_TITLE: Record<Mode, string> = { month: 'Month', week: 'Week', day: 'Day', year: 'Year overview' };

function filterDay(details: DayDetail[], dept: string, empId: string, status: string): DayDetail[] {
  let out = details;
  if (dept) out = out.filter(d => d.dept === dept);
  if (empId) out = out.filter(d => d.empId === empId);
  if (status) out = out.filter(d => d.displayStatus.startsWith(status));
  return out;
}

function dowOf(iso: string): string {
  return DOW_MON_FIRST[(new Date(iso + 'T00:00:00').getDay() + 6) % 7];
}

/* When the leave day is defined by the approved request it renders below. */

function MonthGrid({ buckets, cursor, today, onPick }: {
  buckets: Bucket[]; cursor: string; today: string; onPick: (d: string) => void;
}) {
  const cells: (React.ReactNode | null)[] = [];
  const first = buckets[0];
  const pad = first ? (new Date(first.date + 'T00:00:00').getDay() + 6) % 7 : 0;
  for (let i = 0; i < pad; i++) cells.push(<div key={`pad${i}`} />);
  for (const b of buckets) {
    const s = b.s;
    const day = Number(b.date.slice(8));
    const sel = b.date === cursor;
    const tone = !s || (s.presentEmployeeDays + s.lateEmployeeDays + s.absentEmployeeDays + s.leaveEmployeeDays + s.pendingEmployeeDays) === 0
      ? (b.holiday ? '#67B5E0' : b.weekend ? 'var(--border)' : 'var(--border)')
      : s.absentEmployeeDays > 0 ? '#A32A22'
        : s.lateEmployeeDays > 0 ? '#A85622'
          : s.presentEmployeeDays > 0 ? '#1F6E43'
            : '#0A3E56';
    cells.push(
      <div key={b.date} onClick={() => onPick(b.date)}
        style={{
          border: `1px solid ${sel ? '#005172' : 'var(--border)'}`, borderRadius: 10, padding: '6px 8px', minHeight: 66,
          cursor: 'pointer', background: sel ? 'rgba(0,81,114,0.08)' : undefined,
          outline: b.date === today ? '2px solid #282313' : undefined,
        }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 700 }}>{day}</span>
          <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{b.holiday ? 'HOL' : b.weekend ? 'OFF' : ''}</span>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 3, lineHeight: 1.5 }}>
          {s && (s.presentEmployeeDays || s.lateEmployeeDays || s.absentEmployeeDays || s.leaveEmployeeDays || s.pendingEmployeeDays) ? (
            <>
              {s.presentEmployeeDays + s.lateEmployeeDays}:present&nbsp;
              {s.absentEmployeeDays > 0 && <span style={{ color: 'var(--fac-danger)' }}>{s.absentEmployeeDays}:absent</span>}{s.absentEmployeeDays > 0 && s.leaveEmployeeDays > 0 ? ' · ' : ''}
              {s.leaveEmployeeDays > 0 && <span>{s.leaveEmployeeDays}:leave</span>}
              {s.pendingEmployeeDays > 0 && <span style={{ color: 'var(--fac-accent)' }}> · {s.pendingEmployeeDays}:pending</span>}
              {s.missingCheckouts > 0 && <span style={{ color: 'var(--fac-accent)' }}> · ⚠missing</span>}
            </>
          ) : b.holiday ? <span style={{ color: '#236A8D' }}>Public Holiday</span> : b.weekend ? 'Weekly off' : (b.date <= today ? 'No records' : '—')}
        </div>
        {b.details.slice(0, 3).map(d => (
          <div key={d.empId} style={{ marginTop: 2 }}>
            <AttBadge status={d.displayStatus} text={d.name.split(' ')[0]} />
          </div>
        ))}
        {b.details.length > 3 && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>+{b.details.length - 3} more</div>}
      </div>,
    );
  }
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 4 }}>
        {DOW_MON_FIRST.map(d => <div key={d} style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-sub)', textAlign: 'center' }}>{d}</div>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>{cells}</div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 8 }}>
        Click a day to open its summary. Colors are paired with text labels — counts are employee-days.
      </div>
    </>
  );
}

function DayList({ buckets, onPick, onPeek, canCorrect, today }: {
  buckets: Bucket[]; onPick: (d: string) => void; onPeek: (d: DayDetail) => void; canCorrect: boolean; today: string;
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {buckets.map(b => (
        <div key={b.date} className="card-sm" onClick={() => onPick(b.date)} style={{ padding: 10, cursor: 'pointer', outline: b.date === today ? '2px solid #282313' : undefined }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <div>
              <span style={{ fontWeight: 700, fontSize: 12 }}>{b.date}</span>
              <span style={{ fontSize: 12, color: 'var(--text-sub)', marginLeft: 8 }}>{dowOf(b.date)} · {hours(b.s.workMinutes)} h{b.holiday ? ' · holiday' : b.weekend ? ' · weekly off' : ''}</span>
            </div>
            <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>
              {b.s.presentEmployeeDays + b.s.lateEmployeeDays} attended · {b.s.absentEmployeeDays} absent · {b.s.leaveEmployeeDays} leave{b.s.pendingEmployeeDays ? ` · ${b.s.pendingEmployeeDays} pending` : ''}
              {b.s.missingCheckouts ? ' · ⚠' : ''}
            </span>
          </div>
          {b.details.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
              {b.details.map(d => (
                <AttBadge key={d.empId} status={d.displayStatus} text={`${d.name.split(' ')[0]}${d.workedMinutes ? ` ${((d.workedMinutes / 60).toFixed(1))}h` : ''}`} />
              ))}
            </div>
          )}
          {canCorrect && b.details.some(d => d.date <= today) && (
            <div style={{ marginTop: 6 }}>
              <button className="btn-sm" style={{ fontSize: 12 }} onClick={(e) => { e.stopPropagation(); const first = b.details.find(d => d.date <= today && d.date <= today); if (first) onPeek(first); }}>correction for first row</button>
            </div>
          )}
        </div>
      ))}
      {!buckets.length && <EmptyState title="No events in this window." />}
    </div>
  );
}

function DayDetailsPanel({ date, details, summary, holiday, weekend, onCorrect, onPeek, canCorrect, today }: {
  date: string; details: DayDetail[]; summary?: RangeSummary;
  holiday: boolean; weekend: boolean;
  onCorrect?: (d: DayDetail) => void; onPeek: (d: DayDetail) => void;
  canCorrect: boolean; today: string;
}) {
  const present = details.filter(d => d.status === 'Present' || d.status === 'Late').length;
  return (
    <div className="card" style={{ padding: 12, maxHeight: 560, overflow: 'auto' }}>
      <div className="card-title">Day summary — {date}</div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>
        {holiday ? 'Public holiday · ' : ''}{weekend ? 'Weekly off · ' : ''}
        {summary ? `${present + (summary.lateEmployeeDays || 0)} attended · ${summary.absentEmployeeDays} absent · ${summary.leaveEmployeeDays} on leave · ${summary.pendingEmployeeDays} pending check-out · ${hours(summary.workMinutes)} h worked` : ''}
      </div>
      {details.map(d => (
        <div key={d.empId} style={{ borderBottom: '1px solid var(--border)', padding: '6px 2px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{d.name} <span style={{ color: 'var(--text-sub)', fontWeight: 400 }}>({d.empId})</span></div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
              {d.dept || '—'} · in {d.checkIn || '—'} · out {d.pendingCheckout && d.checkOut ? `${d.checkOut} ⚠` : d.checkOut || '—'} · {(d.workedMinutes / 60).toFixed(1)} h
              {d.overtimeMinutes ? ` · OT ${(d.overtimeMinutes / 60).toFixed(1)} h` : ''}
              {d.pendingCheckout ? ' · missing punch' : ''} {d.source ? `· ${d.source}` : ''}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0 }}>
            <AttBadge status={d.displayStatus} />
            <button className="btn-sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => onPeek(d)}>History</button>
            {canCorrect && onCorrect && d.date <= today && (
              <button className="btn-sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => onCorrect(d)}>Correct</button>
            )}
          </div>
        </div>
      ))}
      {!details.length && <EmptyState title="No attendance entries" hint={date > today ? 'Future date — records appear as employees punch.' : 'No punches match the active filters.'} />}
    </div>
  );
}
