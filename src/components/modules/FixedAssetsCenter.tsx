'use client';

/**
 * Fixed Assets Center — asset register, depreciation runs, disposal.
 * Backed by /api/fixed-assets/* (server DB).
 */
import { PageSummary, type SummaryItem, sum, n0, aedShort } from '@/components/ui/PageSummary';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { useState, useEffect, useCallback } from 'react';
import { apiJson } from '@/lib/api-client';
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { filterByQuery } from '@/lib/search-filter';

const fc = (n: number) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10);

type Tab = 'register' | 'depreciation' | 'disposal' | 'approvals' | 'notifications' | 'reports';

interface Asset {
  id: string; assetNo: string; name: string; category: string; costCenter: string;
  purchaseDate: string; purchaseCost: number; salvageValue: number; usefulLife: number;
  depreciationMethod: string; accumulatedDepreciation: number; status: string;
  glAssetAccountId: string; glDepreciationAccountId: string; glAccumDepAccountId: string;
}
interface DepLine { id: string; assetId: string; assetNo?: string; assetName?: string; amount: number; accumulatedDepreciation?: number; netBookValue?: number }
interface DepRun { id: string; runDate: string; periodStart: string; periodEnd: string; status: string; totalAmount: number; lines: DepLine[] }

/* ── Approvals & notifications (server-backed, role-filtered) ─────────── */
interface TxnStep { id: string; stage: string; stageName: string; action: string; actor: string; actorRole: string; reason: string; comment: string; fromStatus: string; toStatus: string; date: string }
interface Txn {
  id: string; ref: string; type: string; status: string; stage: string;
  currentApprover: string; assignedApprover: string; delegatedTo: string; slaDueDate: string;
  escalationLevel: number; assetNo: string; assetName: string; transactionValue: number;
  createdBy: string; createdAt: string;
}
interface TxnDetail { transaction: Txn & { payload?: string }; steps: TxnStep[]; audit: Record<string, unknown>[]; availableActions: string[] }
interface Notif {
  id: string; type: string; priority: string; title: string; message: string;
  transactionId: string; read: number; dismissed: number; createdAt: string;
}
interface ReportTable { report: string; title: string; columns: string[]; rows: Record<string, unknown>[]; total: number }
const TXN_TYPE_LABELS: Record<string, string> = {
  'asset-request': 'Asset Request', 'asset-purchase': 'Purchase', 'asset-registration': 'Registration',
  'asset-transfer': 'Transfer', 'asset-assignment': 'Assignment', 'maintenance-expenditure': 'Maintenance Spend',
  'asset-writeoff': 'Write-off', 'asset-disposal': 'Disposal', 'financial-adjustment': 'Financial Adjustment',
  'verification-discrepancy': 'Verification Discrepancy',
};
const STAGE_LABELS: Record<string, string> = {
  draft: 'Draft', 'dept-review': 'Dept. Review', 'finance-review': 'Finance Review',
  'it-review': 'IT Review', 'maintenance-review': 'Maintenance Review', 'custodian-ack': 'Custodian Ack.',
  'auditor-review': 'Auditor Review', 'final-approval': 'Final Approval', approved: 'Approved',
  executed: 'Executed', completed: 'Completed', returned: 'Returned', rejected: 'Rejected', cancelled: 'Cancelled',
};

