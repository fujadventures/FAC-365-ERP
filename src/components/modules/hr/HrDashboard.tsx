'use client';
/* HR dashboard — the markup of design-mockups/prototype/04-HR.html, filled with real records.
   Where the prototype shows a figure the ERP does not keep (year-on-year deltas, a headcount plan,
   staff in the field, contract types), the same slot carries a real figure or is left out. */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Briefcase, CalendarCheck, CalendarClock, CalendarDays, ChevronDown, ChevronRight, ClipboardList,
  FileWarning, Inbox, LayoutGrid, PieChart, Plane, RefreshCw, ShieldAlert, TrendingUp, UserCheck, Users, Wallet, X,
} from 'lucide-react';
import type { AttendanceRecord, Employee, FinanceBudget, LeaveRequest } from '@/types';
import {
  attendanceHeatmap, headcountByMonth, initials, leaveTakenByType, onLeaveToday, teamOnDuty, upcomingDeadlines, workforceByDepartment,
  type HrDocument,
} from '@/lib/hr-dashboard';
import { expiringVisas } from '@/lib/hr-editing';
import ViewExport from '@/components/ui/ViewExport';
import './hr-prototype.css';

export type HrAction = { id: string; title: string; detail: string; tone: 'at' | 'cr' | ''; button: string; primary?: boolean; onClick: () => void };
type Named = { status: string };

type Props = {
  employees: readonly Employee[];
  attendance: readonly AttendanceRecord[];
  leaves: readonly LeaveRequest[];
  serviceRequests: readonly Named[];
  jobs: readonly Named[];
  documents: readonly HrDocument[];
  budgets: readonly FinanceBudget[];
  actions: HrAction[];
  today: string;
  onOpen: (target: 'leave' | 'documents' | 'calendar' | 'attendance' | 'approvals' | 'finance' | 'recruitment' | 'requests' | 'employees') => void;
  onRefresh: () => void;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const PALETTE = ['#005172', '#A85622', '#4B471A', '#5A5750', '#4D7C96'];
const DONUT = ['#005172', '#A85622', '#4B471A', '#DAD7CB'];
const band = (p: number) => (p >= 95 ? 5 : p >= 92 ? 4 : p >= 89 ? 3 : p >= 80 ? 2 : 1);
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
const tone = (name: string) => PALETTE[hash(name) % PALETTE.length];
const shortLeave = (t: string) => t.replace(/\s+Leave$/i, '');
export const plural = (n: number, w: string) => `${n.toLocaleString('en-AE')} ${w}${n === 1 ? '' : 's'}`;
export const aed = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `AED ${(n / 1e6).toFixed(2).replace(/\.?0+$/, '')}M`;
  if (a >= 1e3) return `AED ${Math.round(n / 1e3)}K`;
  return `AED ${Math.round(n).toLocaleString('en-AE')}`;
};
const pillFor = (status: string) => (/approved|complete|paid/i.test(status) ? 'ok' : /reject|cancel/i.test(status) ? 'cr' : /pending|submit|review|waiting/i.test(status) ? 'at' : 'nu');
const PANELS_KEY = 'fac_hr_dashboard_hidden_v1';

/* ── Pieces ─────────────────────────────────────────────── */
export function Panel({ id, title, sub, icon, action, className, hidden, editing, onToggle, children }: {
  id: string; title: string; sub?: string; icon: React.ReactNode; action?: React.ReactNode; className?: string;
  hidden: boolean; editing: boolean; onToggle: (id: string) => void; children: React.ReactNode;
}) {
  const hid = useId();
  if (hidden && !editing) return null;
  return (
    <article className={`pn ${className ?? ''} ${hidden ? 'off' : ''}`} aria-labelledby={hid} data-panel={editing ? id : undefined}
      onClick={editing ? () => onToggle(id) : undefined}
      onKeyDown={editing ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(id); } } : undefined}
      tabIndex={editing ? 0 : undefined} role={editing ? 'button' : undefined} aria-pressed={editing ? !hidden : undefined}>
      <header className="ph">
        <span className="pic" aria-hidden="true">{icon}</span>
        <div><h3 id={hid}>{title}</h3>{sub && <p>{sub}</p>}</div>
        {action && <div className="pa">{action}</div>}
      </header>
      {children}
    </article>
  );
}

