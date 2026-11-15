/*
 * Event Management module — shared infrastructure.
 * Server-persisted datasets (`/api/data`), module context, permission helpers,
 * audit/notification helpers, status badges, CSV export and the shared form /
 * panel primitives used by the 26 sub-views.
 */
'use client';
import React, { useState, useEffect, useCallback, useContext } from 'react';
import { apiFetch } from '@/lib/api-client';
import { uid, today, nowStr, decodeRows } from '@/data/events';
import type { EventApproval, EventNotification } from '@/data/events';
import { DashboardMetric, DashboardPanel } from "@/components/ui/DashboardPrimitives";
import type { FinancePortfolio } from '../EventFinance';


/* Re-export the whole domain surface so views import from one place. */
export * from '@/data/events';

/* ─── Views (26) ─── */
export type View =
  | 'dashboard' | 'all' | 'proposals' | 'requests' | 'calendar' | 'planning'
  | 'attendees' | 'venues' | 'vendors' | 'tasks' | 'resources' | 'logistics'
  | 'budget' | 'expenses' | 'procurement' | 'sponsorships' | 'risk' | 'safety'
  | 'permits' | 'documents' | 'feedback' | 'approvals' | 'notifications'
  | 'reports' | 'settings' | 'department-budget';

/* Sidebar child id (events-*) → internal view. Mirrors NAV_ITEMS children. */
export const VIEW_MAP: Record<string, View> = {
  events: 'dashboard', 'events-dashboard': 'dashboard',
  'events-all': 'all', 'events-proposals': 'proposals', 'events-requests': 'requests',
  'events-calendar': 'calendar', 'events-planning': 'planning',
  'events-attendees': 'attendees', 'events-venues': 'venues',
  'events-vendors': 'vendors', 'events-tasks': 'tasks',
  'events-resources': 'resources', 'events-logistics': 'logistics',
  'events-budget': 'budget', 'events-expenses': 'expenses',
  'events-procurement': 'procurement', 'events-sponsorships': 'sponsorships',
  'events-risk': 'risk', 'events-safety': 'safety', 'events-permits': 'permits',
  'events-documents': 'documents', 'events-feedback': 'feedback',
  'events-approvals': 'approvals', 'events-notifications': 'notifications',
  'events-reports': 'reports', 'events-settings': 'settings',
  'events-department-budget': 'department-budget',
};

