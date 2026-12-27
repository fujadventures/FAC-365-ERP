/*
 * IT Management module — shared infrastructure: sub-navigation, server-persisted
 * dataset hook, audit/notification helpers and status badge primitives.
 * Includes reusable premium UI primitives for a consistent enterprise SaaS look.
 */
'use client';
import { useSyncExternalStore } from 'react';
import { subscribeToNavigation } from '@/lib/erp-routes';
import React, { useState, useEffect, useCallback, useContext } from 'react';
import { apiFetch } from '@/lib/api-client';
import { uid, today, nowStr, nextRef } from '@/data/it';
import type { ITNotification, ITAuditEntry } from '@/data/it';
import DataTable from '@/components/ui/DataTable';

/* Re-export all data/it.ts helpers & enums needed by views. */
export {
  uid, today, nowStr, nextRef,
  itPriorityColor, itStatusColor, slaDueDate, slaState,
  IT_TICKET_TYPES, IT_TICKET_STATUSES, IT_PRIORITIES, IT_IMPACT,
  IT_REQUEST_CATALOGUE, IT_APP_TYPES, IT_ENVIRONMENTS, IT_CHANGE_TYPES,
  IT_CHANGE_STATUSES, IT_SECURITY_TYPES, IT_SECURITY_SEVERITIES,
  IT_SECURITY_STATUSES, IT_VULN_SEVERITIES, IT_VULN_STATUSES,
  IT_PROVISIONING_STATUSES, IT_NOTIFICATION_CATEGORIES, IT_EVENT_TYPES,
  IT_ASSET_CATEGORIES, IT_BUDGET_CATEGORIES,
} from '@/data/it';

export type { ITNotification, ITAuditEntry };
export type {
  ITTicket, ITTicketComment, ITWorkLog, ITSLAPolicy, ITSLAEvent,
  ITProblem, ITKbArticle, ITServiceItem, ITChangeRequest, ITApplication,
  ITRelease, ITLicence, ITSecurityIncident, ITVulnerability, ITAccessRequest,
  ITAccessReview, ITBackupRecord, ITCertificate, ITSecurityPolicy, ITRequest,
  ITEvent, ITIntegration,
} from '@/data/it';

import type {
  ITTicket, ITTicketComment, ITWorkLog, ITSLAPolicy, ITSLAEvent, ITProblem,
  ITKbArticle, ITServiceItem, ITChangeRequest, ITApplication, ITRelease,
  ITLicence, ITSecurityIncident, ITVulnerability, ITAccessRequest,
  ITAccessReview, ITBackupRecord, ITCertificate, ITSecurityPolicy,
  ITRequest, ITEvent, ITIntegration,
} from '@/data/it';

export type View =
  | 'dashboard' | 'tickets' | 'projects' | 'digital' | 'assets' | 'security'
  | 'requests' | 'calendar' | 'notifications' | 'budget' | 'reports' | 'settings'
  | 'mywork' | 'responsibilities' | 'changes' | 'problems' | 'knowledge';

/* Sidebar child id (it-*) → internal view. Mirrors NAV_ITEMS children of 'it'. */
export const VIEW_MAP: Record<string, View> = {
  it: 'dashboard', 'it-dashboard': 'dashboard',
  'it-tickets': 'tickets', 'it-projects': 'projects', 'it-digital': 'digital',
  'it-assets': 'assets', 'device-management': 'assets', 'it-security': 'security',
  'it-requests': 'requests', 'help-desk': 'tickets',
  'it-calendar': 'calendar', 'it-notifications': 'notifications',
  'it-budget': 'budget', 'it-reports': 'reports', 'it-settings': 'settings',
  'it-mywork': 'mywork', 'it-responsibilities': 'responsibilities',
  'it-problems': 'problems', 'it-knowledge': 'knowledge',
};

