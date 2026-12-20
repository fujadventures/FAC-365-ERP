/*
 * Marketing module — shared infrastructure: icon set, server-persisted dataset
 * hook, shared mutations, UI atoms and the module context object.
 */
import React, { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { Modal } from '@/components/ui/Modal';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import {
  CampaignRec, SocialPostRec, MktRequestRec, MktExpenseRec, MktBudgetRec,
  MediaItem, MktVendorRec, MktApprovalRec, MktActivityRec, HistoryEntry,
  MktSettings, DEFAULT_SETTINGS, uid, today, nowStr, statusColor,
} from '@/data/marketing-entities';
import { apiFetch } from '@/lib/api-client';
import { DashboardMetric, DashboardPanel, DashboardMetricIcon } from "@/components/ui/DashboardPrimitives";


export type View =
  | 'dashboard' | 'campaigns' | 'social' | 'calendar' | 'requests' | 'gallery'
  | 'budget' | 'expenses' | 'approvals' | 'reports' | 'vendors' | 'settings';

/* ─── Icons (Lucide-style 16px, module sub-sidebar) ─── */
const I = (paths: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">${paths}</svg>`;

export const ICONS = {
  dashboard: I('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
  target: I('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  share: I('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.5M8.2 13.2l7.6 4.5"/>'),
  calendar: I('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 9h18"/><rect x="8" y="13" width="3" height="3"/>'),
  clipboard: I('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 2h6v4H9z"/><path d="M9 11h6M9 15h4"/>'),
  images: I('<rect x="3" y="6" width="15" height="13" rx="2"/><path d="M7 6V4h14v13h-2"/><circle cx="8" cy="11" r="1.5"/><path d="M3 16l4-3 3 2 4-4 4 5"/>'),
  wallet: I('<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="15" r="1"/>'),
  receipt: I('<path d="M5 3h14v18l-2-1.5L15 21l-2-1.5L11 21l-2-1.5L7 21l-2-1.5z"/><path d="M9 8h6M9 12h6"/>'),
  check: I('<circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 5-5.5"/>'),
  chart: I('<path d="M3 21h18"/><rect x="5" y="12" width="3" height="7"/><rect x="10.5" y="8" width="3" height="11"/><rect x="16" y="4" width="3" height="15"/>'),
  building: I('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/><path d="M10 21v-3h4v3"/>'),
  settings: I('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>'),
  user: I('<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c1.2-3.4 3.9-5.2 7.2-5.2s6 1.8 7.2 5.2"/>'),
  layers: I('<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>'),
  signal: I('<circle cx="12" cy="12" r="2"/><path d="M8 8a5.6 5.6 0 000 8M16 8a5.6 5.6 0 010 8M5 5a9.9 9.9 0 000 14M19 5a9.9 9.9 0 010 14"/>'),
};

export const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Marketing Dashboard', icon: ICONS.dashboard },
  { id: 'campaigns', label: 'Campaigns', icon: ICONS.target },
  { id: 'social', label: 'Social Media', icon: ICONS.share },
  { id: 'calendar', label: 'Content Calendar', icon: ICONS.calendar },
  { id: 'requests', label: 'Marketing Requests', icon: ICONS.clipboard },
  { id: 'gallery', label: 'Gallery & Media', icon: ICONS.images },
  { id: 'budget', label: 'Marketing Budget', icon: ICONS.wallet },
  { id: 'expenses', label: 'Marketing Expenses', icon: ICONS.receipt },
  { id: 'approvals', label: 'Approvals', icon: ICONS.check },
  { id: 'reports', label: 'Reports & Analytics', icon: ICONS.chart },
  { id: 'vendors', label: 'Vendors', icon: ICONS.building },
  { id: 'settings', label: 'Settings', icon: ICONS.settings },
];

/* Views grouped under one sidebar entry become tabs above the content. */
export const VIEW_GROUPS: { parent: View; tabs: { id: View; label: string }[] }[] = [
  { parent: 'social', tabs: [{ id: 'social', label: 'Social Media' }, { id: 'gallery', label: 'Gallery & Media' }, { id: 'calendar', label: 'Content Calendar' }] },
  { parent: 'budget', tabs: [{ id: 'budget', label: 'Budget' }, { id: 'expenses', label: 'Expenses' }, { id: 'vendors', label: 'Vendors' }] },
];

export const GROUPED_VIEW_PARENT: Partial<Record<View, View>> = Object.fromEntries(
  VIEW_GROUPS.flatMap(g => g.tabs.map(t => [t.id, g.parent])),
) as Partial<Record<View, View>>;

/* ─── Server persistence ─── */

/* Rows pulled from the server may carry JSON-text columns; rehydrate any.
   List-typed columns occasionally arrive as an empty object when the source
   JSON is '{}' — coerce them back to arrays so views can map over them. */
const LIST_FIELDS = ['channels', 'team', 'targets', 'attachments', 'history', 'tags'];
export function decodeRows<T extends { id: string }>(rows: Record<string, unknown>[]): T[] {
  return rows.map(r => {
    const out: Record<string, unknown> = {};
    Object.entries(r).forEach(([k, v]) => {
      if (typeof v === 'string' && (v.startsWith('[') || v.startsWith('{'))) {
        try { out[k] = JSON.parse(v); } catch { out[k] = v; }
      } else out[k] = v;
    });
    LIST_FIELDS.forEach(f => {
      if (!(f in out)) return;
      const v = out[f];
      const arr: unknown[] = Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : v === null || v === undefined || v === '' ? [] : [v];
      // Legacy caches may hold [{}] or [{...}] for list columns; keep only primitives.
      out[f] = arr.flatMap(x => (x && typeof x === 'object' ? Object.values(x as object) : [x])).filter(x => x !== null && x !== undefined && x !== '');
    });
    return out as unknown as T;
  });
}

/**
 * A dataset persisted to the server store (/api/data) and mirrored to
 * localStorage, following the ERP dataset-bridge pattern (tables hydrate on
 * mount, every change is mirrored up).
 */
export function useDataset<T extends { id: string }>(table: string, lsKey: string, initial: T[]) {
  const [rows, setRows] = useState<T[]>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      const s = localStorage.getItem(lsKey);
      if (!s) return initial;
      const cached = JSON.parse(s);
      return Array.isArray(cached) ? decodeRows<T>(cached as Record<string, unknown>[]) : initial;
    } catch { return initial; }
  });
  const [hydrated, setHydrated] = useState(false);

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
          if (Array.isArray(d) && d.length) {
            const parsed = decodeRows<T>(d as Record<string, unknown>[]);
            setRows(parsed);
            try { localStorage.setItem(lsKey, JSON.stringify(parsed)); } catch { /* ignore */ }
          }
          setHydrated(true);
        })
        .catch(() => setHydrated(true));
    };
    load();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try { localStorage.setItem(lsKey, JSON.stringify(rows)); } catch { /* ignore */ }
    }
    if (!hydrated) return;
    rows.forEach(row => {
      apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table, data: row as unknown as Record<string, unknown> }) }).catch(() => { /* offline → local cache */ });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, hydrated, table]);

  return { rows, setRows, hydrated };
}

