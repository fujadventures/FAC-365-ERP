'use client';
import {apiJson} from '@/lib/api-client';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import {useFinanceWorkflow} from '@/lib/use-finance-workflow';

import { financeReport, useFinanceReport, ReportDownloads } from '@/components/reports/FinanceReportDownloads';
import { useState, useEffect, useMemo, useRef, useCallback, type ReactNode } from 'react';
import { useERP } from '@/context/ERPContext';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { SUPPLIERS } from '@/data/finance';
import { USERS } from '@/data/users';
import { sanitizeRichHtml } from '@/lib/crypto';
import DataTable, { type DataTableColumn } from '@/components/ui/DataTable';
import { DashboardMetricGrid, DashboardStat } from '@/components/ui/DashboardPrimitives';
import ModuleTabs from '@/components/ui/ModuleTabs';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';
import RequestBudgetPicker, { BudgetChoiceSummary, type RequestBudgetChoice } from '@/components/modules/RequestBudgetChoice';
import { nextFacRequestNo } from '@/lib/request-number';

type ReqType = 'purchase-requisition' | 'lpo' | 'supplier-invoice' | 'petty-cash' | 'payment-request' | 'asset-purchase' | 'service-purchase' | 'other';

type WfStatus =
  | 'Draft' | 'Submitted' | 'Assigned' | 'Under Finance Review'
  | 'Returned for Correction' | 'Pending Manager Approval'
  | 'Approved' | 'Rejected' | 'Returned by Manager'
  | 'LPO Created' | 'LPO Uploaded' | 'LPO Available for Download' | 'LPO Downloaded'
  | 'Invoice Submitted' | 'Invoice Under Review' | 'Invoice Returned' | 'Invoice Approved'
  | 'Payment Processing' | 'Payment Completed' | 'Completed';

interface AuditEntry { action: string; user: string; userName: string; date: string; details: string; }
interface WfComment { id: string; user: string; userName: string; date: string; text: string; }

interface FinWfRequest {
  budgetChoice?: RequestBudgetChoice;
  id: string; type: ReqType; title: string; description: string; purpose: string;
  requiredDate: string; status: WfStatus; submittedBy: string; submittedName: string;
  dept: string; date: string; priority: string; vendorName: string; estimatedAmount: number;
  assignedTo: string; assignedToName: string; assignedBy: string; assignedDate: string;
  financeReviewedBy: string; financeReviewDate: string;
  returnedForCorrectionBy: string; returnedForCorrectionDate: string; returnedForCorrectionComment: string;
  managerApproval: 'Pending' | 'Approved' | 'Rejected' | 'Returned';
  managerApprovedBy: string; managerApprovalDate: string; managerComment: string;
  lpoNumber: string; lpoAttachment: string; lpoAttachmentName: string;
  lpoCreatedBy: string; lpoCreatedDate: string;
  lpoUploadedBy: string; lpoUploadedDate: string;
  lpoDownloadedBy: string; lpoDownloadedDate: string;
  invoiceNumber: string; invoiceAmount: number; invoiceVat: number;
  invoiceAttachment: string; invoiceAttachmentName: string;
  invoiceUploadedBy: string; invoiceUploadedDate: string;
  invoiceReviewedBy: string; invoiceReviewDate: string; invoiceReviewComment: string;
  invoiceReturnedBy: string; invoiceReturnedDate: string; invoiceReturnedComment: string;
  invoiceApprovedBy: string; invoiceApprovedDate: string;
  bankAccountId?: string; paymentDate: string; paymentRef: string; paymentMethod: string; paidBy: string;
  history: AuditEntry[]; comments: WfComment[]; attachments: Attachment[]; lastUpdated: string;
}

const REQ_TYPES: { id: ReqType; label: string }[] = [
  { id: 'purchase-requisition', label: 'Purchase Requisition' },
  { id: 'lpo', label: 'Local Purchase Order (LPO)' },
  { id: 'supplier-invoice', label: 'Supplier Invoice' },
  { id: 'petty-cash', label: 'Petty Cash' },
  { id: 'payment-request', label: 'Payment Request' },
  { id: 'asset-purchase', label: 'Asset Purchase' },
  { id: 'service-purchase', label: 'Service Purchase' },
  { id: 'other', label: 'Other Finance Request' },
];

const REQ_TYPES_NEEDING_LPO: ReqType[] = ['purchase-requisition', 'asset-purchase', 'service-purchase', 'lpo', 'other'];
const needsLPO = (t: ReqType) => REQ_TYPES_NEEDING_LPO.includes(t);
const MANAGER_USERNAME = 'omar.zain';

type Dashboard = 'employee' | 'finance' | 'manager';

const DASHBOARD_TABS = [
  { id: 'employee', label: 'Employee Dashboard' },
  { id: 'finance', label: 'Finance Dashboard' },
  { id: 'manager', label: 'Manager Dashboard' },
];

/* The statuses each dashboard may scope itself to, and the options its filter
   row offers. One list per dashboard so the register and the chips never drift. */
const STATUS_FILTERS: Record<Dashboard, string[]> = {
  employee: ['Draft', 'Submitted', 'Assigned', 'Under Finance Review', 'Returned for Correction', 'Pending Manager Approval', 'Approved', 'Rejected', 'Returned by Manager', 'LPO Created', 'LPO Uploaded', 'LPO Available for Download', 'LPO Downloaded', 'Invoice Submitted', 'Invoice Under Review', 'Invoice Returned', 'Invoice Approved', 'Payment Processing', 'Payment Completed', 'Completed'],
  finance: ['Submitted', 'Assigned', 'Under Finance Review', 'Returned for Correction', 'Pending Manager Approval', 'Approved', 'Returned by Manager', 'LPO Created', 'LPO Available for Download', 'Invoice Submitted', 'Invoice Under Review', 'Invoice Returned', 'Invoice Approved', 'Payment Processing', 'Payment Completed', 'Completed', 'Rejected'],
  manager: ['Pending Manager Approval', 'Approved', 'Rejected', 'Returned by Manager'],
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const LS_KEY = 'fin_wf_reqs_v2';
const load = (): FinWfRequest[] => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } };
const save = (d: FinWfRequest[]) => {
  try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch {
    // Quota exceeded — strip large inline data and retry
    const trimmed = d.map(r => ({
      ...r,
      lpoAttachment: r.lpoAttachment ? 'LPO_ATTACHMENT_' + (r.lpoAttachmentName || 'document') : '',
      invoiceAttachment: r.invoiceAttachment ? 'INV_ATTACHMENT_' + (r.invoiceAttachmentName || 'document') : '',
      attachments: (r.attachments || []).slice(0, 3).map(a => ({ ...a, data: a.data ? 'ATTACHMENT_' + a.name : '' })),
    }));
    try { localStorage.setItem(LS_KEY, JSON.stringify(trimmed)); } catch {
      // Last resort — keep only essential fields
      const minimal = d.map(r => ({
        budgetChoice: r.budgetChoice,
        id: r.id, type: r.type, title: r.title, description: r.description, status: r.status,
        submittedBy: r.submittedBy, submittedName: r.submittedName, dept: r.dept, date: r.date,
        estimatedAmount: r.estimatedAmount, vendorName: r.vendorName, priority: r.priority,
        lpoNumber: r.lpoNumber, invoiceNumber: r.invoiceNumber, paymentRef: r.paymentRef,
        paymentMethod: r.paymentMethod, history: (r.history || []).slice(0, 50), lastUpdated: r.lastUpdated,
      }));
      try { localStorage.setItem(LS_KEY, JSON.stringify(minimal)); } catch {}
    }
  }
};
const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', Submitted: 'badge-blue', Assigned: 'badge-blue',
    'Under Finance Review': 'badge-gold', 'Returned for Correction': 'badge-orange',
    'Pending Manager Approval': 'badge-gold', Approved: 'badge-green', Rejected: 'badge-red',
    'Returned by Manager': 'badge-orange', 'LPO Created': 'badge-blue', 'LPO Uploaded': 'badge-green', 'LPO Available for Download': 'badge-green',
    'LPO Downloaded': 'badge-blue', 'Invoice Submitted': 'badge-blue', 'Invoice Under Review': 'badge-gold',
    'Invoice Returned': 'badge-orange',
    'Invoice Approved': 'badge-green', 'Payment Processing': 'badge-blue',
    'Payment Completed': 'badge-green', Completed: 'badge-green',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