export const Empty = ({ text }: { text: string }) => <p className="empty">{text}</p>;
export const Link = ({ label, onClick }: { label: string; onClick: () => void }) =>
  <button type="button" className="va" onClick={e => { e.stopPropagation(); onClick(); }}>{label}<ChevronRight size={15} aria-hidden="true" /></button>;

export function Kpi({ label, value, note, icon, state }: { label: string; value: string; note: string; icon: React.ReactNode; state: 'ok' | 'at' | 'cr' }) {
  return (
    <div className="pn hkpi" data-department-kpi style={{ display: 'flex', flexDirection: 'column' }}>
      <div className="top" style={{ order: 0 }}>
        <span className={`li ${state}`} style={{ width: 30, height: 30 }} aria-hidden="true">{icon}</span>
        <i className={`dot ${state}`} aria-hidden="true" />
      </div>
      <strong className="kv" style={{ order: 2 }}>{value}</strong>
      <span className="kl" style={{ order: 1 }}>{label}</span>
      <div className="yoy" style={{ order: 3 }}>{note}</div>
    </div>
  );
}

function HeadcountChart({ rows }: { rows: { month: string; count: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const L = 46, R = 586, T = 14, B = 240;
  const counts = rows.map(r => r.count);
  let lo = Math.min(...counts), hi = Math.max(...counts);
  const span = Math.max(5, hi - lo);
  const step = Math.max(1, Math.ceil(span / 5));
  lo = Math.max(0, Math.floor((lo - step * 0.5) / step) * step);
  const ticks = Array.from({ length: 6 }, (_, i) => lo + i * step);
  hi = ticks[5];
  const x = (i: number) => L + (i * (R - L)) / Math.max(1, rows.length - 1);
  const y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r.count)}`).join(' ');
  const area = `${line} L${R},${B} L${L},${B} Z`;
  const a = hover ?? rows.length - 1;
  const ax = x(a), ay = y(rows[a].count);
  const bx = Math.min(Math.max(ax - 140, 4), 596 - 150);
  const by = Math.max(4, ay - 76 < 4 ? ay + 14 : ay - 76);
  const gid = useId().replace(/:/g, '');
  return (
    <svg className="ch" viewBox="0 0 600 270" role="img" aria-label={`Headcount by month, ${rows[0].count} to ${rows[rows.length - 1].count}`} onMouseLeave={() => setHover(null)}>
      {ticks.map((t, i) => (
        <g key={t}>
          <line x1={L} x2={R} y1={y(t)} y2={y(t)} className={i === 0 ? 'gl base' : 'gl'} />
          <text x={36} y={y(t) + 4} textAnchor="end" className="ax">{t}</text>
        </g>
      ))}
      {rows.map((r, i) => <text key={r.month} x={x(i)} y={262} textAnchor="middle" className="ax">{MONTHS[Number(r.month.slice(5, 7)) - 1]}</text>)}
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#005172" stopOpacity=".28" /><stop offset="1" stopColor="#005172" stopOpacity="0" /></linearGradient></defs>
      <path d={area} fill={`url(#${gid})`} />
      <path d={line} fill="none" stroke="#005172" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      {rows.map((r, i) => <circle key={r.month} cx={x(i)} cy={y(r.count)} r="3.6" fill="#fff" stroke="#005172" strokeWidth="2" />)}
      <line x1={ax} x2={ax} y1={ay} y2={B} className="tipl" />
      <circle cx={ax} cy={ay} r="6" fill="#005172" stroke="#fff" strokeWidth="3" />
      <g className="tip" aria-hidden="true">
        <rect className="bx" x={bx} y={by} width="150" height="46" rx="10" />
        <text x={bx + 12} y={by + 19} className="tt">{FULL[Number(rows[a].month.slice(5, 7)) - 1]} {rows[a].month.slice(0, 4)}</text>
        <rect x={bx + 12} y={by + 26} width="3" height="12" rx="1.5" fill="#005172" />
        <text x={bx + 21} y={by + 36} className="tv">Headcount</text>
        <text x={bx + 138} y={by + 36} textAnchor="end" className="tv b">{rows[a].count}</text>
      </g>
      {rows.map((r, i) => (
        <rect key={r.month} x={x(i) - (R - L) / (rows.length - 1) / 2} y={T} width={(R - L) / (rows.length - 1)} height={B - T} fill="transparent" onMouseEnter={() => setHover(i)}>
          <title>{`${FULL[Number(r.month.slice(5, 7)) - 1]} ${r.month.slice(0, 4)}: ${r.count}`}</title>
        </rect>
      ))}
    </svg>
  );
}

