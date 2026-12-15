'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiJson } from '@/lib/api-client';
import { useERP } from '@/context/ERPContext';
import { downloadReportTable } from '@/lib/report-export';
import ProtoV2 from '@/components/proto-v2/ProtoV2';
import PageV2, { BarsPanel } from '@/components/proto-v2/PageV2';
import type { FormField, PageConfig, RowAction, Tone } from '@/components/proto-v2/types';

/*
 * Finance · Fixed Assets — the approved design, running the old Fixed Assets
 * screen (FixedAssetsCenter.tsx, still at ?legacy).
 *
 * Register: every asset with cost, accumulated depreciation and net book
 * value; New asset with the same checks. Depreciation: calculate a run for a
 * period, post it to the GL or delete it while unposted. Disposal: starts the
 * approval workflow (never posts directly; the GL entry is made at Execute).
 * Approvals: every open request with the actions the server allows this user
 * (Approve, Reject, Return, Delegate, Execute …). Alerts: scan, mark read,
 * dismiss. Reports: the 20 standard reports, each opened as its own table.
 */

type Asset = {
  id: string; assetNo: string; name: string; category: string; costCenter: string;
  purchaseDate: string; purchaseCost: number; salvageValue: number; usefulLife: number;
  depreciationMethod: string; accumulatedDepreciation: number; status: string;
  glAssetAccountId: string; glDepreciationAccountId: string; glAccumDepAccountId: string;
};
type DepLine = { id: string; assetId: string; assetNo?: string; assetName?: string; amount?: number; depreciationAmount?: number; accumulatedDepreciation?: number; netBookValue?: number };
type DepRun = { id: string; runDate: string; periodStart: string; periodEnd: string; status: string; totalAmount?: number; totalDepreciation?: number; createdBy?: string; journalEntryId?: string; lines: DepLine[] };
/* The server sends totalDepreciation / depreciationAmount; the old screen read totalAmount / amount. Read either. */
const runTotal = (r: DepRun) => Number(r.totalAmount ?? r.totalDepreciation ?? 0);
const lineAmount = (l: DepLine) => Number(l.amount ?? l.depreciationAmount ?? 0);
type TxnStep = { id: string; stage: string; stageName: string; action: string; actor: string; actorRole: string; reason: string; comment: string; fromStatus: string; toStatus: string; date: string };
type Txn = {
  id: string; ref: string; type: string; status: string; stage: string;
  currentApprover: string; assignedApprover: string; delegatedTo: string; slaDueDate: string;
  escalationLevel: number; assetNo: string; assetName: string; transactionValue: number;
  createdBy: string; createdAt: string;
};
type TxnDetail = { transaction: Txn & { payload?: string | Record<string, unknown> }; steps: TxnStep[]; availableActions: string[] };
type Notif = { id: string; type: string; priority: string; title: string; message: string; transactionId: string; read: number; dismissed: number; createdAt: string };
type ReportTable = { report: string; title: string; columns: string[]; rows: Record<string, unknown>[]; total: number };

type AssetRow = { kind: 'asset' } & Asset;
type RunRow = { kind: 'run' } & DepRun;
type TxnRow = { kind: 'txn'; detail: TxnDetail | null } & Txn;
type NotifRow = { kind: 'notif' } & Notif;
type ReportDef = { kind: 'report'; id: string; title: string };
type Row = AssetRow | RunRow | TxnRow | NotifRow | ReportDef;
type Line = Record<string, unknown> & { __i: number };