const badge = (s: string) => {
  const m: Record<string, string> = { Active: 'badge-green', Disposed: 'badge-gray', Draft: 'badge-gray', Posted: 'badge-green', Reversed: 'badge-red' };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

export default function FixedAssetsCenter() {
  const [tab, setTab] = useState<Tab>('register');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [runs, setRuns] = useState<DepRun[]>([]);
  const [msg, setMsg] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const [txns, setTxns] = useState<Txn[]>([]);
  const [txnDetail, setTxnDetail] = useState<TxnDetail | null>(null);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const [reqForm, setReqForm] = useState<{
    type: string; assetId: string; assetValue: number; newLocation: string; newCustodian: string; disposalValue: number; reason: string;
    companyId: string; companyFrom: string; companyTo: string; intercompany: boolean;
  } | null>(null);
  const [actForm, setActForm] = useState<{ reason: string; delegateTo: string }>({ reason: '', delegateTo: '' });

  const [reports, setReports] = useState<{ id: string; title: string }[]>([]);
  const [activeReport, setActiveReport] = useState('asset-register');
  const [reportTable, setReportTable] = useState<ReportTable | null>(null);
  const [reportQuery, setReportQuery] = useState('');

  const [assetForm, setAssetForm] = useState<{ name: string; category: string; purchaseDate: string; purchaseCost: number; salvageValue: number; usefulLife: number; depreciationMethod: string; glAssetAccountId: string; glDepreciationAccountId: string; glAccumDepAccountId: string } | null>(null);
  const [runForm, setRunForm] = useState<{ periodStart: string; periodEnd: string } | null>(null);
  const [dispForm, setDispForm] = useState<{ assetId: string; disposalDate: string; disposalValue: number } | null>(null);

  const nbv = (a: Asset) => (Number(a.purchaseCost) || 0) - (Number(a.accumulatedDepreciation) || 0);

  const load = useCallback(async () => {
    try {
      const [a, r, q, n] = await Promise.all([
        apiJson<Asset[]>('/api/fixed-assets'),
        apiJson<DepRun[]>('/api/fixed-assets/depreciation'),
        apiJson<{ items: Txn[] }>('/api/fixed-assets/workflow?open=1'),
        apiJson<{ items: Notif[]; unread: number }>('/api/fixed-assets/notifications').catch(() => ({ items: [] as Notif[], unread: 0 })),
      ]);
      setAssets(a || []); setRuns(r || []);
      setTxns(q?.items || []); setNotifs(n?.items || []); setUnread(n?.unread || 0);
    } catch { setMsg('Failed to load fixed assets'); }
  }, []);

  useEffect(() => {
    load();
    // Alert scan: refresh notifications derived from live data (deduped server-side)
    apiJson<{ items: Notif[]; unread: number }>('/api/fixed-assets/notifications?scan=1').catch(() => undefined).then(l => { if (l) setUnread(l.unread || 0); });
  }, [load]);

  async function saveAsset() {
    if (!assetForm?.name.trim() || !Number.isFinite(assetForm.purchaseCost) || assetForm.purchaseCost <= 0 || !Number.isFinite(assetForm.salvageValue) || assetForm.salvageValue < 0 || assetForm.salvageValue > assetForm.purchaseCost || !Number.isFinite(assetForm.usefulLife) || assetForm.usefulLife <= 0) return setMsg('Enter a name, positive purchase cost and useful life. Salvage value must be between zero and purchase cost.');
    setBusy(true);
    try {
      await apiJson('/api/fixed-assets', { method: 'POST', body: JSON.stringify(assetForm) });
      setMsg('Asset created'); setAssetForm(null); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function createRun() {
    if (!runForm?.periodStart || !runForm.periodEnd || runForm.periodEnd < runForm.periodStart) return setMsg('Period is required');
    setBusy(true);
    try {
      const res = await apiJson<{ success: boolean; run?: DepRun; error?: string }>('/api/fixed-assets/depreciation', {
        method: 'POST', body: JSON.stringify({ action: 'run', ...runForm }),
      });
      if (res.error) setMsg(res.error);
      else { setMsg(`Run created — ${fc(res.run?.totalAmount || 0)}`); setRunForm(null); }
      load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function postRun(runId: string) {
    setBusy(true);
    try {
      await apiJson('/api/fixed-assets/depreciation', { method: 'POST', body: JSON.stringify({ action: 'post', runId }) });
      setMsg('Depreciation posted to GL'); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function deleteRun(runId: string) {
    setBusy(true);
    try {
      await apiJson('/api/fixed-assets/depreciation', { method: 'POST', body: JSON.stringify({ action: 'delete', runId }) });
      setMsg('Run deleted'); load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function dispose() {
    if (!dispForm?.assetId) return setMsg('Asset is required');
    setBusy(true);
    try {
      const a = assets.find(x => x.id === dispForm.assetId);
      if (!a) throw new Error('Asset not found');
      const nbv2 = (Number(a.purchaseCost) || 0) - (Number(a.accumulatedDepreciation) || 0);
      // Disposal never bypasses approval: start the workflow; posting to GL
      // happens only at the Execute stage via the disposal service.
      const res = await apiJson<{ error?: string; result?: { toStage: string } }>('/api/fixed-assets/workflow', {
        method: 'POST',
        body: JSON.stringify({
          action: 'initiate',
          transaction: {
            type: 'asset-disposal', isDisposal: true, financialImpact: true,
            assetId: a.id, assetNo: a.assetNo, assetName: a.name, assetValue: nbv2,
            disposalValue: dispForm.disposalValue, disposalDate: dispForm.disposalDate,
          },
        }),
      });
      if (res.error) setMsg(res.error);
      else { setMsg('Disposal sent for approval — GL posting happens after final approval.'); setDispForm(null); }
      load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  /* ── Approvals ─────────────────────────────────────────────────────────── */

  async function openTxn(id: string) {
    try {
      const d = await apiJson<TxnDetail>(`/api/fixed-assets/workflow?id=${id}`);
      setTxnDetail(d || null);
      setActForm({ reason: '', delegateTo: '' });
    } catch { setMsg('Failed to load transaction detail'); }
  }

  async function act(action: string) {
    if (!txnDetail?.transaction) return;
    if (['Reject', 'Return', 'Cancel', 'Hold', 'Escalate', 'Reassign'].includes(action) && !actForm.reason.trim()) {
      return setMsg('A reason is required for this action.');
    }
    if (action === 'Delegate' && !actForm.delegateTo.trim()) return setMsg('Enter the delegate username.');
    const p = (txnDetail.transaction.payload ? (typeof txnDetail.transaction.payload === 'string' ? JSON.parse(txnDetail.transaction.payload) : txnDetail.transaction.payload) : {}) as Record<string, unknown>;
    setBusy(true);
    try {
      const res = await apiJson<{ error?: string; result?: { toStage: string; toStatus: string } }>('/api/fixed-assets/workflow', {
        method: 'POST',
        body: JSON.stringify({
          id: txnDetail.transaction.id, action,
          reason: actForm.reason, delegateTo: actForm.delegateTo,
          disposalValue: p.disposalValue, disposalDate: p.disposalDate,
          newLocation: p.newLocation, newCustodian: p.newCustodian,
        }),
      });
      if (res.error) setMsg(res.error);
      else {
        setMsg(res.result?.toStage === 'executed'
          ? (p.type === 'asset-disposal' ? 'Disposal executed — GL posted' : 'Transfer executed — asset updated')
          : `Action applied → ${STAGE_LABELS[res.result?.toStage || ''] || res.result?.toStage}`);
        setTxnDetail(null);
      }
      load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function saveRequest() {
    if (!reqForm?.assetId || !reqForm.type) return setMsg('Type and asset are required');
    if (!reqForm.reason.trim()) return setMsg('A reason is required.');
    const a = assets.find(x => x.id === reqForm.assetId);
    setBusy(true);
    try {
      // Route execution fields with the transaction: the initiator sets only
      // fields relevant to the transaction type.
      const transaction: Record<string, unknown> = {
        type: reqForm.type,
        assetId: a?.id, assetNo: a?.assetNo, assetName: a?.name,
        assetValue: reqForm.assetValue,
        companyId: reqForm.companyId,
        financialImpact: reqForm.type === 'asset-disposal' || reqForm.type === 'asset-writeoff' || reqForm.type === 'financial-adjustment',
        custodianChange: reqForm.type === 'asset-transfer' && !!reqForm.newCustodian,
        reason: reqForm.reason,
      };
      if (reqForm.type === 'asset-transfer') {
        transaction.newLocation = reqForm.newLocation;
        transaction.newCustodian = reqForm.newCustodian;
        transaction.isIntercompany = reqForm.intercompany;
        if (reqForm.intercompany) {
          transaction.fromCompanyId = reqForm.companyFrom;
          transaction.toCompanyId = reqForm.companyTo;
          transaction.financialImpact = true;
        }
      }
      if (reqForm.type === 'asset-disposal') { transaction.isDisposal = true; transaction.disposalValue = reqForm.disposalValue; transaction.disposalDate = today(); }
      if (reqForm.type === 'financial-adjustment') transaction.isRevaluation = true;
      const res = await apiJson<{ error?: string; ref?: string }>('/api/fixed-assets/workflow', {
        method: 'POST', body: JSON.stringify({ action: 'initiate', transaction }),
      });
      if (res.error) setMsg(res.error);
      else { setMsg(`Request ${res.ref} submitted for approval`); setReqForm(null); }
      load();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  /* ── Notifications ─────────────────────────────────────────────────────── */

  async function scanNow() {
    setBusy(true);
    try {
      await apiJson('/api/fixed-assets/notifications?scan=1');
      const n = await apiJson<{ items: Notif[]; unread: number }>('/api/fixed-assets/notifications');
      setNotifs(n?.items || []); setUnread(n?.unread || 0);
      setMsg('Alerts refreshed');
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  async function notifAction(action: string, id?: string) {
    setBusy(true);
    try {
      await apiJson('/api/fixed-assets/notifications', { method: 'POST', body: JSON.stringify({ action, id }) });
      const n = await apiJson<{ items: Notif[]; unread: number }>('/api/fixed-assets/notifications');
      setNotifs(n?.items || []); setUnread(n?.unread || 0);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  /* ── Reports & enterprise search ───────────────────────────────────────── */

  const loadReport = useCallback(async (id: string, q: string) => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ report: id });
      if (id === 'asset-register' && q) {
        // Report filtered through enterprise search results for that query
        const s = await apiJson<{ items: Record<string, unknown>[]; total: number }>(`/api/fixed-assets/search?q=${encodeURIComponent(q)}&pageSize=200`);
        setReportTable({ report: id, title: `Complete Asset Register${q ? ` (search: "${q}")` : ''}`, columns: ['assetNo', 'name', 'category', 'purchaseDate', 'purchaseCost', 'accumulatedDepreciation', 'netBookValue', 'location', 'custodian', 'status'], rows: s?.items || [], total: s?.total || 0 });
        return;
      }
      const r = await apiJson<ReportTable>(`/api/fixed-assets/reports?${params}`);
      setReportTable(r || null);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    apiJson<{ reports: { id: string; title: string }[] }>('/api/fixed-assets/reports')
      .then(r => { setReports(r?.reports || []); const first = (r?.reports || []).find(x => x.id === 'asset-register'); if (first && !reportTable) loadReport('asset-register', ''); })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadReport]);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'register', label: `Register (${assets.length})` },
    { id: 'depreciation', label: `Depreciation (${runs.length})` },
    { id: 'disposal', label: 'Disposal' },
    { id: 'approvals', label: `Approvals (${txns.length})` },
    { id: 'notifications', label: unread ? `Alerts (${unread})` : 'Alerts' },
    { id: 'reports', label: 'Reports' },
  ];

  /* One search box on the action line filters the register and its export. */
  const shownAssets = filterByQuery(assets, query);
  const shownRuns = filterByQuery(runs, query);
  const shownTxns = filterByQuery(txns, query);
  const shownNotifs = filterByQuery(notifs, query);

  useFinanceReport(() => {
    if (tab === 'reports') return reportTable ? financeReport(reportTable.title, reportTable.rows,
      reportTable.columns.map(column => [column, column] as const)) : null;
    if (tab === 'depreciation') return financeReport('Depreciation Runs', shownRuns, [
      ['Run', 'id'], ['Date', 'runDate'], ['Period Start', 'periodStart'], ['Period End', 'periodEnd'],
      ['Total', 'totalAmount'], ['Status', 'status'],
    ]);
    if (tab === 'approvals') return financeReport('Fixed Asset Approvals', shownTxns, [
      ['Reference', 'ref'], ['Asset', 'assetName'], ['Type', 'type'], ['Value', 'transactionValue'],
      ['Stage', 'stage'], ['Status', 'status'], ['Due', 'slaDueDate'],
    ]);
    if (tab === 'notifications') return financeReport('Fixed Asset Notifications', shownNotifs, [
      ['Date', 'createdAt'], ['Title', 'title'], ['Priority', 'priority'], ['Message', 'message'],
    ]);
    return financeReport(tab === 'disposal' ? 'Disposed Assets' : 'Fixed Asset Register',
      filterByQuery(tab === 'disposal' ? assets.filter(asset => asset.status === 'Disposed') : assets, query), [
        ['Asset', 'assetNo'], ['Name', 'name'], ['Category', 'category'], ['Purchase Date', 'purchaseDate'],
        ['Cost', 'purchaseCost'], ['Depreciation', 'accumulatedDepreciation'], ['Status', 'status'],
      ]);
  });

  return (
    <div>
      <PageActionBar title="Fixed Assets">
        {tab === 'reports'
          ? <ActionSearch value={reportQuery} onChange={setReportQuery} placeholder="Search assets…" />
          : <ActionSearch value={query} onChange={setQuery} placeholder="Search assets, runs, approvals…" />}
        {tab === 'register' && <button className="btn-primary-alt" onClick={() => setAssetForm({ name: '', category: '', purchaseDate: today(), purchaseCost: 0, salvageValue: 0, usefulLife: 5, depreciationMethod: 'StraightLine', glAssetAccountId: '', glDepreciationAccountId: '', glAccumDepAccountId: '' })}>+ New Asset</button>}
        {tab === 'depreciation' && <button className="btn-primary-alt" onClick={() => setRunForm({ periodStart: monthStart(), periodEnd: today() })}>+ Calculate Depreciation</button>}
        {tab === 'disposal' && <button className="btn-primary-alt" onClick={() => setDispForm({ assetId: assets.find(a => a.status === 'Active')?.id || '', disposalDate: today(), disposalValue: 0 })}>+ Dispose Asset</button>}
        {tab === 'approvals' && <button className="btn-primary-alt" onClick={() => setReqForm({ type: 'asset-transfer', assetId: assets.find(a => a.status === 'Active')?.id || '', assetValue: 0, newLocation: '', newCustodian: '', disposalValue: 0, reason: '', companyId: '', companyFrom: '', companyTo: '', intercompany: false })}>+ New Asset Request</button>}
        {tab === 'notifications' && <button className="btn-primary-alt" disabled={busy} onClick={scanNow}>Scan Alerts</button>}
        {tab === 'reports' && (
          <>
            <input className="form-input pa-search" placeholder="Search assets…" style={{ maxWidth: 220 }} value={reportQuery} onChange={e => setReportQuery(e.target.value)} />
            <button className="btn-primary-alt" disabled={busy} onClick={() => loadReport(activeReport, reportQuery)}>Run</button>
          </>
        )}
      </PageActionBar>

      {msg && <div style={{ padding: '8px 12px', marginBottom: 12, background: 'var(--row-hover)', borderRadius: 10, fontSize: 14 }}>{msg}</div>}

      <PageSummary label="Fixed assets summary" items={(() => {
        const live = assets.filter(a => !/dispos|retire|sold|written/i.test(a.status));
        const cost = sum(live, a => n0(a.purchaseCost));
        const acc = sum(live, a => n0(a.accumulatedDepreciation));
        const lastRun = [...runs].sort((a, b) => String(b.periodEnd).localeCompare(String(a.periodEnd)))[0];
        const pending = txns.filter(t => !/approved|posted|rejected|cancel|complete/i.test(String(t.status ?? '')));
        return [
          { label: 'Assets in service', value: live.length, caption: `${assets.length - live.length} disposed or retired`, onClick: () => setTab('register') },
          { label: 'Cost', value: aedShort(cost), caption: 'Purchase cost of assets in service' },
          { label: 'Net book value', value: aedShort(cost - acc), caption: `${aedShort(acc)} depreciated so far` },
          { label: 'Last depreciation run', value: lastRun ? String(lastRun.periodEnd).slice(0, 10) : '—', caption: lastRun ? `${lastRun.status} · ${aedShort(n0(lastRun.totalAmount))}` : 'No run recorded yet', tone: lastRun ? undefined : 'warn', onClick: () => setTab('depreciation') },
          { label: 'Waiting for approval', value: pending.length, caption: 'Additions, transfers and disposals', tone: pending.length ? 'warn' : undefined, onClick: () => setTab('approvals') },
        ] as SummaryItem[];
      })()} />

      <ModuleSubNav label="Fixed asset screens" tabs={tabs} active={tab}
        onSelect={id => setTab(id as Tab)} />

      {tab === 'register' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Asset #</th><th>Name</th><th>Category</th><th>Purchased</th><th>Cost</th><th>Accum. Dep</th><th>NBV</th><th>Method</th><th>Status</th></tr></thead>
            <tbody>
              {shownAssets.map(a => (
                <tr key={a.id}>
                  <td>{a.assetNo}</td><td>{a.name}</td><td>{a.category}</td><td>{a.purchaseDate}</td>
                  <td>{fc(a.purchaseCost)}</td><td>{fc(a.accumulatedDepreciation)}</td><td>{fc(nbv(a))}</td>
                  <td>{a.depreciationMethod === 'DecliningBalance' ? 'Declining' : 'Straight Line'}</td><td>{badge(a.status)}</td>
                </tr>
              ))}
              {!shownAssets.length && <tr><td colSpan={9} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No assets yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'depreciation' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Run</th><th>Period</th><th>Total</th><th>Lines</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              {shownRuns.map(r => (
                <tr key={r.id}>
                  <td>{r.id}</td><td>{r.periodStart} → {r.periodEnd}</td><td>{fc(r.totalAmount)}</td><td>{r.lines.length}</td><td>{badge(r.status)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {r.status !== 'Posted' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => postRun(r.id)}>Post to GL</button>}
                    {r.status !== 'Posted' && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => deleteRun(r.id)}>Delete</button>}
                  </td>
                </tr>
              ))}
              {!shownRuns.length && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No depreciation runs yet</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'approvals' && (
        <div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Ref</th><th>Type</th><th>Asset</th><th>Value</th><th>Stage</th><th>Approver</th><th>SLA Due</th><th>Raised By</th></tr></thead>
              <tbody>
                {shownTxns.map(t => (
                  <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => openTxn(t.id)}>
                    <td>{t.ref}</td><td>{TXN_TYPE_LABELS[t.type] || t.type}</td>
                    <td>{t.assetNo} — {t.assetName}</td><td>{fc(t.transactionValue)}</td>
                    <td>{badge(STAGE_LABELS[t.stage] || t.stage)}</td>
                    <td>{t.currentApprover || '—'}</td>
                    <td>{t.slaDueDate ? t.slaDueDate.slice(0, 10) : '—'}</td><td>{t.createdBy}</td>
                  </tr>
                ))}
                {!shownTxns.length && <tr><td colSpan={8} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No open approvals</td></tr>}
              </tbody>
            </table>
          </div>

          {txnDetail && (
            <div className="modal-overlay" onClick={() => setTxnDetail(null)}>
              <div className="modal finance-entry-form" onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
                <div className="card-title" style={{ marginBottom: 10 }}>
                  {txnDetail.transaction.ref} — {TXN_TYPE_LABELS[txnDetail.transaction.type] || txnDetail.transaction.type}
                </div>
                <div style={{ fontSize: 14, marginBottom: 10 }}>
                  <div>Asset: {txnDetail.transaction.assetNo} — {txnDetail.transaction.assetName}</div>
                  <div>Value: {fc(txnDetail.transaction.transactionValue)} · Stage: {STAGE_LABELS[txnDetail.transaction.stage] || txnDetail.transaction.stage} · Status: {txnDetail.transaction.status}</div>
                </div>

                <div style={{ fontSize: 14, marginBottom: 12 }}>
                  {txnDetail.steps.map(s => (
                    <div key={s.id} style={{ borderBottom: '1px solid var(--row-hover)', padding: '6px 0' }}>
                      <strong>{STAGE_LABELS[s.stage] || s.stage}</strong> — {s.action} by {s.actor} <span style={{ color: 'var(--text-muted)' }}>{s.date.slice(0, 10)}</span>
                      {(s.reason || s.comment) && <div style={{ color: 'var(--text-muted)' }}>{s.reason}{s.comment ? ` · ${s.comment}` : ''}</div>}
                    </div>
                  ))}
                  {!txnDetail.steps.length && <div style={{ color: 'var(--text-muted)' }}>No history yet</div>}
                </div>

                {!!txnDetail.availableActions.length && (
                  <div style={{ marginBottom: 12 }}>
                    <div className="form-row">
                      <div className="form-group"><label className="form-label">Reason (required for Reject/Return/Cancel/Hold/Escalate/Reassign)</label>
                        <input className="form-input" value={actForm.reason} onChange={e => setActForm({ ...actForm, reason: e.target.value })} /></div>
                    </div>
                    {txnDetail.availableActions.includes('Delegate') && (
                      <div className="form-row">
                        <div className="form-group"><label className="form-label">Delegate to (username)</label>
                          <input className="form-input" value={actForm.delegateTo} onChange={e => setActForm({ ...actForm, delegateTo: e.target.value })} /></div>
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {txnDetail.availableActions.map(a => (
                        <button key={a} className={`btn-xs ${a === 'Approve' ? 'btn-primary-alt' : 'btn-ghost'}`} disabled={busy} onClick={() => act(a)}>{a}</button>
                      ))}
                    </div>
                  </div>
                )}
                {!txnDetail.availableActions.length && (
                  <div style={{ fontSize: 14, color: 'var(--text-muted)', marginBottom: 10 }}>
                    No actions available for your permissions
                    {txnDetail.transaction.currentApprover ? ` (waiting on ${txnDetail.transaction.currentApprover})` : ''}.
                  </div>
                )}
                {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setTxnDetail(null)}>Close</button></div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'notifications' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Priority</th><th>Alert</th><th>Message</th><th>Date</th><th></th></tr></thead>
            <tbody>
              {shownNotifs.map(n => (
                <tr key={n.id} style={{ fontWeight: n.read ? 400 : 700 }}>
                  <td>{n.priority}</td>
                  <td>{n.title}</td>
                  <td style={{ maxWidth: 380 }}>{n.message}</td>
                  <td>{n.createdAt.slice(0, 10)}</td>
                  <td style={{ display: 'flex', gap: 4 }}>
                    {!n.read && <button className="btn-xs btn-ghost" disabled={busy} onClick={() => notifAction('mark-read', n.id)}>Mark read</button>}
                    <button className="btn-xs btn-ghost" disabled={busy} onClick={() => notifAction('dismiss', n.id)}>Dismiss</button>
                  </td>
                </tr>
              ))}
              {!shownNotifs.length && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No alerts — use “Scan Alerts” to check warranty, maintenance, SLA and replacement due dates</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'disposal' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Asset #</th><th>Name</th><th>Cost</th><th>Accum. Dep</th><th>NBV</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {assets.filter(a => a.status === 'Active').map(a => (
                <tr key={a.id}>
                  <td>{a.assetNo}</td><td>{a.name}</td><td>{fc(a.purchaseCost)}</td><td>{fc(a.accumulatedDepreciation)}</td><td>{fc(nbv(a))}</td><td>{badge(a.status)}</td>
                  <td><button className="btn-xs btn-ghost" onClick={() => setDispForm({ assetId: a.id, disposalDate: today(), disposalValue: 0 })}>Dispose</button></td>
                </tr>
              ))}
              {!assets.some(a => a.status === 'Active') && <tr><td colSpan={7} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No active assets</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'reports' && (
        <div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Standard Report (20)</label>
              <select className="form-select" value={activeReport} onChange={e => setActiveReport(e.target.value)}>
                {reports.map(r => <option key={r.id} value={r.id}>{r.title}</option>)}
              </select>
            </div>
          </div>

          {reportTable && (
            <>
              <div style={{ fontSize: 14, margin: '10px 0 6px' }}>
                <strong>{reportTable.title}</strong> · {reportTable.total} row{reportTable.total === 1 ? '' : 's'} · generated from live data
              </div>
              <div className="table-wrap" style={{ maxHeight: 480, overflow: 'auto' }}>
                <table>
                  <thead><tr>{reportTable.columns.map(c => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>
                    {reportTable.rows.slice(0, 200).map((r, i) => (
                      <tr key={i}>{reportTable.columns.map(c => <td key={c} style={{ whiteSpace: 'nowrap' }}>{String(r[c] ?? '')}</td>)}</tr>
                    ))}
                    {reportTable.rows.length > 200 && <tr><td colSpan={reportTable.columns.length} style={{ textAlign: 'center', padding: 12, color: 'var(--text-muted)' }}>Showing first 200 of {reportTable.rows.length} — download Excel or PDF for the full result</td></tr>}
                    {!reportTable.rows.length && <tr><td colSpan={reportTable.columns.length} style={{ textAlign: 'center', padding: 20, color: 'var(--text-muted)' }}>No data for this report yet</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Modals ─────────────────────────────────────────────────────────── */}
      {assetForm && (
        <div className="modal-overlay" onClick={() => setAssetForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Fixed Asset</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Name *</label><input className="form-input" value={assetForm.name} onChange={e => setAssetForm({ ...assetForm, name: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Category</label><input className="form-input" value={assetForm.category} onChange={e => setAssetForm({ ...assetForm, category: e.target.value })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Purchase Date</label><input type="date" className="form-input" value={assetForm.purchaseDate} onChange={e => setAssetForm({ ...assetForm, purchaseDate: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Cost *</label><input type="number" className="form-input" value={assetForm.purchaseCost} onChange={e => setAssetForm({ ...assetForm, purchaseCost: Number(e.target.value) })} /></div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Salvage Value</label><input type="number" className="form-input" value={assetForm.salvageValue} onChange={e => setAssetForm({ ...assetForm, salvageValue: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Useful Life (yrs)</label><input type="number" className="form-input" value={assetForm.usefulLife} onChange={e => setAssetForm({ ...assetForm, usefulLife: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Method</label>
                <select className="form-select" value={assetForm.depreciationMethod} onChange={e => setAssetForm({ ...assetForm, depreciationMethod: e.target.value })}>
                  <option>StraightLine</option><option>DecliningBalance</option>
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">GL Asset Account</label><input className="form-input" placeholder="code or id" value={assetForm.glAssetAccountId} onChange={e => setAssetForm({ ...assetForm, glAssetAccountId: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">GL Depreciation Account</label><input className="form-input" placeholder="code or id" value={assetForm.glDepreciationAccountId} onChange={e => setAssetForm({ ...assetForm, glDepreciationAccountId: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">GL Accum. Dep Account</label><input className="form-input" placeholder="code or id" value={assetForm.glAccumDepAccountId} onChange={e => setAssetForm({ ...assetForm, glAccumDepAccountId: e.target.value })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setAssetForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveAsset}>Save</button></div>
          </div>
        </div>
      )}

      {runForm && (
        <div className="modal-overlay" onClick={() => setRunForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Depreciation Run</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Period Start</label><input type="date" className="form-input" value={runForm.periodStart} onChange={e => setRunForm({ ...runForm, periodStart: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Period End</label><input type="date" className="form-input" value={runForm.periodEnd} onChange={e => setRunForm({ ...runForm, periodEnd: e.target.value })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setRunForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={createRun}>Run</button></div>
          </div>
        </div>
      )}

      {dispForm && (
        <div className="modal-overlay" onClick={() => setDispForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()}>
            <div className="card-title" style={{ marginBottom: 14 }}>Dispose Asset</div>
            <div className="form-group"><label className="form-label">Asset *</label>
              <select className="form-select" value={dispForm.assetId} onChange={e => setDispForm({ ...dispForm, assetId: e.target.value })}>
                {assets.filter(a => a.status === 'Active').map(a => <option key={a.id} value={a.id}>{a.assetNo} — {a.name} (NBV {fc(nbv(a))})</option>)}
              </select>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Disposal Date</label><input type="date" className="form-input" value={dispForm.disposalDate} onChange={e => setDispForm({ ...dispForm, disposalDate: e.target.value })} /></div>
              <div className="form-group"><label className="form-label">Proceeds</label><input type="number" className="form-input" value={dispForm.disposalValue} onChange={e => setDispForm({ ...dispForm, disposalValue: Number(e.target.value) })} /></div>
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setDispForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={dispose}>Dispose</button></div>
          </div>
        </div>
      )}

      {reqForm && (
        <div className="modal-overlay" onClick={() => setReqForm(null)}>
          <div className="modal finance-entry-form" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
            <div className="card-title" style={{ marginBottom: 14 }}>New Approval Request</div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Type *</label>
                <select className="form-select" value={reqForm.type} onChange={e => setReqForm({ ...reqForm, type: e.target.value })}>
                  {['asset-transfer', 'asset-disposal', 'asset-request', 'asset-writeoff', 'financial-adjustment'].map(t => (
                    <option key={t} value={t}>{TXN_TYPE_LABELS[t]}</option>
                  ))}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Asset *</label>
                <select className="form-select" value={reqForm.assetId} onChange={e => {
                  const a = assets.find(x => x.id === e.target.value);
                  setReqForm({ ...reqForm, assetId: e.target.value, assetValue: a ? (Number(a.purchaseCost) || 0) - (Number(a.accumulatedDepreciation) || 0) : reqForm.assetValue, disposalValue: reqForm.disposalValue || 0 });
                }}>
                  <option value="">— select —</option>
                  {assets.filter(a => a.status === 'Active').map(a => <option key={a.id} value={a.id}>{a.assetNo} — {a.name}</option>)}
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group"><label className="form-label">Transaction Value (AED)</label><input type="number" className="form-input" value={reqForm.assetValue} onChange={e => setReqForm({ ...reqForm, assetValue: Number(e.target.value) })} /></div>
              <div className="form-group"><label className="form-label">Reason *</label><input className="form-input" value={reqForm.reason} onChange={e => setReqForm({ ...reqForm, reason: e.target.value })} /></div>
            </div>
            {reqForm.type === 'asset-transfer' && (
              <div className="form-row">
                <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={reqForm.intercompany} onChange={e => setReqForm({ ...reqForm, intercompany: e.target.checked })} />
                  <label style={{ fontSize: 14 }}>Intercompany transfer (adds mandatory Finance Review)</label>
                </div>
              </div>
            )}
            {reqForm.type === 'asset-transfer' && reqForm.intercompany && (
              <div className="form-row">
                <div className="form-group"><label className="form-label">From Company</label><input className="form-input" value={reqForm.companyFrom} onChange={e => setReqForm({ ...reqForm, companyFrom: e.target.value })} /></div>
                <div className="form-group"><label className="form-label">To Company</label><input className="form-input" value={reqForm.companyTo} onChange={e => setReqForm({ ...reqForm, companyTo: e.target.value })} /></div>
              </div>
            )}
            {reqForm.type === 'asset-transfer' && !reqForm.intercompany && (
              <div className="form-row">
                <div className="form-group"><label className="form-label">Company (optional)</label><input className="form-input" value={reqForm.companyId} onChange={e => setReqForm({ ...reqForm, companyId: e.target.value })} /></div>
              </div>
            )}
            {reqForm.type === 'asset-disposal' && (
              <div className="form-row">
                <div className="form-group"><label className="form-label">Expected Proceeds (AED)</label><input type="number" className="form-input" value={reqForm.disposalValue} onChange={e => setReqForm({ ...reqForm, disposalValue: Number(e.target.value) })} /></div>
              </div>
            )}
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              The request follows the configured approval chain for this transaction type (Department → Finance → Final approval where applicable).
              {reqForm.type === 'asset-disposal' && ' GL posting happens only when the approved request is executed.'}
              {reqForm.type === 'asset-transfer' && ' The asset is moved only when the approved request is executed.'}
            </div>
            {msg && <p className="finance-form-message" role="status">{msg}</p>}<div className="form-actions"><button className="btn-cancel" onClick={() => setReqForm(null)}>Cancel</button><button className="btn-submit" disabled={busy} onClick={saveRequest}>Submit for Approval</button></div>
          </div>
        </div>
      )}
    </div>
  );
}
