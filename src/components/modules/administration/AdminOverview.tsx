'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle, ArrowRight, Bell, CalendarDays, Check, ChevronRight, Clock,
  FileText, Inbox, Mail, PenLine, Plus, RefreshCw, Send, Settings2, Shield,
  Upload, UserCheck, Users, FileSpreadsheet, FileDown, Activity, Layers,
} from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import type { AdminDocument, AdminLetter, AdminMeeting, AdminTask } from '@/types';

/**
 * Administration overview — rebuilt against design-mockups/prototype/15-Administration.html.
 * Same composition as the design: head + period controls, six KPI cards,
 * "needs my action", quick actions, then three columns of detail.
 * Every number is derived from the module's own records; no sample figures.
 */

type Period = 'month' | 'quarter' | 'year';

const PERIOD_LABEL: Record<Period, string> = {
  month: 'This month',
  quarter: 'This quarter',
  year: 'This year',
};

interface Props {
  letters: AdminLetter[];
  meetings: AdminMeeting[];
  documents: AdminDocument[];
  tasks: AdminTask[];
  onNewLetter: () => void;
  onReceiveLetter: () => void;
  onScheduleMeeting: () => void;
  onUploadDocument: () => void;
  onOpenApprovals: () => void;
  onOpenView: (view: string) => void;
  onExportExcel?: () => void;
  onExportPdf?: () => void;
}

/* ---------- date helpers ---------- */
const parseDay = (value?: string) => {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
};

