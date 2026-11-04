/*
 * Event Management module host.
 * Assembles the event datasets (server-backed via /api/data), provides the
 * EventsContext to all 26 sub-views, renders the sub-navigation with live
 * counters and hosts the department budget view.
 */
'use client';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ModuleHeader from '@/components/ui/ModuleHeader';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import {
  EventsContext, makeDataset, VIEWS, VIEW_MAP, VIEW_GROUPS, GROUPED_VIEW_PARENT, downloadCsv, uid, today, nowStr,
  countPendingApprovals,
} from './events/shared';
import type { EventsCtx, EventsDatasets, View } from './events/shared';
import type {
  EventRecord, EventRequest, EventMilestone, EventTask, EventRunSheet, Venue,
  VenueBooking, Attendee, EventTicket, CheckInRecord, EventVendor, EventContract,
  EventQuotation, EventResource, ResourceAllocation, LogisticsEntry, EventBudget,
  EventExpense, EventPurchaseRequest, EventSponsor, EventSponsorship, EventRisk,
  EventPermit, EventIncident, SafetyChecklist, EventDocument, EventFeedback,
  EventEvaluation, EventApproval, EventNotification,
} from './events/shared';
import DashboardView from './events/DashboardView';
import AllEventsView from './events/AllEventsView';
import ProposalsView from './events/ProposalsView';
import RequestsView from './events/RequestsView';
import EventsCalendarView from './events/EventsCalendarView';
import PlanningView from './events/PlanningView';
import AttendeesView from './events/AttendeesView';
import VenuesView from './events/VenuesView';
import VendorsView from './events/VendorsView';
import TasksView from './events/TasksView';
import ResourcesView from './events/ResourcesView';
import LogisticsView from './events/LogisticsView';
import BudgetView from './events/BudgetView';
import ExpensesView from './events/ExpensesView';
import ProcurementView from './events/ProcurementView';
import SponsorshipsView from './events/SponsorshipsView';
import RiskView from './events/RiskView';
import SafetyView from './events/SafetyView';
import PermitsView from './events/PermitsView';
import DocumentsView from './events/DocumentsView';
import FeedbackView from './events/FeedbackView';
import ApprovalsView from './events/ApprovalsView';
import NotificationsView from './events/NotificationsView';
import ReportsView from './events/ReportsView';
import SettingsView from './events/SettingsView';

