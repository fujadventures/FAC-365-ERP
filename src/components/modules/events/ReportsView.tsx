/*
 * Reports & analytics — computed from live module data only (no sample series).
 * Covers portfolio health, budget vs actual, attendance, spend by category,
 * sponsorship, risk and feedback. Supports a date-range filter, CSV export and
 * browser printing.
 */
'use client';
import React, { useMemo, useState } from 'react';
import {
  useEvents, Kpi, Panel, Toolbar, BarRow, EmptyRow,
  thStyle, tdStyle, formatMoney, today, daysUntil, sum, eventStageName,
} from './shared';
import { advanceStageName } from '@/lib/event-finance';

/*
 * The financial reports the procedure names. They read the same Finance
 * snapshot the desk works from - never a second calculation - so a number in a
 * report is the number Finance is acting on.
 */
export interface FinanceEvent {
  id: string; title: string; coordinator: string; date: string; status: string;
  approvalStatus?: string; approvalStage?: string; operationalStatus?: string;
  allocationStatus?: string; closed?: boolean;
  totals: { budget: number; actual: number; committed: number; reserved: number; available: number };
  settlement?: { utilisation: number; variance: number; paymentsMade: number; outstandingLiability: number;
    blockers: string[]; closed: boolean; overdueAdvances: number };
  reports?: {
    lpos: { event: string; number: string; supplier: string; amount: number; status: string; payment: string;
      invoiced: number; outstanding: number; voided: boolean }[];
    advances: { event: string; ref: string; purpose: string; requester: string; amount: number; approved: number;
      returned: number; outstanding: number; due: string; status: string; overdue: boolean }[];
    bills: { event: string; link: string; ref: string; invoiceNo: string; supplier: string; date: string;
      amount: number; vat: number; status: string; by: string; verifiedBy: string }[];
  };
}

const FIN_REPORTS = [
  { id: 'pending', label: 'Pending event approvals' },
  { id: 'budget', label: 'Event budget' },
  { id: 'lpo', label: 'Event LPO' },
  { id: 'advance', label: 'Event cash advance' },
  { id: 'outstanding', label: 'Outstanding cash advances' },
  { id: 'invoice', label: 'Event invoice' },
  { id: 'reconciliation', label: 'Event financial reconciliation' },
  { id: 'closure', label: 'Events awaiting closure' },
  { id: 'supplier', label: 'Supplier payments by event' },
  { id: 'executive', label: 'GM executive summary' },
] as const;

const flat = (events: FinanceEvent[], pick: (event: FinanceEvent) => string[][]) =>
  events.flatMap(pick);