/** Single settings record persisted as { id: 'default', data: {...} }. */
export function useSettings() {
  const [settings, setSettings] = useState<MktSettings>(() => {
    if (typeof window === 'undefined') return DEFAULT_SETTINGS;
    try {
      const s = localStorage.getItem('mkt_data_mkt_settings');
      if (s) { const arr = JSON.parse(s); const d = arr?.[0]?.data; if (d) return { ...DEFAULT_SETTINGS, ...d }; }
    } catch { /* ignore */ }
    return DEFAULT_SETTINGS;
  });
  const [saved, setSaved] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiFetch('/api/data?table=marketing_settings')
      .then(r => {
        if (!r.ok) return null;
        return r.json().then((d: unknown) => {
          if (cancelled) return;
          const rec = Array.isArray(d) ? (d[0] as { data?: MktSettings } | undefined) : undefined;
          if (rec?.data) { setSettings({ ...DEFAULT_SETTINGS, ...rec.data }); }
        });
      })
      .catch(() => { /* fall back to local */ });
    return () => { cancelled = true; };
  }, []);

  const saveSettings = (s: MktSettings) => {
    setSettings(s);
    setSaved(true);
    try { localStorage.setItem('mkt_data_mkt_settings', JSON.stringify([{ id: 'default', data: s }])); } catch { /* ignore */ }
    apiFetch('/api/data', { method: 'POST', body: JSON.stringify({ table: 'marketing_settings', data: { id: 'default', data: s } }) }).catch(() => { /* offline */ });
  };

  return { settings, saveSettings, saved };
}