function Donut({ rows, total }: { rows: { label: string; count: number }[]; total: number }) {
  const C = 2 * Math.PI * 69;
  let off = 0;
  return (
    <div className="split">
      <svg className="dn" width="160" height="160" viewBox="0 0 160 160" role="img" aria-label={`Active employees by department, ${total} in total`} style={{ flex: 'none' }}>
        <circle cx="80" cy="80" r="69" fill="none" stroke="#EEEDE6" strokeWidth="22" />
        {rows.map((r, i) => {
          const len = (r.count / total) * C;
          const seg = <circle key={r.label} cx="80" cy="80" r="69" fill="none" stroke={DONUT[i % DONUT.length]} strokeWidth="22"
            strokeDasharray={`${Math.max(0, len - (rows.length > 1 ? 1.2 : 0))} ${C}`} strokeDashoffset={-off} transform="rotate(-90 80 80)"><title>{`${r.label}: ${r.count}`}</title></circle>;
          off += len;
          return seg;
        })}
        <text x="50%" y="82" textAnchor="middle" className="dc" style={{ fontSize: 28 }}>{total}</text>
        <text x="50%" y="104" textAnchor="middle" className="ds">employees</text>
      </svg>
      <div className="mini">
        {rows.map((r, i) => (
          <div key={r.label}><i style={{ background: DONUT[i % DONUT.length] }} aria-hidden="true" /><span>{r.label}</span><strong>{r.count}</strong></div>
        ))}
      </div>
    </div>
  );
}

function Ring({ pct, color }: { pct: number; color: string }) {
  const C = 2 * Math.PI * 20;
  return (
    <svg className="rg" width="46" height="46" viewBox="0 0 46 46" role="img" aria-label={`${pct}%`}>
      <circle cx="50%" cy="50%" r="20" fill="none" stroke="#EEEDE6" strokeWidth="6" />
      <circle cx="50%" cy="50%" r="20" fill="none" stroke={color} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 23 23)" />
      <text x="50%" y="27.2" textAnchor="middle" style={{ fontSize: 12, fontWeight: 700, fill: 'var(--ink)' }}>{pct}%</text>
    </svg>
  );
}

export function Select({ label, value, options, onChange, icon }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; icon: React.ReactNode }) {
  const id = useId();
  return (
    <label className="sel" htmlFor={id}>
      <small>{label}</small>
      <span>
        {icon}{options.find(o => o.value === value)?.label}
        <select id={id} value={value} onChange={e => onChange(e.target.value)}>
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </span>
    </label>
  );
}

/* ── Page ───────────────────────────────────────────────── */
type Period = 'month' | 'quarter' | 'year';
const PERIODS: { value: Period; label: string }[] = [{ value: 'month', label: 'This month' }, { value: 'quarter', label: 'This quarter' }, { value: 'year', label: 'This year' }];

