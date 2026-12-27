'use client';
import {apiJson} from '@/lib/api-client';
import {useFinanceWorkflow} from '@/lib/use-finance-workflow';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { useState, useMemo, useRef, useEffect, useSyncExternalStore } from 'react';
import { navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { BudgetChoiceSummary, type RequestBudgetChoice } from '@/components/modules/RequestBudgetChoice';
import type { LPO } from '@/types';
import { DashboardMetric, DashboardMetricGrid } from "@/components/ui/DashboardPrimitives";
import type { LPORecord } from '@/lib/lpo-store';
import { lpoToRecord, recordToLPO } from '@/lib/lpo-store';
import { ReportDownloads, financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';

interface FinWfRequest {
  _version?:number;
  lpoGeneratedBy?:string; lpoGeneratedDate?:string; lpoAttachment?:string; lpoAttachmentName?:string; lpoUploadedBy?:string; lpoUploadedDate?:string;
  budgetChoice?: RequestBudgetChoice;
  id: string;
  type: string;
  title: string;
  description: string;
  status: string;
  submittedBy: string;
  submittedName: string;
  dept: string;
  supplier: string;
  supplierCompany: string;
  vendorName?: string;
  estimatedAmount: number;
  lpoNumber: string;
  lastUpdated: string;
  history: { action: string; user: string; userName: string; date: string; details: string }[];
}

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const WF_KEY = 'fin_wf_reqs_v2';
/** The LPO screen used to keep its own browser-only list before the shared store. */
const PREVIOUS_LS_KEY = 'fin_lpo_system_v1';

const loadWorkflowReqs = (): FinWfRequest[] => { try { return JSON.parse(localStorage.getItem(WF_KEY) || '[]'); } catch { return []; } };
const saveWorkflowReqs = (d: FinWfRequest[]) => { try { localStorage.setItem(WF_KEY, JSON.stringify(d)); } catch {} };

const loadPreviousRecords = (): LPORecord[] => {
  try {
    const raw = localStorage.getItem(PREVIOUS_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LPORecord[]) : [];
  } catch { return []; }
};

/* Records reach this screen from the LPO store, the Requests module and the
   procurement workflow, and none of them guarantees a number. A missing amount
   reads as zero here rather than taking the page down. */
const fc = (n: number | null | undefined) => 'AED ' + (Number.isFinite(Number(n)) ? Number(n) : 0).toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = { Draft: 'badge-gray', Generated: 'badge-blue', Uploaded: 'badge-green' };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
};

export default function LPOSystem({ embedded }: { embedded?: boolean }) {
  const { currentUser, addNotification, addAuditLog, lpoData, adminSet, deleteLPO } = useERP();
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  // One store for every LPO screen: the server-backed lpos table (context
  // dataset), with the LPO document fields carried alongside the ledger ones.
  const {rows:sharedRequests,setRows:setSharedRequests,error:workflowError,refresh:refreshWorkflow}=useFinanceWorkflow<FinWfRequest>('requests',WF_KEY);
  const records = useMemo(() => lpoData.map(lpoToRecord), [lpoData]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'generated' | 'uploaded'>('all');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<{ name: string; data: string; type: string } | null>(null);
  /* One busy flag and one message for the two document actions, so a slow
     email cannot be double-clicked and a refusal is shown where it happened. */
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [createForm, setCreateForm] = useState({ requestId: '', supplier: '', amount: 0, vat: 0, notes: '' });
  const counterRef = useRef(0);
  const [loading, setLoading] = useState(false);

  const selected = useMemo(() => records.find(r => r.id === selectedId) ?? null, [records, selectedId]);

  /* A dashboard link opens one order: ?open=<id>, once. */
  const asked = useSyncExternalStore(subscribeToNavigation, () => new URLSearchParams(window.location.search).get('open') || '', () => '');
  const askedHere = Boolean(asked) && records.some(r => r.id === asked);
  useEffect(() => { if (askedHere) { setSelectedId(asked); navigateTo(window.location.pathname, true); } }, [askedHere, asked]);

  const write = (next: LPORecord[]) => {
    const byId = new Map(lpoData.map(l => [l.id, l]));
    adminSet('lpoData', next.map(r => recordToLPO(r, byId.get(r.id))));
  };

  // Records created while the screen was browser-only move into the shared
  // store; the old key is cleared once every one of them exists there.
  useEffect(() => {
    const previous = loadPreviousRecords();
    if (!previous.length) return;
    const known = new Set(lpoData.map(l => l.id));
    const missing = previous.filter(r => !known.has(r.id));
    if (!missing.length) { try { localStorage.removeItem(PREVIOUS_LS_KEY); } catch {} return; }
    const byId = new Map(lpoData.map(l => [l.id, l]));
    adminSet('lpoData', [
      ...missing.map(r => recordToLPO(r, byId.get(r.id))),
      ...lpoData,
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lpoData]);

  const workflowReqs = useMemo(() => {
    const all = sharedRequests;
    const existingLpoRefs = new Set(records.map(r => r.requestId));
    return all.filter(r => r.status === 'Approved' && !existingLpoRefs.has(r.id));
  }, [records, sharedRequests]);

  const filtered = useMemo(() => {
    let list = records;
    if (tab === 'generated') list = list.filter(r => r.status === 'Generated');
    else if (tab === 'uploaded') list = list.filter(r => r.status === 'Uploaded');
    if (search) { const s = search.toLowerCase(); list = list.filter(r => r.lpoNumber.toLowerCase().includes(s) || r.requestTitle.toLowerCase().includes(s) || r.supplier.toLowerCase().includes(s)); }
    if (statusFilter) list = list.filter(r => r.status === statusFilter);
    return list.sort((a, b) => b.createdDate.localeCompare(a.createdDate));
  }, [records, tab, search, statusFilter]);

  /* Downloading exports the rows on screen, not the whole register. */
  useFinanceReport(() => {
    const rows = filtered.map(row => ({
      ...row,
      amountLabel: fc(Number(row.amount || 0)),
      vatLabel: fc(Number(row.vat || 0)),
      totalLabel: fc(Number(row.totalAmount || 0)),
    }));
    const totalValue = filtered.reduce((sum, row) => sum + Number(row.totalAmount || 0), 0);
    const uploaded = filtered.filter(row => Boolean(row.attachmentName)).length;
    return financeReport('LPO Documents Report', rows, [
      ['LPO No', 'lpoNumber'], ['Request', 'requestTitle'], ['Supplier', 'supplier'],
      ['Amount', 'amountLabel'], ['VAT', 'vatLabel'], ['Total', 'totalLabel'], ['Status', 'status'],
      ['Created By', 'createdByName'], ['Date', 'createdDate'], ['Document', 'attachmentName'],
    ], {
      subtitle: 'Fujairah Adventures Centre · Finance · LPO documents',
      meta: [
        { label: 'Register', value: 'LPO documents' },
        { label: 'Documents', value: String(filtered.length) },
        { label: 'Period', value: 'All time' },
        { label: 'Prepared by', value: currentUser?.name || currentUser?.username || '' },
        { label: 'Generated', value: today() },
        { label: 'Currency', value: 'AED' },
      ],
      summary: [
        { label: 'Documents', value: String(filtered.length) },
        { label: 'Total value', value: fc(totalValue) },
        { label: 'Signed copies', value: String(uploaded) },
        { label: 'Pending upload', value: String(filtered.length - uploaded) },
        { label: 'Scope', value: tab || 'All documents' },
      ],
      totals: ['TOTAL', '', '', '', '', fc(totalValue), '', '', '', ''],
      notes: [
        'Only LPOs generated from an approved workflow request can appear here.',
        'Signed documents are stored with the record and retained for audit.',
      ],
      signatures: ['Prepared by', 'Reviewed by', 'Approved by'],
      orientation: 'landscape',
      columnWidths: [12, 20, 14, 10, 8, 10, 12, 13, 10, 14],
      aligns: ['left', 'left', 'left', 'right', 'right', 'right', 'left', 'left', 'left', 'left'],
      generatedBy: currentUser?.name || currentUser?.username || '',
    });
  });

  const updateWorkflowRequest=(requestId:string,updates:Partial<FinWfRequest>)=>{
    setSharedRequests(current=>current.map(r=>r.id===requestId?{...r,...updates,lastUpdated:now()}:r));
  };

  const [createError,setCreateError]=useState('');
  const handleCreate=async()=>{
    const record=sharedRequests.find(r=>r.id===createForm.requestId);
    if(!record||!createForm.supplier.trim()||createForm.amount<=0)return;
    setLoading(true);setCreateError('');
    try{
      const saved=await apiJson<FinWfRequest>('/api/finance/workflow?kind=requests',{method:'POST',body:JSON.stringify({data:{...record,status:'LPO Created',vendorName:createForm.supplier,estimatedAmount:createForm.amount,lpoNumber:'PENDING',lpoCreatedBy:currentUser?.name,lpoCreatedDate:now()},version:record._version||0})});
      await refreshWorkflow();setShowCreateModal(false);
      addNotification({message:'LPO '+saved.lpoNumber+' created for '+record.title,user:currentUser?.username||'',read:false,date:now(),requestId:record.id});
    }catch(e){setCreateError((e as Error).message);}finally{setLoading(false);}
  };

  /* One server call records the document on the LPO, on the requisition that
     raised it - Request Management or Procurement - and brings the Finance
     approval stamp onto the order. Doing it here in three places was how the
     requisition ended up saying "no LPO attached" under an uploaded order. */
  const handleUpload = async () => {
    if (!selected || !uploadFile || !currentUser) return;
    setBusy(true); setActionError('');
    try {
      const saved = await apiJson<{
        lpoNumber: string; financeApproval: string;
        requisition: { kind: string; id: string } | null;
      }>('/api/finance/lpo/document', {
        method: 'POST',
        body: JSON.stringify({ lpoId: selected.id, file: uploadFile }),
      });
      await refreshWorkflow();
      addNotification({
        message: `Signed LPO "${uploadFile.name}" attached to ${saved.lpoNumber}`
          + (saved.requisition ? ` and to its ${saved.requisition.kind === 'procurement' ? 'procurement requisition' : 'request'}` : '')
          + ` — Finance approval: ${saved.financeApproval}.`,
        user: currentUser.username, read: false, date: now(), requestId: selected.requestId,
      });
      notifyEmployee(`LPO uploaded for "${selected.requestTitle}" — you can download it and please upload the supplier invoice`, selected.requestSubmittedBy, selected.requestId);
      addAuditLog({ user: currentUser.username, action: 'LPO Document Uploaded', module: 'LPO', ip: '127.0.0.1' });
      setUploadFile(null);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  /* The vendor is sent the order by Finance, to the address registered in
     Payables - never to a typed-in address. */
  const handleSendToSupplier = async () => {
    if (!selected) return;
    setBusy(true); setActionError('');
    try {
      const sent = await apiJson<{ lpoNumber: string; sentTo: string; sentAt: string }>(
        '/api/finance/lpo/send', { method: 'POST', body: JSON.stringify({ lpoId: selected.id }) },
      );
      await refreshWorkflow();
      addNotification({
        message: `Purchase order ${sent.lpoNumber} was emailed to the supplier (${sent.sentTo}) on ${sent.sentAt}.`,
        user: currentUser?.username || '', read: false, date: now(), requestId: selected.requestId,
      });
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const notifyEmployee = (msg: string, username: string, reqId: string) => {
    addNotification({ message: msg, user: username, read: false, date: now(), requestId: reqId });
  };

  const handleDelete = (id: string) => {
    if (!records.some(r => r.id === id)) return;
    deleteLPO(id);
    setShowDeleteConfirm(null);
    if (selectedId === id) setSelectedId(null);
    addAuditLog({ user: currentUser?.username || '', action: 'Delete LPO', module: 'LPO System', ip: '127.0.0.1' });
  };

  const stats = useMemo(() => ({
    total: records.length,
    generated: records.filter(r => r.status === 'Generated').length,
    uploaded: records.filter(r => r.status === 'Uploaded').length,
  }), [records]);

  const createButton = isFinance && (
    <Button variant="primary" size="sm" onClick={() => {
      setCreateForm({ requestId: '', supplier: '', amount: 0, vat: 0, notes: '' });
      setShowCreateModal(true);
    }}>+ Create LPO</Button>
  );

  /* Dashboard shell needs-attention items: generated orders without a signed
     document, plus approved requests still waiting for an LPO (Finance only). */
  const lpoPending: PendingItem[] = [];
  records.filter(r => r.status === 'Generated').slice(0, 3).forEach(r => lpoPending.push({
    id: `lpo-${r.id}`,
    title: `${r.lpoNumber} — signed document not uploaded`,
    refNo: r.requestTitle,
    owner: r.supplier,
    submitted: r.createdDate,
    status: r.status,
    onClick: () => setSelectedId(r.id),
  }));
  if (isFinance) workflowReqs.slice(0, 2).forEach(wf => lpoPending.push({
    id: `req-${wf.id}`,
    title: `${wf.title} — LPO pending`,
    refNo: wf.id,
    owner: wf.submittedName || wf.dept,
    submitted: wf.lastUpdated,
    status: wf.status,
    onClick: () => {
      setCreateForm({ requestId: wf.id, supplier: wf.vendorName || wf.supplierCompany || '', amount: wf.estimatedAmount || 0, vat: 0, notes: '' });
      setShowCreateModal(true);
    },
  }));

  const lpoActions: DashboardAction[] = [
    { label: 'All LPOs', icon: '≡', tone: 'teal', primary: !isFinance, onClick: () => setTab('all') },
    { label: 'Generated', icon: '▤', tone: 'orange', onClick: () => setTab('generated') },
    { label: 'Uploaded', icon: '✓', tone: 'green', onClick: () => setTab('uploaded') },
    { label: 'Refresh records', icon: '⟳', tone: 'ghost', onClick: () => { void refreshWorkflow(); } },
  ];
  if (isFinance) lpoActions.unshift({
    label: 'Create LPO', icon: '＋', tone: 'teal', primary: true,
    onClick: () => { setCreateForm({ requestId: '', supplier: '', amount: 0, vat: 0, notes: '' }); setShowCreateModal(true); },
  });

  /* One line: the views, then search and status, then the actions. */
  const tabControls = (
    <div className="tab-bar tab-bar--inline" role="group" aria-label="LPO document views">
      {([['all', 'All LPOs'], ['generated', 'Generated'], ['uploaded', 'Uploaded']] as const).map(([id, label]) => (
        <button key={id} type="button" aria-current={tab === id ? 'page' : undefined}
          className={`tab-item${tab === id ? ' active' : ''}`} onClick={() => setTab(id)}>
          {label}
        </button>
      ))}
    </div>
  );
  const filterControls = <>
    {tabControls}
    <ActionSearch value={search} onChange={setSearch} placeholder="Search LPOs, suppliers, requests…" />
    <select className="form-select pa-filter" value={statusFilter} onChange={e => setStatusFilter(e.target.value)} aria-label="Filter LPOs by status">
      <option value="">All Status</option>
      <option value="Draft">Draft</option>
      <option value="Generated">Generated</option>
      <option value="Uploaded">Uploaded</option>
    </select>
  </>;

  return (
    <div data-lpo-workspace>
      {(workflowError || createError) && <p role="alert">{workflowError || createError}</p>}
      {/* Finance renders its own header; only the standalone route needs one. */}
      {embedded ? (
        <PageActionBar title="LPO Documents">
          <span className="pa-note">Purchase orders raised from approved Finance requests</span>
          {filterControls}
          {createButton}
        </PageActionBar>
      ) : (
        <ModuleHeader moduleId="lpo-system">{filterControls}{createButton}<ReportDownloads /></ModuleHeader>
      )}

      {/* Stats + enterprise dashboard shell (deck, analytics, needs attention, quick actions) */}
      <EnterpriseDashboard
        department="LPO"
        sources={{orders:records,draftOrders:records.filter(r=>r.status==='Draft'),generatedOrders:records.filter(r=>r.status==='Generated'),uploadedOrders:records.filter(r=>r.status==='Uploaded')}}
        description="Track purchase orders from generation through the signed document and supplier dispatch, with orders still missing a document and approved requests awaiting an LPO."
        pending={lpoPending.slice(0, 5)}
        quickActions={lpoActions}
      />

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--fac-line)', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#2e2818', color: '#fff' }}>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>LPO No</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Request</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Supplier</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'right' }}>VAT</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'right' }}>Total</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'center' }}>Status</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Created By</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Date</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Document</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 12, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={11} style={{ textAlign: 'center', padding: 40, color: 'var(--fac-text-mute)', fontSize: 14 }}>No LPOs found.</td></tr>
              )}
              {filtered.map((rec, i) => (
                <tr key={rec.id}
                  style={{ background: i % 2 === 0 ? '#fff' : '#fbfaf5', borderBottom: '1px solid #f6f4ef', cursor: 'pointer', transition: 'background 0.1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#eef8fe'}
                  onMouseLeave={e => e.currentTarget.style.background = i % 2 === 0 ? '#fff' : '#fbfaf5'}
                  onClick={() => setSelectedId(selectedId === rec.id ? null : rec.id)}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: 'var(--fac-primary)', fontSize: 12, fontFamily: 'monospace' }}>{rec.lpoNumber}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 500, color: 'var(--fac-text)' }}>{rec.requestTitle}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span style={{ background: '#FCF4C7', color: '#914103', padding: '2px 8px', borderRadius: 6, fontWeight: 600, fontSize: 12 }}>{rec.supplier}</span>
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 500 }}>{fc(rec.amount)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', color: rec.vat ? undefined : '#A7A296' }}>{rec.vat ? fc(rec.vat) : '—'}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: 'var(--fac-text)' }}>{fc(rec.totalAmount)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>{statusBadge(rec.status)}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--fac-text-sub)', fontSize: 12 }}>{rec.createdByName}</td>
                  <td style={{ padding: '10px 12px', color: 'var(--fac-text-mute)', fontSize: 12, fontFamily: 'monospace' }}>{rec.createdDate}</td>
                  <td style={{ padding: '10px 12px' }}>
                    {rec.attachmentData ? (
                      <a href={rec.attachmentData} download={rec.attachmentName} onClick={e => e.stopPropagation()} style={{ color: 'var(--fac-primary)', fontWeight: 600, textDecoration: 'underline', fontSize: 12 }}>{rec.attachmentName}</a>
                    ) : <span style={{ color: 'var(--fac-text-mute)' }}>—</span>}
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                      <button className="btn btn-sm btn-ghost" onClick={e => { e.stopPropagation(); setSelectedId(selectedId === rec.id ? null : rec.id); }}>View</button>
                      {rec.attachmentData && <a href={rec.attachmentData} download={rec.attachmentName} onClick={e => e.stopPropagation()}><button className="btn btn-sm btn-ghost">Download</button></a>}
                      {isFinance && <button className="btn btn-sm btn-danger" onClick={e => { e.stopPropagation(); setShowDeleteConfirm(rec.id); }}>Delete</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detail Modal */}
      {selected && (
        <div className="modal-overlay" onClick={() => setSelectedId(null)}>
          <div className="form-window finance-entry-form" onClick={e => e.stopPropagation()} style={{ width: 640, maxHeight: '92vh' }}>
            <div className="form-head">
              <div className="form-title">{selected.lpoNumber}</div>
              <button className="form-close" onClick={() => setSelectedId(null)}>✕</button>
            </div>
            <div className="form-body" style={{ maxHeight: 'calc(92vh - 60px)', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16, fontSize: 12 }}>
                <div style={{gridColumn: '1 / -1'}}><BudgetChoiceSummary choice={selected.budgetChoice || sharedRequests.find(r => r.id === selected.requestId)?.budgetChoice} amount={selected.totalAmount} /></div><div><strong>LPO Number:</strong> {selected.lpoNumber}</div>
                <div><strong>Status:</strong> {statusBadge(selected.status)}</div>
                <div><strong>Request:</strong> {selected.requestTitle}</div>
                <div><strong>Request ID:</strong> {selected.requestId}</div>
                <div><strong>Supplier:</strong> {selected.supplier}</div>
                <div><strong>Department:</strong> {selected.dept}</div>
                <div><strong>Amount:</strong> {fc(selected.amount)}</div>
                <div><strong>VAT:</strong> {selected.vat ? fc(selected.vat) : '—'}</div>
                <div><strong>Total:</strong> <span style={{ fontWeight: 700 }}>{fc(selected.totalAmount)}</span></div>
                <div><strong>Created By:</strong> {selected.createdByName}</div>
                <div><strong>Created Date:</strong> {selected.createdDate}</div>
                <div><strong>Generated By:</strong> {selected.generatedBy || '—'}</div>
              </div>

              {selected.notes && (
                <div style={{ fontSize: 12, marginBottom: 16, padding: '8px 12px', background: 'var(--row-hover)', borderRadius: 6 }}>
                  <strong>Notes:</strong> {selected.notes}
                </div>
              )}

              {/* Document Section */}
              <div style={{ marginBottom: 16, padding: 12, background: 'var(--row-hover)', borderRadius: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)', marginBottom: 8 }}>LPO Document</div>
                {selected.attachmentData ? (
                  <div>
                    <div style={{ background: '#D5F9E0', border: '1px solid #B0F2C6', borderRadius: 6, padding: '10px 14px', marginBottom: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#005172', marginBottom: 4 }}>Document Ready</div>
                      <div style={{ fontSize: 12 }}>
                        <a href={selected.attachmentData} download={selected.attachmentName} style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>{selected.attachmentName}</a>
                        <span style={{ color: 'var(--text-sub)', marginLeft: 8, fontSize: 12 }}>uploaded by {selected.uploadedBy} on {selected.uploadedDate}</span>
                      </div>
                    </div>
                    {selected.attachmentData.startsWith('data:image') || selected.attachmentData.startsWith('data:application/pdf') ? (
                      <div style={{ marginTop: 8, border: '1px solid var(--border)', borderRadius: 6, overflow: 'hidden' }}>
                        {selected.attachmentData.startsWith('data:image') ? (
                          <img src={selected.attachmentData} alt={selected.attachmentName} style={{ maxWidth: '100%', maxHeight: 400, display: 'block' }} />
                        ) : (
                          <iframe src={selected.attachmentData} style={{ width: '100%', height: 400, border: 'none' }} title="LPO Document" />
                        )}
                      </div>
                    ) : (
                      <div style={{ marginTop: 8, padding: 12, fontSize: 12, color: 'var(--text-sub)', background: '#FCF4C7', borderRadius: 6 }}>
                        Preview not available for this file type. <a href={selected.attachmentData} download={selected.attachmentName} style={{ color: 'var(--primary)', fontWeight: 600 }}>Download file</a> to view.
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No document uploaded yet.</div>
                )}

                {isFinance && selected.status === 'Generated' && (
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input type="file" className="form-input" style={{ padding: '4px 8px', fontSize: 12, width: 220 }} accept=".pdf,.doc,.docx,.jpg,.png" onChange={e => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 5 * 1024 * 1024) { alert('File too large. Max 5 MB.'); return; }
                      const reader = new FileReader();
                      reader.onload = () => setUploadFile({ name: f.name, data: reader.result as string, type: f.type });
                      reader.readAsDataURL(f);
                    }} />
                    <button className="btn btn-sm btn-primary" disabled={!uploadFile || busy} onClick={handleUpload}>{busy ? 'Saving…' : 'Upload Signed LPO'}</button>
                  </div>
                )}

                {/* Issued to the vendor: recorded against the supplier's Payables
                    address, and visible here so nobody re-sends it by hand. */}
                {selected.sentTo ? (
                  <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-sub)' }}>
                    Sent to supplier <strong>{selected.sentTo}</strong> on {selected.sentAt} by {selected.sentBy}
                    {isFinance && (
                      <button className="btn btn-sm btn-ghost" style={{ marginLeft: 8 }} disabled={busy} onClick={handleSendToSupplier}>
                        {busy ? 'Sending…' : 'Send again'}
                      </button>
                    )}
                  </div>
                ) : isFinance && selected.attachmentData ? (
                  <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-sm btn-primary" disabled={busy} onClick={handleSendToSupplier}>
                      {busy ? 'Sending…' : `Send LPO to ${selected.supplier || 'supplier'}`}
                    </button>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Emails the signed order to the supplier address held in Payables.</span>
                  </div>
                ) : null}

                {!!actionError && (
                  <div className="badge badge-red" style={{ display: 'block', marginTop: 10, padding: 8, textAlign: 'left', fontWeight: 400 }}>{actionError}</div>
                )}
              </div>

              {/* Info */}
              <div style={{ fontSize: 12, marginBottom: 12 }}>
                <strong>Request Submitter:</strong> {selected.requestSubmittedBy}
              </div>

              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                {isFinance && (
                  <button className="btn btn-sm btn-danger" onClick={() => { setShowDeleteConfirm(selected.id); }}>Delete LPO</button>
                )}
                <button className="btn btn-sm btn-ghost" onClick={() => setSelectedId(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create LPO Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="form-window finance-entry-form" onClick={e => e.stopPropagation()} style={{ width: 560 }}>
            <div className="form-head">
              <div className="form-title">Create LPO from Approved Request</div>
              <button className="form-close" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>
            <div className="form-body">
              <div className="form-group">
                <label className="form-label">Select Approved Request *</label>
                <select className="form-select" value={createForm.requestId} onChange={e => {
                  const wf = loadWorkflowReqs().find(r => r.id === e.target.value);
                  setCreateForm(f => ({ ...f, requestId: e.target.value, supplier: (wf?.vendorName || wf?.supplierCompany) || '', amount: wf?.estimatedAmount || 0 }));
                }}>
                  <option value="">— Select —</option>
                  {workflowReqs.map(wf => (
                    <option key={wf.id} value={wf.id}>{wf.id} — {wf.title} ({wf.vendorName || wf.supplierCompany || 'No supplier'}) — {fc(wf.estimatedAmount)}</option>
                  ))}
                </select>
                {workflowReqs.length === 0 && <div style={{ fontSize: 12, color: '#D97639', marginTop: 4 }}>No approved requests pending LPO generation.</div>}
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Supplier</label>
                  <input className="form-input" value={createForm.supplier} onChange={e => setCreateForm(f => ({ ...f, supplier: e.target.value }))} placeholder="Supplier name" />
                </div>
                <div className="form-group">
                  <label className="form-label">Amount (AED)</label>
                  <input className="form-input" type="number" value={createForm.amount || ''} onChange={e => setCreateForm(f => ({ ...f, amount: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">VAT (AED)</label>
                  <input className="form-input" type="number" value={createForm.vat || ''} onChange={e => setCreateForm(f => ({ ...f, vat: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Total Amount</label>
                  <input className="form-input" type="number" value={createForm.amount + createForm.vat} disabled style={{ background: 'var(--row-hover)' }} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Notes</label>
                <textarea className="form-input" rows={2} value={createForm.notes} onChange={e => setCreateForm(f => ({ ...f, notes: e.target.value }))} placeholder="Optional notes" />
              </div>
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setShowCreateModal(false)}>Cancel</Button>
                <Button variant="primary" disabled={loading || !createForm.requestId || !createForm.supplier.trim() || !Number.isFinite(createForm.amount) || createForm.amount <= 0 || !Number.isFinite(createForm.vat) || createForm.vat < 0} onClick={handleCreate}>Generate LPO</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDeleteConfirm && (
        <div className="modal-overlay" onClick={() => setShowDeleteConfirm(null)}>
          <div className="form-window finance-entry-form" onClick={e => e.stopPropagation()} style={{ width: 400 }}>
            <div className="form-head">
              <div className="form-title">Confirm Delete</div>
              <button className="form-close" onClick={() => setShowDeleteConfirm(null)}>✕</button>
            </div>
            <div className="form-body">
              <p style={{ fontSize: 14, marginBottom: 16 }}>Are you sure you want to delete this LPO? This action cannot be undone.</p>
              <div className="form-actions">
                <Button variant="secondary" onClick={() => setShowDeleteConfirm(null)}>Cancel</Button>
                <Button variant="danger" onClick={() => handleDelete(showDeleteConfirm)}>Delete</Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}