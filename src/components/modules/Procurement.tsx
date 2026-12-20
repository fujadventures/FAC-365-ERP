'use client';
import WorkflowPaymentForm from '@/components/modules/WorkflowPaymentForm';
import {useFinanceWorkflow} from '@/lib/use-finance-workflow';

import { financeReport, useFinanceReport, ReportDownloads } from '@/components/reports/FinanceReportDownloads';
import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { useState, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { nextFacRequestNo } from '@/lib/request-number';
import { SUPPLIERS, ORG_DEPARTMENTS_FINANCE as STATIC_ORG_DEPARTMENTS_FINANCE } from '@/data/finance';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import { DashboardMetric, DashboardMetricGrid, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";
import { ModuleSubNav } from '@/components/ui/ModuleSubNav';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { ReasonDialog } from '@/components/ui/ReasonDialog';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
import { filterByQuery } from '@/lib/search-filter';


interface Quotation {
  id: string;
  vendor: string;
  price: number;
  deliveryDays: number;
  warranty: string;
  attachmentName: string;
  attachmentData: string;
  selected: boolean;
}

interface LineItem {
  name: string;
  description: string;
  qty: number;
  unitPrice: number;
}

interface PR {
  bankAccountId?: string;
  id: string;
  dept: string;
  requester: string;
  requesterName: string;
  date: string;
  items: LineItem[];
  totalEstimated: number;
  requiredDate: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  justification: string;
  status: string;
  quotations: Quotation[];
  singleSourceJustification: string;
  singleSourceApproved: boolean;
  mgrApproval: string;
  mgrApprovedBy: string;
  mgrComment: string;
  selectedVendor: string;
  finApproval: string;
  finApprovedBy: string;
  finComment: string;
  lpoNumber: string;
  lpoDate: string;
  lpoTotal: number;
  /* The signed order Finance uploaded, so the person who asked for the purchase
     can read exactly what the vendor was told. */
  lpoAttachment?: string;
  lpoAttachmentName?: string;
  lpoUploadedBy?: string;
  lpoUploadedDate?: string;
  lpoSentTo?: string;
  lpoSentAt?: string;
  deliveryNote: string;
  grnRef: string;
  goodsStatus: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceAmount: number;
  invoiceVat: number;
  invoiceFile: string;
  invoiceVerified: boolean;
  paymentVoucher: string;
  paymentDate: string;
  paymentMethod: string;
  paymentRef: string;
  paidAmount: number;
  closedDate: string;
  attachments: Attachment[];
}

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

/* localStorage is only the recovery mirror: useFinanceWorkflow owns the read,
   the write and the server sync, so dropped legacy migrations are safe. */
const fc = (n: number) => Number.isFinite(n) ? 'AED ' + n.toLocaleString('en-AE') : '—';

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', 'Quotations Pending': 'badge-blue', 'Manager Approval': 'badge-gold',
    'Finance Review': 'badge-gold', 'LPO Generated': 'badge-green', 'Goods Received': 'badge-blue',
    'Invoice Submitted': 'badge-blue', 'Invoice Verified': 'badge-green', 'Payment Approved': 'badge-gold',
    Paid: 'badge-green', Closed: 'badge-gray', Rejected: 'badge-red',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
};

const priorityColor = (p: string) => p === 'Urgent' ? '#A32A22' : p === 'High' ? '#C46A34' : p === 'Medium' ? '#B8AD72' : '#767266';

const LPO_CATEGORIES = ['IT Equipment', 'Safety & Medical', 'Hiking & Climbing', 'Office Supplies', 'Maintenance', 'Services', 'Other'];

export default function Procurement({ embedded = false }: { embedded?: boolean }) {
  const { currentUser } = useERP();
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';
  const {rows:data,setRows:setData,error:storageError,refresh:refreshWorkflow}=useFinanceWorkflow<PR>('procurement','procurement_v1');
  const [tab, setTab] = useState('dashboard');
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState<'' | 'new' | 'quotations' | 'lpo' | 'invoice'>('');
  const [editId, setEditId] = useState<string | null>(null);
  const [paymentTarget,setPaymentTarget]=useState<string|null>(null);
  const [viewId, setViewId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const id = new URLSearchParams(window.location.search).get('request');
    return data.some(request => request.id === id &&
      (isManager || isFinance || request.requester === currentUser?.username)) ? id : null;
  });
  const [detailTab, setDetailTab] = useState('info');
  const [actionError, setActionError] = useState('');
  const [reasonPrompt, setReasonPrompt] = useState<{
    title: string; label: string; confirmLabel: string; tone?: 'primary' | 'danger';
    onSubmit: (value: string) => void;
  } | null>(null);

  const persist = (d: PR[]) => { setData(d); };

  const updatePR = (id: string, upd: Partial<PR>) => persist(data.map(p => p.id === id ? { ...p, ...upd } : p));

  const myReqs = useMemo(() => data.filter(p => p.requester === currentUser?.username), [data, currentUser]);
  const pendingMgr = useMemo(() => data.filter(p => p.status === 'Manager Approval' && p.mgrApproval === 'Pending'), [data]);
  const pendingFin = useMemo(() => data.filter(p => p.status === 'Finance Review' && p.finApproval === 'Pending'), [data]);
  const pendingLpo = useMemo(() => data.filter(p => p.status === 'LPO Generated'), [data]);
  const pendingInvoice = useMemo(() => data.filter(p => p.status === 'Invoice Submitted' && !p.invoiceVerified), [data]);
  const pendingPayment = useMemo(() => data.filter(p => p.status === 'Invoice Verified'), [data]);

  /* Dashboard shell needs-attention items: only queues the current role can act on. */
  const prPending: PendingItem[] = [];
  if (isManager) pendingMgr.slice(0, 2).forEach(p => prPending.push({
    id: `mgr-${p.id}`,
    title: `Approve ${p.requesterName}'s requisition`,
    refNo: p.id,
    owner: p.dept,
    submitted: p.date,
    due: p.requiredDate,
    priority: p.priority,
    status: p.status,
    onClick: () => setTab('approvals'),
  }));
  if (isFinance) {
    pendingFin.slice(0, 1).forEach(p => prPending.push({
      id: `fin-${p.id}`, title: `Finance review — ${p.dept}`, refNo: p.id, owner: p.requesterName,
      submitted: p.date, due: p.requiredDate, priority: p.priority, status: p.status,
      onClick: () => setTab('finreview'),
    }));
    pendingLpo.slice(0, 1).forEach(p => prPending.push({
      id: `lpo-${p.id}`, title: `LPO awaiting goods receipt`, refNo: p.lpoNumber || p.id, owner: p.selectedVendor,
      submitted: p.lpoDate, status: p.status, onClick: () => setTab('lpos'),
    }));
    pendingInvoice.slice(0, 1).forEach(p => prPending.push({
      id: `inv-${p.id}`, title: `Invoice verification — ${p.selectedVendor || p.dept}`, refNo: p.lpoNumber || p.id,
      owner: p.requesterName, submitted: p.invoiceDate, status: p.status, onClick: () => setTab('invoices'),
    }));
  }
  myReqs.filter(p => p.status === 'Draft').slice(0, 2).forEach(p => prPending.push({
    id: `draft-${p.id}`, title: `Draft requisition — ${p.items.map(i => i.name).join(', ')}`,
    refNo: p.id, owner: p.dept, submitted: p.date, due: p.requiredDate, status: p.status,
    onClick: () => setTab('myreqs'),
  }));

  const prActions: DashboardAction[] = [
    { label: 'New requisition', icon: '＋', tone: 'teal', primary: true, onClick: () => { setEditId(null); setShowForm('new'); } },
    { label: 'My requests', icon: '≡', tone: 'ghost', onClick: () => setTab('myreqs') },
  ];
  if (isManager) prActions.push({ label: 'Manager approvals', icon: '✓', tone: 'orange', onClick: () => setTab('approvals') });
  if (isFinance) prActions.push(
    { label: 'Finance review', icon: '▤', tone: 'orange', onClick: () => setTab('finreview') },
    { label: 'LPOs', icon: '▣', tone: 'teal', onClick: () => setTab('lpos') },
    { label: 'Invoices', icon: '▧', tone: 'green', onClick: () => setTab('invoices') },
    { label: 'My budget', icon: '◈', tone: 'ghost', onClick: () => setTab('my-budget') },
  );

  /* One search box on the action line filters the queue on screen and its export. */
  const shownMyReqs = useMemo(() => filterByQuery(myReqs, query), [myReqs, query]);
  const shownMgr = useMemo(() => filterByQuery(pendingMgr, query), [pendingMgr, query]);
  const shownFin = useMemo(() => filterByQuery(pendingFin, query), [pendingFin, query]);
  const shownLpos = useMemo(() => filterByQuery(data.filter(p => p.lpoNumber), query), [data, query]);
  const shownInvoices = useMemo(() => filterByQuery(data.filter(p => p.status === 'Invoice Submitted' || p.status === 'Invoice Verified'), query), [data, query]);
  const shownPayments = useMemo(() => filterByQuery(data.filter(p => p.status === 'Paid' || p.status === 'Closed'), query), [data, query]);

  const tabs = [
    { id: 'dashboard', label: 'Dashboard', icon: '' },
    { id: 'myreqs', label: `My Requests (${myReqs.length})`, icon: '' },
    ...(isManager ? [{ id: 'approvals', label: `Manager Approvals (${pendingMgr.length})`, icon: '' }] : []),
    ...(isFinance ? [
      { id: 'finreview', label: `Finance Review (${pendingFin.length})`, icon: '' },
      { id: 'lpos', label: `LPOs (${pendingLpo.length})`, icon: '' },
      { id: 'invoices', label: `Invoices (${pendingInvoice.length})`, icon: '' },
      { id: 'payments', label: `Payments (${pendingPayment.length})`, icon: '' },
      { id: 'my-budget', label: 'My Budget', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>' },
    ] : []),
  ];

  /* Finance stages grouped under one entry. */
  const financeTabs = [
    { id: 'finreview', label: `Finance Review (${pendingFin.length})` },
    { id: 'lpos', label: `LPOs (${pendingLpo.length})` },
    { id: 'invoices', label: `Invoices (${pendingInvoice.length})` },
    { id: 'payments', label: `Payments (${pendingPayment.length})` },
  ];
  const navTab = financeTabs.some(t => t.id === tab) ? 'finance' : tab;

  useFinanceReport(() => {
    const queues = { myreqs: shownMyReqs, approvals: shownMgr, finreview: shownFin, lpos: shownLpos, invoices: shownInvoices, payments: shownPayments };
    const queue = queues[tab as keyof typeof queues] ?? filterByQuery(isFinance || isManager ? data : myReqs, query);
    return financeReport('Procurement - ' + (tabs.find(item => item.id === tab)?.label.split(' (')[0] || 'Requests'), queue, [
      ['Request', 'id'], ['Department', 'dept'], ['Requester', 'requesterName'], ['Date', 'date'],
      ['Items', row => row.items?.map(item => item.name).join(', ')], ['Estimated', 'totalEstimated'],
      ['Priority', 'priority'], ['Status', 'status'],
    ]);
  }, tab !== 'my-budget');

  const viewReq = data.find(p => p.id === viewId);

  return (
    <div className={embedded ? '' : 'module-content'}>
      {!embedded && <ModuleHeader moduleId="procurement" />}
      <ModuleSubNav label="Procurement screens" tabs={tabs} active={tab}
        onSelect={id => setTab(id as typeof tab)} />
      <>{storageError && <p role="alert">{storageError} <Button size="sm" onClick={()=>void refreshWorkflow()}>Refresh records</Button></p>}<PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search requests, dept, requester…" />
        <Button variant="primary" size="sm" onClick={() => { setEditId(null); setShowForm('new'); }}>+ New Purchase Requisition</Button>
      </PageActionBar></>

      <div id="module-body">

        {/* ─── DASHBOARD ─── */}
        {tab === 'dashboard' && (
          <DashboardSurface><div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <EnterpriseDashboard
              department="Procurement"
              sources={{requests:isManager||isFinance?data:myReqs}}
              description="Follow every purchase requisition from request and quotations through approval, LPO, goods receipt, invoice and payment, with the queues needing your attention below."
              pending={prPending.slice(0, 5)}
              quickActions={prActions}
            />
            {data.length > 0 && <MoreAnalysis summary="More analysis">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {data.slice(0, 10).map(p => (
                <div key={p.id} className="card-sm" style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setViewId(p.id)}>
                  <div className="flex-between">
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <strong>{p.id}</strong>
                      <span style={{ color: priorityColor(p.priority), fontWeight: 700, fontSize: 12 }}>{p.priority}</span>
                      {statusBadge(p.status)}
                    </div>
                    <div style={{ display: 'flex', gap: 12, color: 'var(--text-sub)', fontSize: 12 }}>
                      <span>{p.dept}</span>
                      <span>{p.requesterName}</span>
                      <span>{fc(p.totalEstimated)}</span>
                    </div>
                  </div>
                  <div style={{ marginTop: 4, color: 'var(--muted)', fontSize: 12 }}>
                    Items: {p.items.map(i => i.name).join(', ')} · Required: {p.requiredDate}
                  </div>
                </div>
              ))}
            </div>
            </MoreAnalysis>}
          </div></DashboardSurface>
        )}

        {/* ─── MY REQUESTS ─── */}
        {tab === 'myreqs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {shownMyReqs.length === 0 && <div className="empty-state"><div className="empty-title">No requests yet</div></div>}
            {shownMyReqs.map(p => (
              <div key={p.id} className="card-sm" style={{ cursor: 'pointer', fontSize: 12 }} onClick={() => setViewId(p.id)}>
                <div className="flex-between">
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <strong>{p.id}</strong>
                    {statusBadge(p.status)}
                  </div>
                  <span style={{ color: 'var(--text-sub)', fontSize: 12 }}>{fc(p.totalEstimated)} · {p.date}</span>
                </div>
                <div style={{ marginTop: 4, color: 'var(--muted)' }}>{p.items.map(i => `${i.name} x${i.qty}`).join(', ')}</div>
                {(p.status === 'Draft' || p.status === 'Quotations Pending') && (
                  <div style={{ marginTop: 6, display: 'flex', gap: 6 }}>
                    <Button size="sm" onClick={(e) => { e.stopPropagation(); setEditId(p.id); setShowForm('new'); }}>Edit</Button>
                    {p.status === 'Draft' && <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={(e) => { e.stopPropagation(); updatePR(p.id, { status: 'Quotations Pending' }); }}>Submit for Quotations</Button>}
                    {p.status === 'Quotations Pending' && <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={(e) => { e.stopPropagation(); setEditId(p.id); setShowForm('quotations'); }}>{p.quotations.length}/3 Quotations</Button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ─── MANAGER APPROVALS ─── */}
        {tab === 'approvals' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label"> Pending Manager Approval</div>
            {shownMgr.length === 0 && <div className="empty-state"><div className="empty-title">No pending approvals</div></div>}
            {shownMgr.map(p => (
              <div key={p.id} className="card-sm" style={{ fontSize: 12 }}>
                <div className="flex-between">
                  <div><strong>{p.id}</strong> · {p.dept} · {p.requesterName} · {fc(p.totalEstimated)}</div>
                  {statusBadge(p.status)}
                </div>
                <div style={{ marginTop: 4, color: 'var(--muted)' }}>{p.justification.slice(0, 120)}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {p.quotations.filter(q => q.vendor).map(q => (
                    <div key={q.id} style={{ fontSize: 12, padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6, border: q.selected ? '2px solid #1F6E43' : '1px solid var(--border)' }}>
                      {q.vendor}: {fc(q.price)} · {q.deliveryDays}d · {q.warranty}
                    </div>
                  ))}
                </div>
                <div className="flex-between" style={{ marginTop: 8 }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => { const sel = p.quotations.find(q => q.selected); if (!sel) { setActionError(`Select a preferred quotation for ${p.id} before approving.`); return; } setActionError(''); updatePR(p.id, { status: 'Finance Review', mgrApproval: 'Approved', mgrApprovedBy: currentUser?.name || '', mgrComment: '' }); }}>Approve</Button>
                    <Button size="sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => setReasonPrompt({ title: 'Reject request', label: `Why is ${p.id} being rejected?`, confirmLabel: 'Reject', onSubmit: c => updatePR(p.id, { status: 'Rejected', mgrApproval: 'Rejected', mgrComment: c }) })}>Reject</Button>
                  </div>
                  <select className="form-select" style={{ fontSize: 12, padding: '2px 6px' }} value={p.quotations.find(q => q.selected)?.id || ''} onChange={e => { const qid = e.target.value; updatePR(p.id, { quotations: p.quotations.map(q => ({ ...q, selected: q.id === qid })), selectedVendor: p.quotations.find(q => q.id === qid)?.vendor || '' }); }}>
                    <option value="">Select vendor...</option>
                    {p.quotations.filter(q => q.vendor).map(q => <option key={q.id} value={q.id}>{q.vendor} - {fc(q.price)}</option>)}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ─── FINANCE REVIEW ─── */}
        {tab === 'finreview' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label"> Finance Review</div>
            {shownFin.length === 0 && <div className="empty-state"><div className="empty-title">No items pending finance review</div></div>}
            {shownFin.map(p => (
              <div key={p.id} className="card-sm" style={{ fontSize: 12 }}>
                <div className="flex-between">
                  <div><strong>{p.id}</strong> · {p.dept} · {p.requesterName} · Selected: {p.selectedVendor || '—'} · {fc(p.totalEstimated)}</div>
                  {statusBadge(p.status)}
                </div>
                <div style={{ marginTop: 4, color: 'var(--muted)' }}>{p.justification.slice(0, 120)}</div>
                <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                  <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => { setEditId(p.id); setShowForm('lpo'); }}>Generate LPO</Button>
                  <Button size="sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => setReasonPrompt({ title: 'Reject request', label: `Why is ${p.id} being rejected?`, confirmLabel: 'Reject', onSubmit: c => updatePR(p.id, { status: 'Rejected', finApproval: 'Rejected', finComment: c }) })}>Reject</Button>
                  <Button size="sm" onClick={() => setReasonPrompt({ title: 'Request revision', label: `What does ${p.id} need before Finance can proceed?`, confirmLabel: 'Send back', tone: 'primary', onSubmit: c => updatePR(p.id, { status: 'Manager Approval', finComment: c }) })}>Request Revision</Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ─── LPO MANAGEMENT ─── */}
        {tab === 'lpos' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label"> LPO Management</div>
            {shownLpos.length === 0 && <div className="empty-state"><div className="empty-title">No LPOs generated yet</div></div>}
            {shownLpos.map(p => (
              <div key={p.id} className="card-sm" style={{ fontSize: 12 }}>
                <div className="flex-between">
                  <div><strong>{p.lpoNumber}</strong> · {p.dept} · {p.selectedVendor} · {fc(p.lpoTotal)}</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {statusBadge(p.status)}
                    <span style={{ color: 'var(--muted)', fontSize: 12 }}>{p.lpoDate}</span>
                  </div>
                </div>
                {p.status === 'LPO Generated' && (
                  <div className="flex-between" style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Awaiting goods receipt</span>
                    <Button size="sm" style={{ background: 'var(--fac-primary)', color: '#fff' }} onClick={() => setReasonPrompt({ title: 'Confirm goods received', label: 'Delivery note / GRN reference', confirmLabel: 'Confirm receipt', tone: 'primary', onSubmit: dn => updatePR(p.id, { status: 'Goods Received', deliveryNote: dn, grnRef: dn }) })}>Confirm Goods Received</Button>
                  </div>
                )}
                {p.status === 'Goods Received' && (
                  <div className="flex-between" style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Goods received · GRN: {p.grnRef}</span>
                    <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => { setEditId(p.id); setShowForm('invoice'); }}>Submit Invoice</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ─── INVOICES ─── */}
        {tab === 'invoices' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label"> Invoice Verification</div>
            {shownInvoices.length === 0 && <div className="empty-state"><div className="empty-title">No invoices to verify</div></div>}
            {shownInvoices.map(p => (
              <div key={p.id} className="card-sm" style={{ fontSize: 12 }}>
                <div className="flex-between">
                  <div><strong>{p.lpoNumber}</strong> · {p.selectedVendor} · Invoice: {p.invoiceNumber} · {fc(p.invoiceAmount + p.invoiceVat)}</div>
                  {statusBadge(p.status)}
                </div>
                <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-sub)' }}>
                  3-Way Match: PR {p.id} ↔ LPO {p.lpoNumber} ({fc(p.lpoTotal)}) ↔ Invoice {p.invoiceNumber} ({fc(p.invoiceAmount + p.invoiceVat)})
                </div>
                {p.status === 'Invoice Submitted' && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
                    <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => updatePR(p.id, { status: 'Invoice Verified', invoiceVerified: true })}>Verify & Approve Payment</Button>
                    <Button size="sm" style={{ background: 'var(--fac-danger)', color: '#fff' }} onClick={() => setReasonPrompt({ title: 'Reject invoice', label: `Why is invoice ${p.invoiceNumber || ''} being rejected?`, confirmLabel: 'Reject invoice', onSubmit: c => updatePR(p.id, { status: 'Goods Received', finComment: c }) })}>Reject Invoice</Button>
                  </div>
                )}
                {p.status === 'Invoice Verified' && (
                  <div className="flex-between" style={{ marginTop: 8 }}>
                    <span style={{ fontSize: 12, color: '#1F6E43' }}>Invoice verified — ready for payment</span>
                    <Button size="sm" style={{ background: '#1F6E43', color: '#fff' }} onClick={() => {
                      setPaymentTarget(p.id);
                    }}>Record Payment</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ─── PAYMENTS ─── */}
        {tab === 'payments' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="section-label"> Payment History</div>
            {shownPayments.length === 0 && <div className="empty-state"><div className="empty-title">No payments recorded</div></div>}
            {shownPayments.map(p => (
              <div key={p.id} className="card-sm" style={{ fontSize: 12 }}>
                <div className="flex-between">
                  <div><strong>{p.lpoNumber}</strong> · {p.selectedVendor} · Voucher: {p.paymentVoucher}</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {statusBadge(p.status)}
                    <span style={{ fontWeight: 700, color: '#1F6E43' }}>{fc(p.paidAmount)}</span>
                  </div>
                </div>
                <div style={{ marginTop: 4, fontSize: 12, color: 'var(--text-sub)' }}>
                  Paid: {p.paymentDate} · Method: {p.paymentMethod} · Ref: {p.paymentRef}
                </div>
              </div>
            ))}
          </div>
        )}
        {tab === 'my-budget' && <EnterpriseBudgetModule noHeader department="Procurement" />}

      </div>

      {/* ─── DETAIL MODAL ─── */}
      {viewId && viewReq && (
        <div className="modal-overlay" onClick={() => setViewId(null)}>
          <div className="form-window finance-entry-form" style={{ width: 700, maxHeight: '90vh' }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> {viewReq.id} — {viewReq.dept}</div>
              <button className="form-close" onClick={() => setViewId(null)}>✕</button>
            </div>
            <div className="form-body">
              <ModuleSubNav label="Request detail screens"
                tabs={[{ id: 'info', label: 'Info' }, { id: 'quotations', label: 'Quotations' }, { id: 'lpo', label: 'LPO' }, { id: 'tracking', label: 'Tracking' }]}
                active={detailTab} onSelect={id => setDetailTab(id as typeof detailTab)} />
              {detailTab === 'info' && (
                <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="flex-between"><strong>Requester:</strong> <span>{viewReq.requesterName}</span></div>
                  <div className="flex-between"><strong>Department:</strong> <span>{viewReq.dept}</span></div>
                  <div className="flex-between"><strong>Priority:</strong> <span style={{ color: priorityColor(viewReq.priority) }}>{viewReq.priority}</span></div>
                  <div className="flex-between"><strong>Status:</strong> {statusBadge(viewReq.status)}</div>
                  <div className="flex-between"><strong>Total Estimated:</strong> <span>{fc(viewReq.totalEstimated)}</span></div>
                  <div className="flex-between"><strong>Required Date:</strong> <span>{viewReq.requiredDate}</span></div>
                  <div><strong>Items:</strong></div>
                  {viewReq.items.map((it, i) => (
                    <div key={i} style={{ padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6, fontSize: 12 }}>
                      {it.name} x{it.qty} @ {fc(it.unitPrice)} = {fc(it.qty * it.unitPrice)}
                      {it.description && <div style={{ color: 'var(--muted)' }}>{it.description}</div>}
                    </div>
                  ))}
                  <div><strong>Justification:</strong> <div style={{ color: 'var(--text-sub)', marginTop: 4 }}>{viewReq.justification}</div></div>
                </div>
              )}
              {detailTab === 'quotations' && (
                <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {viewReq.quotations.filter(q => q.vendor).length === 0 && <div className="empty-title">No quotations uploaded</div>}
                  {viewReq.quotations.filter(q => q.vendor).map(q => (
                    <div key={q.id} style={{ padding: 8, background: 'var(--row-hover)', borderRadius: 6, border: q.selected ? '2px solid #1F6E43' : '1px solid var(--border)' }}>
                      <div className="flex-between">
                        <strong>{q.vendor}</strong>
                        {q.selected && <span style={{ color: '#1F6E43', fontWeight: 700 }}>Selected</span>}
                      </div>
                      <div>Price: {fc(q.price)} · Delivery: {q.deliveryDays}d · Warranty: {q.warranty}</div>
                    </div>
                  ))}
                  {viewReq.singleSourceJustification && <div><strong>Single Source Justification:</strong> {viewReq.singleSourceJustification}</div>}
                </div>
              )}
              {detailTab === 'lpo' && (
                <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {viewReq.lpoNumber ? <>
                    <div className="flex-between"><strong>LPO Number:</strong> <span>{viewReq.lpoNumber}</span></div>
                    <div className="flex-between"><strong>LPO Date:</strong> <span>{viewReq.lpoDate}</span></div>
                    <div className="flex-between"><strong>Vendor:</strong> <span>{viewReq.selectedVendor}</span></div>
                    <div className="flex-between"><strong>Total:</strong> <span style={{ fontWeight: 700 }}>{fc(viewReq.lpoTotal)}</span></div>
                    <div className="flex-between"><strong>Delivery Note:</strong> <span>{viewReq.deliveryNote || '—'}</span></div>
                    <div className="flex-between"><strong>GRN Ref:</strong> <span>{viewReq.grnRef || '—'}</span></div>
                    {viewReq.lpoAttachment ? (
                      <div className="flex-between" style={{ alignItems: 'center' }}>
                        <strong>Signed LPO</strong>
                        <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <a className="btn btn-sm btn-outline" href={viewReq.lpoAttachment} download={viewReq.lpoAttachmentName || `${viewReq.lpoNumber}.pdf`}>Download</a>
                          <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                            uploaded by {viewReq.lpoUploadedBy || '—'} on {viewReq.lpoUploadedDate || '—'}
                          </span>
                        </span>
                      </div>
                    ) : <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>The signed LPO has not been uploaded by Finance yet.</div>}
                    {viewReq.lpoSentTo ? (
                      <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                        Issued to the supplier at <strong>{viewReq.lpoSentTo}</strong> on {viewReq.lpoSentAt}.
                      </div>
                    ) : null}
                  </> : <div className="empty-title">LPO not yet generated</div>}
                </div>
              )}
              {detailTab === 'tracking' && (
                <div style={{ fontSize: 12 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {[
                      { status: 'Draft', label: 'Draft', done: true },
                      { status: 'Quotations Pending', label: 'Quotations Uploaded', done: viewReq.status !== 'Draft' },
                      { status: 'Manager Approval', label: 'Manager Approved', done: viewReq.mgrApproval === 'Approved' },
                      { status: 'Finance Review', label: 'Finance Approved', done: viewReq.finApproval === 'Approved' },
                      { status: 'LPO Generated', label: 'LPO Generated', done: !!viewReq.lpoNumber },
                      { status: 'Goods Received', label: 'Goods Received', done: viewReq.status === 'Goods Received' || viewReq.status === 'Invoice Submitted' || viewReq.status === 'Invoice Verified' || viewReq.status === 'Paid' || viewReq.status === 'Closed' },
                      { status: 'Invoice Submitted', label: 'Invoice Verified', done: viewReq.invoiceVerified },
                      { status: 'Paid', label: 'Payment Completed', done: viewReq.status === 'Paid' || viewReq.status === 'Closed' },
                    ].map((s, i) => (
                      <div key={s.status} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', opacity: s.done ? 1 : 0.4 }}>
                        <div style={{ width: 18, height: 18, borderRadius: '50%', background: s.done ? '#1F6E43' : 'var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 12 }}>
                          {s.done ? '✓' : i + 1}
                        </div>
                        <span>{s.label}</span>
                        {!s.done && viewReq.status === 'Rejected' && i <= ['Draft','Quotations Pending','Manager Approval','Finance Review','LPO Generated','Goods Received','Invoice Submitted','Paid'].indexOf(viewReq.status || '') && (
                          <span style={{ color: 'var(--fac-danger)', fontSize: 12 }}>— Rejected</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── NEW REQUISITION FORM ─── */}
      {paymentTarget&&<WorkflowPaymentForm onClose={()=>setPaymentTarget(null)} onSave={payment=>{
        const record=data.find(p=>p.id===paymentTarget);if(!record)return;
        updatePR(record.id,{...payment,status:'Paid',paidAmount:record.invoiceAmount+record.invoiceVat,closedDate:today()});setPaymentTarget(null);
      }}/>}
      {showForm === 'new' && <NewRequisitionForm editPR={editId ? data.find(p => p.id === editId) : null} onSave={(pr) => {
        if (editId) { persist(data.map(p => p.id === editId ? pr : p)); }
        else { persist([{ ...pr, id: nextFacRequestNo(data), status: 'Draft', quotations: [], singleSourceJustification: '', singleSourceApproved: false, mgrApproval: 'Pending', mgrApprovedBy: '', mgrComment: '', selectedVendor: '', finApproval: 'Pending', finApprovedBy: '', finComment: '', lpoNumber: '', lpoDate: '', lpoTotal: 0, deliveryNote: '', grnRef: '', goodsStatus: '', invoiceNumber: '', invoiceDate: '', invoiceAmount: 0, invoiceVat: 0, invoiceFile: '', invoiceVerified: false, paymentVoucher: '', paymentDate: '', paymentMethod: '', paymentRef: '', paidAmount: 0, closedDate: '', attachments: [] }, ...data]); }
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}

      {/* ─── QUOTATIONS FORM ─── */}
      {showForm === 'quotations' && editId && <QuotationsForm pr={data.find(p => p.id === editId)!} onSave={(quotations, singleSrcJ) => {
        updatePR(editId, { quotations, singleSourceJustification: singleSrcJ, status: quotations.length >= 3 ? 'Manager Approval' : 'Quotations Pending' });
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}

      {/* ─── LPO GENERATION FORM ─── */}
      {showForm === 'lpo' && editId && <LPOGenerateForm pr={data.find(p => p.id === editId)!} onSave={(lpoNum, total) => {
        updatePR(editId, { status: 'LPO Generated', lpoNumber: lpoNum, lpoDate: today(), lpoTotal: total, finApproval: 'Approved', finApprovedBy: currentUser?.name || '' });
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}

      {/* ─── INVOICE FORM ─── */}
      {showForm === 'invoice' && editId && <InvoiceForm pr={data.find(p => p.id === editId)!} onSave={(invNo, invAmt, vat) => {
        updatePR(editId, { status: 'Invoice Submitted', invoiceNumber: invNo, invoiceDate: today(), invoiceAmount: invAmt, invoiceVat: vat });
        setShowForm(''); setEditId(null);
      }} onClose={() => { setShowForm(''); setEditId(null); }} />}
      {actionError && <p role="alert" className="fin-note">{actionError}</p>}
      <ReasonDialog
        open={Boolean(reasonPrompt)}
        title={reasonPrompt?.title || 'Confirm'}
        label={reasonPrompt?.label || 'Reason'}
        confirmLabel={reasonPrompt?.confirmLabel || 'Confirm'}
        tone={reasonPrompt?.tone || 'danger'}
        onClose={() => setReasonPrompt(null)}
        onSubmit={value => {
          const cb = reasonPrompt?.onSubmit;
          setReasonPrompt(null);
          cb?.(value);
        }}
      />
    </div>
  );
}

/* ─── NEW REQUISITION FORM ─── */
function NewRequisitionForm({ editPR, onSave, onClose }: { editPR?: PR | null; onSave: (pr: PR) => void; onClose: () => void }) {
  const { currentUser } = useERP();
  const ORG_DEPARTMENTS_FINANCE = useAdminDeptNames(STATIC_ORG_DEPARTMENTS_FINANCE);
  const [dept, setDept] = useState(editPR?.dept || currentUser?.dept || '');
  const [items, setItems] = useState<LineItem[]>(editPR?.items || [{ name: '', description: '', qty: 1, unitPrice: 0 }]);
  const [requiredDate, setRequiredDate] = useState(editPR?.requiredDate || '');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editPR?.priority || 'Medium');
  const [justification, setJustification] = useState(editPR?.justification || '');
  const [attachments, setAttachments] = useState<Attachment[]>(editPR?.attachments || []);

  const totalEst = items.reduce((s, i) => s + i.qty * i.unitPrice, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dept || !requiredDate || !justification.trim() || !items.length || items.some(i => !i.name.trim() || !Number.isFinite(i.qty) || i.qty <= 0 || !Number.isFinite(i.unitPrice) || i.unitPrice < 0)) return;
    const nowStr = now();
    onSave({
      id: editPR?.id || '', dept, requester: currentUser?.username || '', requesterName: currentUser?.name || '',
      date: nowStr, items, totalEstimated: totalEst, requiredDate, priority, justification,
      status: editPR?.status || 'Draft', quotations: editPR?.quotations || [],
      singleSourceJustification: editPR?.singleSourceJustification || '',
      singleSourceApproved: editPR?.singleSourceApproved || false,
      mgrApproval: editPR?.mgrApproval || 'Pending', mgrApprovedBy: editPR?.mgrApprovedBy || '',
      mgrComment: editPR?.mgrComment || '', selectedVendor: editPR?.selectedVendor || '',
      finApproval: editPR?.finApproval || 'Pending', finApprovedBy: editPR?.finApprovedBy || '',
      finComment: editPR?.finComment || '', lpoNumber: editPR?.lpoNumber || '',
      lpoDate: editPR?.lpoDate || '', lpoTotal: editPR?.lpoTotal || 0,
      deliveryNote: editPR?.deliveryNote || '', grnRef: editPR?.grnRef || '',
      goodsStatus: editPR?.goodsStatus || '', invoiceNumber: editPR?.invoiceNumber || '',
      invoiceDate: editPR?.invoiceDate || '', invoiceAmount: editPR?.invoiceAmount || 0,
      invoiceVat: editPR?.invoiceVat || 0, invoiceFile: editPR?.invoiceFile || '',
      invoiceVerified: editPR?.invoiceVerified || false,
      paymentVoucher: editPR?.paymentVoucher || '', paymentDate: editPR?.paymentDate || '',
      paymentMethod: editPR?.paymentMethod || '', paymentRef: editPR?.paymentRef || '',
      paidAmount: editPR?.paidAmount || 0, closedDate: editPR?.closedDate || '',
      attachments,
    });
  };

  const updateItem = (i: number, f: Partial<LineItem>) => {
    setItems(prev => prev.map((x, j) => j === i ? { ...x, ...f } : x));
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{editPR ? ' Edit Requisition' : ' New Purchase Requisition'}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Department *</label>
              <select className="form-select" value={dept} onChange={e => setDept(e.target.value)} required>
                <option value="">Select</option>
                {ORG_DEPARTMENTS_FINANCE.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Required Date *</label>
              <input type="date" className="form-input" value={requiredDate} onChange={e => setRequiredDate(e.target.value)} required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Urgent">Urgent</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Total Estimated</label>
              <div style={{ padding: '6px 10px', fontWeight: 700, color: '#1F6E43', fontSize: 16 }}>{fc(totalEst)}</div>
            </div>
          </div>
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginBottom: 8 }}>
            <div className="flex-between" style={{ marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>Line Items</span>
              <Button type="button" size="sm" onClick={() => setItems(prev => [...prev, { name: '', description: '', qty: 1, unitPrice: 0 }])}>+ Add Item</Button>
            </div>
            {items.map((it, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, marginBottom: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <input className="form-input" style={{ width: 140, fontSize: 12 }} placeholder="Item name" value={it.name} onChange={e => updateItem(i, { name: e.target.value })} required />
                <input className="form-input" style={{ width: 120, fontSize: 12 }} placeholder="Description" value={it.description} onChange={e => updateItem(i, { description: e.target.value })} />
                <input type="number" min={1} className="form-input" style={{ width: 60, fontSize: 12 }} placeholder="Qty" required value={it.qty || ''} onChange={e => updateItem(i, { qty: Number(e.target.value) || 0 })} />
                <input type="number" min={0} step="0.01" className="form-input" style={{ width: 100, fontSize: 12 }} placeholder="Unit price" required value={it.unitPrice || ''} onChange={e => updateItem(i, { unitPrice: Number(e.target.value) || 0 })} />
                <span style={{ fontSize: 12, fontWeight: 600 }}>{fc(it.qty * it.unitPrice)}</span>
                {items.length > 1 && <button type="button" style={{ background: 'none', border: 'none', color: 'var(--fac-danger)', cursor: 'pointer', fontSize: 14 }} onClick={() => setItems(prev => prev.filter((_, j) => j !== i))}>✕</button>}
              </div>
            ))}
          </div>
          <div className="form-group">
            <label className="form-label">Business Justification *</label>
            <textarea className="form-input" rows={3} placeholder="Why is this purchase needed?" value={justification} onChange={e => setJustification(e.target.value)} required />
          </div>
          <FileUpload files={attachments} setFiles={setAttachments} color="#005172" />
          <div className="form-actions">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary">{editPR ? 'Update' : 'Submit'} Requisition</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ─── QUOTATIONS FORM ─── */
function QuotationsForm({ pr, onSave, onClose }: { pr: PR; onSave: (q: Quotation[], sJ: string) => void; onClose: () => void }) {
  const [quotations, setQuotations] = useState<Quotation[]>(
    pr.quotations.length ? pr.quotations : Array.from({ length: 3 }, (_, i) => ({ id: `Q-${Date.now()}-${i}`, vendor: '', price: 0, deliveryDays: 0, warranty: '', attachmentName: '', attachmentData: '', selected: false }))
  );
  const [singleSrcJ, setSingleSrcJ] = useState(pr.singleSourceJustification || '');
  const [files, setFiles] = useState<Attachment[]>([]);

  const updateQ = (i: number, f: Partial<Quotation>) => setQuotations(prev => prev.map((q, j) => j === i ? { ...q, ...f } : q));

  const filled = quotations.filter(q => q.vendor).length;
  const canSubmit = filled >= 3 || (filled >= 1 && singleSrcJ);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Upload Quotations — {pr.id}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body">
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 12 }}>Upload at least 3 supplier quotations. Requirement: {filled}/3</div>
          {quotations.map((q, i) => (
            <div key={i} style={{ border: '1px solid var(--border)', borderRadius: 6, padding: 10, marginBottom: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Quotation {i + 1}</div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Vendor Name</label>
                  <select className="form-select" value={q.vendor} onChange={e => updateQ(i, { vendor: e.target.value })}>
                    <option value="">Select</option>
                    {SUPPLIERS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Price (AED)</label>
                  <input type="number" min={0} className="form-input" value={q.price || ''} onChange={e => updateQ(i, { price: Number(e.target.value) || 0 })} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Delivery Time (days)</label>
                  <input type="number" min={0} className="form-input" value={q.deliveryDays || ''} onChange={e => updateQ(i, { deliveryDays: Number(e.target.value) || 0 })} />
                </div>
                <div className="form-group"><label className="form-label">Warranty</label>
                  <input className="form-input" placeholder="e.g. 1 year" value={q.warranty} onChange={e => updateQ(i, { warranty: e.target.value })} />
                </div>
              </div>
              <div className="form-group"><label className="form-label">Quotation PDF</label>
                <input type="file" accept=".pdf" className="form-input" onChange={e => {
                  const f = e.target.files?.[0]; if (!f) return;
                  if (f.size > 200 * 1024) { alert('File too large. Max 200 KB.'); return; }
                  const r = new FileReader(); r.onload = () => updateQ(i, { attachmentName: f.name, attachmentData: r.result as string }); r.readAsDataURL(f);
                }} />
                {q.attachmentName && <div style={{ fontSize: 12, color: '#1F6E43', marginTop: 4 }}>{q.attachmentName}</div>}
              </div>
            </div>
          ))}
          {filled < 3 && (
            <div style={{ background: '#FCF4C7', borderRadius: 6, padding: 10, marginBottom: 8 }}>
              <label className="form-label">Single Source Justification (if less than 3 quotations)</label>
              <textarea className="form-input" rows={2} placeholder="Explain why only one supplier is available..." value={singleSrcJ} onChange={e => setSingleSrcJ(e.target.value)} />
            </div>
          )}
          <FileUpload files={files} setFiles={setFiles} color="#005172" />
          <div className="form-actions">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={!canSubmit} onClick={() => onSave(quotations, singleSrcJ)}>
              {filled >= 3 ? 'Submit for Manager Approval' : 'Save Quotations'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── LPO GENERATION FORM ─── */
function LPOGenerateForm({ pr, onSave, onClose }: { pr: PR; onSave: (lpoNum: string, total: number) => void; onClose: () => void }) {
  const [lpoNum, setLpoNum] = useState(`LPO-${Date.now()}`);
  const total = pr.items.reduce((s, i) => s + i.qty * i.unitPrice, 0);
  const vat = total * 0.05;
  const grandTotal = total + vat;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Generate LPO — {pr.id}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body">
          <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="flex-between"><strong>LPO Number</strong> <input className="form-input" style={{ width: 200 }} value={lpoNum} onChange={e => setLpoNum(e.target.value)} /></div>
            <div className="flex-between"><strong>Supplier</strong> <span>{pr.selectedVendor || pr.quotations.find(q => q.selected)?.vendor || '—'}</span></div>
            <div className="flex-between"><strong>Department</strong> <span>{pr.dept}</span></div>
            <div className="flex-between"><strong>Requester</strong> <span>{pr.requesterName}</span></div>
          </div>
          <div style={{ borderTop: '1px solid var(--border)', margin: '12px 0', paddingTop: 12 }}>
            <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
              <thead><tr style={{ background: 'var(--row-hover)' }}><th style={{ padding: 6, textAlign: 'left' }}>Item</th><th style={{ padding: 6, textAlign: 'right' }}>Qty</th><th style={{ padding: 6, textAlign: 'right' }}>Unit Price</th><th style={{ padding: 6, textAlign: 'right' }}>Total</th></tr></thead>
              <tbody>
                {pr.items.map((it, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 6 }}>{it.name}</td>
                    <td style={{ padding: 6, textAlign: 'right' }}>{it.qty}</td>
                    <td style={{ padding: 6, textAlign: 'right' }}>{fc(it.unitPrice)}</td>
                    <td style={{ padding: 6, textAlign: 'right' }}>{fc(it.qty * it.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ fontSize: 12, display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 12 }}>
            <div className="flex-between"><span>Subtotal</span><span>{fc(total)}</span></div>
            <div className="flex-between"><span>VAT (5%)</span><span>{fc(vat)}</span></div>
            <div className="flex-between" style={{ fontWeight: 700, fontSize: 14, borderTop: '2px solid var(--border)', paddingTop: 4 }}><span>Grand Total</span><span style={{ color: '#1F6E43' }}>{fc(grandTotal)}</span></div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', background: 'var(--row-hover)', padding: 10, borderRadius: 6, marginBottom: 12 }}>
            <div>Delivery Terms: FOB · Payment Terms: Net 30</div>
            <div>Authorized Signature: ________________________</div>
          </div>
          <div className="form-actions">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant="primary" onClick={() => onSave(lpoNum, grandTotal)}> Generate LPO</Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─── INVOICE FORM ─── */
function InvoiceForm({ pr, onSave, onClose }: { pr: PR; onSave: (invNo: string, amount: number, vat: number) => void; onClose: () => void }) {
  const [invNo, setInvNo] = useState('');
  const [amount, setAmount] = useState(pr.lpoTotal || 0);
  const [vat, setVat] = useState(0);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window finance-entry-form" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Submit Invoice — {pr.lpoNumber || pr.id}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <div className="form-body">
          <div className="form-group"><label className="form-label">LPO Reference</label><div style={{ padding: '6px 0', fontWeight: 600 }}>{pr.lpoNumber || '—'}</div></div>
          <div className="form-group"><label className="form-label">Supplier</label><div style={{ padding: '6px 0' }}>{pr.selectedVendor}</div></div>
          <div className="form-group"><label className="form-label">Invoice Number *</label><input className="form-input" value={invNo} onChange={e => setInvNo(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Invoice Amount (AED) *</label><input type="number" min={0} className="form-input" value={amount || ''} onChange={e => setAmount(Number(e.target.value) || 0)} /></div>
            <div className="form-group"><label className="form-label">VAT (AED)</label><input type="number" min={0} className="form-input" value={vat || ''} onChange={e => setVat(Number(e.target.value) || 0)} /></div>
          </div>
          <div style={{ background: '#FCF4C7', borderRadius: 6, padding: 10, fontSize: 12, marginBottom: 12 }}>
            <strong>3-Way Match Check:</strong><br />
            PR Total: {fc(pr.totalEstimated)}<br />
            LPO Total: {fc(pr.lpoTotal)}<br />
            Invoice Total: {fc(amount + vat)}
          </div>
          <div className="form-actions">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={!invNo} onClick={() => onSave(invNo, amount, vat)}>Submit Invoice</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
