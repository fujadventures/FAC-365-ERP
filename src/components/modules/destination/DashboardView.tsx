'use client';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import React, { useMemo, useState } from 'react';
import {
  useDestination, Panel, Kpi, BarRow, EvBadge, Toolbar, Kpi as _Kpi,
  formatMoney, shortMoney, toNum, pct, today, daysUntil, DESTINATION_CATEGORIES,
  DESTINATION_STATUSES, PRIORITIES, statusColor, priorityColor, conditionColor,
} from './shared';
import type { Destination } from './shared';
import { DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";
import { Button } from '@/components/ui/FAC360Buttons';


function MiniList({ items, empty }: { items: { id: string; label: string; meta?: string; status?: string; onClick?: () => void }[]; empty: string }) {
  if (!items.length) return <div style={{ fontSize: 12, color: 'var(--text-sub)', padding: '8px 0' }}>{empty}</div>;
  return (
    <div>
      {items.map(i => (
        <div key={i.id} onClick={i.onClick} style={{
          display: 'flex', gap: 8, alignItems: 'center', padding: '5px 0',
          borderBottom: '1px solid var(--border-color, var(--fac-line))', cursor: i.onClick ? 'pointer' : 'default', fontSize: 12,
        }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.label}</div>
            {i.meta && <div style={{ color: 'var(--text-sub)', fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.meta}</div>}
          </div>
          {i.status && <EvBadge s={i.status} />}
        </div>
      ))}
    </div>
  );
}

function ChartPanel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return <Panel title={title} action={action}>{children}</Panel>;
}

export default function DashboardView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [destFilter, setDestFilter] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [fy, setFy] = useState('');

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);
  const filteredDests = useMemo(() => dests.filter(x =>
    (!destFilter || x.id === destFilter) &&
    (!regionFilter || x.region === regionFilter) &&
    (!categoryFilter || x.category === categoryFilter) &&
    (!statusFilter || x.status === statusFilter)
  ), [dests, destFilter, regionFilter, categoryFilter, statusFilter]);

  const destIds = useMemo(() => new Set(filteredDests.map(x => x.id)), [filteredDests]);
  const inScope = <T extends { destId?: string }>(rows: T[]): T[] =>
    filteredDests.length === dests.length ? rows : rows.filter(r => destIds.has(String(r.destId || '')));
  const inWindow = (date: string | undefined): boolean => {
    if (!date) return true;
    if (fromDate && date < fromDate) return false;
    if (toDate && date > toDate) return false;
    if (fy) {
      const y = parseInt(fy.slice(0, 4), 10);
      const start = `${y}-04-01`, end = `${y + 1}-03-31`;
      if (date < start || date > end) return false;
    }
    return true;
  };

  const requests = inScope(d.requests.rows).filter(r => inWindow(r.requestDate) && (!priorityFilter || r.priority === priorityFilter));
  const workOrders = inScope(d.workOrders.rows).filter(w => !Number(w.softDeleted || 0) && inWindow(w.scheduledStart));
  const inspections = inScope(d.inspections.rows).filter(i => inWindow(i.inspectionDate));
  const warnings = inScope(d.warnings.rows);
  const incidents = inScope(d.incidents.rows);
  const modifications = inScope(d.modifications.rows).filter(m => !Number(m.softDeleted || 0));
  const schedules = inScope(d.schedules.rows);
  const budgets = inScope(d.budgets.rows).filter(b => b.status !== 'Rejected');
  const costs = inScope(d.costs.rows).filter(c => inWindow(c.paymentDate || c.createdDate || ''));
  const invoices = inScope(d.invoices.rows);
  const fines = inScope(d.fines.rows);
  const documents = inScope(d.documents.rows);
  const rangerAssignments = inScope(d.rangerAssignments.rows);
  const contractorAssignments = inScope(d.contractorAssignments.rows);

  const planned = budgets.reduce((s, b) => s + toNum(b.revised || b.planned), 0);
  const committed = budgets.reduce((s, b) => s + toNum(b.committed), 0);
  const actual = budgets.reduce((s, b) => s + toNum(b.actual), 0);
  const paid = budgets.reduce((s, b) => s + toNum(b.paid), 0);
  const outstanding = invoices.filter(i => !['Paid', 'Rejected'].includes(i.status)).reduce((s, i) => s + Math.max(0, toNum(i.amount) - toNum(i.paidAmount)), 0);
  const pendingCosts = costs.filter(c => !c.approvedBy);
  const activeWarnings = warnings.filter(w => ['Reported', 'Reviewed', 'Active', 'Corrective Action', 'Verification'].includes(w.status));
  const openIncidents = incidents.filter(i => i.status !== 'Closed');
  const openWos = workOrders.filter(w => ['Approved', 'Scheduled', 'In Progress', 'Awaiting Materials', 'On Hold', 'Emergency Work', 'Reopened'].includes(w.status));
  const overdueWos = workOrders.filter(w => w.scheduledEnd && w.scheduledEnd < today() && !['Completed', 'Closed', 'Cancelled'].includes(w.status));
  const completedWos = workOrders.filter(w => ['Completed', 'Quality Inspection', 'Safety Verification', 'Cost Approval', 'Closed'].includes(w.status));
  const overdueSchedules = schedules.filter(s => s.nextDue && s.nextDue < today() && s.status === 'Active');
  const failedInspections = inspections.filter(i => ['Fail', 'Needs Attention'].includes(i.result));
  const upcomingInspections = inspections.filter(i => i.nextInspectionDate && (daysUntil(i.nextInspectionDate) ?? 99) >= 0 && (daysUntil(i.nextInspectionDate) ?? 99) <= 30);

  const [showFilters, setShowFilters] = useState(false);

  /* ── charts ── */
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    filteredDests.forEach(x => m.set(x.category || 'Other', (m.get(x.category || 'Other') || 0) + 1));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [filteredDests]);
  const byStatus = useMemo(() => {
    const m = new Map<string, number>();
    filteredDests.forEach(x => m.set(x.status || 'Active', (m.get(x.status || 'Active') || 0) + 1));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredDests]);
  const reqByStatus = useMemo(() => {
    const m = new Map<string, number>();
    requests.forEach(x => m.set(x.status || 'Draft', (m.get(x.status || 'Draft') || 0) + 1));
    return Array.from(m.entries());
  }, [requests]);
  const costByDest = useMemo(() => {
    const m = new Map<string, number>();
    workOrders.forEach(w => m.set(w.destName || w.destId, (m.get(w.destName || w.destId) || 0) + toNum(w.actualCost || w.approvedCost || w.estimatedCost)));
    costs.forEach(c => m.set(c.destName || c.destId, (m.get(c.destName || c.destId) || 0) + toNum(c.amount) * 0.5));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [workOrders, costs]);
  const monthlyCost = useMemo(() => {
    const m = new Map<string, number>();
    costs.forEach(c => {
      const k = String(c.paymentDate || c.createdDate || '').slice(0, 7);
      if (k) m.set(k, (m.get(k) || 0) + toNum(c.amount));
    });
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
  }, [costs]);
  const jobsByCategory = useMemo(() => {
    const m = new Map<string, number>();
    requests.forEach(r => m.set(r.category || 'Other', (m.get(r.category || 'Other') || 0) + 1));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [requests]);
  const inspectionResults = useMemo(() => {
    const m = new Map<string, number>();
    inspections.forEach(i => m.set(i.result || 'Pass', (m.get(i.result || 'Pass') || 0) + 1));
    return Array.from(m.entries());
  }, [inspections]);
  const risksBySeverity = useMemo(() => {
    const m = new Map<string, number>();
    activeWarnings.forEach(w => m.set(w.severity || 'Medium', (m.get(w.severity || 'Medium') || 0) + 1));
    return ['Critical', 'High', 'Medium', 'Low'].map(k => [k, m.get(k) || 0] as [string, number]);
  }, [activeWarnings]);
  const contractorPerf = useMemo(() => {
    const m = new Map<string, { total: number; n: number }>();
    contractorAssignments.forEach(a => {
      const k = a.contractorName || 'Unassigned';
      const cur = m.get(k) || { total: 0, n: 0 };
      if (toNum(a.qualityRating) > 0) { cur.total += toNum(a.qualityRating); cur.n += 1; }
      m.set(k, cur);
    });
    return Array.from(m.entries()).filter(([, v]) => v.n > 0).map(([k, v]) => [k, Math.round((v.total / v.n) * 10) / 10] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [contractorAssignments]);
  const assetCondition = useMemo(() => {
    const m = new Map<string, number>();
    inScope(d.assets.rows).forEach(a => m.set(a.condition || 'Good', (m.get(a.condition || 'Good') || 0) + 1));
    return ['Excellent', 'Good', 'Fair', 'Poor', 'Critical'].map(k => [k, m.get(k) || 0] as [string, number]);
  }, [d.assets.rows, filteredDests]);
  const modProgress = useMemo(() => modifications.filter(m => !['Closed', 'Rejected', 'Cancelled'].includes(m.status)).map(m => ({
    id: m.id, name: m.destName || m.destId, progress: toNum(m.progress), status: m.status,
  })).sort((a, b) => b.progress - a.progress).slice(0, 6), [modifications]);
  const closureTrend = useMemo(() => {
    const m = new Map<string, number>();
    dests.filter(x => ['Temporarily Closed', 'Seasonal Closure', 'Inactive', 'Decommissioned'].includes(x.status))
      .forEach(x => { const k = String(x.updatedDate || x.createdDate || '').slice(0, 7); if (k) m.set(k, (m.get(k) || 0) + 1); });
    return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
  }, [dests]);
  const preventive = workOrders.filter(w => w.maintenanceType === 'Preventive').length || schedules.length;
  const corrective = workOrders.filter(w => w.maintenanceType !== 'Preventive').length || Math.max(0, requests.length - schedules.length);
  const completionRate = pct(workOrders.filter(w => ['Completed', 'Closed', 'Cost Approval', 'Safety Verification', 'Quality Inspection'].includes(w.status)).length, workOrders.length);

  const budgetUtil = pct(actual, planned);
  const expiringDocs = documents.filter(x => x.expiryDate && (daysUntil(x.expiryDate) ?? 99) >= 0 && (daysUntil(x.expiryDate) ?? 99) <= 30);
  const outstandingCharges = costs.filter(c => c.paymentStatus !== 'Paid');
  const recentMods = [...modifications].sort((a, b) => String(b.updatedDate || b.createdDate).localeCompare(String(a.updatedDate || a.createdDate))).slice(0, 6);
  const recentIncidents = [...incidents].sort((a, b) => String(b.dateTime || b.createdDate).localeCompare(String(a.dateTime || a.createdDate))).slice(0, 6);
  const recentReports = [...workOrders].filter(w => w.completionReport || ['Closed', 'Completed'].includes(w.status)).sort((a, b) => String(b.actualEnd || b.updatedDate).localeCompare(String(a.actualEnd || a.updatedDate))).slice(0, 6);
  const todaysSchedules = schedules.filter(s => s.nextDue === today() || (s.nextDue && daysUntil(s.nextDue) !== null && (daysUntil(s.nextDue) as number) <= 7 && (daysUntil(s.nextDue) as number) >= 0));
  const urgentRequests = [...requests].filter(r => r.priority === 'Critical' || r.priority === 'High' || ['High', 'Severe'].includes(r.safetyImpact)).slice(0, 6);
  const rangerToday = rangerAssignments.filter(a => a.scheduledDate === today() || a.status === 'In Progress').slice(0, 6);

  const regions = Array.from(new Set(dests.map(x => x.region).filter(Boolean))).sort();
  const missingDest = dests.length === 0;

  const selectStyle: React.CSSProperties = { padding: '4px 8px', fontSize: 12, minWidth: 110 };

  /* ─── Shell attention list + navigation from live records ─── */
  const pendingItems: PendingItem[] = [
    ...overdueWos.slice(0, 2).map(w => ({
      id: `wo-${w.id}`, title: `${w.workOrderNo} · ${w.destName}`, refNo: w.workOrderNo,
      owner: w.assignedTo, due: w.scheduledEnd, priority: w.priority, status: w.status,
      onClick: () => ctx.goto('maintenance'),
    })),
    ...urgentRequests.slice(0, 2).map(r => ({
      id: `req-${r.id}`, title: `${r.requestNo} · ${r.destName}`, refNo: r.requestNo,
      owner: r.assignedManager, due: r.requestedCompletionDate, priority: r.priority, status: r.status,
      onClick: () => ctx.goto('maintenance'),
    })),
    ...activeWarnings.slice(0, 1).map(w => ({
      id: `warn-${w.id}`, title: `${w.warningNo} · ${w.destName}`, refNo: w.warningNo,
      owner: w.responsibleManager, due: w.reviewDate, priority: w.severity, status: w.status,
      onClick: () => ctx.goto('warnings'),
    })),
  ];

  const quickActions: DashboardAction[] = [
    { label: 'Destinations', onClick: () => ctx.goto('destinations'), primary: true, tone: 'teal' },
    { label: 'Maintenance', onClick: () => ctx.goto('maintenance'), tone: 'orange' },
    { label: 'Inspections', onClick: () => ctx.goto('inspections'), tone: 'green' },
    { label: 'Safety alerts', onClick: () => ctx.goto('warnings'), tone: 'red' },
    { label: 'Incidents', onClick: () => ctx.goto('incidents'), tone: 'red' },
    { label: 'Budget', onClick: () => ctx.goto('budget') },
  ];

  return (
    <DashboardSurface><div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: 10 }}>
        <Button size="sm" onClick={() => setShowFilters(v => !v)}>{showFilters ? 'Hide filters' : 'Show filters'}</Button>
      </div>

      {showFilters && (
        <DashboardPanel className="card" style={{ padding: 10, marginTop: 10 }}>
          <Toolbar>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Destination<br />
              <select className="form-select" style={selectStyle} value={destFilter} onChange={e => setDestFilter(e.target.value)}>
                <option value="">All destinations</option>
                {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Region<br />
              <select className="form-select" style={selectStyle} value={regionFilter} onChange={e => setRegionFilter(e.target.value)}>
                <option value="">All regions</option>
                {regions.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Category<br />
              <select className="form-select" style={selectStyle} value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                <option value="">All categories</option>
                {DESTINATION_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Status<br />
              <select className="form-select" style={selectStyle} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
                <option value="">All statuses</option>
                {DESTINATION_STATUSES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Priority<br />
              <select className="form-select" style={selectStyle} value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>
                <option value="">All priorities</option>
                {PRIORITIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>From<br />
              <input type="date" className="form-input" style={selectStyle} value={fromDate} onChange={e => setFromDate(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>To<br />
              <input type="date" className="form-input" style={selectStyle} value={toDate} onChange={e => setToDate(e.target.value)} />
            </label>
            <label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Financial year<br />
              <select className="form-select" style={selectStyle} value={fy} onChange={e => setFy(e.target.value)}>
                <option value="">All years</option>
                {[2023, 2024, 2025, 2026].map(y => <option key={y} value={String(y)}>{`FY ${y}/${String(y + 1).slice(2)}`}</option>)}
              </select>
            </label>
            <Button size="sm" onClick={() => { setDestFilter(''); setRegionFilter(''); setCategoryFilter(''); setStatusFilter(''); setPriorityFilter(''); setFromDate(''); setToDate(''); setFy(''); }}>Reset</Button>
          </Toolbar>
        </DashboardPanel>
      )}

      {missingDest && (
        <DashboardPanel className="card" style={{ padding: 18, marginTop: 12, borderLeft: '4px solid #126B93' }}>
          <strong>No destinations registered yet.</strong>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
            Start by creating a destination in the Destinations module. All KPIs, charts and reports use real database records only.
          </div>
          <Button variant="primary" style={{ marginTop: 8 }} onClick={() => ctx.goto('destinations')}>Open Destinations</Button>
        </DashboardPanel>
      )}

      {/* KPI cards */}
      <EnterpriseDashboard
        department="Destination"
        sources={{destinations:filteredDests,openIncidents,workOrders,inspections,activeWarnings,requests,costs}}
        scope="Current module records"
        description="Destination management oversees the protected area's destinations, maintenance, safety, incidents and finances, summarised from live register records."
        pending={pendingItems}
        quickActions={quickActions}
      />

      {/* Department chart: budget utilisation */}
      {(planned > 0 || committed > 0 || actual > 0 || paid > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', marginTop: 12 }}>
          <ChartPanel title="Planned Budget vs Actual Cost" action={formatMoney(planned)}>
            <BarRow label="Planned" value={Math.round(planned)} max={Math.max(planned, actual, 1)} color="#126B93" onClick={() => ctx.goto('budget')} />
            <BarRow label="Committed" value={Math.round(committed)} max={Math.max(planned, actual, committed, 1)} color="#B8AD72" onClick={() => ctx.goto('finance')} />
            <BarRow label="Actual" value={Math.round(actual)} max={Math.max(planned, actual, committed, 1)} color="#2B6E90" onClick={() => ctx.goto('finance')} />
            <BarRow label="Paid" value={Math.round(paid)} max={Math.max(planned, actual, committed, paid, 1)} color="#1F6E43" onClick={() => ctx.goto('finance')} />
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>Utilisation {budgetUtil}% of planned budget.</div>
          </ChartPanel>
        </div>
      )}

      {/* Action lists */}
      {(overdueWos.length > 0 || urgentRequests.length > 0 || activeWarnings.length > 0) && (
        <MoreAnalysis>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 12, marginBottom: 20 }}>
            {overdueWos.length > 0 && (
              <Panel title={`Overdue Work Orders (${overdueWos.length})`} action={<Button size="sm" onClick={() => ctx.goto('maintenance')}>Open</Button>}>
                <MiniList empty="No overdue work orders." items={overdueWos.slice(0, 6).map(w => ({
                  id: w.id, label: `${w.workOrderNo || ''} ${w.destName || ''}`, meta: `Scheduled end ${w.scheduledEnd}`, status: 'Overdue', onClick: () => ctx.goto('maintenance'),
                }))} />
              </Panel>
            )}
            {urgentRequests.length > 0 && (
              <Panel title={`Urgent Repair Requests (${urgentRequests.length})`} action={<Button size="sm" onClick={() => ctx.goto('maintenance')}>Open</Button>}>
                <MiniList empty="No high or critical requests." items={urgentRequests.map(r => ({
                  id: r.id, label: `${r.requestNo || ''} ${r.destName || ''}`, meta: `${r.category} · ${r.description?.slice(0, 42) || ''}`, status: r.priority, onClick: () => ctx.goto('maintenance'),
                }))} />
              </Panel>
            )}
            {activeWarnings.length > 0 && (
              <Panel title={`Safety Alerts (${activeWarnings.length})`} action={<Button size="sm" onClick={() => ctx.goto('warnings')}>Open</Button>}>
                <MiniList empty="No open safety warnings." items={activeWarnings.slice(0, 6).map(w => ({
                  id: w.id, label: `${w.warningNo || ''} ${w.destName || ''}`, meta: w.riskDescription?.slice(0, 50), status: w.severity, onClick: () => ctx.goto('warnings'),
                }))} />
              </Panel>
            )}
          </div>
        </MoreAnalysis>
      )}
    </div></DashboardSurface>
  );
}