/* ─── Icons (18px stroke, module sub-sidebar) ─── */
const I = (d: string) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">${d}</svg>`;
export const ICONS = {
  dashboard: I('<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>'),
  all: I('<path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5z"/><path d="M10 10 3 6.5"/><path d="M10 10l7-3.5"/><path d="M10 10v7"/>'),
  proposals: I('<path d="M5 2h7l4 4v12H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M7 10h6M7 13h4"/>'),
  requests: I('<path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z"/>'),
  calendar: I('<rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/>'),
  planning: I('<rect x="3" y="3" width="14" height="14" rx="2"/><path d="M7 8h6M7 12h4"/>'),
  attendees: I('<circle cx="7" cy="6" r="2.5"/><path d="M2 17c0-2.5 2.5-4.5 5-4.5s5 2 5 4.5"/><circle cx="14.5" cy="6" r="2"/><path d="M12 16.5c0-2 1.8-3.5 4-3.5s3.5 1.5 3.5 3.5"/>'),
  venues: I('<path d="M10 2a7 7 0 0 0-7 7c0 4.5 7 10 7 10s7-5.5 7-10a7 7 0 0 0-7-7z"/><circle cx="10" cy="9" r="2"/>'),
  vendors: I('<path d="M3 6l7-3 7 3-7 3-7-3z"/><path d="M3 6v8l7 3 7-3V6"/>'),
  tasks: I('<path d="M5 3h10a1 1 0 0 1 1 1v13l-6-2-6 2V4a1 1 0 0 1 1-1z"/><path d="M7 7h6M7 10h4"/>'),
  resources: I('<rect x="2" y="5" width="16" height="10" rx="1"/><path d="M6 15v2M14 15v2M4 8h4v4H4z"/>'),
  logistics: I('<path d="M2 6h9v8H2z"/><path d="M11 9h4l3 3v2h-7z"/><circle cx="5" cy="15" r="1.4"/><circle cx="14" cy="15" r="1.4"/>'),
  budget: I('<rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/><circle cx="10" cy="12" r="1.5"/>'),
  expenses: I('<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M3 11h16M7 15h3"/>'),
  procurement: I('<path d="M3 4h2l2 9h8l2-6H6"/><circle cx="8" cy="16" r="1.3"/><circle cx="14" cy="16" r="1.3"/>'),
  sponsorships: I('<path d="M10 2l2.4 4.9 5.4.8-3.9 3.8.9 5.4L10 14.4 5.2 16.9l.9-5.4L2.2 7.7l5.4-.8z"/>'),
  risk: I('<path d="M10 2 2 17h16z"/><path d="M10 7v4"/><circle cx="10" cy="14" r=".8" fill="currentColor" stroke="none"/>'),
  safety: I('<path d="M10 2l6 3v4c0 4-3 8-6 9-3-1-6-5-6-9V5z"/><path d="M7 10l2 2 4-4"/>'),
  permits: I('<rect x="3" y="2" width="14" height="16" rx="1"/><path d="M6 6h8M6 9h8M6 12h5"/><circle cx="13.5" cy="14.5" r="2"/>'),
  documents: I('<path d="M5 2h7l4 4v12H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/>'),
  feedback: I('<path d="M3 3h14v11H8l-4 3v-3H3z"/><path d="M6 7h8M6 10h5"/>'),
  approvals: I('<circle cx="10" cy="10" r="7"/><path d="M6.5 10.5l2.5 2.5 4.5-5"/>'),
  notifications: I('<path d="M6 8a4 4 0 0 1 8 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M8.5 17a1.5 1.5 0 0 0 3 0"/>'),
  reports: I('<path d="M4 17V9M10 17V5M16 17v-7"/><path d="M2 19h16"/>'),
  settings: I('<circle cx="10" cy="10" r="2.5"/><path d="M10 3v3M10 14v3M3 10h3M14 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2"/>'),
  deptBudget: I('<path d="M3 10h14M3 6l7-3 7 3M3 14l7 3 7-3"/>'),
};

/* Task-based navigation: 12 entries. Lifecycle screens become tabs inside
   each entry instead of separate sidebar rows. */
export const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Events Dashboard', icon: ICONS.dashboard },
  { id: 'all', label: 'All Events', icon: ICONS.all },
  { id: 'proposals', label: 'Event Proposals', icon: ICONS.proposals },
  { id: 'requests', label: 'Event Requests', icon: ICONS.requests },
  { id: 'calendar', label: 'Event Calendar', icon: ICONS.calendar },
  { id: 'planning', label: 'Event Planning', icon: ICONS.planning },
  { id: 'attendees', label: 'Attendees & Registrations', icon: ICONS.attendees },
  { id: 'venues', label: 'Venues & Locations', icon: ICONS.venues },
  { id: 'vendors', label: 'Event Vendors', icon: ICONS.vendors },
  { id: 'tasks', label: 'Tasks & Run Sheets', icon: ICONS.tasks },
  { id: 'resources', label: 'Resources & Equipment', icon: ICONS.resources },
  { id: 'logistics', label: 'Logistics', icon: ICONS.logistics },
  { id: 'budget', label: 'Event Budget', icon: ICONS.budget },
  { id: 'expenses', label: 'Event Expenses', icon: ICONS.expenses },
  { id: 'procurement', label: 'Event Procurement', icon: ICONS.procurement },
  { id: 'sponsorships', label: 'Sponsorships', icon: ICONS.sponsorships },
  { id: 'risk', label: 'Risk Register', icon: ICONS.risk },
  { id: 'safety', label: 'Safety & Incidents', icon: ICONS.safety },
  { id: 'permits', label: 'Permits & Licences', icon: ICONS.permits },
  { id: 'documents', label: 'Documents & Contracts', icon: ICONS.documents },
  { id: 'feedback', label: 'Feedback & Evaluation', icon: ICONS.feedback },
  { id: 'approvals', label: 'Approvals', icon: ICONS.approvals },
  { id: 'notifications', label: 'Notifications', icon: ICONS.notifications },
  { id: 'reports', label: 'Reports & Analytics', icon: ICONS.reports },
  { id: 'settings', label: 'Settings', icon: ICONS.settings },
  { id: 'department-budget', label: 'Department Budget', icon: ICONS.deptBudget },
];

