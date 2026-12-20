/*
 * Destination Administration — shared infrastructure.
 * Server-persisted datasets (`/api/data`), module context, permission helpers,
 * audit/notification helpers, status badges, CSV export and the shared form /
 * panel primitives used by the 19 sub-views.
 */
'use client';
import React, { useState, useEffect, useCallback, useContext, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import { uid, today, nowStr, decodeRows, toNum } from '@/data/destination';
import type { Asset, Employee } from '@/types';
import type {
  Destination, Zone, Facility, DestinationAsset, MaintenanceRequest, WorkOrder,
  MaintenanceSchedule, Inspection, Modification, ModificationMilestone,
  DestinationBudget, DestinationCost, DestinationInvoice, ContractorAssignment,
  InventoryUsage, Warning, Incident, Fine, DestinationDocument, DestinationApproval,
  DestinationAuditEntry, DestinationNotification, DestinationRanger, RangerAssignment,
  DestinationSettings,
} from '@/data/destination';
import { DashboardMetric, DashboardPanel } from "@/components/ui/DashboardPrimitives";


/* Re-export the whole domain surface so views import from one place. */
export * from '@/data/destination';

/* ─── Views (19 screens, 12 sidebar entries) ─── */
export type View =
  | 'dashboard' | 'destinations' | 'rangers' | 'maintenance' | 'modifications'
  | 'inspections' | 'assets' | 'finance' | 'budget' | 'calendar' | 'documents'
  | 'warnings' | 'fines' | 'contractors' | 'inventory' | 'incidents' | 'reports'
  | 'notifications' | 'settings';

export const VIEW_MAP: Record<string, View> = {
  destination: 'dashboard', 'destination-dashboard': 'dashboard',
  'destination-destinations': 'destinations', 'destination-rangers': 'rangers',
  'destination-maintenance': 'maintenance', 'destination-modifications': 'modifications',
  'destination-inspections': 'inspections', 'destination-assets': 'assets',
  'destination-finance': 'finance', 'destination-budget': 'budget',
  'destination-calendar': 'calendar', 'destination-documents': 'documents',
  'destination-warnings': 'warnings', 'destination-fines': 'fines',
  'destination-contractors': 'contractors', 'destination-inventory': 'inventory',
  'destination-incidents': 'incidents', 'destination-reports': 'reports',
  'destination-notifications': 'notifications', 'destination-settings': 'settings',
};

/* ─── Icons (20px stroke, module sub-sidebar) ─── */
const I = (d: string) => `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5">${d}</svg>`;
export const ICONS = {
  dashboard: I('<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>'),
  destinations: I('<path d="M10 2a7 7 0 0 0-7 7c0 4.5 7 10 7 10s7-5.5 7-10a7 7 0 0 0-7-7z"/><circle cx="10" cy="9" r="2"/>'),
  rangers: I('<circle cx="7" cy="6" r="2.5"/><path d="M2 17c0-2.5 2.5-4.5 5-4.5s5 2 5 4.5"/><path d="M13 4l1.5 2 2.5-1-1 2.5 2 1.5-2.5 1"/>'),
  maintenance: I('<path d="M13 3a4 4 0 0 1-5 5L4 12v4h4l4-4a4 4 0 0 1 5-5z"/><path d="M12 4l4 4"/>'),
  modifications: I('<path d="M3 17V7l7-4 7 4v10"/><path d="M7 17v-5h6v5"/><path d="M3 17h14"/>'),
  inspections: I('<circle cx="9" cy="9" r="5"/><path d="M13 13l4 4"/><path d="M7 9l1.5 1.5L11 7.5"/>'),
  assets: I('<path d="M3 6l7-3 7 3-7 3-7-3z"/><path d="M3 6v8l7 3 7-3V6"/><path d="M10 9v8"/>'),
  finance: I('<rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/><circle cx="10" cy="12" r="1.5"/>'),
  budget: I('<path d="M3 10h14M3 6l7-3 7 3M3 14l7 3 7-3"/>'),
  calendar: I('<rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/>'),
  documents: I('<path d="M5 2h7l4 4v12H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M7 10h6M7 13h4"/>'),
  warnings: I('<path d="M10 2 2 17h16z"/><path d="M10 7v4"/><circle cx="10" cy="14" r=".8" fill="currentColor" stroke="none"/>'),
  fines: I('<path d="M4 3h12v14H4z"/><path d="M7 7h6M7 10h6M7 13h3"/><circle cx="14" cy="15" r="3"/>'),
  contractors: I('<rect x="3" y="6" width="14" height="10" rx="1"/><path d="M7 6V4h6v2"/><path d="M3 10h14"/>'),
  inventory: I('<path d="M3 5h14v12H3z"/><path d="M3 9h14M8 5v12"/><path d="M12 12h2"/>'),
  incidents: I('<path d="M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5z"/><path d="M10 7v4"/><circle cx="10" cy="14" r=".8" fill="currentColor" stroke="none"/>'),
  reports: I('<path d="M4 17V9M10 17V5M16 17v-7"/><path d="M2 19h16"/>'),
  notifications: I('<path d="M6 8a4 4 0 0 1 8 0c0 5 2 6 2 6H4s2-1 2-6z"/><path d="M8.5 17a1.5 1.5 0 0 0 3 0"/>'),
  settings: I('<circle cx="10" cy="10" r="2.5"/><path d="M10 3v3M10 14v3M3 10h3M14 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2"/>'),
};

/* Task-based navigation: 12 entries. Related screens live in tabs. */
export const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: ICONS.dashboard },
  { id: 'destinations', label: 'Destinations', icon: ICONS.destinations },
  { id: 'rangers', label: 'Rangers', icon: ICONS.rangers },
  { id: 'maintenance', label: 'Maintenance', icon: ICONS.maintenance },
  { id: 'modifications', label: 'Modifications & Improvements', icon: ICONS.modifications },
  { id: 'inspections', label: 'Inspections', icon: ICONS.inspections },
  { id: 'assets', label: 'Assets & Facilities', icon: ICONS.assets },
  { id: 'finance', label: 'Finance & Charges', icon: ICONS.finance },
  { id: 'budget', label: 'My Budget', icon: ICONS.budget },
  { id: 'calendar', label: 'Calendar', icon: ICONS.calendar },
  { id: 'documents', label: 'Documents', icon: ICONS.documents },
  { id: 'warnings', label: 'Warnings & Safety', icon: ICONS.warnings },
  { id: 'fines', label: 'Fines & Penalties', icon: ICONS.fines },
  { id: 'contractors', label: 'Contractors & Suppliers', icon: ICONS.contractors },
  { id: 'inventory', label: 'Inventory & Spare Parts', icon: ICONS.inventory },
  { id: 'incidents', label: 'Incidents & Corrective Actions', icon: ICONS.incidents },
  { id: 'reports', label: 'Reports & Analytics', icon: ICONS.reports },
  { id: 'notifications', label: 'Notifications', icon: ICONS.notifications },
  { id: 'settings', label: 'Settings', icon: ICONS.settings },
];