export function financeReport(id: string, events: FinanceEvent[]): { columns: string[]; rows: string[][]; note: string } {
  const money = formatMoney;
  const stage = (event: FinanceEvent) => eventStageName(event, { allocationStatus: event.allocationStatus, closed: event.closed });
  const tables = {
    pending: {
      columns: ['Event', 'Reference', 'Stage', 'Coordinator', 'Date'],
      rows: events.filter(event => event.approvalStatus === 'Pending Review')
        .map(event => [event.title, event.id, stage(event), event.coordinator || '—', event.date || '—']),
      note: 'No event is awaiting an approval decision.',
    },
    budget: {
      columns: ['Event', 'Stage', 'Approved budget', 'Committed', 'Actual', 'Reserved', 'Available', 'Utilisation', 'Variance'],
      rows: events.filter(event => !!event.allocationStatus)
        .map(event => [event.title, stage(event), money(event.totals.budget), money(event.totals.committed),
          money(event.totals.actual), money(event.totals.reserved), money(event.totals.available),
          `${(event.settlement?.utilisation || 0).toFixed(1)}%`, money(event.settlement?.variance || 0)]),
      note: 'No event has a budget prepared yet.',
    },
    lpo: {
      columns: ['Event', 'LPO', 'Supplier', 'Amount', 'Status', 'Payment', 'Invoiced', 'Outstanding'],
      rows: flat(events, event => (event.reports?.lpos || []).map(lpo => [event.title, lpo.number, lpo.supplier,
        money(lpo.amount), lpo.status, lpo.payment, money(lpo.invoiced), money(lpo.outstanding)])),
      note: 'No LPO is linked to an event.',
    },
    advance: {
      columns: ['Event', 'Reference', 'Purpose', 'Requester', 'Advance', 'Approved bills', 'Returned', 'Outstanding', 'Settle by', 'Status'],
      rows: flat(events, event => (event.reports?.advances || []).map(advance => [event.title, advance.ref,
        advance.purpose, advance.requester, money(advance.amount), money(advance.approved), money(advance.returned),
        money(advance.outstanding), advance.due || '—', advanceStageName(advance)])),
      note: 'No cash advance has been requested.',
    },
    outstanding: {
      columns: ['Event', 'Reference', 'Requester', 'Outstanding', 'Settle by', 'Status'],
      rows: flat(events, event => (event.reports?.advances || []).filter(advance => advance.outstanding > 0)
        .map(advance => [event.title, advance.ref, advance.requester, money(advance.outstanding),
          advance.due || '—', advanceStageName(advance)])),
      note: 'Every cash advance is settled.',
    },
    invoice: {
      columns: ['Event', 'Invoice', 'Against', 'Supplier', 'Date', 'Total', 'VAT', 'Status', 'Filed by', 'Verified by'],
      rows: flat(events, event => (event.reports?.bills || []).map(bill => [event.title, bill.invoiceNo || '—',
        bill.link, bill.supplier || '—', bill.date || '—', money(bill.amount), money(bill.vat), bill.status,
        bill.by || '—', bill.verifiedBy || '—'])),
      note: 'No supplier invoice has been filed.',
    },
    reconciliation: {
      columns: ['Event', 'Budget', 'Actual', 'Payments made', 'Still owed', 'Outstanding'],
      rows: events.filter(event => !!event.settlement && !event.settlement.closed)
        .map(event => [event.title, money(event.totals.budget), money(event.totals.actual),
          money(event.settlement?.paymentsMade || 0), money(event.settlement?.outstandingLiability || 0),
          (event.settlement?.blockers || []).join('; ') || 'clear']),
      note: 'Nothing is awaiting reconciliation.',
    },
    closure: {
      columns: ['Event', 'Stage', 'Operations', 'Outstanding before closure'],
      rows: events.filter(event => !event.closed && !!event.allocationStatus)
        .map(event => [event.title, stage(event), event.operationalStatus === 'Completed' ? 'complete' : 'still running',
          (event.settlement?.blockers || []).join('; ') || 'nothing - Finance can close it']),
      note: 'No event is waiting to be closed.',
    },
    supplier: {
      columns: ['Supplier', 'Event', 'LPO', 'Amount', 'Invoiced', 'Outstanding', 'Payment'],
      rows: flat(events, event => (event.reports?.lpos || []).filter(lpo => !lpo.voided)
        .map(lpo => [lpo.supplier, event.title, lpo.number, money(lpo.amount), money(lpo.invoiced),
          money(lpo.outstanding), lpo.payment])),
      note: 'No supplier is owed anything by an event.',
    },
    executive: {
      columns: ['Event', 'Date', 'Stage', 'Budget', 'Actual', 'Utilisation', 'Still owed', 'Open blockers'],
      rows: events.map(event => [event.title, event.date || '—', stage(event), money(event.totals.budget),
        money(event.totals.actual), `${(event.settlement?.utilisation || 0).toFixed(1)}%`,
        money(event.settlement?.outstandingLiability || 0), String((event.settlement?.blockers || []).length)]),
      note: 'There are no events to report on.',
    },
  };
  return tables[id as keyof typeof tables] || tables.executive;
}