/* ─── Icons (18px stroke, module sub-sidebar) ─── */
export const ICONS = {
  dashboard: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>',
  tickets: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 3v5h5"/><path d="M7 8h6M7 11h6"/></svg>',
  projects: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M3 10h14M10 3v14"/></svg>',
  digital: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/></svg>',
  assets: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="3" width="12" height="14" rx="1"/><path d="M8 10l2 2 4-4"/></svg>',
  security: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 2l6 3v4c0 4-3 8-6 9-3-1-6-5-6-9V5l6-3z"/></svg>',
  requests: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z"/></svg>',
  calendar: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/></svg>',
  notifications: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="7"/><path d="M10 6v4"/><circle cx="10" cy="13" r="1" fill="currentColor" stroke="none"/></svg>',
  budget: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>',
  reports: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 17V9M10 17V5M16 17v-7"/><path d="M2 19h16"/></svg>',
  settings: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="2.5"/><path d="M10 3v3M10 14v3M3 10h3M14 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2"/></svg>',
};

export const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
  { id: 'tickets', label: 'Tickets', icon: ICONS.tickets },
  { id: 'changes', label: 'Changes', icon: ICONS.projects },
  { id: 'problems', label: 'Problems', icon: ICONS.tickets },
  { id: 'knowledge', label: 'Knowledge Base', icon: ICONS.reports },
  { id: 'projects', label: 'Projects', icon: ICONS.projects },
  { id: 'digital', label: 'Digital', icon: ICONS.digital },
  { id: 'assets', label: 'Assets', icon: ICONS.assets },
  { id: 'security', label: 'Security', icon: ICONS.security },
  { id: 'requests', label: 'Requests', icon: ICONS.requests },
  { id: 'calendar', label: 'Calendar', icon: ICONS.calendar },
  { id: 'notifications', label: 'Notifications', icon: ICONS.notifications },
  { id: 'budget', label: 'My Budget', icon: ICONS.budget },
  { id: 'reports', label: 'Reports', icon: ICONS.reports },
  { id: 'settings', label: 'Settings', icon: ICONS.settings },
  { id: 'mywork', label: 'My Work', icon: ICONS.dashboard },
  { id: 'responsibilities', label: 'Responsibilities', icon: ICONS.security },
];

/** IT pages as the sidebar lists them, one link per page (Dec 2026): the page no longer
 * repeats them in its own tab bar. Staff-only pages carry staffOnly. */
export const IT_SIDEBAR_VIEWS: { id: View; label: string; icon: string; staffOnly?: boolean }[] = [
  { id: 'tickets', label: 'Service Desk', icon: ICONS.tickets },
  { id: 'requests', label: 'IT requests', icon: ICONS.requests },
  { id: 'problems', label: 'Problems', icon: ICONS.tickets },
  { id: 'knowledge', label: 'Knowledge', icon: ICONS.reports },
  { id: 'mywork', label: 'My work', icon: ICONS.dashboard },
  { id: 'assets', label: 'Systems & assets', icon: ICONS.assets },
  { id: 'digital', label: 'Digital services', icon: ICONS.digital },
  { id: 'security', label: 'Security', icon: ICONS.security },
  { id: 'projects', label: 'IT projects', icon: ICONS.projects },
  { id: 'changes', label: 'Changes', icon: ICONS.projects },
  { id: 'calendar', label: 'Calendar', icon: ICONS.calendar },
  { id: 'reports', label: 'Reports', icon: ICONS.reports },
  { id: 'budget', label: 'My budget', icon: ICONS.budget },
  { id: 'notifications', label: 'Notifications', icon: ICONS.notifications, staffOnly: true },
  { id: 'settings', label: 'Settings', icon: ICONS.settings, staffOnly: true },
  { id: 'responsibilities', label: 'Responsibilities', icon: ICONS.security, staffOnly: true },
];

export const IT_WORKSPACE_GROUPS: { id: View; label: string; views: View[] }[] = [
  { id: 'dashboard', label: 'Dashboard', views: ['dashboard', 'notifications'] },
  { id: 'tickets', label: 'Service Desk', views: ['tickets', 'requests', 'problems', 'knowledge', 'mywork'] },
  { id: 'assets', label: 'Systems & Assets', views: ['assets', 'digital'] },
  { id: 'security', label: 'Security', views: ['security'] },
  { id: 'projects', label: 'Projects & Changes', views: ['projects', 'changes', 'calendar'] },
  { id: 'reports', label: 'Reports', views: ['reports', 'budget', 'settings', 'responsibilities'] },
];

