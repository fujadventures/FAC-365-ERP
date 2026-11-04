/*
 * Event Management executive dashboard — server-computed KPI aggregates
 * (/api/events?action=summary) plus charts computed from the real datasets.
 * No fabricated figures: everything is derived from persisted records.
 */
'use client';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  useEvents, Panel, Kpi, BarRow, EvBadge, formatMoney, daysUntil, today, sum,
  eventStatusColor, riskSeverityColor, EVENT_STATUSES,
} from './shared';
import type { EventNotification } from './shared';
import { DashboardMetricGrid, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";


interface Summary {
  totalEvents?: number; upcomingEvents?: number; eventsThisWeek?: number; inProgress?: number;
  pendingApprovals?: number; completedEvents?: number; cancelledEvents?: number; draftEvents?: number;
  pendingRequests?: number; openTasks?: number; overdueTasks?: number;
  plannedBudget?: number; committedBudget?: number; actualSpend?: number; paidSpend?: number;
  pendingExpenseAmount?: number; pendingExpenses?: number; pendingBudgets?: number;
  pendingPrs?: number; pendingPoValue?: number; registrations?: number; confirmedAttendees?: number;
  checkedIn?: number; attendanceRate?: number; vipAttendees?: number;
  activeVenues?: number; pendingBookings?: number; activeVendors?: number; expiringContracts?: number;
  sponsors?: number; sponsorshipPledged?: number; sponsorshipReceived?: number; sponsorshipOutstanding?: number;
  openRisks?: number; criticalRisks?: number; openIncidents?: number; expiringPermits?: number; expiredPermits?: number;
  feedbackResponses?: number; avgRating?: number; pendingEvaluations?: number;
  pendingApprovalRows?: number; unreadNotifications?: number; documents?: number;
}

export default function DashboardView() {
  const ctx = useEvents();
  const [s, setS] = useState<Summary>({});
  const ev = ctx.datasets.events;
  const budgets = ctx.datasets.budgets;
  const expenses = ctx.datasets.expenses;
  const tasks = ctx.datasets.tasks;
  const attendees = ctx.datasets.attendees;
  const risks = ctx.datasets.risks;

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/events?action=summary')
      .then(r => r.ok ? r.json() : null)
      .then((d: Summary | null) => { if (!cancelled && d) setS(d); })
      .catch(() => { /* KPIs fall back to client-side counts */ });
    return () => { cancelled = true; };
  }, []);

  const active = useMemo(() => ev.rows.filter(e => !e.softDeleted && !['Closed', 'Cancelled'].includes(e.status)), [ev.rows]);
  const upcoming = useMemo(() => active
    .filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0; })
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))).slice(0, 6), [active]);

  const byStatus = useMemo(() => EVENT_STATUSES
    .map(st => ({ st, n: ev.rows.filter(e => !e.softDeleted && e.status === st).length }))
    .filter(x => x.n > 0).sort((a, b) => b.n - a.n), [ev.rows]);

  const byType = useMemo(() => {
    const m = new Map<string, number>();
    ev.rows.filter(e => !e.softDeleted).forEach(e => m.set(e.type || 'Other', (m.get(e.type || 'Other') || 0) + 1));
    return Array.from(m.entries()).map(([t, n]) => ({ t, n })).sort((a, b) => b.n - a.n).slice(0, 7);
  }, [ev.rows]);

  const budgetByCat = useMemo(() => {
    const m = new Map<string, { planned: number; actual: number }>();
    budgets.rows.filter(b => b.status !== 'Rejected').forEach(b => {
      const cur = m.get(b.category) || { planned: 0, actual: 0 };
      cur.planned += Number(b.revised) || Number(b.planned) || 0;
      cur.actual += Number(b.actual) || 0;
      m.set(b.category, cur);
    });
    return Array.from(m.entries()).sort((a, b) => b[1].planned - a[1].planned).slice(0, 7);
  }, [budgets.rows]);

  const overdue = tasks.rows.filter(t => t.dueDate && t.dueDate < today() && !['Completed', 'Cancelled'].includes(t.status));
  const openRisks = risks.rows.filter(r => r.status === 'Open');
  const attentionCount = (overdue.length > 0 ? 1 : 0)
    + [s.criticalRisks, s.expiringPermits, s.expiredPermits, s.openIncidents, s.pendingBookings, s.expiringContracts, s.pendingBudgets, s.pendingRequests].filter(n => (n ?? 0) > 0).length;
  const upcoming7 = active.filter(e => { const d = daysUntil(e.startDate); return d !== null && d >= 0 && d <= 7; });
  const recentNotifs: EventNotification[] = ctx.notifications.slice(0, 6);

  const plannedBudget = Number(s.plannedBudget ?? sum(budgets.rows as unknown as Record<string, unknown>[], 'planned'));
  const actualSpend = Number(s.actualSpend ?? sum(budgets.rows as unknown as Record<string, unknown>[], 'actual'));
  const utilisation = plannedBudget > 0 ? Math.round((actualSpend / plannedBudget) * 1000) / 10 : 0;

  const maxStatus = Math.max(1, ...byStatus.map(x => x.n));
  const maxType = Math.max(1, ...byType.map(x => x.n));
  const maxBudget = Math.max(1, ...budgetByCat.map(([, v]) => v.planned));

  return (
    <DashboardSurface><div>
      <DepartmentKpiDeck department="Events" sources={{events:ev.rows,tasks:tasks.rows,risks:risks.rows,incidents:ctx.datasets.incidents.rows,expenses:expenses.rows,attendees:attendees.rows}}/>

      {budgetByCat.length > 0 && (
        <div style={{ marginBottom: 12 }}>
          <Panel title="Budget plan vs actual" action={`${utilisation}% utilised`}>
            {budgetByCat.map(([cat, v]) => (
              <div key={cat} style={{ marginBottom: 7 }}>
                <BarRow label={cat} value={v.planned} max={maxBudget} color="#005172" />
                <BarRow label="" value={v.actual} max={maxBudget} color="#A85622" />
              </div>
            ))}
          </Panel>
        </div>
      )}

      {(upcoming.length > 0 || attentionCount > 0 || openRisks.length > 0) && (
        <MoreAnalysis>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', gap: 12 }}>
            {upcoming.length > 0 && (
              <Panel title={`Next events (${upcoming.length})`} action={<button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => ctx.goto('calendar')}>Calendar</button>}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {upcoming.map(e => {
                    const d = daysUntil(e.startDate);
                    return (
                      <div key={e.id} style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }} onClick={() => ctx.goto('all')}>
                        <div style={{ width: 44, height: 44, borderRadius: 10, background: 'var(--ocean-lt)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <strong style={{ fontSize: 14, color: 'var(--ocean-blue)' }}>{d === 0 ? 'Today' : d}</strong>
                          <span style={{ fontSize: 8.5, color: 'var(--text-sub)' }}>{d === 0 ? '' : 'days'}</span>
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: 11.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{e.startDate} · {e.venue || e.format || '—'} · {e.eventManager || '—'}</div>
                        </div>
                        <EvBadge s={e.status} />
                      </div>
                    );
                  })}
                </div>
              </Panel>
            )}

            {attentionCount > 0 && (
              <Panel title="Attention required" action={`${attentionCount} item${attentionCount === 1 ? '' : 's'}`}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 11 }}>
                  {(s.criticalRisks ?? 0) > 0 && <div style={{ color: '#A32A22' }}>⚠ {s.criticalRisks} critical open risk(s) — <a onClick={() => ctx.goto('risk')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.expiringPermits ?? 0) > 0 && <div style={{ color: '#B45309' }}>⏰ {s.expiringPermits} permit(s) expiring within 30 days — <a onClick={() => ctx.goto('permits')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.expiredPermits ?? 0) > 0 && <div style={{ color: '#A32A22' }}>✖ {s.expiredPermits} expired permit(s) — <a onClick={() => ctx.goto('permits')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.openIncidents ?? 0) > 0 && <div style={{ color: '#A32A22' }}>⚠ {s.openIncidents} open incident(s) — <a onClick={() => ctx.goto('safety')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.pendingBookings ?? 0) > 0 && <div>🏛 {s.pendingBookings} venue booking request(s) — <a onClick={() => ctx.goto('venues')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.expiringContracts ?? 0) > 0 && <div>📄 {s.expiringContracts} contract(s) expiring within 30 days — <a onClick={() => ctx.goto('vendors')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {overdue.length > 0 && <div>☑ {overdue.length} overdue task(s) — <a onClick={() => ctx.goto('tasks')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.pendingBudgets ?? 0) > 0 && <div>＄ {s.pendingBudgets} budget line(s) awaiting approval — <a onClick={() => ctx.goto('budget')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                  {(s.pendingRequests ?? 0) > 0 && <div>▤ {s.pendingRequests} event request(s) pending — <a onClick={() => ctx.goto('requests')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>review</a></div>}
                </div>
              </Panel>
            )}

            {openRisks.length > 0 && (
              <Panel title={`Risk exposure (${openRisks.length})`} action={<button className="btn-sm" style={{ background: 'var(--input-bg)' }} onClick={() => ctx.goto('risk')}>Open risks</button>}>
                {openRisks.slice(0, 5).map(r => (
                  <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 6, fontSize: 10.5, marginBottom: 4 }}>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.riskNo} · {r.description}</span>
                    <span style={{ color: riskSeverityColor(r.severity), fontWeight: 700 }}>{r.riskScore}</span>
                  </div>
                ))}
              </Panel>
            )}
          </div>
        </MoreAnalysis>
      )}
    </div></DashboardSurface>
  );
}
