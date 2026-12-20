'use client';

/* All Assets — the register screen of the approved design
   (design-mockups/assets-redesign/07-Assets--register.html).
   Rows, KPIs, panels, drawer, documents, history and comments all read and
   write real data through the Assets APIs. */

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  Activity, Boxes, ChevronRight, Database, Download, HeartPulse, Info, Plus, QrCode, RotateCcw,
  Search, ShieldCheck, SlidersHorizontal, Truck, Upload, Wrench,
} from 'lucide-react';
import { apiFetch, apiJson } from '@/lib/api-client';
import { useERP } from '@/context/ERPContext';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { generateQRDataURL } from '@/lib/qr';
import { downloadReportTable, type ReportTable } from '@/lib/report-export';
import {
  AssetButton, AssetChipSelect, AssetCrumbs, AssetHead, AssetKpis, AssetModal, AssetPager,
  AssetPill, AssetSearch, AssetTable, AssetTabs, HealthBar, cx, useToast, type Kpi,
} from './AssetShell';
import AssetRecordDrawer, { type CommentRow, type DocumentRow, type HistoryRow } from './AssetRecordDrawer';
import {
  DESIGN_STATUSES, PERIODS, displayStatus, daysUntil, fmtDate, healthOf, inScope, initials, isFleet, isLifeSafety, money,
  nextServiceOf, num, purchaseYears, shortMoney, str, useOrMeter, type AssetRow, type Period,
} from './types';
import './assets-prototype.css';

type Snap = {
  totalAssets: number; purchaseValue: number; averageHealth: number; safetyReady: number; notScanned90: number; replaceSoon: number;
  below50?: number; lifeSafety?: { total: number; ready: number; quarantined: number }; fleet?: { total: number; available: number };
};

type Modal = '' | 'form' | 'issue' | 'return' | 'quarantine' | 'repair' | 'filters';
type KpiFilter = 'all' | 'purchase' | 'health' | 'safety' | 'fleet' | 'scanned' | 'replace';

const PAGE_SIZE = 12;
const CONDITIONS = ['Excellent', 'Good', 'Fair', 'Needs Repair', 'Worn', 'Poor', 'Damaged'];
const CATEGORIES = ['Life-safety gear', 'Boats', 'Vehicles', 'Generators', 'Radios', 'IT', 'Camping', 'Furniture'];
const CRITICALITY = ['A · life-safety or core', 'B · important', 'C · general'];
const SERVICE_EVERY = ['90 days', '250 engine hours', '10,000 km', '50 uses'];
const RETURN_CONDITIONS = ['Excellent', 'Good', 'Fair', 'Damaged'];

const emptyForm = {
  id: '', name: '', cat: '', criticality: 'C · general', parentAssetId: '', location: '', custodian: '',
  useLimit: '', retireBy: '', serviceEvery: '', warrantyUntil: '', purchaseDate: '', purchaseCost: '',
  serialNo: '', notes: '', status: 'Active',
};

const assetFiles = (row: AssetRow | null): DocumentRow[] => {
  if (!row) return [];
  try {
    const parsed = JSON.parse(str(row.files) || '[]') as { name?: string; data?: string; type?: string; date?: string }[];
    return parsed.filter(file => file.name).map(file => ({ name: str(file.name), data: str(file.data), type: str(file.type), meta: file.date || file.type }));
  } catch { return []; }
};

const healthTone = (value: number) => (value < 40 ? 'cr' : value < 65 ? 'at' : 'ok');

const addDays = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
};