/* ─── Server persistence (same dataset-bridge pattern as marketing/HR) ─── */

/* Rows pulled from the server may carry JSON-text columns; rehydrate any. */
export function decodeRows<T extends { id: string }>(rows: Record<string, unknown>[]): T[] {
  return rows.map(r => {
    const out: Record<string, unknown> = {};
    Object.entries(r).forEach(([k, v]) => {
      if (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{'))) {
        try { out[k] = JSON.parse(v); } catch { out[k] = v; }
      } else out[k] = v;
    });
    return out as unknown as T;
  });
}

export function useItDataset<T extends { id: string }>(table: string, initial: T[], endpoint = '/api/data?table=' + encodeURIComponent(table)) {
  const [rows, setRows] = useState<T[]>(initial);
  const [hydrated, setHydrated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = (attempt = 0): void => {
      apiFetch(endpoint)
        .then(r => {
          if (r.status === 401 && attempt < 3) { setTimeout(() => load(attempt + 1), 1500); return null; }
          if (!r.ok) throw new Error('Could not load this register.');
          return r.json();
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
    // The dashboard takes and decides work on the server while these registers stay loaded.
    const again = () => load();
    window.addEventListener('it-records-changed', again);
    return () => { cancelled = true; window.removeEventListener('it-records-changed', again); };
  }, [endpoint]);

  const pushRow = useCallback((row: T) => {
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) }).catch(() => { /* offline → retry on next edit */ });
  }, [table]);

  const pushAll = useCallback((all: T[]) => {
    all.forEach(row => apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) }).catch(() => { /* ignore */ }));
  }, [table]);

  return { rows, setRows, hydrated, error, pushRow, pushAll, table };
}

/** Single settings entry persisted as { id, key, value } rows in it_settings. */
export function useItSetting(key: string, fallback: string): [string, (v: string) => void, boolean] {
  const [val, setVal] = useState(fallback);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    apiFetch(`/api/data?table=it_settings`)
      .then(r => r.ok ? r.json() : null)
      .then((d: unknown) => {
        if (cancelled || !Array.isArray(d)) { setLoaded(true); return; }
        const row = (d as Record<string, unknown>[]).find(x => x.key === key || (typeof x.data === 'string' && x.data === key));
        if (row && typeof row.value === 'string') setVal(row.value);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
    return () => { cancelled = true; };
  }, [key]);
  const save = useCallback((v: string) => {
    setVal(v);
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_settings', data: { id: `it-setting-${key}`, key, value: v } }) }).catch(() => { /* ignore */ });
  }, [key]);
  return [val, save, loaded];
}

/* ─── Status badge primitives ─── */