/* Tabs shown above the content for each multi-screen sidebar entry. */
export const VIEW_GROUPS: { parent: View; tabs: { id: View; label: string }[] }[] = [
  { parent: 'dashboard', tabs: [{ id: 'dashboard', label: 'Overview' }, { id: 'calendar', label: 'Calendar' }, { id: 'notifications', label: 'Notifications' }] },
  { parent: 'maintenance', tabs: [{ id: 'maintenance', label: 'Maintenance' }, { id: 'modifications', label: 'Modifications & Improvements' }] },
  { parent: 'finance', tabs: [{ id: 'finance', label: 'Finance & Charges' }, { id: 'budget', label: 'Budget' }, { id: 'fines', label: 'Fines & Penalties' }] },
  { parent: 'warnings', tabs: [{ id: 'warnings', label: 'Warnings & Safety' }, { id: 'incidents', label: 'Incidents & Corrective Actions' }] },
  { parent: 'contractors', tabs: [{ id: 'contractors', label: 'Contractors & Suppliers' }, { id: 'inventory', label: 'Inventory & Spare Parts' }] },
];

export const GROUPED_VIEW_PARENT: Partial<Record<View, View>> = Object.fromEntries(
  VIEW_GROUPS.flatMap(g => g.tabs.map(t => [t.id, g.parent])),
) as Partial<Record<View, View>>;

