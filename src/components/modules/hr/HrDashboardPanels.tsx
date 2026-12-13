'use client';
import React, { useId, useMemo, useState } from 'react';
import { CalendarDays, ChevronRight, Clock, Inbox, TrendingUp, Users, UserCheck } from 'lucide-react';
import type { AttendanceRecord, Employee, LeaveRequest } from '@/types';
import {
  attendanceHeatmap, headcountByMonth, initials, leaveTakenByType, teamOnDuty, upcomingDeadlines, workforceByDepartment,
  type HrDocument,
} from '@/lib/hr-dashboard';
import { statusTone } from '@/lib/status-tone';
import styles from './HrDashboardPanels.module.css';

type Props = {
  employees: readonly Employee[];
  attendance: readonly AttendanceRecord[];
  leaves: readonly LeaveRequest[];
  documents: readonly HrDocument[];
  today: string;
  onOpenLeave?: () => void;
};

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthLabel = (ym: string) => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;
const shortDate = (d: string) => `${Number(d.slice(8, 10))} ${monthLabel(d)}`;
/** Prototype legend bands. */
const band = (pct: number) => (pct >= 95 ? 'b5' : pct >= 92 ? 'b4' : pct >= 89 ? 'b3' : pct >= 80 ? 'b2' : 'low');
/** Avatar colour follows the person (stable hash), never their position in a list. */
const AVATAR_TONES = 5;
const avatarTone = (key: string) => [...key].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % AVATAR_TONES;
const shortLeave = (type: string) => type.replace(/\s+Leave$/i, '');

function Panel({ title, sub, icon, action, className, children }: { title: string; sub?: string; icon: React.ReactNode; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section className={`${styles.panel} ${className ?? ''}`} aria-labelledby={id}>
      <header className={styles.head}>
        <span className={styles.headIcon} aria-hidden="true">{icon}</span>
        <div className={styles.headText}>
          <h3 id={id}>{title}</h3>
          {sub && <p>{sub}</p>}
        </div>
        {action && <div className={styles.headAction}>{action}</div>}
      </header>
      {children}
    </section>
  );
}

const Empty = ({ text }: { text: string }) => <p className={styles.empty}>{text}</p>;
const Avatar = ({ name, label }: { name: string; label?: string }) =>
  <span className={styles.avatar} data-tone={avatarTone(name)} title={name} aria-hidden={label ? undefined : true}>{label ?? initials(name || '?')}</span>;

/* ── Headcount line chart (single series, values on hover and at the latest point) ── */
function HeadcountChart({ rows }: { rows: { month: string; count: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 560, H = 250, L = 40, R = 16, T = 16, B = 30;
  const counts = rows.map(r => r.count);
  let lo = Math.min(...counts), hi = Math.max(...counts);
  const pad = Math.max(1, Math.ceil((hi - lo) * 0.15));
  lo = Math.max(0, lo - pad); hi = hi + pad;
  const step = Math.max(1, Math.ceil((hi - lo) / 5));
  const ticks: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= hi; v += step) ticks.push(v);
  const yMin = ticks[0], yMax = Math.max(ticks[ticks.length - 1], yMin + 1);
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, rows.length - 1);
  const y = (v: number) => T + (1 - (v - yMin) / (yMax - yMin)) * (H - T - B);
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.count).toFixed(1)}`).join(' ');
  const area = `${line} L${x(rows.length - 1).toFixed(1)},${H - B} L${x(0).toFixed(1)},${H - B} Z`;
  const active = hover ?? rows.length - 1;
  const a = rows[active];
  const tipLeft = Math.min(Math.max(x(active) / W, 0.18), 0.82);
  return (
    <div className={styles.lineWrap}>
      <p className={styles.seriesKey}><i aria-hidden="true" />Headcount</p>
      <div className={styles.lineBox}>
        <svg viewBox={`0 0 ${W} ${H}`} className={styles.lineSvg} role="img" aria-label={`Headcount by month, ${rows[0].count} to ${a.count}`} onMouseLeave={() => setHover(null)}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={styles.grid} />
              <text x={L - 8} y={y(t) + 4} textAnchor="end" className={styles.axis}>{t}</text>
            </g>
          ))}
          <path d={area} className={styles.area} />
          <path d={line} className={styles.line} />
          <line x1={x(active)} x2={x(active)} y1={T} y2={H - B} className={styles.cursor} />
          {rows.map((r, i) => (
            <g key={r.month}>
              <circle cx={x(i)} cy={y(r.count)} r={i === active ? 5 : 3.5} className={i === active ? styles.pointActive : styles.point} />
              <text x={x(i)} y={H - 8} textAnchor="middle" className={styles.axis}>{monthLabel(r.month)}</text>
              <rect x={x(i) - (W - L - R) / rows.length / 2} y={T} width={(W - L - R) / rows.length} height={H - T - B} fill="transparent"
                onMouseEnter={() => setHover(i)}><title>{`${FULL_MONTHS[Number(r.month.slice(5, 7)) - 1]} ${r.month.slice(0, 4)}: ${r.count}`}</title></rect>
            </g>
          ))}
        </svg>
        <div className={styles.tip} style={{ left: `${tipLeft * 100}%` }} aria-live="polite">
          <b>{FULL_MONTHS[Number(a.month.slice(5, 7)) - 1]} {a.month.slice(0, 4)}</b>
          <span><i aria-hidden="true" />Headcount <strong>{a.count}</strong></span>
        </div>
      </div>
    </div>
  );
}

/* ── Workforce donut ── */
function Donut({ rows, total }: { rows: { label: string; count: number }[]; total: number }) {
  const R = 64, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className={styles.donutWrap}>
      <div className={styles.donut}>
        <svg viewBox="0 0 160 160" role="img" aria-label={`Active staff by department, ${total} in total`}>
          <circle cx="80" cy="80" r={R} className={styles.donutTrack} />
          {rows.map((r, i) => {
            const len = (r.count / total) * C;
            const seg = <circle key={r.label} cx="80" cy="80" r={R} className={styles.donutSeg} data-slot={i}
              strokeDasharray={`${Math.max(0, len - (rows.length > 1 ? 2 : 0))} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)"><title>{`${r.label}: ${r.count}`}</title></circle>;
            offset += len;
            return seg;
          })}
        </svg>
        <span className={styles.donutCenter}><b>{total}</b><small>employees</small></span>
      </div>
      <ul className={styles.donutLegend}>
        {rows.map((r, i) => (
          <li key={r.label}><i data-slot={i} aria-hidden="true" /><span>{r.label}</span><b>{r.count}</b></li>
        ))}
      </ul>
    </div>
  );
}