export function ITBadge({ s, color }: { s: string; color?: string }) {
  const m: Record<string, string> = {
    'On Track': 'badge-green', Met: 'badge-green', Resolved: 'badge-green', Completed: 'badge-green',
    Approved: 'badge-green', Verified: 'badge-green', Fixed: 'badge-green', Provisioned: 'badge-green',
    Closed: 'badge-gray', Draft: 'badge-gray', Cancelled: 'badge-gray', 'Risk Accepted': 'badge-gray',
    Rejected: 'badge-red', Breached: 'badge-red', Critical: 'badge-red', Failed: 'badge-red', Overdue: 'badge-red',
    Warning: 'badge-gold', Pending: 'badge-gold', Submitted: 'badge-gold', 'Pending User': 'badge-gold',
    'Under Investigation': 'badge-gold', Open: 'badge-gold', 'Pending Approval': 'badge-gold', Scheduled: 'badge-blue',
  };
  return <span className={`badge ${color || m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
}

export const thStyle: React.CSSProperties = {
  padding: '8px 10px', fontWeight: 600, fontSize: 12, textAlign: 'left',
  color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em',
};

export const tdStyle: React.CSSProperties = { padding: '8px 10px', fontSize: 12 };

export const formatMoney = (n: number): string => 'AED ' + (Number.isFinite(n) ? n.toLocaleString('en-AE') : '0');

export const daysUntil = (d?: string): number | null => {
  if (!d) return null;
  try {
    return Math.floor((new Date(d).getTime() - new Date(today()).getTime()) / 86400000);
  } catch { return null; }
};

/* ─── Module context (datasets assembled by the host, shared to views) ─── */

export interface Dataset<T extends { id: string }> {
  rows: T[];
  setRows: React.Dispatch<React.SetStateAction<T[]>>;
  pushRow: (row: T) => void;
  mutateField: (id: string, patch: Partial<T>, label?: string) => void;
}

export function makeDataset<T extends { id: string }>(table: string): Dataset<T> {
  const ds = useItDataset<T>(table, []);
  const mutateField = useCallback((id: string, patch: Partial<T>, _label?: string) => {
    ds.setRows(prev => prev.map(r => (r as { id: string }).id === id ? { ...r, ...patch } : r));
    const row = ds.rows.find(r => (r as { id: string }).id === id);
    if (row) ds.pushRow({ ...row, ...patch });
  }, [ds]);
  return { rows: ds.rows, setRows: ds.setRows, pushRow: ds.pushRow, mutateField };
}

export interface ItDatasets {
  tickets: Dataset<ITTicket>;
  comments: Dataset<ITTicketComment>;
  workLogs: Dataset<ITWorkLog>;
  slaPolicies: Dataset<ITSLAPolicy>;
  slaEvents: Dataset<ITSLAEvent>;
  problems: Dataset<ITProblem>;
  kb: Dataset<ITKbArticle>;
  catalogue: Dataset<ITServiceItem>;
  changes: Dataset<ITChangeRequest>;
  apps: Dataset<ITApplication>;
  integrations: Dataset<ITIntegration>;
  releases: Dataset<ITRelease>;
  licences: Dataset<ITLicence>;
  vulns: Dataset<ITVulnerability>;
  accessReqs: Dataset<ITAccessRequest>;
  accessReviews: Dataset<ITAccessReview>;
  backups: Dataset<ITBackupRecord>;
  certs: Dataset<ITCertificate>;
  policies: Dataset<ITSecurityPolicy>;
  requests: Dataset<ITRequest>;
  events: Dataset<ITEvent>;
}

export interface ITCtx {
  currentUser: { username?: string; name?: string; role?: string; dept?: string } | null;
  isItAdmin: boolean;
  isSecurityRole: boolean;
  technicians: string[];
  datasets: ItDatasets;
  notifications: ITNotification[];
  setNotifications: React.Dispatch<React.SetStateAction<ITNotification[]>>;
  notifsHydrated: boolean;
  goto: (view: View) => void;
  workflow: (body: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
  audit: (action: string, entity: string, entityId: string, details?: string) => void;
  notify: (category: string, title: string, message: string, recordRef: string, recordType: string) => void;
  toast: (msg: string) => void;
  exportCsv: <T>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => void;
}

export const ItContext = React.createContext<ITCtx | null>(null);
export const useIt = (): ITCtx => {
  const ctx = useContext(ItContext);
  if (!ctx) throw new Error('useIt outside provider');
  return ctx;
};

/** Pagination helper (client-side, server data is small). */
export function usePaged(pageSize: number): { page: number; size: number; skip: number; setPage: (p: number) => void } {
  const [page, setPage] = useState(0);
  return { page, size: pageSize, skip: page * pageSize, setPage };
}

/** Publish an IT notification with dedupe (same category + record per day). */
export function publishItNotif(notif: Omit<ITNotification, 'id' | 'read' | 'createdDate' | 'dedupeKey'>) {
  const dedupeKey = `${notif.category}|${notif.recordRef}|${today()}`;
  const row: ITNotification = {
    id: `ITN-${uid()}`, read: 0, createdDate: nowStr(), dedupeKey, ...notif,
  };
  return apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'it_notifications', data: row }) }).catch(() => { /* ignore */ });
}

/** Download any record set as a CSV file (permission-gated at call site). */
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

/* ══════════════════════════════════════════════════════════════
   Premium IT UI primitives (navy / teal enterprise palette)
   Reusable across every IT view for a consistent SaaS look.
   ══════════════════════════════════════════════════════════════ */

/** Stat/KPI card with optional trend caption. */
export function ITStatCard({ label, value, trend, color, caption, onClick }: {
  label: string; value: string | number; trend?: string; color?: string;
  caption?: string; onClick?: () => void;
}) {
  const chipColor = color || '#005172';
  return (
    <div data-inner-kpi className="card" style={{
      padding: 14, borderRadius: 10, border: '1px solid var(--card-border)',
      boxShadow: 'var(--card-shadow)', cursor: onClick ? 'pointer' : 'default',
      background: 'var(--card-bg)', color: 'var(--text-main)', minWidth: 170,
    }} onMouseEnter={onClick ? (e: any) => { e.currentTarget.style.boxShadow = 'var(--card-hover-shadow)'; } : undefined}
      onMouseLeave={onClick ? (e: any) => { e.currentTarget.style.boxShadow = 'var(--card-shadow)'; } : undefined}
      onClick={onClick}>
      <div data-metric-label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
        <div style={{ fontSize: 12, color: 'var(--text-sub)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
        {trend && <span style={{ fontSize: 12, color: chipColor, fontWeight: 700 }}>{trend}</span>}
      </div>
      <div data-metric-value style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>{value}</div>
      {caption && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.35 }}>{caption}</div>}
    </div>
  );
}

/** Section header with title + optional action. */
export function ITSectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
      <div>
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-main)', letterSpacing: '-0.01em' }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>{subtitle}</div>}
      </div>
      {action && <div style={{ display: 'flex', gap: 6 }}>{action}</div>}
    </div>
  );
}

/** Card panel. */
export function ITCard({ title, children, action, padded = true }: { title?: string; children: React.ReactNode; action?: React.ReactNode; padded?: boolean }) {
  return (
    <div className="card" style={{
      padding: padded ? 16 : 0, borderRadius: 10, border: '1px solid var(--card-border)',
      boxShadow: 'var(--card-shadow)', background: 'var(--card-bg)', color: 'var(--text-main)',
    }}>
      {title && (
        <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-main)', letterSpacing: '0.02em', textTransform: 'uppercase' }}>{title}</div>
          {action}
        </div>
      )}
      <div style={{ paddingTop: title ? 0 : 8 }}>{children}</div>
    </div>
  );
}

/** Compact register used inside IT cards and detail panels. */
export function ITDataTable({ columns, rows, rowKey = 'id', className }: {
  columns: { key: string; label: string; width?: string; align?: 'left' | 'center' | 'right'; render?: (v: unknown, row: Record<string, unknown>) => React.ReactNode }[];
  rows: Record<string, unknown>[]; rowKey?: string; className?: string;
}) {
  return (
    <DataTable
      className={className}
      columns={columns}
      rows={rows}
      rowKey={rowKey}
      ariaLabel="Records"
      emptyMessage="No records found."
      toolbar={false}
      searchable={false}
      columnControl={false}
      densityToggle={false}
      pageSize={0}
      defaultDense
      stickyFirstColumn
    />
  );
}

/** Primary action button group helper. */
export function ITActionButton({ children, variant = 'primary', ...rest }: { children: React.ReactNode; variant?: 'primary' | 'secondary' | 'outline' | 'destructive'; } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const cls = variant === 'primary' ? 'btn-primary' : variant === 'destructive' ? 'btn-danger' : variant === 'outline' ? 'btn-outline' : 'btn-secondary';
  return <button className={`${cls} btn-sm`} style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px' }} {...rest}>{children}</button>;
}

/** Status pill with colour. */
export function ITStatusPill({ status, colorOverride }: { status: string; colorOverride?: string }) {
  const m: Record<string, string> = {
    New: '#282313', Assigned: '#005172', 'In Progress': '#2779A2',
    'Pending User': '#A85622', 'Pending Vendor': '#BA8433', 'Pending Change': '#0A3E56',
    Resolved: '#1F6E43', Closed: '#767266', Cancelled: '#A32A22',
    Open: '#A85622', Approved: '#1F6E43', Rejected: '#A32A22',
    Submitted: '#005172', Draft: '#5F5B50', Completed: '#1F6E43',
    Active: '#126B93', Overdue: '#A32A22', Warning: '#A85622', 'On Track': '#1F6E43',
    Scheduled: '#005172', Implementation: '#2779A2', Validation: '#126B93',
    Critical: '#A32A22', High: '#C46A34', Medium: '#005172', Low: '#405866',
  };
  const color = colorOverride || m[status] || '#767266';
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12,
      fontWeight: 700, color: '#fff', background: color,
    }}>{status}</span>
  );
}

/** Collapsible navigation section for the sidebar. */
export function ITNavSection({ title, items, activeId, onSelect }: {
  title: string; items: { id: string; label: string; badge?: number }[];
  activeId: string; onSelect: (id: string) => void;
}) {
  return (
    <div style={{ marginBottom: 14, borderTop: '1px solid var(--border)', paddingTop: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.1em', padding: '8px 14px', marginBottom: 6 }}>{title}</div>
      {items.map((item) => {
        const active = activeId === item.id;
        return (
          <div key={item.id} onClick={() => onSelect(item.id)} style={{
            display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px',
            fontSize: 12, fontWeight: 500, color: active ? 'var(--sidebar-text-active)' : 'var(--sidebar-text)',
            background: active ? 'var(--ocean-lt)' : 'transparent',
            borderRadius: 10, cursor: 'pointer', borderLeft: active ? '3px solid var(--table-head)' : '3px solid transparent',
          }} onMouseEnter={() => { }} onMouseLeave={() => { }}>
            {item.label}
            {item.badge && <span style={{ fontSize: 12, fontWeight: 800, color: '#fff', background: 'var(--table-head)', padding: '1px 6px', borderRadius: 10 }}>{item.badge}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Breadcrumb. */
export function ITBreadcrumbs({ crumbs }: { crumbs: { label: string; href?: string }[] }) {
  return (
    <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
      {crumbs.map((c, i) => (
        <React.Fragment key={c.label}>
          {i > 0 && <span style={{ color: 'var(--text-muted)' }}>/</span>}
          <span style={{ color: c.href ? '#005172' : 'var(--text-main)', fontWeight: c.href ? 600 : 500, cursor: c.href ? 'pointer' : 'default' }}>{c.label}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

/** Simple alert banner. */
export function ITAlert({ type, message }: { type: 'info' | 'success' | 'warning' | 'error'; message: string }) {
  const conf: Record<string, { bg: string; color: string; border: string }> = {
    info: { bg: 'rgba(0,81,114,0.1)', color: '#005172', border: 'rgba(0,81,114,0.25)' },
    success: { bg: 'rgba(31,110,67,0.1)', color: '#1F6E43', border: 'rgba(31,110,67,0.25)' },
    warning: { bg: 'rgba(126,82,0,0.1)', color: '#7E5200', border: 'rgba(126,82,0,0.25)' },
    error: { bg: 'rgba(163,42,34,0.1)', color: '#A32A22', border: 'rgba(163,42,34,0.25)' },
  };
  const c = conf[type];
  return (
    <div style={{
      padding: '10px 14px', borderRadius: 10, border: `1px solid ${c.border}`,
      background: c.bg, color: c.color, fontSize: 12, fontWeight: 600, marginBottom: 10,
      display: 'flex', alignItems: 'center', gap: 8,
    }}>{message}</div>
  );
}


const currentItRecord = () => new URLSearchParams(window.location.search).get('record') || '';
export function useItRecordId() {
  return useSyncExternalStore(subscribeToNavigation, currentItRecord, () => '');
}

export async function saveNewItRecord(table: string, row: object) {
  const response = await apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'Could not save the record.');
}