/* Tabs shown above the content for each multi-screen sidebar entry. */
export const VIEW_GROUPS: { parent: View; tabs: { id: View; label: string }[] }[] = [
  { parent: 'all', tabs: [{ id: 'all', label: 'All Events' }, { id: 'proposals', label: 'Proposals' }, { id: 'requests', label: 'Requests' }, { id: 'feedback', label: 'Feedback' }] },
  { parent: 'calendar', tabs: [{ id: 'calendar', label: 'Calendar' }, { id: 'planning', label: 'Planning' }] },
  { parent: 'venues', tabs: [{ id: 'venues', label: 'Venues' }, { id: 'vendors', label: 'Vendors' }] },
  { parent: 'tasks', tabs: [{ id: 'tasks', label: 'Tasks & Run Sheets' }, { id: 'resources', label: 'Resources' }, { id: 'logistics', label: 'Logistics' }] },
  { parent: 'budget', tabs: [{ id: 'budget', label: 'Budget' }, { id: 'expenses', label: 'Expenses' }, { id: 'procurement', label: 'Procurement' }, { id: 'sponsorships', label: 'Sponsorships' }] },
  { parent: 'risk', tabs: [{ id: 'risk', label: 'Risk Register' }, { id: 'safety', label: 'Safety' }, { id: 'permits', label: 'Permits' }] },
  { parent: 'approvals', tabs: [{ id: 'approvals', label: 'Approvals' }, { id: 'notifications', label: 'Notifications' }] },
];

export const GROUPED_VIEW_PARENT: Partial<Record<View, View>> = Object.fromEntries(
  VIEW_GROUPS.flatMap(g => g.tabs.map(t => [t.id, g.parent])),
) as Partial<Record<View, View>>;

/* ─── Server persistence ─── */
export function useEventsDataset<T extends { id: string }>(table: string, initial: T[]) {
  const [rows, setRows] = useState<T[]>(initial);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = (attempt = 0): void => {
      apiFetch(`/api/data?table=${encodeURIComponent(table)}`)
        .then(r => {
          if (r.status === 401 && attempt < 3) { setTimeout(() => load(attempt + 1), 1500); return null; }
          return r.ok ? r.json() : null;
        })
        .then((d: unknown) => {
          if (cancelled) return;
          if (Array.isArray(d)) setRows(decodeRows<T>(d as Record<string, unknown>[]));
          else if (d && typeof d === 'object' && 'error' in (d as Record<string, unknown>)) setError(String((d as Record<string, unknown>).error));
          setHydrated(true);
        })
        .catch(() => { if (!cancelled) setError('Could not reach the data service'); setHydrated(true); });
    };
    load();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table]);

  const pushRow = useCallback((row: T) => {
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) }).catch(() => { /* retried on next edit */ });
  }, [table]);

  return { rows, setRows, hydrated, error, pushRow, table };
}

export interface Dataset<T extends { id: string }> {
  hydrated?: boolean;
  rows: T[];
  setRows: React.Dispatch<React.SetStateAction<T[]>>;
  pushRow: (row: T) => void;
  mutateField: (id: string, patch: Partial<T>, label?: string) => void;
}

export function makeDataset<T extends { id: string }>(table: string): Dataset<T> {
  const ds = useEventsDataset<T>(table, []);
  const mutateField = useCallback((id: string, patch: Partial<T>, _label?: string) => {
    ds.setRows(prev => prev.map(r => (r as { id: string }).id === id ? { ...r, ...patch } : r));
    const row = ds.rows.find(r => (r as { id: string }).id === id);
    if (row) ds.pushRow({ ...row, ...patch });
  }, [ds]);
  return { hydrated: ds.hydrated, rows: ds.rows, setRows: ds.setRows, pushRow: ds.pushRow, mutateField };
}

/** Single settings entry persisted as { id, key, value } rows in event_settings. */
export function useEventSetting(key: string, fallback: string): [string, (v: string) => void, boolean] {
  const [val, setVal] = useState(fallback);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/data?table=event_settings')
      .then(r => r.ok ? r.json() : null)
      .then((d: unknown) => {
        if (cancelled || !Array.isArray(d)) { setLoaded(true); return; }
        const row = (d as Record<string, unknown>[]).find(x => x.key === key);
        if (row && typeof row.value === 'string') setVal(row.value);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
    return () => { cancelled = true; };
  }, [key]);
  const save = useCallback((v: string) => {
    setVal(v);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'event_settings', data: { id: `event-setting-${key}`, key, value: v } }) }).catch(() => { /* ignore */ });
  }, [key]);
  return [val, save, loaded];
}