/* ─── History / activity / approval helpers ─── */
export const touch = (user: string, action: string, details?: string): HistoryEntry => ({ time: nowStr(), user, action, details });

/* ─── Module context handed to every view ─── */
export interface Intent { view: View; action: 'create' | 'upload' | 'schedule' | ''; filters: Record<string, string>; nonce: number; }

export interface Ctx {
  campaigns: CampaignRec[]; setCampaigns: React.Dispatch<React.SetStateAction<CampaignRec[]>>;
  posts: SocialPostRec[]; setPosts: React.Dispatch<React.SetStateAction<SocialPostRec[]>>;
  requests: MktRequestRec[]; setRequests: React.Dispatch<React.SetStateAction<MktRequestRec[]>>;
  expenses: MktExpenseRec[]; setExpenses: React.Dispatch<React.SetStateAction<MktExpenseRec[]>>;
  budgets: MktBudgetRec[]; setBudgets: React.Dispatch<React.SetStateAction<MktBudgetRec[]>>;
  media: MediaItem[]; setMedia: React.Dispatch<React.SetStateAction<MediaItem[]>>;
  vendors: MktVendorRec[]; setVendors: React.Dispatch<React.SetStateAction<MktVendorRec[]>>;
  approvalsLog: MktApprovalRec[]; setApprovals: React.Dispatch<React.SetStateAction<MktApprovalRec[]>>;
  activity: MktActivityRec[]; setActivity: React.Dispatch<React.SetStateAction<MktActivityRec[]>>;
  settings: MktSettings; saveSettings: (s: MktSettings) => void;
  me: string; userName: string; canApprove: boolean;
  notify: (user: string, msg: string, refId?: string) => void;
  addActivity: (refType: string, refId: string, action: string, details?: string) => void;
  addApproval: (a: Omit<MktApprovalRec, 'id'>) => void;
  toast: (msg: string) => void;
  intent: Intent; go: (view: View, filters?: Record<string, string>, action?: Intent['action']) => void;
}

/* ─── Shared UI atoms ─── */
export const selStyle: React.CSSProperties = {
  height: 38, padding: '0 14px', borderRadius: 999, border: '1px solid var(--border)',
  fontSize: 12, fontWeight: 600, color: 'var(--text-main)', background: 'var(--card)',
  cursor: 'pointer', outline: 'none', fontFamily: 'inherit',
};
export const inputStyle: React.CSSProperties = {
  ...selStyle, fontWeight: 500,
};
export const kpiStyle: React.CSSProperties = {
  background: '#fff', borderRadius: 10, border: '1px solid #E6ECEF',
  boxShadow: '0 1px 2px rgba(2,44,64,0.04)', padding: '12px 14px', textAlign: 'left' as const,
};

