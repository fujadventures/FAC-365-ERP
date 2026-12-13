'use client';

/* Requests & Check-out — design-mockups/assets-redesign/07-Assets--requests.html.
   The full chain runs on real rows: submit, supervisor, Assets manager, issue
   with QR/signature, return with condition; a damaged return opens a work order. */

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import {
  AlertTriangle, Check, CheckCheck, ChevronRight, Clock, Package, Plus, RotateCcw, ScanLine,
  Share2, SlidersHorizontal, Wrench,
} from 'lucide-react';
import { apiJson } from '@/lib/api-client';
import { downloadReportTable } from '@/lib/report-export';
import { useERP } from '@/context/ERPContext';
import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import {
  AssetButton, AssetChipSelect, AssetCrumbs, AssetHead, AssetKpis, AssetModal, AssetPager, AssetPill,
  AssetSearch, AssetTable, AssetTabs, useToast, type Kpi,
} from './AssetShell';
import AssetRecordDrawer, { type CommentRow, type DocumentRow, type HistoryRow } from './AssetRecordDrawer';
import { daysUntil, fmtDate, initials, num, PERIODS, periodStart, str, type AssetRow, type Period } from './types';
import './assets-prototype.css';

type RequestRow = AssetRow;
type Kit = { id: string; name?: string; links: AssetRow[] };
type Modal = '' | 'form' | 'approve' | 'reject' | 'issue' | 'return' | 'reason';

const PAGE_SIZE = 12;
const TODAY = () => new Date().toISOString().slice(0, 10);
const MONTH = () => TODAY().slice(0, 7);

const statusOf = (row: RequestRow) => (str(row.status) === 'Draft' ? 'Submitted' : str(row.status));
const isOverdue = (row: RequestRow) => statusOf(row) === 'Issued' && str(row.returnDate).slice(0, 10) < TODAY();
const isDamaged = (row: RequestRow) => /damaged|poor|fail/i.test(str(row.returnedCondition));

const requestAssets = (row: RequestRow): string[] => {
  try {
    const items = JSON.parse(str(row.items) || '[]') as { assetId?: string; name?: string }[];
    return items.map(item => item.assetId || item.name || '').filter(Boolean);
  } catch { return str(row.assetId) ? [str(row.assetId)] : []; }
};

const titleOf = (row: RequestRow) => {
  const trip = str(row.tripName) || str(row.purpose) || 'Equipment request';
  const people = num(row.people);
  return people > 1 ? `${trip} · ${people} people` : trip;
};

const emptyForm = {
  id: '', tripName: '', kitId: '', extraItems: '', neededFrom: '', returnBy: '', people: '1', notes: '',
};