/* ─── Context ─── */
export interface EventsDatasets {
  events: Dataset<import('@/data/events').EventRecord>;
  requests: Dataset<import('@/data/events').EventRequest>;
  milestones: Dataset<import('@/data/events').EventMilestone>;
  tasks: Dataset<import('@/data/events').EventTask>;
  runSheets: Dataset<import('@/data/events').EventRunSheet>;
  venues: Dataset<import('@/data/events').Venue>;
  bookings: Dataset<import('@/data/events').VenueBooking>;
  attendees: Dataset<import('@/data/events').Attendee>;
  tickets: Dataset<import('@/data/events').EventTicket>;
  checkins: Dataset<import('@/data/events').CheckInRecord>;
  vendors: Dataset<import('@/data/events').EventVendor>;
  contracts: Dataset<import('@/data/events').EventContract>;
  quotations: Dataset<import('@/data/events').EventQuotation>;
  resources: Dataset<import('@/data/events').EventResource>;
  allocations: Dataset<import('@/data/events').ResourceAllocation>;
  logistics: Dataset<import('@/data/events').LogisticsEntry>;
  budgets: Dataset<import('@/data/events').EventBudget>;
  expenses: Dataset<import('@/data/events').EventExpense>;
  purchaseRequests: Dataset<import('@/data/events').EventPurchaseRequest>;
  sponsors: Dataset<import('@/data/events').EventSponsor>;
  sponsorships: Dataset<import('@/data/events').EventSponsorship>;
  risks: Dataset<import('@/data/events').EventRisk>;
  permits: Dataset<import('@/data/events').EventPermit>;
  incidents: Dataset<import('@/data/events').EventIncident>;
  safety: Dataset<import('@/data/events').SafetyChecklist>;
  documents: Dataset<import('@/data/events').EventDocument>;
  feedback: Dataset<import('@/data/events').EventFeedback>;
  evaluations: Dataset<import('@/data/events').EventEvaluation>;
  approvals: Dataset<import('@/data/events').EventApproval>;
}

export interface EventsCtx {
  currentUser: { username?: string; name?: string; role?: string; dept?: string } | null;
  isEventsAdmin: boolean;      // Super Admin/Manager/Event Manager or Events dept
  canApprove: boolean;         // may decide on approvals
  /** The Marketing Manager seat (or an administrator in it) for event sign-off. */
  canApproveEvent: boolean;
  /** The Finance portfolio, read from the same service Finance works in. */
  eventFinance: { url?: string; data?: FinancePortfolio; error?: string };
  /** True only for that seat and never for the person who submitted the event. */
  canDecideEvent: (submittedBy: string | undefined) => boolean;
  staff: string[];             // employee + team names for assignment pickers
  eventOptions: { id: string; title: string; status: string; startDate: string }[];
  datasets: EventsDatasets;
  notifications: EventNotification[];
  setNotifications: React.Dispatch<React.SetStateAction<EventNotification[]>>;
  notifsHydrated: boolean;
  goto: (view: View) => void;
  openEvent?: (id: string) => void;
  selectedEventId?: string;
  audit: (action: string, entity: string, entityId: string, details?: string) => void;
  /** recipient is a name or an account; without one the alert goes to the actor. */
  notify: (category: string, title: string, message: string, recordRef: string, recordType: string, priority?: string, recipient?: string) => void;
  /** Segregation of duties: creator / owner may never approve their own record. */
  canDecide: (submittedBy: string | undefined) => boolean;
  /** Server-enforced decision. Applies to local state only after the server accepts. */
  recordApproval: (p: {
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; eventId?: string; eventTitle?: string;
    decision: 'Approved' | 'Rejected' | 'Returned for Revision';
    previousStatus: string; newStatus: string; comments?: string;
    onSuccess?: () => void;
  }) => void;
  toast: (msg: string) => void;
  exportCsv: <T>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => void;
}

/**
 * The procedure's names for the life of a cash advance. The stored status is
 * untouched - reports, history and the settlement rules read it - this only
 * tells a person where the money is right now.
 */