export default function EventManagement() {
  const ctx = useERP();
  const user = ctx.currentUser;
  const dept = String(user?.dept || '').toLowerCase();
  const role = String(user?.role || '');

  /* ── Permissions (UI mirrors the server gate in /api/events) ── */
  const isEventsAdmin = role === 'Super Admin' || role === 'Manager'
    || role === 'Event Manager' || role === 'Events Manager'
    || dept === 'events' || dept === 'event management' || dept === 'event';
  const canApprove = isEventsAdmin;

  /* ── Datasets ── */
  const events = makeDataset<EventRecord>('events');
  const requests = makeDataset<EventRequest>('event_requests');
  const milestones = makeDataset<EventMilestone>('event_milestones');
  const tasks = makeDataset<EventTask>('event_tasks');
  const runSheets = makeDataset<EventRunSheet>('event_run_sheets');
  const venues = makeDataset<Venue>('venues');
  const bookings = makeDataset<VenueBooking>('venue_bookings');
  const attendees = makeDataset<Attendee>('event_attendees');
  const tickets = makeDataset<EventTicket>('event_tickets');
  const checkins = makeDataset<CheckInRecord>('event_checkins');
  const vendors = makeDataset<EventVendor>('event_vendors');
  const contracts = makeDataset<EventContract>('event_contracts');
  const quotations = makeDataset<EventQuotation>('event_quotations');
  const resources = makeDataset<EventResource>('event_resources');
  const allocations = makeDataset<ResourceAllocation>('event_resource_allocations');
  const logistics = makeDataset<LogisticsEntry>('event_logistics');
  const budgets = makeDataset<EventBudget>('event_budgets');
  const expenses = makeDataset<EventExpense>('event_expenses');
  const purchaseRequests = makeDataset<EventPurchaseRequest>('event_purchase_requests');
  const sponsors = makeDataset<EventSponsor>('event_sponsors');
  const sponsorships = makeDataset<EventSponsorship>('event_sponsorships');
  const risks = makeDataset<EventRisk>('event_risks');
  const permits = makeDataset<EventPermit>('event_permits');
  const incidents = makeDataset<EventIncident>('event_incidents');
  const safety = makeDataset<SafetyChecklist>('event_safety_checklists');
  const documents = makeDataset<EventDocument>('event_documents');
  const feedback = makeDataset<EventFeedback>('event_feedback');
  const evaluations = makeDataset<EventEvaluation>('event_evaluations');
  const approvals = makeDataset<EventApproval>('event_approvals');
  const notifs = makeDataset<EventNotification>('event_notifications');

  const datasets: EventsDatasets = useMemo(() => ({
    events, requests, milestones, tasks, runSheets, venues, bookings, attendees,
    tickets, checkins, vendors, contracts, quotations, resources, allocations,
    logistics, budgets, expenses, purchaseRequests, sponsors, sponsorships, risks,
    permits, incidents, safety, documents, feedback, evaluations, approvals,
  }), [events, requests, milestones, tasks, runSheets, venues, bookings, attendees,
    tickets, checkins, vendors, contracts, quotations, resources, allocations,
    logistics, budgets, expenses, purchaseRequests, sponsors, sponsorships, risks,
    permits, incidents, safety, documents, feedback, evaluations, approvals]);

  /* ── Toast ── */
  const [toastMsg, setToastMsg] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 4200);
  }, []);
  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current); }, []);

  /* ── Audit (append-only event_audit_log) ── */
  const audit = useCallback((action: string, entity: string, entityId: string, details = '') => {
    apiFetch('/api/data', {
      method: 'POST',
      body: JSON.stringify({
        table: 'event_audit_log',
        data: { id: `EAUD-${uid()}`, action, entity, entityId, user: user?.name || 'system', date: nowStr(), details },
      }),
    }).catch(() => { /* next action retries */ });
  }, [user?.name]);

  /* ── Notifications (dedupe: category|record|day) ── */
  const notify = useCallback((category: string, title: string, message: string, recordRef: string, recordType: string, priority = 'Normal') => {
    const dedupeKey = `${category}|${title}|${recordRef}|${today()}`;
    const row: EventNotification = {
      id: `EN-${uid()}`, dedupeKey, category, title, message, recordRef, recordType,
      priority, read: 0, channel: 'in-app', createdDate: nowStr(), createdBy: user?.username || '',
    };
    notifs.setRows(prev => prev.some(n => (n.dedupeKey || '') === dedupeKey) ? prev : [row, ...prev]);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'event_notifications', data: row }) })
      .catch(() => { /* offline → next action retries */ });
  }, [notifs, user?.username]);

  /* ── Approval decision (server-enforced SoD + immutable trail) ── */
  const recordApproval = useCallback((p: {
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; eventId?: string; eventTitle?: string;
    decision: 'Approved' | 'Rejected' | 'Returned for Revision';
    previousStatus: string; newStatus: string; comments?: string;
    onSuccess?: () => void;
  }) => {
    apiFetch('/api/events?action=approve', {
      method: 'POST',
      body: JSON.stringify({
        table: p.table, id: p.id, decision: p.decision, comments: p.comments || '',
        previousStatus: p.previousStatus, newStatus: p.newStatus,
        patch: p.patch || {}, eventId: p.eventId, eventTitle: p.eventTitle,
      }),
    }).then(async r => {
      const d = await r.json().catch(() => ({})) as { error?: string };
      if (!r.ok) { toast(d.error || 'Approval was rejected by the server'); return; }
      const row: EventApproval = {
        id: `EAP-${uid()}`, approvalNo: '', eventId: p.eventId || '', eventTitle: p.eventTitle || '',
        approver: user?.name || '', approverRole: user?.role || '', decision: p.decision,
        comments: p.comments || '', timestamp: nowStr(), previousStatus: p.previousStatus,
        newStatus: p.newStatus, createdBy: user?.username || '', createdDate: nowStr(),
      };
      approvals.setRows(prev => [row, ...prev]);
      notifs.setRows(prev => [{
        id: `EN-${uid()}`, dedupeKey: `approval|${p.entityId}|${Date.now()}`, category: 'Approvals',
        title: `Approval ${p.decision}: ${p.eventTitle || p.entityId}`,
        message: `${p.entity} ${p.entityId} was ${p.decision.toLowerCase()}.`,
        recordRef: p.entityId, recordType: p.table, priority: p.decision === 'Rejected' ? 'High' : 'Normal',
        read: 0, channel: 'in-app', createdDate: nowStr(), createdBy: user?.username || '',
      }, ...prev]);
      p.onSuccess?.();
      toast(`Record ${p.decision.toLowerCase()}.`);
    }).catch(() => toast('Could not reach the approval service'));
  }, [approvals, notifs, toast, user?.name, user?.role, user?.username]);

  const canDecide = useCallback((submittedBy: string | undefined): boolean => {
    if (!canApprove) return false;
    if (!submittedBy) return true;
    return submittedBy !== (user?.name || '') && submittedBy !== (user?.username || '');
  }, [canApprove, user?.name, user?.username]);

  /* ── Staff directory (reuses ERP employees; no duplicate people records) ── */
  const staff = useMemo(() => {
    const names = new Set<string>();
    ctx.employees.forEach(e => { if (e.name) names.add(e.name); });
    events.rows.forEach(e => { if (e.eventManager) names.add(e.eventManager); });
    names.add('Event Coordinator');
    return Array.from(names).sort();
  }, [ctx.employees, events.rows]);

  const eventOptions = useMemo(() =>
    events.rows
      .filter(e => Number(e.softDeleted || 0) === 0)
      .map(e => ({ id: e.id, title: e.title || e.eventNo || e.id, status: e.status || '', startDate: e.startDate || '' })),
  [events.rows]);

  /* ── Navigation ── */
  const [view, setView] = useState<View>(() => VIEW_MAP[ctx.activeModule as string] || 'dashboard');
  useEffect(() => {
    const mapped = VIEW_MAP[ctx.activeModule as string];
    if (mapped) setView(mapped);
  }, [ctx.activeModule]);

  const unread = notifs.rows.filter(n => !n.read).length;
  const pendingProposals = events.rows.filter(e => e.approvalStatus === 'Pending Review').length;
  const pendingRequests = requests.rows.filter(r => ['Submitted', 'Under Review'].includes(r.status)).length;
  const pendingApprovalRows = countPendingApprovals(datasets);
  const overdueTasks = tasks.rows.filter(t => t.dueDate && t.dueDate < today() && !['Completed', 'Cancelled'].includes(t.status)).length;

  const icontext = useMemo<EventsCtx>(() => ({
    currentUser: user ? { username: user.username, name: user.name, role: user.role, dept: user.dept } : null,
    isEventsAdmin,
    canApprove,
    staff,
    eventOptions,
    datasets,
    notifications: notifs.rows,
    setNotifications: notifs.setRows,
    notifsHydrated: true,
    goto: (v: View) => setView(v),
    audit,
    notify,
    canDecide,
    recordApproval,
    toast,
    exportCsv: <T,>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => {
      downloadCsv(name, rows.map(r => Object.values(map(r))));
    },
  }), [user, isEventsAdmin, canApprove, staff, eventOptions, datasets, notifs.rows, notifs.setRows,
    audit, notify, canDecide, recordApproval, toast]);

  /* Screens grouped under one sidebar entry render as tabs above the content. */
  const groupTabs = VIEW_GROUPS.find(g => g.tabs.some(t => t.id === view))?.tabs ?? [];

  /* Highlight the sidebar entry that owns the current tab. */
  const navView: View = GROUPED_VIEW_PARENT[view] ?? (view === 'department-budget' ? 'budget' : view);

  return (
    <EventsContext.Provider value={icontext}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <ModuleHeader moduleId="events" />

        <div style={{ display: 'flex', flex: 1, gap: 20, minHeight: 0 }}>
          <nav className="module-nav" aria-label="Event Management navigation">
            <div className="mn-label">Events Module</div>
            {VIEWS.map(v => {
              const badge = v.id === 'all' ? pendingProposals + pendingRequests
                : v.id === 'approvals' ? pendingApprovalRows + unread
                : v.id === 'tasks' ? overdueTasks : 0;
              return (
                <div key={v.id} className={`mn-item ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)} title={v.label}>
                  <span dangerouslySetInnerHTML={{ __html: v.icon }} />
                  <span style={{ flex: 1 }}>{v.label}</span>
                  {badge > 0 && (
                    <span className={`badge ${v.id === 'tasks' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 9, padding: '1px 6px' }}>{badge}</span>
                  )}
                </div>
              );
            })}
          </nav>

          <div style={{ flex: 1, minWidth: 0 }}>
            

            {view === 'dashboard' && <DashboardView />}
            {view === 'all' && <AllEventsView />}
            {view === 'proposals' && <ProposalsView />}
            {view === 'requests' && <RequestsView />}
            {view === 'calendar' && <EventsCalendarView />}
            {view === 'planning' && <PlanningView />}
            {view === 'attendees' && <AttendeesView />}
            {view === 'venues' && <VenuesView />}
            {view === 'vendors' && <VendorsView />}
            {view === 'tasks' && <TasksView />}
            {view === 'resources' && <ResourcesView />}
            {view === 'logistics' && <LogisticsView />}
            {view === 'budget' && <BudgetView />}
            {view === 'expenses' && <ExpensesView />}
            {view === 'procurement' && <ProcurementView />}
            {view === 'sponsorships' && <SponsorshipsView />}
            {view === 'risk' && <RiskView />}
            {view === 'safety' && <SafetyView />}
            {view === 'permits' && <PermitsView />}
            {view === 'documents' && <DocumentsView />}
            {view === 'feedback' && <FeedbackView />}
            {view === 'approvals' && <ApprovalsView />}
            {view === 'notifications' && <NotificationsView />}
            {view === 'reports' && <ReportsView />}
            {view === 'settings' && <SettingsView />}
            {view === 'department-budget' && <EnterpriseBudgetModule department="Event Management" />}
          </div>
        </div>

        {toastMsg && (
          <div role="status" style={{
            position: 'fixed', bottom: 18, right: 18, zIndex: 999, padding: '10px 16px',
            background: '#1e293b', color: '#fff', borderRadius: 8, fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)', maxWidth: 420,
          }} onClick={() => setToastMsg('')}>
            {toastMsg}
          </div>
        )}
      </div>
    </EventsContext.Provider>
  );
}
