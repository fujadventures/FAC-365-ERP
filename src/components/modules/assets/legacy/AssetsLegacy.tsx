'use client';

import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import ProtoDashboard from '@/components/proto/ProtoDashboard';
import { USE_PROTO_DASHBOARD } from '@/components/proto/registry';
import { useState, useEffect, useMemo, useCallback, useRef, useSyncExternalStore } from 'react';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import { USERS } from '@/data/users';
import {
  LEGACY_ASSET_VIEWS as ASSET_VIEWS,
  legacyAssetViewFromPath as assetViewFromPath,
  legacyAssetViewHref as assetViewHref,
  type LegacyAssetView as AssetView,
} from '@/data/asset-navigation-legacy';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { FinanceReportScope, financeReport } from '@/components/reports/FinanceReportDownloads';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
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
import { withPrintReportDashboard } from '@/lib/print-report-dashboard';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';


type View = AssetView;
const assetPath = () => window.location.pathname;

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
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
};

const conditionColor = (c: string) =>
  c === 'Excellent' ? '#1F6E43' : c === 'Good' ? '#005172' : c === 'Fair' ? '#C46A34' : c === 'Poor' || c === 'Worn' ? '#A32A22' : '#A85622';

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; }
      h1 { font-size: 24px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 14px; }
      th { background: #005172; color: #fff; padding: 8px 10px; text-align: left; }
      td { padding: 8px 10px; border-bottom: 1px solid #e0e9ef; }
      tr:nth-child(even) td { background: #fbfaf5; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; }
      .badge-green { background: #ddfce6; color: #1F6E43; }
      .badge-red { background: #fee3de; color: #A32A22; }
      .badge-gold { background: #fcf4c7; color: #914103; }
      .badge-blue { background: #d5edfb; color: #005172; }
      .badge-gray { background: #f6f4ef; color: #405866; }
      @media print { body { padding: 20px; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="meta">${title} · ${now()}</div></div>
    ${withPrintReportDashboard(sanitizeRichHtml(bodyHtml), title)}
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

  const [legacyView, setView] = useState<View>('dashboard');
  const pathname = useSyncExternalStore(subscribeToNavigation, assetPath, () => '/assets');
  const view = activeModule === 'assets' ? assetViewFromPath(pathname)
    : activeModule === 'adventure' ? assetViewFromPath(pathname.replace(/^\/adventure(?=\/|$)/, '/assets'), 'adv-equip')
    : legacyView;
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
        const changed: { asset: Asset; previous?: Asset; snapshot: string }[] = [];
        const liveIds = new Set<string>();
        for (const a of assets) {
          liveIds.add(a.id);
          const key = JSON.stringify(a);
          const prior = snap.get(a.id);
          if (prior !== key) changed.push({ asset: a, previous: prior ? JSON.parse(prior) : undefined, snapshot: key });
        }
        const removed = [...snap.keys()].filter(id => !liveIds.has(id));
        removed.forEach(id => snap.delete(id));
        for (const { asset, previous, snapshot } of changed) {
          const result = await apiJson<{ success?: boolean; error?: string }>('/api/assets/register', {
            method: 'POST', body: JSON.stringify({ action: 'save', asset, previous }),
          });
          if (!result.success) { setMigrateMsg(result.error || 'Could not save the asset.'); return; }
          snap.set(asset.id, snapshot);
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
    { code: 'PEND_DEPT', label: 'Pending Dept', color: '#C46A34', bg: 'rgba(210,112,51,0.1)' },
    { code: 'DEPT_REJ', label: 'Dept Rejected', color: '#A32A22', bg: 'rgba(184,49,40,0.1)' },
    { code: 'PEND_FINAL', label: 'Pending Final', color: '#7A3B13', bg: 'rgba(122,59,19,0.1)' },
    { code: 'APPROVED', label: 'Approved', color: '#1F6E43', bg: 'rgba(31,110,67,0.1)' },
    { code: 'FINAL_REJ', label: 'Final Rejected', color: '#A32A22', bg: 'rgba(207,63,52,0.1)' },
    { code: 'ISSUED', label: 'Issued', color: '#0A3E56', bg: 'rgba(53,133,174,0.1)' },
    { code: 'RETURNED', label: 'Returned', color: '#5F5B50', bg: 'rgba(92,119,135,0.1)' },
  ];

  const addActivity = useCallback((action: string, assetName: string, user: string, details: string, assetId: string) => {
    setHistory(prev => [{ id: `AH-${Date.now()}`, assetId, assetName, action, user, date: today(), details }, ...prev]);
  }, []);

  const yearsList = useMemo(() => {
    const y = new Set<string>();
    assets.forEach(a => { if (a.purchaseYear) y.add(a.purchaseYear); });
    return ['All', ...[...y].sort()];
  }, [assets]);

  const categories = useMemo(
    () => [...new Set([...ASSET_CATS.map(category => category.cat), ...assets.map(asset => asset.cat).filter(Boolean)])].sort(),
    [assets],
  );

  const filteredAssets = useMemo(() => {
    let list = [...assets];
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

  /* ─── Shell navigation + attention lists, derived from live records ─── */
  const goAssetView = (v: AssetView) => {
    if (activeModule === 'assets') navigateTo(assetViewHref(v));
    else setView(v);
  };

  const assetsPending: PendingItem[] = [
    ...pendingRequests.slice(0, 2).map(r => ({
      id: `req-${r.id}`, title: `${r.assetCat} · ${r.empName}`, refNo: r.id,
      owner: r.empName, submitted: r.submittedDate,
      status: STATUS_LABEL[r.status] || r.status, onClick: () => goAssetView('requests'),
    })),
    ...maintenanceDue.slice(0, 2).map(a => ({
      id: `maint-${a.id}`, title: a.name, refNo: a.id, owner: a.location,
      due: String(a.nextMaint).slice(0, 10), status: a.status,
      onClick: () => goAssetView('work-orders'),
    })),
    ...failedInspections.slice(0, 1).map(i => ({
      id: `insp-${i.id}`, title: i.assetName || i.assetId, refNo: i.id,
      owner: i.inspector, submitted: i.date, status: i.status,
      onClick: () => goAssetView('inspections'),
    })),
  ];

  const assetsQuickActions: DashboardAction[] = [
    { label: 'All assets', onClick: () => goAssetView('assets'), primary: true, tone: 'teal' },
    { label: 'Requests', onClick: () => goAssetView('requests'), tone: 'orange' },
    { label: 'Inspections', onClick: () => goAssetView('inspections'), tone: 'green' },
    { label: 'Work orders', onClick: () => goAssetView('work-orders') },
    { label: 'Calendar', onClick: () => goAssetView('calendar') },
  ];

  /* Adventure deck (shown in the adventure module) — same filters as its sources. */
  const advRegisterAssets = assets.filter(a => adventureCats.includes(a.cat));
  const advRegisterRequests = requests.filter(r => adventureCats.includes(r.assetCat));
  const advRegisterInspections = inspections.filter(r => assets.some(a => a.id === r.assetId && adventureCats.includes(a.cat)));

  const adventurePending: PendingItem[] = [
    ...advRegisterRequests.filter(r => ['REQ_SUB', 'PEND_DEPT', 'PEND_FINAL'].includes(r.status)).slice(0, 2).map(r => ({
      id: `advreq-${r.id}`, title: `${r.assetCat} · ${r.empName}`, refNo: r.id,
      owner: r.empName, submitted: r.submittedDate,
      status: STATUS_LABEL[r.status] || r.status,
      onClick: () => navigateTo('/adventure/requests'),
    })),
    ...advRegisterAssets.filter(a => ['Damaged', 'Worn', 'Needs Repair'].includes(a.condition) || a.status === 'In Maintenance').slice(0, 2).map(a => ({
      id: `advasset-${a.id}`, title: a.name, refNo: a.id, owner: a.location,
      status: a.status === 'In Maintenance' ? a.status : a.condition,
      onClick: () => navigateTo('/adventure/register'),
    })),
    ...advRegisterInspections.filter(i => ['Fail', 'Requires Repair'].includes(i.status)).slice(0, 1).map(i => ({
      id: `advinsp-${i.id}`, title: i.assetName || i.assetId, refNo: i.id,
      owner: i.inspector, submitted: i.date, status: i.status,
      onClick: () => navigateTo('/adventure/inspections'),
    })),
  ];

  const adventureQuickActions: DashboardAction[] = [
    { label: 'Equipment register', onClick: () => navigateTo('/adventure/register'), primary: true, tone: 'teal' },
    { label: 'Requests', onClick: () => navigateTo('/adventure/requests'), tone: 'orange' },
    { label: 'Inspections', onClick: () => navigateTo('/adventure/inspections'), tone: 'green' },
    { label: 'Calendar', onClick: () => navigateTo('/adventure/calendar') },
  ];

  return (
    <div className="module-content">
      <ModuleHeader moduleId={activeModule === 'adventure' ? 'adventure' : 'assets'} title={view === 'dashboard' || view === 'adv-equip' ? undefined : (ASSET_VIEWS.find(v => v.id === view)?.label)} />

      <div style={{ display: 'flex', gap: 20 }}>
        {activeModule !== 'assets' && activeModule !== 'adventure' && <nav className="module-nav">
          <div className="mn-label">Assets Module</div>
          {ASSET_VIEWS.map(v => (
            <div key={v.id} className={`mn-item ${view === v.id ? 'active' : ''}`} onClick={() => setView(v.id)}>
              <span dangerouslySetInnerHTML={{ __html: v.icon }} />
              <span style={{flex:1}}>{v.label}</span>
            </div>
          ))}
        </nav>}

        {/* Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          

          {/* ─── DASHBOARD ─── */}
          {view === 'dashboard' && USE_PROTO_DASHBOARD && <ProtoDashboard module="assets" />}
          {view === 'dashboard' && !USE_PROTO_DASHBOARD && (
              <DashboardSurface><>
                <DeptEmployees dept="Assets" />

                {/* ── KPI Cards ── */}
                <EnterpriseDashboard
                  department="Assets"
                  sources={{assets, requests, inspections}}
                  scope="Current module records"
                  description="Asset management tracks the organisation's register, requests and inspections, including maintenance and warranty exposure."
                  pending={assetsPending}
                  quickActions={assetsQuickActions}
                  openQueue={title => {
                    if (title !== 'Total Assets') return false;
                    setAssetSearch('');
                    setCatFilter('All');
                    setYearFilter('All');
                    setPage(0);
                    if (activeModule === 'assets' || activeModule === 'adventure') {
                      navigateTo(activeModule === 'assets' ? assetViewHref('assets') : '/adventure/register');
                    }
                    else setView('assets');
                    return true;
                  }}
                />

                {/* ── Department chart: asset mix ── */}
                {assets.length > 0 && (
                  <DashboardPanel className="panel" style={{marginBottom:18}}>
                    <div style={{marginBottom:12}}>
                      <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',marginBottom:2}}>Assets by Category</div>
                      <div style={{fontSize:12,color: 'var(--fac-text-sub)'}}>Distribution across asset categories</div>
                    </div>
                    <div style={{display:'flex',flexDirection:'column',gap:5}}>
                      {(()=>{
                        const catCounts = ASSET_CATS.map(c => ({cat: c.cat, count: assets.filter(a => a.cat === c.cat).length})).filter(c => c.count > 0).sort((a,b) => b.count - a.count);
                        const maxCount = Math.max(1, ...catCounts.map(c => c.count));
                        const catColors = ['#005172','#A85622','#DA7C44','#1F6E43','#0A3E56','#A32A22','#282313'];
                        return catCounts.map((c,i) => (
                          <div key={c.cat} style={{display:'flex',alignItems:'center',gap:8}}>
                            <span style={{fontSize:12,fontWeight:600,color: 'var(--fac-text-sub)',minWidth:100,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{c.cat}</span>
                            <div className="bar-track" style={{flex:1,height:4,background:'rgba(168,86,34,0.08)',borderRadius:2,overflow:'hidden'}}>
                              <div className="bar-fill" style={{width:`${(c.count / maxCount) * 100}%`,height:'100%',background:catColors[i % catColors.length],borderRadius:2}} />
                            </div>
                            <span style={{fontSize:12,fontWeight:700,color: 'var(--fac-text)',minWidth:18,textAlign:'right'}}>{c.count}</span>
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
                            <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',marginBottom:2}}>Pending Requests ({pendingRequests.length})</div>
                            <div style={{fontSize:12,color: 'var(--fac-text-sub)'}}>Awaiting department or final approval</div>
                          </div>
                          <div style={{display:'flex',flexDirection:'column',gap:4}}>
                            {pendingRequests.slice(0,5).map(r => (
                              <div key={r.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 8px',borderRadius:6,background:'rgba(168,86,34,0.04)'}}>
                                <div style={{width:22,height:22,borderRadius:6,flexShrink:0,display:'flex',alignItems:'center',justifyContent:'center',background:r.status === 'PEND_DEPT' ? 'rgba(210,112,51,0.1)' : 'rgba(122,59,19,0.1)',color:r.status === 'PEND_DEPT' ? '#C46A34' : '#7A3B13'}}>
                                  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/></svg>
                                </div>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.assetCat} · {r.empName}</div>
                                  <div style={{fontSize:12,color: 'var(--fac-text-sub)',marginTop:1}}>{r.dept} · {r.submittedDate}</div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </DashboardPanel>
                      )}
                      {maintenanceDue.length > 0 && (
                        <DashboardPanel className="panel">
                          <div style={{marginBottom:10}}>
                            <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',marginBottom:2}}>Maintenance Due ({maintenanceDue.length})</div>
                            <div style={{fontSize:12,color: 'var(--fac-text-sub)'}}>Overdue or due within 30 days</div>
                          </div>
                          <div style={{display:'flex',flexDirection:'column',gap:4}}>
                            {maintenanceDue.slice(0,5).map(a => (
                              <div key={a.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 8px',borderRadius:6,background:'rgba(168,86,34,0.04)'}}>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{a.name}</div>
                                  <div style={{fontSize:12,color: 'var(--fac-text-sub)',marginTop:1}}>{a.cat} · {a.location || 'No location'}</div>
                                </div>
                                <span style={{fontSize:12,fontWeight:600,color:String(a.nextMaint).slice(0,10) < today() ? '#A32A22' : '#DA7C44'}}>{String(a.nextMaint).slice(0,10)}</span>
                              </div>
                            ))}
                          </div>
                        </DashboardPanel>
                      )}
                      {failedInspections.length > 0 && (
                        <DashboardPanel className="panel">
                          <div style={{marginBottom:10}}>
                            <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',marginBottom:2}}>Inspections Needing Repair ({failedInspections.length})</div>
                            <div style={{fontSize:12,color: 'var(--fac-text-sub)'}}>Failed or flagged inspections</div>
                          </div>
                          <div style={{display:'flex',flexDirection:'column',gap:4}}>
                            {failedInspections.slice(0,5).map(i => (
                              <div key={i.id} style={{display:'flex',gap:8,alignItems:'center',padding:'6px 8px',borderRadius:6,background:'rgba(184,49,40,0.05)'}}>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{fontSize:12,fontWeight:600,color: 'var(--fac-text)',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{i.assetName || i.assetId}</div>
                                  <div style={{fontSize:12,color: 'var(--fac-text-sub)',marginTop:1}}>{i.condition} · {i.date}</div>
                                </div>
                                <span style={{fontSize:12,fontWeight:600,color: 'var(--fac-danger)'}}>{i.status}</span>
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
              <FinanceReportScope section="Asset Management" fallback={() => financeReport('All Assets', filteredAssets, [
                ['Asset #', 'id'], ['Description', 'name'], ['Category', 'cat'], ['Quantity', 'qty'],
                ['Cost (AED)', 'purchaseCost'], ['NBV (AED)', 'netBookValue'], ['Location', 'location'],
                ['Purchased', 'purchaseDate'], ['Condition', 'condition'], ['Status', 'status'],
              ])}>
                <PageActionBar title="All Assets" count={filteredAssets.length} compact>
                  <ActionSearch value={assetSearch} onChange={setAssetSearch} placeholder="Search assets..." />
                  <select className="form-select pa-filter" aria-label="Asset category" value={catFilter} onChange={e => setCatFilter(e.target.value)}>
                    <option value="All">All categories</option>
                    {categories.map(category => <option key={category}>{category}</option>)}
                  </select>
                  <select className="form-select pa-filter" aria-label="Purchase year" value={yearFilter} onChange={e => setYearFilter(e.target.value)}>
                    {yearsList.map(year => <option key={year} value={year}>{year === 'All' ? 'All years' : year}</option>)}
                  </select>
                  <Button type="button" variant="primary" size="sm" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Asset</Button>
                  <details className="fac-extra-reports">
                    <summary>More</summary>
                    <div className="fac-register-menu">
                      <Button type="button" variant="outline-premium" size="sm" disabled={!filteredAssets.length}
                        onClick={async () => {
                          const batch = filteredAssets.slice(0, 20);
                          const labels = await Promise.all(batch.map(async a => {
                            const url = await generateQRDataURL(getAssetQRUrl(a.id), 120);
                            return `<div class="label"><div style="font-weight:800;font-size:14px;color:#005172;margin-bottom:4px">FAC</div><img src="${url}" alt="QR"/><h3>${a.name}</h3><div class="bid">${a.id}</div><div class="bdept">${a.dept || ''} · ${a.cat}</div></div>`;
                          }));
                          const w = window.open('', '_blank');
                          if (!w) return;
                          w.document.write(`<!DOCTYPE html><html><head><title>QR Labels</title><style>body{font-family:system-ui;padding:20px}@media print{@page{size:A4;margin:10mm}}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.label{text-align:center;border:1px solid #ccc;border-radius:8px;padding:16px;page-break-inside:avoid}img{width:120px;height:120px;display:block;margin:0 auto 8px}h3{margin:0 0 2px;font-size:14px;color:#2e2818}.bid{font-size:12px;color:#005172;font-weight:600}.bdept{font-size:12px;color:#767266}}</style></head><body><div class="grid">${labels.join('')}</div><script>window.print()</script></body></html>`);
                          w.document.close();
                        }}>Print QR Labels</Button>
                      <Button type="button" variant="outline-premium" size="sm" disabled={migrating} onClick={migrateToServer}>
                        {migrating ? 'Migrating…' : 'Migrate to Server'}
                      </Button>
                      {migrateMsg && <div className="pa-note" role="status">{migrateMsg}</div>}
                    </div>
                  </details>
                </PageActionBar>
              </FinanceReportScope>
              {!serverRegister.hydrating && !serverRegister.synced && serverRegister.message &&
                <p className="fac-register-notice" role="status">{serverRegister.message}</p>}

              <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
                  <table data-export-managed aria-label="All assets" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: '#2e2818', color: '#fff' }}>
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
                            padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap',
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
                            background: i % 2 === 0 ? '#fff' : '#fbfaf5',
                            cursor: 'pointer', transition: 'background 0.12s',
                            borderBottom: '1px solid #f6f4ef',
                          }}
                            onClick={() => setDetailAsset(a)}
                            onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#eef8fe'}
                            onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = i % 2 === 0 ? '#fff' : '#fbfaf5'}
                          >
                            <td style={{ padding: '10px 12px', textAlign: 'center', width: 32 }}>
                              <QRCodeImage assetId={a.id} size={26} style={{ verticalAlign: 'middle', display: 'inline-block' }} />
                            </td>
                            <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--fac-primary)', fontSize: 12, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>{a.id}</td>
                            <td style={{ padding: '10px 12px', fontWeight: 500, color: 'var(--fac-text)' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <span>{a.name}</span>
                                {isExpired && <span style={{ color: 'var(--fac-danger)', fontSize: 14 }} title="Safety expired">⚠</span>}
                                {isWarrantyExp && <span style={{ color: '#D97639', fontSize: 14 }} title="Warranty expired">⌛</span>}
                                {isLowStock && <span style={{ color: '#C46A34', fontSize: 14 }} title="Low stock">📦</span>}
                              </div>
                              <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 1 }}>{a.subcat || ''} · {a.supplier || 'No supplier'}</div>
                            </td>
                            <td style={{ padding: '10px 12px', fontSize: 12, whiteSpace: 'nowrap' }}>
                              <span style={{ background: '#FCF4C7', color: '#914103', padding: '2px 8px', borderRadius: 6, fontWeight: 600 }}>{a.cat}</span>
                            </td>
                            <td style={{ padding: '10px 12px', textAlign: 'center', fontWeight: 700, color: isLowStock ? '#A32A22' : '#38935F', fontSize: 14 }}>{a.qty}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', color: '#31434E', fontSize: 12, fontFamily: 'monospace' }}>{a.purchaseCost ? formatCurrency(a.purchaseCost) : <span style={{color:'#DAD7CB'}}>—</span>}</td>
                            <td style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--fac-text-sub)', fontSize: 12, fontFamily: 'monospace' }}>{a.netBookValue ? formatCurrency(a.netBookValue) : <span style={{color:'#DAD7CB'}}>—</span>}</td>
                            <td style={{ padding: '10px 12px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.location}>{a.location || <span style={{color:'#DAD7CB'}}>—</span>}</td>
                            <td style={{ padding: '10px 12px', color: 'var(--fac-text-mute)', fontSize: 12, whiteSpace: 'nowrap', fontFamily: 'monospace' }}>{a.purchaseDate || '—'}</td>
                            <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>
                              <span style={{
                                padding: '2px 8px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                                background: a.condition === 'Excellent' ? '#D5F9E0' : a.condition === 'Good' ? '#D5EDFB' : a.condition === 'Fair' ? '#FCF4C7' : '#FEE3DE',
                                color: a.condition === 'Excellent' ? '#005172' : a.condition === 'Good' ? '#A85622' : a.condition === 'Fair' ? '#914103' : '#A32A22',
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
                      <div style={{ fontSize: 28, marginBottom: 8 }}>📋</div>
                      <div style={{ color: 'var(--fac-text-mute)', fontSize: 14, fontWeight: 500 }}>No assets match your filters</div>
                      <button onClick={() => { setCatFilter('All'); setYearFilter('All'); setAssetSearch(''); }} style={{ marginTop: 12, padding: '8px 20px', borderRadius: 10, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, color: 'var(--fac-primary)', fontWeight: 600 }}>Clear Filters</button>
                    </div>
                  )}
                  {filteredAssets.length > PAGE_SIZE && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: '1px solid var(--fac-line)', background: '#fff' }}>
                      <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{filteredAssets.length} assets · Page {safePage + 1} of {totalPages}</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => setPage(p => Math.max(0, p - 1))} disabled={safePage === 0} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: safePage === 0 ? '#f5f4f0' : '#fff', color: safePage === 0 ? '#dad7cb' : '#31434E', cursor: safePage === 0 ? 'default' : 'pointer', fontSize: 12, fontWeight: 600 }}>← Prev</button>
                        {[0, 1, 2].map(i => {
                          const p = Math.min(Math.max(0, safePage - 1) + i, totalPages - 1);
                          if (p < 0 || p >= totalPages || (i > 0 && p <= Math.max(0, safePage - 1))) return null;
                          return <button key={p} onClick={() => setPage(p)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', background: p === safePage ? '#005172' : '#fff', color: p === safePage ? '#fff' : '#31434E', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>{p + 1}</button>;
                        })}
                        <button onClick={() => setPage(p => Math.min(totalPages - 1, p + 1))} disabled={safePage >= totalPages - 1} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: safePage >= totalPages - 1 ? '#f5f4f0' : '#fff', color: safePage >= totalPages - 1 ? '#dad7cb' : '#31434E', cursor: safePage >= totalPages - 1 ? 'default' : 'pointer', fontSize: 12, fontWeight: 600 }}>Next →</button>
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
                  <Button size="sm" onClick={() => {
                    printContent('Asset Requests', `<table><thead><tr><th>ID</th><th>Employee</th><th>Asset</th><th>Qty</th><th>Purpose</th><th>Status</th></tr></thead>
                    <tbody>${requests.map(r => `<tr><td>${r.id}</td><td>${r.empName}</td><td>${r.assetType}</td><td>${r.quantity}</td><td>${r.purpose}</td><td><span class="badge badge-${r.status === 'APPROVED' || r.status === 'ISSUED' ? 'green' : r.status === 'DEPT_REJ' || r.status === 'FINAL_REJ' ? 'red' : 'gold'}">${STATUS_LABEL[r.status]}</span></td></tr>`).join('')}</tbody></table>`);
                  }} />
                  <Button variant="primary" onClick={() => { setEditId(null); setShowForm('request'); }}>+ New Request</Button>
                </div>
              </div>

              {/* Status Matrix */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 8, marginBottom: 16 }}>
                <button data-inner-kpi onClick={() => setReqFilter('all')}
                  style={{
                    padding: '8px 4px', borderRadius: 10, border: `2px solid ${reqFilter === 'all' ? '#7A3B13' : 'var(--border)'}`,
                    background: reqFilter === 'all' ? 'rgba(122,59,19,0.1)' : 'transparent', cursor: 'pointer', textAlign: 'center',
                  }}>
                  <div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: '#7A3B13' }}>{requests.length}</div>
                  <div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)', lineHeight: 1.3 }}>All</div>
                </button>
                {STATUS_FLOW.map(s => {
                  const count = requests.filter(r => r.status === s.code).length;
                  return (
                    <button data-inner-kpi key={s.code} onClick={() => setReqFilter(s.code)}
                      style={{
                        padding: '8px 4px', borderRadius: 10, border: `2px solid ${reqFilter === s.code ? s.color : 'var(--border)'}`,
                        background: reqFilter === s.code ? s.bg : 'transparent', cursor: 'pointer', textAlign: 'center',
                      }}>
                      <div data-metric-value style={{ fontSize: 20, fontWeight: 700, color: s.color }}>{count}</div>
                      <div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)', lineHeight: 1.3 }}>{s.label}</div>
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
                      borderLeft: `4px solid ${r.priority === 'Urgent' ? '#A32A22' : r.priority === 'High' ? '#C46A34' : r.priority === 'Medium' ? '#7A3B13' : '#767266'}`,
                    }}>
                      {/* Row 1: Header */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 6 }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 700, fontSize: 14 }}>{r.empName}</span>
                            <span style={{ fontSize: 12, color: '#7A3B13' }}>{r.assetCat} › {r.assetType} × {r.quantity}</span>
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 1 }}>
                            {r.dept} · {r.purpose}{r.tripName ? ` · ${r.tripName}` : ''}
                          </div>
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 1 }}>
                            {r.requiredDate}{r.returnDate ? ` → ${r.returnDate}` : ''} · {statusBadge(r.priority)}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                          {statusBadge(sl)}
                        </div>
                      </div>

                      {/* Row 2: Workflow Approvers */}
                      <div style={{ display: 'flex', gap: 16, marginTop: 8, fontSize: 12, color: 'var(--muted)', flexWrap: 'wrap' }}>
                        <span>Dept Head: <strong style={{ color: r.deptHead ? 'var(--text-main)' : '#999' }}>{r.deptHead || '—'}</strong>
                          {r.deptHeadApproval && <span style={{ color: '#1F6E43' }}> ✓ {r.deptHeadApproval.date}</span>}
                        </span>
                        <span>Final Mgr: <strong style={{ color: r.finalManager ? 'var(--text-main)' : '#999' }}>{r.finalManager || '—'}</strong>
                          {r.finalApproval && <span style={{ color: '#1F6E43' }}> ✓ {r.finalApproval.date}</span>}
                        </span>
                      </div>

                      {/* Row 3: Timeline */}
                      {r.timeline && (
                        <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 12, color: 'var(--muted)', flexWrap: 'wrap' }}>
                          <span>Created: <strong>{r.timeline.createdAt}</strong></span>
                          {r.timeline.deptReviewedAt && <span>Dept Reviewed: <strong>{r.timeline.deptReviewedAt}</strong></span>}
                          {r.timeline.finalActionedAt && <span>Final Actioned: <strong>{r.timeline.finalActionedAt}</strong></span>}
                        </div>
                      )}

                      {/* Row 4: Audit Log */}
                      {r.auditLog && r.auditLog.length > 0 && (
                        <div style={{ marginTop: 6, padding: '6px 8px', background: 'var(--fac-surface-2)', borderRadius: 6, fontSize: 12 }}>
                          <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--text-sub)' }}>Audit Trail</div>
                          {r.auditLog.map((a, i) => (
                            <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 2 }}>
                              <span style={{ color: '#7A3B13', whiteSpace: 'nowrap' }}>{a.date}</span>
                              <span style={{ fontWeight: 600 }}>{a.user}</span>
                              <span style={{ color: 'var(--fac-primary)' }}>{a.action}</span>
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
                            <Button size="sm" variant="success"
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
                              }}>Endorse</Button>
                            <Button size="sm" variant="danger"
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
                              }}>Reject</Button>
                          </>
                        )}

                        {/* Final Mgr: Approve / Reject */}
                        {r.status === 'PEND_FINAL' && isFinalMgr && (
                          <>
                            <Button size="sm" variant="success"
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
                              }}>Approve</Button>
                            <Button size="sm" variant="danger"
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
                              }}>Reject</Button>
                          </>
                        )}

                        {/* Issue (admin only when APPROVED) */}
                        {r.status === 'APPROVED' && isAdmin && (
                          <Button size="sm" variant="success"
                            onClick={() => {
                              setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'ISSUED', issuedDate: today() } : x));
                              addActivity('Assigned', `${r.assetType} × ${r.quantity} issued`, currentUser?.name || '', `To: ${r.empName} for ${r.purpose}`, r.id);
                            }}>Issue</Button>
                        )}

                        {/* Mark Returned */}
                        {r.status === 'ISSUED' && (
                          <Button size="sm" variant="primary"
                            onClick={() => {
                              setRequests(prev => prev.map(x => x.id === r.id ? { ...x, status: 'RETURNED', returnedDate: today() } : x));
                              addActivity('Returned', `${r.assetType} × ${r.quantity} returned`, currentUser?.name || '', `From: ${r.empName}`, r.id);
                            }}>Mark Returned</Button>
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
                      padding: '7px 14px', borderRadius: 10, border: '1.5px solid var(--fac-line)',
                      fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                      background: 'var(--fac-surface-2)', transition: 'all 0.15s',
                    }}
                    onFocus={e => { e.target.style.borderColor = '#A32A22'; e.target.style.background = '#fff'; }}
                    onBlur={e => { e.target.style.borderColor = '#e0e9ef'; e.target.style.background = '#fbfaf5'; }}
                  />
                  <Button variant="primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Equipment</Button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...adventureCats].map(c => (
                  <button key={c} onClick={() => setShowAdvCat(c === 'All' ? '' : c)}
                    style={{
                      padding: '5px 14px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                      border: `1.5px solid ${(c === 'All' && !showAdvCat) || showAdvCat === c ? '#A32A22' : '#e0e9ef'}`,
                      background: (c === 'All' && !showAdvCat) || showAdvCat === c ? 'rgba(184,49,40,0.08)' : 'transparent',
                      color: (c === 'All' && !showAdvCat) || showAdvCat === c ? '#A32A22' : '#5F5B50', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    {c === 'All' ? 'All' : c.replace('Adventure - ', '')}
                  </button>
                ))}
              </div>

              <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f1ec', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: '"Almarai","Segoe UI",Arial,sans-serif' }}>
                    <thead>
                      <tr style={{ background: 'var(--fac-danger)', color: '#fff' }}>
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
                            padding: '10px 10px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap',
                            cursor: 'pointer', userSelect: 'none', letterSpacing: '0.02em',
                            borderBottom: '3px solid rgba(255,255,255,0.08)',
                            background: safetySortCol === col.key ? 'rgba(255,255,255,0.08)' : 'transparent',
                          }}>
                            {col.label} {safetySortCol === col.key ? (safetySortDir === 'asc' ? '↑' : '↓') : ''}
                          </th>
                        ))}
                        <th style={{ padding: '10px 10px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>Actions</th>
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
                              background: i % 2 === 0 ? '#fff' : '#fef2f0',
                              cursor: 'pointer', transition: 'background 0.12s',
                              borderBottom: '1px solid #f6f4ef',
                            }}
                              onClick={() => setDetailAsset(a)}
                              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#fef2f0'}
                              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = i % 2 === 0 ? '#fff' : '#fef2f0'}
                            >
                              <td style={{ padding: '9px 10px', fontWeight: 700, color: 'var(--fac-danger)', fontSize: 12, whiteSpace: 'nowrap' }}>{a.id}</td>
                              <td style={{ padding: '9px 10px', fontWeight: 600, color: 'var(--fac-text)' }}>
                                {a.name}
                                {isExpired && <span style={{ marginLeft: 5, color: 'var(--fac-danger)', fontSize: 12 }}>⚠</span>}
                                {a.minStock > 0 && a.qty <= a.minStock && <span style={{ marginLeft: 4, color: '#C46A34', fontSize: 12 }}>⚠</span>}
                              </td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-danger)', fontSize: 12, whiteSpace: 'nowrap' }}>{a.cat.replace('Adventure - ', '')}</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text)', fontSize: 12, whiteSpace: 'nowrap' }}>{a.subcat}</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.location}>{a.location || '—'}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 700, color: a.minStock > 0 && a.qty <= a.minStock ? '#A32A22' : '#1F6E43', fontSize: 14 }}>{a.qty} <span style={{ fontWeight: 400, color: 'var(--fac-text-mute)', fontSize: 12 }}>{a.unit || 'pcs'}</span></td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.condition)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center', color: 'var(--fac-text-sub)', fontSize: 12 }}>{a.usageCount || 0}x</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap' }}>{a.lastInspected || '—'}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', fontSize: 12 }}>
                                {a.safetyExpiry ? (
                                  <span style={{ color: isExpired ? '#A32A22' : '#1F6E43', fontWeight: isExpired ? 700 : 400 }}>{a.safetyExpiry}</span>
                                ) : '—'}
                              </td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                                <span style={{
                                  padding: '2px 8px', borderRadius: 6, fontSize: 12, fontWeight: 600,
                                  background: a.safetyCertStatus === 'Valid' ? 'rgba(31,110,67,0.1)' :
                                    a.safetyCertStatus === 'Expired' ? 'rgba(184,49,40,0.1)' : 'rgba(210,112,51,0.1)',
                                  color: a.safetyCertStatus === 'Valid' ? '#1F6E43' :
                                    a.safetyCertStatus === 'Expired' ? '#A32A22' : '#C46A34',
                                }}>{a.safetyCertStatus || 'N/A'}</span>
                              </td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.status)}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                                <span style={{ display: 'flex', gap: 4 }}>
                                  <button style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', fontSize: 12, cursor: 'pointer', color: 'var(--fac-text-sub)' }}
                                    onClick={e => { e.stopPropagation(); setEditId(a.id); setShowForm('asset'); }}>Edit</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#f0fdf4', fontSize: 12, cursor: 'pointer', color: '#1F6E43' }}
                                    onClick={e => { e.stopPropagation(); setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x)); addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id); }}>Issue</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fef2f0', fontSize: 12, cursor: 'pointer', color: 'var(--fac-danger)' }}
                                    onClick={e => { e.stopPropagation(); if (confirm(`Delete "${a.name}"?`)) { setAssets(prev => prev.filter(x => x.id !== a.id)); addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id); } }}>Del</button>
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  {assets.filter(a => adventureCats.includes(a.cat) && (!showAdvCat || a.cat === showAdvCat)).length === 0 && (
                    <div style={{ padding: 40, textAlign: 'center', color: 'var(--fac-text-mute)', fontSize: 14 }}>No equipment found</div>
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
                      padding: '7px 14px', borderRadius: 10, border: '1.5px solid var(--fac-line)',
                      fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                      background: 'var(--fac-surface-2)', transition: 'all 0.15s',
                    }}
                    onFocus={e => { e.target.style.borderColor = '#1F6E43'; e.target.style.background = '#fff'; }}
                    onBlur={e => { e.target.style.borderColor = '#e0e9ef'; e.target.style.background = '#fbfaf5'; }}
                  />
                  <Button variant="primary" onClick={() => { setEditId(null); setShowForm('asset'); }}>+ Add Equipment</Button>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
                {['All', ...adventureCats].map(c => (
                  <button key={c} onClick={() => setCatFilter(c)}
                    style={{
                      padding: '5px 14px', borderRadius: 20, fontSize: 12, fontWeight: 600,
                      border: `1.5px solid ${catFilter === c ? '#1F6E43' : '#e0e9ef'}`,
                      background: catFilter === c ? 'rgba(31,110,67,0.08)' : 'transparent',
                      color: catFilter === c ? '#1F6E43' : '#5F5B50', cursor: 'pointer', transition: 'all 0.15s',
                    }}>
                    {c === 'All' ? 'All' : c.replace('Adventure - ', '').replace(' &', ',')}
                  </button>
                ))}
              </div>

              <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f1ec', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: '"Almarai","Segoe UI",Arial,sans-serif' }}>
                    <thead>
                      <tr style={{ background: '#1F6E43', color: '#fff' }}>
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
                            padding: '10px 10px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap',
                            cursor: 'pointer', userSelect: 'none', letterSpacing: '0.02em',
                            borderBottom: '3px solid rgba(255,255,255,0.08)',
                            background: advSortCol === col.key ? 'rgba(255,255,255,0.08)' : 'transparent',
                          }}>
                            {col.label} {advSortCol === col.key ? (advSortDir === 'asc' ? '↑' : '↓') : ''}
                          </th>
                        ))}
                        <th style={{ padding: '10px 10px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.02em' }}>Actions</th>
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
                              borderBottom: '1px solid #f6f4ef',
                            }}
                              onClick={() => setDetailAsset(a)}
                              onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f0fdf4'}
                              onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = i % 2 === 0 ? '#fff' : '#f0fdf4'}
                            >
                              <td style={{ padding: '9px 10px', fontWeight: 700, color: '#1F6E43', fontSize: 12, whiteSpace: 'nowrap' }}>{a.id}</td>
                              <td style={{ padding: '9px 10px', fontWeight: 600, color: 'var(--fac-text)' }}>
                                {a.name}
                                {isExpired && <span style={{ marginLeft: 5, color: 'var(--fac-danger)', fontSize: 12 }}>⚠</span>}
                                {a.minStock > 0 && a.qty <= a.minStock && <span style={{ marginLeft: 4, color: '#C46A34', fontSize: 12 }}>⚠</span>}
                              </td>
                              <td style={{ padding: '9px 10px', color: '#1F6E43', fontSize: 12, whiteSpace: 'nowrap' }}>{a.cat.replace('Adventure - ', '')}</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text)', fontSize: 12, whiteSpace: 'nowrap' }}>{a.subcat}</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.location}>{a.location || '—'}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 700, color: a.minStock > 0 && a.qty <= a.minStock ? '#A32A22' : '#1F6E43', fontSize: 14 }}>{a.qty} <span style={{ fontWeight: 400, color: 'var(--fac-text-mute)', fontSize: 12 }}>{a.unit || 'pcs'}</span></td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.condition)}</td>
                              <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap', color: a.purchaseCost ? '#2e2818' : '#8da6b5', fontSize: 12 }}>{a.purchaseCost ? formatCurrency(a.purchaseCost) : '—'}</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap' }}>{a.purchaseDate || '—'}</td>
                              <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap', maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis' }} title={a.supplier || ''}>{a.supplier || '—'}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', fontSize: 12 }}>
                                {a.safetyExpiry ? (
                                  <span style={{ color: isExpired ? '#A32A22' : '#1F6E43', fontWeight: isExpired ? 700 : 400 }}>{a.safetyExpiry}</span>
                                ) : '—'}
                              </td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(a.status)}</td>
                              <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                                <span style={{ display: 'flex', gap: 4 }}>
                                  <button style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', fontSize: 12, cursor: 'pointer', color: 'var(--fac-text-sub)' }}
                                    onClick={e => { e.stopPropagation(); setEditId(a.id); setShowForm('asset'); }}>Edit</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#f0fdf4', fontSize: 12, cursor: 'pointer', color: '#1F6E43' }}
                                    onClick={e => { e.stopPropagation(); setAssets(prev => prev.map(x => x.id === a.id ? { ...x, status: 'In Use', assignedEmp: currentUser?.name || '' } : x)); addActivity('Assigned', a.name, currentUser?.name || '', 'Issued', a.id); }}>Issue</button>
                                  <button style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fef2f0', fontSize: 12, cursor: 'pointer', color: 'var(--fac-danger)' }}
                                    onClick={e => { e.stopPropagation(); if (confirm(`Delete "${a.name}"?`)) { setAssets(prev => prev.filter(x => x.id !== a.id)); addActivity('Deleted', a.name, currentUser?.name || '', 'Asset deleted', a.id); } }}>Del</button>
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  {assets.filter(a => adventureCats.includes(a.cat) && (catFilter === 'All' || a.cat === catFilter)).length === 0 && (
                    <div style={{ padding: 40, textAlign: 'center', color: 'var(--fac-text-mute)', fontSize: 14 }}>No equipment found</div>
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
                  <Button size="sm" onClick={() => {
                    printContent('Inspection Records', `<table><thead><tr><th>Asset</th><th>Inspector</th><th>Date</th><th>Condition</th><th>Status</th><th>Next Inspection</th></tr></thead>
                    <tbody>${filteredInspections.map(i => `<tr><td>${i.assetName}</td><td>${i.inspector}</td><td>${i.date}</td><td>${i.condition}</td><td><span class="badge badge-${i.status === 'Pass' ? 'green' : i.status === 'Fail' ? 'red' : 'gold'}">${i.status}</span></td><td>${i.nextInspection}</td></tr>`).join('')}</tbody></table>`);
                  }} />
                  <Button variant="primary" onClick={() => { setEditId(null); setShowForm('inspection'); }}>+ New Inspection</Button>
                </div>
              </div>

              {/* Summary Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 12, marginBottom: 16 }}>
                <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #1F6E43' }}><div data-metric-value style={{ fontSize: 24, fontWeight: 700, color: '#1F6E43' }}>{inspections.filter(i => i.status === 'Pass').length}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Passed</div></div>
                <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid #C46A34' }}><div data-metric-value style={{ fontSize: 24, fontWeight: 700, color: '#C46A34' }}>{inspections.filter(i => i.status === 'Requires Repair').length}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Requires Repair</div></div>
                <div data-inner-kpi className="card-sm" style={{ textAlign: 'center', borderTop: '3px solid var(--fac-danger)' }}><div data-metric-value style={{ fontSize: 24, fontWeight: 700, color: 'var(--fac-danger)' }}>{inspections.filter(i => i.status === 'Fail').length}</div><div data-metric-label style={{ fontSize: 12, color: 'var(--text-sub)' }}>Failed</div></div>
              </div>

              {/* Filters */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={inspFilter} onChange={e => setInspFilter(e.target.value)}
                  style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12 }}>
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
                    padding: '7px 14px', borderRadius: 10, border: '1.5px solid var(--fac-line)',
                    fontSize: 12, width: 220, outline: 'none', fontFamily: 'inherit',
                    background: 'var(--fac-surface-2)', transition: 'all 0.15s',
                  }}
                  onFocus={e => { e.target.style.borderColor = '#C46A34'; e.target.style.background = '#fff'; }}
                  onBlur={e => { e.target.style.borderColor = '#e0e9ef'; e.target.style.background = '#fbfaf5'; }}
                />
              </div>

              {/* Inspections Table */}
              <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f1ec', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
                <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 400px)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, fontFamily: '"Almarai","Segoe UI",Arial,sans-serif' }}>
                    <thead>
                      <tr style={{ background: '#C46A34', color: '#fff' }}>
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
                            padding: '10px 10px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap',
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
                          background: idx % 2 === 0 ? '#fff' : '#fef2f0',
                          cursor: 'pointer', transition: 'background 0.12s',
                          borderBottom: '1px solid #f6f4ef',
                        }}
                          onClick={() => setDetailAsset(assets.find(a => a.id === i.assetId) || null)}
                          onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#fef2f0'}
                          onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = idx % 2 === 0 ? '#fff' : '#fef2f0'}
                        >
                          <td style={{ padding: '9px 10px', fontWeight: 600, color: 'var(--fac-text)' }}>{i.assetName}</td>
                          <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12 }}>{i.inspector}</td>
                          <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap' }}>{i.date}</td>
                          <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(i.condition)}</td>
                          <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>{statusBadge(i.status)}</td>
                          <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, whiteSpace: 'nowrap' }}>{i.nextInspection || '—'}</td>
                          <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={i.findings}>{i.findings || '—'}</td>
                          <td style={{ padding: '9px 10px', color: 'var(--fac-text-sub)', fontSize: 12, maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis' }} title={i.action}>{i.action || '—'}</td>
                        </tr>
                      ))}
                      {filteredInspections.length === 0 && (
                        <tr>
                          <td colSpan={8} style={{ textAlign: 'center', padding: 40, color: 'var(--fac-text-mute)', fontSize: 14 }}>No inspections found</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                  {filteredInspections.length > PAGE_SIZE && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 14px', borderTop: '1px solid var(--fac-line)', background: '#fff' }}>
                      <span style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>{filteredInspections.length} inspections · Page {inspPage + 1} of {inspTotalPages}</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button onClick={() => setInspPage(p => Math.max(0, p - 1))} disabled={inspPage === 0} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: inspPage === 0 ? '#f5f4f0' : '#fff', color: inspPage === 0 ? '#dad7cb' : '#31434E', cursor: inspPage === 0 ? 'default' : 'pointer', fontSize: 12, fontWeight: 600 }}>← Prev</button>
                        {[0, 1, 2].map(i => {
                          const p = Math.min(Math.max(0, inspPage - 1) + i, inspTotalPages - 1);
                          if (p < 0 || p >= inspTotalPages || (i > 0 && p <= Math.max(0, inspPage - 1))) return null;
                          return <button key={p} onClick={() => setInspPage(p)} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', background: p === inspPage ? '#C46A34' : '#fff', color: p === inspPage ? '#fff' : '#31434E', cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>{p + 1}</button>;
                        })}
                        <button onClick={() => setInspPage(p => Math.min(inspTotalPages - 1, p + 1))} disabled={inspPage >= inspTotalPages - 1} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: inspPage >= inspTotalPages - 1 ? '#f5f4f0' : '#fff', color: inspPage >= inspTotalPages - 1 ? '#dad7cb' : '#31434E', cursor: inspPage >= inspTotalPages - 1 ? 'default' : 'pointer', fontSize: 12, fontWeight: 600 }}>Next →</button>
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
                <Button size="sm" onClick={() => {
                  printContent('Asset History Log', `<table><thead><tr><th>Date</th><th>Asset</th><th>Action</th><th>User</th><th>Details</th></tr></thead>
                  <tbody>${history.map(h => `<tr><td>${h.date}</td><td>${h.assetName}</td><td><span class="badge badge-blue">${h.action}</span></td><td>${h.user}</td><td>${h.details}</td></tr>`).join('')}</tbody></table>`);
                }} />
              </div>

              {/* Summary */}
              <div style={{ display: 'flex', gap: 12, marginBottom: 16, fontSize: 12, flexWrap: 'wrap' }}>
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
                  <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 12 }}>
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
                    <div style={{ display: 'flex', gap: 8, color: 'var(--muted)', fontSize: 12 }}>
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
              { type: 'Purchase', color: '#1F6E43', icon: '' },
              { type: 'Inspection', color: '#C46A34', icon: '' },
              { type: 'Maintenance', color: '#005172', icon: '' },
              { type: 'Transfer', color: '#7A3B13', icon: '' },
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
                    <Button variant="primary" style={{ fontSize: 12, padding: '4px 12px' }} onClick={() => {
                      if (!detailForm) return;
                      setAssets(prev => prev.map(a => a.id === detailForm.id ? detailForm : a));
                      setDetailAsset(detailForm);
                      setEditingDetail(false);
                      setDetailForm(null);
                      addActivity('Updated', detailForm.name, currentUser?.name || '', 'Asset details edited', detailForm.id);
                    }}>Save</Button>
                    <Button size="sm" style={{ fontSize: 12 }} onClick={() => { setEditingDetail(false); setDetailForm(null); }}>Cancel</Button>
                  </>
                ) : (
                  <Button size="sm" style={{ fontSize: 12 }} onClick={() => { setDetailForm({ ...detailAsset }); setEditingDetail(true); }}>Edit</Button>
                )}
                <button className="form-close" onClick={() => { setDetailAsset(null); setEditingDetail(false); setDetailForm(null); }}>&times;</button>
              </div>
            </div>
            <div style={{ padding: 16, fontSize: 12 }}>
              {/* QR Code section */}
              <div style={{ display: 'flex', gap: 16, marginBottom: 16, padding: 12, background: 'var(--fac-surface-2)', borderRadius: 10, border: '1px solid var(--fac-line)', alignItems: 'center' }}>
                <QRCodeImage assetId={(detailForm || detailAsset).id} size={80} style={{ borderRadius: 6, border: '1px solid var(--fac-line)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>QR Code</div>
                  <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 6, wordBreak: 'break-all' }}>
                    {getAssetQRUrl((detailForm || detailAsset).id)}
                  </div>
                  <button onClick={async () => {
                    const asset = detailForm || detailAsset;
                    const qrDataUrl = await generateQRDataURL(getAssetQRUrl(asset.id), 200);
                    const w = window.open('', '_blank');
                    if (!w) return;
                    w.document.write(`<!DOCTYPE html><html><head><title>QR Label - ${asset.name}</title><style>body{font-family:system-ui;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0;background:#fff}.label{text-align:center;padding:24px;border:2px dashed #005172;border-radius:12px;max-width:300px}img{width:200px;height:200px;display:block;margin:0 auto 12px}h2{margin:0 0 4px;font-size:16px;color:#2e2818}.id{font-size:14px;color:#A85622;font-weight:700;margin-bottom:4}.dept{font-size:12px;color:#767266;margin-bottom:2}.cat{font-size:12px;color:#A7A296}.logo{font-size:20px;font-weight:800;color:#4B471A;margin-bottom:8}</style></head><body><div class="label"><div class="logo">FAC</div><img src="${qrDataUrl}" alt="QR"/><h2>${asset.name}</h2><div class="id">${asset.id}</div><div class="dept">${asset.dept || ''}</div><div class="cat">${asset.cat}</div></div><script>window.print()</script></body></html>`);
                    w.document.close();
                  }} style={{ padding: '4px 12px', background: 'var(--fac-primary)', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>Print Label</button>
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
  fontSize: 12, fontFamily: 'inherit', textAlign: 'right', boxSizing: 'border-box',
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

  const barColors = ['#005172','#A85622','#282313','#C46A34','#7A3B13','#1F6E43','#126B93','#4B471A'];

  return (
    <div style={{ padding: 16 }}>
      {/* Tab Bar */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 20, borderBottom: '2px solid var(--fac-line)', paddingBottom: 0 }}>
        {([['analytics','Analytics & Charts'],['filter','Advanced Filter'],['export','Export & Bulk']] as const).map(([id,label]) => (
          <button key={id} onClick={() => setActiveTab(id)}
            style={{ padding: '10px 20px', border: 'none', background: activeTab === id ? '#005172' : 'transparent', color: activeTab === id ? '#fff' : '#767266', cursor: 'pointer', fontSize: 14, fontWeight: 600, borderRadius: '8px 8px 0 0', transition: 'all .15s' }}>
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
              ['Total Value', `AED ${(totalValue/1000).toFixed(0)}K`, '#1F6E43'],
              ['Total Cost', `AED ${(totalCost/1000).toFixed(0)}K`, '#282313'],
              ['Categories', uniqueCats.length, '#126B93'],
              ['Departments', deptDist.length, '#C46A34'],
            ] as [string, string | number, string][]).map(([lbl, val, color]) => (
              <div data-inner-kpi key={lbl} style={{ background: '#fff', borderRadius: 10, padding: '14px 16px', border: '1px solid var(--fac-line)' }}>
                <div data-metric-label style={{ fontSize: 12, color: 'var(--fac-text-mute)', fontWeight: 600, marginBottom: 4 }}>{lbl}</div>
                <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color }}>{val}</div>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* Value by Category */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>Value by Category</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {catTotals.slice(0, 8).map(([cat, val], i) => (
                  <div key={cat}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#31434E' }}>{cat}</span>
                      <span style={{ color: 'var(--fac-text-sub)' }}>AED {(val/1000).toFixed(0)}K</span>
                    </div>
                    <div style={{ height: 8, background: 'var(--fac-surface-2)', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(val/maxVal)*100}%`, background: barColors[i % barColors.length], borderRadius: 6, transition: 'width .5s ease' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Status Distribution */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>Status Distribution</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {statusDist.map(([status, count]) => (
                  <div key={status}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#31434E' }}>{status}</span>
                      <span style={{ color: 'var(--fac-text-sub)' }}>{count} ({((count/assets.length)*100).toFixed(0)}%)</span>
                    </div>
                    <div style={{ height: 8, background: 'var(--fac-surface-2)', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(count/assets.length)*100}%`, background: 'var(--fac-accent)', borderRadius: 6, transition: 'width .5s ease' }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Condition Breakdown */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>Condition</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {condDist.map(([cond, count]) => (
                  <div key={cond}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#31434E' }}>{cond}</span>
                      <span style={{ color: 'var(--fac-text-sub)' }}>{count}</span>
                    </div>
                    <div style={{ height: 8, background: 'var(--fac-surface-2)', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(count/(condDist.reduce((s,[,c]) => s + c, 0)))*100}%`, background: 'var(--fac-primary)', borderRadius: 6 }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Department Distribution */}
            <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 16 }}>
              <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>By Department</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {deptDist.map(([dept, count]) => (
                  <div key={dept}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, color: '#31434E' }}>{dept}</span>
                      <span style={{ color: 'var(--fac-text-sub)' }}>{count}</span>
                    </div>
                    <div style={{ height: 8, background: 'var(--fac-surface-2)', borderRadius: 6, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${(count/assets.length)*100}%`, background: '#282313', borderRadius: 6 }} />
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
        <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 16px 0', color: 'var(--fac-text)' }}>Advanced Filters</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#31434E', marginBottom: 4 }}>Purchase Date From</label>
              <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#31434E', marginBottom: 4 }}>Purchase Date To</label>
              <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#31434E', marginBottom: 4 }}>Category</label>
              <select value={selCats[0] || ''} onChange={e => setSelCats(e.target.value ? [e.target.value] : [])}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12, fontFamily: 'inherit' }}>
                <option value="">All Categories</option>
                {uniqueCats.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#31434E', marginBottom: 4 }}>Min Value (AED)</label>
              <input type="number" value={minVal} onChange={e => setMinVal(e.target.value)} placeholder="0"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#31434E', marginBottom: 4 }}>Max Value (AED)</label>
              <input type="number" value={maxValFilter} onChange={e => setMaxValFilter(e.target.value)} placeholder="999999"
                style={{ width: '100%', padding: '8px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', fontSize: 12, fontFamily: 'inherit' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button onClick={() => { setDateFrom(''); setDateTo(''); setMinVal(''); setMaxValFilter(''); setSelCats([]); }}
                style={{ padding: '8px 16px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)', width: '100%' }}>
                Clear Filters
              </button>
            </div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 8 }}>
            Showing {dateFiltered.length} of {assets.length} assets
          </div>
          {dateFiltered.length > 0 && (
            <div style={{ maxHeight: 300, overflowY: 'auto', marginTop: 12, border: '1px solid var(--fac-line)', borderRadius: 10 }}>
              <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ background: 'var(--fac-surface-2)', position: 'sticky', top: 0 }}>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#31434E', borderBottom: '1px solid var(--fac-line)' }}>ID</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#31434E', borderBottom: '1px solid var(--fac-line)' }}>Name</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#31434E', borderBottom: '1px solid var(--fac-line)' }}>Category</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#31434E', borderBottom: '1px solid var(--fac-line)' }}>Status</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#31434E', borderBottom: '1px solid var(--fac-line)' }}>Value</th>
                    <th style={{ padding: '8px 10px', textAlign: 'left', fontWeight: 600, color: '#31434E', borderBottom: '1px solid var(--fac-line)' }}>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {dateFiltered.map(a => (
                    <tr key={a.id} style={{ borderBottom: '1px solid #f5f4f0' }}>
                      <td style={{ padding: '6px 10px', fontWeight: 600, color: 'var(--fac-primary)' }}>{a.id}</td>
                      <td style={{ padding: '6px 10px', color: 'var(--fac-text)' }}>{a.name}</td>
                      <td style={{ padding: '6px 10px', color: 'var(--fac-text-sub)' }}>{a.cat}</td>
                      <td style={{ padding: '6px 10px' }}>{statusBadge(a.status)}</td>
                      <td style={{ padding: '6px 10px', color: '#31434E' }}>AED {(a.value || 0).toLocaleString()}</td>
                      <td style={{ padding: '6px 10px', color: 'var(--fac-text-mute)', fontSize: 12 }}>{a.purchaseDate}</td>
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
          <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 20 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>Export Data</h3>
            <p style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 16 }}>Export {filteredAssets.length} filtered assets to CSV format. Includes all fields.</p>
            <button onClick={exportCSV}
              style={{ padding: '10px 24px', background: 'var(--fac-primary)', color: '#fff', border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
              Export CSV ({filteredAssets.length} assets)
            </button>
          </div>
          <div style={{ background: '#fff', borderRadius: 10, border: '1px solid var(--fac-line)', padding: 20 }}>
            <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 12px 0', color: 'var(--fac-text)' }}>Bulk Status Update</h3>
            <p style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginBottom: 16 }}>Update status for all {filteredAssets.length} filtered assets at once.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {['Active','In Maintenance','Available','Damaged','Retired'].map(s => (
                <button key={s} onClick={() => {
                  if (!confirm(`Set all ${filteredAssets.length} filtered assets to "${s}"?`)) return;
                  onBulkStatusUpdate(s, filteredAssets.map(a => a.id));
                }}
                  style={{ padding: '7px 14px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#31434E' }}>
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
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#2e2818', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Asset #</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Description</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Category</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Status</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Next Maint.</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {assets.filter(a => a.nextMaint).map((a, i) => (
              <tr key={a.id} style={{ background: i % 2 === 0 ? '#fff' : '#fbfaf5', borderBottom: '1px solid #f6f4ef' }}>
                <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--fac-primary)', fontFamily: 'monospace' }}>{a.id}</td>
                <td style={{ padding: '10px 12px', fontWeight: 500, color: 'var(--fac-text)' }}>{a.name}</td>
                <td style={{ padding: '10px 12px', color: 'var(--fac-text-sub)' }}>{a.cat}</td>
                <td style={{ padding: '10px 12px' }}>
                  <span style={{ padding: '2px 8px', borderRadius: 6, fontSize: 12, fontWeight: 600, background: '#FCF4C7', color: '#914103' }}>Pending</span>
                </td>
                <td style={{ padding: '10px 12px', color: 'var(--fac-text-mute)', fontSize: 12 }}>{a.nextMaint}</td>
                <td style={{ padding: '10px 12px' }}>
                  <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>View</button>
                </td>
              </tr>
            ))}
            {assets.filter(a => a.nextMaint).length === 0 && (
              <tr><td colSpan={6} style={{ padding: 40, textAlign: 'center', color: 'var(--fac-text-mute)' }}>No work orders found</td></tr>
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
          background: '#fff', borderRadius: 10, border: `2px solid ${warrantyFilter === 'active' ? '#1C7D4B' : '#e8e7e3'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'active' ? '0 2px 8px rgba(28,125,75,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#E6F5EB', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1C7D4B' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/></svg>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#1C7D4B' }}>Active Warranties</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: 'var(--fac-text)', lineHeight: 1 }}>{activeWarranties.length}</div>
          <div data-metric-caption style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 2 }}>Currently covered</div>
        </div>
        
        <div data-inner-kpi onClick={() => setWarrantyFilter('expired')} style={{ 
          background: '#fff', borderRadius: 10, border: `2px solid ${warrantyFilter === 'expired' ? '#A32A22' : '#e8e7e3'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'expired' ? '0 2px 8px rgba(184,49,40,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#FCE8E5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fac-danger)' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M15 9l-6 6"/><path d="M9 9l6 6"/></svg>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-danger)' }}>Expired Warranties</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: 'var(--fac-text)', lineHeight: 1 }}>{expiredWarranties.length}</div>
          <div data-metric-caption style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 2 }}>Period ended</div>
        </div>
        
        <div data-inner-kpi onClick={() => setWarrantyFilter('expiring')} style={{ 
          background: '#fff', borderRadius: 10, border: `2px solid ${warrantyFilter === 'expiring' ? '#C46A34' : '#e8e7e3'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'expiring' ? '0 2px 8px rgba(210,112,51,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#FCF4C7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#C46A34' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#C46A34' }}>Expiring Soon</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: 'var(--fac-text)', lineHeight: 1 }}>{expiringSoon.length}</div>
          <div data-metric-caption style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 2 }}>Within 30 days</div>
        </div>
        
        <div data-inner-kpi onClick={() => setWarrantyFilter('claims')} style={{ 
          background: '#fff', borderRadius: 10, border: `2px solid ${warrantyFilter === 'claims' ? '#7A3B13' : '#e8e7e3'}`, 
          padding: '12px 16px', cursor: 'pointer', transition: 'all 0.15s',
          boxShadow: warrantyFilter === 'claims' ? '0 2px 8px rgba(122,59,19,0.15)' : '0 1px 3px rgba(0,0,0,0.04)'
        }}>
          <div data-metric-label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <div style={{ width: 24, height: 24, borderRadius: 6, background: '#F3E3DB', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#7A3B13' }}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="14" height="14"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8"/><path d="M8 17h5"/></svg>
            </div>
            <span style={{ fontSize: 12, fontWeight: 600, color: '#7A3B13' }}>Warranty Claims</span>
          </div>
          <div data-metric-value style={{ fontSize: 24, fontWeight: 800, color: 'var(--fac-text)', lineHeight: 1 }}>{pendingClaims}</div>
          <div data-metric-caption style={{ fontSize: 12, color: 'var(--fac-text-sub)', marginTop: 2 }}>Pending/in progress</div>
        </div>
      </div>
      
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}> Warranties {warrantyFilter !== 'all' ? `(${warrantyFilter})` : ''}</div>
        {warrantyFilter !== 'all' && (
          <button onClick={() => setWarrantyFilter('all')} style={{ padding: '4px 12px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>Clear Filter</button>
        )}
      </div>
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#2e2818', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Asset #</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Description</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Category</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Warranty Until</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Status</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredWarrantyAssets.map((a, i) => {
              const isExpired = a.warranty && a.warranty < today();
              return (
                <tr key={a.id} style={{ background: i % 2 === 0 ? '#fff' : '#fbfaf5', borderBottom: '1px solid #f6f4ef' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--fac-primary)', fontFamily: 'monospace' }}>{a.id}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 500, color: 'var(--fac-text)' }}>{a.name}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--fac-text-sub)' }}>{a.cat}</td>
                  <td style={{ padding: '10px 12px', color: isExpired ? '#A32A22' : '#31434E', fontWeight: 600 }}>{a.warranty}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span style={{ padding: '2px 8px', borderRadius: 6, fontSize: 12, fontWeight: 600, background: isExpired ? '#FEE3DE' : '#D5F9E0', color: isExpired ? '#A32A22' : '#005172' }}>
                      {isExpired ? 'Expired' : 'Active'}
                    </span>
                  </td>
                  <td style={{ padding: '10px 12px' }}>
                    <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>View</button>
                  </td>
                </tr>
              );
            })}
            {filteredWarrantyAssets.length === 0 && (
              <tr><td colSpan={6} style={{ padding: 40, textAlign: 'center', color: 'var(--fac-text-mute)' }}>No warranties found</td></tr>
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
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#2e2818', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Vendor</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Assets Supplied</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Total Value</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {vendors.map((v, i) => {
              const vendorAssets = assets.filter(a => a.supplier === v);
              const totalValue = vendorAssets.reduce((sum, a) => sum + (a.purchaseCost || 0), 0);
              return (
                <tr key={v} style={{ background: i % 2 === 0 ? '#fff' : '#fbfaf5', borderBottom: '1px solid #f6f4ef' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--fac-primary)' }}>{v}</td>
                  <td style={{ padding: '10px 12px', color: '#31434E', fontWeight: 600 }}>{vendorAssets.length}</td>
                  <td style={{ padding: '10px 12px', color: '#31434E', fontFamily: 'monospace' }}>{formatCurrency(totalValue)}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>View</button>
                  </td>
                </tr>
              );
            })}
            {vendors.length === 0 && (
              <tr><td colSpan={4} style={{ padding: 40, textAlign: 'center', color: 'var(--fac-text-mute)' }}>No vendors found</td></tr>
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
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#2e2818', color: '#fff' }}>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Tag</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Assets Tagged</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Categories</th>
              <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12 }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {tags.map((t, i) => {
              const taggedAssets = assetsByTag(t);
              const categories = [...new Set(taggedAssets.map(a => a.cat))];
              return (
                <tr key={t} style={{ background: i % 2 === 0 ? '#fff' : '#fbfaf5', borderBottom: '1px solid #f6f4ef' }}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--fac-primary)' }}>
                    <span style={{ background: '#FCF4C7', color: '#914103', padding: '2px 8px', borderRadius: 6, fontWeight: 600, fontSize: 12 }}>{t}</span>
                  </td>
                  <td style={{ padding: '10px 12px', color: '#31434E', fontWeight: 600 }}>{taggedAssets.length}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--fac-text-sub)' }}>{categories.join(', ')}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <button style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid var(--fac-line)', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>View</button>
                  </td>
                </tr>
              );
            })}
            {tags.length === 0 && (
              <tr><td colSpan={4} style={{ padding: 40, textAlign: 'center', color: 'var(--fac-text-mute)' }}>No tags found</td></tr>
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
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B13" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B13" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B13" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{editAsset ? 'Update' : 'Add Asset'}</Button></div>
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
            <div style={{ fontSize: 12, fontWeight: 600, color: '#7A3B13', marginBottom: 6 }}>Approval Routing</div>
            <div className="form-group"><label className="form-label">Department Head (Reviewer) *</label>
              <select className="form-select" value={deptHead} onChange={e => setDeptHead(e.target.value)} required>
                <option value="">Select</option>
                {Object.entries(deptHeads).map(([dept, name]) => (
                  <option key={dept} value={name}>{name} ({dept})</option>
                ))}
              </select>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>Auto-populated from employee department; change for cross-dept routing</div>
            </div>
            <div className="form-group"><label className="form-label">Final Approval Manager *</label>
              <select className="form-select" value={finalManager} onChange={e => setFinalManager(e.target.value)} required>
                <option value="">Select</option>
                {finalMgrs.map(u => <option key={u.id} value={u.name}>{u.name} ({u.dept})</option>)}
              </select>
            </div>
          </div>

          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B13" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B13" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B13" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Submit Request</Button></div>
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
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B13" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B13" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B13" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Save Inspection</Button></div>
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
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#7A3B13" />
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#7A3B13" />
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#7A3B13" />
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Record</Button></div>
        </form>
        )}
      </div>
    </div>
  );
}