/* ─── Server persistence ─── */
export function useDestinationDataset<T extends { id: string }>(table: string, initial: T[]) {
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
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row }) })
      .catch(() => { /* retried on next edit */ });
  }, [table]);

  return { rows, setRows, hydrated, error, pushRow, table };
}

export interface Dataset<T extends { id: string }> {
  rows: T[];
  setRows: React.Dispatch<React.SetStateAction<T[]>>;
  pushRow: (row: T) => void;
  mutateField: (id: string, patch: Partial<T>, label?: string) => void;
}

export function makeDataset<T extends { id: string }>(table: string): Dataset<T> {
  const ds = useDestinationDataset<T>(table, []);
  const mutateField = useCallback((id: string, patch: Partial<T>, _label?: string) => {
    ds.setRows(prev => prev.map(r => (r as { id: string }).id === id ? { ...r, ...patch } : r));
    const row = ds.rows.find(r => (r as { id: string }).id === id);
    if (row) ds.pushRow({ ...row, ...patch });
  }, [ds]);
  return { rows: ds.rows, setRows: ds.setRows, pushRow: ds.pushRow, mutateField };
}

/** Single settings entry persisted as { id, key, value } rows. */
export function useDestinationSetting(key: string, fallback: string): [string, (v: string) => void, boolean] {
  const [val, setVal] = useState(fallback);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/data?table=destination_settings')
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
    apiFetch('/api/data', {
      method: 'POST',
      body: JSON.stringify({ table: 'destination_settings', data: { id: `destination-setting-${key}`, key, value: v, updatedDate: nowStr() } }),
    }).catch(() => { /* ignore */ });
  }, [key]);
  return [val, save, loaded];
}

/* ─── Context ─── */
export interface DestinationDatasets {
  destinations: Dataset<Destination>;
  zones: Dataset<Zone>;
  facilities: Dataset<Facility>;
  assets: Dataset<DestinationAsset>;
  requests: Dataset<MaintenanceRequest>;
  workOrders: Dataset<WorkOrder>;
  schedules: Dataset<MaintenanceSchedule>;
  inspections: Dataset<Inspection>;
  modifications: Dataset<Modification>;
  milestones: Dataset<ModificationMilestone>;
  budgets: Dataset<DestinationBudget>;
  costs: Dataset<DestinationCost>;
  invoices: Dataset<DestinationInvoice>;
  contractorAssignments: Dataset<ContractorAssignment>;
  inventoryUsage: Dataset<InventoryUsage>;
  warnings: Dataset<Warning>;
  incidents: Dataset<Incident>;
  fines: Dataset<Fine>;
  documents: Dataset<DestinationDocument>;
  approvals: Dataset<DestinationApproval>;
  auditLog: Dataset<DestinationAuditEntry>;
  rangers: Dataset<DestinationRanger>;
  rangerAssignments: Dataset<RangerAssignment>;
  settings: Dataset<DestinationSettings>;
}

export interface Option { value: string; label: string; }
export interface DestinationCtx {
  currentUser: { username?: string; name?: string; role?: string; dept?: string } | null;
  isDestinationAdmin: boolean;
  canApprove: boolean;
  canFinance: boolean;
  canProcurement: boolean;
  canSafety: boolean;
  staff: string[];
  /** Existing ERP registers reused by the module. */
  assets: Asset[];
  employees: Employee[];
  destinationOptions: Option[];
  employeeOptions: Option[];
  vendorOptions: Option[];
  assetOptions: Option[];
  inventoryOptions: Option[];
  datasets: DestinationDatasets;
  notifications: DestinationNotification[];
  setNotifications: React.Dispatch<React.SetStateAction<DestinationNotification[]>>;
  goto: (view: View) => void;
  audit: (action: string, entity: string, entityId: string, details?: string) => void;
  notify: (category: string, title: string, message: string, recordRef: string, recordType: string, priority?: string) => void;
  canDecide: (submittedBy: string | undefined) => boolean;
  recordApproval: (p: {
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; destId?: string; destName?: string;
    decision: 'Approved' | 'Rejected' | 'Returned for Revision';
    previousStatus: string; newStatus: string; comments?: string;
    onSuccess?: () => void;
  }) => void;
  toast: (msg: string) => void;
  exportCsv: <T>(name: string, rows: T[], map: (row: T) => Record<string, string | number>) => void;
}

