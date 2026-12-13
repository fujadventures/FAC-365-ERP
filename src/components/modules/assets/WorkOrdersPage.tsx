'use client';

/* Faults & Work Orders — design-mockups/assets-redesign/07-Assets--work-orders.html.
   Reports, accepts, assigns, waits for parts and closes real work orders; the
   warranty check runs when a fault is accepted. */

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AlertTriangle, ChevronRight, Clock, Hourglass, Package, Plus, RotateCcw,
  SlidersHorizontal, Wrench,
} from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { useERP } from '@/context/ERPContext';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { downloadReportTable } from '@/lib/report-export';
import {
  AssetButton, AssetChipSelect, AssetCrumbs, AssetHead, AssetKpis, AssetModal, AssetPager, AssetPill,
  AssetSearch, AssetTable, AssetTabs, cx, useToast, type Kpi,
} from './AssetShell';
import AssetRecordDrawer, { type CommentRow, type DocumentRow, type HistoryRow } from './AssetRecordDrawer';
import { daysUntil, fmtDate, initials, money, num, PERIODS, periodStart, str, type AssetRow, type Period } from './types';
import './assets-prototype.css';

type WorkOrder = AssetRow;
type Modal = '' | 'form' | 'assign' | 'done';

const PAGE_SIZE = 12;
const TODAY = () => new Date().toISOString().slice(0, 10);
const MONTH = () => TODAY().slice(0, 7);
const MONTH_NAME = () => new Date().toLocaleDateString('en-GB', { month: 'long' });

const DONE = ['Done', 'Closed', 'Completed', 'Cancelled'];
const isDone = (row: WorkOrder) => DONE.includes(str(row.status));

const statusLabel = (row: WorkOrder): string => {
  switch (str(row.status)) {
    case 'Draft': return 'Fault reported';
    case 'Scheduled': return 'Assigned';
    case 'Assigned': return 'Assigned';
    case 'On Hold': return 'Waiting for parts';
    case 'In Progress': return 'In progress';
    case 'Completed':
    case 'Closed': return 'Done';
    case 'Cancelled': return 'Cancelled';
    default: return str(row.status) || 'Open';
  }
};

const isWaitingParts = (row: WorkOrder) => statusLabel(row) === 'Waiting for parts' || /parts/i.test(str(row.status));
const isFault = (row: WorkOrder) => statusLabel(row) === 'Fault reported';
const isOpen = (row: WorkOrder) => !isDone(row);

const daysBetween = (from: string, to: string) => {
  const a = Date.parse(str(from).slice(0, 10)), b = Date.parse(str(to).slice(0, 10));
  return Number.isNaN(a) || Number.isNaN(b) ? 0 : Math.max(0, Math.round((b - a) / 86_400_000));
};
const daysSince = (date: string) => {
  const value = Date.parse(str(date).slice(0, 10));
  return Number.isNaN(value) ? 0 : Math.max(0, Math.round((Date.parse(TODAY()) - value) / 86_400_000));
};
const downtimeDays = (row: WorkOrder) => Math.round(num(row.downtimeHours) / 24);

const emptyForm = {
  id: '', assetId: '', type: 'Repair', priority: 'Medium', assignedTo: '', problem: '', estimatedCost: '', photos: '',
};