const money = (n: unknown) => 'AED ' + (Number(n) || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
const nbv = (a: Asset) => (Number(a.purchaseCost) || 0) - (Number(a.accumulatedDepreciation) || 0);
const assetLabel = (a: Asset) => `${a.assetNo} · ${a.name}`;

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
const REQUEST_TYPES = ['asset-transfer', 'asset-disposal', 'asset-request', 'asset-writeoff', 'financial-adjustment'];
/** Every action the workflow can offer; each shows only when the server lists it for this user. */
const WORKFLOW_ACTIONS = ['Submit', 'Resubmit', 'Approve', 'Execute', 'Complete', 'Request Clarification', 'Return', 'Delegate', 'Reassign', 'Escalate', 'Hold', 'Resume', 'Reject', 'Cancel'];
const NEEDS_REASON = ['Reject', 'Return', 'Cancel', 'Hold', 'Escalate', 'Reassign'];
const CLOSED_STAGES = ['completed', 'rejected', 'cancelled'];
const isOpenTxn = (t: Txn) => !CLOSED_STAGES.includes(t.stage);
const METHOD: Record<string, string> = { StraightLine: 'Straight line', DecliningBalance: 'Declining balance' };
const TONE: Record<string, Tone> = {
  Active: 'ok', Disposed: 'nu', Draft: 'nu', Posted: 'ok', Reversed: 'cr',
  'Dept. Review': 'at', 'Finance Review': 'at', 'IT Review': 'at', 'Maintenance Review': 'at', 'Custodian Ack.': 'at',
  'Auditor Review': 'at', 'Final Approval': 'at', Approved: 'in', Executed: 'ok', Completed: 'ok',
  Returned: 'at', Rejected: 'cr', Cancelled: 'nu', Unread: 'at', Read: 'nu', Report: 'nu',
};
const MONEY_COLUMN = /cost|value|amount|depreciation|nbv|price|proceeds|gain|loss|total/i;

const parsePayload = (p: unknown): Record<string, unknown> => {
  if (!p) return {};
  if (typeof p === 'string') { try { return JSON.parse(p) as Record<string, unknown>; } catch { return {}; } }
  return p as Record<string, unknown>;
};

export default function FinanceFixedAssetsV2() {
  const { currentUser } = useERP();
  // Mirrors the server: a Finance manager sets GL accounts and money fields; other Finance staff edit the description.
  const roleName = String(currentUser?.role || '').toLowerCase();
  const financeManager = ['super admin', 'admin'].includes(roleName) || (roleName === 'manager' && currentUser?.dept === 'Finance');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [runs, setRuns] = useState<DepRun[]>([]);
  const [txns, setTxns] = useState<TxnRow[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [reports, setReports] = useState<{ id: string; title: string }[]>([]);
  const [accounts, setAccounts] = useState<{ id: string; code: string; name: string; type: string; isActive?: number }[]>([]);
  const [report, setReport] = useState<ReportTable | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  const loadNotifs = useCallback(async () => {
    const n = await apiJson<{ items: Notif[]; unread: number }>('/api/fixed-assets/notifications').catch(() => ({ items: [] as Notif[], unread: 0 }));
    setNotifs(n?.items || []);
  }, []);

  const load = useCallback(async () => {
    try {
      const [a, r, q] = await Promise.all([
        apiJson<Asset[]>('/api/fixed-assets'),
        apiJson<DepRun[]>('/api/fixed-assets/depreciation'),
        // The old screen read ?open=1, which leaves out approved requests, so an
        // approved disposal or transfer could never be executed from it. Read
        // them all and keep closed ones in their own tab.
        apiJson<{ items: Txn[] }>('/api/fixed-assets/workflow?limit=500'),
      ]);
      // The old screen loaded each request's detail when it was opened; the
      // drawer here needs it up front to show the right buttons and history.
      const details = await Promise.all((q?.items || []).map(t => apiJson<TxnDetail>(`/api/fixed-assets/workflow?id=${encodeURIComponent(t.id)}`).catch(() => null)));
      setAssets(a || []); setRuns(r || []);
      setTxns((q?.items || []).map((t, i) => ({ kind: 'txn' as const, ...t, detail: details[i] })));
      await loadNotifs();
      setError('');
    } catch { setError('Failed to load fixed assets'); }
    finally { setLoaded(true); }
  }, [loadNotifs]);

  useEffect(() => {
    void load();
    // As before: an alert scan on open (deduplicated on the server).
    apiJson('/api/fixed-assets/notifications?scan=1').catch(() => undefined).then(() => loadNotifs());
    apiJson<{ id: string; code: string; name: string; type: string; isActive?: number }[]>('/api/accounting?table=chart_of_accounts').then(a => setAccounts(a || [])).catch(() => undefined);
    apiJson<{ reports: { id: string; title: string }[] }>('/api/fixed-assets/reports').then(r => setReports(r?.reports || [])).catch(() => undefined);
  }, [load, loadNotifs]);

  const runReport = useCallback(async (id: string, q: string) => {
    if (id === 'asset-register' && q) {
      const s = await apiJson<{ items: Record<string, unknown>[]; total: number }>(`/api/fixed-assets/search?q=${encodeURIComponent(q)}&pageSize=200`);
      setReport({ report: id, title: `Complete Asset Register (search: "${q}")`, columns: ['assetNo', 'name', 'category', 'purchaseDate', 'purchaseCost', 'accumulatedDepreciation', 'netBookValue', 'location', 'custodian', 'status'], rows: s?.items || [], total: s?.total || 0 });
      return;
    }
    const r = await apiJson<ReportTable>(`/api/fixed-assets/reports?report=${encodeURIComponent(id)}`);
    if (!r) throw new Error('The report could not be loaded.');
    setReport(r);
  }, []);

  const rows = useMemo<Row[]>(() => [
    ...assets.map(a => ({ kind: 'asset' as const, ...a })),
    ...runs.map(r => ({ kind: 'run' as const, ...r })),
    ...txns,
    ...notifs.map(n => ({ kind: 'notif' as const, ...n })),
    ...reports.map(r => ({ kind: 'report' as const, ...r })),
  ], [assets, runs, txns, notifs, reports]);

  const config = useMemo<PageConfig<Row>>(() => {
    const active = assets.filter(a => a.status === 'Active');
    const findAsset = (label: string | undefined) => assets.find(a => assetLabel(a) === label);
    /* GL accounts: picked from the chart of accounts when it loads (the old form took a typed code or id). */
    const accLabel = (a: { code: string; name: string }) => `${a.code} · ${a.name}`;
    const glField = (name: string, label: string, type: string): FormField[] => accounts.length
      ? [{ name, label, kind: 'select', options: accounts.filter(a => a.isActive !== 0 && (a.type === type)).map(accLabel) }]
      : [{ name, label, kind: 'text', hint: 'Code or id' }];
    const glId = (v: string | undefined) => accounts.find(a => accLabel(a) === v)?.id || (accounts.length ? '' : (v || '').trim());
    const workflowPost = <R,>(body: object) => apiJson<R & { error?: string }>('/api/fixed-assets/workflow', { method: 'POST', body: JSON.stringify(body) });

    const stageOf = (r: Row): string => {
      if (r.kind === 'asset' || r.kind === 'run') return r.status;
      if (r.kind === 'txn') return STAGE_LABELS[r.stage] || r.stage;
      if (r.kind === 'notif') return r.read ? 'Read' : 'Unread';
      return 'Report';
    };
    const refOf = (r: Row): string => r.kind === 'asset' ? r.assetNo : r.kind === 'run' ? r.id : r.kind === 'txn' ? r.ref : r.kind === 'notif' ? r.priority : 'Report';
    const dateOf = (r: Row) => r.kind === 'asset' ? r.purchaseDate : r.kind === 'run' ? r.periodEnd : r.kind === 'txn' ? (r.createdAt || '').slice(0, 10) : r.kind === 'notif' ? (r.createdAt || '').slice(0, 10) : undefined;

    const disposeFields = (a?: Asset): FormField[] => [
      ...(a ? [] : [{ name: 'asset', label: 'Asset', kind: 'select' as const, required: true, wide: true, options: active.map(x => `${assetLabel(x)} (NBV ${money(nbv(x))})`) }]),
      { name: 'disposalDate', label: 'Disposal date', kind: 'date', required: true, value: today() },
      { name: 'disposalValue', label: 'Proceeds (AED)', kind: 'number', value: '0' },
    ];
    const dispose = async (a: Asset | undefined, v: Record<string, string>) => {
      if (!a) throw new Error('Asset is required');
      const res = await workflowPost<{ result?: { toStage: string } }>({
        action: 'initiate',
        transaction: {
          type: 'asset-disposal', isDisposal: true, financialImpact: true,
          assetId: a.id, assetNo: a.assetNo, assetName: a.name, assetValue: nbv(a),
          disposalValue: Number(v.disposalValue) || 0, disposalDate: v.disposalDate || today(),
        },
      });
      if (res.error) throw new Error(res.error);
      await load();
      return 'Disposal sent for approval. GL posting happens after final approval.';
    };

    const requestFields = (a?: Asset): FormField[] => [
      { name: 'type', label: 'Type', kind: 'select', required: true, options: REQUEST_TYPES.map(t => TXN_TYPE_LABELS[t]), value: TXN_TYPE_LABELS['asset-transfer'] },
      ...(a ? [] : [{ name: 'asset', label: 'Asset', kind: 'select' as const, required: true, options: active.map(assetLabel) }]),
      { name: 'assetValue', label: 'Transaction value (AED)', kind: 'number', value: a ? String(nbv(a)) : '', hint: a ? 'Defaults to net book value.' : 'Leave empty to use the asset\'s net book value.' },
      { name: 'reason', label: 'Reason', kind: 'textarea', required: true, wide: true },
      { name: 'newLocation', label: 'Transfer: new location', kind: 'text' },
      { name: 'newCustodian', label: 'Transfer: new custodian', kind: 'text' },
      { name: 'intercompany', label: 'Transfer: intercompany (adds mandatory Finance Review)', kind: 'select', wide: true, options: ['No', 'Yes'], value: 'No' },
      { name: 'companyFrom', label: 'Intercompany: from company', kind: 'text' },
      { name: 'companyTo', label: 'Intercompany: to company', kind: 'text' },
      { name: 'companyId', label: 'Company (optional)', kind: 'text' },
      { name: 'disposalValue', label: 'Disposal: expected proceeds (AED)', kind: 'number', value: '0' },
    ];
    const requestIntro = 'The request follows the configured approval chain for its type (Department, Finance, then final approval where applicable). A disposal posts to the GL, and a transfer moves the asset, only when the approved request is executed.';
    const raiseRequest = async (a: Asset | undefined, v: Record<string, string>) => {
      const type = REQUEST_TYPES.find(t => TXN_TYPE_LABELS[t] === v.type) || '';
      if (!a || !type) throw new Error('Type and asset are required');
      if (!(v.reason || '').trim()) throw new Error('A reason is required.');
      const intercompany = v.intercompany === 'Yes';
      const transaction: Record<string, unknown> = {
        type, assetId: a.id, assetNo: a.assetNo, assetName: a.name,
        assetValue: v.assetValue === '' || v.assetValue == null ? nbv(a) : Number(v.assetValue) || 0,
        companyId: type === 'asset-transfer' && intercompany ? '' : v.companyId || '',
        financialImpact: type === 'asset-disposal' || type === 'asset-writeoff' || type === 'financial-adjustment',
        custodianChange: type === 'asset-transfer' && !!(v.newCustodian || '').trim(),
        reason: v.reason,
      };
      if (type === 'asset-transfer') {
        transaction.newLocation = v.newLocation || '';
        transaction.newCustodian = v.newCustodian || '';
        transaction.isIntercompany = intercompany;
        if (intercompany) {
          transaction.fromCompanyId = v.companyFrom || '';
          transaction.toCompanyId = v.companyTo || '';
          transaction.financialImpact = true;
        }
      }
      if (type === 'asset-disposal') { transaction.isDisposal = true; transaction.disposalValue = Number(v.disposalValue) || 0; transaction.disposalDate = today(); }
      if (type === 'financial-adjustment') transaction.isRevaluation = true;
      const res = await workflowPost<{ ref?: string }>({ action: 'initiate', transaction });
      if (res.error) throw new Error(res.error);
      await load();
      return `Request ${res.ref || ''} submitted for approval`.replace('  ', ' ');
    };

    const workflowActions: RowAction<Row>[] = WORKFLOW_ACTIONS.map(name => ({
      label: name,
      tone: name === 'Approve' || name === 'Execute' || name === 'Submit' || name === 'Resubmit' || name === 'Complete' ? 'primary' : name === 'Reject' || name === 'Cancel' ? 'danger' : 'secondary',
      show: r => r.kind === 'txn' && !!r.detail?.availableActions.includes(name),
      title: `${name} this request`,
      intro: name === 'Execute' ? 'Executing an approved disposal posts it to the GL; an approved transfer moves the asset.' : undefined,
      fields: [
        ...(name === 'Delegate' ? [{ name: 'delegateTo', label: 'Delegate to (username)', kind: 'text' as const, required: true }] : []),
        { name: 'reason', label: NEEDS_REASON.includes(name) ? 'Reason' : 'Comment (optional)', kind: 'textarea', required: NEEDS_REASON.includes(name), wide: true },
      ],
      submit: name,
      run: async (r, v) => {
        if (r.kind !== 'txn' || !r.detail) return;
        if (NEEDS_REASON.includes(name) && !(v.reason || '').trim()) throw new Error('A reason is required for this action.');
        if (name === 'Delegate' && !(v.delegateTo || '').trim()) throw new Error('Enter the delegate username.');
        const p = parsePayload(r.detail.transaction.payload);
        const res = await workflowPost<{ result?: { toStage: string; toStatus: string } }>({
          id: r.id, action: name, reason: v.reason || '', delegateTo: v.delegateTo || '',
          disposalValue: p.disposalValue, disposalDate: p.disposalDate, newLocation: p.newLocation, newCustodian: p.newCustodian,
        });
        if (res.error) throw new Error(res.error);
        await load();
        const to = res.result?.toStage || '';
        return to === 'executed'
          ? (p.type === 'asset-disposal' || r.type === 'asset-disposal' ? 'Disposal executed. GL posted.' : 'Transfer executed. Asset updated.')
          : `Action applied. Now at ${STAGE_LABELS[to] || to || 'the next stage'}.`;
      },
    }));

    return {
      title: 'Fixed Assets',
      purpose: 'Finance · Asset register, depreciation, disposal and asset approvals',
      crumb: 'Fixed Assets',
      home: { label: 'Finance', href: '/finance' },
      icon: 'box',
      idOf: r => `${r.kind}:${r.id}`,
      refOf,
      detailTitle: r => r.kind === 'asset' ? `${r.assetNo} · ${r.name}`
        : r.kind === 'run' ? `Depreciation · ${r.periodStart} to ${r.periodEnd}`
          : r.kind === 'txn' ? `${r.ref} · ${TXN_TYPE_LABELS[r.type] || r.type}`
            : r.kind === 'notif' ? r.title : r.title,
      statusOf: stageOf,
      stageOf,
      statusTone: TONE,
      searchText: r => JSON.stringify(r.kind === 'txn' ? { ...r, detail: undefined } : r),
      emptyText: loaded ? 'No assets yet' : 'Loading fixed assets…',
      listTitle: 'Asset register',
      listSub: 'Net book value is cost less accumulated depreciation. Disposals and transfers go through approval first.',
      allMatch: r => r.kind === 'asset',
      columns: [
        { key: 'ref', label: 'Asset / reference', kind: 'ref', value: refOf },
        { key: 'name', label: 'Name / item', value: r => r.kind === 'asset' ? r.name : r.kind === 'run' ? `${r.periodStart} to ${r.periodEnd}` : r.kind === 'txn' ? `${r.assetNo} · ${r.assetName}` : r.kind === 'notif' ? r.title : r.title },
        { key: 'cat', label: 'Category / type', value: r => r.kind === 'asset' ? r.category || '—' : r.kind === 'run' ? `${r.lines.length} line${r.lines.length === 1 ? '' : 's'}` : r.kind === 'txn' ? TXN_TYPE_LABELS[r.type] || r.type : r.kind === 'notif' ? r.type : 'Standard report' },
        { key: 'date', label: 'Date', kind: 'date', value: r => dateOf(r) || '—' },
        { key: 'cost', label: 'Cost / value', kind: 'money', value: r => r.kind === 'asset' ? money(r.purchaseCost) : r.kind === 'run' ? money(runTotal(r)) : r.kind === 'txn' ? money(r.transactionValue) : '—' },
        { key: 'acc', label: 'Accum. depreciation', kind: 'money', value: r => r.kind === 'asset' ? money(r.accumulatedDepreciation) : '—' },
        { key: 'nbv', label: 'Net book value', kind: 'money', value: r => r.kind === 'asset' ? money(nbv(r)) : '—' },
        { key: 'who', label: 'Method / approver', value: r => r.kind === 'asset' ? METHOD[r.depreciationMethod] || r.depreciationMethod : r.kind === 'txn' ? r.currentApprover || '—' : '—' },
        { key: 'status', label: 'Status', kind: 'status', value: stageOf, tone: r => TONE[stageOf(r)] ?? 'nu' },
      ],
      kpis: list => {
        const a = list.filter((r): r is AssetRow => r.kind === 'asset');
        const act = a.filter(x => x.status === 'Active');
        const unposted = list.filter(r => r.kind === 'run' && r.status !== 'Posted').length;
        const open = list.filter(r => r.kind === 'txn' && isOpenTxn(r)).length;
        const toExecute = list.filter(r => r.kind === 'txn' && r.stage === 'approved').length;
        const unread = list.filter(r => r.kind === 'notif' && !r.read).length;
        return [
          { label: 'Net book value', value: money(act.reduce((s, x) => s + nbv(x), 0)), note: `${act.length} active of ${a.length} assets`, tone: 'nu', icon: 'box', tab: 'All' },
          { label: 'Unposted depreciation', value: String(unposted), note: unposted ? 'Runs waiting to post to the GL' : 'Every run is posted', tone: unposted ? 'at' : 'ok', icon: 'chart', tab: 'Depreciation' },
          { label: 'Open approvals', value: String(open), note: toExecute ? `${toExecute} approved and waiting to be executed` : 'Disposals, transfers and other requests', tone: open ? 'at' : 'ok', icon: 'checks', tab: 'Approvals' },
          { label: 'Unread alerts', value: String(unread), note: 'Warranty, maintenance, SLA and replacement dates', tone: unread ? 'at' : 'ok', icon: 'bell', tab: 'Alerts' },
        ];
      },
      tabs: [
        { label: 'Depreciation', match: (r: Row) => r.kind === 'run' },
        { label: 'Disposal', match: (r: Row) => r.kind === 'asset' && r.status === 'Active' },
        { label: 'Approvals', match: (r: Row) => r.kind === 'txn' && isOpenTxn(r) },
        { label: 'Closed requests', match: (r: Row) => r.kind === 'txn' && !isOpenTxn(r) },
        { label: 'Alerts', match: (r: Row) => r.kind === 'notif' },
        { label: 'Reports', match: (r: Row) => r.kind === 'report' },
      ],
      chips: [
        { label: 'Category', of: r => r.kind === 'asset' ? r.category || '' : '' },
        { label: 'Status', of: r => r.kind === 'asset' ? r.status : '' },
        { label: 'Request type', of: r => r.kind === 'txn' ? TXN_TYPE_LABELS[r.type] || r.type : '' },
      ],
      dateOf,
      onRefresh: () => load(),
      panels: list => {
        const by = new Map<string, number>();
        for (const r of list) if (r.kind === 'asset' && r.status === 'Active') by.set(r.category || 'Uncategorised', (by.get(r.category || 'Uncategorised') || 0) + nbv(r));
        const items = [...by.entries()].map(([label, v]) => ({ label, value: Math.round(v), tone: 'in' as Tone }));
        return <BarsPanel title="Net book value by category" sub="AED, active assets in view" icon="box" items={items.length ? items : [{ label: 'No active assets yet', value: 0 }]} />;
      },
      flowFor: r => {
        if (r.kind === 'run') return ['Draft', 'Posted'];
        if (r.kind !== 'txn') return undefined;
        const steps = [...(r.detail?.steps || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const seen = ['Draft', ...steps.map(s => STAGE_LABELS[s.stage] || s.stage), stageOf(r)];
        const flow = seen.filter((s, i) => s && seen.indexOf(s) === i);
        if (!['Rejected', 'Cancelled'].includes(stageOf(r))) for (const s of ['Executed', 'Completed']) if (!flow.includes(s)) flow.push(s);
        return flow;
      },
      rowNotes: r => {
        if (r.kind === 'asset' && r.status === 'Active' && (!r.glDepreciationAccountId || !r.glAccumDepAccountId)) return [{ text: 'Depreciation for this asset cannot post until it has its depreciation and accumulated depreciation accounts. A Finance manager sets them with Edit asset.', tone: 'at' }];
        if (r.kind === 'asset' && r.status === 'Active') return [{ text: 'Dispose or transfer through an approval request. Nothing posts until the approved request is executed.', tone: 'nu' }];
        if (r.kind === 'run' && r.status !== 'Posted') return [{ text: `Not posted yet${r.createdBy ? `. Prepared by ${r.createdBy}; a different Finance user posts it to the GL` : ''}. Delete it to recalculate.`, tone: 'at' }];
        if (r.kind === 'txn' && !isOpenTxn(r)) return [{ text: `This request is ${(STAGE_LABELS[r.stage] || r.stage).toLowerCase()}. Its full history is kept below.`, tone: 'nu' }];
        if (r.kind === 'txn' && r.stage === 'approved') return [{ text: r.type === 'asset-disposal' ? 'Approved. Execute it to post the disposal to the GL.' : r.type === 'asset-transfer' ? 'Approved. Execute it to move the asset.' : 'Approved. Execute it to apply the request.', tone: 'in' }];
        if (r.kind === 'txn' && r.detail && !r.detail.availableActions.length) return [{ text: `No actions available for your permissions${r.currentApprover ? ` (waiting on ${r.currentApprover})` : ''}.`, tone: 'nu' }];
        if (r.kind === 'txn' && !r.detail) return [{ text: 'The request details could not be loaded. Refresh to try again.', tone: 'at' }];
        if (r.kind === 'notif') return [{ text: r.message, tone: r.priority === 'High' || r.priority === 'Critical' ? 'at' : 'nu' }];
        if (r.kind === 'report') return [{ text: 'Generated from live data when you run it.', tone: 'nu' }];
        return [];
      },
      actions: [
        {
          label: 'Edit asset', tone: 'secondary', show: r => r.kind === 'asset' && r.status !== 'Disposed',
          title: 'Edit this asset',
          intro: financeManager
            ? 'Cost, life, method and GL accounts can change only while no depreciation has been posted on the asset. After that, only empty GL accounts can be filled.'
            : 'You can change the description, place and custodian. A Finance manager sets the GL accounts and the cost.',
          fields: r => {
            if (r.kind !== 'asset') return [];
            const current = (id: string) => { const a = accounts.find(x => x.id === id || x.code === id); return a ? accLabel(a) : id; };
            const withValue = (list: FormField[], value: string) => list.map(f => ({ ...f, value }));
            return [
              { name: 'name', label: 'Name', kind: 'text', required: true, value: r.name },
              { name: 'category', label: 'Category', kind: 'text', value: r.category },
              { name: 'costCenter', label: 'Cost centre', kind: 'text', value: r.costCenter },
              ...(financeManager && !(Number(r.accumulatedDepreciation) > 0) ? [
                { name: 'purchaseDate', label: 'Purchase date', kind: 'date' as const, value: r.purchaseDate },
                { name: 'purchaseCost', label: 'Cost (AED)', kind: 'number' as const, value: String(r.purchaseCost) },
                { name: 'salvageValue', label: 'Salvage value (AED)', kind: 'number' as const, value: String(r.salvageValue) },
                { name: 'usefulLife', label: 'Useful life (years)', kind: 'number' as const, value: String(r.usefulLife) },
                { name: 'depreciationMethod', label: 'Method', kind: 'select' as const, options: ['Straight line', 'Declining balance'], value: r.depreciationMethod === 'DecliningBalance' ? 'Declining balance' : 'Straight line' },
              ] : []),
              // Once depreciation is posted, only the empty GL accounts can still be filled.
              ...(financeManager ? ([
                ['glAssetAccountId', 'GL asset account', 'Asset'],
                ['glDepreciationAccountId', 'GL depreciation expense account', 'Expense'],
                ['glAccumDepAccountId', 'GL accumulated depreciation account', 'Asset'],
              ] as const).filter(([key]) => !(Number(r.accumulatedDepreciation) > 0) || !r[key])
                .flatMap(([key, label, type]) => withValue(glField(key, label, type), current(r[key]))) : []),
            ];
          },
          submit: 'Save changes',
          run: async (r, v) => {
            if (r.kind !== 'asset') return;
            const body: Record<string, unknown> = { id: r.id, name: (v.name || '').trim(), category: v.category || '', costCenter: v.costCenter || '' };
            if (financeManager && !(Number(r.accumulatedDepreciation) > 0)) {
              const changed = (key: keyof Asset, value: unknown) => { if (String(value ?? '') !== String(r[key] ?? '')) body[key] = value; };
              changed('purchaseDate', v.purchaseDate);
              changed('purchaseCost', Number(v.purchaseCost));
              changed('salvageValue', Number(v.salvageValue));
              changed('usefulLife', Number(v.usefulLife));
              changed('depreciationMethod', v.depreciationMethod === 'Declining balance' ? 'DecliningBalance' : 'StraightLine');
            }
            if (financeManager) {
              for (const key of ['glAssetAccountId', 'glDepreciationAccountId', 'glAccumDepAccountId'] as const) {
                const id = glId(v[key]);
                if (id && id !== r[key]) body[key] = id;
              }
            }
            await apiJson('/api/fixed-assets', { method: 'PATCH', body: JSON.stringify(body) });
            await load();
            return 'Asset saved';
          },
        },
        {
          label: 'Dispose', tone: 'primary', show: r => r.kind === 'asset' && r.status === 'Active',
          title: 'Dispose this asset', intro: 'This starts the disposal approval. GL posting happens only when the approved request is executed.',
          fields: r => disposeFields(r.kind === 'asset' ? r : undefined), submit: 'Send for approval',
          run: (r, v) => dispose(r.kind === 'asset' ? r : undefined, v),
        },
        {
          label: 'Raise request', tone: 'secondary', show: r => r.kind === 'asset' && r.status === 'Active',
          title: 'New approval request', intro: requestIntro,
          fields: r => requestFields(r.kind === 'asset' ? r : undefined), submit: 'Submit for approval',
          run: (r, v) => raiseRequest(r.kind === 'asset' ? r : undefined, v),
        },
        {
          label: 'Post to GL', tone: 'primary', show: r => r.kind === 'run' && r.status !== 'Posted',
          fields: [],
          run: async r => {
            if (r.kind !== 'run') return;
            await apiJson('/api/fixed-assets/depreciation', { method: 'POST', body: JSON.stringify({ action: 'post', runId: r.id }) });
            await load();
            return 'Depreciation posted to GL';
          },
        },
        {
          label: 'Delete run', tone: 'danger', show: r => r.kind === 'run' && r.status !== 'Posted',
          fields: [],
          run: async r => {
            if (r.kind !== 'run') return;
            if (typeof window !== 'undefined' && !window.confirm('Delete this unposted depreciation run?')) return;
            await apiJson('/api/fixed-assets/depreciation', { method: 'POST', body: JSON.stringify({ action: 'delete', runId: r.id }) });
            await load();
            return 'Run deleted';
          },
        },
        ...workflowActions,
        {
          label: 'Mark read', tone: 'secondary', show: r => r.kind === 'notif' && !r.read, fields: [],
          run: async r => { await apiJson('/api/fixed-assets/notifications', { method: 'POST', body: JSON.stringify({ action: 'mark-read', id: r.id }) }); await loadNotifs(); return 'Marked as read'; },
        },
        {
          label: 'Dismiss', tone: 'secondary', show: r => r.kind === 'notif', fields: [],
          run: async r => { await apiJson('/api/fixed-assets/notifications', { method: 'POST', body: JSON.stringify({ action: 'dismiss', id: r.id }) }); await loadNotifs(); return 'Alert dismissed'; },
        },
        {
          label: 'Run report', tone: 'primary', show: r => r.kind === 'report',
          fields: r => r.id === 'asset-register' ? [{ name: 'q', label: 'Search assets (optional)', kind: 'text', wide: true, hint: 'Filters the register through asset search: number, name, location, custodian…' }] : [],
          submit: 'Run',
          run: async (r, v) => { await runReport(r.id, (v.q || '').trim()); },
        },
      ],
      toolActions: [
        {
          label: 'New asset', icon: 'plus',
          title: 'New fixed asset',
          intro: 'Depreciation can be posted to the GL only when the asset has its depreciation and accumulated depreciation accounts.',
          fields: () => [
            { name: 'name', label: 'Name', kind: 'text', required: true },
            { name: 'category', label: 'Category', kind: 'text' },
            { name: 'purchaseDate', label: 'Purchase date', kind: 'date', value: today() },
            { name: 'purchaseCost', label: 'Cost (AED)', kind: 'number', required: true, value: '0' },
            { name: 'salvageValue', label: 'Salvage value (AED)', kind: 'number', value: '0' },
            { name: 'usefulLife', label: 'Useful life (years)', kind: 'number', value: '5' },
            { name: 'depreciationMethod', label: 'Method', kind: 'select', options: ['Straight line', 'Declining balance'], value: 'Straight line' },
            ...glField('glAssetAccountId', 'GL asset account', 'Asset'),
            ...glField('glDepreciationAccountId', 'GL depreciation expense account', 'Expense'),
            ...glField('glAccumDepAccountId', 'GL accumulated depreciation account', 'Asset'),
          ],
          submit: 'Save',
          run: async v => {
            const body = {
              name: v.name || '', category: v.category || '', purchaseDate: v.purchaseDate || today(),
              purchaseCost: Number(v.purchaseCost), salvageValue: Number(v.salvageValue || 0), usefulLife: Number(v.usefulLife),
              depreciationMethod: v.depreciationMethod === 'Declining balance' ? 'DecliningBalance' : 'StraightLine',
              glAssetAccountId: glId(v.glAssetAccountId), glDepreciationAccountId: glId(v.glDepreciationAccountId), glAccumDepAccountId: glId(v.glAccumDepAccountId),
            };
            if (!body.name.trim() || !Number.isFinite(body.purchaseCost) || body.purchaseCost <= 0 || !Number.isFinite(body.salvageValue) || body.salvageValue < 0 || body.salvageValue > body.purchaseCost || !Number.isFinite(body.usefulLife) || body.usefulLife <= 0) {
              throw new Error('Enter a name, positive purchase cost and useful life. Salvage value must be between zero and purchase cost.');
            }
            await apiJson('/api/fixed-assets', { method: 'POST', body: JSON.stringify(body) });
            await load();
            return 'Asset created';
          },
        },
        {
          label: 'Calculate depreciation', icon: 'chart',
          title: 'New depreciation run',
          fields: () => [
            { name: 'periodStart', label: 'Period start', kind: 'date', required: true, value: monthStart() },
            { name: 'periodEnd', label: 'Period end', kind: 'date', required: true, value: today() },
          ],
          submit: 'Run',
          run: async v => {
            if (!v.periodStart || !v.periodEnd || v.periodEnd < v.periodStart) throw new Error('Period is required');
            const res = await apiJson<{ success: boolean; run?: DepRun; totalDepreciation?: number; error?: string }>('/api/fixed-assets/depreciation', {
              method: 'POST', body: JSON.stringify({ action: 'run', periodStart: v.periodStart, periodEnd: v.periodEnd }),
            });
            await load();
            if (res.error) throw new Error(res.error);
            return `Run created: ${money(res.totalDepreciation ?? (res.run ? runTotal(res.run) : 0))}. A different Finance user posts it to the GL.`;
          },
        },
        {
          label: 'Dispose asset', icon: 'trash', show: active.length > 0,
          title: 'Dispose asset', intro: 'This starts the disposal approval. GL posting happens only when the approved request is executed.',
          fields: () => disposeFields(), submit: 'Send for approval',
          run: v => dispose(active.find(a => `${assetLabel(a)} (NBV ${money(nbv(a))})` === v.asset), v),
        },
        {
          label: 'New approval request', icon: 'checks', show: active.length > 0,
          title: 'New approval request', intro: requestIntro,
          fields: () => requestFields(), submit: 'Submit for approval',
          run: v => raiseRequest(findAsset(v.asset), v),
        },
        {
          label: 'Scan alerts', icon: 'bell',
          title: 'Scan for alerts?', intro: 'Checks warranty, maintenance, SLA and replacement due dates.',
          fields: [], submit: 'Scan',
          run: async () => { await apiJson('/api/fixed-assets/notifications?scan=1'); await loadNotifs(); return 'Alerts refreshed'; },
        },
      ],
      history: r => r.kind === 'txn'
        ? (r.detail?.steps || []).map(s => ({ title: `${STAGE_LABELS[s.stage] || s.stage}: ${s.action}${s.reason || s.comment ? ` · ${[s.reason, s.comment].filter(Boolean).join(' · ')}` : ''}`, meta: `${s.actor} · ${(s.date || '').slice(0, 10)}` }))
        : [],
      more: r => {
        if (r.kind === 'asset') return [
          ['Asset number', r.assetNo], ['Category', r.category || '—'], ['Cost centre', r.costCenter || '—'], ['Purchase date', r.purchaseDate],
          ['Cost', money(r.purchaseCost)], ['Salvage value', money(r.salvageValue)], ['Useful life', `${r.usefulLife} years`],
          ['Method', METHOD[r.depreciationMethod] || r.depreciationMethod], ['Accumulated depreciation', money(r.accumulatedDepreciation)], ['Net book value', money(nbv(r))],
          ['Location', (r as AssetRow & { location?: string }).location || '—'], ['Custodian', (r as AssetRow & { custodian?: string }).custodian || '—'],
          ['GL asset account', r.glAssetAccountId || '—'], ['GL depreciation account', r.glDepreciationAccountId || '—'], ['GL accumulated depreciation', r.glAccumDepAccountId || '—'],
        ];
        if (r.kind === 'run') return [
          ['Run', r.id], ['Run date', r.runDate], ['Period', `${r.periodStart} to ${r.periodEnd}`], ['Total', money(runTotal(r))], ['Prepared by', r.createdBy || '—'], ['Journal', r.journalEntryId || '—'],
          ...r.lines.map(l => { const a = assets.find(x => x.id === l.assetId); return [`${l.assetNo || a?.assetNo || l.assetId} · ${l.assetName || a?.name || ''}`.replace(/ · $/, ''), `${money(lineAmount(l))}${l.netBookValue != null ? ` · NBV after ${money(l.netBookValue)}` : ''}`] as [string, string]; }),
        ];
        if (r.kind === 'txn') {
          const p = parsePayload(r.detail?.transaction.payload);
          return [
            ['Type', TXN_TYPE_LABELS[r.type] || r.type], ['Asset', `${r.assetNo} · ${r.assetName}`], ['Value', money(r.transactionValue)],
            ['Stage', STAGE_LABELS[r.stage] || r.stage], ['Status', r.status], ['Current approver', r.currentApprover || '—'],
            ...(r.delegatedTo ? [['Delegated to', r.delegatedTo]] as [string, string][] : []),
            ['SLA due', r.slaDueDate ? r.slaDueDate.slice(0, 10) : '—'], ['Raised by', r.createdBy],
            ...(p.disposalValue != null ? [['Proceeds', money(p.disposalValue)], ['Disposal date', String(p.disposalDate || '—')]] as [string, string][] : []),
            ...(p.newLocation ? [['New location', String(p.newLocation)]] as [string, string][] : []),
            ...(p.newCustodian ? [['New custodian', String(p.newCustodian)]] as [string, string][] : []),
            ...(p.reason ? [['Reason', String(p.reason)]] as [string, string][] : []),
          ];
        }
        if (r.kind === 'notif') return [['Priority', r.priority], ['Type', r.type], ['Message', r.message], ['Date', (r.createdAt || '').slice(0, 10)]];
        return [['Report', r.title]];
      },
    };
  }, [accounts, assets, financeManager, load, loadNotifs, loaded, runReport]);

  /* A report opens as its own table in the same design, with every column the server returns. */
  const reportRows = useMemo<Line[]>(() => (report?.rows || []).map((r, i) => ({ ...r, __i: i })), [report]);
  const reportConfig = useMemo<PageConfig<Line> | null>(() => {
    if (!report) return null;
    const cell = (c: string) => (r: Line) => {
      const v = r[c];
      if (v == null || v === '') return '—';
      return MONEY_COLUMN.test(c) && typeof v === 'number' ? money(v) : String(v);
    };
    return {
      title: report.title,
      purpose: `Finance · Fixed asset report · ${report.total} row${report.total === 1 ? '' : 's'} · generated from live data`,
      crumb: 'Fixed Assets',
      home: { label: 'Finance', href: '/finance' },
      icon: 'file',
      idOf: r => String(r.__i),
      refOf: r => String(r[report.columns[0]] ?? r.__i),
      statusOf: () => '',
      searchText: r => JSON.stringify(r),
      emptyText: 'No data for this report yet',
      listTitle: report.title,
      listSub: 'Use the Excel button for the whole table, or Download PDF.',
      columns: report.columns.map(c => ({ key: c, label: c, kind: MONEY_COLUMN.test(c) ? 'money' as const : 'text' as const, value: cell(c) })),
      kpis: list => [
        { label: 'Rows', value: String(list.length), note: `${report.total} in the report`, tone: 'nu', icon: 'list' },
        ...report.columns.filter(c => MONEY_COLUMN.test(c) && list.some(r => typeof r[c] === 'number')).slice(0, 3).map(c => ({
          label: c, value: money(list.reduce((a, r) => a + (Number(r[c]) || 0), 0)), note: 'Total of rows in view', tone: 'nu' as Tone, icon: 'coins' as const,
        })),
      ],
      more: r => report.columns.map(c => [c, cell(c)(r)] as [string, string]),
      toolActions: [
        { label: 'Back to Fixed Assets', icon: 'left', title: 'Close this report?', submit: 'Back to Fixed Assets', fields: [], run: () => { setReport(null); } },
        {
          label: 'Download PDF', icon: 'download', title: 'Download this report as PDF?', submit: 'Download', fields: [],
          run: async () => {
            await downloadReportTable({ title: report.title, headers: report.columns, rows: report.rows.map(r => report.columns.map(c => { const v = r[c]; return typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' ? v : v == null ? null : String(v); })) }, 'pdf', 'Finance');
            return 'PDF downloaded';
          },
        },
      ],
    };
  }, [report]);

  return (
    <ProtoV2 label="Finance Fixed Assets">
      {reportConfig
        ? <PageV2 key={'report:' + report?.report + report?.title} config={reportConfig} rows={reportRows} />
        : <PageV2 key="assets" config={config} rows={rows} loading={!loaded} error={error || undefined} />}
    </ProtoV2>
  );
}