export const DestinationContext = React.createContext<DestinationCtx | null>(null);
export const useDestination = (): DestinationCtx => {
  const ctx = useContext(DestinationContext);
  if (!ctx) throw new Error('useDestination outside provider');
  return ctx;
};

/** Actionable approval count across every module dataset (sidebar badge + dashboards). */
export function countPendingApprovals(d: DestinationDatasets): number {
  return d.requests.rows.filter(r => ['Submitted', 'Review'].includes(r.status)).length
    + d.workOrders.rows.filter(w => ['Submitted', 'Review', 'Cost Approval', 'Quality Inspection', 'Safety Verification'].includes(w.status)).length
    + d.budgets.rows.filter(b => b.status === 'Submitted').length
    + d.modifications.rows.filter(m => ['Submitted', 'Technical Review', 'Safety & Environmental Review', 'Budget Approval'].includes(m.status)).length
    + d.costs.rows.filter(c => !c.approvedBy).length
    + d.invoices.rows.filter(i => ['Pending', 'Validated'].includes(i.status)).length
    + d.warnings.rows.filter(w => ['Reported', 'Reviewed', 'Verification'].includes(w.status)).length
    + d.incidents.rows.filter(i => ['Open', 'Under Investigation', 'Verification'].includes(i.status)).length
    + d.fines.rows.filter(f => ['Draft', 'Review'].includes(f.status)).length
    + d.schedules.rows.filter(s => s.overdue && s.status === 'Active').length;
}

/* ─── Badges ─── */
const BADGE_MAP: Record<string, string> = {
  Active: 'badge-green', Approved: 'badge-green', Completed: 'badge-green', Closed: 'badge-green',
  Paid: 'badge-green', Resolved: 'badge-green', Pass: 'badge-green', 'Signed Off': 'badge-green',
  Excellent: 'badge-green', Good: 'badge-green', Available: 'badge-green', Authorized: 'badge-green',
  Draft: 'badge-gray', Inactive: 'badge-gray', Cancelled: 'badge-gray', Decommissioned: 'badge-gray',
  Submitted: 'badge-gold', Review: 'badge-gold', Pending: 'badge-gold', 'Under Review': 'badge-gold',
  'Technical Review': 'badge-gold', 'Safety & Environmental Review': 'badge-gold',
  'Budget Approval': 'badge-gold', 'Pending Approval': 'badge-gold', 'Needs Attention': 'badge-gold',
  Scheduled: 'badge-blue', 'In Progress': 'badge-blue', Implementation: 'badge-blue', Issued: 'badge-blue',
  'Under Investigation': 'badge-blue', Fair: 'badge-gold', Medium: 'badge-blue', Low: 'badge-green',
  'Quality Inspection': 'badge-blue', 'Safety Verification': 'badge-blue', 'Cost Approval': 'badge-blue',
  Procurement: 'badge-blue', 'Handover': 'badge-blue', 'Asset Update': 'badge-blue',
  Rejected: 'badge-red', Failed: 'badge-red', Fail: 'badge-red', Critical: 'badge-red',
  Overdue: 'badge-red', Poor: 'badge-red', High: 'badge-gold',
  'Temporarily Closed': 'badge-gold', 'Seasonal Closure': 'badge-gold', 'Under Maintenance': 'badge-gold',
  Open: 'badge-gold', Reported: 'badge-gold', Reviewed: 'badge-gold', 'Corrective Action': 'badge-gold',
  Verification: 'badge-gold', 'On Hold': 'badge-gold', 'Awaiting Materials': 'badge-gold',
  'Returned for Revision': 'badge-gold', 'Requires Attention': 'badge-red',
  Assigned: 'badge-blue', Accepted: 'badge-blue', 'Rework Required': 'badge-red',
  Disputed: 'badge-red', 'Partially Paid': 'badge-gold', Unpaid: 'badge-gold', Validated: 'badge-blue',
};

