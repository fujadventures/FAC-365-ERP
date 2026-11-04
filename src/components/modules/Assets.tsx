'use client';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { USERS } from '@/data/users';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { Button } from '@/components/ui/Button';
import { Plus, ClipboardList, LayoutGrid, ShieldCheck } from 'lucide-react';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import {
  INITIAL_ASSETS, INITIAL_INVENTORY_TRANSACTIONS,
  INITIAL_ASSET_REQUESTS, INITIAL_ASSET_HISTORY,
  INITIAL_ASSET_INSPECTIONS, SUPPLIERS, ASSET_CATS,
} from '@/data/assets';
import { ASSET_LOCS } from '@/data/constants';
import type {
  Asset, InventoryTransaction, AssetRequest,
  AssetInspection, AssetHistoryEntry,
} from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import QRCodeImage from '@/components/ui/QRCodeImage';
import { getAssetQRUrl, generateQRDataURL } from '@/lib/qr';
import { sanitizeRichHtml } from '@/lib/crypto';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";


type View = 'dashboard' | 'assets' | 'requests' | 'adventure' | 'adv-equip' | 'inspections' | 'history' | 'calendar' | 'advanced' | 'my-budget' | 'work-orders' | 'warranties' | 'vendors' | 'tags' | 'work-orders-list' | 'warranties-list' | 'vendors-list' | 'tags-list';