export default function HrDashboard({ employees, attendance, leaves, serviceRequests, jobs, documents, budgets, actions, today, onOpen, onRefresh }: Props) {
  const year = Number(today.slice(0, 4));
  const [period, setPeriod] = useState<Period>('month');
  const [fy, setFy] = useState(year);
  const [dept, setDept] = useState('');
  const [alertOff, setAlertOff] = useState(false);
  const [editing, setEditing] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem(PANELS_KEY) || '[]'); if (Array.isArray(s)) setHidden(s.filter(x => typeof x === 'string')); } catch { /* keep all panels */ }
  }, []);
  const toggle = (id: string) => setHidden(h => (h.includes(id) ? h.filter(x => x !== id) : [...h, id]));
  const finishEditing = () => { setEditing(false); try { localStorage.setItem(PANELS_KEY, JSON.stringify(hidden)); } catch { /* not persisted */ } };
  const panelProps = (id: string) => ({ id, hidden: hidden.includes(id), editing, onToggle: toggle });

  const active = useMemo(() => employees.filter(e => e.status === 'Active'), [employees]);
  const depts = useMemo(() => [...new Set(active.map(e => e.dept).filter(Boolean))].sort(), [active]);
  const todays = useMemo(() => attendance.filter(r => r.date === today), [attendance, today]);
  const present = todays.filter(r => r.status === 'Present' || r.status === 'Late').length;
  const onLeave = useMemo(() => onLeaveToday(leaves, today), [leaves, today]);
  const openJobs = jobs.filter(j => ['Open', 'Active', 'Published'].includes(j.status)).length;
  const leaveWaiting = leaves.filter(l => l.status === 'Pending').length;
  const serviceWaiting = serviceRequests.filter(r => r.status === 'Pending' || r.status === 'Manager Approved').length;
  const visas30 = useMemo(() => expiringVisas(documents.map(d => ({ ...d })), today, 30), [documents, today]);
  const visas7 = useMemo(() => expiringVisas(documents.map(d => ({ ...d })), today, 7).sort((a, b) => a.expiryDate.localeCompare(b.expiryDate)), [documents, today]);

  const heat = useMemo(() => {
    const ids = dept ? new Set(employees.filter(e => e.dept === dept).map(e => e.id)) : null;
    return attendanceHeatmap(ids ? attendance.filter(r => ids.has(r.empId)) : attendance, today);
  }, [attendance, employees, dept, today]);
  const headcount = useMemo(() => headcountByMonth(employees, today), [employees, today]);
  const workforce = useMemo(() => workforceByDepartment(employees, 3), [employees]);
  const leaveTaken = useMemo(() => leaveTakenByType(leaves, `${fy}-06-30`), [leaves, fy]);
  const deadlines = useMemo(() => upcomingDeadlines({ employees, leaves, documents }, today), [employees, leaves, documents, today]);
  const duty = useMemo(() => teamOnDuty(attendance, leaves, employees, today), [attendance, leaves, employees, today]);

  const range = useMemo(() => {
    const m = Number(today.slice(5, 7));
    const from = period === 'month' ? `${today.slice(0, 7)}-01` : period === 'quarter' ? `${year}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01` : `${year}-01-01`;
    return { from, to: period === 'year' ? `${year}-12-31` : today.slice(0, 7) + '-31' };
  }, [period, today, year]);
  const periodLeaves = useMemo(() => leaves
    .filter(l => String(l.from || '').slice(0, 10) <= range.to && String(l.to || l.from || '').slice(0, 10) >= range.from)
    .sort((a, b) => Number(b.status === 'Pending') - Number(a.status === 'Pending') || String(b.from).localeCompare(String(a.from))), [leaves, range]);
  const periodWaiting = periodLeaves.filter(l => l.status === 'Pending').length;

  const years = useMemo(() => {
    const ys = new Set<number>([year, year - 1]);
    budgets.forEach(b => { if (b.department === 'HR' && b.fiscalYear) ys.add(Number(b.fiscalYear)); });
    return [...ys].sort((a, b) => b - a);
  }, [budgets, year]);
  const budget = useMemo(() => {
    const rows = budgets.filter(b => b.department === 'HR' && Number(b.fiscalYear) === fy && b.status !== 'Rejected');
    if (!rows.length) return null;
    const sum = (k: 'totalAllocated' | 'usedAmount' | 'pendingAmount') => rows.reduce((n, b) => n + (Number(b[k]) || 0), 0);
    return { approved: sum('totalAllocated'), spent: sum('usedAmount'), committed: sum('pendingAmount') };
  }, [budgets, fy]);

  const activeTotal = workforce.reduce((n, r) => n + r.count, 0);
  const leaveTotal = leaveTaken.reduce((n, r) => n + r.days, 0);
  const presentPct = active.length ? Math.round((present / active.length) * 100) : 0;
  const hasHeadcount = headcount.some(h => h.count > 0);

  return (
    <div className={`hrp ${editing ? 'edit' : ''}`} ref={rootRef} data-kpi-preserve>
      <section className="head">
        <div className="ht">
          <span className="hic" aria-hidden="true"><Users size={26} /></span>
          <div><h1>Human Resources</h1><p>People, attendance, leave and hiring</p></div>
        </div>
        <div className="hf">
          <Select label="Reporting period" value={period} onChange={v => setPeriod(v as Period)} options={PERIODS} icon={<CalendarDays size={16} aria-hidden="true" />} />
          <Select label="Fiscal year" value={String(fy)} onChange={v => setFy(Number(v))} options={years.map(y => ({ value: String(y), label: String(y) }))} icon={<CalendarClock size={16} aria-hidden="true" />} />
          <button type="button" className="hb hb-s" aria-pressed={editing} onClick={() => (editing ? finishEditing() : setEditing(true))}><LayoutGrid aria-hidden="true" />Customize</button>
          <button type="button" className="hb hb-s" onClick={onRefresh}><RefreshCw aria-hidden="true" />Refresh</button>
          <div className="hexp"><ViewExport getRoot={() => rootRef.current} title="Human Resources" section="Human Resources" /></div>
        </div>
      </section>

      {editing && (
        <div className="cbar" role="status">
          <strong>Customize dashboard</strong><span>Select a panel to hide or show it.</span>
          <div className="ab">
            <button type="button" className="hb hb-s hb-xs" onClick={() => setHidden([])}>Show all</button>
            <button type="button" className="hb hb-p hb-xs" onClick={finishEditing}>Done</button>
          </div>
        </div>
      )}

      <section className="row r6" aria-label="Key indicators">
        <Kpi label="Employees" value={active.length.toLocaleString('en-AE')} note={`${plural(employees.length, 'record')} in total`} icon={<Users size={16} />} state="ok" />
        <Kpi label="Present today" value={todays.length ? `${presentPct}%` : '—'} note={todays.length ? `${present} of ${active.length} checked in` : 'No check-ins yet today'} icon={<UserCheck size={16} />} state="ok" />
        <Kpi label="On leave" value={String(onLeave.length)} note="Approved leave today" icon={<Plane size={16} />} state="ok" />
        <Kpi label="Open vacancies" value={String(openJobs)} note={plural(jobs.length, 'posting')} icon={<Briefcase size={16} />} state="ok" />
        <Kpi label="Requests waiting" value={String(leaveWaiting + serviceWaiting)} note={`${leaveWaiting} leave · ${serviceWaiting} HR`} icon={<Inbox size={16} />} state={leaveWaiting + serviceWaiting ? 'at' : 'ok'} />
        <Kpi label="Visas expiring" value={String(visas30.length)} note="Next 30 days" icon={<ShieldAlert size={16} />} state={visas30.length ? 'cr' : 'ok'} />
      </section>

      {!alertOff && visas7.length > 0 && (() => {
        const first = visas7[0];
        const name = first.empName || first.employeeName || '';
        const days = Math.round((Date.parse(first.expiryDate) - Date.parse(today)) / 86400000);
        const when = days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
        return (
          <div className="alert" role="alert">
            <span className="ai" aria-hidden="true"><AlertTriangle size={18} /></span>
            <div>
              <strong>{visas7.length === 1 ? `1 visa expires ${when}` : `${visas7.length} visas expire within 7 days`}</strong>{' '}
              <span className="t">· {name ? `${name}${visas7.length > 1 ? ` and ${visas7.length - 1} more` : ''} — renew before the expiry date` : 'Renew before the expiry date'}</span>
            </div>
            <div className="ab">
              <button type="button" className="hb hb-p hb-xs" onClick={() => onOpen('documents')}>Open visas</button>
              <button type="button" className="x" aria-label="Dismiss alert" onClick={() => setAlertOff(true)}><X size={16} /></button>
            </div>
          </div>
        );
      })()}

      {actions.length > 0 && (
        <div className="pn act">
          <div className="ah">
            <strong>Needs my action</strong>
            <small>{`${plural(actions.length, 'item')} waiting for you`}</small>
            <Link label="All my tasks" onClick={() => onOpen('approvals')} />
          </div>
          <div className="grid">
            {actions.slice(0, 4).map(a => (
              <div className="ai2" key={a.id}>
                <span className={`li ${a.tone}`} style={{ width: 32, height: 32 }} aria-hidden="true">
                  {a.tone === 'cr' ? <FileWarning size={16} /> : a.tone === 'at' ? <CalendarDays size={16} /> : <ClipboardList size={16} />}
                </span>
                <div><b title={a.title}>{a.title}</b><small>{a.detail}</small></div>
                <button type="button" className={`hb ${a.primary ? 'hb-p' : 'hb-s'} hb-xs`} onClick={a.onClick}>{a.button}</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <section className="row r2">
        <Panel {...panelProps('attendance')} title="Attendance by day" sub="Share of staff checked in, last 6 weeks" icon={<CalendarCheck size={18} />}
          action={
            <label className="flt" onClick={e => e.stopPropagation()} style={{ position: 'relative' }}>
              {dept || 'All departments'}<ChevronDown size={14} aria-hidden="true" />
              <select aria-label="Department" value={dept} onChange={e => setDept(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>
                <option value="">All departments</option>
                {depts.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          }>
          {heat.hasData ? (
            <>
              <div className="heat" role="table" aria-label="Attendance by day">
                <div role="row" style={{ display: 'contents' }}>
                  <div role="columnheader"><span className="srOnly">Week</span></div>
                  {DAYS.map(d => <div key={d} role="columnheader" className="hd">{d}</div>)}
                </div>
                {heat.weeks.map(w => (
                  <div key={w.label} role="row" style={{ display: 'contents' }}>
                    <div role="rowheader">{w.label}</div>
                    {w.days.map(d => (
                      <div key={d.date} role="cell" className="cell" data-b={d.pct === null ? undefined : band(d.pct)}
                        title={`${Number(d.date.slice(8, 10))} ${MONTHS[Number(d.date.slice(5, 7)) - 1]}: ${d.pct === null ? 'no records' : d.pct + '% checked in'}`}>
                        {d.pct === null ? <span className="srOnly">No records</span> : `${d.pct}%`}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <div className="lg" style={{ marginTop: 14 }}>
                <span><i style={{ '--c': '#005172' } as React.CSSProperties} />95%+</span>
                <span><i style={{ '--c': '#3D7A9B' } as React.CSSProperties} />92–94%</span>
                <span><i style={{ '--c': '#AAC4D3' } as React.CSSProperties} />89–91%</span>
                <span><i style={{ '--c': '#E6C4B2' } as React.CSSProperties} />80–88%</span>
                <span><i style={{ '--c': '#A85622' } as React.CSSProperties} />Under 80%</span>
              </div>
            </>
          ) : <Empty text={dept ? `No attendance recorded for ${dept} in the last 6 weeks.` : 'No attendance recorded in the last 6 weeks.'} />}
        </Panel>

        <Panel {...panelProps('headcount')} title="Headcount" sub="Employees at month end" icon={<TrendingUp size={18} />} action={<span className="flt">Last 12 months</span>}>
          {hasHeadcount ? (
            <>
              <div className="lg"><span><i className="ln" style={{ '--c': '#005172' } as React.CSSProperties} />Headcount</span></div>
              <HeadcountChart rows={headcount} />
            </>
          ) : <Empty text="No join dates recorded." />}
        </Panel>
      </section>

      <section className="row r3a">
        <Panel {...panelProps('workforce')} title="Workforce" sub="By department" icon={<PieChart size={18} />}>
          {workforce.length ? <Donut rows={workforce} total={activeTotal} /> : <Empty text="No employees." />}
        </Panel>

        <Panel {...panelProps('leave-taken')} title={fy === year ? 'Leave taken this year' : `Leave taken in ${fy}`} sub={`Approved days, ${fy}`} icon={<Plane size={18} />}>
          {leaveTaken.length ? (
            <div className="rgs">
              {leaveTaken.slice(0, 4).map((r, i) => (
                <div className="rgc" key={r.type}>
                  <Ring pct={Math.round((r.days / Math.max(1, leaveTotal)) * 100)} color={i % 2 ? '#A85622' : '#005172'} />
                  <div style={{ minWidth: 0 }}><strong title={r.type}>{shortLeave(r.type)}</strong><span>{plural(r.days, 'day')}</span></div>
                </div>
              ))}
            </div>
          ) : <Empty text={`No approved leave in ${fy}.`} />}
        </Panel>

        <Panel {...panelProps('leave-requests')} title="Leave requests" sub={periodWaiting ? `${periodWaiting} waiting` : PERIODS.find(p => p.value === period)!.label}
          icon={<Inbox size={18} />} action={<Link label="View all" onClick={() => onOpen('leave')} />}>
          {periodLeaves.length ? (
            <ul className="ls">
              {periodLeaves.slice(0, 4).map(l => (
                <li key={l.id}>
                  <span className="avc" style={{ background: tone(l.empName || l.empId || '?') }} aria-hidden="true">{initials(l.empName || '?')}</span>
                  <div className="lt">
                    <strong>{l.empName}</strong>
                    <small>{[shortLeave(l.type), plural(Number(l.days) || 0, 'day'), l.dept].filter(Boolean).join(' · ')}</small>
                  </div>
                  <span className={`tg ${pillFor(l.status)}`}>{l.status}</span>
                </li>
              ))}
            </ul>
          ) : <Empty text={`No leave requests ${PERIODS.find(p => p.value === period)!.label.toLowerCase()}.`} />}
        </Panel>
      </section>

      <section className="row r3">
        <Panel {...panelProps('deadlines')} title="Upcoming deadlines" sub="Next 14 days" icon={<CalendarClock size={18} />} action={<Link label="Calendar" onClick={() => onOpen('calendar')} />}>
          {deadlines.length ? (
            <ul className="dlx">
              {deadlines.slice(0, 4).map(d => {
                const t = d.daysLeft <= 2 ? 'cr' : d.daysLeft <= 7 ? 'at' : '';
                return (
                  <li key={d.kind + d.date + d.who + d.title}>
                    <span className={`dd ${t}`}><small>{MONTHS[Number(d.date.slice(5, 7)) - 1]}</small><b>{Number(d.date.slice(8, 10))}</b></span>
                    <div className="tx"><b>{d.title}</b><small>{d.who || '—'}</small></div>
                    <span className={`tg ${t || 'nu'}`}>{d.daysLeft === 0 ? 'Today' : plural(d.daysLeft, 'day')}</span>
                  </li>
                );
              })}
            </ul>
          ) : <Empty text="Nothing due in the next 14 days." />}
        </Panel>

        <Panel {...panelProps('budget')} className="bs" title="Budget snapshot" sub={`Human Resources · fiscal year ${fy}`} icon={<Wallet size={18} />}
          action={budget ? (() => { const u = budget.approved ? ((budget.spent + budget.committed) / budget.approved) * 100 : 0; return <span className={`tg ${u > 100 ? 'cr' : u > 90 ? 'at' : 'ok'}`}>{u > 100 ? 'Over budget' : u > 90 ? 'Near limit' : 'On track'}</span>; })() : undefined}>
          {budget && budget.approved > 0 ? (() => {
            const spentPct = Math.min(100, (budget.spent / budget.approved) * 100);
            const commitPct = Math.min(100 - spentPct, (budget.committed / budget.approved) * 100);
            const available = budget.approved - budget.spent - budget.committed;
            return (
              <>
                <div className="big">{aed(budget.spent)} <small>spent of {aed(budget.approved)} approved</small></div>
                <div className="bar" role="img" aria-label={`${Math.round(spentPct)}% spent, ${Math.round(commitPct)}% committed`}>
                  <i style={{ width: `${spentPct}%`, background: '#005172' }} />
                  <i style={{ width: `${commitPct}%`, background: '#AAC4D3' }} />
                </div>
                <div className="k">
                  <div><small><i style={{ background: '#005172' }} />Spent</small><b>{Math.round(spentPct)}%</b></div>
                  <div><small><i style={{ background: '#AAC4D3' }} />Committed</small><b>{aed(budget.committed)}</b></div>
                  <div><small><i style={{ background: '#ECEAE2' }} />Available</small><b style={{ color: available < 0 ? 'var(--crit)' : 'inherit' }}>{aed(available)}</b></div>
                </div>
                <div className="ft">
                  <span>{Math.round(spentPct + commitPct)}% spent or committed</span>
                  <Link label="Open in Finance" onClick={() => onOpen('finance')} />
                </div>
              </>
            );
          })() : (
            <>
              <Empty text={`No Human Resources budget set for ${fy}.`} />
              <div className="bs-empty-ft" style={{ marginTop: 10 }}><Link label="Open in Finance" onClick={() => onOpen('finance')} /></div>
            </>
          )}
        </Panel>

        <Panel {...panelProps('duty')} className="td" title="Team on duty today" sub={`All staff · ${active.length}`} icon={<Users size={18} />} action={<Link label="Roster" onClick={() => onOpen('attendance')} />}>
          {duty.length ? duty.map(g => {
            const color = { present: '#4B471A', late: '#A85622', halfDay: '#005172', onLeave: '#C6BC89', absent: '#8E2A22' }[g.key];
            return (
              <div className="grp" key={g.key}>
                <div className="gl2"><b style={{ color }}>{g.people.length}</b><small>{g.label}</small></div>
                <div className="stack">
                  {g.people.slice(0, 5).map(p => <span key={p.id} style={{ background: tone(p.name) }} title={p.name}>{p.initials}</span>)}
                  {g.people.length > 5 && <span className="more">+{g.people.length - 5}</span>}
                </div>
              </div>
            );
          }) : <Empty text="No attendance recorded today." />}
        </Panel>
      </section>
    </div>
  );
}
