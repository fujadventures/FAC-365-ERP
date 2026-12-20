/*
 * Event Management module host.
 * Assembles the event datasets (server-backed via /api/data), provides the
 * EventsContext to all 26 sub-views, renders the sub-navigation with live
 * counters and hosts the department budget view.
 */
'use client';

import DeptHome, { isLegacyView } from '@/components/ui/DeptHome';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { isMarketingManager, isSystemAdministrator } from '@/lib/access-policy';
import { EVENT_WORKSPACE_GROUPS } from '@/data/event-workspace-navigation';
import { useModuleView } from '@/lib/use-module-view';
import { EventFinanceDetail, endpoint as financeEndpoint, useEventFinance } from './EventFinance';
import React, { useState, useEffect, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import ModuleHeader from '@/components/ui/ModuleHeader';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import { useERP } from '@/context/ERPContext';
import { apiFetch } from '@/lib/api-client';
import {
  EventsContext, makeDataset, VIEWS, VIEW_MAP, downloadCsv, uid, today, nowStr,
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

const getEventSearch = () => window.location.search;
const getServerSearch = () => '';

export default function EventManagement() {
  const ctx = useERP();
  const user = ctx.currentUser;
  const dept = String(user?.dept || '').toLowerCase();
  const role = String(user?.role || '');

  const eventFinance = useEventFinance<import('./EventFinance').FinancePortfolio>(financeEndpoint);

  /* ── Permissions (UI mirrors the server gate in /api/events) ── */
  const isEventsAdmin = role === 'Super Admin' || role === 'Manager'
    || role === 'Event Manager' || role === 'Events Manager'
    || dept === 'events' || dept === 'event management' || dept === 'event';
  const canApprove = isEventsAdmin;
  /* Running events is not the same as signing them off. The event itself is
     reviewed by the Marketing Manager seat - never by the department that
     created it - and an administrator may act in that seat so the chain cannot
     dead-end while the post is empty. Mirrors /api/events exactly. */
  /* An administrator may stand in for the Marketing seat only while nobody
     holds it - otherwise technical access would decide an event. The server
     makes the same decision; this only hides a button that would be refused. */
  const coveringFor = useCoveringFor(user?.username); // out of office (B4b)
  const canApproveEvent = isMarketingManager(user) || coveringFor.some(u => isMarketingManager(u))
    || (isSystemAdministrator(user) && !eventFinance.data?.events
      .some(event => String(event.approvalStage || '') === 'Marketing Review'));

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
  /* The bell matches accounts, not names: resolve a person through the staff
     directory, whose address is the account they sign in with. */
  const staffAccount = useCallback((name?: string) => {
    if (!name) return '';
    const match = ctx.employees.find(employee => employee.name === name && employee.email);
    return match ? String(match.email).split('@')[0] : '';
  }, [ctx.employees]);

  /* An alert with no recipient reaches nobody, so every one written here is
     addressed - to the person named, or to the actor when the alert is a note
     on their own action. Alerts that must cross a desk come from the server,
     which resolves the seat to a real account. */
  const notify = useCallback((category: string, title: string, message: string, recordRef: string, recordType: string, priority = 'Normal', recipient?: string) => {
    const dedupeKey = `${category}|${title}|${recordRef}|${today()}`;
    const addressed = staffAccount(recipient) || recipient || staffAccount(user?.name || '') || user?.username || '';
    const row: EventNotification = {
      id: `EN-${uid()}`, dedupeKey, category, title, message, recordRef, recordType,
      priority, read: 0, channel: 'in-app', createdDate: nowStr(), createdBy: user?.username || '',
      recipient: addressed, recipientRole: addressed === user?.username ? String(user?.role || '') : '',
    };
    notifs.setRows(prev => prev.some(n => (n.dedupeKey || '') === dedupeKey) ? prev : [row, ...prev]);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'event_notifications', data: row }) })
      .catch(() => { /* offline → next action retries */ });
  }, [notifs, user?.username, user?.name, user?.role, staffAccount]);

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
      const result = await r.json().catch(() => ({})) as {
        error?: string; record?: EventRecord; approval?: EventApproval;
        notification?: EventNotification; milestones?: EventMilestone[];
      };
      if (!r.ok) { toast(result.error || 'Approval was rejected by the server'); return; }
      p.onSuccess?.();
      if (p.table === 'events' && result.record) {
        const updated = result.record;
        events.setRows(prev => prev.map(event => event.id === p.id ? { ...event, ...updated } : event));
      }
      const savedMilestones = result.milestones;
      if (savedMilestones?.length) {
        milestones.setRows(prev => [...prev.filter(row => !savedMilestones.some(saved => saved.id === row.id)), ...savedMilestones]);
      }
      const savedApproval = result.approval;
      if (savedApproval) approvals.setRows(prev => [savedApproval, ...prev.filter(row => row.id !== savedApproval.id)]);
      const savedNotification = result.notification;
      if (savedNotification) notifs.setRows(prev => [savedNotification, ...prev.filter(row => row.id !== savedNotification.id)]);
      toast(`Record ${p.decision.toLowerCase()}.`);
    }).catch(() => toast('Could not reach the approval service'));
  }, [approvals, events, milestones, notifs, toast]);

  /* The event's own sign-off is the Marketing Manager seat, and a marketing
     manager is not an events administrator - so it needs its own decision
     helper rather than reusing canDecide. Same rule as the server. */
  const canDecideEvent = useCallback((submittedBy: string | undefined): boolean => {
    if (!canApproveEvent) return false;
    if (!submittedBy) return true;
    return submittedBy !== (user?.name || '') && submittedBy !== (user?.username || '');
  }, [canApproveEvent, user?.name, user?.username]);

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
  const [view, setView, viewHref] = useModuleView<View>('events', 'dashboard', VIEWS, undefined, VIEW_MAP[ctx.activeModule as string] || 'dashboard', VIEW_MAP);

  const search = useSyncExternalStore(subscribeToNavigation, getEventSearch, getServerSearch);
  const requestedEventId = new URLSearchParams(search).get('event') || '';
  const selectedEvent = eventOptions.find(event => event.id === requestedEventId);
  const eventScope = selectedEvent?.id;
  const workspaceView = EVENT_WORKSPACE_GROUPS.some(group => group.views.some(item => item === view));
  const scoped = Boolean(eventScope && (workspaceView || view === 'all'));
  const goto = useCallback((next: View) => {
    if (eventScope && (next === 'all' || EVENT_WORKSPACE_GROUPS.some(group => group.views.some(item => item === next)))) {
      navigateTo(viewHref(next) + '?event=' + encodeURIComponent(eventScope));
    } else setView(next);
  }, [eventScope, setView, viewHref]);
  const openEvent = useCallback((id: string) => navigateTo(viewHref('all') + '?event=' + encodeURIComponent(id)), [viewHref]);

  const scopedDatasets = useMemo<EventsDatasets>(() => {
    if (!scoped || !eventScope) return datasets;
    const eventRows = <T extends { eventId?: string },>(dataset: { rows: T[] }) =>
      dataset.rows.filter(row => row.eventId === eventScope);
    return {
      ...datasets,
      events: { ...datasets.events, rows: datasets.events.rows.filter(row => row.id === eventScope) },
      milestones: { ...datasets.milestones, rows: eventRows(datasets.milestones) },
      tasks: { ...datasets.tasks, rows: eventRows(datasets.tasks) },
      runSheets: { ...datasets.runSheets, rows: eventRows(datasets.runSheets) },
      bookings: { ...datasets.bookings, rows: eventRows(datasets.bookings) },
      attendees: { ...datasets.attendees, rows: eventRows(datasets.attendees) },
      tickets: { ...datasets.tickets, rows: eventRows(datasets.tickets) },
      checkins: { ...datasets.checkins, rows: eventRows(datasets.checkins) },
      contracts: { ...datasets.contracts, rows: eventRows(datasets.contracts) },
      quotations: { ...datasets.quotations, rows: eventRows(datasets.quotations) },
      allocations: { ...datasets.allocations, rows: eventRows(datasets.allocations) },
      logistics: { ...datasets.logistics, rows: eventRows(datasets.logistics) },
      budgets: { ...datasets.budgets, rows: eventRows(datasets.budgets) },
      expenses: { ...datasets.expenses, rows: eventRows(datasets.expenses) },
      purchaseRequests: { ...datasets.purchaseRequests, rows: eventRows(datasets.purchaseRequests) },
      sponsorships: { ...datasets.sponsorships, rows: eventRows(datasets.sponsorships) },
      risks: { ...datasets.risks, rows: eventRows(datasets.risks) },
      permits: { ...datasets.permits, rows: eventRows(datasets.permits) },
      incidents: { ...datasets.incidents, rows: eventRows(datasets.incidents) },
      safety: { ...datasets.safety, rows: eventRows(datasets.safety) },
      documents: { ...datasets.documents, rows: eventRows(datasets.documents) },
      feedback: { ...datasets.feedback, rows: eventRows(datasets.feedback) },
      evaluations: { ...datasets.evaluations, rows: eventRows(datasets.evaluations) },
      approvals: { ...datasets.approvals, rows: eventRows(datasets.approvals) },
    };
  }, [datasets, eventScope, scoped]);

  const icontext = useMemo<EventsCtx>(() => ({
    currentUser: user ? { username: user.username, name: user.name, role: user.role, dept: user.dept } : null,
    isEventsAdmin,
    canApprove,
    canApproveEvent,
    canDecideEvent,
    eventFinance,
    staff,
    eventOptions: scoped && selectedEvent ? [selectedEvent] : eventOptions,
    datasets: scopedDatasets,
    selectedEventId: scoped ? eventScope : undefined,
    notifications: notifs.rows,
    setNotifications: notifs.setRows,
    notifsHydrated: true,
    goto,
    openEvent,
    audit,
    notify,
    canDecide,
    recordApproval,
    toast,
    exportCsv: <T,>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => {
      downloadCsv(name, rows.map(r => Object.values(map(r))));
    },
  }), [user, isEventsAdmin, canApprove, canApproveEvent, canDecideEvent, eventFinance, staff, eventOptions, scopedDatasets, scoped, selectedEvent, eventScope, notifs.rows, notifs.setRows,
    audit, notify, canDecide, recordApproval, toast, goto, openEvent]);

  const pageLabel = (id: View) => VIEWS.find(item => item.id === id)?.label || id;
  const sectionLink = (id: View, label = pageLabel(id)) => (
    <a key={id} className={view === id ? 'btn-sm btn-primary' : 'btn-sm btn-outline'}
      href={viewHref(id) + (scoped && eventScope ? '?event=' + encodeURIComponent(eventScope) : '')}
      aria-current={view === id ? 'page' : undefined}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        goto(id);
      }}>{label}</a>
  );
  const portfolio = ['all', 'proposals', 'calendar', 'department-budget'].includes(view) || workspaceView;
  const currentGroup = EVENT_WORKSPACE_GROUPS.find(group => group.views.some(item => item === view));
  const navStyle = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 12 } as const;

  return (
    <EventsContext.Provider value={icontext}>
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <ModuleHeader
          moduleId="events"
          title={view === 'dashboard' ? undefined : (VIEWS.find(v => v.id === view)?.label)}
          display={view === 'dashboard'}
        />

        <div style={{ display: 'flex', flex: 1, gap: 20, minHeight: 0 }}>


          <div style={{ flex: 1, minWidth: 0 }}>
            {requestedEventId && !events.hydrated && <p role="status">Loading event…</p>}
            {requestedEventId && !selectedEvent && events.hydrated && (
              <p role="status">This event is unavailable. <a href={viewHref('all')}>Open All Events</a></p>
            )}
            {scoped && selectedEvent && (
              <section aria-label="Selected event" style={{ marginBottom: 14 }}>
                <a className="btn-sm btn-outline" href={viewHref('all')} onClick={event => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  setView('all');
                }}>Back to All Events</a>
                <h2>{selectedEvent.title}</h2>
                <p>{[selectedEvent.status, selectedEvent.startDate].filter(Boolean).join(' · ')}</p>
                {view === 'all' && <EventFinanceDetail key={selectedEvent.id} eventId={selectedEvent.id} embedded />}
                <nav aria-label="Event workspace" style={navStyle}>
                  {sectionLink('all', 'Overview')}
                  {EVENT_WORKSPACE_GROUPS.map(group => sectionLink(
                    group.views.find(item => item === view) || group.views[0], group.label
                  ))}
                </nav>
                {currentGroup && currentGroup.views.length > 1 && (
                  <nav aria-label={currentGroup.label} style={navStyle}>{currentGroup.views.map(id => sectionLink(id))}</nav>
                )}
              </section>
            )}
            {!scoped && portfolio && (
              <nav aria-label="Event portfolio views" style={navStyle}>
                {sectionLink('all', 'Event list')}{sectionLink('proposals', 'Proposals')}{sectionLink('calendar', 'Calendar')}
                <details className="fac-extra-reports">
                  <summary>Event tools</summary>
                  <div className="fac-register-menu" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
                    {EVENT_WORKSPACE_GROUPS.flatMap(group => group.views.map(id => sectionLink(id)))}
                    {sectionLink('department-budget')}
                  </div>
                </details>
              </nav>
            )}
            {['approvals', 'notifications'].includes(view) && <nav aria-label="Approvals and alerts" style={navStyle}>
              {sectionLink('approvals')}{sectionLink('notifications', 'Alerts')}
            </nav>}
            {['reports', 'feedback'].includes(view) && !scoped && <nav aria-label="Event reports" style={navStyle}>
              {sectionLink('reports')}{sectionLink('feedback')}
            </nav>}
            

            {(!requestedEventId || selectedEvent) && (
              <React.Fragment key={eventScope || 'portfolio'}>
            {view === 'dashboard' && (isLegacyView() ? <DashboardView /> : <DeptHome id="events" />)}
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
            {view === 'department-budget' && <EnterpriseBudgetModule noHeader department="Event Management" />}
              </React.Fragment>
            )}
          </div>
        </div>

        {toastMsg && (
          <div role="status" style={{
            position: 'fixed', bottom: 18, right: 18, zIndex: 999, padding: '10px 16px',
            background: '#2e2818', color: '#fff', borderRadius: 10, fontSize: 12,
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)', maxWidth: 420,
          }} onClick={() => setToastMsg('')}>
            {toastMsg}
          </div>
        )}
      </div>
    </EventsContext.Provider>
  );
}