export function EvBadge({ s, color }: { s: string; color?: string }) {
  return <span className={`badge ${color || BADGE_MAP[s] || 'badge-gray'}`} style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{s}</span>;
}

export const thStyle: React.CSSProperties = {
  padding: '8px 10px', fontWeight: 600, fontSize: 12, textAlign: 'left',
  color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap',
};
export const tdStyle: React.CSSProperties = { padding: '8px 10px', fontSize: 12 };

export const sum = (rows: readonly object[], key: string): number =>
  rows.reduce<number>((s, r) => s + (Number((r as Record<string, unknown>)[key]) || 0), 0);

/* ─── Presentational primitives ─── */
export function Modal({ title, onClose, children, footer, width = 620 }: {
  title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: number;
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: width, width: '94vw', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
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
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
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
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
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
    <DashboardMetric data-warning={(warn && (typeof value !== 'number' || value > 0))||undefined} className="kpi-card" style={{ textAlign: 'center', cursor: onClick ? 'pointer' : 'default', border: warn ? '2px solid #A32A22' : undefined }} onClick={onClick} title={hint}>
      <div data-metric-value className="kpi-value" style={{ fontSize: 20, color: warn ? '#A32A22' : undefined }}>{value}</div>
      <div data-metric-label className="kpi-label" style={{ fontSize: 12 }}>{label}</div>
    </DashboardMetric>
  );
}

export function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <DashboardPanel className="card" style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
        <strong style={{ fontSize: 12 }}>{title}</strong>
        {typeof action === 'string' ? <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{action}</span> : action}
      </div>
      {children}
    </DashboardPanel>
  );
}

export function BarRow({ label, value, max, color, onClick, suffix }: { label: string; value: number; max: number; color: string; onClick?: () => void; suffix?: string }) {
  const width = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 2;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, cursor: onClick ? 'pointer' : 'default' }} onClick={onClick} title={`${label}: ${value}${suffix || ''}`}>
      <span style={{ width: 118, fontSize: 12, color: 'var(--text-main)', flexShrink: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      <div style={{ flex: 1, height: 14, background: 'var(--input-bg)', borderRadius: 6, overflow: 'hidden' }}>
        <div style={{ width: `${width}%`, height: '100%', background: color, borderRadius: 6 }} />
      </div>
      <strong style={{ minWidth: 40, fontSize: 12, textAlign: 'right' }}>{value}{suffix || ''}</strong>
    </div>
  );
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="fac-filter-row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>{children}</div>;
}

export function EmptyRow({ colSpan, msg = 'No records yet.' }: { colSpan: number; msg?: string }) {
  return <tr><td colSpan={colSpan} style={{ padding: 18, textAlign: 'center', fontSize: 12, color: 'var(--text-sub)' }}>{msg}</td></tr>;
}

/** Pagination bar. */
export function Pager({ page, size, total, setPage }: { page: number; size: number; total: number; setPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12 }}>
      <button className="btn-sm" disabled={page <= 0} onClick={() => setPage(page - 1)}>◀ Prev</button>
      <span>Page {page + 1} / {pages}</span>
      <button className="btn-sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next ▶</button>
    </div>
  );
}

export function usePaged(pageSize: number): { page: number; size: number; skip: number; setPage: (p: number) => void } {
  const [page, setPage] = useState(0);
  return { page, size: pageSize, skip: page * pageSize, setPage };
}

/**
 * Shared approval decision helper. Writes an immutable destination_approvals
 * row, audit trail entry and notification through the server; enforces
 * segregation of duties before returning true.
 */
