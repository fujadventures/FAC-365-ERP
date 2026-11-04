/*
 * Marketing Dashboard — executive overview. All KPIs/charts/panels are
 * computed from the live marketing datasets for the selected period; KPIs
 * and chart rows drill down into the underlying record lists.
 */
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import React, { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Ctx, Kpi, Panel, MiniBar, MonthlyBars, StatusChip, Empty, selStyle, ICONS, periodRange, inRange } from './shared';
import {
  CAMPAIGN_STATUSES, MktRequestRec, MktExpenseRec, MktBudgetRec,
  fmtMoney, fmtDate, today, isEndingSoon, isOverdue, CampaignRec, SocialPostRec, exportCsv,
} from '@/data/marketing-entities';
import { DashboardMetricGrid, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";


const PERIODS = ['Today', 'This Week', 'This Month', 'This Quarter', 'This Year', 'Custom', 'All Time'];
const M_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function DashboardView({ m }: { m: Ctx }) {
  const [period, setPeriod] = useState('This Month');
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [ownerF, setOwnerF] = useState('all');
  const [statusF, setStatusF] = useState('all');
  const [channelF, setChannelF] = useState('all');

  const range = periodRange(period, from, to);

  /* ─── Period-filtered datasets ─── */
  const pc = useMemo(() => m.campaigns.filter(c => !c.archived && c.id !== undefined), [m.campaigns]);
  const campaigns = useMemo(() => pc.filter(c => inRange(c.startDate || c.createdAt, range)), [pc, range.start, range.end]);
  const _e = m.expenses as MktExpenseRec[];
  const _b = m.budgets as MktBudgetRec[];
  const _r = m.requests as MktRequestRec[];
  const _p = m.posts as SocialPostRec[];
  const expenses = useMemo(() => _e.filter(e => inRange(e.date || e.createdAt, range)), [_e, range.start, range.end]);
  const budgets = useMemo(() => _b.filter(b => inRange(b.createdAt, range)), [_b, range.start, range.end]);
  const requests = useMemo(() => _r.filter(r => inRange(r.createdAt, range)), [_r, range.start, range.end]);
  const posts = useMemo(() => _p.filter(p => inRange(p.scheduledDate || p.createdAt, range)), [_p, range.start, range.end]);

  /* Owner / status / channel filters apply to campaign-driven KPIs */
  const wcs = useMemo(() => campaigns.filter(c =>
    (ownerF === 'all' || c.owner === ownerF) &&
    (statusF === 'all' || c.status === statusF) &&
    (channelF === 'all' || (c.channels || []).includes(channelF) || c.type === channelF)
  ), [campaigns, ownerF, statusF, channelF]);

  /* ─── Campaign KPIs ─── */
  const totC = wcs.length;
  const actC = wcs.filter(c => c.status === 'Active').length;
  const penC = wcs.filter(c => c.status === 'Pending Approval').length;
  const compC = wcs.filter(c => c.status === 'Completed').length;

  /* ─── Social KPIs (platform-independent, real records only) ─── */
  const schedP = posts.filter(p => p.status === 'Scheduled').length;
  const pubP = posts.filter(p => p.status === 'Published').length;
  const apprP = posts.filter(p => p.status === 'Pending Approval').length;
  const failP = posts.filter(p => p.status === 'Failed').length;

  /* ─── Financial KPIs — defined per module rules ───
     Approved = Σ approved budget lines ; Committed = Σ still-not-disbursed
     expense totals (Pending Approval + Approved) ; Actual = Σ disbursed
     expense totals (Sent to Finance / Partially Paid / Paid) ; Available =
     Approved − Committed − Actual. An expense never counts in both buckets. */
  const cur = m.settings.currency;
  const approvedBudget = budgets.filter(b => b.status === 'Approved').reduce((s, b) => s + (b.approved || 0), 0)
    || m.budgets.filter(b => b.status === 'Approved').reduce((s, b) => s + (b.approved || 0), 0);
  const committed = m.expenses.filter(e => e.status === 'Pending Approval' || e.status === 'Approved').reduce((s, e) => s + (e.total || 0), 0);
  const actual = m.expenses.filter(e => e.status === 'Sent to Finance' || e.status === 'Partially Paid' || e.status === 'Paid').reduce((s, e) => s + (e.total || 0), 0);
  const available = Math.max(0, approvedBudget - committed - actual);

  /* ─── Operational KPIs (module-wide, not period-bound) ─── */
  const pendingRequests = m.requests.filter(r => r.status === 'Submitted' || r.status === 'Under Review').length;
  const pendingApprovals = m.campaigns.filter(c => c.status === 'Pending Approval' && !c.archived).length
    + m.posts.filter(p => p.status === 'Pending Approval').length
    + m.requests.filter(r => r.status === 'Under Review').length
    + m.expenses.filter(e => e.status === 'Pending Approval').length
    + m.budgets.filter(b => b.status === 'Pending Approval').length;
  const overduePosts = m.posts.filter(p => p.status === 'Scheduled' && p.scheduledDate && isOverdue(p.scheduledDate)).length;
  const overdueCampaigns = m.campaigns.filter(c => !c.archived && (c.status === 'Active' || c.status === 'Approved') && c.endDate && isOverdue(c.endDate)).length;
  const overdueTasks = overduePosts + overdueCampaigns;
  const endingSoon = m.campaigns.filter(c => !c.archived && (c.status === 'Active' || c.status === 'Approved') && isEndingSoon(c.endDate)).length;

  /* ─── Chart data ─── */
  const statusRows = CAMPAIGN_STATUSES.map(s => ({ label: s, value: wcs.filter(c => c.status === s).length }))
    .filter(r => r.value > 0);

  const monthly = M_LABELS.map((mth, i) => {
    const y = new Date().getFullYear();
    const plan = m.campaigns.filter(c => { const d = new Date(c.startDate || ''); return !isNaN(d.getTime()) && d.getFullYear() === y && d.getMonth() === i; }).reduce((s, c) => s + (c.plannedBudget || 0), 0);
    const actualM = m.expenses.filter(e => { const d = new Date(e.date || ''); return !isNaN(d.getTime()) && d.getFullYear() === y && d.getMonth() === i; }).reduce((s, e) => s + (e.total || 0), 0);
    return { m: mth, plan, actual: actualM };
  });

  const catRows = Array.from(m.expenses.reduce((map, e) => { map.set(e.category || 'Other', (map.get(e.category || 'Other') || 0) + (e.total || 0)); return map; }, new Map<string, number>()))
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);

  const platformRows = Array.from(posts.reduce((map, p) => {
    const key = `${p.platform}|${p.status === 'Published' ? 'Published' : 'In Planning'}`;
    map.set(key, (map.get(key) || 0) + 1);
    return map;
  }, new Map<string, number>()))
    .map(([k, v]) => {
      const parts = k.split('|');
      return { label: k, value: v, published: parts[1] === 'Published' };
    })
    .sort((a, b) => b.value - a.value)
    .slice(0, 6)
    .map(r => ({ label: r.label, value: r.value }));

  const reqRows = ['Submitted', 'Under Review', 'Approved', 'Assigned', 'In Progress', 'Completed', 'Rejected']
    .map(s => ({ label: s, value: requests.filter(r => r.status === s).length })).filter(r => r.value > 0);

  const perfRows = wcs.filter(c => (c.leads || 0) > 0 || c.status === 'Active')
    .sort((a, b) => (b.leads || 0) - (a.leads || 0)).slice(0, 6)
    .map(c => ({ c }));

  /* ─── Panels data ─── */
  const activeList = m.campaigns.filter(c => !c.archived && c.status === 'Active');
  const upcoming = m.campaigns.filter(c => !c.archived && (c.status === 'Approved' || c.status === 'Active') && c.startDate && c.startDate >= today() && inRange(c.startDate, { start: today(), end: periodRange('Custom', today(), new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)).end }))
    .sort((a, b) => (a.startDate > b.startDate ? 1 : -1)).slice(0, 6);
  const recentCampaigns = [...m.campaigns].filter(c => !c.archived).sort((a, b) => (b.updatedAt > a.updatedAt ? 1 : -1)).slice(0, 5);
  const schedPosts = m.posts.filter(p => p.status === 'Scheduled').sort((a, b) => ((a.scheduledDate + a.scheduledTime) > (b.scheduledDate + b.scheduledTime) ? 1 : -1)).slice(0, 6);
  const awaitingApproval = [
    { ref: 'Campaign', items: m.campaigns.filter(c => c.status === 'Pending Approval' && !c.archived).slice(0, 4).map(c => ({ id: c.id, title: c.name, by: c.owner })) },
    { ref: 'Social Post', items: m.posts.filter(p => p.status === 'Pending Approval').slice(0, 4).map(p => ({ id: p.id, title: p.title, by: p.owner })) },
    { ref: 'Request', items: m.requests.filter(r => r.status === 'Under Review').slice(0, 4).map(r => ({ id: r.id, title: r.title, by: r.requester })) },
    { ref: 'Expense', items: m.expenses.filter(e => e.status === 'Pending Approval').slice(0, 4).map(e => ({ id: e.id, title: e.description, by: e.submittedBy })) },
    { ref: 'Budget', items: m.budgets.filter(b => b.status === 'Pending Approval').slice(0, 4).map(b => ({ id: b.id, title: `${b.category} — ${b.period}`, by: b.requestedBy })) },
  ].flatMap(g => g.items.map(i => ({ ...i, ref: g.ref })));
  const needsAssignment = m.requests.filter(r => r.status === 'Approved');
  const util = approvedBudget ? Math.round((actual / approvedBudget) * 100) : 0;
  const alerts = m.settings.budgetThresholds
    .filter(t => util >= t)
    .map(t => ({ t, msg: `Budget utilization reached ${util}% — threshold ${t}% crossed` }));
  const untracked = util === 0 && actual > 0;

  const owners = Array.from(new Set(m.campaigns.map(c => c.owner).filter(Boolean)));
  const openCampaigns = (label: string) => m.go('campaigns', { status: label === 'All Campaigns' ? 'all' : label });

  const exportSummary = () => {
    exportCsv(`marketing-dashboard-${today()}`, [
      { key: 'kpi', label: 'KPI' }, { key: 'value', label: 'Value' }, { key: 'period', label: 'Period' },
    ], [
      { kpi: 'Total Campaigns', value: totC, period: period },
      { kpi: 'Active Campaigns', value: actC, period: period },
      { kpi: 'Pending Campaigns', value: penC, period: period },
      { kpi: 'Completed Campaigns', value: compC, period: period },
      { kpi: 'Scheduled Posts', value: schedP, period: period },
      { kpi: 'Published Posts', value: pubP, period: period },
      { kpi: 'Posts Awaiting Approval', value: apprP, period: period },
      { kpi: 'Failed Posts', value: failP, period: period },
      { kpi: 'Approved Marketing Budget', value: approvedBudget, period: 'FY' },
      { kpi: 'Committed Budget', value: committed, period: 'FY' },
      { kpi: 'Actual Spending', value: actual, period: 'FY' },
      { kpi: 'Available Budget', value: available, period: 'FY' },
      { kpi: 'Pending Marketing Requests', value: pendingRequests, period: 'All' },
      { kpi: 'Pending Approvals', value: pendingApprovals, period: 'All' },
      { kpi: 'Overdue Tasks', value: overdueTasks, period: 'All' },
      { kpi: 'Campaigns Ending Soon', value: endingSoon, period: 'All' },
    ] as unknown as Record<string, unknown>[]);
    m.toast('Dashboard summary exported as CSV');
  };

  const icon = (p: string) => p;

  return (
    <DashboardSurface><div>
      {/* ─── Filters ─── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginBottom: 14 }}>
        <select value={period} onChange={e => setPeriod(e.target.value)} style={selStyle} aria-label="Reporting period">
          {PERIODS.map(p => <option key={p}>{p}</option>)}
        </select>
        {period === 'Custom' && (
          <>
            <input type="date" value={from} onChange={e => setFrom(e.target.value)} style={selStyle} aria-label="From date" />
            <input type="date" value={to} onChange={e => setTo(e.target.value)} style={selStyle} aria-label="To date" />
          </>
        )}
        <select value={ownerF} onChange={e => setOwnerF(e.target.value)} style={selStyle} aria-label="Campaign owner filter">
          <option value="all">All Owners</option>
          {owners.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle} aria-label="Campaign status filter">
          <option value="all">All Statuses</option>
          {CAMPAIGN_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={channelF} onChange={e => setChannelF(e.target.value)} style={selStyle} aria-label="Channel filter">
          <option value="all">All Channels</option>
          {Array.from(new Set([...m.campaigns.flatMap(c => c.channels || []), ...m.campaigns.map(c => c.type)])).filter(Boolean).map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className="btn-sm" onClick={exportSummary}>Export</button>
      </div>

      {/* ─── KPI grid ─── */}
      <DepartmentKpiDeck department="Marketing" sources={{campaigns:wcs,posts,expenses:expenses.filter(r=>['Sent to Finance','Partially Paid','Paid'].includes(r.status)),requests}} scope={period}/>

      {/* ─── Department chart: budget vs actual ─── */}
      {monthly.some(d => d.plan || d.actual) && (
        <div style={{ marginBottom: 14 }}>
          <Panel title={`Monthly Marketing Budget vs Actual Spending — ${new Date().getFullYear()}`}>
            <MonthlyBars data={monthly} />
          </Panel>
        </div>
      )}

      {/* ─── Action lists ─── */}
      {(awaitingApproval.length > 0 || alerts.length > 0 || upcoming.length > 0) && (
        <MoreAnalysis>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14, marginBottom: 14 }}>
            {awaitingApproval.length > 0 && (
              <Panel title={`Pending Approvals (${awaitingApproval.length})`} extra={<button className="btn-ghost btn-xs" onClick={() => m.go('approvals')}>Open Approvals</button>}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {awaitingApproval.slice(0, 7).map((a, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11 }}>
                      <span style={{ fontWeight: 600, color: '#334155' }}>{a.title}</span>
                      <span style={{ color: '#94A3B8', fontSize: 10 }}>{a.ref} · by {a.by || '—'}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
            {alerts.length > 0 && (
              <Panel title="Budget Threshold Alerts">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {alerts.sort((a, b) => b.t - a.t).map(a => (
                    <div key={a.t} onClick={() => m.go('budget')} style={{ cursor: 'pointer', fontSize: 11, padding: '6px 8px', borderRadius: 6, background: util >= tBg(a.t) ? '#FEF2F2' : '#FFFBEB', border: `1px solid ${util >= tBg(a.t) ? '#FECACA' : '#FDE68A'}`, color: util >= tBg(a.t) ? '#B91C1C' : '#92400E' }}>
                      ⚠ {a.msg}
                    </div>
                  ))}
                </div>
              </Panel>
            )}
            {upcoming.length > 0 && (
              <Panel title={`Upcoming Campaigns (${upcoming.length})`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {upcoming.map(c => (
                    <div key={c.id} style={{ fontSize: 11 }}>
                      <div style={{ fontWeight: 600, color: '#334155' }}>{c.name}</div>
                      <div style={{ color: '#94A3B8', fontSize: 10 }}>starts {fmtDate(c.startDate)} · {c.owner || 'Unassigned'}</div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </MoreAnalysis>
      )}

    </div></DashboardSurface>
  );
}

function tBg(t: number) { return t >= 100 ? 100 : t >= 90 ? 90 : t >= 75 ? 75 : 50; }

function ProgressBarPct({ pct }: { pct: number }) {
  return (
    <div style={{ height: 7, background: '#F1F5F9', borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${pct}%`, background: pct > 90 ? '#B91C1C' : pct > 75 ? '#B45309' : '#005172', borderRadius: 4 }} />
    </div>
  );
}