export function advanceStageName(advance: { status: string; outstanding?: number; approved?: number; overdue?: boolean }): string {
  if (advance.overdue) return 'Overdue';
  if (advance.status === 'Requested') return 'Pending Finance Review';
  if (advance.status === 'Verified') return 'Pending Additional Approval';
  if (advance.status === 'Approved') return 'Ready for Collection';
  if (advance.status === 'Issued') {
    if (!advance.approved) return 'Disbursed';
    return advance.outstanding ? 'Partially settled' : 'Pending settlement verification';
  }
  return advance.status;
}

/**
 * The name the company's own workflow uses for where an event stands. Nothing
 * is renamed in the database - status, approvalStatus and approvalStage keep
 * their stored values, because reports, filters and history read them - this
 * only says the same thing the way the procedure says it.
 */
export function eventStageName(event: { status?: string; approvalStatus?: string; approvalStage?: string; operationalStatus?: string },
  money: { allocationStatus?: string; closed?: boolean } = {}): string {
  if (money.closed) return 'Closed';
  if (event.approvalStatus === 'Rejected') return 'Rejected';
  if (event.approvalStatus === 'Returned for Revision') return 'Returned to Events Department';
  if (money.allocationStatus === 'Pending') return 'Pending GM Approval';
  if (event.approvalStage === 'Finance Review') return 'Pending Finance Review';
  if (event.approvalStatus === 'Pending Review') return 'Pending Marketing Approval';
  if (event.operationalStatus === 'Completed' && money.allocationStatus === 'Approved') {
    return 'Event completed - pending financial reconciliation';
  }
  if (event.approvalStatus === 'Approved') return 'Approved';
  return event.status || 'Draft';
}

export const EventsContext = React.createContext<EventsCtx | null>(null);
export const useEvents = (): EventsCtx => {
  const ctx = useContext(EventsContext);
  if (!ctx) throw new Error('useEvents outside provider');
  return ctx;
};

/** Actionable approval count across every module dataset (sidebar badge + dashboards). */
export function countPendingApprovals(d: EventsDatasets): number {
  return d.events.rows.filter(e => e.approvalStatus === 'Pending Review' && !Number(e.softDeleted || 0)).length
    + d.requests.rows.filter(r => ['Submitted', 'Under Review'].includes(r.status)).length
    + d.budgets.rows.filter(b => b.status === 'Submitted').length
    + d.expenses.rows.filter(e => !e.approvedBy).length
    + d.purchaseRequests.rows.filter(p => p.status === 'Submitted').length
    + d.bookings.rows.filter(b => b.status === 'Requested').length
    + d.quotations.rows.filter(q => q.status === 'Pending').length
    + d.allocations.rows.filter(a => a.status === 'Requested').length
    + d.evaluations.rows.filter(e => e.status === 'Submitted').length;
}

export function usePaged(pageSize: number): { page: number; size: number; skip: number; setPage: (p: number) => void } {
  const [page, setPage] = useState(0);
  return { page, size: pageSize, skip: page * pageSize, setPage };
}

/* ─── Badges ─── */
const BADGE_MAP: Record<string, string> = {
  Approved: 'badge-green', Completed: 'badge-green', Confirmed: 'badge-green', Active: 'badge-green',
  Paid: 'badge-green', 'Objectives Met': 'badge-green', Available: 'badge-green', 'On Track': 'badge-green',
  Registered: 'badge-blue', Planning: 'badge-blue', 'In Progress': 'badge-blue', 'Registration Open': 'badge-blue',
  'Ready for Execution': 'badge-blue', 'In Use': 'badge-blue', Allocated: 'badge-blue', Issued: 'badge-blue',
  Verified: 'badge-blue',
  Pending: 'badge-gold', 'Pending Review': 'badge-gold', Submitted: 'badge-gold', Requested: 'badge-gold',
  'Pending Approval': 'badge-gold', Warning: 'badge-gold', 'Proposal in Preparation': 'badge-gold',
  Draft: 'badge-gray', Closed: 'badge-gray', Cancelled: 'badge-gray', Inactive: 'badge-gray',
  Prospect: 'badge-gray', Waitlisted: 'badge-gray', 'No Show': 'badge-gray', Expired: 'badge-gray',
  Rejected: 'badge-red', Critical: 'badge-red', Overdue: 'badge-red', Blacklisted: 'badge-red',
  Breached: 'badge-red', High: 'badge-gold', Medium: 'badge-blue', Low: 'badge-green',
  Mitigated: 'badge-green', Open: 'badge-gold', Renewed: 'badge-green', Negotiation: 'badge-gold',
  Agreement: 'badge-green', Delivery: 'badge-blue', 'Returned for Revision': 'badge-gold',
};