export function Kpi({ label, value, icon, color = '#005172', onClick, sub }: {
  label: string; value: string | number; icon?: string; color?: string; onClick?: () => void; sub?: string;
}) {
  return (
    <DashboardMetric className="kpi-card" onClick={onClick} role={onClick ? 'button' : undefined}
      style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}`, ...kpiStyle }}>
      <div data-metric-top>
        {icon ? <span data-metric-icon dangerouslySetInnerHTML={{ __html: icon }} /> : <span data-metric-icon><DashboardMetricIcon label={label}/></span>}
      </div>
      <div data-metric-value>{value}</div>
      <div data-metric-label style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)', marginTop: 3 }}>{label}</div>
      {sub && <div data-metric-caption style={{ fontSize: 12, color: '#5F5C53', marginTop: 2 }}>{sub}</div>}
    </DashboardMetric>
  );
}

export function Panel({ title, children, extra, style }: { title: string; children: React.ReactNode; extra?: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <DashboardPanel style={{ background: '#fff', borderRadius: 10, border: '1px solid #E6ECEF', boxShadow: '0 1px 2px rgba(2,44,64,0.04)', padding: 14, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)' }}>{title}</div>
        {extra}
      </div>
      {children}
    </DashboardPanel>
  );
}

export function Empty({ text = 'No records found' }: { text?: string }) {
  return (
    <div style={{ padding: '18px 0', textAlign: 'center', color: '#5F5C53', fontSize: 12 }}>
      <svg viewBox="0 0 48 48" width="30" height="30" fill="none" stroke="#C8D6DF" style={{ marginBottom: 6 }}>
        <rect x="10" y="8" width="28" height="32" rx="3" /><path d="M17 18h14M17 24h14M17 30h8" />
      </svg>
      <div>{text}</div>
    </div>
  );
}

/** Horizontal bar list used by every dashboard chart. Rows are drill-down links. */
export function MiniBar({ rows, onClick, color = '#005172', format }: {
  rows: { label: string; value: number }[]; onClick?: (label: string) => void; color?: string; format?: (v: number) => string;
}) {
  if (!rows.length) return <Empty text="No data for the selected period" />;
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {rows.map(r => (
        <div key={r.label} onClick={() => onClick?.(r.label)} role={onClick ? 'button' : undefined}
          style={{ cursor: onClick ? 'pointer' : 'default', opacity: r.value ? 1 : 0.45 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
            <span style={{ color: 'var(--fac-text-sub)', fontWeight: 600 }}>{r.label}</span>
            <span style={{ fontWeight: 700, color: 'var(--fac-text)' }}>{format ? format(r.value) : r.value.toLocaleString()}</span>
          </div>
          <div style={{ height: 8, background: '#EEECE3', borderRadius: 6, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.round((r.value / max) * 100)}%`, background: color, borderRadius: 6, transition: 'width .3s', minWidth: r.value ? 3 : 0 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Simple grouped vertical bars (budget vs actual by month). */
export function MonthlyBars({ data, height = 130 }: { data: { m: string; plan: number; actual: number }[]; height?: number }) {
  const max = Math.max(1, ...data.map(d => Math.max(d.plan, d.actual)));
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height, paddingLeft: 2 }}>
        {data.map(d => (
          <div key={d.m} style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 2, height: '100%', title: `${d.m}: plan ${d.plan.toLocaleString()}, actual ${d.actual.toLocaleString()}` } as React.CSSProperties}>
            <div style={{ flex: 1, background: '#B8AD72', borderRadius: '3px 3px 0 0', height: `${(d.plan / max) * 100}%`, minHeight: d.plan ? 2 : 0 }} />
            <div style={{ flex: 1, background: 'var(--fac-primary)', borderRadius: '3px 3px 0 0', height: `${(d.actual / max) * 100}%`, minHeight: d.actual ? 2 : 0 }} />
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
        {data.map(d => <div key={d.m} style={{ flex: 1, fontSize: 12, textAlign: 'center', color: '#5F5C53' }}>{d.m}</div>)}
      </div>
      <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 12, color: 'var(--fac-text-sub)' }}>
        <span><span style={{ display: 'inline-block', width: 8, height: 8, background: '#B8AD72', borderRadius: 2, marginRight: 4 }} />Planned / Approved</span>
        <span><span style={{ display: 'inline-block', width: 8, height: 8, background: 'var(--fac-primary)', borderRadius: 2, marginRight: 4 }} />Actual Spending</span>
      </div>
    </div>
  );
}

export function StatusChip({ status }: { status: string }) {
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 700,
      background: `${statusColor(status)}14`, color: statusColor(status), border: `1px solid ${statusColor(status)}33`, whiteSpace: 'nowrap',
    }}>{status}</span>
  );
}

/** Mandatory-reason prompt for reject / return / cancel decisions. */
export function ReasonPrompt({ open, title, onClose, onConfirm, placeholder = 'Reason is required…' }: {
  open: boolean; title: string; onClose: () => void; onConfirm: (reason: string) => void; placeholder?: string;
}) {
  const [reason, setReason] = useState('');
  useEffect(() => { if (open) setReason(''); }, [open]);
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm" footer={
      <>
        <button className="btn-outline btn-sm" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn-sm" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())} title={!reason.trim() ? 'Reason is required' : undefined} style={!reason.trim() ? { opacity: 0.5 } : undefined}>Confirm</button>
      </>
    }>
      <p style={{ fontSize: 12, color: 'var(--fac-text-sub)', margin: '0 0 8px' }}>State the reason clearly — it is recorded in the audit history and sent to the requester.</p>
      <textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} placeholder={placeholder}
        style={{ ...inputStyle, width: '100%', resize: 'vertical', minHeight: 70 }} />
    </Modal>
  );
}