export function useDecision() {
  const ctx = useDestination();
  return useCallback((p: {
    table: string; id: string; patch?: Record<string, unknown>;
    entity: string; entityId: string; destId?: string; destName?: string;
    decision: 'Approved' | 'Rejected' | 'Returned for Revision';
    previousStatus: string; newStatus: string; comments?: string; submittedBy?: string;
    apply: () => void;
  }): boolean => {
    if (!ctx.canDecide(p.submittedBy)) {
      ctx.toast('Segregation of duties: you cannot approve a record you created or own.');
      return false;
    }
    ctx.recordApproval({
      table: p.table, id: p.id, patch: p.patch,
      entity: p.entity, entityId: p.entityId, destId: p.destId, destName: p.destName,
      decision: p.decision, previousStatus: p.previousStatus, newStatus: p.newStatus, comments: p.comments,
      onSuccess: p.apply,
    });
    return true;
  }, [ctx]);
}

/** Reusable server-backed approval dialog used by the workflow modules. */
export function DecisionDialog({ title, description, previous, next, onClose, onDecision, warn }: {
  title: string; description: React.ReactNode; previous: string; next: string;
  onClose: () => void; onDecision: (decision: 'Approved' | 'Rejected' | 'Returned for Revision', comments: string) => void;
  warn?: string;
}) {
  const [comments, setComments] = useState('');
  return (
    <Modal title={title} onClose={onClose}
      footer={<>
        <button className="btn-cancel" onClick={onClose}>Cancel</button>
        <button className="btn-sm" onClick={() => onDecision('Returned for Revision', comments)}>Return</button>
        <button className="btn-sm" style={{ color: 'var(--fac-danger)' }} onClick={() => onDecision('Rejected', comments)}>Reject</button>
        <button className="btn-submit" onClick={() => onDecision('Approved', comments)}>Approve → {next}</button>
      </>}>
      <div style={{ fontSize: 12, marginBottom: 8 }}>{description}</div>
      <div style={{ fontSize: 12, marginBottom: 8 }}>Status: <strong>{previous}</strong> → <strong>{next}</strong></div>
      {warn && <div className="badge badge-gold" style={{ display: 'block', padding: 6, marginBottom: 8 }}>{warn}</div>}
      <div className="form-group">
        <label className="form-label">Decision comments</label>
        <textarea className="form-input" style={{ width: '100%', minHeight: 60 }} value={comments} onChange={e => setComments(e.target.value)} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Decisions are written to the immutable approval trail and audit log. You cannot approve a record you created.</div>
    </Modal>
  );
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

export function printReport(title: string, bodyHtml: string): void {
  try {
    const w = window.open('', '_blank', 'width=900,height=700');
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>${title}</title><style>
      body{font-family:Segoe UI,Arial,sans-serif;padding:28px;color:#2e2818;font-size:12px}
      h1{font-size:20px;margin:0 0 4px} h2{font-size:14px;margin:16px 0 6px;border-bottom:1px solid #c8d6df;padding-bottom:3px}
      table{width:100%;border-collapse:collapse;margin-top:6px} th,td{border:1px solid #c8d6df;padding:5px 7px;text-align:left;font-size:12px}
      th{background:#f6f4ef} .muted{color:#5F5B50} .right{text-align:right}
      .badge{padding:2px 6px;border-radius:8px;background:#e0e9ef;font-size:12px}
    </style></head><body>${bodyHtml}<p class="muted" style="margin-top:24px">Generated ${new Date().toLocaleString()} — Destination Administration ERP</p></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  } catch { /* printing unavailable */ }
}

/** Append-only approval row id helper. */
export const approvalId = () => `DAP-${uid()}`;

/** Safety verification is required when a linked request flags a safety impact. */
export function safetyRequiredFor(wo: WorkOrder, requests: MaintenanceRequest[]): boolean {
  const req = requests.find(r => r.id === wo.requestId);
  if (!req) return true;
  return ['High', 'Severe', 'Medium'].includes(req.safetyImpact) || req.priority === 'Critical';
}