export function EvBadge({ s, color }: { s: string; color?: string }) {
  return <span className={`badge ${color || BADGE_MAP[s] || 'badge-gray'}`} style={{ fontSize: 10, whiteSpace: 'nowrap' }}>{s}</span>;
}

export const thStyle: React.CSSProperties = {
  padding: '8px 10px', fontWeight: 600, fontSize: 11, textAlign: 'left',
  color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap',
};
export const tdStyle: React.CSSProperties = { padding: '8px 10px', fontSize: 11 };

export const sum = (rows: { [k: string]: unknown }[], key: string): number =>
  rows.reduce((s, r) => s + (Number(r[key]) || 0), 0);

export const toNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/* ─── Presentational primitives ─── */
export function Modal({ title, onClose, children, footer, width = 620 }: {
  title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: number;
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: width, width: '94vw', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
          <button className="btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
        {footer && <div className="form-actions" style={{ marginTop: 14 }}>{footer}</div>}
      </div>
    </div>
  );
}

export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'date' | 'time' | 'select' | 'email' | 'list' | 'check';
export interface FieldDef {
  key: string; label: string; type?: FieldType;
  options?: readonly string[]; optionPairs?: { value: string; label: string }[];
  required?: boolean; placeholder?: string; span?: 1 | 2;
}