function inPeriod(value: string | undefined, period: Period, now = new Date()) {
  const d = parseDay(value);
  if (!d) return false;
  if (period === 'year') return d.getFullYear() === now.getFullYear();
  if (period === 'quarter') {
    const diff = (now.getMonth() - d.getMonth() + 12) % 12;
    return d.getFullYear() === now.getFullYear() && diff < 3;
  }
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

const monthName = (d: Date) => d.toLocaleString('en', { month: 'short' });

/* ---------- small chart pieces ---------- */
function GroupedBars({ rows }: { rows: { label: string; a: number; b: number }[] }) {
  const max = Math.max(4, ...rows.map(r => Math.max(r.a, r.b)));
  const step = Math.ceil(max / 4 / 5) * 5;
  const top = step * 4;
  const width = 420;
  const height = 190;
  const left = 28;
  const bottom = 26;
  const plotW = width - left - 8;
  const plotH = height - bottom - 8;
  const slot = plotW / Math.max(1, rows.length);
  const barW = Math.min(11, slot / 3.2);
  const gridValues = [0, 1, 2, 3, 4].map(i => i * step);
  return (
    <svg className="f360-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Letters handled per month, incoming and outgoing">
      <defs>
        {/* Outgoing bars carry a hatch so the two series differ without colour. */}
        <pattern id="f360Hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="var(--f360-sun)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="rgba(255,255,255,.55)" strokeWidth="2" />
        </pattern>
      </defs>
      {gridValues.map(v => {
        const y = 8 + plotH - (v / top) * plotH;
        return (
          <g key={v}>
            <line className="grid" x1={left} x2={width - 8} y1={y} y2={y} />
            <text className="axis" x={left - 8} y={y + 4} textAnchor="end">{v}</text>
          </g>
        );
      })}
      {rows.map((row, i) => {
        const x = left + i * slot + slot / 2;
        const ha = (row.a / top) * plotH;
        const hb = (row.b / top) * plotH;
        return (
          <g key={row.label}>
            <rect x={x - barW - 1} y={8 + plotH - ha} width={barW} height={ha} rx="2" fill="var(--f360-ocean)" />
            <rect x={x + 1} y={8 + plotH - hb} width={barW} height={hb} rx="2" fill="url(#f360Hatch)" stroke="var(--f360-sun)" strokeWidth="1" />
            <text className="axis" x={x} y={height - 8} textAnchor="middle">{row.label}</text>
          </g>
        );
      })}
      <line x1={left} x2={width - 8} y1={8 + plotH} y2={8 + plotH} stroke="#DAD7CB" />
    </svg>
  );
}

function AreaLine({ rows }: { rows: { label: string; v: number }[] }) {
  const width = 620;
  const height = 210;
  const left = 34;
  const bottom = 26;
  const plotW = width - left - 12;
  const plotH = height - bottom - 14;
  const max = Math.max(4, ...rows.map(r => r.v));
  const step = Math.max(1, Math.ceil(max / 4));
  const top = step * 4;
  const x = (i: number) => left + (rows.length <= 1 ? plotW / 2 : (i * plotW) / (rows.length - 1));
  const y = (v: number) => 10 + plotH - (v / top) * plotH;
  const line = rows.map((r, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(r.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(rows.length - 1).toFixed(1)},${(10 + plotH).toFixed(1)} L${x(0).toFixed(1)},${(10 + plotH).toFixed(1)} Z`;
  return (
    <svg className="f360-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Letters per month">
      <defs>
        <linearGradient id="f360Area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#005172" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#005172" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map(i => {
        const v = i * step;
        return (
          <g key={i}>
            <line className="grid" x1={left} x2={width - 12} y1={y(v)} y2={y(v)} />
            <text className="axis" x={left - 8} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        );
      })}
      {rows.length > 1 && <path d={area} fill="url(#f360Area)" />}
      <path d={line} fill="none" stroke="var(--f360-ocean)" strokeWidth="2" strokeLinejoin="round" />
      {rows.map((r, i) => (
        <g key={r.label}>
          <circle cx={x(i)} cy={y(r.v)} r="2.6" fill="#fff" stroke="var(--f360-ocean)" strokeWidth="2" />
          <text className="axis" x={x(i)} y={height - 8} textAnchor="middle">{r.label}</text>
        </g>
      ))}
    </svg>
  );
}

/* ---------- component ---------- */
export default function AdminOverview({
  letters, meetings, documents, tasks,
  onNewLetter, onReceiveLetter, onScheduleMeeting, onUploadDocument,
  onOpenApprovals, onOpenView, onExportExcel, onExportPdf,
}: Props) {
  const [period, setPeriod] = useState<Period>('year');
  const [fiscalYear, setFiscalYear] = useState(String(new Date().getFullYear()));
  const [directory, setDirectory] = useState<{ username: string; role: string; status?: string }[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/auth/users')
      .then(r => (r && r.ok ? r.json() : null))
      .then(d => { if (!cancelled && Array.isArray(d?.users)) setDirectory(d.users); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoadingDirectory(false); });
    return () => { cancelled = true; };
  }, []);

  const now = useMemo(() => new Date(), []);
  const fiscalStart = useMemo(() => Number(fiscalYear) || now.getFullYear(), [fiscalYear, now]);
  const periodRef = useMemo(() => new Date(fiscalStart, now.getMonth(), 1), [fiscalStart, now]);
  const periodLetters = useMemo(
    () => letters.filter(l => inPeriod(l.date, period, periodRef)),
    [letters, period, periodRef],
  );

  /* The previous window of the same length, for an honest period-on-period delta. */
  const previousLetters = useMemo(() => {
    const back = period === 'month' ? 1 : period === 'quarter' ? 3 : 12;
    const ref = new Date(periodRef.getFullYear(), periodRef.getMonth() - back, 1);
    return letters.filter(l => inPeriod(l.date, period, ref));
  }, [letters, period, periodRef]);

  const pendingApproval = letters.filter(l => l.status === 'Pending Manager Approval' || l.status === 'Resubmitted');
  const overdue = letters.filter(l => {
    const d = parseDay(l.date);
    if (!d) return false;
    const age = (now.getTime() - d.getTime()) / 86400000;
    return age > 14 && !['Approved', 'Sent', 'Archived', 'Completed'].includes(l.status);
  });
  const previousPending = previousLetters.filter(l => l.status === 'Pending Manager Approval' || l.status === 'Resubmitted').length;
  const previousOverdue = previousLetters.filter(l => {
    const d = parseDay(l.date);
    if (!d) return false;
    const age = (now.getTime() - d.getTime()) / 86400000;
    return age > 14 && !['Approved', 'Sent', 'Archived', 'Completed'].includes(l.status);
  }).length;
  const periodDelta = (current: number, previous: number) => ({
    value: current - previous,
    label: period === 'month' ? 'vs last month' : period === 'quarter' ? 'vs last quarter' : 'vs last year',
  });
  const returned = letters.filter(l => l.status === 'Returned for Correction' || l.status === 'Rejected');
  const openTasks = tasks.filter(t => !['Completed', 'Done', 'Closed'].includes(String(t.status)));
  const meetingsNeedingMinutes = meetings.filter(m => {
    const d = parseDay(m.date);
    return !m.minutes && d && d.getTime() < now.getTime() && !['Closed', 'Cancelled', 'Completed'].includes(String(m.status));
  });
  const upcoming = meetings
    .filter(m => { const d = parseDay(m.date); return d && d.getTime() >= now.getTime() - 86400000; })
    .sort((a, b) => (parseDay(a.date)!.getTime() - parseDay(b.date)!.getTime()));
  const activeUsers = directory.filter(u => !u.status || u.status === 'Active');
  const roles = new Set(directory.map(u => u.role).filter(Boolean));

  /* Charts read "recent activity": anchor the window on the newest letter on
     file (never later than today), so a quiet month does not blank the chart. */
  const anchor = useMemo(() => {
    const latest = letters
      .map(l => parseDay(l.date))
      .filter((d): d is Date => Boolean(d))
      .sort((a, b) => b.getTime() - a.getTime())[0];
    if (!latest) return now;
    return latest.getTime() > now.getTime() ? now : latest;
  }, [letters, now]);

  /* six-month letter volume, split by direction */
  const monthly = useMemo(() => {
    const out: { label: string; a: number; b: number }[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const inMonth = letters.filter(l => (l.date || '').startsWith(key));
      const incoming = inMonth.filter(l => /incoming/i.test(String(l.direction || l.type))).length;
      out.push({ label: monthName(d), a: incoming, b: inMonth.length - incoming });
    }
    return out;
  }, [letters, anchor]);

  const twelveMonths = useMemo(() => {
    const out: { label: string; v: number }[] = [];
    for (let i = 11; i >= 0; i -= 1) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      out.push({ label: monthName(d), v: letters.filter(l => (l.date || '').startsWith(key)).length });
    }
    return out;
  }, [letters, anchor]);

  const statusBreakdown = useMemo(() => {
    const groups: { key: string; label: string; color: string; match: (s: string) => boolean }[] = [
      { key: 'approved', label: 'Approved / sent', color: 'var(--f360-ocean)', match: s => /approved|sent|completed/i.test(s) },
      { key: 'pending', label: 'Pending approval', color: 'var(--f360-sun)', match: s => /pending|resubmitted/i.test(s) },
      { key: 'draft', label: 'Draft', color: 'var(--f360-dune)', match: s => /draft|new/i.test(s) },
      { key: 'returned', label: 'Returned / rejected', color: 'var(--f360-crit)', match: s => /returned|rejected/i.test(s) },
    ];
    const total = Math.max(1, letters.length);
    return groups.map(g => ({
      ...g,
      count: letters.filter(l => g.match(String(l.status))).length,
      pct: Math.round((letters.filter(l => g.match(String(l.status))).length / total) * 100),
    }));
  }, [letters]);

  const recent = useMemo(() => (
    [...letters]
      .sort((a, b) => (parseDay(b.date)?.getTime() ?? 0) - (parseDay(a.date)?.getTime() ?? 0))
      .slice(0, 5)
  ), [letters]);

  const attention = [
    { id: 'approvals', label: 'Letters awaiting approval', hint: 'Waiting on a decision', count: pendingApproval.length, tone: 'at' as const },
    { id: 'outgoing-letters', label: 'Letters overdue a reply', hint: 'Older than 14 days', count: overdue.length, tone: 'cr' as const },
    { id: 'outgoing-letters', label: 'Returned for correction', hint: 'Sent back by a reviewer', count: returned.length, tone: 'at' as const },
    { id: 'meetings', label: 'Meetings needing minutes', hint: 'No minutes recorded', count: meetingsNeedingMinutes.length, tone: 'in' as const },
    { id: 'meetings', label: 'Open action items', hint: 'Assigned across the team', count: openTasks.length, tone: 'ok' as const },
  ];

  const actions = [
    { label: `${pendingApproval.length} letters to sign`, hint: 'Awaiting your approval', cta: 'Sign', tone: 'at' as const, primary: true, run: onOpenApprovals, icon: <PenLine size={17} /> },
    { label: `${overdue.length} letters overdue a reply`, hint: 'Chase the recipient', cta: 'Review', tone: 'cr' as const, primary: false, run: () => onOpenView('outgoing-letters'), icon: <Mail size={17} /> },
    { label: `${meetingsNeedingMinutes.length} meetings need minutes`, hint: 'Record what was agreed', cta: 'Open', tone: 'in' as const, primary: false, run: () => onOpenView('meetings'), icon: <CalendarDays size={17} /> },
    { label: `${openTasks.length} action items open`, hint: 'Across meetings and letters', cta: 'Review', tone: 'ok' as const, primary: false, run: () => onOpenView('meetings'), icon: <Check size={17} /> },
  ];

  const waitingCount = actions.filter(a => !a.label.startsWith('0 ')).length;

  const daysUntil = (date: string) => {
    const d = parseDay(date);
    if (!d) return null;
    const diff = Math.ceil((d.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86400000);
    return diff;
  };

  return (
    <div className="f360-page">
      {/* head */}
      <div className="f360-head">
        <div className="f360-head-main">
          <span className="f360-head-icon"><Settings2 size={26} /></span>
          <div>
            <h1>Administration</h1>
            <p>Letters, users, access and system health</p>
          </div>
        </div>
        <div className="f360-head-actions">
          <label className="f360-field">
            <small>Reporting period</small>
            <select value={period} onChange={e => setPeriod(e.target.value as Period)} aria-label="Reporting period">
              <option value="month">This month</option>
              <option value="quarter">This quarter</option>
              <option value="year">This year</option>
            </select>
          </label>
          <label className="f360-field">
            <small>Fiscal year</small>
            <select value={fiscalYear} onChange={e => setFiscalYear(e.target.value)} aria-label="Fiscal year">
              {[0, 1, 2].map(offset => {
                const year = String(now.getFullYear() - offset);
                return <option key={year} value={year}>{year}</option>;
              })}
            </select>
          </label>
          <button type="button" className="btn btn-secondary" onClick={() => setDirectory(prev => [...prev])} title="Refresh directory">
            <RefreshCw size={16} /> Refresh
          </button>
          {onExportExcel && (
            <button type="button" className="btn btn-excel" onClick={onExportExcel} title="Export to Excel">
              <FileSpreadsheet size={16} /> Excel
            </button>
          )}
          {onExportPdf && (
            <button type="button" className="btn btn-pdf" onClick={onExportPdf} title="Print or save as PDF">
              <FileDown size={16} /> PDF
            </button>
          )}
        </div>
      </div>

      {/* KPI cards */}
      <div className="f360-kpis" style={{ gridTemplateColumns: 'repeat(6, minmax(0, 1fr))' }}>
        {[
          { label: 'Active users', value: loadingDirectory ? '—' : activeUsers.length, icon: <Users size={16} />, tone: 'ok' as const, foot: `${directory.length} in directory` },
          { label: 'Roles', value: loadingDirectory ? '—' : roles.size, icon: <Shield size={16} />, tone: 'ok' as const, foot: 'Distinct access roles' },
          { label: 'Letters this period', value: periodLetters.length, icon: <Mail size={16} />, tone: 'in' as const, foot: PERIOD_LABEL[period], delta: periodDelta(periodLetters.length, previousLetters.length), deltaTone: 'in' as const },
          { label: 'Letters to sign', value: pendingApproval.length, icon: <PenLine size={16} />, tone: 'at' as const, foot: 'Waiting on you', delta: periodDelta(pendingApproval.length, previousPending), deltaTone: pendingApproval.length > previousPending ? 'b' as const : 'g' as const },
          { label: 'Overdue replies', value: overdue.length, icon: <Clock size={16} />, tone: 'at' as const, foot: 'Older than 14 days', delta: periodDelta(overdue.length, previousOverdue), deltaTone: overdue.length > previousOverdue ? 'b' as const : 'g' as const },
          { label: 'Open action items', value: openTasks.length, icon: <Check size={16} />, tone: 'cr' as const, foot: 'Across the team' },
        ].map(kpi => (
          <div key={kpi.label} className="f360-kpi">
            <div className="f360-kpi-top">
              <span className={`f360-kpi-icon ${kpi.tone}`}>{kpi.icon}</span>
              <i className={`f360-kpi-dot ${kpi.tone}`} aria-hidden="true" />
            </div>
            <div className="f360-kpi-label">{kpi.label}</div>
            <div className="f360-kpi-value">{kpi.value}</div>
            <div className="f360-kpi-foot">
              {kpi.delta && kpi.delta.value !== 0 ? (
                <>
                  <span className={`f360-delta ${(kpi as { deltaTone?: string }).deltaTone || (kpi.delta.value < 0 ? 'g' : 'b')}`}>
                    {kpi.delta.value > 0 ? '+' : '−'}{Math.abs(kpi.delta.value)}
                  </span>
                  {kpi.delta.label}
                </>
              ) : kpi.foot}
            </div>
          </div>
        ))}
      </div>

      {/* needs my action */}
      <div className="f360-pane" style={{ marginBottom: 16 }}>
        <div className="f360-pane-head">
          <div>
            <h3>Needs my action</h3>
            <p>{waitingCount === 0 ? 'Nothing is waiting for you' : `${waitingCount} item${waitingCount === 1 ? '' : 's'} waiting for you`}</p>
          </div>
          <div className="f360-pane-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onOpenApprovals}>
              All my tasks <ArrowRight size={15} />
            </button>
          </div>
        </div>
        <div className="f360-actions" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
          {actions.map(action => (
            <div key={action.label} className="f360-action">
              <span className={`f360-list-icon ${action.tone}`}>{action.icon}</span>
              <div>
                <b>{action.label}</b>
                <small>{action.hint}</small>
              </div>
              <button
                type="button"
                className={`btn ${action.primary && pendingApproval.length > 0 ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                style={{ gridColumn: 2, justifySelf: 'start' }}
                onClick={action.run}
              >
                {action.cta}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* quick actions */}
      <div className="f360-quick">
        <h2>Quick actions</h2>
        <button type="button" className="btn btn-primary" onClick={onNewLetter}>
          <Plus size={17} /> New letter
        </button>
        <button type="button" className="btn btn-secondary" onClick={onReceiveLetter}>
          <Inbox size={16} /> Receive letter
        </button>
        <button type="button" className="btn btn-secondary" onClick={onScheduleMeeting}>
          <CalendarDays size={16} /> Schedule meeting
        </button>
        <button type="button" className="btn btn-secondary" onClick={onUploadDocument}>
          <Upload size={16} /> Upload document
        </button>
        <button type="button" className="btn btn-secondary" onClick={onOpenApprovals}>
          <Bell size={16} /> Approvals
          <span className="count is-alert">{pendingApproval.length}</span>
        </button>
      </div>

      {/* three columns */}
      <div className="f360-row" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><AlertTriangle size={18} /></span>
            <div><h3>Needs attention</h3></div>
          </div>
          <ul className="f360-list">
            {attention.map(row => (
              <li key={row.label}>
                <span className={`f360-list-icon ${row.tone}`}><FileText size={16} /></span>
                <span className="f360-list-text"><strong>{row.label}</strong><small>{row.hint}</small></span>
                <span className="f360-count">{row.count}</span>
                <button type="button" aria-label={`Open ${row.label}`} className="f360-chevron" onClick={() => onOpenView(row.id)}
                  style={{ background: 'none', border: 0, padding: 0, display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
                  <ChevronRight size={16} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><Mail size={18} /></span>
            <div>
              <h3>Letters handled</h3>
              <p>Incoming and outgoing per month</p>
            </div>
          </div>
          <div className="f360-legend">
            <span><i style={{ background: 'var(--f360-ocean)' }} />Incoming</span>
            <span><i style={{ background: 'repeating-linear-gradient(45deg, var(--f360-sun) 0 2px, #f8d6c4 2px 4px)' }} />Outgoing</span>
          </div>
          <GroupedBars rows={monthly} />
        </div>

        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><Layers size={18} /></span>
            <div>
              <h3>Correspondence by status</h3>
              <p>Share of every letter on file</p>
            </div>
          </div>
          <div className="f360-bars" style={{ marginTop: 6 }}>
            {statusBreakdown.map(row => (
              <div key={row.key}>
                <div className="f360-bar-row"><span>{row.label}</span><strong>{row.pct}%</strong></div>
                <div className="f360-bar"><i style={{ width: `${row.pct}%`, background: row.color }} /></div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* two columns */}
      <div className="f360-row" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><Activity size={18} /></span>
            <div>
              <h3>Letter volume</h3>
              <p>Last 12 months</p>
            </div>
            <div className="f360-pane-actions">
              <span className="chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid var(--f360-line)', borderRadius: 9, padding: '6px 10px', fontSize: 12, background: '#fff' }}>
                Last 12 months
              </span>
            </div>
          </div>
          <AreaLine rows={twelveMonths} />
        </div>

        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><Clock size={18} /></span>
            <div><h3>Recent correspondence</h3></div>
            <div className="f360-pane-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenView('outgoing-letters')}>
                View all <ArrowRight size={15} />
              </button>
            </div>
          </div>
          <ul className="f360-list">
            {recent.length === 0 && <li><span className="f360-list-text"><small>No letters recorded yet.</small></span></li>}
            {recent.map(letter => (
              <li key={letter.id}>
                <span className="f360-list-icon in"><Mail size={16} /></span>
                <span className="f360-list-text">
                  <strong>{letter.subject}</strong>
                  <small>{letter.letterNo} · {letter.date} · {letter.recipient}</small>
                </span>
                <span className={`f360-pill ${/approved|sent|completed/i.test(String(letter.status)) ? 'ok' : /pending|resubmitted/i.test(String(letter.status)) ? 'at' : /rejected|returned/i.test(String(letter.status)) ? 'cr' : 'nu'}`}>
                  {letter.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* two columns */}
      <div className="f360-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><CalendarDays size={18} /></span>
            <div><h3>Upcoming meetings</h3><p>Next scheduled</p></div>
            <div className="f360-pane-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenView('meetings')}>
                Calendar <ArrowRight size={15} />
              </button>
            </div>
          </div>
          <ul className="f360-list">
            {upcoming.length === 0 && <li><span className="f360-list-text"><small>No meetings scheduled.</small></span></li>}
            {upcoming.slice(0, 4).map(meeting => {
              const d = parseDay(meeting.date);
              const days = daysUntil(meeting.date);
              return (
                <li key={meeting.id}>
                  <span className={`f360-date ${days !== null && days <= 2 ? 'at' : ''}`}>
                    <small>{d ? monthName(d) : '—'}</small>
                    <b>{d ? d.getDate() : '—'}</b>
                  </span>
                  <span className="f360-list-text">
                    <strong>{meeting.title}</strong>
                    <small>{meeting.time || '—'} · {meeting.location || 'No location'}</small>
                  </span>
                  <span className="f360-pill nu">{days === null ? '—' : days <= 0 ? 'today' : `${days} day${days === 1 ? '' : 's'}`}</span>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="f360-pane">
          <div className="f360-pane-head">
            <span className="f360-pane-icon"><FileText size={18} /></span>
            <div><h3>Latest documents</h3><p>Recently uploaded</p></div>
            <div className="f360-pane-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onOpenView('documents')}>
                View all <ArrowRight size={15} />
              </button>
            </div>
          </div>
          <ul className="f360-list">
            {documents.length === 0 && <li><span className="f360-list-text"><small>No documents uploaded yet.</small></span></li>}
            {documents.slice(0, 4).map(doc => (
              <li key={doc.id}>
                <span className="f360-list-icon in"><FileText size={16} /></span>
                <span className="f360-list-text">
                  <strong>{doc.name}</strong>
                  <small>{String(doc.category || 'Document')} · {String(doc.uploadDate || '—')}</small>
                </span>
                <span className="f360-pill nu">{String(doc.size || '—')}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p className="f360-foot">FAC 360 Enterprise ERP · Administration</p>
    </div>
  );
}