export default function RequestsPage() {
  const { currentUser } = useERP();
  const canWrite = hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'Assets', 'Asset Management', 'Maintenance');
  const canApprove = hasOrganizationAccess(currentUser) || inDepartment(currentUser, 'Assets', 'Asset Management');
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [assets, setAssets] = useState<AssetRow[]>([]);
  const [kits, setKits] = useState<Kit[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [year, setYear] = useState('all');
  const [showPanels, setShowPanels] = useState(true);
  const [tab, setTab] = useState('All');
  const [kpiFilter, setKpiFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [requestedBy, setRequestedBy] = useState('All');
  const [trip, setTrip] = useState('All');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const [activity, setActivity] = useState<{ history: HistoryRow[]; comments: CommentRow[] }>({ history: [], comments: [] });
  const [modal, setModal] = useState<Modal>('');
  const [form, setForm] = useState<Record<string, string>>({ ...emptyForm });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [issueForm, setIssueForm] = useState({ assetId: '', condition: 'Good', signature: '' });
  const [returnForm, setReturnForm] = useState({ condition: 'Good', notes: '' });
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true);
    setError('');
    try {
      const [list, register, kitData] = await Promise.all([
        apiJson<{ items: RequestRow[] }>('/api/assets/requests'),
        apiJson<{ items: AssetRow[] }>('/api/assets/ops'),
        apiJson<{ items: AssetRow[]; links: AssetRow[] }>('/api/assets/ops?view=kits'),
      ]);
      setAssets(Array.isArray(register.items) ? register.items : []);
      const links = Array.isArray(kitData.links) ? kitData.links : [];
      setKits((Array.isArray(kitData.items) ? kitData.items : []).map(kit => ({
        id: str(kit.id), name: str(kit.name),
        links: links.filter(link => str(link.kitId) === str(kit.id)),
      })));
      setRows(Array.isArray(list.items) ? list.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load requests.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setPage(0); }, [tab, query, requestedBy, trip, kpiFilter, period, year]);

  const loadActivity = useCallback(async (row: RequestRow | null) => {
    if (!row) { setActivity({ history: [], comments: [] }); return; }
    try {
      const data = await apiJson<{ audit?: AssetRow[]; comments?: AssetRow[] }>(`/api/assets/activity?entity=request&id=${encodeURIComponent(str(row.id))}`);
      setActivity({
        history: (data.audit ?? []).map(entry => ({
          title: str(entry.action) || 'Updated',
          meta: `${str(entry.actor) || 'Assets'} · ${fmtDate(str(entry.createdAt))}${str(entry.reason) ? ` · ${str(entry.reason)}` : ''}`,
        })),
        comments: (data.comments ?? []).map(entry => ({ id: str(entry.id), author: str(entry.author), text: str(entry.text), createdAt: str(entry.createdAt) })),
      });
    } catch { setActivity({ history: [], comments: [] }); }
  }, []);

  useEffect(() => { void loadActivity(selected); }, [selected, loadActivity]);

  const assetById = useMemo(() => new Map(assets.map(asset => [str(asset.id), asset])), [assets]);
  const years = useMemo(() => [...new Set(rows.map(row => str(row.submittedDate).slice(0, 4)).filter(Boolean))].sort().reverse(), [rows]);
  const periodRows = useMemo(() => rows.filter(row => {
    const date = str(row.submittedDate).slice(0, 10);
    if (year !== 'all' && date && !date.startsWith(year)) return false;
    if (period === 'all') return true;
    return Boolean(date) && date >= periodStart(period);
  }), [rows, period, year]);
  const lifeSafetyOverdue = rows.filter(row => isOverdue(row) && requestAssets(row).some(id => {
    const asset = assetById.get(id);
    return asset && (/life[\s-]?safety/i.test(str(asset.cat)) || num(asset.isLifeSafety) === 1);
  })).length;

  const waitingRows = rows.filter(row => ['Submitted', 'Approved'].includes(statusOf(row)));
  const oldest = waitingRows.reduce((max, row) => { const age = Math.abs(Math.min(0, daysUntil(str(row.submittedDate).slice(0, 10)) || 0)); return Math.max(max, Number.isNaN(age) ? 0 : age); }, 0);
  const outRows = rows.filter(row => statusOf(row) === 'Issued');
  const outItems = outRows.reduce((sum, row) => sum + (requestAssets(row).length || num(row.quantity) || 1), 0);
  const outTrips = new Set(outRows.map(row => str(row.tripName)).filter(Boolean)).size;
  const clashRows = rows.filter(row => str(row.clashStatus) === 'clash');
  const damagedRows = rows.filter(row => isDamaged(row) && str(row.returnedAt).slice(0, 7) === MONTH());
  const returned90 = rows.filter(row => statusOf(row) === 'Returned' && daysUntil(str(row.returnedAt).slice(0, 10)) >= -90);
  const onTime = returned90.filter(row => str(row.returnedAt).slice(0, 10) <= str(row.returnDate).slice(0, 10)).length;

  const matchesKpi = useCallback((row: RequestRow) => {
    switch (kpiFilter) {
      case 'waiting': return ['Submitted', 'Approved'].includes(statusOf(row));
      case 'out': return statusOf(row) === 'Issued' && !isOverdue(row);
      case 'overdue': return isOverdue(row);
      case 'clash': return str(row.clashStatus) === 'clash';
      case 'damaged': return isDamaged(row);
      case 'returned': return statusOf(row) === 'Returned';
      default: return true;
    }
  }, [kpiFilter]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return periodRows.filter(row => {
      if (!matchesKpi(row)) return false;
      const status = statusOf(row);
      if (tab === 'Submitted' && status !== 'Submitted') return false;
      if (tab === 'Approved' && !['Approved', 'Ready to collect'].includes(status)) return false;
      if (tab === 'Issued' && (status !== 'Issued' || isOverdue(row))) return false;
      if (tab === 'Overdue' && !isOverdue(row)) return false;
      if (tab === 'Returned' && status !== 'Returned') return false;
      if (requestedBy !== 'All' && str(row.empName) !== requestedBy) return false;
      if (trip !== 'All' && str(row.tripName) !== trip) return false;
      if (!needle) return true;
      return `${str(row.id)} ${str(row.empName)} ${str(row.tripName)} ${str(row.purpose)} ${status} ${requestAssets(row).join(' ')}`
        .toLowerCase().includes(needle);
    });
  }, [periodRows, tab, requestedBy, trip, query, matchesKpi]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  const tabs = useMemo(() => ([
    { id: 'All', label: 'All', count: rows.filter(matchesKpi).length },
    { id: 'Submitted', label: 'Submitted', count: rows.filter(row => matchesKpi(row) && statusOf(row) === 'Submitted').length },
    { id: 'Approved', label: 'Approved', count: rows.filter(row => matchesKpi(row) && ['Approved', 'Ready to collect'].includes(statusOf(row))).length },
    { id: 'Issued', label: 'Issued', count: rows.filter(row => matchesKpi(row) && statusOf(row) === 'Issued' && !isOverdue(row)).length },
    { id: 'Overdue', label: 'Overdue', count: rows.filter(row => matchesKpi(row) && isOverdue(row)).length },
    { id: 'Returned', label: 'Returned', count: rows.filter(row => matchesKpi(row) && statusOf(row) === 'Returned').length },
  ]), [rows, matchesKpi]);

  const kpiItems: Kpi[] = [
    {
      label: 'Waiting approval', value: waitingRows.length, foot: waitingRows.length ? `Oldest ${oldest} day${oldest === 1 ? '' : 's'}` : 'Nothing waiting',
      icon: <CheckCheck size={16} />, tone: 'at',
      onClick: () => setKpiFilter(current => current === 'waiting' ? 'all' : 'waiting'), active: kpiFilter === 'waiting',
    },
    {
      label: 'Out now', value: `${outItems} items`, foot: `On ${outTrips} trip${outTrips === 1 ? '' : 's'} and events`,
      icon: <Share2 size={16} />,
      onClick: () => setKpiFilter(current => current === 'out' ? 'all' : 'out'), active: kpiFilter === 'out',
    },
    {
      label: 'Overdue returns', value: rows.filter(isOverdue).length, foot: `${lifeSafetyOverdue} are life-safety gear`,
      icon: <Clock size={16} />, tone: 'cr',
      onClick: () => setKpiFilter(current => current === 'overdue' ? 'all' : 'overdue'), active: kpiFilter === 'overdue',
    },
    {
      label: 'Booking clashes', value: clashRows.length, foot: clashRows[0] ? str(clashRows[0].clashNote) || 'Same asset, same dates' : 'No overlaps',
      icon: <AlertTriangle size={16} />, tone: 'cr',
      onClick: () => setKpiFilter(current => current === 'clash' ? 'all' : 'clash'), active: kpiFilter === 'clash',
    },
    {
      label: 'Returned damaged', value: damagedRows.length, foot: 'This month · work orders made',
      icon: <Wrench size={16} />, tone: 'at',
      onClick: () => setKpiFilter(current => current === 'damaged' ? 'all' : 'damaged'), active: kpiFilter === 'damaged',
    },
    {
      label: 'Returned on time', value: `${returned90.length ? Math.round((onTime / returned90.length) * 100) : 100}%`, foot: 'Last 90 days',
      icon: <Check size={16} />,
      onClick: () => setKpiFilter(current => current === 'returned' ? 'all' : 'returned'), active: kpiFilter === 'returned',
    },
  ];

  const overdueRows = useMemo(() => rows.filter(isOverdue).slice(0, 4), [rows]);

  const requestedByOptions = useMemo(() => [...new Set(rows.map(row => str(row.empName)).filter(Boolean))].sort(), [rows]);
  const tripOptions = useMemo(() => [...new Set(rows.map(row => str(row.tripName)).filter(Boolean))].sort(), [rows]);

  function replaceRow(next: RequestRow | undefined) {
    if (!next?.id) return;
    setRows(current => current.map(row => str(row.id) === str(next.id) ? next : row));
    setSelected(current => (current && str(current.id) === str(next.id) ? next : current));
  }

  async function post(body: Record<string, unknown>, message: string) {
    setSaving(true);
    try {
      const result = await apiJson<{ request?: RequestRow; workOrderId?: string }>('/api/assets/requests', {
        method: 'PATCH', body: JSON.stringify(body),
      });
      replaceRow(result.request);
      toast.show(result.workOrderId ? `${message} Work order ${result.workOrderId} created.` : message);
      setModal('');
      setReason('');
      await load(true);
      if (result.request) void loadActivity(result.request);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setSaving(false);
    }
  }

  async function submitForm(draft = false) {
    const errors: Record<string, string> = {};
    if (!form.tripName.trim()) errors.tripName = 'This field is required';
    if (!form.neededFrom) errors.neededFrom = 'This field is required';
    if (!form.returnBy) errors.returnBy = 'This field is required';
    if (form.neededFrom && form.returnBy && form.returnBy < form.neededFrom) errors.returnBy = 'Return must be after the needed date';
    setFormErrors(errors);
    if (Object.keys(errors).length) return;

    const kit = kits.find(entry => entry.id === form.kitId);
    const items = kit ? kit.links.map(link => ({ assetId: str(link.assetId) })).filter(item => item.assetId) : [];
    const notes = [form.notes.trim(), form.extraItems.trim() ? `Extra items: ${form.extraItems.trim()}` : ''].filter(Boolean).join(' · ');

    setSaving(true);
    try {
      if (form.id) {
        const result = await apiJson<{ request?: RequestRow }>('/api/assets/requests', {
          method: 'PATCH',
          body: JSON.stringify({ action: 'edit', id: form.id, tripName: form.tripName, notes, requiredDate: form.neededFrom, returnDate: form.returnBy, people: Number(form.people) || 1, kitId: form.kitId }),
        });
        replaceRow(result.request);
        toast.show('Request updated.');
      } else {
        const result = await apiJson<{ request?: RequestRow }>('/api/assets/requests', {
          method: 'POST',
          body: JSON.stringify({
            tripName: form.tripName, purpose: notes, requiredDate: form.neededFrom, returnDate: form.returnBy,
            people: Number(form.people) || 1, kitId: form.kitId, items, status: draft ? 'Draft' : 'Submitted',
          }),
        });
        if (result.request) replaceRow(result.request);
        toast.show(draft ? 'Saved as draft.' : 'Request submitted — now with the supervisor.');
      }
      setModal('');
      await load(true);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Could not save the request.');
    } finally {
      setSaving(false);
    }
  }

  function openForm(row?: RequestRow) {
    if (row) {
      setForm({
        id: str(row.id), tripName: str(row.tripName), kitId: str(row.kitId), extraItems: '',
        neededFrom: str(row.requiredDate).slice(0, 10), returnBy: str(row.returnDate).slice(0, 10),
        people: String(num(row.people) || 1), notes: str(row.purpose),
      });
    } else {
      const today = TODAY();
      const inThree = new Date(); inThree.setDate(inThree.getDate() + 3);
      setForm({ ...emptyForm, neededFrom: today, returnBy: inThree.toISOString().slice(0, 10) });
    }
    setFormErrors({});
    setModal('form');
  }

  function openIssue(row: RequestRow) {
    const first = assets.find(asset => str(asset.quarantineStatus) !== 'quarantined' && str(asset.status) !== 'Issued' && str(asset.status) !== 'Retired');
    setIssueForm({ assetId: first ? str(first.id) : '', condition: 'Good', signature: '' });
    setSelected(row);
    setModal('issue');
  }

  async function addComment(text: string) {
    if (!selected) return;
    try {
      const result = await apiJson<{ comment?: AssetRow }>('/api/assets/activity', {
        method: 'POST', body: JSON.stringify({ entity: 'request', id: str(selected.id), text }),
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
      title: 'Requests & Check-out',
      headers: ['Request', 'Reference', 'Requested by', 'Trip or event', 'Needed', 'Return by', 'Clash check', 'Status'],
      rows: filtered.map(row => {
        const status = isOverdue(row) ? 'Overdue' : statusOf(row);
        return [
          titleOf(row), str(row.id), str(row.empName), str(row.tripName), fmtDate(str(row.requiredDate)), fmtDate(str(row.returnDate)),
          isOverdue(row) ? `${Math.abs(daysUntil(str(row.returnDate)))} days late` : str(row.clashStatus) === 'clash' ? (str(row.clashNote) || 'Clash') : 'OK',
          status,
        ];
      }),
    }, format, 'Assets').then(
      () => toast.show(format === 'pdf' ? 'PDF downloaded.' : 'Excel file downloaded.'),
      err => toast.show(err instanceof Error ? err.message : 'Export failed.'),
    );
  }

  const selectedDocs: DocumentRow[] = (() => {
    if (!selected) return [];
    const docs: DocumentRow[] = [];
    try {
      const photos = JSON.parse(str(selected.photos) || '[]') as string[];
      photos.forEach((photo, index) => { if (photo) docs.push({ name: `Photo ${index + 1}.jpg`, data: photo, meta: 'Photo proof' }); });
    } catch { /* no photos */ }
    if (str(selected.signature)) docs.push({ name: 'Signature.txt', data: `data:text/plain;charset=utf-8,${encodeURIComponent(str(selected.signature))}`, meta: 'Digitally signed' });
    return docs;
  })();

  const flowStatus = selected ? (statusOf(selected) === 'Rejected' ? 'Submitted' : statusOf(selected)) : '';

  return (
    <div className="assetp">
      <AssetHead
        icon={<Package size={26} />}
        title="Requests & Check-out"
        sub="Assets · borrow, issue and return equipment — trip kits, clash check and QR handover"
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
      <AssetCrumbs current="Requests & Check-out" />

      {error && <p className="rnote at"><AlertTriangle size={16} aria-hidden="true" /><span>{error}</span></p>}

      <AssetKpis items={kpiItems} />

      <p className="rnote in">
        <Clock size={16} aria-hidden="true" />
        <span>Handover: scan every QR and sign on the phone. Return: scan, choose the condition, add a photo if damaged — a work order is made for you.</span>
      </p>

      {showPanels && (
        <section className="rgrid" style={{ '--c': 2 } as CSSProperties}>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Package size={19} aria-hidden="true" /></span>
              <div><h3>Trip kits</h3><p>Issue a whole kit in one go</p></div>
            </header>
            {kits.length === 0
              ? <p className="muted">No trip kits recorded yet.</p>
              : <dl className="dlg">{kits.slice(0, 5).map(kit => (<div key={kit.id} style={{ display: 'contents' }}><dt>{kit.name || kit.id}</dt><dd>{kit.links.length} items</dd></div>))}</dl>}
          </article>
          <article className="pn">
            <header className="ph">
              <span className="pic"><Clock size={19} aria-hidden="true" /></span>
              <div><h3>Overdue returns</h3><p>Reminder sent every morning</p></div>
            </header>
            {overdueRows.length === 0
              ? <p className="muted">No overdue returns. The reminder rules are quiet.</p>
              : <dl className="dlg">{overdueRows.map(row => (<div key={str(row.id)} style={{ display: 'contents' }}><dt>{titleOf(row)} · {str(row.empName)}</dt><dd>{Math.abs(daysUntil(str(row.returnDate)))} days late{lifeSafetyOverdue && requestAssets(row).some(id => num(assetById.get(id)?.isLifeSafety) === 1) ? ' · life-safety' : ''}</dd></div>))}</dl>}
          </article>
        </section>
      )}

      <article className="pn tp">
        <header className="ph">
          <span className="pic"><Package size={19} aria-hidden="true" /></span>
          <div><h3>Equipment requests</h3><p>Click a row to open it</p></div>
        </header>

        <AssetTabs tabs={tabs} value={tab} onChange={value => { setTab(value); setKpiFilter('all'); }} />

        <div className="tb">
          <AssetSearch value={query} onChange={setQuery} label="Search Requests & Check-out" />
          <AssetChipSelect label="Requested by" value={requestedBy} options={requestedByOptions} onChange={setRequestedBy} />
          <AssetChipSelect label="Trip or event" value={trip} options={tripOptions} onChange={setTrip} />
          <span className="sp" />
          <AssetButton size="xs" icon={<SlidersHorizontal size={15} aria-hidden="true" />} onClick={() => { setKpiFilter('all'); setRequestedBy('All'); setTrip('All'); setQuery(''); toast.show('Filters cleared.'); }}>Filters</AssetButton>
          <AssetButton size="xs" onClick={() => exportRows('xlsx')}>Export</AssetButton>
          <AssetButton size="xs" icon={<ScanLine size={15} aria-hidden="true" />} onClick={() => {
            const first = rows.find(row => statusOf(row) === 'Issued');
            if (!first) { toast.show('There is nothing out to return.'); return; }
            setSelected(first);
            setReturnForm({ condition: 'Good', notes: '' });
            setModal('return');
          }}>Scan to return</AssetButton>
          <AssetButton size="xs" variant="primary" icon={<Plus size={15} aria-hidden="true" />} onClick={() => openForm()}>Request equipment</AssetButton>
        </div>

        <AssetTable
          head={[{ label: 'Request' }, { label: 'Reference' }, { label: 'Requested by' }, { label: 'Trip or event' }, { label: 'Needed' }, { label: 'Return by' }, { label: 'Clash check' }, { label: 'Status' }, { label: 'Open', className: 'ra' }]}
          widths={['19%', '9%', '11%', '12%', '9%', '9%', '14%', '10%', '7%']}
          empty={!visible.length}
        >
          {visible.map(row => {
            const overdue = isOverdue(row);
            const status = overdue ? 'Overdue' : statusOf(row);
            return (
              <tr key={str(row.id)} onClick={() => setSelected(row)} tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') setSelected(row); }}>
                <td>{titleOf(row)}</td>
                <td className="ref">{str(row.id)}</td>
                <td className="b"><span className="avs">{initials(str(row.empName))}</span>{str(row.empName) || '—'}</td>
                <td>{str(row.tripName) || '—'}</td>
                <td>{fmtDate(str(row.requiredDate))}</td>
                <td>{fmtDate(str(row.returnDate))}</td>
                <td>{overdue ? `${Math.abs(daysUntil(str(row.returnDate)))} days late` : str(row.clashStatus) === 'clash' ? (str(row.clashNote) || 'Clash') : 'OK'}</td>
                <td><AssetPill status={status} /></td>
                <td className="ra"><button type="button" className="rbtn" aria-label={`Open ${str(row.id)}`}><ChevronRight size={15} aria-hidden="true" /></button></td>
              </tr>
            );
          })}
        </AssetTable>

        {visible.length > 0 && (
          <AssetPager from={safePage * PAGE_SIZE + 1} to={safePage * PAGE_SIZE + visible.length} total={filtered.length} page={safePage} pages={pages} onPage={setPage} />
        )}

        <p className="foot">Requests &amp; Check-out · FAC 360 Enterprise ERP · ERP page <code>/assets/requests</code></p>
      </article>

      <AssetRecordDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        reference={selected ? str(selected.id) : ''}
        title={selected ? titleOf(selected) : ''}
        pill={selected ? <AssetPill status={isOverdue(selected) ? 'Overdue' : statusOf(selected)} /> : null}
        flow={['Submitted', 'Approved', 'Ready to collect', 'Issued', 'Returned']}
        status={flowStatus}
        rejected={selected ? statusOf(selected) === 'Rejected' : false}
        details={selected ? [
          { label: 'Request', value: titleOf(selected) },
          { label: 'Reference', value: str(selected.id) },
          { label: 'Requested by', value: str(selected.empName) || '—' },
          { label: 'Department', value: str(selected.dept) || '—' },
          { label: 'Trip or event', value: str(selected.tripName) || '—' },
          { label: 'Needed', value: fmtDate(str(selected.requiredDate)) },
          { label: 'Return by', value: fmtDate(str(selected.returnDate)) },
          { label: 'People', value: num(selected.people) || 1 },
          { label: 'Clash check', value: str(selected.clashStatus) === 'clash' ? (str(selected.clashNote) || 'Clash') : 'OK' },
          { label: 'Status', value: isOverdue(selected) ? 'Overdue' : statusOf(selected) },
          { label: 'Issued', value: fmtDate(str(selected.issuedAt)), section: 'Handover' },
          { label: 'Returned', value: fmtDate(str(selected.returnedAt)) },
          { label: 'Condition out / in', value: `${str(selected.conditionOut) || '—'} / ${str(selected.returnedCondition) || str(selected.conditionIn) || '—'}` },
          { label: 'Work order', value: str(selected.workOrderId) || '—' },
          { label: 'Notes', value: str(selected.purpose) || '—' },
        ] : []}
        documents={selectedDocs}
        history={activity.history}
        comments={activity.comments}
        onComment={addComment}
        actions={selected && (
          <>
            <AssetButton onClick={() => openForm(selected)} disabled={!canWrite || ['Issued', 'Returned', 'Rejected'].includes(statusOf(selected))}><Wrench size={16} />Edit</AssetButton>
            <span className="sp" />
            <AssetButton
              variant="primary"
              disabled={!canApprove || !['Submitted', 'Approved'].includes(statusOf(selected)) || saving}
              onClick={() => void post({ action: 'approve', id: str(selected.id), stage: statusOf(selected) === 'Submitted' ? 'supervisor' : 'manager' }, statusOf(selected) === 'Submitted' ? 'Supervisor approved.' : 'Assets manager approved — ready to collect.')}
            >Approve</AssetButton>
            <AssetButton className="dng" disabled={!canApprove || ['Issued', 'Returned', 'Rejected'].includes(statusOf(selected)) || saving} onClick={() => { setReason(''); setModal('reject'); }}>Reject</AssetButton>
            <AssetButton disabled={!canWrite || statusOf(selected) !== 'Ready to collect'} onClick={() => openIssue(selected)}>Issue with QR scan</AssetButton>
            <AssetButton disabled={!canWrite || statusOf(selected) !== 'Issued'} onClick={() => { setReturnForm({ condition: 'Good', notes: '' }); setModal('return'); }}>Return</AssetButton>
          </>
        )}
      />

      <AssetModal
        open={modal === 'form'}
        title={form.id ? 'Edit request' : 'Request equipment'}
        onClose={() => setModal('')}
        footer={(
          <>
            <AssetButton onClick={() => setModal('')}>Cancel</AssetButton>
            <AssetButton onClick={() => void submitForm(true)} disabled={saving}>Save as draft</AssetButton>
            <AssetButton variant="primary" onClick={() => void submitForm(false)} disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Check and submit'}</AssetButton>
          </>
        )}
      >
        <fieldset>
          <legend>Request</legend>
          <div className="fg">
            <Field label="Trip or event" required error={formErrors.tripName}>
              <input value={form.tripName} onChange={event => setForm({ ...form, tripName: event.target.value })} />
            </Field>
            <Field label="Kit">
              <select value={form.kitId} onChange={event => setForm({ ...form, kitId: event.target.value })}>
                <option value="">Select…</option>
                {kits.map(kit => <option key={kit.id} value={kit.id}>{kit.name || kit.id}</option>)}
              </select>
            </Field>
            <Field label="Extra items">
              <input value={form.extraItems} onChange={event => setForm({ ...form, extraItems: event.target.value })} />
            </Field>
            <Field label="Needed from" required error={formErrors.neededFrom}>
              <input type="date" value={form.neededFrom} onChange={event => setForm({ ...form, neededFrom: event.target.value })} />
            </Field>
            <Field label="Return by" required error={formErrors.returnBy}>
              <input type="date" value={form.returnBy} onChange={event => setForm({ ...form, returnBy: event.target.value })} />
            </Field>
            <Field label="People">
              <input type="number" min="1" value={form.people} onChange={event => setForm({ ...form, people: event.target.value })} />
            </Field>
            <div className="ff wide">
              <Field label="Notes"><textarea rows={3} value={form.notes} onChange={event => setForm({ ...form, notes: event.target.value })} /></Field>
            </div>
          </div>
        </fieldset>
        <p className="fnote"><RotateCcw size={15} aria-hidden="true" />After you submit: Submitted → Approved → Ready to collect → Issued → Returned</p>
      </AssetModal>

      <AssetModal
        open={modal === 'issue'}
        title="Issue with QR scan"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving || !issueForm.assetId} onClick={() => selected && void post({ action: 'issue', id: str(selected.id), assetId: issueForm.assetId, condition: issueForm.condition, signature: issueForm.signature }, 'Issued — the custodian signed for it.')}>Issue</AssetButton></>}
      >
        <div className="fg">
          <div className="ff wide"><Field label="Asset" required>
            <select value={issueForm.assetId} onChange={event => setIssueForm({ ...issueForm, assetId: event.target.value })}>
              <option value="">Select…</option>
              {assets.filter(asset => str(asset.quarantineStatus) !== 'quarantined' && str(asset.status) !== 'Retired').slice(0, 300).map(asset => (
                <option key={str(asset.id)} value={str(asset.id)}>{str(asset.name)} · {str(asset.assetTag) || str(asset.id)}</option>
              ))}
            </select>
          </Field></div>
          <Field label="Condition out" required>
            <select value={issueForm.condition} onChange={event => setIssueForm({ ...issueForm, condition: event.target.value })}>
              {['Excellent', 'Good', 'Fair'].map(option => <option key={option}>{option}</option>)}
            </select>
          </Field>
          <Field label="Signature">
            <input value={issueForm.signature} onChange={event => setIssueForm({ ...issueForm, signature: event.target.value })} placeholder="Name signed on the phone" />
          </Field>
        </div>
      </AssetModal>

      <AssetModal
        open={modal === 'return'}
        title="Return"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving} onClick={() => selected && void post({ action: 'return', id: str(selected.id), condition: returnForm.condition, notes: returnForm.notes }, returnForm.condition === 'Damaged' ? 'Returned damaged —' : 'Returned.')}>Confirm return</AssetButton></>}
      >
        <div className="fg">
          <Field label="Condition" required>
            <select value={returnForm.condition} onChange={event => setReturnForm({ ...returnForm, condition: event.target.value })}>
              {['Excellent', 'Good', 'Fair', 'Damaged'].map(option => <option key={option}>{option}</option>)}
            </select>
          </Field>
          <div className="ff wide"><Field label="Notes"><textarea rows={3} value={returnForm.notes} onChange={event => setReturnForm({ ...returnForm, notes: event.target.value })} /></Field></div>
        </div>
        <p className="fnote"><AlertTriangle size={15} aria-hidden="true" />A damaged return is sent to repair and a work order is created.</p>
      </AssetModal>

      <AssetModal
        open={modal === 'reject'}
        small
        title="Reason"
        onClose={() => setModal('')}
        footer={<><AssetButton onClick={() => setModal('')}>Cancel</AssetButton><span className="sp" /><AssetButton variant="primary" disabled={saving || !reason.trim()} onClick={() => selected && void post({ action: 'reject', id: str(selected.id), reason }, 'Rejected — the requester is notified.')}>Confirm</AssetButton></>}
      >
        <div className="ff wide"><label>Reason <em>*</em></label><textarea rows={3} value={reason} onChange={event => setReason(event.target.value)} /></div>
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