/* Task-based navigation: 6 entries. Related screens live in tabs. */
const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard',   label: 'Dashboard',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>' },
  { id: 'assets',      label: 'All Assets',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 6.5 10 3l7 3.5v7L10 17l-7-3.5z"/><path d="M10 10 3 6.5"/><path d="M10 10l7-3.5"/><path d="M10 10v7"/></svg>' },
  { id: 'requests',    label: 'Requests',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M6 9h8"/><path d="M6 12h6"/><path d="M6 15h4"/></svg>' },
  { id: 'adventure',   label: 'Adventure Gear',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M10 2 3 5v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V5l-7-3z"/><path d="m7 10 2 2 4-4"/></svg>' },
  { id: 'adv-equip',   label: 'Adventure Equipment',   icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M14.5 2 8.5 8a4.5 4.5 0 1 0 3 3l6-6a2 2 0 0 0-3-3z"/><path d="M6.5 8.5 7 8"/></svg>' },
  { id: 'inspections', label: 'Inspections',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="2" width="14" height="16" rx="2"/><path d="M7 2v3h6V2"/><path d="m7 10 2 2 4-4"/></svg>' },
  { id: 'history',     label: 'History',               icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="8"/><path d="M10 6v4l3 2"/></svg>' },
  { id: 'calendar',    label: 'Calendar',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/></svg>' },
  { id: 'advanced',    label: 'Advanced',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="3"/><path d="M10 1.5v2"/><path d="M10 16.5v2"/><path d="M4.3 4.3l1.4 1.4"/><path d="M14.3 14.3l1.4 1.4"/><path d="M1.5 10h2"/><path d="M16.5 10h2"/><path d="M4.3 15.7l1.4-1.4"/><path d="M14.3 5.7l1.4-1.4"/></svg>' },
  { id: 'my-budget',   label: 'My Budget',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>' },
  { id: 'work-orders', label: 'Work Orders',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"/></svg>' },
  { id: 'warranties',  label: 'Warranties',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>' },
  { id: 'vendors',     label: 'Vendors',               icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M20 7l-8-4-8 4m16 0l-8 4-8-4M3 4v10l8 5 8-5V4l-8 5-8-5z"/></svg>' },
  { id: 'tags',        label: 'Tags',                  icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 3h10a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M9 3v14M11 3v14"/></svg>' },
];

/* Screens grouped as tabs inside one sidebar entry. */
const VIEW_TABS: Partial<Record<View, { id: View; label: string }[]>> = {
  dashboard: [{ id: 'dashboard', label: 'Overview' }, { id: 'calendar', label: 'Calendar' }],
  assets: [{ id: 'assets', label: 'All Assets' }, { id: 'adv-equip', label: 'Adventure Equipment' }, { id: 'adventure', label: 'Adventure Gear' }],
  inspections: [{ id: 'inspections', label: 'Inspections' }, { id: 'history', label: 'History' }],
  'work-orders': [{ id: 'work-orders', label: 'Work Orders' }, { id: 'warranties', label: 'Warranties' }, { id: 'vendors', label: 'Vendors' }, { id: 'tags', label: 'Tags' }],
};

const VIEW_PARENT: Partial<Record<View, View>> = {
  calendar: 'dashboard', adventure: 'assets', 'adv-equip': 'assets',
  history: 'inspections',
  warranties: 'work-orders', vendors: 'work-orders', tags: 'work-orders',
};

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = {
  ASSETS: 'ast_assets', TRANSACTIONS: 'ast_transactions', REQUESTS: 'ast_requests',
  HISTORY: 'ast_history', INSPECTIONS: 'ast_inspections',
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const formatCurrency = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Active: 'badge-green', Available: 'badge-green', 'In Maintenance': 'badge-gold',
    Retired: 'badge-gray', Lost: 'badge-red', 'On Loan': 'badge-blue',
    Excellent: 'badge-green', Good: 'badge-blue', Fair: 'badge-gold', Poor: 'badge-orange', Damaged: 'badge-red',
    REQ_SUB: 'badge-blue', PEND_DEPT: 'badge-gold', DEPT_REJ: 'badge-red',
    PEND_FINAL: 'badge-gold', APPROVED: 'badge-green', FINAL_REJ: 'badge-red',
    ISSUED: 'badge-blue', RETURNED: 'badge-gray',
    Pass: 'badge-green', Fail: 'badge-red', 'Requires Repair': 'badge-gold',
    Valid: 'badge-green', Expired: 'badge-red',
    Low: 'badge-gray', Medium: 'badge-blue', High: 'badge-gold', Urgent: 'badge-red',
    'Needs Repair': 'badge-gold', Worn: 'badge-gold',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
};

const conditionColor = (c: string) =>
  c === 'Excellent' ? '#2E6B4F' : c === 'Good' ? '#005172' : c === 'Fair' ? '#C46A35' : c === 'Poor' || c === 'Worn' ? '#A32A22' : '#A32A22';

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; }
      h1 { font-size: 22px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th { background: #005172; color: #fff; padding: 8px 10px; text-align: left; }
      td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
      tr:nth-child(even) td { background: #f8fafc; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; }
      .badge-green { background: #dcfce7; color: #166534; }
      .badge-red { background: #fee2e2; color: #A32A22; }
      .badge-gold { background: #fef3c7; color: #92400e; }
      .badge-blue { background: #dbeafe; color: #1e40af; }
      .badge-gray { background: #f1f5f9; color: #475569; }
      @media print { body { padding: 20px; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="meta">${title} · ${now()}</div></div>
    ${sanitizeRichHtml(bodyHtml)}
    <script>window.print()</script></body></html>`);
  w.document.close();
};

const DEPTS = ['IT', 'Rangers', 'Finance', 'Marketing', 'Management', 'Admin', 'Medical', 'Training', 'Projects', 'Strategy', 'Exploration', 'Destination', 'Support'];
const LOCATIONS = ['IT Lab', 'Vehicle Bay', 'Climbing Gear Room', 'Store Room A', 'Camping Store', 'First Aid Station', 'Admin Office', 'Training Centre', 'Water Sports Shed', 'Workshop'];
const STATUSES = ['Active', 'Available', 'In Maintenance', 'On Loan', 'Retired', 'Lost'];
const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Poor', 'Damaged'];
const UNITS = ['unit', 'set', 'pack', 'system', 'pair', 'box', 'roll'];
/* Adventure gear categories (mirrors the Adventure Equipment module CAT_MAP).
   Rows display the short name by stripping the 'Adventure - ' prefix. */
const adventureCats: string[] = [
  'Adventure - Climbing',
  'Adventure - Trekking & Outdoor',
  'Adventure - Safety',
  'Adventure - Communication & Tracking',
  'Adventure - Support',
];

export default function Assets() {
  const { currentUser, employees, addNotification, activeModule } = useERP();

  const [view, setView] = useState<View>('dashboard');
  const [assets, setAssets] = useState<Asset[]>(INITIAL_ASSETS);
  const [transactions, setTransactions] = useState<InventoryTransaction[]>(() => loadPersisted(LS.TRANSACTIONS, INITIAL_INVENTORY_TRANSACTIONS));
  const [requests, setRequests] = useState<AssetRequest[]>(() => {
    const saved = loadPersisted<AssetRequest[]>(LS.REQUESTS, INITIAL_ASSET_REQUESTS);
    if (saved && saved.length > 0 && !saved[0].status.startsWith('REQ_') && !saved[0].status.startsWith('PEND_') && !saved[0].status.startsWith('DEPT_') && !saved[0].status.startsWith('FINAL_')) {
      savePersisted(LS.REQUESTS, INITIAL_ASSET_REQUESTS);
      return INITIAL_ASSET_REQUESTS;
    }
    return saved || INITIAL_ASSET_REQUESTS;
  });
  const [history, setHistory] = useState<AssetHistoryEntry[]>(() => loadPersisted(LS.HISTORY, INITIAL_ASSET_HISTORY));
  const [inspections, setInspections] = useState<AssetInspection[]>(() => loadPersisted(LS.INSPECTIONS, INITIAL_ASSET_INSPECTIONS));

  useEffect(() => { savePersisted(LS.ASSETS, assets); }, [assets]);
  useEffect(() => { savePersisted(LS.TRANSACTIONS, transactions); }, [transactions]);
  useEffect(() => { savePersisted(LS.REQUESTS, requests); }, [requests]);
  useEffect(() => { savePersisted(LS.HISTORY, history); }, [history]);
  useEffect(() => { savePersisted(LS.INSPECTIONS, inspections); }, [inspections]);

  /* ══ Unified register cutover: the server register is the source of truth ══
   * On mount the module hydrates from the central server register (assets,
   * history, inspections, inventory movements). Records that exist only in
   * this browser are merged in and pushed up, so nothing is lost. After
   * hydration every local change is synced to the server automatically and
   * localStorage becomes a mirror/offline cache. */
  const serverReadyRef = useRef(false);
  const assetSnapRef = useRef<Map<string, string>>(new Map());
  const seenRef = useRef<{ history: Set<string>; inspections: Set<string>; transactions: Set<string> }>({
    history: new Set(), inspections: new Set(), transactions: new Set(),
  });
  const [serverRegister, setServerRegister] = useState<{
    hydrating: boolean; synced: boolean; message: string;
  }>({ hydrating: false, synced: false, message: '' });

  const nstr = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
  const nnum = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

  const normalizeAsset = useCallback((r: Record<string, unknown>): Asset => {
    let files: Asset['files'] = [];
    if (Array.isArray(r.files)) files = r.files as NonNullable<Asset['files']>;
    else if (typeof r.files === 'string' && r.files) { try { files = JSON.parse(r.files) as NonNullable<Asset['files']>; } catch { files = []; } }
    return {
      ...(r as unknown as Asset),
      id: nstr(r.id), name: nstr(r.name), cat: nstr(r.cat), subcat: nstr(r.subcat),
      dept: nstr(r.dept), location: nstr(r.location), status: nstr(r.status), condition: nstr(r.condition),
      value: nnum(r.value), purchaseDate: nstr(r.purchaseDate), purchaseCost: nnum(r.purchaseCost),
      supplier: nstr(r.supplier), warranty: nstr(r.warranty), assignedTo: nstr(r.assignedTo),
      assignedEmp: nstr(r.assignedEmp), qty: nnum(r.qty), unit: nstr(r.unit),
      minStock: nnum(r.minStock), lastMaint: nstr(r.lastMaint), nextMaint: nstr(r.nextMaint),
      maintInterval: nnum(r.maintInterval), notes: nstr(r.notes), image: nstr(r.image),
      qrData: nstr(r.qrData), usageCount: nnum(r.usageCount), lastInspected: nstr(r.lastInspected),
      safetyExpiry: nstr(r.safetyExpiry), safetyCertStatus: nstr(r.safetyCertStatus),
      files,
    };
  }, []);

  const hydrateRegister = useCallback(async (localAssets: Asset[], localHistory: AssetHistoryEntry[], localInspections: AssetInspection[], localTx: InventoryTransaction[], force = false) => {
    if (serverReadyRef.current && !force) return;
    setServerRegister({ hydrating: true, synced: false, message: '' });
    try {
      const paged = async <T,>(base: string): Promise<T[]> => {
        const out: T[] = [];
        for (let page = 1; page <= 40; page++) {
          const r = await apiJson<{ items: T[]; total: number }>(`${base}${base.includes('?') ? '&' : '?'}page=${page}&pageSize=200`);
          out.push(...(r?.items || []));
          if (!r || (r.items || []).length === 0 || out.length >= (r.total || 0)) break;
        }
        return out;
      };

      let [srvAssets, srvHist, srvInsp, srvTx] = await Promise.all([
        paged<Record<string, unknown>>('/api/assets/register'),
        paged<Record<string, unknown>>('/api/assets/register?include=history'),
        paged<Record<string, unknown>>('/api/assets/register?include=inspections'),
        paged<Record<string, unknown>>('/api/assets/register?include=transactions'),
      ]);

      /* Fresh server: seed once from this browser's register in a single call. */
      if ((srvAssets.length === 0 && localAssets.length > 0) || force) {
        await apiJson('/api/assets/register', {
          method: 'POST',
          body: JSON.stringify({ action: 'migrate', items: localAssets, history: localHistory, inspections: localInspections, transactions: localTx }),
        });
        [srvAssets, srvHist, srvInsp, srvTx] = await Promise.all([
          paged<Record<string, unknown>>('/api/assets/register'),
          paged<Record<string, unknown>>('/api/assets/register?include=history'),
          paged<Record<string, unknown>>('/api/assets/register?include=inspections'),
          paged<Record<string, unknown>>('/api/assets/register?include=transactions'),
        ]);
      }

      /* Union merge, server-authoritative: keep any asset/entry that exists
       * only here so offline browsers never lose data, then let the sync
       * watchers push the extras up. */
      const mergedAssets: Asset[] = [
        ...srvAssets.map(normalizeAsset),
        ...localAssets.filter(l => !srvAssets.some(s => nstr(s.id) === l.id)),
      ];
      const mergedHistory: AssetHistoryEntry[] = [
        ...srvHist.map(h => ({ ...(h as unknown as AssetHistoryEntry), id: nstr(h.id), assetId: nstr(h.assetId), assetName: nstr(h.assetName), action: nstr(h.action), user: nstr(h.user), date: nstr(h.date), details: nstr(h.details) })),
        ...localHistory.filter(l => !srvHist.some(s => nstr(s.id) === l.id)),
      ];
      const srvInspShaped = srvInsp.map(i => ({ ...(i as unknown as AssetInspection), id: nstr(i.id), assetId: nstr(i.assetId), assetName: nstr(i.assetName), inspector: nstr(i.inspector), date: nstr(i.date), condition: nstr(i.condition), findings: nstr(i.findings), action: nstr(i.action), nextInspection: nstr(i.nextInspection), status: nstr(i.status) })) as AssetInspection[];
      const srvTxShaped = srvTx.map(r => (r as unknown as Record<string, unknown>)) as Record<string, unknown>[];
      const mergedInspections: AssetInspection[] = [
        ...srvInspShaped,
        ...localInspections.filter(l => !srvInsp.some(s => nstr(s.id) === l.id)),
      ];
      const mergedTx: InventoryTransaction[] = [...srvTxShaped, ...localTx.filter(l => !srvTx.some(s => nstr(s.id) === l.id))].map(t => {
        const r = t as unknown as Record<string, unknown>;
        return {
          ...(r as unknown as InventoryTransaction),
          id: nstr(r.id), assetId: nstr(r.assetId), type: nstr(r.type), qty: nnum(r.qty),
          from: nstr(r.from) || nstr(r.fromLoc), to: nstr(r.to) || nstr(r.toLoc),
          by: nstr(r.by) || nstr(r.byPerson), date: nstr(r.date), notes: nstr(r.notes),
        };
      });

      /* Seed the change-tracking refs BEFORE updating state so the sync
       * watchers below see the hydrated snapshot as already-synced. */
      assetSnapRef.current = new Map(mergedAssets.map(a => [a.id, JSON.stringify(a)]));
      seenRef.current = {
        history: new Set(mergedHistory.map(h => h.id)),
        inspections: new Set(mergedInspections.map(i => i.id)),
        transactions: new Set(mergedTx.map(t => t.id)),
      };
      serverReadyRef.current = true;

      setAssets(mergedAssets);
      setHistory(mergedHistory);
      setInspections(mergedInspections);
      setTransactions(mergedTx);

      const localOnly = mergedAssets.length - srvAssets.length;
      setServerRegister({
        hydrating: false, synced: true,
        message: `⇅ Server register active — ${mergedAssets.length} assets${localOnly > 0 ? ` (${localOnly} from this browser, syncing up)` : ''}`,
      });
    } catch {
      setServerRegister({
        hydrating: false, synced: false,
        message: '⚠ Server register unavailable — browser data is still active here.',
      });
    }
  }, [normalizeAsset]);

  useEffect(() => {
    hydrateRegister(
      loadPersisted<Asset[]>(LS.ASSETS, INITIAL_ASSETS),
      loadPersisted<AssetHistoryEntry[]>(LS.HISTORY, INITIAL_ASSET_HISTORY),
      loadPersisted<AssetInspection[]>(LS.INSPECTIONS, INITIAL_ASSET_INSPECTIONS),
      loadPersisted<InventoryTransaction[]>(LS.TRANSACTIONS, INITIAL_INVENTORY_TRANSACTIONS),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrateRegister]);

  /* Push asset edits/additions to the server (and soft-retire removals). */
  useEffect(() => {
    if (!serverReadyRef.current) return;
    const t = setTimeout(async () => {
      try {
        const snap = assetSnapRef.current;
        const changed: Asset[] = [];
        const liveIds = new Set<string>();
        for (const a of assets) {
          liveIds.add(a.id);
          const key = JSON.stringify(a);
          if (snap.get(a.id) !== key) { snap.set(a.id, key); changed.push(a); }
        }
        const removed = [...snap.keys()].filter(id => !liveIds.has(id));
        removed.forEach(id => snap.delete(id));
        for (const a of changed) {
          await apiJson('/api/assets/register', { method: 'POST', body: JSON.stringify({ action: 'save', asset: a }) });
        }
        for (const id of removed) {
          try { await apiJson(`/api/assets/register?id=${encodeURIComponent(id)}`, { method: 'DELETE' }); } catch { /* non-admin or offline */ }
        }
        if (changed.length) {
          setMigrateMsg(`⇅ ${changed.length} asset change${changed.length === 1 ? '' : 's'} synced to the server register`);
        }
      } catch { /* offline: the localStorage mirror keeps data; retried on the next change */ }
    }, 600);
    return () => clearTimeout(t);
  }, [assets]);

  /* Sync new history / inspection / movement entries (append-only). */
  useEffect(() => {
    if (!serverReadyRef.current) return;
    const fresh = history.filter(h => h.id && !seenRef.current.history.has(h.id));
    fresh.forEach(h => seenRef.current.history.add(h.id));
    if (fresh.length) {
      apiJson('/api/assets/register', { method: 'POST', body: JSON.stringify({ action: 'migrate', items: [], history: fresh }) }).catch(() => undefined);
    }
  }, [history]);
  useEffect(() => {
    if (!serverReadyRef.current) return;
    const fresh = inspections.filter(i => i.id && !seenRef.current.inspections.has(i.id));
    fresh.forEach(i => seenRef.current.inspections.add(i.id));
    if (fresh.length) {
      apiJson('/api/assets/register', { method: 'POST', body: JSON.stringify({ action: 'migrate', items: [], inspections: fresh }) }).catch(() => undefined);
    }
  }, [inspections]);
  useEffect(() => {
    if (!serverReadyRef.current) return;
    const fresh = transactions.filter(t => t.id && !seenRef.current.transactions.has(t.id));
    fresh.forEach(t => seenRef.current.transactions.add(t.id));
    if (fresh.length) {
      apiJson('/api/assets/register', { method: 'POST', body: JSON.stringify({ action: 'migrate', items: [], transactions: fresh }) }).catch(() => undefined);
    }
  }, [transactions]);

  const [showForm, setShowForm] = useState<'asset' | 'request' | 'inspection' | 'movement' | null>(null);
  const [migrating, setMigrating] = useState(false);
  const [migrateMsg, setMigrateMsg] = useState('');

  /** One-click migration of this browser's operational register into the
   *  central server register (assets + history + inspections + movements).
   *  Idempotent — safe to press again. */
  async function migrateToServer() {
    setMigrating(true); setMigrateMsg('');
    try {
      const res = await apiJson<{ success: boolean; saved: number; serverTotal: number; rejectedCount: number; historySaved: number; inspectionsSaved: number; inventorySaved: number; error?: string }>('/api/assets/register', {
        method: 'POST',
        body: JSON.stringify({ action: 'migrate', items: assets, history, inspections, transactions }),
      });
      if (res.error) setMigrateMsg(res.error);
      else setMigrateMsg(`Migrated: ${res.saved} assets · ${res.historySaved} history · ${res.inspectionsSaved} inspections · ${res.inventorySaved} movements → server register (total ${res.serverTotal}).${res.rejectedCount ? ` ${res.rejectedCount} skipped (missing id/name).` : ''}`);
    } catch (e) { setMigrateMsg((e as Error).message); } finally { setMigrating(false); }
  }
  const [editId, setEditId] = useState<string | null>(null);
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null);
  const [editingDetail, setEditingDetail] = useState(false);
  const [detailForm, setDetailForm] = useState<Asset | null>(null);
  const [catFilter, setCatFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [assetSearch, setAssetSearch] = useState('');
  const [sortCol, setSortCol] = useState<string>('id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [advSearch, setAdvSearch] = useState('');
  const [advSortCol, setAdvSortCol] = useState<string>('name');
  const [advSortDir, setAdvSortDir] = useState<'asc' | 'desc'>('asc');
  const [safetySearch, setSafetySearch] = useState('');
  const [safetySortCol, setSafetySortCol] = useState<string>('name');
  const [safetySortDir, setSafetySortDir] = useState<'asc' | 'desc'>('asc');
  const [showAdvCat, setShowAdvCat] = useState('');
  const [reqFilter, setReqFilter] = useState('all');
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 50;

  // Inspections state
  const [inspFilter, setInspFilter] = useState('all');
  const [inspSearch, setInspSearch] = useState('');
  const [inspSortCol, setInspSortCol] = useState<string>('date');
  const [inspSortDir, setInspSortDir] = useState<'asc' | 'desc'>('desc');
  const [inspPage, setInspPage] = useState(0);

  useEffect(() => {
    if (activeModule === 'adventure') setView('adv-equip');
    if (activeModule === 'work-orders') setView('work-orders');
    if (activeModule === 'calendar') setView('calendar');
    if (activeModule === 'warranties') setView('warranties');
    if (activeModule === 'vendors') setView('vendors');
    if (activeModule === 'tags') setView('tags');
    if (activeModule === 'asset-reports') setView('assets');
    if (activeModule === 'asset-settings') setView('assets');
    if (activeModule === 'asset-dashboard') setView('dashboard');
    if (activeModule === 'all-assets') setView('assets');
    if (activeModule === 'asset-categories') setView('assets');
    if (activeModule === 'asset-assignments') setView('assets');
    if (activeModule === 'maintenance') setView('assets');
  }, [activeModule]);

  /* Track QR scan / detail view for history */
  useEffect(() => {
    if (detailAsset) {
      const assetId = detailAsset.id;
      const key = 'ast_history';
      const logs = JSON.parse(localStorage.getItem(key) || '[]');
      const todayStr = today();
      const recentScan = logs.find((h: any) => h.assetId === assetId && h.date === todayStr && h.action === 'QR Scanned');
      if (!recentScan) {
        const entry: AssetHistoryEntry = { id: `AH-${Date.now()}`, assetId, assetName: detailAsset.name, action: 'QR Scanned', user: currentUser?.name || 'Unknown', date: todayStr, details: 'QR code scanned — Asset details viewed' };
        logs.unshift(entry);
        localStorage.setItem(key, JSON.stringify(logs.slice(0, 500)));
        setHistory(prev => [entry, ...prev]);
      }
    }
  }, [detailAsset]);

  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

  const STATUS_LABEL: Record<string, string> = {
    REQ_SUB: 'Submitted', PEND_DEPT: 'Pending Dept Head', DEPT_REJ: 'Rejected by Dept Head',
    PEND_FINAL: 'Pending Final Approval', APPROVED: 'Approved', FINAL_REJ: 'Rejected by Final Mgr',
    ISSUED: 'Issued', RETURNED: 'Returned',
  };
  const STATUS_FLOW = [
    { code: 'REQ_SUB', label: 'Submitted', color: '#005172', bg: 'rgba(0,81,114,0.1)' },
    { code: 'PEND_DEPT', label: 'Pending Dept', color: '#C46A35', bg: 'rgba(234,88,12,0.1)' },
    { code: 'DEPT_REJ', label: 'Dept Rejected', color: '#A32A22', bg: 'rgba(184,48,48,0.1)' },
    { code: 'PEND_FINAL', label: 'Pending Final', color: '#7A3B15', bg: 'rgba(122,59,21,0.1)' },
    { code: 'APPROVED', label: 'Approved', color: '#2E6B4F', bg: 'rgba(26,107,74,0.1)' },
    { code: 'FINAL_REJ', label: 'Final Rejected', color: '#A32A22', bg: 'rgba(220,38,38,0.1)' },
    { code: 'ISSUED', label: 'Issued', color: '#0A3E56', bg: 'rgba(99,102,241,0.1)' },
    { code: 'RETURNED', label: 'Returned', color: '#4D5F64', bg: 'rgba(100,116,139,0.1)' },
  ];

  const addActivity = useCallback((action: string, assetName: string, user: string, details: string, assetId: string) => {
    setHistory(prev => [{ id: `AH-${Date.now()}`, assetId, assetName, action, user, date: today(), details }, ...prev]);
  }, []);

  const yearsList = useMemo(() => {
    const y = new Set<string>();
    assets.forEach(a => { if (a.purchaseYear) y.add(a.purchaseYear); });
    return ['All', ...[...y].sort()];
  }, [assets]);

  const filteredAssets = useMemo(() => {
    let list = assets;
    if (catFilter !== 'All') list = list.filter(a => a.cat === catFilter);
    if (yearFilter !== 'All') list = list.filter(a => a.purchaseYear === yearFilter);
    if (assetSearch) {
      const q = assetSearch.toLowerCase();
      list = list.filter(a =>
        a.id.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        (a.subcat || '').toLowerCase().includes(q) ||
        (a.supplier || '').toLowerCase().includes(q) ||
        a.cat.toLowerCase().includes(q) ||
        (a.location || '').toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      const av = (a as any)[sortCol] ?? '';
      const bv = (b as any)[sortCol] ?? '';
      const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [assets, catFilter, yearFilter, assetSearch, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAssets.length / PAGE_SIZE));
  const safePage = page >= totalPages ? 0 : page;
  const pageStart = safePage * PAGE_SIZE;
  const pageEnd = pageStart + PAGE_SIZE;
  const pageItems = filteredAssets.slice(pageStart, pageEnd);

  useEffect(() => { setPage(0); }, [catFilter, yearFilter, assetSearch]);

  const filteredInspections = useMemo(() => {
    let list = inspections;
    if (inspFilter !== 'all') list = list.filter(i => i.status === inspFilter);
    if (inspSearch) {
      const q = inspSearch.toLowerCase();
      list = list.filter(i =>
        i.assetName.toLowerCase().includes(q) ||
        i.inspector.toLowerCase().includes(q) ||
        i.condition.toLowerCase().includes(q) ||
        i.status.toLowerCase().includes(q) ||
        i.findings.toLowerCase().includes(q) ||
        i.action.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      const av = (a as any)[inspSortCol] ?? '';
      const bv = (b as any)[inspSortCol] ?? '';
      const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
      return inspSortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [inspections, inspFilter, inspSearch, inspSortCol, inspSortDir]);

  const inspTotalPages = Math.max(1, Math.ceil(filteredInspections.length / PAGE_SIZE));
  const safeInspPage = inspPage >= inspTotalPages ? 0 : inspPage;
  const inspPageStart = safeInspPage * PAGE_SIZE;
  const inspPageEnd = inspPageStart + PAGE_SIZE;
  const inspPageItems = filteredInspections.slice(inspPageStart, inspPageEnd);

  useEffect(() => { setInspPage(0); }, [inspFilter, inspSearch]);

  const totalAssets = assets.length;
  const activeAssets = assets.filter(a => a.status === 'Active' || a.status === 'Available').length;
  const availableAssets = assets.filter(a => a.status === 'Available').length;
  const inUseAssets = assets.filter(a => a.status === 'In Use' || (a.assignedEmp && a.status === 'Active')).length;
  const damagedAssets = assets.filter(a => a.condition === 'Damaged' || a.condition === 'Poor').length;
  const pendingReqs = requests.filter(r => r.status === 'PEND_DEPT' || r.status === 'PEND_FINAL').length;
  const inMaintenance = assets.filter(a => a.status === 'In Maintenance').length;
  const lostAssets = assets.filter(a => a.status === 'Lost').length;
  const withQR = assets.filter(a => a.qrData).length;

  // New KPIs
  const activeWorkOrders = assets.filter(a => a.nextMaint && a.nextMaint <= today()).length;
  const expiringWarranties = assets.filter(a => a.warranty && a.warranty > today() && a.warranty <= new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]).length;
  const totalAssetValue = assets.reduce((sum, a) => sum + (a.netBookValue || a.purchaseCost || 0), 0);
  const maintenanceCost = transactions.filter(t => t.type === 'Maintenance').reduce((sum, t) => sum + (t.cost || 0), 0);

  const pendingRequests = requests.filter(r => r.status === 'PEND_DEPT' || r.status === 'PEND_FINAL');
  const maintenanceLimit = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const maintenanceDue = assets.filter(a => a.nextMaint && a.nextMaint.slice(0, 10) <= maintenanceLimit && !['Retired', 'Lost'].includes(a.status));
  const failedInspections = inspections.filter(i => ['Fail', 'Requires Repair'].includes(i.status));

  const groupTabs = VIEW_TABS[view] ?? VIEW_TABS[VIEW_PARENT[view] ?? 'dashboard'] ?? [];
  const navView: View = VIEW_PARENT[view] ?? view;

  return (
    <div className="module-content">
      <ModuleHeader moduleId={activeModule === 'adventure' ? 'adventure' : 'assets'} />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Assets Module</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)}>
              <span dangerouslySetInnerHTML={{ __html: v.icon }} />
              <span style={{flex:1}}>{v.label}</span>
            </div>
          ))}
        </nav>

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          

          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && (
              <DashboardSurface><>
                <DeptEmployees dept="Assets" />

                {/* ── KPI Cards ── */}
                <DepartmentKpiDeck department="Assets" sources={{assets,requests,inspections}}/>

                {/* ── Department chart: asset mix ── */}
                {assets.length > 0 && (
                  <DashboardPanel className="panel" style={{marginBottom:18}}>
                    <div style={{marginBottom:12}}>
                      <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Assets by Category</div>
                      <div style={{fontSize:9,color:'#8A8670'}}>Distribution across asset categories</div>
                    </div>
                    <div style={{display:'flex',flexDirection:'column',gap:5}}>
                      {(()=>{
                        const catCounts = ASSET_CATS.map(c => ({cat: c.cat, count: assets.filter(a => a.cat === c.cat).length})).filter(c => c.count > 0).sort((a,b) => b.count - a.count);
                        const maxCount = Math.max(1, ...catCounts.map(c => c.count));
                        const catColors = ['#005172','#A85622','#C98A1B','#2E6B4F','#0A3E56','#A32A22','#13262D'];
                        return catCounts.map((c,i) => (
                          <div key={c.cat} style={{display:'flex',alignItems:'center',gap:8}}>
                            <span style={{fontSize:10,fontWeight:600,color:'#4D5F64',minWidth:100,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.cat}</span>
                            <div className="bar-track" style={{flex:1,height:4,background:'rgba(161,92,47,0.08)',borderRadius:2,overflow:'hidden'}}>
                              <div className="bar-fill" style={{width:`${(c.count / maxCount) * 100}%`,height:'100%',background:catColors[i % catColors.length],borderRadius:2}} />
                            </div>
                            <span style={{fontSize:11,fontWeight:700,color:'#3C3625',minWidth:18,textAlign:'right'}}>{c.count}</span>
                          </div>
                        ));
                      })()}
                    </div>
                  </DashboardPanel>
                )}

                {/* ── Action lists ── */}
                {(pendingRequests.length > 0 || maintenanceDue.length > 0 || failedInspections.length > 0) && (
                  <MoreAnalysis>
                    <div className="panel-row" style={{marginBottom:0}}>
                      {pendingRequests.length > 0 && (
                        <DashboardPanel className="panel">
                          <div style={{marginBottom:10}}>
                            <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Pending Requests ({pendingRequests.length})</div>
                            <div style={{fontSize:9,color:'#8A8670'}}>Awaiting department or final approval</div>
                          </div>
                          <div style={{display:'flex',flexDirection:'column',gap:4}}>
                            {pendingRequests.slice(0,5).map(r => (
                              <div key={r.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 8px',borderRadius:6,background:'rgba(161,92,47,0.04)'}}>
                                <div style={{width:22,height:22,borderRadius:6,flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',background:r.status === 'PEND_DEPT' ? 'rgba(234,88,12,0.1)' : 'rgba(122,59,21,0.1)',color:r.status === 'PEND_DEPT' ? '#C46A35' : '#7A3B15'}}>
                                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/></svg>
                                </div>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:9.5,fontWeight:600,color:'#3C3625',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.assetCat} · {r.empName}</div>
                                  <div style={{fontSize:8,color:'#8A8670',marginTop:1}}>{r.dept} · {r.submittedDate}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </DashboardPanel>
                      )}
                      {maintenanceDue.length > 0 && (
                        <DashboardPanel className="panel">
                          <div style={{marginBottom:10}}>
                            <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Maintenance Due ({maintenanceDue.length})</div>
                            <div style={{fontSize:9,color:'#8A8670'}}>Overdue or due within 30 days</div>
                          </div>
                          <div style={{display:'flex',flexDirection:'column',gap:4}}>
                            {maintenanceDue.slice(0,5).map(a => (
                              <div key={a.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 8px',borderRadius:6,background:'rgba(161,92,47,0.04)'}}>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:9.5,fontWeight:600,color:'#3C3625',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{a.name}</div>
                                  <div style={{fontSize:8,color:'#8A8670',marginTop:1}}>{a.cat} · {a.location || 'No location'}</div>
                                </div>
                                <span style={{fontSize:9,fontWeight:600,color:String(a.nextMaint).slice(0,10) < today() ? '#A32A22' : '#C98A1B'}}>{String(a.nextMaint).slice(0,10)}</span>
                              </div>
                            ))}
                          </div>
                        </DashboardPanel>
                      )}
                      {failedInspections.length > 0 && (
                        <DashboardPanel className="panel">
                          <div style={{marginBottom:10}}>
                            <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:2}}>Inspections Needing Repair ({failedInspections.length})</div>
                            <div style={{fontSize:9,color:'#8A8670'}}>Failed or flagged inspections</div>
                          </div>
                          <div style={{display:'flex',flexDirection:'column',gap:4}}>
                            {failedInspections.slice(0,5).map(i => (
                              <div key={i.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 8px',borderRadius:6,background:'rgba(184,48,48,0.05)'}}>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:9.5,fontWeight:600,color:'#3C3625',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{i.assetName || i.assetId}</div>
                                  <div style={{fontSize:8,color:'#8A8670',marginTop:1}}>{i.condition} · {i.date}</div>
                                </div>
                                <span style={{fontSize:9,fontWeight:600,color:'#A32A22'}}>{i.status}</span>
                              </div>
                            ))}
                          </div>
                        </DashboardPanel>
                      )}
                    </div>
                  </MoreAnalysis>
                )}
              </></DashboardSurface>
          )}

          {/* ─── ALL ASSETS — Modern Table ─── */}
          {view === 'assets' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> All Assets ({assets.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text" placeholder="Search assets..."
                    value={assetSearch}
                    onChange={e => setAssetSearch(e.target.value)}
                    style={{
                      padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0',
                      fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                      background: '#f8fafc', transition: 'all 0.15s',
                    }}
                    onFocus={e => { e.target.style.borderColor = '#005172'; e.target.style.background = '#fff'; }}
                    onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.background = '#f8fafc'; }}
                  />
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Asset</button>
                  <button className="btn-ghost" disabled={migrating} onClick={migrateToServer} title="Copy this browser's operational register into the central server database (idempotent)">{migrating ? 'Migrating…' : '⇪ Migrate to Server'}</button>
                  {(serverRegister.message || migrateMsg) && <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{serverRegister.message || migrateMsg}</span>}
                  <button className="btn-sm" style={{ background: '#005172', color: '#fff' }}
                    onClick={async () => {
                      const batch = filteredAssets.slice(0, 20);
                      const labels = await Promise.all(batch.map(async a => {
                        const url = await generateQRDataURL(getAssetQRUrl(a.id), 120);
                        return `<div class="label"><div style="font-weight:800;font-size:14px;color:#005172;margin-bottom:4px">FAC</div><img src="${url}" alt="QR"/><h3>${a.name}</h3><div class="bid">${a.id}</div><div class="bdept">${a.dept || ''} · ${a.cat}</div></div>`;
                      }));
                      const w = window.open('', '_blank');
                      if (!w) return;
                      w.document.write(`<!DOCTYPE html><html><head><title>QR Labels</title><style>body{font-family:system-ui;padding:20px}@media print{@page{size:A4;margin:10mm}}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.label{text-align:center;border:1px solid #ccc;border-radius:8px;padding:16px;page-break-inside:avoid}img{width:120px;height:120px;display:block;margin:0 auto 8px}h3{margin:0 0 2px;font-size:13px;color:#1e293b}.bid{font-size:11px;color:#005172;font-weight:600}.bdept{font-size:10px;color:#6B7280}}</style></head><body><div class="grid">${labels.join('')}</div><script>window.print()</script></body></html>`);
                      w.document.close();
                    }}>Print QR Labels</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...ASSET_CATS.map(c => c.cat)].map(c => (
                  <button key={c} onClick={() => setCatFilter(c)}
                    style={{
                      padding: '5px 14px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `1.5px solid ${catFilter === c ? '#005172' : '#e2e8f0'}`,
                      background: catFilter === c ? 'rgba(0,81,114,0.08)' : 'transparent',
                      color: catFilter === c ? '#005172' : '#4D5F64', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    {c === 'All' ? 'All' : c}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 11, color: '#4D5F64', fontWeight: 600, marginRight: 4 }}>Year:</span>
                {yearsList.map(y => (
                  <button key={y} onClick={() => setYearFilter(y)}
                    style={{
                      padding: '4px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `1.5px solid ${yearFilter === y ? '#A85622' : '#e2e8f0'}`,
                      background: yearFilter === y ? 'rgba(168,86,34,0.08)' : 'transparent',
                      color: yearFilter === y ? '#A85622' : '#4D5F64', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    {y === 'All' ? 'All' : y}
                  </button>
                ))}
              </div>

              <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: '#1e293b', color: '#fff' }}>
                        {[
                          { key: 'qr', label: '' },
                          { key: 'id', label: 'Asset #' },
                          { key: 'name', label: 'Description' },
                          { key: 'cat', label: 'Category' },
                          { key: 'qty', label: 'Qty' },
                          { key: 'purchaseCost', label: 'Cost' },
                          { key: 'netBookValue', label: 'NBV' },
                          { key: 'location', label: 'Location' },
                          { key: 'purchaseDate', label: 'Purchased' },
                          { key: 'condition', label: 'Condition' },
                          { key: 'status', label: 'Status' },
                        ].map(col => (
                          <th key={col.key} onClick={() => {
                            if (col.key === 'qr') return;
                            if (sortCol === col.key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
                            else { setSortCol(col.key); setSortDir('asc'); }
                          }} style={{
                            padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap',
                            cursor: col.key === 'qr' ? 'default' : 'pointer', userSelect: 'none',
                            letterSpacing: '0.03em', textTransform: 'uppercase',
                            borderBottom: '3px solid rgba(255,255,255,0.1)',
                            background: sortCol === col.key ? 'rgba(255,255,255,0.1)' : 'transparent',
                          }}>
                            {col.label} {sortCol === col.key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((a, i) => {
                        const isExpired = a.safetyExpiry && a.safetyExpiry < today();
                        const isWarrantyExp = a.warranty && a.warranty < today();
                        const isLowStock = a.minStock > 0 && a.qty <= a.minStock;
                        return (
                          <tr key={a.id} style={{
                            background: i % 2 === 0 ? '#fff' : '#f8fafc',
                            cursor: 'pointer', transition: 'background 0.12s',
                            borderBottom: '1px solid #f1f5f9',
                          }}
                            onClick={() => setDetailAsset(a)}
                            onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f0f7ff'}
                            onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = i % 2 === 0 ? '#fff' : '#f8fafc'}
                          >
                            <td style={{ padding: '10px 12px', textAlign: 'center', width: 32 }}>
                              <QRCodeImage assetId={a.id} size={26} style={{ verticalAlign: 'middle', display: 'inline-block' }} />
                            </td>
                            <td style={{ padding: '10px 12px', fontWeight: 700, color: '#005172', fontSize: 11, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>{a.id}</td>
                            <td style={{ padding: '10px 12px', fontWeight: 500, color: '#111827' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <span>{a.name}</span>
                                {isExpired && <span style={{ color: '#A32A22', fontSize: 13 }} title="Safety expired">⚠</span>}
                                {isWarrantyExp && <span style={{ color: '#D97706', fontSize: 13 }} title="Warranty expired">⌛</span>}
                                {isLowStock && <span style={{ color: '#C46A35', fontSize: 13 }} title="Low stock">📦</span>}
                              </div>
                              <div style={{ fontSize: 10, color: '#9CA3AF', marginTop: 1 }}>{a.subcat || ''} · {a.supplier || 'No supplier'}</div>
                            </td>
                            <td style={{ padding: '10px 12px', fontSize: 11, whiteSpace: 'nowrap' }}>
                              <span style={{ background: '#FEF3C7', color: '#92400E', padding: '2px 8px', borderRadius: 4, fontWeight: 600 }}>{a.cat}</span>
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: isLowStock ? '#A32A22' : '#059669', fontSize: 14 }}>{a.qty}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', color: '#374151', fontSize: 12, fontFamily: 'monospace' }}>{a.purchaseCost ? formatCurrency(a.purchaseCost) : <span style={{color:'#D1D5DB'}}>—</span>}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', color: '#6B7280', fontSize: 12, fontFamily: 'monospace' }}>{a.netBookValue ? formatCurrency(a.netBookValue) : <span style={{color:'#D1D5DB'}}>—</span>}</td>
                            <td style={{ padding: '10px 12px', color: '#6B7280', fontSize: 11, whiteSpace: 'nowrap', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.location}>{a.location || <span style={{color:'#D1D5DB'}}>—</span>}</td>
                            <td style={{ padding: '10px 12px', color: '#9CA3AF', fontSize: 11, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>{a.purchaseDate || '—'}</td>
                            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                              <span style={{
                                padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 600,
                                background: a.condition === 'Excellent' ? '#D1FAE5' : a.condition === 'Good' ? '#DBEAFE' : a.condition === 'Fair' ? '#FEF3C7' : '#FEE2E2',
                                color: a.condition === 'Excellent' ? '#065F46' : a.condition === 'Good' ? '#1E40AF' : a.condition === 'Fair' ? '#92400E' : '#991B1B',
                              }}>{a.condition}</span>
                            </td>
                            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{statusBadge(a.status)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {filteredAssets.length === 0 && (
                    <div style={{ padding: 60, textAlign: 'center' }}>
                      <div style={{ fontSize: 32, marginBottom: 8 }}>📋</div>
                      <div style={{ color: '#9CA3AF', fontSize: 14, fontWeight: 500 }}>No assets match your filters</div>
                      <button onClick={() => { setCatFilter('All'); setYearFilter('All'); setAssetSearch(''); }} style={{ marginTop: 12, padding: '8px 20px', borderRadius: 8, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 12, color: '#005172', fontWeight: 600 }}>Clear Filters</button>
                    </div>
                  )}
                  {filteredAssets.length > PAGE_SIZE && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: '1px solid #e5e7eb', background: '#fff' }}>
                      <span style={{ fontSize: 11, color: '#6B7280' }}>{filteredAssets.length} assets · Page {safePage + 1} of {totalPages}</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={safePage === 0} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid #e5e7eb', background: safePage === 0 ? '#f3f4f6' : '#fff', color: safePage === 0 ? '#d1d5db' : '#374151', cursor: safePage === 0 ? 'default' : 'pointer', fontSize: 11, fontWeight: 600 }}>← Prev</button>
                        {[0, 1, 2].map(i => {
                          const p = Math.min(Math.max(0, safePage - 1) + i, totalPages - 1);
                          if (p < 0 || p >= totalPages || (i > 0 && p <= Math.max(0, safePage - 1))) return null;
                          return <button key={p} onClick={() => setPage(p)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #e5e7eb', background: p === safePage ? '#005172' : '#fff', color: p === safePage ? '#fff' : '#374151', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}>{p + 1}</button>;
                        })}
                        <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={safePage >= totalPages - 1} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid #e5e7eb', background: safePage >= totalPages - 1 ? '#f3f4f6' : '#fff', color: safePage >= totalPages - 1 ? '#d1d5db' : '#374151', cursor: safePage >= totalPages - 1 ? 'default' : 'pointer', fontSize: 11, fontWeight: 600 }}>Next →</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ─── REQUESTS (Workflow Engine) ─── */}
          {view === 'requests' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label" style={{ margin: 0 }}> Asset Requests ({requests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Asset Requests', `<table><thead><tr><th>ID</th><th>Employee</th><th>Asset</th><th>Qty</th><th>Purpose</th><th>Status</th></tr></thead>
                    <tbody>${requests.map(r => `<tr><td>${r.id}</td><td>${r.empName}</td><td>${r.assetType}</td><td>${r.quantity}</td><td>${r.purpose}</td><td><span class="badge badge-${r.status === 'APPROVED' || r.status === 'ISSUED' ? 'green' : r.status === 'DEPT_REJ' || r.status === 'FINAL_REJ' ? 'red' : 'gold'}">${STATUS_LABEL[r.status]}</span></td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('request'); }}>+ New Request</button>
                </div>
              </div>

              {/* Status Matrix */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 8, marginBottom: 16 }}>
                <button data-inner-kpi onClick={() => setReqFilter('all')}
                  style={{
                    padding: '8px 4px', borderRadius: 8, border: `2px solid ${reqFilter === 'all' ? '#7A3B15' : 'var(--border)'}`,
                    background: reqFilter === 'all' ? 'rgba(122,59,21,0.1)' : 'transparent', cursor: 'pointer', textAlign: 'center',
                  }}>
                  <div data-metric-value style={{ fontSize: 18, fontWeight: 700, color: '#7A3B15' }}>{requests.length}</div>
                  <div data-metric-label style={{ fontSize: 9, color: 'var(--text-sub)', lineHeight: 1.3 }}>All</div>
                </button>
                {STATUS_FLOW.map(s => {
                  const count = requests.filter(r => r.status === s.code).length;
                  return (
                    <button data-inner-kpi key={s.code} onClick={() => setReqFilter(s.code)}
                      style={{
                        padding: '8px 4px', borderRadius: 8, border: `2px solid ${reqFilter === s.code ? s.color : 'var(--border)'}`,
                        background: reqFilter === s.code ? s.bg : 'transparent', cursor: 'pointer', textAlign: 'center',
                      }}>
                      <div data-metric-value style={{ fontSize: 18, fontWeight: 700, color: s.color }}>{count}</div>
                      <div data-metric-label style={{ fontSize: 9, color: 'var(--text-sub)', lineHeight: 1.3 }}>{s.label}</div>
                    </button>
                  );
                })}
              </div>

              {/* Request List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(reqFilter === 'all' ? requests : requests.filter(r => r.status === reqFilter)).map(r => {
                  const sl = STATUS_LABEL[r.status] || r.status;
                  const isDeptHead = currentUser?.name === r.deptHead;
                  const isFinalMgr = currentUser?.name === r.finalManager;
                  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';

                  return (
                    <div key={r.id} className="card" style={{
                      borderLeft: `4px solid ${r.priority === 'Urgent' ? '#A32A22' : r.priority === 'High' ? '#C46A35' : r.priority === 'Medium' ? '#7A3B15' : '#6B7280'}`,
                    }}>
                      {/* Row 1: Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 6 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: 13 }}>{r.empName}</span>
                            <span style={{ fontSize: 11, color: '#7A3B15' }}>{r.assetCat} › {r.assetType} × {r.quantity}</span>
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 1 }}>
                            {r.dept} · {r.purpose}{r.tripName ? ` · ${r.tripName}` : ''}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 1 }}>
                            {r.requiredDate}{r.returnDate ? ` → ${r.returnDate}` : ''} · {statusBadge(r.priority)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                          {statusBadge(sl)}
                        </div>
                      </div>

                      {/* Row 2: Workflow Approvers */}
                      <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 10, color: 'var(--muted)', flexWrap: 'wrap' }}>
                        <span>Dept Head: <strong style={{ color: r.deptHead ? 'var(--text-main)' : '#999' }}>{r.deptHead || '—'}</strong>
                          {r.deptHeadApproval && <span style={{ color: '#2E6B4F' }}> ✓ {r.deptHeadApproval.date}</span>}
                        </span>
                        <span>Final Mgr: <strong style={{ color: r.finalManager ? 'var(--text-main)' : '#999' }}>{r.finalManager || '—'}</strong>
                          {r.finalApproval && <span style={{ color: '#2E6B4F' }}> ✓ {r.finalApproval.date}</span>}
                        </span>
                      </div>

                      {/* Row 3: Timeline */}
                      {r.timeline && (
                        <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 10, color: 'var(--muted)', flexWrap: 'wrap' }}>
                          <span>Created: <strong>{r.timeline.createdAt}</strong></span>
                          {r.timeline.deptReviewedAt && <span>Dept Reviewed: <strong>{r.timeline.deptReviewedAt}</strong></span>}
                          {r.timeline.finalActionedAt && <span>Final Actioned: <strong>{r.timeline.finalActionedAt}</strong></span>}
                        </div>
                      )}

                      {/* Row 4: Audit Log */}
                      {r.auditLog && r.auditLog.length > 0 && (
                        <div style={{ marginTop: 6, padding: '6px 8px', background: '#f8fafc', borderRadius: 6, fontSize: 10 }}>
                          <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--text-sub)' }}>Audit Trail</div>
                          {r.auditLog.map((a, i) => (
                            <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 2 }}>
                              <span style={{ color: '#7A3B15', whiteSpace: 'nowrap' }}>{a.date}</span>
                              <span style={{ fontWeight: 600 }}>{a.user}</span>
                              <span style={{ color: '#005172' }}>{a.action}</span>
                              {a.comment && <span style={{ color: 'var(--muted)' }}>— {a.comment}</span>}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Row 5: Action Buttons */}
                      <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap', borderTop: '1px solid var(--border)', paddingTop: 8 }}>

                        {/* Dept Head: Endorse / Reject */}
                        {(r.status === 'PEND_DEPT' || r.status === 'REQ_SUB') && isDeptHead && (
                          <>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }}
                              onClick={() => {
                                const comment = prompt('Optional comment for endorsement:');
                                setRequests(prev => prev.map(x => x.id === r.id ? {
                                  ...x, status: 'PEND_FINAL',
                                  deptHeadApproval: { by: currentUser?.name || '', date: now(), comment: comment || '' },
                                  timeline: { ...x.timeline, deptReviewedAt: now() },
                                  auditLog: [...(x.auditLog || []), { action: 'Endorsed by Dept Head', user: currentUser?.name || '', date: now(), comment: comment || '' }]
                                } : x));
                                addActivity('Approved', `${r.assetType} × ${r.quantity}`, currentUser?.name || '', `Endorsed for ${r.empName}`, r.id);
                                addNotification({ message: `Request ${r.id} from ${r.empName} has been endorsed by ${currentUser?.name} and requires your final approval.`, user: r.finalManager, read: false, date: now(), requestId: r.id });
                              }}>Endorse</button>
                            <button className="btn-sm" style={{ background: '#fee2e2', color: '#A32A22' }}
                              onClick={() => {
                                const comment = prompt('Reason for rejection:');
                                setRequests(prev => prev.map(x => x.id === r.id ? {
                                  ...x, status: 'DEPT_REJ',
                                  deptHeadApproval: { by: currentUser?.name || '', date: now(), comment: comment || '' },
                                  timeline: { ...x.timeline, deptReviewedAt: now() },
                                  auditLog: [...(x.auditLog || []), { action: 'Rejected by Dept Head', user: currentUser?.name || '', date: now(), comment: comment || '' }]
                                } : x));
                                addActivity('Rejected', `${r.assetType} × ${r.quantity}`, currentUser?.name || '', `Rejected: ${comment || 'No reason'}`, r.id);
                                addNotification({ message: `Your request ${r.id} has been rejected by Dept Head ${currentUser?.name}.`, user: r.submittedBy, read: false, date: now(), requestId: r.id });
                              }}>Reject</button>
                          </>
                        )}

                        {/* Final Mgr: Approve / Reject */}
                        {r.status === 'PEND_FINAL' && isFinalMgr && (
                          <>
                            <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }}
                              onClick={() => {
                                const comment = prompt('Optional approval comment:');
                                setRequests(prev => prev.map(x => x.id === r.id ? {
                                  ...x, status: 'APPROVED',
                                  finalApproval: { by: currentUser?.name || '', date: now(), comment: comment || '' },
                                  timeline: { ...x.timeline, finalActionedAt: now() },
                                  auditLog: [...(x.auditLog || []), { action: 'Approved by Final Manager', user: currentUser?.name || '', date: now(), comment: comment || '' }]
                                } : x));
                                addActivity('Approved', `${r.assetType} × ${r.quantity}`, currentUser?.name || '', `Final approved for ${r.empName}`, r.id);
                                addNotification({ message: `Your request ${r.id} has been fully approved by ${currentUser?.name}.`, user: r.submittedBy, read: false, date: now(), requestId: r.id });
                              }}>Approve</button>
                            <button className="btn-sm" style={{ background: '#fee2e2', color: '#A32A22' }}
                              onClick={() => {
                                const comment = prompt('Reason for rejection:');
                                setRequests(prev => prev.map(x => x.id === r.id ? {
                                  ...x, status: 'FINAL_REJ',
                                  finalApproval: { by: currentUser?.name || '', date: now(), comment: comment || '' },
                                  timeline: { ...x.timeline, finalActionedAt: now() },
                                  auditLog: [...(x.auditLog || []), { action: 'Rejected by Final Manager', user: currentUser?.name || '', date: now(), comment: comment || '' }]
                                } : x));
                                addActivity('Rejected', `${r.assetType} × ${r.quantity}`, currentUser?.name || '', `Final rejected: ${comment || 'No reason'}`, r.id);
                                addNotification({ message: `Your request ${r.id} has been rejected at final level by ${currentUser?.name}.`, user: r.submittedBy, read: false, date: now(), requestId: r.id });
                              }}>Reject</button>
                          </>
                        )}

                        {/* Issue (admin only when APPROVED) */}
                        {r.status === 'APPROVED' && isAdmin && (
                          <button className="btn-sm" style={{ background: '#dcfce7', color: '#2E6B4F' }}
                            onClick={() => {
                              setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'ISSUED', issuedDate: today() } : x));
                              addActivity('Assigned', `${r.assetType} × ${r.quantity} issued`, currentUser?.name || '', `To: ${r.empName} for ${r.purpose}`, r.id);
                            }}>Issue</button>
                        )}

                        {/* Mark Returned */}
                        {r.status === 'ISSUED' && (
                          <button className="btn-sm" style={{ background: '#dbeafe', color: '#1e40af' }}
                            onClick={() => {
                              setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'RETURNED', returnedDate: today() } : x));
                              addActivity('Returned', `${r.assetType} × ${r.quantity} returned`, currentUser?.name || '', `From: ${r.empName}`, r.id);
                            }}>Mark Returned</button>
                        )}

                      </div>
                    </div>
                  );
                })}
                {requests.length === 0 && (
                  <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No requests yet</div></div>
                )}
              </div>
            </>
          )}

          {/* ─── SAFETY & CLIMBING — Modern Table ─── */}
          {view === 'adventure' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Safety & Climbing Equipment ({assets.filter(a => adventureCats.includes(a.cat)).length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text" placeholder="Search equipment..."
                    value={safetySearch}
                    onChange={e => setSafetySearch(e.target.value)}
                    style={{
                      padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0',
                      fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                      background: '#f8fafc', transition: 'all 0.15s',
                    }}
                    onFocus={e => { e.target.style.borderColor = '#A32A22'; e.target.style.background = '#fff'; }}
                    onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.background = '#f8fafc'; }}
                  />
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Equipment</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...adventureCats].map(c => (
                  <button key={c} onClick={() => setShowAdvCat(c === 'All' ? '' : c)}
                    style={{
                      padding: '5px 14px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `1.5px solid ${(c === 'All' && !showAdvCat) || showAdvCat === c ? '#A32A22' : '#e2e8f0'}`,
                      background: (c === 'All' && !showAdvCat) || showAdvCat === c ? 'rgba(184,48,48,0.08)' : 'transparent',
                      color: (c === 'All' && !showAdvCat) || showAdvCat === c ? '#A32A22' : '#4D5F64', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    {c === 'All' ? 'All' : c.replace('Adventure - ', '')}
                  </button>
                ))}
              </div>

              <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #eef2f6', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: '"Inter","Segoe UI",Arial,sans-serif' }}>
                    <thead>
                      <tr style={{ background: '#A32A22', color: '#fff' }}>
                        {[
                          { key: 'id', label: 'Asset#' },
                          { key: 'name', label: 'Equipment' },
                          { key: 'cat', label: 'Category' },
                          { key: 'subcat', label: 'Subcategory' },
                          { key: 'location', label: 'Location' },
                          { key: 'qty', label: 'Qty' },
                          { key: 'condition', label: 'Cond.' },
                          { key: 'usageCount', label: 'Usage' },
                          { key: 'lastInspected', label: 'Last Insp.' },
                          { key: 'safetyExpiry', label: 'Cert Expiry' },
                          { key: 'safetyCertStatus', label: 'Cert' },
                          { key: 'status', label: 'Status' },
                        ].map(col => (
                          <th key={col.key} onClick={() => {
                            if (safetySortCol === col.key) setSafetySortDir(d => d === 'asc' ? 'desc' : 'asc');
                            else { setSafetySortCol(col.key); setSafetySortDir('asc'); }
                          }} style={{
                            padding: '10px 10px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap',
                            cursor: 'pointer', userSelect: 'none', letterSpacing: '0.02em',
                            borderBottom: '3px solid rgba(255,255,255,0.08)',
                            background: safetySortCol === col.key ? 'rgba(255,255,255,0.08)' : 'transparent',
                          }}>
                            {col.label} {safetySortCol === col.key ? (safetySortDir === 'asc' ? '↑' : '↓') : ''}
                          </th>
                        ))}
                        <th style={{ padding: '10px 10px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets
                        .filter(a => adventureCats.includes(a.cat) && (!showAdvCat || a.cat === showAdvCat))
                        .filter(a => {
                          if (!safetySearch) return true;
                          const q = safetySearch.toLowerCase();
                          return a.id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) ||
                            (a.subcat || '').toLowerCase().includes(q) || (a.location || '').toLowerCase().includes(q) ||
                            (a.safetyCertStatus || '').toLowerCase().includes(q);
                        })
                        .sort((a, b) => {
                          const av = (a as any)[safetySortCol] ?? '';
                          const bv = (b as any)[safetySortCol] ?? '';
                          const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
                          return safetySortDir === 'asc' ? cmp : -cmp;
                        })
                        .map((a, i) => {
                          const isExpired = a.safetyExpiry && a.safetyExpiry < today();
                          return (
                            <tr key={a.id} style={{
                              background: i % 2 === 0 ? '#fff' : '#fef2f2',
                              cursor: 'pointer', transition: 'background 0.12s',
                              borderBottom: '1px solid #f1f5f9',
                            }}
                              onClick={() => setDetailAsset(a)}
                              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#fef2f2'}
                              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = i % 2 === 0 ? '#fff' : '#fef2f2'}
                            >
                              <td style={{ padding: '9px 10px', fontWeight: 700, color: '#A32A22', fontSize: 11, whiteSpace: 'nowrap' }}>{a.id}</td>
                              <td style={{ padding: '9px 10px', fontWeight: 600, color: '#1e293b' }}>
                                {a.name}
                                {isExpired && <span style={{ marginLeft: 5, color: '#A32A22', fontSize: 11 }}>⚠</span>}
                                {a.minStock > 0 && a.qty <= a.minStock && <span style={{ marginLeft: 4, color: '#C46A35', fontSize: 11 }}>⚠</span>}
                              </td>
                              <td style={{ padding: '9px 10px', color: '#A32A22', fontSize: 11, whiteSpace: 'nowrap' }}>{a.cat.replace('Adventure - ', '')}</td>
                              <td style={{ padding: '9px 10px', color: '#13262D', fontSize: 11, whiteSpace: 'nowrap' }}>{a.subcat}</td>
                              <td style={{ padding: '9px 10px', color: '#475569', fontSize: 11, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.location}>{a.location || '—'}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 700, color: a.minStock > 0 && a.qty <= a.minStock ? '#A32A22' : '#2E6B4F', fontSize: 13 }}>{a.qty} <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 10 }}>{a.unit || 'pcs'}</span></td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.condition)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center', color: '#475569', fontSize: 11 }}>{a.usageCount || 0}x</td>
                              <td style={{ padding: '9px 10px', color: '#4D5F64', fontSize: 11, whiteSpace: 'nowrap' }}>{a.lastInspected || '—'}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', fontSize: 11 }}>
                                {a.safetyExpiry ? (
                                  <span style={{ color: isExpired ? '#A32A22' : '#2E6B4F', fontWeight: isExpired ? 700 : 400 }}>{a.safetyExpiry}</span>
                                ) : '—'}
                              </td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                                <span style={{
                                  padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 600,
                                  background: a.safetyCertStatus === 'Valid' ? 'rgba(26,107,74,0.1)' :
                                    a.safetyCertStatus === 'Expired' ? 'rgba(184,48,48,0.1)' : 'rgba(234,88,12,0.1)',
                                  color: a.safetyCertStatus === 'Valid' ? '#2E6B4F' :
                                    a.safetyCertStatus === 'Expired' ? '#A32A22' : '#C46A35',
                                }}>{a.safetyCertStatus || 'N/A'}</span>
                              </td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.status)}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                                <span style={{ display: 'flex', gap: 4 }}>
                                  <button style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: '#fff', fontSize: 10, cursor: 'pointer', color: '#475569' }}
                                    onClick={e => { e.stopPropagation(); setEditId(a.id); setShowForm('asset'); }}>Edit</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: '#f0fdf4', fontSize: 10, cursor: 'pointer', color: '#2E6B4F' }}
                                    onClick={e => { e.stopPropagation(); setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x)); addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id); }}>Issue</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: '#fef2f2', fontSize: 10, cursor: 'pointer', color: '#A32A22' }}
                                    onClick={e => { e.stopPropagation(); if (confirm(`Delete "${a.name}"?`)) { setAssets(prev => prev.filter(x => x.id !== a.id)); addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id); } }}>Del</button>
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  {assets.filter(a => adventureCats.includes(a.cat) && (!showAdvCat || a.cat === showAdvCat)).length === 0 && (
                    <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>No equipment found</div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ─── ADVENTURE EQUIPMENT — Modern Table ─── */}
          {view === 'adv-equip' && (
            <>
              {activeModule==='adventure'&&<DepartmentKpiDeck department="Adventure" scope="Adventure equipment register" sources={{assets:assets.filter(a=>adventureCats.includes(a.cat)),requests:requests.filter(r=>adventureCats.includes(r.assetCat)),issuedRequests:requests.filter(r=>r.status==='ISSUED'&&adventureCats.includes(r.assetCat)),inspections:inspections.filter(r=>assets.some(a=>a.id===r.assetId&&adventureCats.includes(a.cat)))}}/>}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Adventure Equipment ({assets.filter(a => adventureCats.includes(a.cat)).length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text" placeholder="Search equipment..."
                    value={advSearch}
                    onChange={e => setAdvSearch(e.target.value)}
                    style={{
                      padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0',
                      fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                      background: '#f8fafc', transition: 'all 0.15s',
                    }}
                    onFocus={e => { e.target.style.borderColor = '#2E6B4F'; e.target.style.background = '#fff'; }}
                    onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.background = '#f8fafc'; }}
                  />
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Equipment</button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...adventureCats].map(c => (
                  <button key={c} onClick={() => setCatFilter(c)}
                    style={{
                      padding: '5px 14px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: `1.5px solid ${catFilter === c ? '#2E6B4F' : '#e2e8f0'}`,
                      background: catFilter === c ? 'rgba(26,107,74,0.08)' : 'transparent',
                      color: catFilter === c ? '#2E6B4F' : '#4D5F64', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    {c === 'All' ? 'All' : c.replace('Adventure - ', '').replace(' &', ',')}
                  </button>
                ))}
              </div>

              <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #eef2f6', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: '"Inter","Segoe UI",Arial,sans-serif' }}>
                    <thead>
                      <tr style={{ background: '#2E6B4F', color: '#fff' }}>
                        {[
                          { key: 'id', label: 'Asset#' },
                          { key: 'name', label: 'Equipment' },
                          { key: 'cat', label: 'Category' },
                          { key: 'subcat', label: 'Subcategory' },
                          { key: 'location', label: 'Location' },
                          { key: 'qty', label: 'Qty' },
                          { key: 'condition', label: 'Cond.' },
                          { key: 'purchaseCost', label: 'Cost' },
                          { key: 'purchaseDate', label: 'Purchased' },
                          { key: 'supplier', label: 'Supplier' },
                          { key: 'safetyExpiry', label: 'Cert Expiry' },
                          { key: 'status', label: 'Status' },
                        ].map(col => (
                          <th key={col.key} onClick={() => {
                            if (advSortCol === col.key) setAdvSortDir(d => d === 'asc' ? 'desc' : 'asc');
                            else { setAdvSortCol(col.key); setAdvSortDir('asc'); }
                          }} style={{
                            padding: '10px 10px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap',
                            cursor: 'pointer', userSelect: 'none', letterSpacing: '0.02em',
                            borderBottom: '3px solid rgba(255,255,255,0.08)',
                            background: advSortCol === col.key ? 'rgba(255,255,255,0.08)' : 'transparent',
                          }}>
                            {col.label} {advSortCol === col.key ? (advSortDir === 'asc' ? '↑' : '↓') : ''}
                          </th>
                        ))}
                        <th style={{ padding: '10px 10px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {assets
                        .filter(a => adventureCats.includes(a.cat) && (catFilter === 'All' || a.cat === catFilter))
                        .filter(a => {
                          if (!advSearch) return true;
                          const q = advSearch.toLowerCase();
                          return a.id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q) ||
                            (a.subcat || '').toLowerCase().includes(q) || (a.supplier || '').toLowerCase().includes(q) ||
                            (a.location || '').toLowerCase().includes(q);
                        })
                        .sort((a, b) => {
                          const av = (a as any)[advSortCol] ?? '';
                          const bv = (b as any)[advSortCol] ?? '';
                          const cmp = typeof av === 'number' ? av - bv : String(av).localeCompare(String(bv));
                          return advSortDir === 'asc' ? cmp : -cmp;
                        })
                        .map((a, i) => {
                          const isExpired = a.safetyExpiry && a.safetyExpiry < today();
                          return (
                            <tr key={a.id} style={{
                              background: i % 2 === 0 ? '#fff' : '#f0fdf4',
                              cursor: 'pointer', transition: 'background 0.12s',
                              borderBottom: '1px solid #f1f5f9',
                            }}
                              onClick={() => setDetailAsset(a)}
                              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f0fdf4'}
                              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = i % 2 === 0 ? '#fff' : '#f0fdf4'}
                            >
                              <td style={{ padding: '9px 10px', fontWeight: 700, color: '#2E6B4F', fontSize: 11, whiteSpace: 'nowrap' }}>{a.id}</td>
                              <td style={{ padding: '9px 10px', fontWeight: 600, color: '#1e293b' }}>
                                {a.name}
                                {isExpired && <span style={{ marginLeft: 5, color: '#A32A22', fontSize: 11 }}>⚠</span>}
                                {a.minStock > 0 && a.qty <= a.minStock && <span style={{ marginLeft: 4, color: '#C46A35', fontSize: 11 }}>⚠</span>}
                              </td>
                              <td style={{ padding: '9px 10px', color: '#2E6B4F', fontSize: 11, whiteSpace: 'nowrap' }}>{a.cat.replace('Adventure - ', '')}</td>
                              <td style={{ padding: '9px 10px', color: '#13262D', fontSize: 11, whiteSpace: 'nowrap' }}>{a.subcat}</td>
                              <td style={{ padding: '9px 10px', color: '#475569', fontSize: 11, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.location}>{a.location || '—'}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 700, color: a.minStock > 0 && a.qty <= a.minStock ? '#A32A22' : '#2E6B4F', fontSize: 13 }}>{a.qty} <span style={{ fontWeight: 400, color: '#94a3b8', fontSize: 10 }}>{a.unit || 'pcs'}</span></td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.condition)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', color: a.purchaseCost ? '#1e293b' : '#94a3b8', fontSize: 11 }}>{a.purchaseCost ? formatCurrency(a.purchaseCost) : '—'}</td>
                              <td style={{ padding: '9px 10px', color: '#4D5F64', fontSize: 11, whiteSpace: 'nowrap' }}>{a.purchaseDate || '—'}</td>
                              <td style={{ padding: '9px 10px', color: '#475569', fontSize: 11, whiteSpace: 'nowrap', maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.supplier || ''}>{a.supplier || '—'}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', fontSize: 11 }}>
                                {a.safetyExpiry ? (
                                  <span style={{ color: isExpired ? '#A32A22' : '#2E6B4F', fontWeight: isExpired ? 700 : 400 }}>{a.safetyExpiry}</span>
                                ) : '—'}
                              </td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.status)}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                                <span style={{ display: 'flex', gap: 4 }}>
                                  <button style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: '#fff', fontSize: 10, cursor: 'pointer', color: '#475569' }}
                                    onClick={e => { e.stopPropagation(); setEditId(a.id); setShowForm('asset'); }}>Edit</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: '#f0fdf4', fontSize: 10, cursor: 'pointer', color: '#2E6B4F' }}
                                    onClick={e => { e.stopPropagation(); setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x)); addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id); }}>Issue</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 5, border: '1px solid #e2e8f0', background: '#fef2f2', fontSize: 10, cursor: 'pointer', color: '#A32A22' }}
                                    onClick={e => { e.stopPropagation(); if (confirm(`Delete "${a.name}"?`)) { setAssets(prev => prev.filter(x => x.id !== a.id)); addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id); } }}>Del</button>
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  {assets.filter(a => adventureCats.includes(a.cat) && (catFilter === 'All' || a.cat === catFilter)).length === 0 && (
                    <div style={{ padding: 40, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>No equipment found</div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ─── INSPECTIONS ─── */}
          {view === 'inspections' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Inspections ({filteredInspections.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    printContent('Inspection Records', `<table><thead><tr><th>Asset</th><th>Inspector</th><th>Date</th><th>Condition</th><th>Status</th><th>Next Inspection</th></tr></thead>
                    <tbody>${filteredInspections.map(i => `<tr><td>${i.assetName}</td><td>${i.inspector}</td><td>${i.date}</td><td>${i.condition}</td><td><span class="badge badge-${i.status === 'Pass' ? 'green' : i.status === 'Fail' ? 'red' : 'gold'}">${i.status}</span></td><td>${i.nextInspection}</td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditId(null); setShowForm('inspection'); }}>+ New Inspection</button>
                </div>
              </div>

              {/* Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #2E6B4F' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#2E6B4F' }}>{inspections.filter(i => i.status === 'Pass').length}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Passed</div></div>
                <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #C46A35' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#C46A35' }}>{inspections.filter(i => i.status === 'Requires Repair').length}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Requires Repair</div></div>
                <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #A32A22' }}><div data-metric-value style={{ fontSize: 22, fontWeight: 700, color: '#A32A22' }}>{inspections.filter(i => i.status === 'Fail').length}</div><div data-metric-label style={{ fontSize: 11, color: 'var(--text-sub)' }}>Failed</div></div>
              </div>

              {/* Filters */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={inspFilter} onChange={e => setInspFilter(e.target.value)}
                  style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #e2e8f0', fontSize: 12 }}>
                  <option value="all">All Status</option>
                  <option value="Pass">Passed</option>
                  <option value="Fail">Failed</option>
                  <option value="Requires Repair">Requires Repair</option>
                </select>
                <input
                  type="text" placeholder="Search inspections..."
                  value={inspSearch}
                  onChange={e => setInspSearch(e.target.value)}
                  style={{
                    padding: '7px 14px', borderRadius: 8, border: '1.5px solid #e2e8f0',
                    fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                    background: '#f8fafc', transition: 'all 0.15s',
                  }}
                  onFocus={e => { e.target.style.borderColor = '#C46A35'; e.target.style.background = '#fff'; }}
                  onBlur={e => { e.target.style.borderColor = '#e2e8f0'; e.target.style.background = '#f8fafc'; }}
                />
              </div>

              {/* Inspections Table */}
              <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #eef2f6', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 400px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: '"Inter","Segoe UI",Arial,sans-serif' }}>
                    <thead>
                      <tr style={{ background: '#C46A35', color: '#fff' }}>
                        {[
                          { key: 'assetName', label: 'Asset' },
                          { key: 'inspector', label: 'Inspector' },
                          { key: 'date', label: 'Date' },
                          { key: 'condition', label: 'Condition' },
                          { key: 'status', label: 'Status' },
                          { key: 'nextInspection', label: 'Next Inspection' },
                          { key: 'findings', label: 'Findings' },
                          { key: 'action', label: 'Action' },
                        ].map(col => (
                          <th key={col.key} onClick={() => {
                            if (inspSortCol === col.key) setInspSortDir(d => d === 'asc' ? 'desc' : 'asc');
                            else { setInspSortCol(col.key); setInspSortDir('asc'); }
                          }} style={{
                            padding: '10px 10px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap',
                            cursor: 'pointer', userSelect: 'none', letterSpacing: '0.02em',
                            borderBottom: '3px solid rgba(255,255,255,0.08)',
                            background: inspSortCol === col.key ? 'rgba(255,255,255,0.08)' : 'transparent',
                          }}>
                            {col.label} {inspSortCol === col.key ? (inspSortDir === 'asc' ? '↑' : '↓') : ''}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {inspPageItems.map((i, idx) => (
                        <tr key={i.id} style={{
                          background: idx % 2 === 0 ? '#fff' : '#fef2f2',
                          cursor: 'pointer', transition: 'background 0.12s',
                          borderBottom: '1px solid #f1f5f9',
                        }}
                          onClick={() => setDetailAsset(assets.find(a => a.id === i.assetId) || null)}
                          onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#fef2f2'}
                          onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = idx % 2 === 0 ? '#fff' : '#fef2f2'}
                        >
                          <td style={{ padding: '9px 10px', fontWeight: 600, color: '#1e293b' }}>{i.assetName}</td>
                          <td style={{ padding: '9px 10px', color: '#475569', fontSize: 11 }}>{i.inspector}</td>
                          <td style={{ padding: '9px 10px', color: '#4D5F64', fontSize: 11, whiteSpace: 'nowrap' }}>{i.date}</td>
                          <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(i.condition)}</td>
                          <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(i.status)}</td>
                          <td style={{ padding: '9px 10px', color: '#4D5F64', fontSize: 11, whiteSpace: 'nowrap' }}>{i.nextInspection || '—'}</td>
                          <td style={{ padding: '9px 10px', color: '#475569', fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={i.findings}>{i.findings || '—'}</td>
                          <td style={{ padding: '9px 10px', color: '#475569', fontSize: 11, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={i.action}>{i.action || '—'}</td>
                        </tr>
                      ))}
                      {filteredInspections.length === 0 && (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: '#94a3b8', fontSize: 13 }}>No inspections found</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  {filteredInspections.length > PAGE_SIZE && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: '1px solid #e5e7eb', background: '#fff' }}>
                      <span style={{ fontSize: 11, color: '#6B7280' }}>{filteredInspections.length} inspections · Page {inspPage + 1} of {inspTotalPages}</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => setInspPage(p => Math.max(0, p - 1))} disabled={inspPage === 0} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid #e5e7eb', background: inspPage === 0 ? '#f3f4f6' : '#fff', color: inspPage === 0 ? '#d1d5db' : '#374151', cursor: inspPage === 0 ? 'default' : 'pointer', fontSize: 11, fontWeight: 600 }}>← Prev</button>
                        {[0, 1, 2].map(i => {
                          const p = Math.min(Math.max(0, inspPage - 1) + i, inspTotalPages - 1);
                          if (p < 0 || p >= inspTotalPages || (i > 0 && p <= Math.max(0, inspPage - 1))) return null;
                          return <button key={p} onClick={() => setInspPage(p)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #e5e7eb', background: p === inspPage ? '#C46A35' : '#fff', color: p === inspPage ? '#fff' : '#374151', cursor: 'pointer', fontSize: 11, fontWeight: 600 }}>{p + 1}</button>;
                        })}
                        <button onClick={() => setInspPage(p => Math.min(inspTotalPages - 1, p + 1))} disabled={inspPage >= inspTotalPages - 1} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid #e5e7eb', background: inspPage >= inspTotalPages - 1 ? '#f3f4f6' : '#fff', color: inspPage >= inspTotalPages - 1 ? '#d1d5db' : '#374151', cursor: inspPage >= inspTotalPages - 1 ? 'default' : 'pointer', fontSize: 11, fontWeight: 600 }}>Next →</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* ─── HISTORY ─── */}
          {view === 'history' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}> Asset History ({history.length})</div>
                <button className="btn-sm" onClick={() => {
                  printContent('Asset History Log', `<table><thead><tr><th>Date</th><th>Asset</th><th>Action</th><th>User</th><th>Details</th></tr></thead>
                  <tbody>${history.map(h => `<tr><td>${h.date}</td><td>${h.assetName}</td><td><span class="badge badge-blue">${h.action}</span></td><td>${h.user}</td><td>${h.details}</td></tr>`).join('')}</tbody></table>`);
                }}></button>
              </div>

              {/* Summary */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 16, fontSize: 11, flexWrap: 'wrap' }}>
                {['QR Scanned', 'Purchased', 'Assigned', 'Inspected', 'Used in Trip', 'Returned', 'Repaired'].map(action => {
                  const count = history.filter(h => h.action === action).length;
                  return count > 0 && (
                    <span key={action} className="card-sm" style={{ padding: '4px 10px', display: 'flex', gap: 4, alignItems: 'center' }}>
                      <span>{action === 'Purchased' ? '' : action === 'Assigned' ? '' : action === 'Inspected' ? '' : action === 'Used in Trip' ? '' : action === 'Returned' ? '' : ''}</span>
                      <strong>{count}</strong> {action}
                    </span>
                  );
                })}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {history.map(h => (
                  <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <span style={{ fontSize: 14 }}>
                        {h.action === 'Purchased' ? '' : h.action === 'Assigned' ? '' : h.action === 'Inspected' ? '' : h.action === 'Used in Trip' ? '' : h.action === 'Returned' ? '' : h.action === 'Repaired' ? '' : ''}
                      </span>
                      <div>
                        <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}</span>
                        <span style={{ color: 'var(--text-sub)', marginLeft: 4 }}>{h.assetName}</span>
                        <span style={{ color: 'var(--muted)', marginLeft: 4 }}>— {h.details}</span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, color: 'var(--muted)', fontSize: 10 }}>
                      <span>{h.user}</span>
                      <span>{h.date}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* ─── CALENDAR ─── */}
          {view === 'calendar' && (
            <CalendarView moduleName="Assets" lsKey="ast_calendar" eventTypes={[
              { type: 'Purchase', color: '#2E6B4F', icon: '' },
              { type: 'Inspection', color: '#C46A35', icon: '' },
              { type: 'Maintenance', color: '#005172', icon: '' },
              { type: 'Transfer', color: '#7A3B15', icon: '' },
              { type: 'Request', color: '#A85622', icon: '' },
            ]} />
          )}

          {/* ─── ADVANCED ─── */}
          {view === 'advanced' && (
            <AdvancedView
              assets={assets}
              filteredAssets={filteredAssets}
              catFilter={catFilter}
              setCatFilter={setCatFilter}
              onBulkStatusUpdate={(status: string, ids: string[]) => {
                setAssets(prev => prev.map(a => ids.includes(a.id) ? { ...a, status } : a));
              }}
              exportCSV={() => {
                const headers = ['ID','Name','Category','Subcategory','Department','Location','Status','Condition','Value','Purchase Date','Supplier','Assigned To'];
                const rows = filteredAssets.map(a => [a.id,a.name,a.cat,a.subcat||'',a.dept||'',a.location||'',a.status||'',a.condition||'',a.value||0,a.purchaseDate||'',a.supplier||'',a.assignedTo||'']);
                const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(','))].join('\n');
                const blob = new Blob(['\uFEFF'+csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a'); a.href = url; a.download = `assets_export_${today()}.csv`; a.click();
                URL.revokeObjectURL(url);
              }}
            />
          )}
          {view === 'my-budget' && <EnterpriseBudgetModule noHeader department="Asset Management" />}

          {/* ─── WORK ORDERS ─── */}
          {view === 'work-orders' && (
            <WorkOrdersView
              assets={assets}
              transactions={transactions}
              history={history}
            />
          )}

          {/* ─── WARRANTIES ─── */}
          {view === 'warranties' && (
            <WarrantiesView
              assets={assets}
            />
          )}

          {/* ─── VENDORS ─── */}
          {view === 'vendors' && (
            <VendorsView
              assets={assets}
            />
          )}

          {/* ─── TAGS ─── */}
          {view === 'tags' && (
            <TagsView
              assets={assets}
            />
          )}

        </div>
      </div>

      {/* ─── FORMS ─── */}

      {showForm === 'asset' && (
        <AssetForm
          editAsset={editId ? assets.find(a => a.id === editId) || null : null}
          employees={employees}
          onSave={(a) => {
            if (editId) {
              setAssets(prev => prev.map(x => x.id === editId ? { ...x, ...a } : x));
              addActivity('Inspected', a.name, currentUser?.name || '', 'Asset updated', editId);
            } else {
              const id = `A-${String(assets.length + 1).padStart(4, '0')}`;
              const qrData = `https://erp.fujairah.gov.ae/assets/view/${id}`;
              setAssets(prev => [{ ...a, id, qrData, usageCount: 0, lastInspected: '', safetyExpiry: '', safetyCertStatus: '' }, ...prev]);
              addActivity('Purchased', a.name, currentUser?.name || '', 'Asset registered in system', id);
            }
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showForm === 'request' && (
        <RequestForm
          employees={employees}
          onSave={(r) => {
            const newId = `AR-${String(requests.length + 1).padStart(3, '0')}`;
            const nowStr = now();
            setRequests(prev => [{
              ...r,
              id: newId,
              status: 'REQ_SUB',
              deptHeadApproval: null,
              finalApproval: null,
              submittedBy: currentUser?.name || '',
              submittedDate: today(),
              issuedDate: '',
              returnedDate: '',
              timeline: { createdAt: nowStr, deptReviewedAt: '', finalActionedAt: '' },
              auditLog: [{ action: 'Submitted', user: currentUser?.name || '', date: nowStr, comment: '' }],
            }, ...prev]);
            setShowForm(null);
            addNotification({ message: `A new request ${newId} from ${r.empName} is pending your review and endorsement.`, user: r.deptHead, read: false, date: nowStr, requestId: newId });
          }}
          onClose={() => setShowForm(null)}
        />
      )}

      {showForm === 'inspection' && (
        <InspectionForm
          assets={assets}
          editAssetId={editId}
          onSave={(i) => {
            setInspections(prev => [{ ...i, id: `AI-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
            // Update asset condition
            setAssets(prev => prev.map(x => x.id === i.assetId ? { ...x, condition: i.condition, lastInspected: i.date } : x));
            addActivity('Inspected', i.assetName, currentUser?.name || '', `Condition: ${i.condition}. ${i.findings}`, i.assetId);
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {showForm === 'movement' && (
        <MovementForm
          assets={assets}
          editAssetId={editId}
          onSave={t => {
            const txn: InventoryTransaction = { ...t, id: crypto.randomUUID?.() || Date.now().toString() };
            setTransactions(prev => [txn, ...prev]);
            addActivity('Movement', assets.find(a => a.id === t.assetId)?.name || '', currentUser?.name || '', t.type + ' - ' + t.from + ' → ' + t.to, t.assetId);
            setShowForm(null); setEditId(null);
          }}
          onClose={() => { setShowForm(null); setEditId(null); }}
        />
      )}

      {detailAsset && (
        <div className="modal-overlay" onClick={() => { setDetailAsset(null); setEditingDetail(false); setDetailForm(null); }}>
          <div className="form-window" style={{ width: 640, maxHeight: '90vh', overflow: 'auto' }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">Asset Details — {detailAsset.id}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                {editingDetail ? (
                  <>
                    <button className="btn-primary" style={{ fontSize: 11, padding: '4px 12px' }} onClick={() => {
                      if (!detailForm) return;
                      setAssets(prev => prev.map(a => a.id === detailForm.id ? detailForm : a));
                      setDetailAsset(detailForm);
                      setEditingDetail(false);
                      setDetailForm(null);
                      addActivity('Updated', detailForm.name, currentUser?.name || '', 'Asset details edited', detailForm.id);
                    }}>Save</button>
                    <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => { setEditingDetail(false); setDetailForm(null); }}>Cancel</button>
                  </>
                ) : (
                  <button className="btn-sm" style={{ fontSize: 11 }} onClick={() => { setDetailForm({ ...detailAsset }); setEditingDetail(true); }}>Edit</button>
                )}
                <button className="form-close" onClick={() => { setDetailAsset(null); setEditingDetail(false); setDetailForm(null); }}>&times;</button>
              </div>
            </div>
            <div style={{ padding: 16, fontSize: 12 }}>
              {/* QR Code section */}
              <div style={{ display: 'flex', gap: 16, marginBottom: 16, padding: 12, background: '#F9FAFB', borderRadius: 8, border: '1px solid #e5e7eb', alignItems: 'center' }}>
                <QRCodeImage assetId={(detailForm || detailAsset).id} size={80} style={{ borderRadius: 6, border: '1px solid #d1d5db', flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>QR Code</div>
                  <div style={{ fontSize: 10, color: '#6B7280', marginBottom: 6, wordBreak: 'break-all' }}>
                    {getAssetQRUrl((detailForm || detailAsset).id)}
                  </div>
                  <button onClick={async () => {
                    const asset = detailForm || detailAsset;
                    const qrDataUrl = await generateQRDataURL(getAssetQRUrl(asset.id), 200);
                    const w = window.open('', '_blank');
                    if (!w) return;
                    w.document.write(`<!DOCTYPE html><html><head><title>QR Label - ${asset.name}</title><style>body{font-family:system-ui;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0;background:#fff}.label{text-align:center;padding:24px;border:2px dashed #005172;border-radius:12px;max-width:300px}img{width:200px;height:200px;display:block;margin:0 auto 12px}h2{margin:0 0 4px;font-size:16px;color:#1e293b}.id{font-size:14px;color:#005172;font-weight:700;margin-bottom:4}.dept{font-size:12px;color:#6B7280;margin-bottom:2}.cat{font-size:11px;color:#9CA3AF}.logo{font-size:18px;font-weight:800;color:#005172;margin-bottom:8}</style></head><body><div class="label"><div class="logo">FAC</div><img src="${qrDataUrl}" alt="QR"/><h2>${asset.name}</h2><div class="id">${asset.id}</div><div class="dept">${asset.dept || ''}</div><div class="cat">${asset.cat}</div></div><script>window.print()</script></body></html>`);
                    w.document.close();
                  }} style={{ padding: '4px 12px', background: '#005172', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 10, fontWeight: 600 }}>Print Label</button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 20px' }}>
                {[
                  { label: 'Asset #', key: 'id' },
                  { label: 'Description', key: 'name' },
                  { label: 'Category', key: 'cat' },
                  { label: 'Subcategory', key: 'subcat' },
                  { label: 'Department', key: 'dept' },
                  { label: 'Supplier', key: 'supplier' },
                  { label: 'Invoice No.', key: 'invoiceNo' },
                  { label: 'Qty', key: 'qty', type: 'number' },
                  { label: 'Unit', key: 'unit' },
                  { label: 'Location', key: 'location' },
                  { label: 'Status', key: 'status' },
                  { label: 'Condition', key: 'condition' },
                  { label: 'Assigned To', key: 'assignedTo' },
                  { label: 'Assigned Employee', key: 'assignedEmp' },
                  { label: 'Purchase Date', key: 'purchaseDate' },
                  { label: 'Purchase Cost', key: 'purchaseCost', type: 'number' },
                  { label: 'Net Book Value', key: 'value', type: 'number' },
                  { label: 'Depreciation Rate', key: 'depreciationRate' },
                  { label: 'Depreciation Expense', key: 'depreciationExpense', type: 'number' },
                  { label: 'Expected Life (yrs)', key: 'expectedLife', type: 'number' },
                  { label: 'Age (yrs)', key: 'ageYears' },
                  { label: 'Asset Account', key: 'assetAccount' },
                  { label: 'Account', key: 'account' },
                  { label: 'Warranty Until', key: 'warranty' },
                  { label: 'Last Maintenance', key: 'lastMaint' },
                  { label: 'Next Maintenance', key: 'nextMaint' },
                  { label: 'Maint Interval (days)', key: 'maintInterval', type: 'number' },
                  { label: 'Created At', key: 'createdAt' },
                  { label: 'Min Stock', key: 'minStock', type: 'number' },
                  { label: 'Notes', key: 'notes' },
                ].map(f => {
                  const a = detailForm || detailAsset;
                  const val = (a as any)[f.key];
                  const display = val != null && val !== '' ? String(val) : '—';
                  if (f.type === 'number' && val != null && val !== '') {
                    const num = Number(val);
                    if (f.key === 'purchaseCost' || f.key === 'value' || f.key === 'depreciationExpense') {
                      return <DetailRow key={f.key} label={f.label} value={editingDetail && detailForm
                        ? <input style={inputStyle} type="number" value={String((detailForm as any)[f.key] ?? '')} onChange={e => setDetailForm(prev => prev ? { ...prev, [f.key]: e.target.value === '' ? '' : Number(e.target.value) } : prev)} />
                        : formatCurrency(num)} />;
                    }
                    return <DetailRow key={f.key} label={f.label} value={editingDetail && detailForm
                      ? <input style={inputStyle} type="number" value={String((detailForm as any)[f.key] ?? '')} onChange={e => setDetailForm(prev => prev ? { ...prev, [f.key]: e.target.value === '' ? '' : Number(e.target.value) } : prev)} />
                      : String(num)} />;
                  }
                  return (
                    <DetailRow key={f.key} label={f.label} value={editingDetail && detailForm
                      ? <input style={inputStyle} value={String((detailForm as any)[f.key] ?? '')} onChange={e => setDetailForm(prev => prev ? { ...prev, [f.key]: e.target.value } : prev)} />
                      : display} />
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '3px 6px', borderRadius: 4, border: '1px solid #ccc',
  fontSize: 11, fontFamily: 'inherit', textAlign: 'right', boxSizing: 'border-box',
};

/* ─── DETAIL ROW ─── */
const DetailRow = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between', padding: '5px 0', borderBottom: '1px solid #eee', alignItems: 'center' }}>
    <span style={{ color: '#666', fontWeight: 500, flexShrink: 0, marginRight: 8 }}>{label}</span>
    <span style={{ fontWeight: 600, textAlign: 'right', maxWidth: '55%', wordBreak: 'break-word' }}>{value}</span>
  </div>
);

/* ─── ADVANCED VIEW ─── */

function AdvancedView({ assets, filteredAssets, catFilter, setCatFilter, onBulkStatusUpdate, exportCSV }: {
  assets: Asset[]; filteredAssets: Asset[]; catFilter: string;
  setCatFilter: (v: string) => void;
  onBulkStatusUpdate: (status: string, ids: string[]) => void; exportCSV: () => void;
}) {
  const catTotals = useMemo(() => {
    const m: Record<string, number> = {};
    assets.forEach(a => { m[a.cat] = (m[a.cat] || 0) + (a.value || a.purchaseCost || 0); });
    return Object.entries(m).sort((a,b) => b[1]-a[1]);
  }, [assets]);

  const statusDist = useMemo(() => {
    const m: Record<string, number> = {};
    assets.forEach(a => { m[a.status] = (m[a.status] || 0) + 1; });
    return Object.entries(m).sort((a,b) => b[1]-a[1]);
  }, [assets]);

  const condDist = useMemo(() => {
    const m: Record<string, number> = {};
    assets.forEach(a => { m[a.condition] = (m[a.condition] || 0) + 1; });
    return Object.entries(m).sort((a,b) => b[1]-a[1]);
  }, [assets]);

  const deptDist = useMemo(() => {
    const m: Record<string, number> = {};
    assets.forEach(a => { const d = a.dept || 'Unassigned'; m[d] = (m[d] || 0) + 1; });
    return Object.entries(m).sort((a,b) => b[1]-a[1]);
  }, [assets]);

  const maxVal = Math.max(...catTotals.map(([,v]) => v), 1);
  const totalValue = assets.reduce((s, a) => s + (a.value || a.purchaseCost || 0), 0);
  const totalCost = assets.reduce((s, a) => s + (a.purchaseCost || 0), 0);

  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [minVal, setMinVal] = useState('');
  const [maxValFilter, setMaxValFilter] = useState('');
  const [selCats, setSelCats] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<'analytics' | 'filter' | 'export'>('analytics');
  const uniqueCats = [...new Set(assets.map(a => a.cat))].sort();

  const dateFiltered = useMemo(() => {
    let f = [...filteredAssets];
    if (dateFrom) f = f.filter(a => a.purchaseDate >= dateFrom);
    if (dateTo) f = f.filter(a => a.purchaseDate <= dateTo);
    if (minVal) f = f.filter(a => (a.value || a.purchaseCost || 0) >= Number(minVal));
    if (maxValFilter) f = f.filter(a => (a.value || a.purchaseCost || 0) <= Number(maxValFilter));
    if (selCats.length) f = f.filter(a => selCats.includes(a.cat));
    return f;
  }, [filteredAssets, dateFrom, dateTo, minVal, maxValFilter, selCats]);

  const barColors = ['#005172','#A85622','#13262D','#C46A35','#7A3B15','#2E6B4F','#006B97','#C46A35'];

  return (
    <div style={{ padding: 16 }}>
      {/* Tab Bar */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, borderBottom: '2px solid #e5e7eb', paddingBottom: 0 }}>
        {([['analytics','Analytics & Charts'],['filter','Advanced Filter'],['export','Export & Bulk']] as const).map(([id,label]) => (
          <button key={id} onClick={() => setActiveTab(id)}
            style={{ padding: '10px 20px', border: 'none', background: activeTab === id ? '#005172' : 'transparent', color: activeTab === id ? '#fff' : '#6B7280', cursor: 'pointer', fontSize: 13, fontWeight: 600, borderRadius: '8px 8px 0 0', transition: 'all .15s' }}>
            {label}
          </button>
        ))}
      </div>

      {/* ── Analytics Tab ── */}
      {activeTab === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
            {([
              ['Total Assets', assets.length, '#005172'],
              ['Filtered Assets', filteredAssets.length, '#A85622'],
              ['Total Value', `AED ${(totalValue/1000).toFixed(0)}K`, '#2E6B4F'],
              ['Total Cost', `AED ${(totalCost/1000).toFixed(0)}K`, '#13262D'],
              ['Categories', uniqueCats.length, '#006B97'],
              ['Departments', deptDist.length, '#C46A35'],
            ] as [string, string | number, string][]).map(([lbl, val, color]) => (
              <div data-inner-kpi key={lbl} style={{ background: '#fff', borderRadius: 10, padding: '14px 16px', border: '1px solid #e5e7eb' }}>
                <div data-metric-label style={{ fontSize: 11, color: '#9CA3AF', fontWeight: 600, marginBottom: 4 }}>{lbl}</div>
                <div data-metric-value style={{ fontSize: 22, fontWeight: 800, color }}>{val}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* Value by Category */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>Value by Category</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {catTotals.slice(0, 8).map(([cat, val], i) => (
                  <div key={cat}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#374151' }}>{cat}</span>
                      <span style={{ color: '#6B7280' }}>AED {(val/1000).toFixed(0)}K</span>
                    </div>
                    <div style={{ height: 8, background: '#F3F4F6', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(val/maxVal)*100}%`, background: barColors[i % barColors.length], borderRadius: 4, transition: 'width .5s ease' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Status Distribution */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>Status Distribution</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {statusDist.map(([status, count]) => (
                  <div key={status}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#374151' }}>{status}</span>
                      <span style={{ color: '#6B7280' }}>{count} ({((count/assets.length)*100).toFixed(0)}%)</span>
                    </div>
                    <div style={{ height: 8, background: '#F3F4F6', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(count/assets.length)*100}%`, background: '#A85622', borderRadius: 4, transition: 'width .5s ease' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Condition Breakdown */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>Condition</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {condDist.map(([cond, count]) => (
                  <div key={cond}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#374151' }}>{cond}</span>
                      <span style={{ color: '#6B7280' }}>{count}</span>
                    </div>
                    <div style={{ height: 8, background: '#F3F4F6', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(count/(condDist.reduce((s,[,c]) => s + c, 0)))*100}%`, background: '#005172', borderRadius: 4 }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Department Distribution */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>By Department</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {deptDist.map(([dept, count]) => (
                  <div key={dept}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#374151' }}>{dept}</span>
                      <span style={{ color: '#6B7280' }}>{count}</span>
                    </div>
                    <div style={{ height: 8, background: '#F3F4F6', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(count/assets.length)*100}%`, background: '#13262D', borderRadius: 4 }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Advanced Filter Tab ── */}
      {activeTab === 'filter' && (
        <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 20 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 16px 0', color: '#111827' }}>Advanced Filters</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Purchase Date From</label>
              <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Purchase Date To</label>
              <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Category</label>
              <select value={selCats[0] || ''} onChange={e => setSelCats(e.target.value ? [e.target.value] : [])}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: 12, fontFamily: 'inherit' }}>
                <option value="">All Categories</option>
                {uniqueCats.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Min Value (AED)</label>
              <input type="number" value={minVal} onChange={e => setMinVal(e.target.value)} placeholder="0"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#374151', marginBottom: 4 }}>Max Value (AED)</label>
              <input type="number" value={maxValFilter} onChange={e => setMaxValFilter(e.target.value)} placeholder="999999"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button onClick={() => { setDateFrom(''); setDateTo(''); setMinVal(''); setMaxValFilter(''); setSelCats([]); }}
                style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#6B7280', width: '100%' }}>
                Clear Filters
              </button>
            </div>
          </div>
          <div style={{ fontSize: 12, color: '#6B7280', marginTop: 8 }}>
            Showing {dateFiltered.length} of {assets.length} assets
          </div>
          {dateFiltered.length > 0 && (
            <div style={{ maxHeight: 300, overflowY: 'auto', marginTop: 12, border: '1px solid #e5e7eb', borderRadius: 8 }}>
              <table style={{ width: '100%', fontSize: 11, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: '#F9FAFB', position: 'sticky', top: 0 }}>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '1px solid #e5e7eb' }}>ID</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '1px solid #e5e7eb' }}>Name</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '1px solid #e5e7eb' }}>Category</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '1px solid #e5e7eb' }}>Status</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '1px solid #e5e7eb' }}>Value</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '1px solid #e5e7eb' }}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {dateFiltered.map(a => (
                    <tr key={a.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '6px 10px', fontWeight: 600, color: '#005172' }}>{a.id}</td>
                      <td style={{ padding: '6px 10px', color: '#111827' }}>{a.name}</td>
                      <td style={{ padding: '6px 10px', color: '#6B7280' }}>{a.cat}</td>
                      <td style={{ padding: '6px 10px' }}>{statusBadge(a.status)}</td>
                      <td style={{ padding: '6px 10px', color: '#374151' }}>AED {(a.value || 0).toLocaleString()}</td>
                      <td style={{ padding: '6px 10px', color: '#9CA3AF', fontSize: 10 }}>{a.purchaseDate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Export & Bulk Tab ── */}
      {activeTab === 'export' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 20 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>Export Data</h3>
            <p style={{ fontSize: 12, color: '#6B7280', marginBottom: 16 }}>Export {filteredAssets.length} filtered assets to CSV format. Includes all fields.</p>
            <button onClick={exportCSV}
              style={{ padding: '10px 24px', background: '#005172', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontSize: 13, fontWeight: 600 }}>
              Export CSV ({filteredAssets.length} assets)
            </button>
          </div>
          <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #e5e7eb', padding: 20 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 12px 0', color: '#111827' }}>Bulk Status Update</h3>
            <p style={{ fontSize: 12, color: '#6B7280', marginBottom: 16 }}>Update status for all {filteredAssets.length} filtered assets at once.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['Active','In Maintenance','Available','Damaged','Retired'].map(s => (
                <button key={s} onClick={() => {
                  if (!confirm(`Set all ${filteredAssets.length} filtered assets to "${s}"?`)) return;
                  onBulkStatusUpdate(s, filteredAssets.map(a => a.id));
                }}
                  style={{ padding: '7px 14px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontSize: 11, fontWeight: 600, color: '#374151' }}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── WORK ORDERS VIEW ─── */
function WorkOrdersView({ assets, transactions, history }: {
  assets: Asset[]; transactions: InventoryTransaction[]; history: AssetHistoryEntry[];
}) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}> Work Orders</div>
      </div>
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#1e293b', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Asset #</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Description</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Category</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Status</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Next Maint.</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {assets.filter(a => a.nextMaint).map((a, i) => (
              <tr key={a.id} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ padding: '10px 12px', fontWeight: 700, color: '#005172', fontFamily: 'monospace' }}>{a.id}</td>
                <td style={{ padding: '10px 12px', fontWeight: 500, color: '#111827' }}>{a.name}</td>
                <td style={{ padding: '10px 12px', color: '#6B7280' }}>{a.cat}</td>
                <td style={{ padding: '10px 12px' }}>
                  <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 600, background: '#FEF3C7', color: '#92400E' }}>Pending</span>
                </td>
                <td style={{ padding: '10px 12px', color: '#9CA3AF', fontSize: 11 }}>{a.nextMaint}</td>
                <td style={{ padding: '10px 12px' }}>
                  <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: '#005172' }}>View</button>
                </td>
              </tr>
            ))}
            {assets.filter(a => a.nextMaint).length === 0 && (
              <tr><td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#9CA3AF' }}>No work orders found</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

/* ─── WARRANTIES VIEW ─── */
function WarrantiesView({ assets }: { assets: Asset[] }) {
  const [warrantyFilter, setWarrantyFilter] = useState<'all' | 'active' | 'expired' | 'expiring' | 'claims'>('all');
  const warrantyAssets = assets.filter(a => a.warranty);
  
  const todayStr = today();
  const thirtyDaysFromNow = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  
  const activeWarranties = warrantyAssets.filter(a => a.warranty && a.warranty >= todayStr);
  const expiredWarranties = warrantyAssets.filter(a => a.warranty && a.warranty < todayStr);
  const expiringSoon = warrantyAssets.filter(a => a.warranty && a.warranty >= todayStr && a.warranty <= thirtyDaysFromNow);
  const pendingClaims = assets.filter(a => a.condition === 'Damaged' || a.condition === 'Poor').length; // Warranty claims based on damaged/poor assets
  
  const filteredWarrantyAssets = warrantyAssets.filter(a => {
    if (warrantyFilter === 'all') return true;
    if (warrantyFilter === 'active') return a.warranty && a.warranty >= todayStr;
    if (warrantyFilter === 'expired') return a.warranty && a.warranty < todayStr;
    if (warrantyFilter === 'expiring') return a.warranty && a.warranty >= todayStr && a.warranty <= thirtyDaysFromNow;
    if (warrantyFilter === 'claims') return a.condition === 'Damaged' || a.condition === 'Poor';
    return true;
  });
  
  return (
    <div>
      {/* ── Mini Dashboard ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
        <div data-inner-kpi onClick={() => setWarrantyFilter('active')} style={{ 
          background: '#fff', borderRadius: 8, border: `2px solid ${warrantyFilter === 'active' ? '#2E7D32' : '#e5e7eb'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'active' ? '0 2px 8px rgba(46,125,50,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#E8F5E9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2E7D32' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>
            </div>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#2E7D32' }}>Active Warranties</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1 }}>{activeWarranties.length}</div>
          <div data-metric-caption style={{ fontSize: 9, color: '#8A8670', marginTop: 2 }}>Currently covered</div>
        </div>
        
        <div data-inner-kpi onClick={() => setWarrantyFilter('expired')} style={{ 
          background: '#fff', borderRadius: 8, border: `2px solid ${warrantyFilter === 'expired' ? '#A32A22' : '#e5e7eb'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'expired' ? '0 2px 8px rgba(184,48,48,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#FCE8E8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A32A22' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M15 9l-6 6"/><path d="M9 9l6 6"/></svg>
            </div>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#A32A22' }}>Expired Warranties</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1 }}>{expiredWarranties.length}</div>
          <div data-metric-caption style={{ fontSize: 9, color: '#8A8670', marginTop: 2 }}>Period ended</div>
        </div>
        
        <div data-inner-kpi onClick={() => setWarrantyFilter('expiring')} style={{ 
          background: '#fff', borderRadius: 8, border: `2px solid ${warrantyFilter === 'expiring' ? '#C46A35' : '#e5e7eb'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'expiring' ? '0 2px 8px rgba(234,88,12,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#FEF3C7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#C46A35' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>
            </div>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#C46A35' }}>Expiring Soon</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1 }}>{expiringSoon.length}</div>
          <div data-metric-caption style={{ fontSize: 9, color: '#8A8670', marginTop: 2 }}>Within 30 days</div>
        </div>
        
        <div data-inner-kpi onClick={() => setWarrantyFilter('claims')} style={{ 
          background: '#fff', borderRadius: 8, border: `2px solid ${warrantyFilter === 'claims' ? '#7A3B15' : '#e5e7eb'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'claims' ? '0 2px 8px rgba(122,59,21,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#F3E3DC', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7A3B15' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>
            </div>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#7A3B15' }}>Warranty Claims</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1 }}>{pendingClaims}</div>
          <div data-metric-caption style={{ fontSize: 9, color: '#8A8670', marginTop: 2 }}>Pending/in progress</div>
        </div>
      </div>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}> Warranties {warrantyFilter !== 'all' ? `(${warrantyFilter})` : ''}</div>
        {warrantyFilter !== 'all' && (
          <button onClick={() => setWarrantyFilter('all')} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: '#005172' }}>Clear Filter</button>
        )}
      </div>
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#1e293b', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Asset #</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Description</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Category</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Warranty Until</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Status</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredWarrantyAssets.map((a, i) => {
              const isExpired = a.warranty && a.warranty < today();
              return (
                <tr key={a.id} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: '#005172', fontFamily: 'monospace' }}>{a.id}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 500, color: '#111827' }}>{a.name}</td>
                  <td style={{ padding: '10px 12px', color: '#6B7280' }}>{a.cat}</td>
                  <td style={{ padding: '10px 12px', color: isExpired ? '#A32A22' : '#374151', fontWeight: 600 }}>{a.warranty}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 10, fontWeight: 600, background: isExpired ? '#FEE2E2' : '#D1FAE5', color: isExpired ? '#991B1B' : '#065F46' }}>
                      {isExpired ? 'Expired' : 'Active'}
                    </span>
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: '#005172' }}>View</button>
                  </td>
                </tr>
              );
            })}
            {filteredWarrantyAssets.length === 0 && (
              <tr><td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#9CA3AF' }}>No warranties found</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

/* ─── VENDORS VIEW ─── */
function VendorsView({ assets }: { assets: Asset[] }) {
  const vendors = [...new Set(assets.map(a => a.supplier).filter(Boolean))];
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}> Vendors</div>
      </div>
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#1e293b', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Vendor</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Assets Supplied</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Total Value</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {vendors.map((v, i) => {
              const vendorAssets = assets.filter(a => a.supplier === v);
              const totalValue = vendorAssets.reduce((sum, a) => sum + (a.purchaseCost || 0), 0);
              return (
                <tr key={v} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: '#005172' }}>{v}</td>
                  <td style={{ padding: '10px 12px', color: '#374151', fontWeight: 600 }}>{vendorAssets.length}</td>
                  <td style={{ padding: '10px 12px', color: '#374151', fontFamily: 'monospace' }}>{formatCurrency(totalValue)}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: '#005172' }}>View</button>
                  </td>
                </tr>
              );
            })}
            {vendors.length === 0 && (
              <tr><td colSpan={4} style={{ padding: 40, textAlign: 'center', color: '#9CA3AF' }}>No vendors found</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

/* ─── TAGS VIEW ─── */
function TagsView({ assets }: { assets: Asset[] }) {
  const tags = [...new Set(assets.map(a => a.assetTag).filter(Boolean))] as string[];
  const assetsByTag = (tag: string) => assets.filter(a => a.assetTag === tag);
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}> Asset Tags</div>
      </div>
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#1e293b', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Tag</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Assets Tagged</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Categories</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {tags.map((t, i) => {
              const taggedAssets = assetsByTag(t);
              const categories = [...new Set(taggedAssets.map(a => a.cat))];
              return (
                <tr key={t} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: '#005172' }}>
                    <span style={{ background: '#FEF3C7', color: '#92400E', padding: '2px 8px', borderRadius: 4, fontWeight: 600, fontSize: 10 }}>{t}</span>
                  </td>
                  <td style={{ padding: '10px 12px', color: '#374151', fontWeight: 600 }}>{taggedAssets.length}</td>
                  <td style={{ padding: '10px 12px', color: '#6B7280' }}>{categories.join(', ')}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: '#005172' }}>View</button>
                  </td>
                </tr>
              );
            })}
            {tags.length === 0 && (
              <tr><td colSpan={4} style={{ padding: 40, textAlign: 'center', color: '#9CA3AF' }}>No tags found</td></tr>
            )}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

/* ─── FORMS ─── */

function AssetForm({ editAsset, employees, onSave, onClose }: {
  editAsset: Asset | null; employees: { id: string; name: string; dept: string }[]; onSave: (a: Omit<Asset, 'id' | 'qrData' | 'usageCount' | 'lastInspected' | 'safetyExpiry' | 'safetyCertStatus'>) => void; onClose: () => void;
}) {
  const [name, setName] = useState(editAsset?.name || '');
  const [cat, setCat] = useState(editAsset?.cat || 'IT Equipment');
  const [subcat, setSubcat] = useState(editAsset?.subcat || '');
  const [dept, setDept] = useState(editAsset?.dept || 'IT');
  const [location, setLocation] = useState(editAsset?.location || '');
  const [qty, setQty] = useState(editAsset?.qty || 1);
  const [unit, setUnit] = useState(editAsset?.unit || 'unit');
  const [value, setValue] = useState(editAsset?.value || 0);
  const [purchaseCost, setPurchaseCost] = useState(editAsset?.purchaseCost || 0);
  const [purchaseDate, setPurchaseDate] = useState(editAsset?.purchaseDate || today());
  const [supplier, setSupplier] = useState(editAsset?.supplier || '');
  const [warranty, setWarranty] = useState(editAsset?.warranty || '');
  const [status, setStatus] = useState(editAsset?.status || 'Active');
  const [condition, setCondition] = useState(editAsset?.condition || 'Good');
  const [assignedTo, setAssignedTo] = useState(editAsset?.assignedTo || '');
  const [assignedEmp, setAssignedEmp] = useState(editAsset?.assignedEmp || '');
  const [minStock, setMinStock] = useState(editAsset?.minStock || 0);
  const [maintInterval, setMaintInterval] = useState(editAsset?.maintInterval || 0);
  const [lastMaint, setLastMaint] = useState(editAsset?.lastMaint || '');
  const [description, setDescription] = useState(editAsset?.notes || '');
  const [notes, setNotes] = useState(editAsset?.notes || '');
  const [minimized, setMinimized] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const catCfg = ASSET_CATS.find(c => c.cat === cat);
  const subcats = catCfg?.subcats || [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !cat || !subcat) return;
    const nextMaint = lastMaint && maintInterval > 0 ? (() => { const d = new Date(lastMaint); d.setDate(d.getDate() + maintInterval); return d.toISOString().slice(0, 10); })() : '';
    onSave({ ...{ name, cat, subcat, dept, location, qty, unit, minStock, value, purchaseCost, purchaseDate, supplier, warranty, status, condition, assignedTo, assignedEmp, maintInterval, lastMaint, nextMaint, description, notes, image: '' }, files: [...files, ...filesB, ...filesC] } as any);
  };

  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window" style={{ width: 620 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editAsset ? ' Edit Asset' : ' Add Asset'}</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="form-close" onClick={() => setMinimized(p => !p)} style={{ fontSize: 14, padding: '4px 8px' }}>{minimized ? '+' : '−'}</button>
            <button className="form-close" onClick={onClose}>✕</button>
          </div>
        </div>
        {!minimized && (
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Asset Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={cat} onChange={e => { setCat(e.target.value); setSubcat(''); }}>
                {ASSET_CATS.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Subcategory *</label>
              <select className="form-select" value={subcat} onChange={e => setSubcat(e.target.value)} required>
                <option value="">Select</option>
                {subcats.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Department</label>
              <select className="form-select" value={dept} onChange={e => setDept(e.target.value)}>
                {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Location</label>
              <select className="form-select" value={location} onChange={e => setLocation(e.target.value)}>
                <option value="">Select</option>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Qty</label><input className="form-input" type="number" min={1} value={qty} onChange={e => setQty(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Unit</label>
              <select className="form-select" value={unit} onChange={e => setUnit(e.target.value)}>
                {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Min Stock</label><input className="form-input" type="number" min={0} value={minStock} onChange={e => setMinStock(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Value (AED)</label><input className="form-input" type="number" min={0} value={value || ''} onChange={e => setValue(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Purchase Cost</label><input className="form-input" type="number" min={0} value={purchaseCost || ''} onChange={e => setPurchaseCost(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Purchase Date</label><input className="form-input" type="date" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Supplier</label>
              <select className="form-select" value={supplier} onChange={e => setSupplier(e.target.value)}>
                <option value="">Select</option>
                {SUPPLIERS.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Warranty Until</label><input className="form-input" type="date" value={warranty} onChange={e => setWarranty(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                {CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Assigned To</label>
              <select className="form-select" value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
                <option value="">Select</option>
                {DEPTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Assigned Employee</label>
            <select className="form-select" value={assignedEmp} onChange={e => setAssignedEmp(e.target.value)}>
              <option value="">Select</option>
              {employees.map(e => <option key={e.id} value={e.name}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Maint Interval (days)</label><input className="form-input" type="number" min={0} value={maintInterval} onChange={e => setMaintInterval(Number(e.target.value))} /></div>
            <div className="form-group"><label className="form-label">Last Maintenance</label><input className="form-input" type="date" value={lastMaint} onChange={e => setLastMaint(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe the asset details, specifications, etc." /></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={notes} onChange={e => setNotes(e.target.value)} /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B15" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B15" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B15" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editAsset ? 'Update' : 'Add Asset'}</button></div>
        </form>
        )}
      </div>
    </div>
  );
}

function RequestForm({ employees, onSave, onClose }: {
  employees: { id: string; name: string; dept: string }[]; onSave: (r: Omit<AssetRequest, 'id' | 'status' | 'deptHeadApproval' | 'finalApproval' | 'submittedBy' | 'submittedDate' | 'issuedDate' | 'returnedDate' | 'timeline' | 'auditLog'>) => void; onClose: () => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const [empId, setEmpId] = useState(employees[0]?.id || '');
  const [assetCat, setAssetCat] = useState('IT Equipment');
  const [assetType, setAssetType] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [purpose, setPurpose] = useState('');
  const [requiredDate, setRequiredDate] = useState(today());
  const [returnDate, setReturnDate] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [tripName, setTripName] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const emp = employees.find(e => e.id === empId);

  const deptHeads: Record<string, string> = {};
  USERS.filter(u => (u.role === 'Manager' || u.role === 'Super Admin')).forEach(u => {
    deptHeads[u.dept] = u.name;
  });
  const defaultDeptHead = emp ? (deptHeads[emp.dept] || deptHeads['Management'] || '') : '';
  const [deptHead, setDeptHead] = useState(defaultDeptHead);

  const finalMgrs = USERS.filter(u => u.role === 'Super Admin' || u.role === 'Manager');
  const [finalManager, setFinalManager] = useState(finalMgrs[0]?.name || '');

  useEffect(() => {
    if (emp) {
      const dh = deptHeads[emp.dept] || deptHeads['Management'] || '';
      setDeptHead(dh);
    }
  }, [empId]);

  const catCfg = ASSET_CATS.find(c => c.cat === assetCat);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!empId || !assetType || !purpose || !deptHead || !finalManager) return;
    onSave({ ...{ empId, empName: emp?.name || '', dept: emp?.dept || '', assetCat, assetType, quantity, purpose, requiredDate, returnDate, priority, attachment: '', tripName, description, deptHead, finalManager }, files: [...files, ...filesB, ...filesC] } as any);
  };
  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title"> New Asset Request</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="form-close" onClick={() => setMinimized(p => !p)} style={{ fontSize: 14, padding: '4px 8px' }}>{minimized ? '+' : '−'}</button>
            <button className="form-close" onClick={onClose}>✕</button>
          </div>
        </div>
        {!minimized && (
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Employee *</label>
            <select className="form-select" value={empId} onChange={e => setEmpId(e.target.value)} required>
              <option value="">Select</option>{employees.map(e => <option key={e.id} value={e.id}>{e.name} ({e.dept})</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Category *</label>
              <select className="form-select" value={assetCat} onChange={e => { setAssetCat(e.target.value); setAssetType(''); }}>
                {ASSET_CATS.map(c => <option key={c.cat} value={c.cat}>{c.cat}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={assetType} onChange={e => setAssetType(e.target.value)} required>
                <option value="">Select</option>
                {(catCfg?.subcats || []).map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Quantity *</label><input className="form-input" type="number" min={1} value={quantity} onChange={e => setQuantity(Number(e.target.value))} required /></div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as typeof priority)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Purpose *</label><input className="form-input" value={purpose} onChange={e => setPurpose(e.target.value)} required placeholder="Trip / Office / Training" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Required Date *</label><input className="form-input" type="date" value={requiredDate} onChange={e => setRequiredDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Return Date</label><input className="form-input" type="date" value={returnDate} onChange={e => setReturnDate(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Trip Name (optional)</label><input className="form-input" value={tripName} onChange={e => setTripName(e.target.value)} placeholder="e.g. Jebel Jais Climb" /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe the reason for request, details, etc." /></div>

          <div style={{ borderTop: '1px solid var(--border)', marginTop: 8, paddingTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: '#7A3B15', marginBottom: 6 }}>Approval Routing</div>
            <div className="form-group"><label className="form-label">Department Head (Reviewer) *</label>
              <select className="form-select" value={deptHead} onChange={e => setDeptHead(e.target.value)} required>
                <option value="">Select</option>
                {Object.entries(deptHeads).map(([dept, name]) => (
                  <option key={dept} value={name}>{name} ({dept})</option>
                ))}
              </select>
              <div style={{ fontSize: 9, color: 'var(--muted)', marginTop: 2 }}>Auto-populated from employee department; change for cross-dept routing</div>
            </div>
            <div className="form-group"><label className="form-label">Final Approval Manager *</label>
              <select className="form-select" value={finalManager} onChange={e => setFinalManager(e.target.value)} required>
                <option value="">Select</option>
                {finalMgrs.map(u => <option key={u.id} value={u.name}>{u.name} ({u.dept})</option>)}
              </select>
            </div>
          </div>

          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B15" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B15" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B15" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Submit Request</button></div>
        </form>
        )}
      </div>
    </div>
  );
}

function InspectionForm({ assets, editAssetId, onSave, onClose }: {
  assets: Asset[]; editAssetId: string | null; onSave: (i: Omit<AssetInspection, 'id'>) => void; onClose: () => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const [assetId, setAssetId] = useState(editAssetId || assets[0]?.id || '');
  const [inspector, setInspector] = useState('');
  const [date, setDate] = useState(today());
  const [condition, setCondition] = useState('Good');
  const [findings, setFindings] = useState('');
  const [description, setDescription] = useState('');
  const [action, setAction] = useState('');
  const [status, setStatus] = useState<'Pass' | 'Fail' | 'Requires Repair'>('Pass');
  const [nextInspection, setNextInspection] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const asset = assets.find(a => a.id === assetId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetId || !inspector) return;
    onSave({ ...{ assetId, assetName: asset?.name || '', inspector, date, condition, findings, description, action, nextInspection, status }, files: [...files, ...filesB, ...filesC] } as any);
  };
  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> New Inspection</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="form-close" onClick={() => setMinimized(p => !p)} style={{ fontSize: 14, padding: '4px 8px' }}>{minimized ? '+' : '−'}</button>
            <button className="form-close" onClick={onClose}>✕</button>
          </div>
        </div>
        {!minimized && (
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Asset *</label>
            <select className="form-select" value={assetId} onChange={e => setAssetId(e.target.value)} required>
              {assets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Inspector *</label><input className="form-input" value={inspector} onChange={e => setInspector(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Date</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Condition</label>
              <select className="form-select" value={condition} onChange={e => setCondition(e.target.value)}>
                {['Excellent', 'Good', 'Fair', 'Poor', 'Damaged'].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Status *</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value as typeof status)}>
                <option value="Pass">Pass</option><option value="Fail">Fail</option><option value="Requires Repair">Requires Repair</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Findings</label><textarea className="form-input" rows={2} value={findings} onChange={e => setFindings(e.target.value)} placeholder="Describe what was found" /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Additional inspection details" /></div>
          <div className="form-group"><label className="form-label">Action Taken</label><input className="form-input" value={action} onChange={e => setAction(e.target.value)} placeholder="e.g. Return to inventory, Schedule repair" /></div>
          <div className="form-group"><label className="form-label">Next Inspection Date</label><input className="form-input" type="date" value={nextInspection} onChange={e => setNextInspection(e.target.value)} /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B15" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B15" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B15" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Save Inspection</button></div>
        </form>
        )}
      </div>
    </div>
  );
}

function MovementForm({ assets, editAssetId, onSave, onClose }: {
  assets: Asset[]; editAssetId: string | null; onSave: (t: Omit<InventoryTransaction, 'id'>) => void; onClose: () => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const [assetId, setAssetId] = useState(editAssetId || assets[0]?.id || '');
  const [type, setType] = useState<'Check Out' | 'Check In' | 'Restock' | 'Transfer' | 'Maintenance'>('Check Out');
  const [qty, setQty] = useState(1);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [by, setBy] = useState('');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);
  const asset = assets.find(a => a.id === assetId);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetId || !from || !by) return;
    onSave({ ...{ assetId, type, qty, from, to, by, date, notes, description }, files: [...files, ...filesB, ...filesC] } as any);
  };
  return (
    <div className="modal-overlay" style={{ cursor: 'default' }}>
      <div className="form-window" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Record Movement</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="form-close" onClick={() => setMinimized(p => !p)} style={{ fontSize: 14, padding: '4px 8px' }}>{minimized ? '+' : '−'}</button>
            <button className="form-close" onClick={onClose}>✕</button>
          </div>
        </div>
        {!minimized && (
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Asset *</label>
            <select className="form-select" value={assetId} onChange={e => setAssetId(e.target.value)} required>
              {assets.map(a => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Type *</label>
              <select className="form-select" value={type} onChange={e => setType(e.target.value as typeof type)}>
                <option value="Check Out">Check Out</option><option value="Check In">Check In</option>
                <option value="Restock">Restock</option><option value="Transfer">Transfer</option><option value="Maintenance">Maintenance</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Qty</label><input className="form-input" type="number" min={1} value={qty} onChange={e => setQty(Number(e.target.value))} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">From *</label>
              <select className="form-select" value={from} onChange={e => setFrom(e.target.value)} required>
                <option value="">Select</option>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">To</label>
              <select className="form-select" value={to} onChange={e => setTo(e.target.value)}>
                <option value="">Select</option>
                {LOCATIONS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Handled By *</label><input className="form-input" value={by} onChange={e => setBy(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Date</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
          </div>
          <div className="form-group"><label className="form-label">Notes</label><input className="form-input" value={notes} onChange={e => setNotes(e.target.value)} /></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe the movement details" /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B15" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B15" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B15" />
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Record</button></div>
        </form>
        )}
      </div>
    </div>
  );
}