/** Generic record form used by every create/edit dialog in the module. */
export function RecordForm({ title, fields, initial, onSubmit, onClose, submitLabel = 'Save', width }: {
  title: string; fields: FieldDef[]; initial: Record<string, unknown>;
  onSubmit: (data: Record<string, unknown>) => void; onClose: () => void;
  submitLabel?: string; width?: number;
}) {
  const [form, setForm] = useState<Record<string, unknown>>(initial);
  const [err, setErr] = useState('');
  const set = (k: string, v: unknown) => setForm(f => ({ ...f, [k]: v }));

  const submit = () => {
    const missing = fields.filter(f => f.required && String(form[f.key] ?? '').trim() === '');
    if (missing.length) { setErr(`Required: ${missing.map(f => f.label).join(', ')}`); return; }
    const out: Record<string, unknown> = {};
    fields.forEach(f => {
      const raw = form[f.key];
      if (f.type === 'number' || f.type === 'money') out[f.key] = toNum(raw);
      else if (f.type === 'check') out[f.key] = raw ? 1 : 0;
      else if (f.type === 'list') out[f.key] = String(raw ?? '').split(',').map(s => s.trim()).filter(Boolean);
      else out[f.key] = raw == null ? '' : String(raw);
    });
    onSubmit(out);
  };

  return (
    <Modal title={title} onClose={onClose} width={width}
      footer={<><button className="btn-cancel" onClick={onClose}>Cancel</button><button className="btn-submit" onClick={submit}>{submitLabel}</button></>}>
      {err && <div className="badge badge-red" style={{ display: 'block', padding: 6, marginBottom: 10 }}>{err}</div>}
      <div className="form-grid">
        {fields.map(f => (
          <div key={f.key} className="form-group" style={{ margin: 0, gridColumn: (f.span === 2 || f.type === 'textarea') ? '1 / -1' : undefined }}>
            <label className="form-label">{f.label}{f.required ? ' *' : ''}</label>
            {f.type === 'textarea' ? (
              <textarea className="form-input" style={{ minHeight: 64, width: '100%' }} value={String(form[f.key] ?? '')}
                placeholder={f.placeholder} onChange={e => set(f.key, e.target.value)} />
            ) : f.type === 'select' ? (
              <select className="form-select" style={{ width: '100%' }} value={String(form[f.key] ?? '')} onChange={e => set(f.key, e.target.value)}>
                <option value="">— Select —</option>
                {f.optionPairs
                  ? f.optionPairs.map(o => <option key={o.value} value={o.value}>{o.label}</option>)
                  : (f.options || []).map(o => <option key={o} value={o}>{o}</option>)}
              </select>
            ) : f.type === 'check' ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                <input type="checkbox" checked={!!form[f.key]} onChange={e => set(f.key, e.target.checked)} /> {f.placeholder || 'Yes'}
              </label>
            ) : (
              <input className="form-input" style={{ width: '100%' }}
                type={f.type === 'number' || f.type === 'money' ? 'number' : f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : f.type === 'email' ? 'email' : 'text'}
                step={f.type === 'money' ? '0.01' : undefined}
                value={String(form[f.key] ?? '')} placeholder={f.placeholder} onChange={e => set(f.key, e.target.value)} />
            )}
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function Kpi({ label, value, warn, onClick, hint }: { label: string; value: React.ReactNode; warn?: boolean; onClick?: () => void; hint?: string }) {
  return (
    <DashboardMetric data-warning={warn||undefined} className="kpi-card" style={{ textAlign: 'center', cursor: onClick ? 'pointer' : 'default', border: warn ? '2px solid #A32A22' : undefined }} onClick={onClick} title={hint}>
      <div data-metric-value className="kpi-value" style={{ fontSize: 18, color: warn ? '#A32A22' : undefined }}>{value}</div>
      <div data-metric-label className="kpi-label" style={{ fontSize: 9.5 }}>{label}</div>
    </DashboardMetric>
  );
}

export function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <DashboardPanel className="card" style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
        <strong style={{ fontSize: 12 }}>{title}</strong>
        {typeof action === 'string' ? <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{action}</span> : action}
      </div>
      {children}
    </DashboardPanel>
  );
}

export function BarRow({ label, value, max, color, onClick, suffix }: { label: string; value: number; max: number; color: string; onClick?: () => void; suffix?: string }) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 2;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, cursor: onClick ? 'pointer' : 'default' }} onClick={onClick} title={`${label}: ${value}${suffix || ''}`}>
      <span style={{ width: 118, fontSize: 10.5, color: 'var(--text-main)', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      <div style={{ flex: 1, height: 14, background: 'var(--input-bg)', borderRadius: 7, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 7 }} />
      </div>
      <strong style={{ minWidth: 40, fontSize: 11, textAlign: 'right' }}>{value}{suffix || ''}</strong>
    </div>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>{children}</div>;
}

export function EmptyRow({ colSpan, msg = 'No records yet.' }: { colSpan: number; msg?: string }) {
  return <tr><td colSpan={colSpan} style={{ padding: 18, textAlign: 'center', fontSize: 11, color: 'var(--text-sub)' }}>{msg}</td></tr>;
}

/** Pagination bar. */
export function Pager({ page, size, total, setPage }: { page: number; size: number; total: number; setPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 11 }}>
      <button className="btn-sm" disabled={page <= 0} onClick={() => setPage(page - 1)}>◀ Prev</button>
      <span>Page {page + 1} / {pages}</span>
      <button className="btn-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next ▶</button>
    </div>
  );
}

/**
 * Shared approval decision helper (used by views that hold their own dataset
 * row update). Writes an immutable event_approvals row, audit trail entry and
 * notification; enforces segregation of duties before returning true.
 */
export function useDecision() {
  const ctx = useEvents();
  return useCallback((p: {
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; eventId?: string; eventTitle?: string;
    decision: 'Approved' | 'Rejected' | 'Returned for Revision';
    previousStatus: string; newStatus: string; comments?: string; submittedBy?: string;
    apply?: () => void;
  }): boolean => {
    if (!ctx.canDecide(p.submittedBy)) {
      ctx.toast('Segregation of duties: you cannot approve a record you created or own.');
      return false;
    }
    ctx.recordApproval({
      table: p.table, id: p.id, patch: p.patch,
      entity: p.entity, entityId: p.entityId, eventId: p.eventId, eventTitle: p.eventTitle,
      decision: p.decision, previousStatus: p.previousStatus, newStatus: p.newStatus, comments: p.comments,
      onSuccess: p.apply,
    });
    return true;
  }, [ctx]);
}

export function downloadCsv(name: string, rows: (string | number)[][]): void {
  const csv = rows.map(r => r.map(c => {
    const s = c === null || c === undefined ? '' : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n');
  try {
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `${name}-${today()}.csv`;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch { /* ignore */ }
}

/** Append-only approval row id helper. */
export const approvalId = () => `EAP-${uid()}`;