export function AttachmentList({ files }: { files: Attachment[] }) {
  if (!files?.length) return <div style={{ fontSize: 12, color: '#5F5C53' }}>No attachments</div>;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {files.map((f, i) => (
        <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#EEECE3', border: '1px solid var(--fac-line)', borderRadius: 6, padding: '3px 8px', fontSize: 12, color: '#2B4452' }}>
          {f.name}
          {f.data && <a href={f.data} download={f.name} style={{ color: 'var(--fac-primary)', fontWeight: 700, textDecoration: 'none' }}>download</a>}
        </span>
      ))}
    </div>
  );
}

export function FileField({ files, setFiles }: { files: Attachment[]; setFiles: (f: Attachment[] | ((p: Attachment[]) => Attachment[])) => void }) {
  return <FileUpload files={files} setFiles={setFiles} />;
}

/* Next human-readable reference number from existing ids (MC-0001 …). */
export function nextId(ids: string[], prefix: string): string {
  const max = ids.reduce((m, id) => {
    const n = parseInt(String(id).split('-').pop() || '0', 10);
    return isNaN(n) ? m : Math.max(m, n);
  }, 0);
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

export function useUnsavedGuard(dirty: boolean, onConfirmLeave: () => void): { ask: () => void; modal: React.ReactNode } {
  const [open, setOpen] = useState(false);
  const askLeave = { open, setOpen };
  const modal = (
    <Modal open={open} onClose={() => askLeave.setOpen(false)} title="Unsaved changes" size="sm" footer={
      <>
        <button className="btn-outline btn-sm" onClick={() => askLeave.setOpen(false)}>Keep editing</button>
        <button className="btn-danger btn-sm" onClick={() => { askLeave.setOpen(false); onConfirmLeave(); }}>Discard changes</button>
      </>
    }>
      <p style={{ fontSize: 12, color: '#2B4452' }}>You have unsaved changes. Discard them?</p>
    </Modal>
  );
  return { ask: () => { if (dirty) askLeave.setOpen(true); else onConfirmLeave(); }, modal };
}

/* ─── Date-range filtering shared by the dashboard & reports ─── */
export function periodRange(period: string, from?: string, to?: string): { start: string; end: string } {
  const d = new Date();
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  switch (period) {
    case 'Today': return { start: iso(d), end: iso(d) };
    case 'This Week': {
      const s = new Date(d); s.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return { start: iso(s), end: iso(d) };
    }
    case 'This Month': return { start: iso(new Date(d.getFullYear(), d.getMonth(), 1)), end: iso(d) };
    case 'This Quarter': {
      const q = Math.floor(d.getMonth() / 3) * 3;
      return { start: iso(new Date(d.getFullYear(), q, 1)), end: iso(d) };
    }
    case 'This Year': return { start: `${d.getFullYear()}-01-01`, end: iso(d) };
    case 'Custom': return { start: from || '1900-01-01', end: to || '2999-12-31' };
    default: return { start: '1900-01-01', end: '2999-12-31' };
  }
}

export const inRange = (date: string, range: { start: string; end: string }) =>
  !!date && date >= range.start && date <= range.end;

/* Employee picker source (names only) */
import { EMPLOYEES } from '@/data/employees';
import { USERS } from '@/data/users';

export const EMPLOYEE_NAMES: string[] = EMPLOYEES.map(e => e.name);

/** Usernames holding approving roles (approvals are routed to these). */
export const APPROVER_USERNAMES: string[] = USERS
  .filter(u => u.role === 'Super Admin' || u.role === 'admin' || u.role === 'Manager')
  .map(u => u.username);

export const APPROVERS_FALLBACK = ['Super Admin', 'Manager'];

export { Modal, uid, today, nowStr, statusColor };