/* ── Leave share rings ── */
function Ring({ pct }: { pct: number }) {
  const R = 20, C = 2 * Math.PI * R;
  return (
    <span className={styles.ring} aria-hidden="true">
      <svg viewBox="0 0 50 50"><circle cx="25" cy="25" r={R} className={styles.ringTrack} />
        <circle cx="25" cy="25" r={R} className={styles.ringFill} strokeDasharray={`${(pct / 100) * C} ${C}`} transform="rotate(-90 25 25)" /></svg>
      <b>{pct}%</b>
    </span>
  );
}

export default function HrDashboardPanels({ employees, attendance, leaves, documents, today, onOpenLeave }: Props) {
  const heat = useMemo(() => attendanceHeatmap(attendance, today), [attendance, today]);
  const headcount = useMemo(() => headcountByMonth(employees, today), [employees, today]);
  const workforce = useMemo(() => workforceByDepartment(employees, 4), [employees]);
  const leaveTaken = useMemo(() => leaveTakenByType(leaves, today), [leaves, today]);
  const deadlines = useMemo(() => upcomingDeadlines({ employees, leaves, documents }, today), [employees, leaves, documents, today]);
  const duty = useMemo(() => teamOnDuty(attendance, leaves, employees, today), [attendance, leaves, employees, today]);
  const latestLeave = useMemo(() => [...leaves].sort((a, b) => String(b.from).localeCompare(String(a.from))).slice(0, 4), [leaves]);

  const hasHeadcount = headcount.some(h => h.count > 0);
  const activeTotal = workforce.reduce((n, r) => n + r.count, 0);
  const leaveTotal = leaveTaken.reduce((n, r) => n + r.days, 0);
  const waiting = leaves.filter(l => l.status === 'Pending').length;
  const dutyTotal = duty.reduce((n, g) => n + g.people.length, 0);

  return (
    <div className={styles.root}>
      <div className={`${styles.row} ${styles.rowWide}`}>
        <Panel title="Attendance by day" sub="Share of staff checked in, last 6 weeks" icon={<CalendarDays size={18} />}>
          {heat.hasData ? (
            <>
              <div className={styles.heat} role="table" aria-label="Attendance by day">
                <div role="row" className={styles.heatRow}>
                  <span role="columnheader" className={styles.heatCorner}><span className={styles.srOnly}>Week</span></span>
                  {DAYS.map(d => <span key={d} role="columnheader" className={styles.heatDay}>{d}</span>)}
                </div>
                {heat.weeks.map(w => (
                  <div key={w.label} role="row" className={styles.heatRow}>
                    <span role="rowheader" className={styles.heatWeek}>{w.label}</span>
                    {w.days.map(d => (
                      <span key={d.date} role="cell" className={styles.cell} data-band={d.pct === null ? 'none' : band(d.pct)}
                        title={`${shortDate(d.date)}: ${d.pct === null ? 'no records' : d.pct + '% checked in'}`}>
                        {d.pct === null ? <span className={styles.srOnly}>No records</span> : `${d.pct}%`}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
              <p className={styles.legend}>
                <span><i data-band="b5" />95%+</span><span><i data-band="b4" />92–94%</span><span><i data-band="b3" />89–91%</span><span><i data-band="b2" />80–88%</span><span><i data-band="low" />Under 80%</span>
              </p>
            </>
          ) : <Empty text="No attendance recorded in the last 6 weeks." />}
        </Panel>

        <Panel title="Headcount" sub="Employees at month end" icon={<TrendingUp size={18} />}
          action={<span className={styles.chip}>Last 12 months</span>}>
          {hasHeadcount ? <HeadcountChart rows={headcount} /> : <Empty text="No join dates recorded." />}
        </Panel>
      </div>

      <div className={`${styles.row} ${styles.rowThree}`}>
        <Panel title="Workforce" sub="By department" icon={<Users size={18} />}>
          {workforce.length ? <Donut rows={workforce} total={activeTotal} /> : <Empty text="No employees." />}
        </Panel>

        <Panel title="Leave taken this year" sub={`Approved days, ${today.slice(0, 4)}`} icon={<CalendarDays size={18} />}>
          {leaveTaken.length ? (
            <ul className={styles.rings}>
              {leaveTaken.slice(0, 4).map(r => (
                <li key={r.type} className={styles.ringCard} title={`${r.type}: ${r.days} days`}>
                  <Ring pct={Math.round((r.days / Math.max(1, leaveTotal)) * 100)} />
                  <span className={styles.ringText}><b>{shortLeave(r.type)}</b><small>{r.days.toLocaleString('en-AE')} {r.days === 1 ? 'day' : 'days'}</small></span>
                </li>
              ))}
            </ul>
          ) : <Empty text="No approved leave this year." />}
        </Panel>

        <Panel title="Leave requests" sub={waiting ? `${waiting} waiting` : 'Latest requests'} icon={<Inbox size={18} />}
          action={onOpenLeave && leaves.length ? <button type="button" className={styles.link} onClick={onOpenLeave}>View all<ChevronRight size={15} aria-hidden="true" /></button> : undefined}>
          {latestLeave.length ? (
            <ul className={styles.list}>
              {latestLeave.map(l => (
                <li key={l.id} className={styles.item}>
                  <Avatar name={l.empName || '?'} />
                  <span className={styles.itemText}>
                    <b>{l.empName}</b>
                    <small>{shortLeave(l.type)} · {l.days} {Number(l.days) === 1 ? 'day' : 'days'} · {l.dept}</small>
                  </span>
                  <span className={styles.pill} data-tone={statusTone(l.status)}>{l.status}</span>
                </li>
              ))}
            </ul>
          ) : <Empty text="No leave requests." />}
        </Panel>
      </div>

      <div className={`${styles.row} ${styles.rowTwo}`}>
        <Panel title="Upcoming deadlines" sub="Next 14 days" icon={<Clock size={18} />}>
          {deadlines.length ? (
            <ul className={styles.list}>
              {deadlines.slice(0, 6).map(d => (
                <li key={d.kind + d.date + d.who + d.title} className={styles.item}>
                  <span className={styles.date}><b>{Number(d.date.slice(8, 10))}</b><small>{monthLabel(d.date)}</small></span>
                  <span className={styles.itemText}><b>{d.title}</b><small>{d.who || '—'}</small></span>
                  <span className={styles.pill} data-tone={d.daysLeft <= 3 ? 'bad' : d.daysLeft <= 7 ? 'warn' : 'neutral'}>
                    {d.daysLeft === 0 ? 'Today' : `${d.daysLeft} ${d.daysLeft === 1 ? 'day' : 'days'}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty text="Nothing due in the next 14 days." />}
        </Panel>

        <Panel title="Team on duty today" sub={dutyTotal ? `Recorded today · ${dutyTotal}` : 'Recorded today'} icon={<UserCheck size={18} />}>
          {duty.length ? (
            <ul className={styles.list}>
              {duty.map(g => (
                <li key={g.key} className={styles.group}>
                  <span className={styles.groupCount} data-key={g.key}><b>{g.people.length}</b><small>{g.label}</small></span>
                  <span className={styles.stack}>
                    {g.people.slice(0, 5).map(p => <Avatar key={p.id} name={p.name} label={p.initials} />)}
                    {g.people.length > 5 && <span className={`${styles.avatar} ${styles.more}`}>+{g.people.length - 5}</span>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <Empty text="No attendance recorded today." />}
        </Panel>
      </div>
    </div>
  );
}

