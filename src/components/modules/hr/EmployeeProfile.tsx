'use client';

import { useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import type { EmployeeProfile as Profile } from '@/lib/employee-profile';
import type { RagTone } from '@/lib/strategy-kpi-rules';
import s from './EmployeeProfile.module.css';

interface Props {
  empId: string;
  onBack: () => void;
  onEdit?: () => void;
  /** Changes when the employee list is saved, so the profile reloads after an edit. */
  refresh?: unknown;
}

type Tab = 'overview' | 'performance' | 'time' | 'documents' | 'requests';
const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'performance', label: 'Performance' },
  { id: 'time', label: 'Attendance & leave' },
  { id: 'documents', label: 'Documents' },
  { id: 'requests', label: 'Assets & requests' },
];

const fmt = (d: string) => {
  const t = d ? new Date(d) : null;
  return t && !Number.isNaN(+t) ? t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
};
const monthName = (ym: string) => {
  const t = ym ? new Date(`${ym}-01`) : null;
  return t && !Number.isNaN(+t) ? t.toLocaleDateString('en-GB', { month: 'short' }) : '';
};
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const hue = (n: string) => [...n].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);
const aed = (v: number) => `AED ${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
const quarterLabel = (p: string) => p.replace(/^\d{4}-/, '');

const RAG_LABEL: Record<RagTone, string> = { ok: 'On target', at: 'At risk', cr: 'Off target', nu: 'No score yet' };
const STATUS_TONE: Record<string, RagTone> = { approved: 'ok', submitted: 'nu', returned: 'cr', open: 'nu' };
const STATUS_LABEL: Record<string, string> = { approved: 'Approved', submitted: 'Submitted', returned: 'Returned', open: 'Open' };

function Pill({ tone, children }: { tone: RagTone | 'info'; children: React.ReactNode }) {
  return <span className={`${s.pill} ${s[`p_${tone}`]}`}>{children}</span>;
}

function Card({ title, sub, aside, wide, children }: { title: string; sub?: React.ReactNode; aside?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  return (
    <section className={`${s.card} ${wide ? s.wide : ''}`}>
      <header className={s.cardHead}>
        <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
        {aside}
      </header>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className={s.empty}>{children}</p>;
}

export default function EmployeeProfile({ empId, onBack, onEdit, refresh }: Props) {
  const [data, setData] = useState<{ profile: Profile | null; canEdit: boolean } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    setError('');
    apiJson<{ profile: Profile | null; canEdit: boolean }>(`/api/hr/employees/${encodeURIComponent(empId)}/profile`)
      .then(d => { if (live) setData(d); })
      .catch(e => { if (live) setError(e instanceof Error ? e.message : 'The profile could not be loaded.'); });
    return () => { live = false; };
  }, [empId, refresh]);

  const back = <button type="button" className={s.backBtn} onClick={onBack}>Back to employees</button>;
  if (error) return <div className={s.root}>{back}<p role="alert" className={s.empty}>{error}</p></div>;
  if (!data?.profile || data.profile.employee.id !== empId) return <div className={s.root}>{back}<p className={s.empty} aria-live="polite">Loading profile…</p></div>;
  return <ProfileView profile={data.profile} canEdit={data.canEdit && !!onEdit} onBack={onBack} onEdit={onEdit} />;
}

/** The profile itself, drawn from data already loaded. */
export function ProfileView({ profile: p, canEdit, onBack, onEdit }: { profile: Profile; canEdit: boolean; onBack: () => void; onEdit?: () => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const back = <button type="button" className={s.backBtn} onClick={onBack}>Back to employees</button>;
  const e = p.employee;
  const active = /active/i.test(e.status);
  const leaveAnnual = p.leave.buckets.find(b => b.key === 'annual');
  const latestTrend = p.kpi.trend.filter(t => t.score !== null);
  const maxTrend = Math.max(100, ...latestTrend.map(t => t.score as number));

  const kpiCard = (
    <Card wide title="KPI scorecard" sub={p.kpi.cardTitle ? <>From the job card <bdi>{p.kpi.cardTitle}</bdi> · {p.kpi.period.replace('-', ' ')}</> : 'No job card linked yet'}
      aside={<div className={s.score}><strong>{pct(p.kpi.score)}</strong><Pill tone={p.kpi.rag}>{RAG_LABEL[p.kpi.rag]}</Pill></div>}>
      {p.kpi.lines.length ? (
        <div className={s.tableWrap}>
          <table className={s.table}>
            <thead><tr><th scope="col" style={{ width: '44%' }}>KPI</th><th scope="col" className={s.num} style={{ width: '12%' }}>Target</th><th scope="col" className={s.num} style={{ width: '12%' }}>Actual</th><th scope="col" style={{ width: '18%' }}>Achieved</th><th scope="col" style={{ width: '14%' }}>Status</th></tr></thead>
            <tbody>
              {p.kpi.lines.map((l, i) => (
                <tr key={i}>
                  <th scope="row" dir="auto">{l.text}{l.direction === 'lower' && <span className={s.hint}> (lower is better)</span>}</th>
                  <td className={s.num}>{l.target ?? '—'}</td>
                  <td className={s.num}>{l.actual ?? '—'}</td>
                  <td>{l.achievement === null ? '—' : <span className={s.barRow}><span className={s.track}><span className={`${s.fill} ${l.achievement < 100 ? s.fillWarn : ''}`} style={{ width: `${Math.min(100, l.achievement)}%` }} /></span><b>{l.achievement}%</b></span>}</td>
                  <td><Pill tone={STATUS_TONE[l.status] || 'nu'}>{STATUS_LABEL[l.status] || l.status}</Pill></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>No KPIs on this employee&apos;s job card for this quarter.</Empty>}
    </Card>
  );

  const trendCard = (
    <Card title="Performance trend" sub="Approved KPI score by quarter">
      {latestTrend.length ? (
        <div className={s.chart} role="img" aria-label={`KPI score by quarter: ${p.kpi.trend.map(t => `${quarterLabel(t.period)} ${t.score ?? 'no score'}${t.score !== null ? '%' : ''}`).join(', ')}`}>
          {p.kpi.trend.map((t, i) => (
            <div key={t.period} className={s.col}>
              <span className={s.colVal}>{t.score === null ? '—' : `${t.score}%`}</span>
              <span className={`${s.colBar} ${i === p.kpi.trend.length - 1 ? s.colNow : ''}`} style={{ height: `${t.score === null ? 2 : Math.max(4, (t.score / maxTrend) * 110)}px` }} />
              <span className={s.colLab}>{quarterLabel(t.period)}</span>
            </div>
          ))}
        </div>
      ) : <Empty>No approved KPI scores in the last four quarters.</Empty>}
      {p.review ? (
        <div className={s.quote}>
          <div className={s.quoteHead}><b>Review, {fmt(p.review.date)} · {p.review.rating || '—'}</b>{p.review.targetsTotal ? <span>{p.review.targetsAchieved ?? 0} of {p.review.targetsTotal} targets</span> : null}</div>
          {p.review.feedback && <p>{p.review.feedback}</p>}
          {p.review.reviewer && <small>{p.review.reviewer}</small>}
        </div>
      ) : <Empty>No performance review recorded yet.</Empty>}
    </Card>
  );

  const timeCard = (
    <Card title="Attendance & leave" sub={`${monthName(p.attendance.month)} ${p.attendance.month.slice(0, 4)}`}>
      <div className={s.minis}>
        <div><b>{p.attendance.present}</b><span>Present</span></div>
        <div><b className={p.attendance.late ? s.warn : ''}>{p.attendance.late}</b><span>Late</span></div>
        <div><b className={p.attendance.absent ? s.crit : ''}>{p.attendance.absent}</b><span>Absent</span></div>
        <div><b>{p.attendance.overtimeHours}h</b><span>Overtime</span></div>
      </div>
      {p.leave.buckets.length ? (
        <div className={s.bars}>
          {p.leave.buckets.map(b => (
            <div key={b.key}>
              <div className={s.barHead}><span>{b.label}</span><b>{b.left} of {b.total} left</b></div>
              <span className={s.track}><span className={s.fill} style={{ width: `${b.total ? Math.round((b.left / b.total) * 100) : 0}%` }} /></span>
            </div>
          ))}
        </div>
      ) : <Empty>No leave balance recorded for {p.leave.year}.</Empty>}
      <p className={s.note}>{p.leave.next ? `Next leave: ${p.leave.next.type}, ${fmt(p.leave.next.from)} to ${fmt(p.leave.next.to)}` : 'No approved leave coming up'}</p>
    </Card>
  );

  const docCard = (full: boolean) => (
    <Card title="Documents & expiry" sub={`${p.documents.total} on file`}>
      {p.documents.items.length ? (
        <ul className={s.docs}>
          {(full ? p.documents.items : p.documents.items.slice(0, 3)).map((d, i) => {
            const soon = d.daysLeft !== null && d.daysLeft <= 60;
            return (
              <li key={i} className={soon ? s.docSoon : ''}>
                <div><b dir="auto">{d.name}</b><small>{d.expiryDate ? `${d.daysLeft !== null && d.daysLeft < 0 ? 'Expired' : 'Expires'} ${fmt(d.expiryDate)}` : d.category || 'No expiry date'}</small></div>
                {d.daysLeft === null ? null : d.daysLeft < 0 ? <Pill tone="cr">Expired</Pill> : soon ? <Pill tone="cr">{d.daysLeft} days</Pill> : <Pill tone="ok">Valid</Pill>}
              </li>
            );
          })}
        </ul>
      ) : <Empty>No documents on file.</Empty>}
      {!full && p.documents.items.length > 3 && <button type="button" className={s.linkBtn} onClick={() => setTab('documents')}>All {p.documents.total} documents</button>}
    </Card>
  );

  const assetsCard = (
    <Card title="Assets & requests">
      {p.assets.length ? (
        <ul className={s.list}>{p.assets.map(a => <li key={a.id}><span>{a.name}</span><small>{a.tag}</small></li>)}</ul>
      ) : <Empty>No assets held.</Empty>}
      <div className={s.divider} />
      {p.requests.length ? (
        <ul className={s.list}>{p.requests.map((r, i) => <li key={i}><span>{r.type || r.kind}</span><Pill tone="info">{r.status}</Pill></li>)}</ul>
      ) : <Empty>No open requests.</Empty>}
    </Card>
  );

  const payCard = p.pay ? (
    <Card title="Pay summary" sub={p.pay.period ? `Payroll ${p.pay.period}` : undefined}>
      <ul className={s.list}>
        <li><span>Basic</span><b>{aed(p.pay.basic)}</b></li>
        <li><span>Allowances</span><b>{aed(p.pay.allowances)}</b></li>
        <li><span>Deductions</span><b>{aed(p.pay.deductions)}</b></li>
        <li className={s.total}><span>Net pay</span><b>{aed(p.pay.net)}</b></li>
      </ul>
      <p className={s.note}>Shown only to payroll staff and the employee</p>
    </Card>
  ) : null;

  const tiles = [
    { label: `KPI score ${quarterLabel(p.kpi.period)}`, value: pct(p.kpi.score), note: RAG_LABEL[p.kpi.rag], tone: p.kpi.rag === 'ok' ? s.ok : p.kpi.rag === 'cr' ? s.crit : '' },
    { label: 'Last review', value: p.review?.rating || '—', note: p.review ? fmt(p.review.date) : 'None yet', tone: '' },
    { label: `Attendance, ${monthName(p.attendance.month)}`, value: pct(p.attendance.rate), note: p.attendance.late ? `${p.attendance.late} late arrival${p.attendance.late === 1 ? '' : 's'}` : `${p.attendance.days} days recorded`, tone: '' },
    { label: 'Annual leave left', value: leaveAnnual ? `${leaveAnnual.left} days` : '—', note: leaveAnnual ? `of ${leaveAnnual.total} this year` : 'No balance set', tone: '' },
    { label: 'Documents', value: String(p.documents.total), note: p.documents.expired ? `${p.documents.expired} expired` : p.documents.expiringSoon ? `${p.documents.expiringSoon} expiring soon` : 'None expiring', tone: p.documents.expired || p.documents.expiringSoon ? s.crit : '' },
    { label: 'Assets held', value: String(p.assets.length), note: `${p.requests.length} open request${p.requests.length === 1 ? '' : 's'}`, tone: '' },
  ];

  return (
    <div className={s.root}>
      <div className={s.topRow}>{back}</div>

      <section className={s.hero}>
        <div className={s.band} aria-hidden="true"><span /></div>
        <div className={s.heroBody}>
          <div className={s.idRow}>
            <div className={s.photoWrap}>
              {e.avatar
                ? <img className={s.photo} src={e.avatar} alt={`Photo of ${e.name}`} />
                : <span className={`${s.photo} ${s.initials}`} style={{ ['--h' as string]: hue(e.name) }} aria-hidden="true">{initials(e.name)}</span>}
              {canEdit && (
                <button type="button" className={s.camBtn} onClick={onEdit} aria-label={e.avatar ? 'Change photo' : 'Add photo'}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
                </button>
              )}
            </div>
            <div className={s.who}>
              <div className={s.nameRow}><h1>{e.name}</h1><Pill tone={active ? 'ok' : 'at'}>{e.status || '—'}</Pill></div>
              <p className={s.sub}>{[e.role, e.dept, e.id].filter(Boolean).join(' · ')}</p>
              <div className={s.contacts}>
                {e.email && <a href={`mailto:${e.email}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>{e.email}</a>}
                {e.phone && <a href={`tel:${e.phone.replace(/\s+/g, '')}`}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" /></svg>{e.phone}</a>}
              </div>
            </div>
            <div className={s.actions}>
              <button type="button" className={s.btn} onClick={() => window.print()}>Print profile</button>
              {canEdit && <button type="button" className={`${s.btn} ${s.primary}`} onClick={onEdit}>Edit profile</button>}
            </div>
          </div>

          <dl className={s.facts}>
            <div><dt>Joined</dt><dd>{fmt(e.join)}{p.tenure ? ` · ${p.tenure}` : ''}</dd></div>
            <div><dt>Reports to</dt><dd>{p.manager ? p.manager.name : '—'}</dd></div>
            <div><dt>Nationality</dt><dd>{[e.nationality, e.visa].filter(Boolean).join(' · ') || '—'}</dd></div>
            <div><dt>Job card</dt><dd>{e.jobCode || '—'}</dd></div>
            <div><dt>Probation</dt><dd>{e.probationEnd ? `${e.probationEnd < new Date().toISOString().slice(0, 10) ? 'Completed' : 'Ends'} ${fmt(e.probationEnd)}` : '—'}</dd></div>
          </dl>

          <div className={s.tiles}>
            {tiles.map(t => <div key={t.label} className={s.tile}><span>{t.label}</span><b>{t.value}</b><small className={t.tone}>{t.note}</small></div>)}
          </div>
        </div>

        <nav className={s.tabs} aria-label="Profile sections">
          {TABS.map(t => <button key={t.id} type="button" aria-current={tab === t.id ? 'page' : undefined} className={tab === t.id ? s.tabOn : ''} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </nav>
      </section>

      {tab === 'overview' && (
        <div className={s.layout}>
          <aside className={s.side}>
            <Card title="Details">
              <ul className={s.list}>
                <li><span>Department</span><b>{e.dept || '—'}</b></li>
                <li><span>Job title</span><b>{e.role || '—'}</b></li>
                <li><span>Visa</span><b>{e.visa || '—'}</b></li>
                <li><span>Joined</span><b>{fmt(e.join)}</b></li>
              </ul>
              {e.description && <p className={s.note}>{e.description}</p>}
            </Card>
            <Card title="Recent activity">
              {p.activity.length ? (
                <ol className={s.timeline}>{p.activity.map((a, i) => <li key={i}><b dir="auto">{a.description || a.type}</b><small>{fmt(a.date)}</small></li>)}</ol>
              ) : <Empty>No HR activity recorded yet.</Empty>}
            </Card>
          </aside>
          <div className={s.main}>
            {kpiCard}
            {trendCard}
            {timeCard}
            {docCard(false)}
            {assetsCard}
            {payCard}
          </div>
        </div>
      )}
      {tab === 'performance' && <div className={s.main}>{kpiCard}{trendCard}</div>}
      {tab === 'time' && <div className={s.main}>{timeCard}</div>}
      {tab === 'documents' && <div className={s.main}>{docCard(true)}</div>}
      {tab === 'requests' && <div className={s.main}>{assetsCard}</div>}
    </div>
  );
}