const typeLabel = (t: ReqType) => REQ_TYPES.find(r => r.id === t)?.label || t;

/* Screen scaffold shared by all three dashboards: one title row, one right-held
   action cluster, one filter row, then the register. */
function FinHead({ title, count, children }: { title: string; count?: number; children?: ReactNode }) {
  return <PageActionBar title={title} count={count}>{children}</PageActionBar>;
}

const signedAmount = (amount: number, positive: boolean) => (
  <span className={positive ? 'fin-in' : 'fin-out'}>{positive ? '+' : '-'}{fc(amount)}</span>
);

const priorityTag = (p: string) => <span className="fin-priority" data-priority={p}>{p}</span>;

const approvalLevel = (v: FinWfRequest['managerApproval']) =>
  v === 'Approved' ? 'ok' : v === 'Rejected' ? 'over' : v === 'Returned' ? 'watch' : undefined;

const approvalChip = (v: FinWfRequest['managerApproval']) => v === 'Pending'
  ? <span className="fin-muted">{v}</span>
  : <span className="status-tag" data-level={approvalLevel(v)}>{v}</span>;

const dash = (v: unknown) => v ? String(v) : <span className="fin-muted">—</span>;

const INITIAL_REQ: Omit<FinWfRequest, 'id' | 'date' | 'lastUpdated' | 'history'> = {
  type: 'purchase-requisition', title: '', description: '', purpose: '', requiredDate: '',
  status: 'Draft', submittedBy: '', submittedName: '', dept: '', priority: 'Medium',
  vendorName: '', estimatedAmount: 0,
  assignedTo: '', assignedToName: '', assignedBy: '', assignedDate: '',
  financeReviewedBy: '', financeReviewDate: '',
  returnedForCorrectionBy: '', returnedForCorrectionDate: '', returnedForCorrectionComment: '',
  managerApproval: 'Pending', managerApprovedBy: '', managerApprovalDate: '', managerComment: '',
  lpoNumber: '', lpoAttachment: '', lpoAttachmentName: '',
  lpoCreatedBy: '', lpoCreatedDate: '', lpoUploadedBy: '', lpoUploadedDate: '',
  lpoDownloadedBy: '', lpoDownloadedDate: '',
  invoiceNumber: '', invoiceAmount: 0, invoiceVat: 0, invoiceAttachment: '', invoiceAttachmentName: '',
  invoiceUploadedBy: '', invoiceUploadedDate: '',
  invoiceReviewedBy: '', invoiceReviewDate: '', invoiceReviewComment: '',
  invoiceReturnedBy: '', invoiceReturnedDate: '', invoiceReturnedComment: '',
  invoiceApprovedBy: '', invoiceApprovedDate: '',
  paymentDate: '', paymentRef: '', paymentMethod: '', paidBy: '',
  comments: [], attachments: [],
};