export default function ReportsView() {
  const ctx = useEvents();
  const ds = ctx.datasets;

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [report, setReport] = useState<string>('pending');

  const events = useMemo(() => ds.events.rows
    .filter(e => !Number(e.softDeleted || 0))
    .filter(e => !eventFilter || e.id === eventFilter)
    .filter(e => {
      if (!from && !to) return true;
      const d = e.startDate || e.createdDate || '';
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      return true;
    }), [ds.events.rows, from, to, eventFilter]);

  const eventIds = useMemo(() => new Set(events.map(e => e.id)), [events]);
  const inScope = <T extends { eventId?: string }>(rows: T[]) => rows.filter(r => !r.eventId || eventIds.has(r.eventId));

  const budgets = inScope(ds.budgets.rows);
  const expenses = inScope(ds.expenses.rows);
  const attendees = inScope(ds.attendees.rows);
  const sponsorships = inScope(ds.sponsorships.rows);
  const risks = inScope(ds.risks.rows);
  const incidents = inScope(ds.incidents.rows);
  const feedback = inScope(ds.feedback.rows);
  const evaluations = inScope(ds.evaluations.rows);
  const tasks = inScope(ds.tasks.rows);
  const permits = inScope(ds.permits.rows);
  const purchaseRequests = inScope(ds.purchaseRequests.rows);

  /* Finance's own portfolio, read from the service it works in. */
  const financeEvents = (ctx.eventFinance.data?.events || []) as FinanceEvent[];
  const financeTable = useMemo(() => financeReport(report, financeEvents), [report, financeEvents]);

  const totalBudget = events.reduce((s, e) => s + (Number(e.budget) || 0), 0);
  const planned = sum(budgets as unknown as Record<string, unknown>[], 'planned');
  const revised = sum(budgets as unknown as Record<string, unknown>[], 'revised');
  const committed = sum(budgets as unknown as Record<string, unknown>[], 'committed');
  const actual = sum(budgets as unknown as Record<string, unknown>[], 'actual');
  const expenseTotal = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const expensePaid = expenses.reduce((s, e) => s + (Number(e.paidAmount) || 0), 0);
  const sponsorshipCash = sponsorships.reduce((s, d) => s + (Number(d.cashContribution) || 0), 0);
  const sponsorshipInKind = sponsorships.reduce((s, d) => s + (Number(d.inKindContribution) || 0), 0);

  const registered = attendees.filter(a => !['Cancelled', 'No Show'].includes(a.registrationStatus));
  const expected = events.reduce((s, e) => s + (Number(e.expectedCapacity) || 0), 0);
  const attendanceRate = expected > 0 ? Math.round((registered.length / expected) * 100) : 0;

  const completed = events.filter(e => ['Completed', 'Post-Event Review', 'Closed'].includes(e.status));
  const openRisks = risks.filter(r => !['Mitigated', 'Closed', 'Accepted'].includes(r.status));
  const criticalRisks = openRisks.filter(r => r.severity === 'Critical');
  const openIncidents = incidents.filter(i => ['Open', 'Investigating'].includes(i.status));
  const expiringPermits = permits.filter(p => {
    const d = daysUntil(p.expiryDate);
    return d !== null && d >= 0 && d <= 30 && p.approvalStatus === 'Approved';
  });
  const expiredPermits = permits.filter(p => p.expiryDate && p.expiryDate < today() && p.approvalStatus !== 'Rejected');
  const openTasks = tasks.filter(t => !['Completed', 'Cancelled'].includes(t.status));
  const overdueTasks = openTasks.filter(t => t.dueDate && t.dueDate < today());
  const taskRate = tasks.length ? Math.round((tasks.filter(t => t.status === 'Completed').length / tasks.length) * 100) : 0;
  const avgRating = feedback.length ? feedback.reduce((s, f) => s + (Number(f.rating) || 0), 0) / feedback.length : 0;

  const statusCounts = useMemo(() => {
    const m = new Map<string, number>();
    events.forEach(e => m.set(e.status || 'Unknown', (m.get(e.status || 'Unknown') || 0) + 1));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [events]);

  const budgetByCategory = useMemo(() => {
    const m = new Map<string, { planned: number; actual: number; committed: number }>();
    budgets.forEach(b => {
      const cur = m.get(b.category) || { planned: 0, actual: 0, committed: 0 };
      cur.planned += Number(b.revised) || Number(b.planned) || 0;
      cur.actual += Number(b.actual) || 0;
      cur.committed += Number(b.committed) || 0;
      m.set(b.category, cur);
    });
    return Array.from(m.entries()).sort((a, b) => b[1].planned - a[1].planned);
  }, [budgets]);

  const expenseByCategory = useMemo(() => {
    const m = new Map<string, number>();
    expenses.forEach(e => m.set(e.category || 'Other', (m.get(e.category || 'Other') || 0) + (Number(e.amount) || 0)));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  const topEvents = useMemo(() => events
    .map(e => ({ title: e.title, budget: Number(e.budget) || 0 }))
    .sort((a, b) => b.budget - a.budget)
    .slice(0, 8), [events]);

  const attendanceByEvent = useMemo(() => events
    .map(e => ({ title: e.title, count: attendees.filter(a => a.eventId === e.id && !['Cancelled', 'No Show'].includes(a.registrationStatus)).length }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8), [events, attendees]);

  const riskSeverity = useMemo(() => ['Critical', 'High', 'Medium', 'Low'].map(sev => ({
    sev, count: risks.filter(r => r.severity === sev).length,
  })), [risks]);

  const incidentSeverity = useMemo(() => ['Critical', 'High', 'Medium', 'Low'].map(sev => ({
    sev, count: incidents.filter(i => i.severity === sev).length,
  })), [incidents]);

  const sponsorTiers = useMemo(() => {
    const m = new Map<string, number>();
    sponsorships.forEach(s => m.set(s.tier || 'Custom', (m.get(s.tier || 'Custom') || 0) + (Number(s.cashContribution) || 0)));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [sponsorships]);

  const decisionCounts = useMemo(() => {
    const decided = ds.approvals.rows.filter(a => a.decision && a.decision !== 'Pending');
    return {
      approved: decided.filter(a => a.decision === 'Approved').length,
      rejected: decided.filter(a => a.decision === 'Rejected').length,
      returned: decided.filter(a => a.decision === 'Returned for Revision').length,
    };
  }, [ds.approvals.rows]);

  const eventRows = events.map(e => {
    const eBudgets = budgets.filter(b => b.eventId === e.id);
    const eExpenses = expenses.filter(x => x.eventId === e.id);
    const eAttendees = attendees.filter(a => a.eventId === e.id && !['Cancelled', 'No Show'].includes(a.registrationStatus));
    const eFeedback = feedback.filter(f => f.eventId === e.id);
    return {
      event: e,
      planned: eBudgets.reduce((s, b) => s + (Number(b.revised) || Number(b.planned) || 0), 0),
      actual: eBudgets.reduce((s, b) => s + (Number(b.actual) || 0), 0) || eExpenses.reduce((s, x) => s + (Number(x.amount) || 0), 0),
      attendees: eAttendees.length,
      rating: eFeedback.length ? eFeedback.reduce((s, f) => s + (Number(f.rating) || 0), 0) / eFeedback.length : 0,
    };
  });

  const exportReport = () => {
    ctx.exportCsv('event-management-report', eventRows, r => ({
      Ref: r.event.eventNo,
      Event: r.event.title,
      Type: r.event.type,
      Status: r.event.status,
      Approval: r.event.approvalStatus,
      StartDate: r.event.startDate,
      EndDate: r.event.endDate,
      Venue: r.event.venue,
      Manager: r.event.eventManager,
      Budget: Number(r.event.budget) || 0,
      PlannedLines: r.planned,
      ActualSpend: r.actual,
      Registrations: r.attendees,
      AvgRating: r.rating ? r.rating.toFixed(2) : '',
    }));
  };

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Reports & Analytics</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Live portfolio, financial, attendance and risk reporting — computed from records, not sample data.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={exportReport}>Export CSV</button>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }} onClick={() => window.print()}>Print</button>
        </div>
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">Portfolio — all events</option>
          {ds.events.rows.filter(e => !Number(e.softDeleted || 0)).map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <label style={{ fontSize: 11, color: 'var(--text-sub)' }}>From</label>
        <input className="form-input" type="date" style={{ maxWidth: 150 }} value={from} onChange={e => setFrom(e.target.value)} />
        <label style={{ fontSize: 11, color: 'var(--text-sub)' }}>To</label>
        <input className="form-input" type="date" style={{ maxWidth: 150 }} value={to} onChange={e => setTo(e.target.value)} />
        {(from || to || eventFilter) && <button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => { setFrom(''); setTo(''); setEventFilter(''); }}>Clear</button>}
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{events.length} event(s) in scope</span>
      </Toolbar>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Events in scope" value={events.length} />
        <Kpi label="Completed / closed" value={completed.length} />
        <Kpi label="Total event budget" value={formatMoney(totalBudget)} />
        <Kpi label="Planned budget lines" value={formatMoney(revised || planned)} />
        <Kpi label="Committed" value={formatMoney(committed)} />
        <Kpi label="Actual spend" value={formatMoney(actual || expenseTotal)} />
        <Kpi label="Paid to vendors" value={formatMoney(expensePaid)} />
        <Kpi label="Sponsorship cash" value={formatMoney(sponsorshipCash)} />
        <Kpi label="Registrations" value={registered.length} hint={`Expected capacity ${expected}`} />
        <Kpi label="Attendance vs capacity" value={events.length ? `${attendanceRate}%` : '—'} />
        <Kpi label="Avg feedback rating" value={feedback.length ? `${avgRating.toFixed(2)} / 5` : '—'} />
        <Kpi label="Open risks" value={openRisks.length} warn={openRisks.length > 0} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 12, marginBottom: 12 }}>
        <Panel title="Events by status">
          {statusCounts.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No events in scope.</div> : statusCounts.map(([s, n]) => (
            <BarRow key={s} label={s} value={n} max={Math.max(1, ...statusCounts.map(x => x[1]))} color="#005172" />
          ))}
        </Panel>

        <Panel title="Budget by category" action="planned vs actual">
          {budgetByCategory.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No budget lines.</div> : budgetByCategory.map(([cat, v]) => (
            <div key={cat} style={{ marginBottom: 7 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5 }}>
                <span>{cat}</span>
                <span style={{ color: 'var(--text-sub)' }}>{formatMoney(v.actual)} / {formatMoney(v.planned)}</span>
              </div>
              <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 3, overflow: 'hidden', marginTop: 2 }}>
                <div style={{ width: `${v.planned > 0 ? Math.min(100, Math.round((v.actual / v.planned) * 100)) : 0}%`, height: '100%', background: v.actual > v.planned ? '#A32A22' : '#1F6E43' }} />
              </div>
            </div>
          ))}
        </Panel>

        <Panel title="Expenses by category">
          {expenseByCategory.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No expenses recorded.</div> : expenseByCategory.slice(0, 10).map(([cat, v]) => (
            <BarRow key={cat} label={cat} value={v} max={Math.max(1, ...expenseByCategory.map(x => x[1]))} color="#B45309" suffix="" />
          ))}
        </Panel>

        <Panel title="Top events by budget">
          {topEvents.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No events.</div> : topEvents.map(e => (
            <BarRow key={e.title} label={e.title} value={e.budget} max={Math.max(1, ...topEvents.map(x => x.budget))} color="#0A3E56" />
          ))}
        </Panel>

        <Panel title="Attendance by event" action="registered attendees">
          {attendanceByEvent.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No registrations.</div> : attendanceByEvent.map(a => (
            <BarRow key={a.title} label={a.title} value={a.count} max={Math.max(1, ...attendanceByEvent.map(x => x.count))} color="#10B981" />
          ))}
        </Panel>

        <Panel title="Risk & incident profile">
          <div style={{ fontSize: 10.5, color: 'var(--text-sub)', marginBottom: 6 }}>Risk register by severity</div>
          {riskSeverity.map(r => (
            <BarRow key={`r-${r.sev}`} label={r.sev} value={r.count} max={Math.max(1, ...riskSeverity.map(x => x.count))} color={r.sev === 'Critical' || r.sev === 'High' ? '#A32A22' : r.sev === 'Medium' ? '#C2A96B' : '#1F6E43'} />
          ))}
          <div style={{ fontSize: 10.5, color: 'var(--text-sub)', margin: '8px 0 6px' }}>Incidents by severity</div>
          {incidentSeverity.map(r => (
            <BarRow key={`i-${r.sev}`} label={r.sev} value={r.count} max={Math.max(1, ...incidentSeverity.map(x => x.count))} color={r.sev === 'Critical' || r.sev === 'High' ? '#A32A22' : r.sev === 'Medium' ? '#C2A96B' : '#1F6E43'} />
          ))}
        </Panel>

        <Panel title="Sponsorship by tier" action="cash received">
          {sponsorTiers.length === 0 ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No sponsorship cash recorded.</div> : sponsorTiers.map(([tier, v]) => (
            <BarRow key={tier} label={tier} value={v} max={Math.max(1, ...sponsorTiers.map(x => x[1]))} color="#7A3B15" />
          ))}
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>In-kind value: {formatMoney(sponsorshipInKind)}</div>
        </Panel>

        <Panel title="Operational health">
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 11 }}>
            <div><strong>Task completion</strong><br />{taskRate}% ({openTasks.length} open)</div>
            <div><strong>Overdue tasks</strong><br /><span style={{ color: overdueTasks.length ? '#A32A22' : undefined }}>{overdueTasks.length}</span></div>
            <div><strong>Open incidents</strong><br /><span style={{ color: openIncidents.length ? '#A32A22' : undefined }}>{openIncidents.length}</span></div>
            <div><strong>Critical risks</strong><br /><span style={{ color: criticalRisks.length ? '#A32A22' : undefined }}>{criticalRisks.length}</span></div>
            <div><strong>Permits expiring</strong><br />{expiringPermits.length}</div>
            <div><strong>Expired permits</strong><br /><span style={{ color: expiredPermits.length ? '#A32A22' : undefined }}>{expiredPermits.length}</span></div>
            <div><strong>Purchase requests</strong><br />{purchaseRequests.length} ({purchaseRequests.filter(p => p.status === 'Submitted').length} pending)</div>
            <div><strong>Evaluations</strong><br />{evaluations.filter(e => e.status === 'Approved').length} approved / {evaluations.length}</div>
          </div>
          <div style={{ borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 6, fontSize: 10.5, color: 'var(--text-sub)' }}>
            Decisions: {decisionCounts.approved} approved · {decisionCounts.rejected} rejected · {decisionCounts.returned} returned for revision.
          </div>
        </Panel>
      </div>

      <Panel title="Financial reports" action={`${financeTable.rows.length} row(s)`}>
        <div role="group" aria-label="Financial reports" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {FIN_REPORTS.map(item => <button key={item.id} type="button"
            className={report === item.id ? 'btn-sm btn-primary' : 'btn-sm'}
            aria-pressed={report === item.id} onClick={() => setReport(item.id)}>{item.label}</button>)}
        </div>
        {!financeTable.rows.length
          ? <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>
              {ctx.eventFinance.error ? 'The Finance service is unavailable.' : financeTable.note}
            </div>
          : <div style={{ overflowX: 'auto' }}>
            <table aria-label={FIN_REPORTS.find(item => item.id === report)?.label} style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{financeTable.columns.map(column => <th key={column} scope="col" style={thStyle}>{column}</th>)}</tr></thead>
              <tbody>
                {financeTable.rows.map((row, index) => <tr key={index} style={{ background: index % 2 ? 'rgba(0,0,0,0.015)' : 'transparent' }}>
                  {row.map((cell, position) => <td key={position} style={tdStyle}>{cell}</td>)}
                </tr>)}
              </tbody>
            </table>
          </div>}
      </Panel>

      <Panel title="Event scorecard" action={`${eventRows.length} event(s)`}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Event</th><th style={thStyle}>Status</th><th style={thStyle}>Dates</th>
              <th style={thStyle}>Budget</th><th style={thStyle}>Planned lines</th><th style={thStyle}>Actual</th>
              <th style={thStyle}>Variance</th><th style={thStyle}>Registrations</th><th style={thStyle}>Rating</th>
            </tr></thead>
            <tbody>
              {eventRows.length === 0 && <EmptyRow colSpan={9} msg="No events match the current filters." />}
              {eventRows.map(r => {
                const variance = r.actual - r.planned;
                return (
                  <tr key={r.event.id}>
                    <td style={tdStyle}><div style={{ fontWeight: 600 }}>{r.event.title}</div><div style={{ fontSize: 9.5, color: 'var(--text-sub)' }}>{r.event.eventNo} · {r.event.eventManager || 'unassigned'}</div></td>
                    <td style={tdStyle}>{r.event.status}</td>
                    <td style={tdStyle}>{r.event.startDate || '—'}{r.event.endDate ? ` → ${r.event.endDate}` : ''}</td>
                    <td style={tdStyle}>{formatMoney(Number(r.event.budget) || 0)}</td>
                    <td style={tdStyle}>{formatMoney(r.planned)}</td>
                    <td style={tdStyle}>{formatMoney(r.actual)}</td>
                    <td style={{ ...tdStyle, color: variance > 0 ? '#A32A22' : 'var(--good)' }}>{variance > 0 ? '+' : ''}{formatMoney(variance)}</td>
                    <td style={tdStyle}>{r.attendees}</td>
                    <td style={tdStyle}>{r.rating ? `${r.rating.toFixed(2)}★` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