export default function WorkOrdersPage() {
  const { currentUser } = useERP();
  const canWrite = hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'Assets', 'Asset Management', 'Maintenance');
  const [rows, setRows] = useState<WorkOrder[]>([]);
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [year, setYear] = useState('all');
  const [showPanels, setShowPanels] = useState(true);
  const [tab, setTab] = useState('All');
  const [kpiFilter, setKpiFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [priority, setPriority] = useState('All');
  const [assignedTo, setAssignedTo] = useState('All');
  const [assetFilter, setAssetFilter] = useState('All');
  const [view, setView] = useState<'table' | 'board'>('table');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<WorkOrder | null>(null);
  const [activity, setActivity] = useState<{ history: HistoryRow[]; comments: CommentRow[] }>({ history: [], comments: [] });
  const [modal, setModal] = useState<Modal>('');
  const [form, setForm] = useState<Record<string, string>>({ ...emptyForm });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [assignTo, setAssignTo] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      const [list, register] = await Promise.all([
        apiJson<{ items: WorkOrder[] }>('/api/assets/work-orders?pageSize=500'),
        apiJson<{ items: AssetRow[] }>('/api/assets/ops'),
      ]);
      setRows(Array.isArray(list.items) ? list.items : []);
      setAssets(Array.isArray(register.items) ? register.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load work orders.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(0); }, [tab, query, priority, assignedTo, assetFilter, kpiFilter, period, year]);

  const loadActivity = useCallback(async (row: WorkOrder | null) => {
    if (!row) { setActivity({ history: [], comments: [] }); return; }
    try {
      const data = await apiJson<{ history?: AssetRow[]; audit?: AssetRow[]; comments?: AssetRow[] }>(`/api/assets/activity?entity=work-order&id=${encodeURIComponent(str(row.id))}`);
      setActivity({
        history: (data.audit ?? data.history ?? []).map(entry => ({
          title: str(entry.action) || 'Updated',
          meta: `${str(entry.actor || entry.user) || 'Assets'} · ${fmtDate(str(entry.createdAt || entry.date))}${str(entry.reason) ? ` · ${str(entry.reason)}` : ''}`,
        })),
        comments: (data.comments ?? []).map(entry => ({ id: str(entry.id), author: str(entry.author), text: str(entry.text), createdAt: str(entry.createdAt) })),
      });
    } catch { setActivity({ history: [], comments: [] }); }
  }, []);

  useEffect(() => { void loadActivity(selected); }, [selected, loadActivity]);

  const assetById = useMemo(() => new Map(assets.map(asset => [str(asset.id), asset])), [assets]);
  const years = useMemo(() => [...new Set(rows.map(row => str(row.requestedDate).slice(0, 4)).filter(Boolean))].sort().reverse(), [rows]);
  const periodRows = useMemo(() => rows.filter(row => {
    const date = str(row.requestedDate).slice(0, 10);
    if (year !== 'all' && date && !date.startsWith(year)) return false;
    if (period === 'all') return true;
    return Boolean(date) && date >= periodStart(period);
  }), [rows, period, year]);

  const repeatAssets = useMemo(() => {
    const counts = new Map<string, { count: number; cost: number; name: string }>();
    for (const row of rows) {
      if (str(row.requestedDate).slice(0, 10) < new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)) continue;
      const id = str(row.assetId);
      if (!id) continue;
      const current = counts.get(id) ?? { count: 0, cost: 0, name: str(row.assetName) || id };
      counts.set(id, { count: current.count + 1, cost: current.cost + num(row.estimatedCost), name: current.name });
    }
    return [...counts.entries()].map(([id, value]) => ({ id, ...value })).filter(entry => entry.count >= 3).sort((a, b) => b.count - a.count);
  }, [rows]);
  const repeatIds = useMemo(() => new Set(repeatAssets.map(entry => entry.id)), [repeatAssets]);

  const downtime = useMemo(() => {
    const groups = new Map<string, number>();
    for (const row of rows) {
      if (str(row.requestedDate).slice(0, 7) !== MONTH()) continue;
      const hours = num(row.downtimeHours);
      if (!hours) continue;
      const asset = assetById.get(str(row.assetId));
      const category = str(asset?.cat) || str(row.assetType) || 'Other';
      groups.set(category, (groups.get(category) ?? 0) + Math.round(hours / 24));
    }
    return [...groups.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [rows, assetById]);

  const openRows = rows.filter(isOpen);
  const highOpen = openRows.filter(row => /urgent|critical|high/i.test(str(row.priority)) || /life-safety/i.test(str(row.priority))).length;
  const completed = rows.filter(row => str(row.completedDate) && str(row.startedDate));
  const mttr = completed.length
    ? (completed.reduce((sum, row) => sum + daysBetween(str(row.startedDate), str(row.completedDate)), 0) / completed.length).toFixed(1)
    : '0';
  const monthRows = rows.filter(row => str(row.requestedDate).slice(0, 7) === MONTH());
  const downtimeTotal = Math.round(monthRows.reduce((sum, row) => sum + num(row.downtimeHours), 0) / 24);
  const fleetDays = monthRows.reduce((sum, row) => {
    const asset = assetById.get(str(row.assetId));
    return /boat|vehicle|fleet/i.test(str(asset?.cat)) ? sum + Math.round(num(row.downtimeHours) / 24) : sum;
  }, 0);
  const longestParts = rows.filter(isWaitingParts).reduce((max, row) => Math.max(max, daysSince(str(row.requestedDate))), 0);

  const matchesKpi = useCallback((row: WorkOrder) => {
    switch (kpiFilter) {
      case 'new': return str(row.requestedDate).slice(0, 10) === TODAY();
      case 'open': return isOpen(row);
      case 'fix': return Boolean(str(row.completedDate) && str(row.startedDate));
      case 'downtime': return num(row.downtimeHours) > 0;
      case 'parts': return isWaitingParts(row);
      case 'repeat': return repeatIds.has(str(row.assetId));
      default: return true;
    }
  }, [repeatIds]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return periodRows.filter(row => {
      if (!matchesKpi(row)) return false;
      const label = statusLabel(row);
      if (tab === 'Fault reported' && label !== 'Fault reported') return false;
      if (tab === 'Open' && label !== 'Open') return false;
      if (tab === 'Waiting for parts' && label !== 'Waiting for parts') return false;
      if (tab === 'In progress' && label !== 'In progress') return false;
      if (tab === 'Done' && label !== 'Done') return false;
      if (priority !== 'All' && str(row.priority) !== priority) return false;
      if (assignedTo !== 'All' && str(row.assignedTo) !== assignedTo) return false;
      if (assetFilter !== 'All' && str(row.assetName) !== assetFilter) return false;
      if (!needle) return true;
      return `${str(row.title)} ${str(row.woNo)} ${str(row.id)} ${str(row.assetName)} ${str(row.assetTag)} ${str(row.assignedTo)} ${str(row.status)}`
        .toLowerCase().includes(needle);
    });
  }, [periodRows, tab, priority, assignedTo, assetFilter, query, matchesKpi]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const base = rows.filter(matchesKpi);
  const tabs = [
    { id: 'All', label: 'All', count: base.length },
    { id: 'Fault reported', label: 'Fault reported', count: base.filter(isFault).length },
    { id: 'Open', label: 'Open', count: base.filter(row => statusLabel(row) === 'Open').length },
    { id: 'Waiting for parts', label: 'Waiting for parts', count: base.filter(isWaitingParts).length },
    { id: 'In progress', label: 'In progress', count: base.filter(row => statusLabel(row) === 'In progress').length },
    { id: 'Done', label: 'Done', count: base.filter(row => statusLabel(row) === 'Done').length },
  ];

  const kpiItems: Kpi[] = [
    {
      label: 'New fault reports', value: rows.filter(row => str(row.requestedDate).slice(0, 10) === TODAY()).length, foot: `${rows.filter(row => str(row.requestedDate).slice(0, 10) === TODAY() && /qr|scan/i.test(str(row.source) + str(row.description))).length} by QR scan today`,
      icon: <AlertTriangle size={16} />, tone: 'at',
      onClick: () => setKpiFilter(current => current === 'new' ? 'all' : 'new'), active: kpiFilter === 'new',
    },
    {
      label: 'Open work orders', value: openRows.length, foot: `${highOpen} high or urgent`, icon: <Wrench size={16} />,
      onClick: () => setKpiFilter(current => current === 'open' ? 'all' : 'open'), active: kpiFilter === 'open',
    },
    {
      label: 'Time to fix', value: `${mttr} days`, foot: 'Average · target 3 days', icon: <Clock size={16} />,
      onClick: () => setKpiFilter(current => current === 'fix' ? 'all' : 'fix'), active: kpiFilter === 'fix',
    },
    {
      label: 'Downtime this month', value: `${downtimeTotal} days`, foot: `Boats and vehicles ${fleetDays} · everything else ${Math.max(0, downtimeTotal - fleetDays)}`,
      icon: <Hourglass size={16} />, tone: 'at',
      onClick: () => setKpiFilter(current => current === 'downtime' ? 'all' : 'downtime'), active: kpiFilter === 'downtime',
    },
    {
      label: 'Waiting for parts', value: rows.filter(isWaitingParts).length, foot: longestParts ? `Longest ${longestParts} days` : 'Nothing blocked',
      icon: <Package size={16} />, tone: 'at',
      onClick: () => setKpiFilter(current => current === 'parts' ? 'all' : 'parts'), active: kpiFilter === 'parts',
    },
    {
      label: 'Repeat faults', value: repeatAssets.length, foot: 'Same asset 3 times in 30 days', icon: <RotateCcw size={16} />, tone: 'cr',
      onClick: () => setKpiFilter(current => current === 'repeat' ? 'all' : 'repeat'), active: kpiFilter === 'repeat',
    },
  ];

  const priorityLabel = (row: WorkOrder) => {
    const asset = assetById.get(str(row.assetId));
    const lifeSafety = /life[\s-]?safety/i.test(str(asset?.cat)) || num(asset?.isLifeSafety) === 1;
    if (/urgent|critical/i.test(str(row.priority)) || (lifeSafety && /high/i.test(str(row.priority)))) return 'Urgent · life-safety';
    return str(row.priority) || 'Medium';
  };

  const warranty = (row: WorkOrder) => {
    const asset = assetById.get(str(row.assetId));
    const end = str(asset?.warrantyEnd || asset?.warranty).slice(0, 10);
    if (end && end >= TODAY()) return `Covered · ${str(asset?.supplier) || 'warranty'}`;
    return 'Expired';
  };

  const priorityOptions = useMemo(() => [...new Set(rows.map(row => str(row.priority)).filter(Boolean))].sort(), [rows]);
  const assigneeOptions = useMemo(() => [...new Set([
    ...rows.map(row => str(row.assignedTo)).filter(Boolean),
    ...assets.map(asset => str(asset.custodian)).filter(Boolean),
    'Contractor',
  ])].sort(), [rows, assets]);
  const assetOptions = useMemo(() => [...new Set(rows.map(row => str(row.assetName)).filter(Boolean))].sort(), [rows]);

  function replaceRow(next: WorkOrder | undefined) {
    if (!next?.id) return;
    setRows(current => current.map(row => str(row.id) === str(next.id) ? next : row));
    setSelected(current => (current && str(current.id) === str(next.id) ? next : current));
  }

  async function stateAction(body: Record<string, unknown>, message: string) {
    setSaving(true);
    try {
      const result = await apiJson<{ workOrder?: WorkOrder; warranty?: { covered?: boolean; message?: string; provider?: string } }>('/api/assets/work-orders/state', {
        method: 'POST', body: JSON.stringify(body),
      });
      replaceRow(result.workOrder);
      const covered = result.warranty?.covered;
      toast.show(covered ? `${message} Warranty: ${result.warranty?.message || 'covered — claim, do not pay'}.` : message);
      setModal('');
      await load(true);
      if (result.workOrder) void loadActivity(result.workOrder);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  }

  function openForm(row?: WorkOrder) {
    setForm(row ? {
      id: str(row.id), assetId: str(row.assetId), type: str(row.type) || 'Repair', priority: str(row.priority) || 'Medium',
      assignedTo: str(row.assignedTo), problem: str(row.title), estimatedCost: str(row.estimatedCost), photos: '',
    } : { ...emptyForm, assetId: assets[0] ? str(assets[0].id) : '' });
    setFormErrors({});
    setModal('form');
  }

  async function submitForm(draft = false) {
    const errors: Record<string, string> = {};
    if (!form.assetId) errors.assetId = 'This field is required';
    if (!form.type) errors.type = 'This field is required';
    if (!form.priority) errors.priority = 'This field is required';
    if (!form.problem.trim()) errors.problem = 'This field is required';
    setFormErrors(errors);
    if (Object.keys(errors).length) return;

    if (form.id) {
      await stateAction({
        action: 'edit', id: form.id, title: form.problem, description: form.problem, type: form.type,
        priority: form.priority, assignedTo: form.assignedTo, estimatedCost: Number(form.estimatedCost) || 0,
      }, 'Work order updated.');
      return;
    }

    setSaving(true);
    try {
      const result = await apiJson<{ workOrder?: WorkOrder }>('/api/assets/work-orders/state', {
        method: 'POST',
        body: JSON.stringify({
          action: 'create', assetId: form.assetId, title: form.problem, description: form.problem,
          type: form.type, priority: form.priority, assignedTo: form.assignedTo,
          estimatedCost: Number(form.estimatedCost) || 0, status: draft ? 'Draft' : 'Open', source: 'manual',
        }),
      });
      replaceRow(result.workOrder);
      toast.show(draft ? 'Saved as draft.' : 'Work order raised.');
      setModal('');
      await load(true);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not raise the work order.');
    } finally {
      setSaving(false);
    }
  }

  async function addComment(text: string) {
    if (!selected) return;
    try {
      const result = await apiJson<{ comment?: AssetRow }>('/api/assets/activity', {
        method: 'POST', body: JSON.stringify({ entity: 'work-order', id: str(selected.id), text }),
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

  function exportRows(format: 'xlsx' | 'pdf') {
    void downloadReportTable({
      title: 'Faults & Work Orders',
      headers: ['Job', 'Work order', 'Asset', 'Priority', 'Assigned to', 'Downtime', 'Warranty', 'Status'],
      rows: filtered.map(row => [
        str(row.title), str(row.woNo) || str(row.id), str(row.assetName), priorityLabel(row), str(row.assignedTo),
        `${downtimeDays(row)} days`, warranty(row), statusLabel(row),
      ]),
    }, format, 'Assets').then(
      () => toast.show(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.'),
      err => toast.show(err instanceof Error ? err.message : 'Export failed.'),
    );
  }

  const docs: DocumentRow[] = [];

  return (
    <div className="assetp">
      <AssetHead
        icon={<Wrench size={26} />}
        title="Faults & Work Orders"
        sub="Assets · anyone reports a fault by scanning the QR; the team turns it into a work order and tracks downtime"
        period={period}
        onPeriod={value => setPeriod(value as Period)}
        periods={PERIODS}
        year={year}
        years={years}
        onYear={setYear}
        onCustomize={() => { setShowPanels(value => !value); toast.show(showPanels ? 'Panels hidden.' : 'Panels shown.'); }}
        busy={busy}
        onRefresh={() => { void load(); toast.show('Refreshed.'); }}
        onExcel={() => exportRows('xlsx')}
        onPdf={() => exportRows('pdf')}
      />
      <AssetCrumbs current="Faults & Work Orders" />

      {error && <p className="rnote at"><AlertTriangle size={16} aria-hidden="true" /><span>{error}</span></p>}

      <AssetKpis items={kpiItems} />

      {showPanels && (
        <section className="rgrid" style={{ '--c': 2 } as CSSProperties}>
          <article className="pn">
            <header className="ph">
              <span className="pic"><RotateCcw size={19} aria-hidden="true" /></span>
              <div><h3>Repeat faults · last 30 days</h3><p>Think about replacing</p></div>
            </header>
            {repeatAssets.length === 0
              ? <p className="muted">No asset has faulted three times in the last 30 days.</p>
              : <dl className="dlg">{repeatAssets.slice(0, 4).map(entry => (
                <div key={entry.id} style={{ display: 'contents' }}>
                  <dt>{entry.name}</dt>
                  <dd>{entry.count} faults{entry.cost ? ` · ${money(entry.cost)}` : ''}</dd>
                </div>
              ))}</dl>}
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Hourglass size={19} aria-hidden="true" /></span>
              <div><h3>Downtime by category · {MONTH_NAME()}</h3><p>Days out of use</p></div>
            </header>
            {downtime.length === 0
              ? <p className="muted">No downtime recorded this month.</p>
              : downtime.map(([category, days]) => (
                <div className="hbar" key={category}>
                  <span>{category}</span>
                  <div><i className={days === downtime[0][1] ? 'cr' : days > downtime[0][1] * 0.6 ? 'at' : 'ok'} style={{ width: `${Math.round((days / downtime[0][1]) * 100)}%` }} /></div>
                  <b>{days}</b>
                </div>
              ))}
          </article>
        </section>
      )}

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Wrench size={19} aria-hidden="true" /></span>
          <div><h3>Faults and work orders</h3><p>Click a row to open it</p></div>
          <div className="pa">
            <span className="seg2">
              <button type="button" className={cx(view === 'table' && 'on')} onClick={() => setView('table')} aria-pressed={view === 'table'}>Table</button>
              <button type="button" className={cx(view === 'board' && 'on')} onClick={() => setView('board')} aria-pressed={view === 'board'}>Board</button>
            </span>
          </div>
        </header>

        <AssetTabs tabs={tabs} value={tab} onChange={value => { setTab(value); setKpiFilter('all'); }} />

        <div className="tb">
          <AssetSearch value={query} onChange={setQuery} label="Search Faults & Work Orders" />
          <AssetChipSelect label="Priority" value={priority} options={priorityOptions} onChange={setPriority} />
          <AssetChipSelect label="Assigned to" value={assignedTo} options={assigneeOptions} onChange={setAssignedTo} />
          <AssetChipSelect label="Asset" value={assetFilter} options={assetOptions} onChange={setAssetFilter} />
          <span className="sp" />
          <AssetButton size="xs" icon={<SlidersHorizontal size={15} aria-hidden="true" />} onClick={() => { setPriority('All'); setAssignedTo('All'); setAssetFilter('All'); setKpiFilter('all'); setQuery(''); toast.show('Filters cleared.'); }}>Filters</AssetButton>
          <AssetButton size="xs" onClick={() => exportRows('xlsx')}>Export</AssetButton>
          <AssetButton size="xs" icon={<AlertTriangle size={15} aria-hidden="true" />} onClick={() => openForm()} disabled={!canWrite}>Report a fault</AssetButton>
          <AssetButton size="xs" variant="primary" icon={<Plus size={15} aria-hidden="true" />} onClick={() => openForm()} disabled={!canWrite}>Raise work order</AssetButton>
        </div>

        {view === 'table' ? (
          <>
            <AssetTable
              head={[{ label: 'Job' }, { label: 'Work order' }, { label: 'Asset' }, { label: 'Priority' }, { label: 'Assigned to' }, { label: 'Downtime' }, { label: 'Warranty' }, { label: 'Status' }, { label: 'Open', className: 'ra' }]}
              widths={['20%', '9%', '13%', '11%', '10%', '7%', '11%', '10%', '9%']}
              empty={!visible.length}
            >
              {visible.map(row => {
                const label = statusLabel(row);
                const tone = label === 'Done' ? 'ok' : label === 'In progress' || label === 'Assigned' ? 'in' : label === 'Waiting for parts' || label === 'Fault reported' ? 'at' : 'nu';
                return (
                  <tr key={str(row.id)} onClick={() => setSelected(row)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') setSelected(row); }}>
                    <td>{str(row.title)}</td>
                    <td className="ref">{str(row.woNo) || str(row.id)}</td>
                    <td>{str(row.assetName) || str(row.assetTag) || '—'}</td>
                    <td>{priorityLabel(row)}</td>
                    <td className="b"><span className="avs">{initials(str(row.assignedTo) || '—')}</span>{str(row.assignedTo) || 'Unassigned'}</td>
                    <td>{downtimeDays(row)} days</td>
                    <td>{warranty(row)}</td>
                    <td><AssetPill status={label} tone={tone} /></td>
                    <td className="ra"><button type="button" className="rbtn" aria-label={`Open ${str(row.woNo) || str(row.id)}`}><ChevronRight size={15} aria-hidden="true" /></button></td>
                  </tr>
                );
              })}
            </AssetTable>

            {visible.length > 0 && (
              <AssetPager from={safePage * PAGE_SIZE + 1} to={safePage * PAGE_SIZE + visible.length} total={filtered.length} page={safePage} pages={pages} onPage={setPage} />
            )}
          </>
        ) : (
          <section style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 10 }}>
            {['Fault reported', 'Open', 'Assigned', 'Waiting for parts', 'In progress', 'Done'].map(column => {
              const cards = filtered.filter(row => statusLabel(row) === column);
              return (
                <div key={column} className="pn" style={{ padding: '10px 10px 12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8, fontSize: 12, fontWeight: 600 }}>
                    <span style={{ flex: 1 }}>{column}</span><span className="pill nu">{cards.length}</span>
                  </div>
                  {cards.slice(0, 6).map(row => (
                    <button key={str(row.id)} type="button" onClick={() => setSelected(row)} style={{ all: 'unset', cursor: 'pointer', display: 'block', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 9px', marginBottom: 6, background: '#fff', width: '100%', boxSizing: 'border-box' }}>
                      <b style={{ display: 'block', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{str(row.title)}</b>
                      <span className="muted" style={{ fontSize: 12 }}>{str(row.assetName)} · {downtimeDays(row)} days</span>
                    </button>
                  ))}
                  {!cards.length && <p className="muted" style={{ fontSize: 12, margin: 0 }}>Empty</p>}
                </div>
              );
            })}
          </section>
        )}

        <p className="foot">Faults &amp; Work Orders · FAC 360 Enterprise ERP · ERP page <code>/assets/work-orders</code></p>
      </article>

      <AssetRecordDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        reference={selected ? str(selected.woNo) || str(selected.id) : ''}
        title={selected ? str(selected.title) : ''}
        pill={selected ? <AssetPill status={statusLabel(selected)} /> : null}
        flow={['Fault reported', 'Open', 'Assigned', 'In progress', 'Done', 'Closed']}
        status={selected ? statusLabel(selected) : ''}
        rejected={false}
        details={selected ? [
          { label: 'Job', value: str(selected.title) },
          { label: 'Work order', value: str(selected.woNo) || str(selected.id) },
          { label: 'Asset', value: str(selected.assetName) || str(selected.assetTag) || '—' },
          { label: 'Type', value: str(selected.type) || '—' },
          { label: 'Priority', value: priorityLabel(selected) },
          { label: 'Assigned to', value: str(selected.assignedTo) || 'Unassigned' },
          { label: 'Requested', value: fmtDate(str(selected.requestedDate)) },
          { label: 'Due', value: fmtDate(str(selected.dueDate)) },
          { label: 'Status', value: statusLabel(selected) },
          { label: 'Estimated cost', value: num(selected.estimatedCost) ? money(num(selected.estimatedCost)) : '—', section: 'Cost and cover' },
          { label: 'Actual cost', value: num(selected.actualCost) ? money(num(selected.actualCost)) : '—' },
          { label: 'Warranty', value: warranty(selected) },
          { label: 'Downtime', value: `${downtimeDays(selected)} days` },
          { label: 'Started', value: fmtDate(str(selected.startedDate)) },
          { label: 'Completed', value: fmtDate(str(selected.completedDate)) },
          { label: 'Description', value: str(selected.description) || '—' },
          { label: 'Resolution', value: str(selected.resolution) || '—' },
        ] : []}
        documents={docs}
        history={activity.history}
        comments={activity.comments}
        onComment={addComment}
        actions={selected && (
          <>
            <AssetButton onClick={() => openForm(selected)} disabled={!canWrite}><Wrench size={16} />Edit</AssetButton>
            <span className="sp" />
            <AssetButton
              variant="primary"
              disabled={!canWrite || saving || !isFault(selected)}
              onClick={() => void stateAction({ action: 'accept', id: str(selected.id) }, 'Fault accepted — the warranty was checked.')}
            >Accept fault</AssetButton>
            <AssetButton
              disabled={!canWrite || saving || !['Fault reported', 'Open', 'Assigned', 'Waiting for parts'].includes(statusLabel(selected))}
              onClick={() => { setAssignTo(str(selected.assignedTo)); setModal('assign'); }}
            >Assign</AssetButton>
            <AssetButton
              disabled={!canWrite || saving || !['Fault reported', 'Open', 'Assigned', 'In progress'].includes(statusLabel(selected))}
              onClick={() => void stateAction({ action: 'parts', id: str(selected.id) }, 'Moved to waiting for parts.')}
            >Waiting for parts</AssetButton>
            <AssetButton
              disabled={!canWrite || saving || statusLabel(selected) === 'Done'}
              onClick={() => void stateAction({ action: 'done', id: str(selected.id) }, 'Work order marked done.')}
            >Mark done</AssetButton>
          </>
        )}
      />

      <AssetModal
        open={modal === 'form'}
        title={form.id ? 'Edit work order' : 'Raise work order'}
        onClose={() => setModal('')}
        footer={(
          <>
            <AssetButton onClick={() => setModal('')}>Cancel</AssetButton>
            <AssetButton onClick={() => void submitForm(true)} disabled={saving}>Save as draft</AssetButton>
            <AssetButton variant="primary" onClick={() => void submitForm(false)} disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Raise work order'}</AssetButton>
          </>
        )}
      >
        <fieldset>
          <legend>Work order</legend>
          <div className="fg">
            <Field label="Asset" required error={formErrors.assetId}>
              <select value={form.assetId} onChange={event => setForm({ ...form, assetId: event.target.value })}>
                <option value="">Select…</option>
                {assets.slice(0, 300).map(asset => <option key={str(asset.id)} value={str(asset.id)}>{str(asset.name)}</option>)}
              </select>
            </Field>
            <Field label="Type" required error={formErrors.type}>
              <select value={form.type} onChange={event => setForm({ ...form, type: event.target.value })}>
                {['Repair', 'Planned maintenance', 'Inspection follow-up'].map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <Field label="Priority" required error={formErrors.priority}>
              <select value={form.priority} onChange={event => setForm({ ...form, priority: event.target.value })}>
                {['Low', 'Medium', 'High', 'Urgent · life-safety'].map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <Field label="Assign to">
              <select value={form.assignedTo} onChange={event => setForm({ ...form, assignedTo: event.target.value })}>
                <option value="">Select…</option>
                {assigneeOptions.map(option => <option key={option}>{option}</option>)}
              </select>
            </Field>
            <div className="ff wide">
              <Field label="Problem" required error={formErrors.problem}>
                <textarea rows={3} value={form.problem} onChange={event => setForm({ ...form, problem: event.target.value })} />
              </Field>
            </div>
            <Field label="Estimated cost (AED)">
              <input type="number" min="0" placeholder="AED" value={form.estimatedCost} onChange={event => setForm({ ...form, estimatedCost: event.target.value })} />
            </Field>
            <div className="ff wide">
              <label>Photos</label>
              <label className="drop">
                <Package size={18} aria-hidden="true" />
                <span>Drop files or <u>browse</u></span>
                <small>PDF, JPG, PNG · up to 10 MB</small>
                <input type="file" hidden multiple onChange={event => {
                  const names = Array.from(event.target.files || []).map(file => file.name).join(' · ');
                  setForm(current => ({ ...current, photos: names }));
                  event.target.value = '';
                }} />
              </label>
              {form.photos && <small className="muted">{form.photos}</small>}
            </div>
          </div>
        </fieldset>
        <p className="fnote"><RotateCcw size={15} aria-hidden="true" />After you submit: Fault reported → Open → Assigned → In progress → Done → Closed</p>
      </AssetModal>

      <AssetModal
        open={modal === 'assign'}
        small
        title="Assign work order"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving || !assignTo} onClick={() => selected && void stateAction({ action: 'assign', id: str(selected.id), assignedTo: assignTo }, `Assigned to ${assignTo}.`)}>Assign</AssetButton></>}
      >
        <div className="ff wide"><Field label="Assign to" required>
          <select value={assignTo} onChange={event => setAssignTo(event.target.value)}>
            <option value="">Select…</option>
            {assigneeOptions.map(option => <option key={option}>{option}</option>)}
          </select>
        </Field></div>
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