export default function FinanceRequestWorkflow() {
  const { currentUser, addNotification, addAuditLog } = useERP();
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  // Out of office (B4b): covering for a Finance manager shows the manager steps.
  const coveringFor = useCoveringFor(currentUser?.username);
  const isManager = currentUser?.username === MANAGER_USERNAME || currentUser?.role === 'Super Admin'
    || (currentUser?.role === 'Manager' && currentUser?.dept === 'Finance')
    || coveringFor.some(u => u.username === MANAGER_USERNAME || (u.role === 'Manager' && u.dept === 'Finance'));
  const isRequester = (r: FinWfRequest) => r.submittedBy === currentUser?.username;

  const {rows:reqs,setRows:setReqs,error:storageError,refresh:refreshWorkflow}=useFinanceWorkflow<FinWfRequest>('requests','fin_wf_reqs_v2');
  const defaultDash = (): Dashboard => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('finwf_dashboard') : null;
    if (saved === 'finance' || saved === 'manager' || saved === 'employee') return saved;
    if (currentUser?.username === MANAGER_USERNAME || currentUser?.role === 'Super Admin') return 'manager';
    if (currentUser?.dept === 'Finance') return 'finance';
    return 'employee';
  };
  const [dashboard, setDashboard] = useState<Dashboard>(defaultDash);
  const setDashboardPersist = (d: Dashboard) => { setDashboard(d); try { localStorage.setItem('finwf_dashboard', d); } catch {} };
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [query, setQuery] = useState('');
  const [selectedReq, setSelectedReq] = useState<FinWfRequest | null>(null);
  useEffect(()=>{if(selectedReq){const confirmed=reqs.find(r=>r.id===selectedReq.id);if(confirmed)setSelectedReq(confirmed);}},[reqs]);
  const [showForm, setShowForm] = useState(false);
  const [editReq, setEditReq] = useState<FinWfRequest | null>(null);
  const [showTimeline, setShowTimeline] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [returnComment, setReturnComment] = useState('');
  const [form, setForm] = useState({ ...INITIAL_REQ, submittedBy: currentUser?.username || '', submittedName: currentUser?.name || '', dept: currentUser?.dept || '' });
  const [formAttachments, setFormAttachments] = useState<Attachment[]>([]);
  const [lpoFiles, setLpoFiles] = useState<Attachment[]>([]);
  const [invoiceFile, setInvoiceFile] = useState<Attachment | null>(null);
  const [invoiceAmount, setInvoiceAmount] = useState(0);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceVat, setInvoiceVat] = useState(0);
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [paymentBank, setPaymentBank] = useState('');
  const [bankOptions,setBankOptions]=useState<{id:string;name:string;glAccountId:string;isActive:number}[]>([]);
  useEffect(()=>{if(isFinance)apiJson<typeof bankOptions>('/api/bank/accounts').then(setBankOptions).catch(()=>{});},[isFinance]);

  const [assignToOfficer, setAssignToOfficer] = useState('');
  const [infoResponse, setInfoResponse] = useState('');
  const [letterResult, setLetterResult] = useState<{ request: FinWfRequest; letterNo: string; body: string } | null>(null);
  const [letterError, setLetterError] = useState('');

  const persist = (updated: FinWfRequest[]) => { setReqs(updated); save(updated); };
  const addHistory = (r: FinWfRequest, action: string, details: string): FinWfRequest => ({
    ...r, history: [{ action, user: currentUser?.username || '', userName: currentUser?.name || '', date: now(), details }, ...(r.history || [])], lastUpdated: now(),
  });

  const financeUsers = useMemo(() => USERS.filter(u => u.dept === 'Finance' || u.role === 'Super Admin'), []);
  const manager = USERS.find(u => u.username === MANAGER_USERNAME);

  const notifyUser = (msg: string, username: string, reqId: string) => addNotification({ message: msg, user: username, read: false, date: now(), requestId: reqId });
  const notifyFinance = (msg: string, reqId: string) => {
    USERS.filter(u => (u.dept === 'Finance' || u.role === 'Super Admin') && u.username !== currentUser?.username).forEach(u =>
      addNotification({ message: msg, user: u.username, read: false, date: now(), requestId: reqId })
    );
  };
  const notifyManager = (msg: string, reqId: string) => notifyUser(msg, MANAGER_USERNAME, reqId);

  const scopedReqs = useMemo(() => {
    if (dashboard === 'employee') return reqs.filter(r => r.submittedBy === currentUser?.username);
    if (dashboard === 'manager') {
      const inScope = STATUS_FILTERS.manager;
      return reqs.filter(r => inScope.includes(r.status));
    }
    return reqs;
  }, [reqs, dashboard, currentUser]);

  const filteredReqs = useMemo(() => {
    let list = scopedReqs;
    if (typeFilter) list = list.filter(r => r.type === typeFilter);
    if (statusFilter) list = list.filter(r => r.status === statusFilter);
    return list.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [scopedReqs, typeFilter, statusFilter]);

  useFinanceReport(() => financeReport('Finance Requests', filteredReqs, [
    ['Request', 'id'], ['Title', 'title'], ['Type', row => typeLabel(row.type)], ['Department', 'dept'],
    ['Requested By', 'submittedName'], ['Date', 'date'], ['Estimated', 'estimatedAmount'], ['Status', 'status'],
  ]));

  const openForm = (req?: FinWfRequest) => {
    setFormError('');
    if (req) { setEditReq(req); setForm({ ...INITIAL_REQ, ...req }); setFormAttachments(req.attachments || []); }
    else { setEditReq(null); setForm({ ...INITIAL_REQ, submittedBy: currentUser?.username || '', submittedName: currentUser?.name || '', dept: currentUser?.dept || '' }); setFormAttachments([]); }
    setShowForm(true);
  };

  // ─── Auto-assign to least-loaded finance officer ───
  const autoAssign = useCallback(() => {
    const active = reqs.filter(r => !['Completed', 'Paid', 'Rejected'].includes(r.status));
    const loadCounts = financeUsers.map(u => ({
      user: u,
      count: active.filter(r => r.assignedTo === u.username).length,
    }));
    loadCounts.sort((a, b) => a.count - b.count);
    return loadCounts[0] || null;
  }, [reqs, financeUsers]);

  // ─── Submit / Save Draft ───
  const [formError, setFormError] = useState('');
  const handleSave = (submit: boolean) => {
    setFormError('');
    if (!form.title.trim()) return setFormError('Enter a request title.');
    if (!Number.isFinite(form.estimatedAmount) || form.estimatedAmount < 0) return setFormError('Estimated amount must be zero or greater.');
    if (submit && !form.purpose.trim()) return setFormError('Explain why this request is needed.');
    if (submit && form.type !== 'other' && form.estimatedAmount <= 0) return setFormError('Enter a positive estimated amount before submitting.');
    if (!currentUser || !form.title) return;
    const id = editReq?.id || nextFacRequestNo(reqs, 'FAC-REQ');
    const autoAssigned = submit ? autoAssign() : null;
    const status = submit ? 'Assigned' : 'Draft';
    const action = submit ? 'Submitted & Assigned' : 'Draft Saved';
    const details = submit ? `Request submitted and assigned to ${autoAssigned?.user.name || 'Finance'}` : `Draft saved`;
    const req: FinWfRequest = {
      ...form, id, status, submittedBy: currentUser.username, submittedName: currentUser.name,
      dept: currentUser.dept, date: editReq?.date || now(), lastUpdated: now(),
      assignedTo: autoAssigned?.user.username || '', assignedToName: autoAssigned?.user.name || '',
      attachments: formAttachments,
      history: editReq?.history ? [{ action, user: currentUser.username, userName: currentUser.name, date: now(), details }, ...editReq.history] : [{ action, user: currentUser.username, userName: currentUser.name, date: now(), details }],
    };
    if (editReq) persist(reqs.map(r => r.id === id ? req : r));
    else persist([req, ...reqs]);
    setShowForm(false); setEditReq(null);
    if (submit) {
      if (dashboard === 'manager') setDashboardPersist('employee');
      const officerName = autoAssigned?.user.name || 'Finance team';
      notifyUser(`Request "${req.title}" submitted and routed to ${officerName}`, currentUser.username, req.id);
      if (autoAssigned) notifyUser(`New request "${req.title}" assigned to you`, autoAssigned.user.username, req.id);
      notifyFinance(`New finance request "${req.title}" from ${currentUser.name} — assigned to ${officerName}`, req.id);
      addAuditLog({ user: currentUser.username, action: 'Submit Finance Request', module: 'Finance', ip: '127.0.0.1' });
    }
  };

  const persistAndRefresh = (req: FinWfRequest, updated: FinWfRequest) => { persist(reqs.map(r => r.id === req.id ? updated : r)); setSelectedReq(updated); };

  // ─── Finance: Assign to Officer ───
  const handleAssign = (req: FinWfRequest) => {
    const officer = financeUsers.find(u => u.username === assignToOfficer);
    if (!officer) return;
    const updated = addHistory({ ...req, status: 'Assigned', assignedTo: officer.username, assignedToName: officer.name, assignedBy: currentUser?.name || '', assignedDate: now() }, 'Assigned', `Assigned to ${officer.name}`);
    persistAndRefresh(req, updated);
    notifyUser(`Your request "${req.title}" assigned to ${officer.name}`, req.submittedBy, req.id);
    notifyFinance(`Request "${req.title}" assigned to ${officer.name}`, req.id);
    if (officer.username !== currentUser?.username) notifyUser(`Request "${req.title}" assigned to you`, officer.username, req.id);
    setAssignToOfficer('');
  };

  // ─── Finance Officer: Start Review ───
  const handleStartReview = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Under Finance Review', assignedTo: currentUser?.username || '', assignedToName: currentUser?.name || '' }, 'Under Finance Review', `Review started by ${currentUser?.name}`);
    persistAndRefresh(req, updated);
  };

  // ─── Finance: Request Additional Info ───
  const handleRequestInfo = (req: FinWfRequest) => {
    if (!comment) return;
    const updated = addHistory(req, 'Additional Information Requested', comment);
    persistAndRefresh(req, updated);
    notifyUser(`Additional information requested for "${req.title}": ${comment}`, req.submittedBy, req.id);
    setComment('');
  };

  // ─── Employee: Submit Additional Info ───
  const handleSubmitInfo = (req: FinWfRequest) => {
    if (!infoResponse) return;
    const updated = addHistory(req, 'Additional Information Provided', infoResponse);
    persistAndRefresh(req, updated);
    notifyUser(`Info response submitted for "${req.title}"`, req.submittedBy, req.id);
    if (req.assignedTo) notifyUser(`${currentUser?.name} provided additional info for "${req.title}"`, req.assignedTo, req.id);
    setInfoResponse('');
  };

  // ─── Finance: Return for Correction ───
  const handleReturnForCorrection = (req: FinWfRequest) => {
    if (!comment) return;
    const updated = addHistory({ ...req, status: 'Returned for Correction', returnedForCorrectionBy: currentUser?.name || '', returnedForCorrectionDate: now(), returnedForCorrectionComment: comment }, 'Returned for Correction', comment);
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" returned for correction: ${comment}`, req.submittedBy, req.id);
    setComment('');
  };

  // ─── Employee: Resubmit after correction ───
  const handleResubmit = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Assigned', returnedForCorrectionComment: '' }, 'Resubmitted', 'Request corrected and resubmitted');
    const autoAssigned = autoAssign();
    const final = autoAssigned ? { ...updated, assignedTo: autoAssigned.user.username, assignedToName: autoAssigned.user.name, assignedBy: currentUser?.name || '', assignedDate: now() } : updated;
    persistAndRefresh(req, final);
    notifyUser(`Request "${req.title}" resubmitted successfully`, req.submittedBy, req.id);
    if (autoAssigned) notifyUser(`Corrected request "${req.title}" assigned to you`, autoAssigned.user.username, req.id);
    notifyFinance(`Request "${req.title}" has been corrected and resubmitted — assigned to ${autoAssigned?.user.name || 'Finance'}`, req.id);
  };

  // ─── Finance: Forward to Manager ───
  const handleForwardToManager = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Pending Manager Approval', financeReviewedBy: currentUser?.name || '', financeReviewDate: now() }, 'Forwarded to Manager', 'Request verified and forwarded to Manager');
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" forwarded to Manager for approval`, req.submittedBy, req.id);
    notifyManager(`Request "${req.title}" requires your approval`, req.id);
  };

  // ─── Finance: Reject ───
  const handleReject = (req: FinWfRequest) => {
    if (!comment) return;
    const updated = addHistory({ ...req, status: 'Rejected' }, 'Rejected', comment);
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" was rejected: ${comment}`, req.submittedBy, req.id);
    setComment('');
  };

  // ─── Manager: Approve ───
  const handleManagerApprove = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Approved', managerApproval: 'Approved', managerApprovedBy: currentUser?.name || '', managerApprovalDate: now(), managerComment: '' }, 'Manager Approved', 'Request approved by Manager');
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" approved by Manager`, req.submittedBy, req.id);
    notifyFinance(`Request "${req.title}" approved by Manager — proceed with LPO`, req.id);
  };

  // ─── Manager: Return by Manager ───
  const handleManagerReturn = (req: FinWfRequest) => {
    if (!comment) return;
    const updated = addHistory({ ...req, status: 'Returned by Manager', managerApproval: 'Returned', managerComment: comment, managerApprovedBy: currentUser?.name || '', managerApprovalDate: now() }, 'Returned by Manager', comment);
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" returned by Manager: ${comment}`, req.submittedBy, req.id);
    notifyFinance(`Request "${req.title}" returned by Manager: ${comment}`, req.id);
    setComment('');
  };

  // ─── Manager: Reject ───
  const handleManagerReject = (req: FinWfRequest) => {
    if (!comment) return;
    const updated = addHistory({ ...req, status: 'Rejected', managerApproval: 'Rejected', managerComment: comment, managerApprovedBy: currentUser?.name || '', managerApprovalDate: now() }, 'Manager Rejected', comment);
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" rejected by Manager: ${comment}`, req.submittedBy, req.id);
    setComment('');
  };

  // ─── Finance: Create LPO ───
  const handleCreateLpo = (req: FinWfRequest) => {
    if (req.lpoNumber) return;
    const lpoNum = nextFacRequestNo(reqs.map(r => ({ id: r.lpoNumber || '' })), 'FAC-LPO');
    const updated = addHistory({ ...req, status: 'LPO Created', lpoNumber: lpoNum, lpoCreatedBy: currentUser?.name || '', lpoCreatedDate: now() }, 'LPO Created', `LPO ${lpoNum} created`);
    persistAndRefresh(req, updated);
  };

  // ─── Finance: Upload LPO (up to 3 files) ───
  const handleUploadLpo = (req: FinWfRequest) => {
    if (!lpoFiles.length) return;
    if (lpoFiles.length > 3) { setFormError('Maximum 3 LPO files allowed.'); return; }
    const updated = addHistory({
      ...req, status: 'LPO Available for Download',
      lpoAttachment: lpoFiles.map(f => f.data).join('|'),
      lpoAttachmentName: lpoFiles.map(f => f.name).join('|'),
      lpoUploadedBy: currentUser?.name || '', lpoUploadedDate: now(),
    }, 'LPO Uploaded', `${lpoFiles.length} LPO file(s) uploaded`);
    persistAndRefresh(req, updated);
    setLpoFiles([]);
    notifyUser(`LPO for "${req.title}" is ready for download`, req.submittedBy, req.id);
  };

  // ─── Track LPO Download ───
  const handleLpoDownload = (req: FinWfRequest) => {
    if (!req.lpoDownloadedBy && req.submittedBy === currentUser?.username) {
      const updated = addHistory({ ...req, status: 'LPO Downloaded', lpoDownloadedBy: currentUser?.name || '', lpoDownloadedDate: now() }, 'LPO Downloaded', `LPO downloaded by ${currentUser?.name}`);
      persist(reqs.map(r => r.id === req.id ? updated : r));
      setSelectedReq(updated);
    }
  };

  // ─── Employee: Upload Invoice ───
  const handleUploadInvoice = (req: FinWfRequest) => {
    if (!invoiceFile) return;
    const updated = addHistory({
      ...req, status: 'Invoice Submitted',
      invoiceNumber: invoiceNumber || nextFacRequestNo(reqs.map(r => ({ id: r.invoiceNumber || '' })), 'FAC-INV'),
      invoiceAmount: invoiceAmount || req.estimatedAmount, invoiceVat,
      invoiceAttachment: invoiceFile.data || '', invoiceAttachmentName: invoiceFile.name,
      invoiceUploadedBy: currentUser?.name || '', invoiceUploadedDate: now(),
    }, 'Invoice Submitted', `Invoice "${invoiceFile.name}" uploaded, ${fc(invoiceAmount || req.estimatedAmount)}`);
    persistAndRefresh(req, updated);
    setInvoiceFile(null); setInvoiceAmount(0); setInvoiceNumber(''); setInvoiceVat(0);
    notifyFinance(`Invoice uploaded for "${req.title}" by ${currentUser?.name}`, req.id);
    notifyUser(`Invoice uploaded for "${req.title}"`, req.submittedBy, req.id);
  };

  // ─── Finance: Start Invoice Review ───
  const handleStartInvoiceReview = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Invoice Under Review' }, 'Invoice Under Review', 'Invoice review started');
    persistAndRefresh(req, updated);
  };

  // ─── Finance: Approve Invoice ───
  const handleApproveInvoice = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Invoice Approved', invoiceReviewedBy: currentUser?.name || '', invoiceReviewDate: now(), invoiceApprovedBy: currentUser?.name || '', invoiceApprovedDate: now() }, 'Invoice Approved', 'Invoice verified and approved for payment');
    persistAndRefresh(req, updated);
    notifyUser(`Invoice for "${req.title}" approved — payment will be processed`, req.submittedBy, req.id);
  };

  // ─── Finance: Return Invoice ───
  const handleReturnInvoice = (req: FinWfRequest) => {
    if (!returnComment) return;
    const updated = addHistory({ ...req, status: 'Invoice Returned', invoiceReviewedBy: currentUser?.name || '', invoiceReviewDate: now(), invoiceReturnedBy: currentUser?.name || '', invoiceReturnedDate: now(), invoiceReturnedComment: returnComment }, 'Invoice Returned', returnComment);
    persistAndRefresh(req, updated);
    notifyUser(`Invoice for "${req.title}" returned: ${returnComment}`, req.submittedBy, req.id);
    setReturnComment('');
  };

  // ─── Finance: Process Payment ───
  const handleProcessPayment = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Payment Processing' }, 'Payment Processing', 'Payment initiated');
    persistAndRefresh(req, updated);
  };

  // ─── Finance: Mark Paid ───
  const handleMarkPaid = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Payment Completed', paymentDate, paymentRef, paymentMethod, bankAccountId:paymentBank, paidBy: currentUser?.name || '' }, 'Payment Completed', `Paid ${fc(req.invoiceAmount || req.estimatedAmount)} via ${paymentMethod}, ref: ${paymentRef}`);
    persistAndRefresh(req, updated);
    notifyUser(`Payment completed for "${req.title}" — ref: ${paymentRef}`, req.submittedBy, req.id);
  };

  // ─── Finance: Complete ───
  const handleComplete = (req: FinWfRequest) => {
    const updated = addHistory({ ...req, status: 'Completed' }, 'Completed', 'Request completed');
    persistAndRefresh(req, updated);
    notifyUser(`Request "${req.title}" has been completed`, req.submittedBy, req.id);
  };

  // ─── Create Official Letter (stays in Finance, uses Admin template format) ───
  const handleCreateLetter = useCallback(async (r: FinWfRequest) => {
    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const today = new Date().toISOString().slice(0, 10);
    const fmtCur = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    /* The body is a letter document, not app UI. Every render path pipes it
       through sanitizeRichHtml, which forbids the style attribute, so inline
       ink here would be thrown away — the facts block is styled by whichever
       document stylesheet prints it. `{{LETTER_NO}}` is replaced by the
       server-issued reference so two users can never mint the same number. */
    const body = `<div>
<p>${today}</p>
<h2>Official Letter</h2>
<p><strong>Ref:</strong> {{LETTER_NO}}</p>
<p><strong>To:</strong> ${r.vendorName || r.submittedName}</p>
<p><strong>Subject:</strong> ${r.title}</p>
<p>Dear ${r.vendorName || 'Sir/Madam'},</p>
<p>We are pleased to issue this official letter in reference to the request <strong>${r.id}</strong> submitted by <strong>${r.submittedName}</strong>.</p>
<table>
<tr><td><strong>Request ID</strong></td><td>${r.id}</td></tr>
<tr><td><strong>Type</strong></td><td>${r.type}</td></tr>
<tr><td><strong>Title</strong></td><td>${r.title}</td></tr>
<tr><td><strong>Vendor</strong></td><td>${r.vendorName || '—'}</td></tr>
<tr><td><strong>Amount</strong></td><td>AED ${fmtCur(r.estimatedAmount)}</td></tr>
<tr><td><strong>Department</strong></td><td>${r.dept}</td></tr>
</table>
<p>${r.description || ''}</p>
<p>This letter serves as an official confirmation of the above request. Please process accordingly.</p>
<p>Thank you for your continued cooperation.</p>
<br/>
<div><strong>${currentUser?.name || 'Finance Department'}</strong><br/><span>${currentUser?.role || 'Finance Officer'}</span><br/><span>Finance Department</span></div>
</div>`;
    setLetterError('');
    try {
      const saved = await apiJson<{ letter: { letterNo: string; body: string } }>('/api/finance/letters', {
        method: 'POST',
        body: JSON.stringify({
          requestId: r.id,
          subject: r.title,
          recipient: r.vendorName || r.submittedName,
          body,
          date: today,
        }),
      });
      addNotification({ message: `Official letter ${saved.letter.letterNo} created from request ${r.id}`, user: currentUser?.username || '', read: false, date: now, requestId: r.id, type: 'letters' });
      setLetterResult({ request: r, letterNo: saved.letter.letterNo, body: saved.letter.body });
    } catch (e) {
      setLetterError((e as Error).message || 'The letter could not be issued.');
    }
  }, [currentUser, addNotification]);

  // ─── Stats per dashboard ───
  const stats = useMemo(() => {
    const all = reqs;
    const my = all.filter(r => r.submittedBy === currentUser?.username);
    const forManager = all.filter(r => r.status === 'Pending Manager Approval');
    const forFinance = all.filter(r => ['Submitted', 'Assigned', 'Under Finance Review', 'LPO Created', 'Invoice Submitted', 'Invoice Under Review', 'Payment Processing'].includes(r.status));
    return {
      employee: { total: my.length, pending: my.filter(r => r.status !== 'Completed' && r.status !== 'Rejected').length, completed: my.filter(r => r.status === 'Completed').length },
      finance: { newReqs: all.filter(r => r.status === 'Submitted' || r.status === 'Assigned').length, assigned: all.filter(r => r.status === 'Assigned').length, review: all.filter(r => r.status === 'Under Finance Review').length, pendingMgr: all.filter(r => r.status === 'Pending Manager Approval').length, lpoPending: all.filter(r => r.status === 'Approved').length, invoicePending: all.filter(r => r.status === 'Invoice Submitted' || r.status === 'Invoice Under Review').length, paymentPending: all.filter(r => r.status === 'Invoice Approved').length, completed: all.filter(r => r.status === 'Completed').length },
      manager: { awaiting: forManager.length, approved: all.filter(r => r.managerApproval === 'Approved').length, rejected: all.filter(r => r.managerApproval === 'Rejected').length, returned: all.filter(r => r.managerApproval === 'Returned').length },
    };
  }, [reqs, currentUser]);

  return (
    <div className="fin-stack">
      <>{storageError && <p role="alert">{storageError} <Button size="sm" onClick={()=>void refreshWorkflow()}>Refresh records</Button></p>}{letterError && <p role="alert">{letterError}</p>}<FinHead title="Finance Requests" count={filteredReqs.length}>
        <ModuleTabs tabs={DASHBOARD_TABS} active={dashboard} ariaLabel="Finance request dashboards" inline
          onChange={id => { setDashboardPersist(id as Dashboard); setSelectedReq(null); }} />
        <ActionSearch value={query} onChange={setQuery} placeholder="Search ref, title, requester, vendor, LPO or invoice…" />
        {dashboard !== 'manager' && (
          <select className="form-select pa-filter" aria-label="Filter requests by type" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
            <option value="">All Types</option>
            {REQ_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        )}
        <select className="form-select pa-filter" aria-label="Filter requests by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          {STATUS_FILTERS[dashboard].map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        {(typeFilter || statusFilter || query) && (
          <Button type="button" variant="outline-premium" size="sm" onClick={() => { setTypeFilter(''); setStatusFilter(''); setQuery(''); }}>Clear</Button>
        )}
        <Button variant="primary" size="sm" onClick={() => openForm()}>+ New Finance Request</Button>
      </FinHead></>

      {/* Employee Dashboard */}
      {dashboard === 'employee' && (
        <DashboardMetricGrid>
          <DashboardStat label="My Requests" value={stats.employee.total} />
          <DashboardStat label="In Progress" value={stats.employee.pending} warn={stats.employee.pending > 0} />
          <DashboardStat label="Completed" value={stats.employee.completed} />
        </DashboardMetricGrid>
      )}

      {/* Finance Dashboard */}
      {dashboard === 'finance' && (
        <DashboardMetricGrid>
          <DashboardStat label="New Requests" value={stats.finance.newReqs} />
          <DashboardStat label="Assigned" value={stats.finance.assigned} />
          <DashboardStat label="Under Review" value={stats.finance.review} warn={stats.finance.review > 0} />
          <DashboardStat label="LPO Pending" value={stats.finance.lpoPending} />
          <DashboardStat label="Invoice Pending" value={stats.finance.invoicePending} />
          <DashboardStat label="Pay Pending" value={stats.finance.paymentPending} />
          <DashboardStat label="Completed" value={stats.finance.completed} />
        </DashboardMetricGrid>
      )}

      {/* Manager Dashboard */}
      {dashboard === 'manager' && (
        <DashboardMetricGrid>
          <DashboardStat label="Awaiting Approval" value={stats.manager.awaiting} warn={stats.manager.awaiting > 0} />
          <DashboardStat label="Approved" value={stats.manager.approved} />
          <DashboardStat label="Rejected" value={stats.manager.rejected} />
          <DashboardStat label="Returned" value={stats.manager.returned} />
        </DashboardMetricGrid>
      )}

      <DataTable<FinWfRequest>
        title="Requests Register"
        ariaLabel="Finance requests"
        exportName={`finance-requests${dashboard}${statusFilter ? '-' + statusFilter.toLowerCase().replace(/\s+/g, '-') : ''}`}
        searchPlaceholder="Search ref, title, requester, vendor, LPO or invoice…"
        query={query}
        onQueryChange={setQuery}
        searchInToolbar={false}
        rowKey={r => r.id}
        onRowClick={r => setSelectedReq(selectedReq?.id === r.id ? null : r)}
        initialSort={{ key: 'date', dir: 'desc' }}
        stickyFirstColumn
        columns={[
          { key: 'id', label: 'Ref', width: 150 },
          { key: 'title', label: 'Title' },
          { key: 'type', label: 'Type', width: 150, value: r => typeLabel(r.type), csv: r => typeLabel(r.type) },
          {
            key: 'submittedName', label: 'Requester', width: 140,
            render: (_, r) => <>{r.submittedName}<span className="fin-sub">{r.dept}</span></>,
          },
          { key: 'vendorName', label: 'Vendor', width: 130, render: (_, r) => dash(r.vendorName) },
          { key: 'date', label: 'Date', width: 140 },
          { key: 'requiredDate', label: 'Req Date', width: 110, render: (_, r) => dash(r.requiredDate) },
          { key: 'lpoNumber', label: 'LPO #', width: 150, render: (_, r) => dash(r.lpoNumber) },
          { key: 'invoiceNumber', label: 'Invoice #', width: 150, render: (_, r) => dash(r.invoiceNumber) },
          {
            key: 'estimatedAmount', label: 'Amount', numeric: true, align: 'right', width: 120,
            render: (_, r) => r.estimatedAmount ? signedAmount(r.estimatedAmount, false) : <span className="fin-muted">—</span>,
          },
          { key: 'status', label: 'Status', width: 170, render: (_, r) => statusBadge(r.status) },
          { key: 'assignedToName', label: 'Assigned To', width: 140, render: (_, r) => dash(r.assignedToName) },
          { key: 'managerApproval', label: 'Mgr Approval', width: 130, render: (_, r) => approvalChip(r.managerApproval) },
          { key: 'lastUpdated', label: 'Updated', width: 140, hidden: true, render: (_, r) => <span className="fin-muted">{r.lastUpdated}</span> },
          {
            key: 'actions', label: 'Actions', sortable: false, width: 250,
            render: (_, r) => (
              <div className="fin-row-actions">
                <Button variant="outline-premium" size="sm" onClick={e => { e.stopPropagation(); setSelectedReq(selectedReq?.id === r.id ? null : r); }}>View</Button>
                {r.status === 'Draft' && r.submittedBy === currentUser?.username && (
                  <Button variant="outline-premium" size="sm" onClick={e => { e.stopPropagation(); openForm(r); }}>Edit</Button>
                )}
                {r.lpoAttachment && <a className="btn-sm btn-outline" href={r.lpoAttachment} download={r.lpoAttachmentName} onClick={e => { e.stopPropagation(); if (r.submittedBy === currentUser?.username) handleLpoDownload(r); }}>LPO</a>}
                {r.invoiceAttachment && <a className="btn-sm btn-outline" href={r.invoiceAttachment} download={r.invoiceAttachmentName} onClick={e => e.stopPropagation()}>Inv</a>}
                <Button variant="outline-premium" size="sm" onClick={e => { e.stopPropagation(); setShowTimeline(showTimeline === r.id ? null : r.id); }}>Timeline</Button>
              </div>
            ),
          },
        ] satisfies DataTableColumn<FinWfRequest>[]}
        rows={filteredReqs}
        totals={{ estimatedAmount: <strong>{fc(filteredReqs.reduce((sum, r) => sum + r.estimatedAmount, 0))}</strong> }}
        emptyMessage="No requests found."
      />

      {/* Timeline Drawer */}
      {showTimeline && (
        <div className="modal-overlay" onClick={() => setShowTimeline(null)}>
          <div className="form-window finance-entry-form" onClick={e => e.stopPropagation()} style={{ width: 500, maxHeight: '75vh' }}>
            <div className="form-head"><div className="form-title">Timeline — {reqs.find(r => r.id === showTimeline)?.id}</div><button className="form-close" onClick={() => setShowTimeline(null)}>✕</button></div>
            <div className="form-body">
              {(() => { const r = reqs.find(x => x.id === showTimeline); return r ? (
                <div className="fin-list">
                  {[...r.history].reverse().map((h, i) => (
                    <div key={i}>
                      <strong>{h.action}</strong>
                      <span className="fin-sub">{h.userName} — {h.date}</span>
                      {h.details && <span className="fin-sub">{h.details}</span>}
                    </div>
                  ))}
                </div>
              ) : null})()}
            </div>
          </div>
        </div>
      )}

      {/* Detail Panel */}
      {selectedReq && (
        <div className="modal-overlay" onClick={() => setSelectedReq(null)}>
          <div className="form-window finance-entry-form" onClick={e => e.stopPropagation()} style={{ width: 780, maxHeight: '95vh' }}>
            <div className="form-head"><div className="form-title">{selectedReq.id} — {selectedReq.title}</div><button className="form-close" onClick={() => setSelectedReq(null)}>✕</button></div>
            <div className="form-body">
              <div className="fin-stack">
                <div className="fin-kv">
                  <span>Type</span><strong>{typeLabel(selectedReq.type)}</strong>
                  <span>Status</span><strong>{statusBadge(selectedReq.status)}</strong>
                  <span>Priority</span><strong>{priorityTag(selectedReq.priority)}</strong>
                  <span>Requester</span><strong>{selectedReq.submittedName}</strong>
                  <span>Department</span><strong>{selectedReq.dept}</strong>
                  <span>Vendor</span><strong>{dash(selectedReq.vendorName)}</strong>
                  <span>Amount</span><strong>{signedAmount(selectedReq.estimatedAmount, false)}</strong>
                  <span>Required Date</span><strong>{dash(selectedReq.requiredDate)}</strong>
                  <span>Submitted</span><strong>{selectedReq.date}</strong>
                  <span>Finance Officer</span><strong>{dash(selectedReq.assignedToName)}</strong>
                  <span>Manager Approval</span><strong>{approvalChip(selectedReq.managerApproval)}</strong>
                  <span>Last Updated</span><strong>{selectedReq.lastUpdated}</strong>
                </div>
                {(isFinance || isManager) && <BudgetChoiceSummary choice={selectedReq.budgetChoice} amount={selectedReq.estimatedAmount} />}
                {isFinance && selectedReq.status === 'Under Finance Review' && <RequestBudgetPicker
                  key={selectedReq.id} choice={selectedReq.budgetChoice} amount={selectedReq.estimatedAmount}
                  department={selectedReq.dept} userName={currentUser?.name || currentUser?.username || ''}
                  onSave={budgetChoice => {
                    const updated = addHistory({ ...selectedReq, budgetChoice }, 'Budget Reference Selected', budgetChoice.department + ' · ' + budgetChoice.fiscalYear + ' · ' + budgetChoice.budgetId + ' (reference only)');
                    persistAndRefresh(selectedReq, updated);
                  }} />}
                {selectedReq.purpose && <div><span className="fin-sub">Purpose</span><div>{selectedReq.purpose}</div></div>}
                {selectedReq.description && <div><span className="fin-sub">Description</span><div>{selectedReq.description}</div></div>}

                {selectedReq.attachments.length > 0 && (
                  <div>
                    <span className="fin-sub">Supporting Documents</span>
                    <div className="fin-row-actions">{selectedReq.attachments.map((a, i) => <a key={i} className="btn-sm btn-outline" href={a.data} download={a.name}>{a.name}</a>)}</div>
                  </div>
                )}

                {/* Return Info */}
                {selectedReq.returnedForCorrectionComment && ['Returned for Correction','Returned by Manager'].includes(selectedReq.status) && (
                  <div className="fin-note" role="status">
                    <span><strong>Finance Requested Correction:</strong> {selectedReq.returnedForCorrectionComment}</span>
                  </div>
                )}
                {selectedReq.managerComment && (selectedReq.status === 'Returned by Manager') && (
                  <div className="fin-note" role="status">
                    <span><strong>Manager Comment:</strong> {selectedReq.managerComment}</span>
                  </div>
                )}

                {/* LPO Section */}
                <div className="fin-tile">
                  <div className="form-label">LPO</div>
                  <div className="fin-kv">
                    <span>Number</span><strong>{dash(selectedReq.lpoNumber)}</strong>
                    {selectedReq.lpoCreatedBy && <><span>Created by</span><strong>{selectedReq.lpoCreatedBy} · {selectedReq.lpoCreatedDate}</strong></>}
                  </div>
                  {selectedReq.lpoAttachment ? (
                    <div className="fin-list">
                      {(selectedReq.lpoAttachment.includes('|') ? selectedReq.lpoAttachment.split('|') : [selectedReq.lpoAttachment]).map((att, idx) => {
                        const names = selectedReq.lpoAttachmentName.split('|');
                        return (
                          <div key={idx}>
                            <a className="btn-sm btn-outline" href={att} download={names[idx] || `lpo_${idx + 1}`} onClick={() => handleLpoDownload(selectedReq)}>
                              LPO Document {selectedReq.lpoAttachment.includes('|') ? ` (${idx + 1}/${names.length})` : ''} — {names[idx] || `lpo_${idx + 1}`}
                            </a>
                            <span className="fin-sub">uploaded by {selectedReq.lpoUploadedBy} on {selectedReq.lpoUploadedDate}</span>
                          </div>
                        );
                      })}
                      {selectedReq.lpoDownloadedBy && <span className="fin-sub">Downloaded by {selectedReq.lpoDownloadedBy} on {selectedReq.lpoDownloadedDate}</span>}
                    </div>
                  ) : <span className="fin-sub">Not yet uploaded.</span>}
                  {isFinance && selectedReq.status === 'Approved' && (
                    <div className="fin-row-actions">
                      <Button variant="secondary" size="sm" onClick={() => handleCreateLpo(selectedReq)}>Create LPO</Button>
                    </div>
                  )}
                  {isFinance && selectedReq.status === 'LPO Created' && (
                    <div className="fin-stack">
                      <span className="fin-sub">Upload LPO (max 3 files, PDF/DOC/DOCX, max 5 MB each)</span>
                      <FileUpload files={lpoFiles} setFiles={setLpoFiles} />
                      <div className="fin-row-actions">
                        <Button variant="secondary" size="sm" disabled={!lpoFiles.length} onClick={() => handleUploadLpo(selectedReq)}>Upload LPO ({lpoFiles.length}/3)</Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Invoice Section */}
                <div className="fin-tile">
                  <div className="form-label">Invoice</div>
                  {selectedReq.invoiceAttachment ? (
                    <div className="fin-kv">
                      <span>Number</span><strong>{selectedReq.invoiceNumber}</strong>
                      <span>Amount</span><strong>{signedAmount(selectedReq.invoiceAmount, false)}</strong>
                      {selectedReq.invoiceVat ? <><span>VAT</span><strong>{fc(selectedReq.invoiceVat)}</strong></> : null}
                      <span>Doc</span><strong><a className="btn-sm btn-outline" href={selectedReq.invoiceAttachment} download={selectedReq.invoiceAttachmentName}>{selectedReq.invoiceAttachmentName}</a></strong>
                      <span>Uploaded by</span><strong>{selectedReq.invoiceUploadedBy} · {selectedReq.invoiceUploadedDate}</strong>
                    </div>
                  ) : <span className="fin-sub">No invoice uploaded yet.</span>}
                  {selectedReq.invoiceReturnedComment && (
                    <div className="fin-note" role="status">
                      <span><strong>Finance Comment:</strong> {selectedReq.invoiceReturnedComment}</span>
                    </div>
                  )}

                  {/* Employee: Upload invoice */}
                  {isRequester(selectedReq) && !selectedReq.invoiceAttachment && (
                    ['LPO Uploaded', 'LPO Available for Download', 'LPO Downloaded', 'Returned for Correction', 'Invoice Returned', 'Returned by Manager'].includes(selectedReq.status)
                  ) && (
                    <div className="fin-stack">
                      <div className="fin-note" role="status">
                        <span>Upload the supplier invoice (number, amount, VAT, document).</span>
                      </div>
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label">Invoice No</label>
                          <input className="form-input" placeholder="INV-001" value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Amount (AED)</label>
                          <input className="form-input" type="number" value={invoiceAmount || ''} onChange={e => setInvoiceAmount(Number(e.target.value))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">VAT (AED)</label>
                          <input className="form-input" type="number" value={invoiceVat || ''} onChange={e => setInvoiceVat(Number(e.target.value))} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Document</label>
                          <input type="file" className="form-input" accept=".pdf,.jpg,.png" onChange={e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) { setFormError('Max 5 MB per file.'); return; } const reader = new FileReader(); reader.onload = () => setInvoiceFile({ name: f.name, size: f.size, type: f.type, data: reader.result as string }); reader.readAsDataURL(f); }} />
                        </div>
                      </div>
                      {invoiceFile && <span className="fin-sub">File: {invoiceFile.name}</span>}
                      <div className="fin-row-actions">
                        <Button variant="secondary" size="sm" disabled={!invoiceFile} onClick={() => handleUploadInvoice(selectedReq)}>Submit Invoice</Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Payment Section */}
                <div className="fin-tile">
                  <div className="form-label">Payment</div>
                  {selectedReq.paymentRef ? (
                    <div className="fin-kv">
                      <span>Date</span><strong>{selectedReq.paymentDate}</strong>
                      <span>Ref</span><strong>{selectedReq.paymentRef}</strong>
                      <span>Method</span><strong>{selectedReq.paymentMethod}</strong>
                      <span>By</span><strong>{selectedReq.paidBy}</strong>
                    </div>
                  ) : <span className="fin-sub">Not yet processed.</span>}
                  {isFinance && selectedReq.status === 'Invoice Approved' && (
                    <div className="fin-row-actions">
                      <Button variant="secondary" size="sm" onClick={() => handleProcessPayment(selectedReq)}>Process Payment</Button>
                    </div>
                  )}
                  {isFinance && selectedReq.status === 'Payment Processing' && (
                    <div className="fin-stack">
                      <div className="form-row">
                        <div className="form-group">
                          <label className="form-label">Payment Date</label>
                          {paymentMethod !== 'Cash' && <div className="form-group"><label className="form-label">Payment bank account</label><select className="form-select" value={paymentBank} onChange={e=>setPaymentBank(e.target.value)}><option value="">Select bank</option>{bankOptions.filter(b=>b.glAccountId&&Number(b.isActive)===1).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
                          <input type="date" className="form-input" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Ref Number</label>
                          <input className="form-input" placeholder="Ref Number" value={paymentRef} onChange={e => setPaymentRef(e.target.value)} />
                        </div>
                        <div className="form-group">
                          <label className="form-label">Method</label>
                          <select className="form-select" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                            <option value="Bank Transfer">Bank Transfer</option>
                            <option value="Cheque">Cheque</option>
                            <option value="Cash">Cash</option>
                            <option value="Credit Card">Credit Card</option>
                          </select>
                        </div>
                      </div>
                      <div className="fin-row-actions">
                        <Button variant="primary" size="sm" disabled={!paymentRef || (paymentMethod !== 'Cash' && !paymentBank)} onClick={() => handleMarkPaid(selectedReq)}>Mark Paid</Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Workflow Actions */}
                <div className="fin-stack">
                  {/* Finance: Assign to officer */}
                  {isFinance && selectedReq.status === 'Submitted' && (
                    <>
                      <div className="form-row">
                        <div className="form-group">
                          <select className="form-select" value={assignToOfficer} onChange={e => setAssignToOfficer(e.target.value)}>
                            <option value="">— Assign to Officer —</option>
                            {financeUsers.filter(u => u.username !== currentUser?.username).map(u => <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>)}
                          </select>
                        </div>
                        <div className="form-group">
                          <input className="form-input" placeholder="Rejection reason" value={comment} onChange={e => setComment(e.target.value)} />
                        </div>
                      </div>
                      <div className="fin-row-actions">
                        <Button variant="secondary" size="sm" disabled={!assignToOfficer} onClick={() => handleAssign(selectedReq)}>Assign</Button>
                        <Button variant="outline-premium" size="sm" onClick={() => { setAssignToOfficer(currentUser?.username || ''); handleAssign(selectedReq); }}>Assign to Me</Button>
                        <Button variant="danger" size="sm" disabled={!comment} onClick={() => handleReject(selectedReq)}>Reject</Button>
                      </div>
                    </>
                  )}

                  {/* Finance: Review actions */}
                  {isFinance && selectedReq.status === 'Assigned' && selectedReq.assignedTo === currentUser?.username && (
                    <div className="fin-row-actions">
                      <Button variant="secondary" size="sm" onClick={() => handleStartReview(selectedReq)}>Start Review</Button>
                    </div>
                  )}
                  {isFinance && selectedReq.status === 'Under Finance Review' && (
                    <>
                      <input className="form-input" placeholder="Request additional info" value={comment} onChange={e => setComment(e.target.value)} />
                      <div className="fin-row-actions">
                        <Button variant="secondary" size="sm" onClick={() => handleForwardToManager(selectedReq)}>Forward to Manager</Button>
                        <Button variant="secondary" size="sm" disabled={!comment} onClick={() => handleRequestInfo(selectedReq)}>Request Info</Button>
                        <Button variant="secondary" size="sm" disabled={!comment} onClick={() => handleReturnForCorrection(selectedReq)}>Return for Correction</Button>
                        <Button variant="danger" size="sm" disabled={!comment} onClick={() => handleReject(selectedReq)}>Reject</Button>
                      </div>
                    </>
                  )}

                  {/* Employee: respond to additional info request */}
                  {selectedReq.submittedBy === currentUser?.username && selectedReq.status === 'Under Finance Review' && (
                    <>
                      <input className="form-input" placeholder="Add additional information..." value={infoResponse} onChange={e => setInfoResponse(e.target.value)} />
                      <div className="fin-row-actions">
                        <Button variant="secondary" size="sm" disabled={!infoResponse} onClick={() => handleSubmitInfo(selectedReq)}>Submit Info</Button>
                      </div>
                    </>
                  )}

                  {/* Employee: Resubmit after correction */}
                  {selectedReq.submittedBy === currentUser?.username && selectedReq.status === 'Returned for Correction' && (
                    <div className="fin-row-actions">
                      <Button variant="secondary" size="sm" onClick={() => { openForm(selectedReq); }}>Edit & Resubmit</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleResubmit(selectedReq)}>Resubmit (no changes)</Button>
                    </div>
                  )}

                  {/* Manager: Approve / Return / Reject */}
                  {isManager && selectedReq.status === 'Pending Manager Approval' && (
                    <>
                      <input className="form-input" placeholder="Comment" value={comment} onChange={e => setComment(e.target.value)} />
                      <div className="fin-row-actions">
                        <Button variant="primary" size="sm" onClick={() => handleManagerApprove(selectedReq)}>Approve</Button>
                        <Button variant="secondary" size="sm" disabled={!comment} onClick={() => handleManagerReturn(selectedReq)}>Return for Changes</Button>
                        <Button variant="danger" size="sm" disabled={!comment} onClick={() => handleManagerReject(selectedReq)}>Reject</Button>
                      </div>
                    </>
                  )}
                  {(isFinance || selectedReq.submittedBy === currentUser?.username) && selectedReq.status !== 'Draft' && (
                    <div className="fin-row-actions">
                      <Button variant="secondary" size="sm" onClick={() => handleCreateLetter(selectedReq)}>Create Official Letter</Button>
                    </div>
                  )}

                  {/* Finance: Invoice verification */}
                  {isFinance && selectedReq.status === 'Invoice Submitted' && (
                    <div className="fin-row-actions">
                      <Button variant="secondary" size="sm" onClick={() => handleStartInvoiceReview(selectedReq)}>Start Invoice Review</Button>
                    </div>
                  )}
                  {isFinance && selectedReq.status === 'Invoice Under Review' && (
                    <>
                      <input className="form-input" placeholder="Return reason" value={returnComment} onChange={e => setReturnComment(e.target.value)} />
                      <div className="fin-row-actions">
                        <Button variant="primary" size="sm" onClick={() => handleApproveInvoice(selectedReq)}>Approve Invoice</Button>
                        <Button variant="secondary" size="sm" disabled={!returnComment} onClick={() => handleReturnInvoice(selectedReq)}>Return Invoice</Button>
                      </div>
                    </>
                  )}

                  {/* Finance: Complete */}
                  {isFinance && selectedReq.status === 'Payment Completed' && (
                    <div className="fin-row-actions">
                      <Button variant="primary" size="sm" onClick={() => handleComplete(selectedReq)}>Complete Request</Button>
                    </div>
                  )}
                </div>

                {/* Audit Trail */}
                <div>
                  <div className="form-label">Audit Trail</div>
                  <div className="fin-list">
                    {selectedReq.history.map((h, i) => (
                      <div key={i}>
                        <strong>{h.action}</strong>
                        <span className="fin-sub">{h.userName} — {h.date}</span>
                        {h.details && <span className="fin-sub">{h.details}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="form-actions"><Button variant="outline-premium" size="sm" onClick={() => setSelectedReq(null)}>Close</Button></div>
            </div>
          </div>
        </div>
      )}

      {/* New/Edit Form */}
      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window finance-entry-form" onClick={e => e.stopPropagation()} style={{ width: 600 }}>
            <div className="form-head"><div className="form-title">{editReq ? `Edit ${editReq.id}` : 'New Finance Request'}</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Request Type *</label>
                  <select className="form-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as ReqType }))}>
                    {REQ_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value }))}>
                    <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Title *</label>
                <input className="form-input" placeholder="Request title" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Purpose *</label>
                <input className="form-input" placeholder="Why is this request needed?" value={form.purpose} onChange={e => setForm(f => ({ ...f, purpose: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={2} placeholder="Describe your request..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Vendor Name</label>
                  <select className="form-select" value={form.vendorName} onChange={e => setForm(f => ({ ...f, vendorName: e.target.value }))}>
                    <option value="">— Select Vendor —</option>
                    {SUPPLIERS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Required Date</label>
                  <input className="form-input" type="date" value={form.requiredDate} onChange={e => setForm(f => ({ ...f, requiredDate: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Estimated Amount (AED)</label>
                <input className="form-input" type="number" placeholder="0" value={form.estimatedAmount || ''} onChange={e => setForm(f => ({ ...f, estimatedAmount: Number(e.target.value) }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Supporting Documents</label>
                <FileUpload files={formAttachments} setFiles={setFormAttachments} />
              </div>
              <div className="form-actions">
                {formError && <p className="finance-form-message" role="alert">{formError}</p>}<Button variant="secondary" onClick={() => { setShowForm(false); setFormError(''); }}>Cancel</Button>
                {(!editReq || editReq.status === 'Draft') && (
                  <Button variant="outline-premium" size="sm" disabled={!form.title} onClick={() => handleSave(false)}>Save Draft</Button>
                )}
                <Button variant="primary" disabled={!form.title.trim()} onClick={() => handleSave(true)}>Submit Request</Button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Letter preview modal */}
      {letterResult && (() => {
        const { request: r, letterNo, body } = letterResult;
        return <div className="modal-overlay" onClick={() => setLetterResult(null)}>
          <div className="form-window finance-entry-form" style={{ width: 800 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">Letter Saved — {letterNo}</div>
              <div className="fin-actions">
                <Button type="button" variant="outline-premium" size="sm" onClick={() => {
                  const h = sanitizeRichHtml(body || '');
                  const win = window.open('', '_blank');
                  if (!win) return;
                  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Official Letter - ${r.id}</title>
                  <style>body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.6;padding:40px;color:#222}
                  table{border-collapse:collapse;width:100%;font-size:11pt}td{border:1px solid #ccc;padding:6px 10px}
                  </style></head><body>${h}</body></html>`);
                  setTimeout(() => win.print(), 300);
                }}>Print</Button>
                <button className="form-close" onClick={() => setLetterResult(null)}>✕</button>
              </div>
            </div>
            <div className="form-body" style={{ fontFamily: "'Times New Roman',serif" }}>
              {letterNo} was filed against request {r.id}. You can find it in <strong>Administration → Outgoing Letters</strong> to edit, sign, or submit for approval.
              <hr />
              <div dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(body || '') }} />
            </div>
          </div>
        </div>;
      })()}
    </div>
  );
}
