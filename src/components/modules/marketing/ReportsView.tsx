/*
 * Reports & Analytics — report catalogue computed from the live marketing
 * datasets. Totals reconcile with the underlying records; ROI is only shown
 * when leads and spending both exist (never fabricated).
 */
import React, { useMemo, useState } from 'react';
import { Ctx, selStyle, inputStyle, Empty, Kpi, Panel, periodRange, inRange, MiniBar, StatusChip } from './shared';
import { thP, td } from './CampaignsView';
import {
  CampaignRec, SocialPostRec, MktRequestRec, MktExpenseRec, MktBudgetRec,
  fmtMoney, fmtDate, today, exportCsv, isOverdue,
} from '@/data/marketing-entities';

interface ReportDef {
  id: string;
  name: string;
  desc: string;
  cols: { key: string; label: string; right?: boolean }[];
  rows: Record<string, unknown>[];
  summary: { label: string; value: string }[];
  notes?: string;
}

const PERIODS = ['This Month', 'This Quarter', 'This Year', 'All Time', 'Custom'];

export default function ReportsView({ m }: { m: Ctx }) {
  const [period, setPeriod] = useState('All Time');
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [campaignF, setCampaignF] = useState('all');
  const [ownerF, setOwnerF] = useState('all');
  const [statusF, setStatusF] = useState('all');
  const [categoryF, setCategoryF] = useState('all');
  const [vendorF, setVendorF] = useState('all');
  const [open, setOpen] = useState<string | null>(null);
  const range = periodRange(period, from, to);
  const cur = m.settings.currency;

  /* period+campaign+owner filtered sources (campaigns by start date) */
  const campaigns = useMemo(() => m.campaigns.filter((c: CampaignRec) =>
    !c.archived && inRange(c.startDate || c.createdAt, range) &&
    (campaignF === 'all' || c.id === campaignF) &&
    (ownerF === 'all' || c.owner === ownerF) &&
    (statusF === 'all' || c.status === statusF)
  ), [m.campaigns, range.start, range.end, campaignF, ownerF, statusF]);
  const expenses = useMemo(() => m.expenses.filter((e: MktExpenseRec) =>
    inRange(e.date || e.createdAt, range) &&
    (campaignF === 'all' || e.campaignId === campaignF) &&
    (categoryF === 'all' || e.category === categoryF) &&
    (vendorF === 'all' || e.vendor === vendorF)
  ), [m.expenses, range.start, range.end, campaignF, categoryF, vendorF]);
  const posts = useMemo(() => m.posts.filter((p: SocialPostRec) =>
    inRange(p.scheduledDate || p.createdAt, range) && (campaignF === 'all' || p.campaignId === campaignF)
  ), [m.posts, range.start, range.end, campaignF]);
  const requests = useMemo(() => m.requests.filter((r: MktRequestRec) =>
    inRange(r.createdAt, range) &&
    (statusF === 'all' || r.status === statusF)
  ), [m.requests, range.start, range.end, statusF]);
  const budgets = useMemo(() => m.budgets.filter((b: MktBudgetRec) =>
    inRange(b.createdAt, range)
  ), [m.budgets, range.start, range.end]);

  /* ─── Report builders (all totals from the filtered live records) ─── */
  const reports: ReportDef[] = useMemo(() => {
    const defs: ReportDef[] = [];

    /* 1. Campaign Summary */
    defs.push({
      id: 'campaign-summary', name: 'Campaign Summary Report',
      desc: 'All campaigns in the selected period with status and budget position.',
      cols: [
        { key: 'id', label: 'ID' }, { key: 'name', label: 'Campaign' }, { key: 'type', label: 'Type' },
        { key: 'owner', label: 'Owner' }, { key: 'status', label: 'Status' },
        { key: 'planned', label: 'Planned', right: true }, { key: 'spent', label: 'Spent', right: true },
        { key: 'util', label: 'Utilization %', right: true },
      ],
      rows: campaigns.map(c => ({
        id: c.id, name: c.name, type: c.type, owner: c.owner, status: c.status,
        planned: c.plannedBudget, spent: c.spent, util: c.plannedBudget ? Math.round(((c.spent || 0) / c.plannedBudget) * 100) : '—',
      })),
      summary: [
        { label: 'Campaigns', value: String(campaigns.length) },
        { label: 'Planned Total', value: fmtMoney(campaigns.reduce((s, c) => s + (c.plannedBudget || 0), 0), cur) },
        { label: 'Spent Total', value: fmtMoney(campaigns.reduce((s, c) => s + (c.spent || 0), 0), cur) },
      ],
    });

    /* 2. Campaign Performance (requires recorded results) */
    defs.push({
      id: 'campaign-performance', name: 'Campaign Performance Report',
      desc: 'Leads recorded per campaign. Requires targets/results to be recorded on campaigns.',
      cols: [
        { key: 'id', label: 'ID' }, { key: 'name', label: 'Campaign' }, { key: 'owner', label: 'Owner' },
        { key: 'leads', label: 'Leads', right: true }, { key: 'budget', label: 'Spent', right: true },
        { key: 'cpl', label: 'Cost per Lead', right: true },
      ],
      rows: campaigns.filter(c => (c.leads || 0) > 0).map(c => ({
        id: c.id, name: c.name, owner: c.owner, leads: c.leads, budget: c.spent || 0,
        cpl: c.leads && c.spent ? Math.round((c.spent / c.leads) * 100) / 100 : '—',
      })),
      summary: [
        { label: 'Campaigns with results', value: String(campaigns.filter(c => (c.leads || 0) > 0).length) },
        { label: 'Total Leads', value: String(campaigns.reduce((s, c) => s + (c.leads || 0), 0)) },
      ],
      notes: campaigns.length && !campaigns.some(c => (c.leads || 0) > 0) ? 'No recorded results on campaigns in this period yet.' : undefined,
    });

    /* 3. Campaign Budget vs Actual */
    defs.push({
      id: 'campaign-budget', name: 'Campaign Budget versus Actual',
      desc: 'Planned vs actual spending per campaign.',
      cols: [
        { key: 'id', label: 'ID' }, { key: 'name', label: 'Campaign' },
        { key: 'planned', label: 'Planned', right: true }, { key: 'approved', label: 'Approved', right: true },
        { key: 'spent', label: 'Actual', right: true }, { key: 'variance', label: 'Variance', right: true },
      ],
      rows: campaigns.map(c => ({
        id: c.id, name: c.name, planned: c.plannedBudget, approved: c.approvedBudget,
        spent: c.spent || 0, variance: (c.plannedBudget || 0) - (c.spent || 0),
      })),
      summary: [
        { label: 'Net Planned', value: fmtMoney(campaigns.reduce((s, c) => s + (c.plannedBudget || 0), 0), cur) },
        { label: 'Net Actual', value: fmtMoney(campaigns.reduce((s, c) => s + (c.spent || 0), 0), cur) },
      ],
    });

    /* 4. Campaign Channel Comparison */
    const chMap = new Map<string, { n: number; planned: number; spent: number }>();
    campaigns.forEach(c => (c.channels && c.channels.length ? c.channels : [c.type]).forEach(ch => {
      const cur2 = chMap.get(ch) || { n: 0, planned: 0, spent: 0 };
      cur2.n += 1; cur2.planned += c.plannedBudget || 0; cur2.spent += c.spent || 0;
      chMap.set(ch, cur2);
    }));
    defs.push({
      id: 'channel-comparison', name: 'Campaign Channel Comparison',
      desc: 'Campaign count and budget position per marketing channel.',
      cols: [
        { key: 'channel', label: 'Channel' }, { key: 'n', label: 'Campaigns', right: true },
        { key: 'planned', label: 'Planned', right: true }, { key: 'spent', label: 'Actual', right: true },
      ],
      rows: Array.from(chMap.entries()).map(([channel, v]) => ({ channel, ...v })),
      summary: [{ label: 'Channels in use', value: String(chMap.size) }],
    });

    /* 5. Social Publishing */
    defs.push({
      id: 'social-publishing', name: 'Social Media Publishing Report',
      desc: 'Post volume and status per platform (publishing recorded manually).',
      cols: [
        { key: 'platform', label: 'Platform' }, { key: 'draft', label: 'Draft', right: true },
        { key: 'pend', label: 'Awaiting Approval', right: true }, { key: 'sched', label: 'Scheduled', right: true },
        { key: 'pub', label: 'Published', right: true }, { key: 'fail', label: 'Failed', right: true },
      ],
      rows: Array.from(new Set(posts.map(p => p.platform))).map(platform => {
        const ps = posts.filter(p => p.platform === platform);
        return {
          platform,
          draft: ps.filter(p => p.status === 'Draft').length,
          pend: ps.filter(p => p.status === 'Pending Approval').length,
          sched: ps.filter(p => p.status === 'Scheduled').length,
          pub: ps.filter(p => p.status === 'Published').length,
          fail: ps.filter(p => p.status === 'Failed').length,
        };
      }),
      summary: [
        { label: 'Posts in period', value: String(posts.length) },
        { label: 'Published', value: String(posts.filter(p => p.status === 'Published').length) },
      ],
    });

    /* 6. Social Engagement (recorded metrics only) */
    const pub = posts.filter(p => p.status === 'Published');
    defs.push({
      id: 'social-engagement', name: 'Social Media Engagement Report',
      desc: 'Manually recorded metrics for published posts (reach/clicks/conversions).',
      cols: [
        { key: 'id', label: 'Post' }, { key: 'platform', label: 'Platform' }, { key: 'pubDate', label: 'Published' },
        { key: 'reach', label: 'Reach', right: true }, { key: 'clicks', label: 'Clicks', right: true },
        { key: 'conv', label: 'Conversions', right: true },
      ],
      rows: pub.map(p => ({
        id: p.id, platform: p.platform, pubDate: p.publishedDate,
        reach: p.metrics?.reach || 0, clicks: p.metrics?.clicks || 0, conv: p.metrics?.conversions || 0,
      })),
      summary: [
        { label: 'Published posts', value: String(pub.length) },
        { label: 'Total Reach (recorded)', value: pub.reduce((s, p) => s + (p.metrics?.reach || 0), 0).toLocaleString() },
      ],
      notes: pub.length && !pub.some(p => (p.metrics?.reach || 0) > 0) ? 'Published posts have no recorded metrics yet — enter metrics during manual publish confirmation.' : undefined,
    });

    /* 7. Content Calendar report */
    const calEvents = [
      ...campaigns.filter(c => c.startDate).flatMap(c => [{ date: c.startDate, sort: 'Campaign start', r: c.name }, ...(c.endDate ? [{ date: c.endDate, sort: 'Campaign end', r: c.name }] : [])]),
      ...posts.filter(p => p.scheduledDate).map(p => ({ date: p.scheduledDate, sort: `Social post (${p.platform})`, r: p.title })),
      ...requests.filter(r => r.requiredDate).map(r => ({ date: r.requiredDate, sort: 'Request deadline', r: r.title })),
    ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 100);
    defs.push({
      id: 'calendar-report', name: 'Content Calendar Report',
      desc: 'All marketing milestones in the period in date order.',
      cols: [{ key: 'date', label: 'Date' }, { key: 'sort', label: 'Event Type' }, { key: 'r', label: 'Record' }],
      rows: calEvents,
      summary: [{ label: 'Milestones', value: String(calEvents.length) }],
    });

    /* 8. Expense report */
    defs.push({
      id: 'expense-report', name: 'Marketing Expense Report',
      desc: 'Every expense in the period with approval and payment position.',
      cols: [
        { key: 'id', label: 'ID' }, { key: 'date', label: 'Date' }, { key: 'desc', label: 'Description' },
        { key: 'cat', label: 'Category' }, { key: 'vendor', label: 'Vendor' },
        { key: 'total', label: 'Total', right: true }, { key: 'status', label: 'Status' }, { key: 'pay', label: 'Payment' },
      ],
      rows: expenses.map(e => ({ id: e.id, date: e.date, desc: e.description, cat: e.category, vendor: e.vendor, total: e.total, status: e.status, pay: e.paymentStatus })),
      summary: [
        { label: 'Expenses', value: String(expenses.length) },
        { label: 'Recorded Total', value: fmtMoney(expenses.filter(e => !['Draft', 'Rejected', 'Cancelled'].includes(e.status)).reduce((s, e) => s + e.total, 0), cur) },
        { label: 'Disbursed', value: fmtMoney(expenses.filter(e => ['Sent to Finance', 'Partially Paid', 'Paid'].includes(e.status)).reduce((s, e) => s + e.total, 0), cur) },
      ],
    });

    /* 9. Budget utilization (no double counting) */
    const budRows = budgets.filter(b => b.approved).map(b => {
      const linked = expenses.filter(e => e.budgetId === b.id || (b.campaignId && e.campaignId === b.campaignId));
      const committed = linked.filter(e => ['Pending Approval', 'Approved'].includes(e.status)).reduce((s, e) => s + e.total, 0);
      const spent = linked.filter(e => ['Sent to Finance', 'Partially Paid', 'Paid'].includes(e.status)).reduce((s, e) => s + e.total, 0);
      return { id: b.id, cat: b.category, period: `${b.year} ${b.period}`, approved: b.approved, committed, spent, available: b.approved - committed - spent, util: Math.round((spent / b.approved) * 100) };
    });
    defs.push({
      id: 'budget-utilization', name: 'Marketing Budget Utilization Report',
      desc: 'Approved = committed (pipeline) + disbursed — each expense counts once.',
      cols: [
        { key: 'id', label: 'Budget' }, { key: 'cat', label: 'Category' }, { key: 'period', label: 'Period' },
        { key: 'approved', label: 'Approved', right: true }, { key: 'committed', label: 'Committed', right: true },
        { key: 'spent', label: 'Actual', right: true }, { key: 'available', label: 'Available', right: true },
        { key: 'util', label: 'Utilization %', right: true },
      ],
      rows: budRows,
      summary: [
        { label: 'Approved Total', value: fmtMoney(budRows.reduce((s, r) => s + r.approved, 0), cur) },
        { label: 'Utilization (avg)', value: budRows.length ? `${Math.round(budRows.reduce((s, r) => s + r.util, 0) / budRows.length)}%` : '—' },
      ],
    });

    /* 10. Request status */
    const reqStatuses = ['Submitted', 'Under Review', 'Approved', 'Rejected', 'Assigned', 'In Progress', 'Completed'];
    defs.push({
      id: 'request-status', name: 'Marketing Request Status Report',
      desc: 'Requests grouped by workflow status with overdue detection.',
      cols: [{ key: 'status', label: 'Status' }, { key: 'n', label: 'Count', right: true }, { key: 'overdue', label: 'Overdue', right: true }, { key: 'value', label: 'Estimated Value', right: true }],
      rows: reqStatuses.map(s => {
        const rs = requests.filter(r => r.status === s);
        return { status: s, n: rs.length, overdue: rs.filter(r => r.requiredDate && isOverdue(r.requiredDate) && s !== 'Completed' && s !== 'Rejected').length, value: rs.reduce((a, r) => a + (r.estimate || 0), 0) };
      }).filter(r => r.n > 0),
      summary: [{ label: 'Requests in period', value: String(requests.length) }],
    });

    /* 11. Vendor spending */
    const vMap = new Map<string, { n: number; total: number }>();
    expenses.filter(e => e.vendor).forEach(e => {
      const cur2 = vMap.get(e.vendor) || { n: 0, total: 0 };
      cur2.n += 1; cur2.total += e.total; vMap.set(e.vendor, cur2);
    });
    defs.push({
      id: 'vendor-spending', name: 'Vendor Spending Report',
      desc: 'Spending recorded per vendor from marketing expenses.',
      cols: [
        { key: 'vendor', label: 'Vendor' }, { key: 'n', label: 'Expenses', right: true },
        { key: 'total', label: 'Total Spending', right: true },
      ],
      rows: Array.from(vMap.entries()).map(([vendor, v]) => ({ vendor, ...v })).sort((a, b) => b.total - a.total),
      summary: [{ label: 'Vendors used', value: String(vMap.size) }],
    });

    /* 12. Completed campaigns */
    const done = campaigns.filter(c => c.status === 'Completed');
    defs.push({
      id: 'completed-campaigns', name: 'Completed Campaign Report',
      desc: 'Completed campaigns with final budget position and recorded results.',
      cols: [
        { key: 'id', label: 'ID' }, { key: 'name', label: 'Campaign' }, { key: 'owner', label: 'Owner' },
        { key: 'start', label: 'Start' }, { key: 'end', label: 'End' },
        { key: 'planned', label: 'Planned', right: true }, { key: 'spent', label: 'Actual', right: true }, { key: 'leads', label: 'Leads', right: true },
      ],
      rows: done.map(c => ({ id: c.id, name: c.name, owner: c.owner, start: c.startDate, end: c.endDate, planned: c.plannedBudget, spent: c.spent, leads: c.leads })),
      summary: [
        { label: 'Completed', value: String(done.length) },
        { label: 'Total Actual', value: fmtMoney(done.reduce((s, c) => s + (c.spent || 0), 0), cur) },
      ],
    });

    /* 13. ROI — only when real results exist */
    const roiRows = campaigns.filter(c => (c.leads || 0) > 0 && (c.spent || 0) > 0)
      .map(c => ({ id: c.id, name: c.name, leads: c.leads, spent: c.spent, cpl: Math.round((c.spent / (c.leads || 1)) * 100) / 100 }));
    defs.push({
      id: 'campaign-roi', name: 'Campaign ROI Report',
      desc: 'Cost-per-lead based ROI. Only campaigns with recorded spend and results are included — no estimates.',
      cols: [
        { key: 'id', label: 'ID' }, { key: 'name', label: 'Campaign' },
        { key: 'leads', label: 'Leads', right: true }, { key: 'spent', label: 'Actual Spend', right: true },
        { key: 'cpl', label: 'Cost per Lead', right: true },
      ],
      rows: roiRows,
      summary: [
        { label: 'Campaigns with measurable ROI', value: String(roiRows.length) },
        { label: 'Total Spend Covered', value: fmtMoney(roiRows.reduce((s, r) => s + r.spent, 0), cur) },
      ],
      notes: roiRows.length === 0 ? 'ROI cannot be calculated yet — requires campaigns with recorded actual spending and lead results.' : undefined,
    });

    return defs;
  }, [campaigns, expenses, posts, requests, budgets, cur]);

  const active = reports.find(r => r.id === open) || null;
  const owners = Array.from(new Set(m.campaigns.map(c => c.owner).filter(Boolean)));
  const vendors = Array.from(new Set(m.expenses.map(e => e.vendor).filter(Boolean)));

  const campaignOptions = useMemo(() => {
    const ids = new Set<string>([...m.campaigns.map(c => c.id), ...m.expenses.map(e => e.campaignId).filter(Boolean)]);
    return Array.from(ids);
  }, [m.campaigns, m.expenses]);

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Reports & Analytics</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Reports · totals reconcile with the underlying records</div>
        </div>
        <button className="btn-ghost btn-sm" onClick={() => window.print()} title="Print-friendly layout">🖨 Print</button>
      </div>

      {/* Report filters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, background: '#fff', border: '1px solid #E7EBF0', borderRadius: 10, padding: 10 }}>
        <select value={period} onChange={e => setPeriod(e.target.value)} style={selStyle}>{PERIODS.map(p => <option key={p}>{p}</option>)}</select>
        {period === 'Custom' && (<><input type="date" value={from} onChange={e => setFrom(e.target.value)} style={selStyle} /><input type="date" value={to} onChange={e => setTo(e.target.value)} style={selStyle} /></>)}
        <select value={campaignF} onChange={e => setCampaignF(e.target.value)} style={selStyle}><option value="all">All Campaigns</option>{campaignOptions.map(id => <option key={id} value={id}>{m.campaigns.find(c => c.id === id)?.name || id}</option>)}</select>
        <select value={ownerF} onChange={e => setOwnerF(e.target.value)} style={selStyle}><option value="all">All Owners</option>{owners.map(o => <option key={o}>{o}</option>)}</select>
        <select value={statusF} onChange={e => setStatusF(e.target.value)} style={selStyle}><option value="all">All Statuses</option>{['Active', 'Pending Approval', 'Approved', 'Paused', 'Completed', 'Cancelled'].map(s => <option key={s}>{s}</option>)}</select>
        <select value={categoryF} onChange={e => setCategoryF(e.target.value)} style={selStyle}><option value="all">All Categories</option>{Array.from(new Set([...m.expenses.map(e => e.category), ...m.budgets.map(b => b.category)])).map(c => <option key={c}>{c}</option>)}</select>
        <select value={vendorF} onChange={e => setVendorF(e.target.value)} style={selStyle}><option value="all">All Vendors</option>{vendors.map(v => <option key={v}>{v}</option>)}</select>
      </div>

      {/* Catalogue */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12, marginBottom: 14 }}>
        {reports.map(r => (
          <div key={r.id} onClick={() => setOpen(r.id)} style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', padding: 14, cursor: 'pointer' }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 4 }}>{r.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 8 }}>{r.desc}</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--fac-text-mute)' }}>
              <span>{r.summary.map(s => s.label).join(' · ')}</span>
              <span style={{ fontWeight: 700, color: 'var(--fac-primary)' }}>Open →</span>
            </div>
          </div>
        ))}
      </div>

      {/* Report detail */}
      {active && (
        <Panel title={active.name} extra={
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-outline btn-sm" onClick={() => { exportCsv(active.id, active.cols, active.rows); m.toast('Report exported as CSV'); }}>Export CSV</button>
            <button className="btn-ghost btn-sm" onClick={() => setOpen(null)}>Close</button>
          </div>
        }>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(3, active.summary.length)}, 1fr)`, gap: 10, marginBottom: 12 }}>
            {active.summary.map(s => <Kpi key={s.label} label={s.label} value={s.value} />)}
          </div>
          {active.notes && (
            <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: '#92400E', marginBottom: 10 }}>
              ⓘ {active.notes}
            </div>
          )}
          {active.rows.length ? (
            <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 480px)' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr>{active.cols.map(c => <th key={c.key} style={thP(c.right)}>{c.label}</th>)}</tr></thead>
                <tbody>
                  {active.rows.map((row, i) => (
                    <tr key={i} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      {active.cols.map(c => (
                        <td key={c.key} style={{ ...td(c.right), fontWeight: c.right ? 600 : 500 }}>
                          {typeof row[c.key] === 'string' && ['Pending Approval', 'Approved', 'Rejected', 'Completed', 'Paid', 'Draft', 'Scheduled', 'Published', 'Sent to Finance', 'Partially Paid', 'Cancelled', 'Submitted', 'Under Review', 'In Progress', 'Assigned'].includes(row[c.key] as string)
                            ? <StatusChip status={row[c.key] as string} />
                            : String(row[c.key] ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty text="No records in the selected period/filters — adjust filters or record data first" />}
        </Panel>
      )}
    </div>
  );
}