export default function AllAssetsPage() {
  const { currentUser } = useERP();
  const canWrite = hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'Assets', 'Asset Management', 'Maintenance');
  const [rows, setRows] = useState<AssetRow[]>([]);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [year, setYear] = useState('all');
  const [tab, setTab] = useState('All');
  const [kpiFilter, setKpiFilter] = useState<KpiFilter>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [location, setLocation] = useState('All');
  const [custodian, setCustodian] = useState('All');
  const [view, setView] = useState<'table' | 'cards' | 'map'>('table');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<AssetRow | null>(null);
  const [activity, setActivity] = useState<{ history: HistoryRow[]; comments: CommentRow[] }>({ history: [], comments: [] });
  const [modal, setModal] = useState<Modal>('');
  const [form, setForm] = useState<Record<string, string>>({ ...emptyForm });
  const [formPhoto, setFormPhoto] = useState<{ name: string; data: string; type: string }[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [issueForm, setIssueForm] = useState({ custodian: '', location: '', signature: '' });
  const [returnForm, setReturnForm] = useState({ condition: 'Good', notes: '' });
  const [saving, setSaving] = useState(false);
  const [showPanels, setShowPanels] = useState(true);
  const importRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      const [list, snapshot] = await Promise.all([
        apiJson<{ items: AssetRow[] }>('/api/assets/ops'),
        apiJson<Snap>('/api/assets/kpis'),
      ]);
      setRows(Array.isArray(list.items) ? list.items : []);
      setSnap(snapshot);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the asset register.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(0); }, [tab, query, category, location, custodian, period, year, kpiFilter]);

  const loadActivity = useCallback(async (row: AssetRow | null) => {
    if (!row) { setActivity({ history: [], comments: [] }); return; }
    try {
      const data = await apiJson<{ history?: AssetRow[]; audit?: AssetRow[]; comments?: AssetRow[] }>(`/api/assets/activity?entity=asset&id=${encodeURIComponent(str(row.id))}`);
      const history = (data.history?.length ? data.history : data.audit ?? []).map(entry => ({
        title: str(entry.action) || 'Updated',
        meta: `${str(entry.user || entry.actor) || 'Assets'} · ${fmtDate(str(entry.date || entry.createdAt))}${str(entry.details || entry.reason) ? ` · ${str(entry.details || entry.reason)}` : ''}`,
      }));
      const comments = (data.comments ?? []).map(entry => ({
        id: str(entry.id), author: str(entry.author) || 'Assets', text: str(entry.text), createdAt: str(entry.createdAt),
      }));
      setActivity({ history, comments });
    } catch { setActivity({ history: [], comments: [] }); }
  }, []);

  useEffect(() => { void loadActivity(selected); }, [selected, loadActivity]);

  const years = useMemo(() => purchaseYears(rows), [rows]);
  const scoped = useMemo(() => rows.filter(row => !['Retired', 'Disposed'].includes(str(row.status)) && inScope(row, period, year)), [rows, period, year]);

  const categories = useMemo(() => [...new Set(scoped.map(row => str(row.cat)).filter(Boolean))].sort(), [scoped]);
  const locations = useMemo(() => [...new Set(scoped.map(row => str(row.location)).filter(Boolean))].sort(), [scoped]);
  const custodians = useMemo(() => [...new Set(scoped.map(row => str(row.custodian) || str(row.assignedEmp)).filter(Boolean))].sort(), [scoped]);

  const matchesKpi = useCallback((row: AssetRow) => {
    switch (kpiFilter) {
      case 'purchase': return num(row.purchaseCost) > 0;
      case 'health': return healthOf(row) < (snap?.averageHealth ?? 0);
      case 'safety': return isLifeSafety(row);
      case 'fleet': return isFleet(row);
      case 'scanned': return !str(row.lastScannedAt) || str(row.lastScannedAt).slice(0, 10) < addDays(-90);
      case 'replace': return healthOf(row) < 40 || (num(row.purchaseCost) > 0 && num(row.repairsCost) > num(row.purchaseCost) * 0.6);
      default: return true;
    }
  }, [kpiFilter, snap?.averageHealth]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return scoped.filter(row => {
      if (!matchesKpi(row)) return false;
      if (tab !== 'All' && displayStatus(row) !== tab) return false;
      if (category !== 'All' && str(row.cat) !== category) return false;
      if (location !== 'All' && str(row.location) !== location) return false;
      if (custodian !== 'All' && (str(row.custodian) || str(row.assignedEmp)) !== custodian) return false;
      if (!needle) return true;
      return `${str(row.name)} ${str(row.assetTag)} ${str(row.id)} ${str(row.cat)} ${str(row.location)} ${str(row.custodian)} ${str(row.assignedEmp)}`
        .toLowerCase().includes(needle);
    });
  }, [scoped, tab, category, location, custodian, query, matchesKpi]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const tabs = useMemo(() => ([
    { id: 'All', label: 'All', count: scoped.filter(matchesKpi).length },
    ...DESIGN_STATUSES.map(status => ({ id: status, label: status, count: scoped.filter(row => matchesKpi(row) && displayStatus(row) === status).length })),
  ]), [scoped, matchesKpi]);

  const kpiItems: Kpi[] = snap ? [
    {
      label: 'Purchase value', value: shortMoney(snap.purchaseValue), foot: `${snap.totalAssets.toLocaleString('en-GB')} assets`, icon: <Database size={16} />,
      onClick: () => setKpiFilter(current => current === 'purchase' ? 'all' : 'purchase'), active: kpiFilter === 'purchase',
    },
    {
      label: 'Average health', value: `${Math.round(snap.averageHealth)} / 100`, foot: `${snap.below50 ?? 0} assets below 50`, icon: <HeartPulse size={16} />,
      onClick: () => setKpiFilter(current => current === 'health' ? 'all' : 'health'), active: kpiFilter === 'health',
    },
    {
      label: 'Safety gear ready', value: `${snap.safetyReady}%`, foot: `${snap.lifeSafety?.ready ?? 0} of ${snap.lifeSafety?.total ?? 0} · ${snap.lifeSafety?.quarantined ?? 0} quarantined`, icon: <ShieldCheck size={16} />,
      onClick: () => setKpiFilter(current => current === 'safety' ? 'all' : 'safety'), active: kpiFilter === 'safety',
    },
    {
      label: 'Fleet available', value: `${snap.fleet?.total ? Math.round((snap.fleet.available / snap.fleet.total) * 100) : 100}%`, foot: `${snap.fleet?.available ?? 0} of ${snap.fleet?.total ?? 0} boats and vehicles`, icon: <Truck size={16} />,
      onClick: () => setKpiFilter(current => current === 'fleet' ? 'all' : 'fleet'), active: kpiFilter === 'fleet',
    },
    {
      label: 'Not scanned in 90 days', value: snap.notScanned90.toLocaleString('en-GB'), foot: 'Check they still exist', icon: <QrCode size={16} />, tone: 'at',
      onClick: () => setKpiFilter(current => current === 'scanned' ? 'all' : 'scanned'), active: kpiFilter === 'scanned',
    },
    {
      label: 'Replace soon', value: snap.replaceSoon.toLocaleString('en-GB'), foot: 'Health under 40 or past life', icon: <RotateCcw size={16} />, tone: 'cr',
      onClick: () => setKpiFilter(current => current === 'replace' ? 'all' : 'replace'), active: kpiFilter === 'replace',
    },
  ] : [];

  const useLimitRows = useMemo(() => rows
    .filter(row => isLifeSafety(row) && num(row.useLimit) > 0)
    .map(row => {
      const used = num(row.usageCount) || num(row.meterValue);
      return { row, used, limit: num(row.useLimit), percent: Math.min(100, Math.round((used / num(row.useLimit)) * 100)) };
    })
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 4), [rows]);

  const serviceRows = useMemo(() => rows
    .filter(row => str(row.nextMaint))
    .map(row => {
      const days = daysUntil(str(row.nextMaint));
      return { row, days, percent: Number.isNaN(days) ? 0 : days < 0 ? 100 : Math.max(8, Math.min(100, 100 - (days / 30) * 100)) };
    })
    .sort((a, b) => a.days - b.days)
    .slice(0, 4), [rows]);

  const byLocation = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of scoped) {
      const key = str(row.location) || 'Unassigned';
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [scoped]);

  async function mutate(body: Record<string, unknown>, message: string) {
    setSaving(true);
    try {
      const result = await apiJson<{ result?: AssetRow & { asset?: AssetRow; workOrderId?: string } }>('/api/assets/ops', { method: 'POST', body: JSON.stringify(body) });
      const updated = (result.result && (result.result.asset || result.result)) as AssetRow | undefined;
      if (updated?.id) {
        setRows(current => current.map(row => str(row.id) === str(updated.id) ? updated : row));
        setSelected(current => (current && str(current.id) === str(updated.id) ? updated : current));
      }
      toast.show(message);
      setModal('');
      setReason('');
      if (updated?.id) void loadActivity(updated);
      await load(true);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  }

  function openRegister() {
    setForm({ ...emptyForm, location: locations[0] || '', purchaseDate: new Date().toISOString().slice(0, 10) });
    setFormPhoto([]);
    setFormErrors({});
    setModal('form');
  }

  function openEdit(row: AssetRow) {
    setForm({
      id: str(row.id), name: str(row.name), cat: str(row.cat), criticality: str(row.criticality) || 'C · general',
      parentAssetId: str(row.parentAssetId), location: str(row.location), custodian: str(row.custodian) || str(row.assignedEmp),
      useLimit: str(row.useLimit), retireBy: str(row.retireBy).slice(0, 10), serviceEvery: str(row.serviceEvery),
      warrantyUntil: str(row.warrantyEnd || row.warranty).slice(0, 10), purchaseDate: str(row.purchaseDate).slice(0, 10),
      purchaseCost: str(row.purchaseCost), serialNo: str(row.serialNo), notes: str(row.notes), status: str(row.status) || 'Active',
    });
    setFormPhoto(assetFiles(row).filter(file => file.data).map(file => ({ name: file.name, data: file.data || '', type: file.type || '' })));
    setFormErrors({});
    setModal('form');
  }

  async function submitForm(draft = false) {
    const errors: Record<string, string> = {};
    if (!form.name.trim()) errors.name = 'This field is required';
    if (!form.cat.trim()) errors.cat = 'This field is required';
    if (!form.criticality.trim()) errors.criticality = 'This field is required';
    if (!form.location.trim()) errors.location = 'This field is required';
    if (!form.purchaseDate) errors.purchaseDate = 'This field is required';
    if (!form.purchaseCost || Number(form.purchaseCost) <= 0) errors.purchaseCost = 'This field is required';
    setFormErrors(errors);
    if (Object.keys(errors).length) return;

    const service = form.serviceEvery;
    const asset: Record<string, unknown> = {
      ...(form.id ? { id: form.id } : {}),
      name: form.name.trim(),
      cat: form.cat,
      subcat: form.cat,
      criticality: form.criticality,
      parentAssetId: form.parentAssetId || '',
      location: form.location.trim(),
      custodian: form.custodian.trim(),
      useLimit: Number(form.useLimit) || 0,
      retireBy: form.retireBy,
      serviceEvery: service,
      ...(service === '90 days' ? { maintInterval: 90 } : {}),
      warrantyEnd: form.warrantyUntil,
      purchaseDate: form.purchaseDate,
      purchaseCost: Number(form.purchaseCost) || 0,
      serialNo: form.serialNo.trim(),
      notes: form.notes,
      status: draft ? 'Available' : (form.id ? form.status : 'Active'),
      condition: form.id ? undefined : 'Good',
      qty: 1,
      unit: 'unit',
      isLifeSafety: form.criticality.startsWith('A') && /life-safety/i.test(form.criticality) ? 1 : 0,
      ...(formPhoto.length ? { files: JSON.stringify(formPhoto) } : {}),
    };
    Object.keys(asset).forEach(key => { if (asset[key] === undefined) delete asset[key]; });
    setSaving(true);
    try {
      const result = await apiJson<{ result?: AssetRow }>('/api/assets/ops', { method: 'POST', body: JSON.stringify({ action: 'save', asset }) });
      toast.show(draft ? 'Saved as draft.' : form.id ? 'Asset updated.' : 'Asset registered.');
      setModal('');
      if (result.result?.id) setSelected(result.result);
      await load(true);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not save the asset.');
    } finally {
      setSaving(false);
    }
  }

  async function uploadFiles(files: FileList) {
    if (!selected) return;
    const accepted: { name: string; data: string; type: string }[] = assetFiles(selected).filter(file => file.data).map(file => ({ name: file.name, data: file.data || '', type: file.type || '' }));
    for (const file of Array.from(files)) {
      if (file.size > 1_500_000) { toast.show(`${file.name} is larger than 1.5 MB.`); continue; }
      const data = await new Promise<string>(resolve => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      accepted.push({ name: file.name, data, type: file.type });
    }
    try {
      await apiJson('/api/assets/ops', { method: 'POST', body: JSON.stringify({ action: 'files', id: str(selected.id), files: accepted }) });
      toast.show('Documents updated.');
      await load(true);
      setSelected(current => (current ? { ...current, files: JSON.stringify(accepted) } : current));
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Upload failed.');
    }
  }

  async function addComment(text: string) {
    if (!selected) return;
    try {
      const result = await apiJson<{ comment?: AssetRow }>('/api/assets/activity', {
        method: 'POST', body: JSON.stringify({ entity: 'asset', id: str(selected.id), text }),
      });
      if (result.comment) {
        setActivity(current => ({
          ...current,
          comments: [{ id: str(result.comment?.id), author: str(result.comment?.author), text: str(result.comment?.text), createdAt: str(result.comment?.createdAt) }, ...current.comments],
        }));
      }
      toast.show('Comment posted.');
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not post the comment.');
    }
  }

  async function printTags(ids: string[]) {
    if (!ids.length) { toast.show('There are no assets to print.'); return; }
    try {
      const res = await apiJson<{ result?: { tag: string; name: string; location: string }[] }>('/api/assets/ops', {
        method: 'POST', body: JSON.stringify({ action: 'print-tags', assetIds: ids }),
      });
      const labels = res.result ?? [];
      const qrCodes = await Promise.all(labels.map(label => generateQRDataURL(label.tag).catch(() => '')));
      const body = labels.map((label, index) => `
        <article class="label">
          <div><b>${label.name.replace(/[<>&]/g, '')}</b><small>${label.tag}</small><small>${label.location}</small></div>
          ${qrCodes[index] ? `<img src="${qrCodes[index]}" alt="" />` : ''}
        </article>`).join('');
      const w = window.open('', '_blank');
      if (w) {
        w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>QR tags</title>
          <style>body{font-family:system-ui;margin:14px;display:flex;flex-wrap:wrap;gap:6px}
          .label{width:180px;height:88px;border:1px solid #999;border-radius:6px;padding:8px;display:flex;gap:6px;align-items:center;font-size:12px}
          .label div{flex:1;min-width:0}.label b{display:block;font-size:12px}.label small{display:block;color:#444}
          .label img{width:64px;height:64px}</style></head><body>${body}<script>window.print()</script></body></html>`);
        w.document.close();
      }
      toast.show(`${labels.length} tag${labels.length === 1 ? '' : 's'} printed.`);
      await load(true);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not print tags.');
    }
  }

  function exportRows(format: 'xlsx' | 'pdf') {
    const report: ReportTable = {
      title: 'All Assets',
      headers: ['Asset', 'Tag', 'Category', 'Location', 'Custodian', 'Health', 'Use or meter', 'Next service', 'Status'],
      rows: filtered.map(row => [
        str(row.name), str(row.assetTag) || str(row.id), str(row.cat), str(row.location),
        str(row.custodian) || str(row.assignedEmp), `${healthOf(row)}%`, useOrMeter(row), nextServiceOf(row), displayStatus(row),
      ]),
    };
    try {
      void downloadReportTable(report, format, 'Assets').then(
        () => toast.show(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.'),
        err => toast.show(err instanceof Error ? err.message : 'Export failed.'),
      );
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Export failed.');
    }
  }

  async function importCsv(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter(Boolean);
      const headers = lines.shift()?.split(',').map(cell => cell.replace(/^"|"$/g, '').trim().toLowerCase()) || [];
      let saved = 0;
      for (const line of lines) {
        const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map(cell => cell.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim()) || [];
        const record: Record<string, string> = {};
        headers.forEach((header, index) => { record[header] = cells[index] || ''; });
        if (!record.asset && !record.name) continue;
        await apiJson('/api/assets/ops', {
          method: 'POST',
          body: JSON.stringify({
            action: 'save',
            asset: {
              name: record.asset || record.name, cat: record.category || 'Tools & Equipment', location: record.location || '',
              custodian: record.custodian || '', purchaseCost: Number(String(record['purchase cost'] || '').replace(/[^\d.]/g, '')) || 0,
              purchaseDate: record['purchase date'] || new Date().toISOString().slice(0, 10), status: record.status || 'Active',
            },
          }),
        });
        saved += 1;
      }
      toast.show(`${saved} asset${saved === 1 ? '' : 's'} imported.`);
      await load(true);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not import that file.');
    }
  }

  const selectedDocs = assetFiles(selected);
  const selectedDetails = selected ? [
    { label: 'Tag', value: str(selected.assetTag) || str(selected.id) },
    { label: 'Category', value: str(selected.cat) || '—' },
    { label: 'Location', value: str(selected.location) || '—' },
    { label: 'Custodian', value: str(selected.custodian) || str(selected.assignedEmp) || 'Unassigned' },
    { label: 'Health', value: `${healthOf(selected)}%` },
    { label: 'Use or meter', value: useOrMeter(selected) },
    { label: 'Next service', value: nextServiceOf(selected) },
    { label: 'Status', value: displayStatus(selected) },
    { label: 'Criticality', value: str(selected.criticality) || '—', section: 'More details' },
    { label: 'Parent asset', value: str(selected.parentAssetId) || '—' },
    { label: 'Purchase cost', value: num(selected.purchaseCost) ? money(num(selected.purchaseCost)) : '—' },
    { label: 'Repairs so far', value: num(selected.repairsCost) ? money(num(selected.repairsCost)) : 'AED 0' },
    { label: 'Retire by', value: fmtDate(str(selected.retireBy)) },
    { label: 'Last scanned', value: fmtDate(str(selected.lastScannedAt)) },
    { label: 'Warranty', value: str(selected.warrantyEnd) ? `Until ${fmtDate(str(selected.warrantyEnd))}` : (str(selected.warranty) || 'Expired') },
  ] : [];

  const header = (row: AssetRow) => (
    <tr key={str(row.id)} onClick={() => setSelected(row)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') setSelected(row); }}>
      <td>{str(row.name)}</td>
      <td className="ref">{str(row.assetTag) || str(row.id)}</td>
      <td>{str(row.cat) || '—'}</td>
      <td>{str(row.location) || '—'}</td>
      <td className="b"><span className="avs">{initials(str(row.custodian) || str(row.assignedEmp))}</span>{str(row.custodian) || str(row.assignedEmp) || 'Unassigned'}</td>
      <td><HealthBar value={healthOf(row)} /></td>
      <td>{useOrMeter(row)}</td>
      <td>{nextServiceOf(row)}</td>
      <td><AssetPill status={displayStatus(row)} /></td>
      <td className="ra"><button type="button" className="rbtn" aria-label={`Open ${str(row.name)}`}><ChevronRight size={15} aria-hidden="true" /></button></td>
    </tr>
  );

  return (
    <div className="assetp">
      <AssetHead
        icon={<Boxes size={26} />}
        title="All Assets"
        sub="Assets — every asset with health, use and service — life-safety gear and fleet included"
        period={period}
        onPeriod={value => setPeriod(value as Period)}
        periods={PERIODS}
        year={year}
        years={years}
        onYear={setYear}
        busy={busy}
        onCustomize={() => { setShowPanels(value => !value); toast.show(showPanels ? 'Panels hidden.' : 'Panels shown.'); }}
        onRefresh={() => { void load(); toast.show('Refreshed.'); }}
        onExcel={() => exportRows('xlsx')}
        onPdf={() => exportRows('pdf')}
      />
      <AssetCrumbs current="All Assets" />

      {error && <p className="rnote at"><Activity size={16} aria-hidden="true" /><span>{error}</span></p>}

      <AssetKpis items={kpiItems} />

      <p className="rnote at">
        <Info size={16} aria-hidden="true" />
        <span>Life-safety gear is quarantined automatically when it reaches its use limit, has a fall or impact, or misses its inspection. It cannot be issued until it passes again.</span>
      </p>

      {showPanels && (
        <section className="rgrid" style={{ '--c': 2 } as CSSProperties}>
          <article className="pn">
            <header className="ph">
              <span className="pic"><ShieldCheck size={19} aria-hidden="true" /></span>
              <div><h3>Life-safety gear · use limits</h3><p>Uses so far against the maker&apos;s limit</p></div>
            </header>
            {useLimitRows.length === 0 && <p className="muted">No life-safety asset has a use limit recorded yet.</p>}
            {useLimitRows.map(({ row, used, limit, percent }) => (
              <div className="hbar" key={str(row.id)}>
                <span>{str(row.name)} · {used.toLocaleString('en-GB')} / {limit.toLocaleString('en-GB')}</span>
                <div><i className={healthTone(100 - percent === 100 ? 0 : percent >= 100 ? 0 : 100)} style={{ width: `${percent}%` }} /></div>
                <b>{percent}%</b>
              </div>
            ))}
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Truck size={19} aria-hidden="true" /></span>
              <div><h3>Boats and vehicles · next service</h3><p>Service by engine hours or km</p></div>
            </header>
            {serviceRows.length === 0 && <p className="muted">No asset has a next service date yet.</p>}
            {serviceRows.map(({ row, days, percent }) => (
              <div className="hbar" key={str(row.id)}>
                <span>{str(row.name)} · {Number.isNaN(days) ? str(row.nextMaint) : days < 0 ? `overdue ${Math.abs(days)} d` : `in ${days} d`}</span>
                <div><i className={percent >= 100 ? 'cr' : percent >= 80 ? 'at' : 'ok'} style={{ width: `${Math.min(100, percent)}%` }} /></div>
                <b>{Math.round(percent)}%</b>
              </div>
            ))}
          </article>
        </section>
      )}

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Boxes size={19} aria-hidden="true" /></span>
          <div><h3>Asset register</h3><p>Click a row to open it</p></div>
          <div className="pa">
            <span className="seg2">
              {(['table', 'cards', 'map'] as const).map(option => (
                <button key={option} type="button" className={cx(view === option && 'on')} onClick={() => setView(option)} aria-pressed={view === option}>
                  {option === 'table' ? 'Table' : option === 'cards' ? 'Cards' : 'Map'}
                </button>
              ))}
            </span>
          </div>
        </header>

        <AssetTabs tabs={tabs} value={tab} onChange={value => { setTab(value); setKpiFilter('all'); }} />

        <div className="tb">
          <AssetSearch value={query} onChange={setQuery} label="Search All Assets" />
          <AssetChipSelect label="Category" value={category} options={categories} onChange={setCategory} />
          <AssetChipSelect label="Location" value={location} options={locations} onChange={setLocation} />
          <AssetChipSelect label="Custodian" value={custodian} options={custodians} onChange={setCustodian} />
          <span className="sp" />
          <AssetButton size="xs" icon={<SlidersHorizontal size={15} aria-hidden="true" />} onClick={() => setModal('filters')}>Filters</AssetButton>
          <AssetButton size="xs" icon={<Download size={15} aria-hidden="true" />} onClick={() => exportRows('xlsx')}>Export</AssetButton>
          <AssetButton size="xs" icon={<QrCode size={15} aria-hidden="true" />} onClick={() => void printTags(filtered.map(row => str(row.id)))}>Print QR tags</AssetButton>
          <AssetButton size="xs" icon={<Upload size={15} aria-hidden="true" />} onClick={() => importRef.current?.click()}>Import</AssetButton>
          <AssetButton size="xs" variant="primary" icon={<Plus size={15} aria-hidden="true" />} onClick={openRegister} disabled={!canWrite}>Register asset</AssetButton>
          <input ref={importRef} type="file" accept=".csv,text/csv" hidden onChange={event => { void importCsv(event.target.files); event.target.value = ''; }} />
        </div>

        {view === 'table' && (
          <>
            <AssetTable
              head={[{ label: 'Asset' }, { label: 'Tag' }, { label: 'Category' }, { label: 'Location' }, { label: 'Custodian' }, { label: 'Health' }, { label: 'Use or meter' }, { label: 'Next service' }, { label: 'Status' }, { label: 'Open', className: 'ra' }]}
              widths={['24%', '9%', '9%', '11%', '11%', '8%', '7%', '8%', '8%', '5%']}
              empty={!visible.length}
            >
              {visible.map(header)}
            </AssetTable>
            {visible.length > 0 && (
              <AssetPager from={safePage * PAGE_SIZE + 1} to={safePage * PAGE_SIZE + visible.length} total={filtered.length} page={safePage} pages={pages} onPage={setPage} />
            )}
          </>
        )}

        {view === 'cards' && (
          visible.length ? (
            <section style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
              {visible.map(row => (
                <article key={str(row.id)} className="pn" style={{ padding: '14px 16px', cursor: 'pointer' }} onClick={() => setSelected(row)}>
                  <div className="ph" style={{ marginBottom: 8 }}>
                    <span className="pic"><Boxes size={17} aria-hidden="true" /></span>
                    <div><h3 style={{ fontSize: 14 }}>{str(row.name)}</h3><p>{str(row.location) || 'No location'}</p></div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <HealthBar value={healthOf(row)} />
                    <AssetPill status={displayStatus(row)} />
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>{str(row.assetTag) || str(row.id)} · {str(row.cat) || 'Uncategorised'}</div>
                </article>
              ))}
            </section>
          ) : <div className="empty"><Search size={22} aria-hidden="true" /><b>No records match</b><span>Change the search or the filters.</span></div>
        )}

        {view === 'map' && (
          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            {byLocation.slice(0, 10).map(([place, count]) => (
              <article key={place} className="pn" style={{ padding: '12px 14px' }}>
                <div className="hbar" style={{ gridTemplateColumns: '1fr 1fr 40px', margin: 0 }}>
                  <span>{place}</span>
                  <div><i className="ok" style={{ width: `${Math.round((count / Math.max(...byLocation.map(entry => entry[1]), 1)) * 100)}%` }} /></div>
                  <b>{count}</b>
                </div>
              </article>
            ))}
            {!byLocation.length && <p className="muted">No asset has a location yet.</p>}
          </section>
        )}

        <p className="foot">Assets register · FAC 360 Enterprise ERP · ERP page <code>/assets/register</code></p>
      </article>

      <AssetRecordDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        reference={selected ? str(selected.assetTag) || str(selected.id) : ''}
        title={selected ? str(selected.name) : ''}
        pill={selected ? <AssetPill status={displayStatus(selected)} /> : null}
        flow={['Registered', 'In service', 'Issued', 'Returned']}
        status={selected ? displayStatus(selected) : ''}
        rejected={false}
        details={selectedDetails}
        documents={selectedDocs}
        history={activity.history}
        comments={activity.comments}
        onComment={addComment}
        onUpload={uploadFiles}
        actions={selected && (
          <>
            <AssetButton onClick={() => openEdit(selected)} disabled={!canWrite}><Wrench size={16} />Edit</AssetButton>
            <span className="sp" />
            <AssetButton
              variant="primary"
              disabled={!canWrite || ['Issued', 'Quarantined', 'Under repair'].includes(displayStatus(selected))}
              onClick={() => { setIssueForm({ custodian: str(selected.custodian) || str(selected.assignedEmp), location: str(selected.location), signature: '' }); setModal('issue'); }}
            >Issue</AssetButton>
            <AssetButton
              disabled={!canWrite || displayStatus(selected) !== 'Issued'}
              onClick={() => { setReturnForm({ condition: 'Good', notes: '' }); setModal('return'); }}
            >Return</AssetButton>
            <AssetButton
              disabled={!canWrite || displayStatus(selected) === 'Quarantined'}
              onClick={() => { setReason(''); setModal('quarantine'); }}
            >Quarantine</AssetButton>
            <AssetButton
              disabled={!canWrite || ['Under repair', 'Quarantined', 'Retired'].includes(displayStatus(selected))}
              onClick={() => { setReason(''); setModal('repair'); }}
            >Send to repair</AssetButton>
          </>
        )}
      />

      <AssetModal
        open={modal === 'form'}
        title={form.id ? 'Edit asset' : 'Register asset'}
        onClose={() => setModal('')}
        footer={(
          <>
            <AssetButton onClick={() => setModal('')}>Cancel</AssetButton>
            <AssetButton onClick={() => void submitForm(true)} disabled={saving}>Save as draft</AssetButton>
            <AssetButton variant="primary" onClick={() => void submitForm(false)} disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Register and print QR'}</AssetButton>
          </>
        )}
      >
        <fieldset>
          <legend>Asset</legend>
          <div className="fg">
            <Field label="Asset name" required error={formErrors.name}>
              <input value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
            </Field>
            <Field label="Category" required error={formErrors.cat}>
              <select value={form.cat} onChange={event => setForm({ ...form, cat: event.target.value })}>
                <option value="">Select…</option>
                {CATEGORIES.map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <Field label="Criticality" required error={formErrors.criticality}>
              <select value={form.criticality} onChange={event => setForm({ ...form, criticality: event.target.value })}>
                <option value="">Select…</option>
                {CRITICALITY.map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <Field label="Parent asset">
              <select value={form.parentAssetId} onChange={event => setForm({ ...form, parentAssetId: event.target.value })}>
                <option value="">Select…</option>
                {rows.filter(row => str(row.id) !== form.id).slice(0, 200).map(row => <option key={str(row.id)} value={str(row.id)}>{str(row.name)}</option>)}
              </select>
            </Field>
            <Field label="Location" required error={formErrors.location}>
              <select value={form.location} onChange={event => setForm({ ...form, location: event.target.value })}>
                <option value="">Select…</option>
                {[...new Set([...locations, ...rows.map(row => str(row.location)).filter(Boolean)])].sort().map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <Field label="Custodian">
              <select value={form.custodian} onChange={event => setForm({ ...form, custodian: event.target.value })}>
                <option value="">Select…</option>
                {[...new Set([...custodians, ...rows.map(row => str(row.custodian)).filter(Boolean)])].sort().map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
          </div>
        </fieldset>

        <fieldset>
          <legend>Use and care</legend>
          <div className="fg">
            <Field label="Use limit (uses)"><input type="number" min="0" value={form.useLimit} onChange={event => setForm({ ...form, useLimit: event.target.value })} /></Field>
            <Field label="Retire by"><input type="date" value={form.retireBy} onChange={event => setForm({ ...form, retireBy: event.target.value })} /></Field>
            <Field label="Service every">
              <select value={form.serviceEvery} onChange={event => setForm({ ...form, serviceEvery: event.target.value })}>
                <option value="">Select…</option>
                {SERVICE_EVERY.map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <Field label="Warranty until"><input type="date" value={form.warrantyUntil} onChange={event => setForm({ ...form, warrantyUntil: event.target.value })} /></Field>
          </div>
        </fieldset>

        <fieldset>
          <legend>Purchase</legend>
          <div className="fg">
            <Field label="Purchase date" required error={formErrors.purchaseDate}>
              <input type="date" value={form.purchaseDate} onChange={event => setForm({ ...form, purchaseDate: event.target.value })} />
            </Field>
            <Field label="Purchase cost (AED)" required error={formErrors.purchaseCost}>
              <input type="number" min="0" placeholder="AED" value={form.purchaseCost} onChange={event => setForm({ ...form, purchaseCost: event.target.value })} />
            </Field>
            <Field label="Serial number">
              <input value={form.serialNo} onChange={event => setForm({ ...form, serialNo: event.target.value })} />
            </Field>
            <div className="ff wide">
              <label>Photo</label>
              <label className="drop">
                <Upload size={18} aria-hidden="true" />
                <span>Drop files or <u>browse</u></span>
                <small>PDF, JPG, PNG · up to 10 MB</small>
                <input
                  type="file"
                  hidden
                  multiple
                  onChange={event => {
                    const files = event.target.files;
                    if (!files) return;
                    void Promise.all(Array.from(files).map(async file => {
                      const data = await new Promise<string>(resolve => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(String(reader.result || ''));
                        reader.readAsDataURL(file);
                      });
                      return { name: file.name, data, type: file.type };
                    })).then(next => setFormPhoto(current => [...current, ...next]));
                    event.target.value = '';
                  }}
                />
              </label>
              {formPhoto.length > 0 && <small className="muted">{formPhoto.map(file => file.name).join(' · ')}</small>}
            </div>
          </div>
        </fieldset>
        <p className="fnote"><RotateCcw size={15} aria-hidden="true" />After you submit: Registered → In service → Issued → Returned</p>
      </AssetModal>

      <AssetModal
        open={modal === 'issue'}
        title="Issue asset"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving} onClick={() => selected && void mutate({ action: 'handover', id: str(selected.id), custodian: issueForm.custodian, location: issueForm.location, signature: issueForm.signature }, 'Asset issued.')}>Issue</AssetButton></>}
      >
        <div className="fg">
          <Field label="Custodian" required><input value={issueForm.custodian} onChange={event => setIssueForm({ ...issueForm, custodian: event.target.value })} /></Field>
          <Field label="Location"><input value={issueForm.location} onChange={event => setIssueForm({ ...issueForm, location: event.target.value })} /></Field>
          <div className="ff wide"><Field label="Signature"><input value={issueForm.signature} onChange={event => setIssueForm({ ...issueForm, signature: event.target.value })} placeholder="Type the name signed on the phone" /></Field></div>
        </div>
      </AssetModal>

      <AssetModal
        open={modal === 'return'}
        title="Return asset"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving} onClick={() => selected && void mutate({ action: 'return', id: str(selected.id), condition: returnForm.condition, notes: returnForm.notes }, returnForm.condition === 'Damaged' ? 'Returned damaged — a work order was created.' : 'Asset returned.')}>Return</AssetButton></>}
      >
        <div className="fg">
          <Field label="Condition" required>
            <select value={returnForm.condition} onChange={event => setReturnForm({ ...returnForm, condition: event.target.value })}>
              {RETURN_CONDITIONS.map(option => <option key={option}>{option}</option>)}
            </select>
          </Field>
          <div className="ff wide"><Field label="Notes"><textarea value={returnForm.notes} onChange={event => setReturnForm({ ...returnForm, notes: event.target.value })} /></Field></div>
        </div>
        <p className="fnote"><Info size={15} aria-hidden="true" />A damaged return opens a work order automatically.</p>
      </AssetModal>

      <AssetModal
        open={modal === 'quarantine'}
        small
        title="Quarantine asset"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving || !reason.trim()} onClick={() => selected && void mutate({ action: 'quarantine', id: str(selected.id), reason }, 'Asset quarantined.')}>Quarantine</AssetButton></>}
      >
        <p className="muted" style={{ marginTop: 0 }}>Quarantined gear cannot be issued until it passes inspection again.</p>
        <div className="ff wide"><label>Reason <em>*</em></label><textarea rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="Use limit reached, fall or impact, failed inspection…" /></div>
      </AssetModal>

      <AssetModal
        open={modal === 'repair'}
        small
        title="Send to repair"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving} onClick={() => selected && void mutate({ action: 'repair', id: str(selected.id), reason }, 'Asset sent to repair.')}>Send to repair</AssetButton></>}
      >
        <div className="ff wide"><label>Reason</label><textarea rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="What needs repairing?" /></div>
      </AssetModal>

      <AssetModal
        open={modal === 'filters'}
        small
        title="Filters"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => { setCategory('All'); setLocation('All'); setCustodian('All'); setKpiFilter('all'); }}>Reset</AssetButton><span className="sp" /><AssetButton variant="primary" onClick={() => setModal('')}>Apply</AssetButton></>}
      >
        <div className="fg">
          <Field label="Category"><select value={category} onChange={event => setCategory(event.target.value)}><option value="All">All categories</option>{categories.map(option => <option key={option}>{option}</option>)}</select></Field>
          <Field label="Location"><select value={location} onChange={event => setLocation(event.target.value)}><option value="All">All locations</option>{locations.map(option => <option key={option}>{option}</option>)}</select></Field>
          <Field label="Custodian"><select value={custodian} onChange={event => setCustodian(event.target.value)}><option value="All">All custodians</option>{custodians.map(option => <option key={option}>{option}</option>)}</select></Field>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>{filtered.length} of {scoped.length} assets match.</p>
      </AssetModal>

      {toast.node}
    </div>
  );
}

function Field({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: ReactNode }) {
  return (
    <div className={`ff${error ? ' bad' : ''}`}>
      <label>{label}{required && <em aria-hidden="true">*</em>}</label>
      {children}
      {error && <small className="err">{error}</small>}
    </div>
  );
}
