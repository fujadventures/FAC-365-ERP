'use client';

import { useState, useMemo, useRef, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { SUPPLIERS } from '@/data/finance';
import { USERS } from '@/data/users';
import { sanitizeRichHtml } from '@/lib/crypto';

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
  paymentDate: string; paymentRef: string; paymentMethod: string; paidBy: string;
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
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 9 }}>{s}</span>;
};

const typeLabel = (t: ReqType) => REQ_TYPES.find(r => r.id === t)?.label || t;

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
  const isManager = currentUser?.username === MANAGER_USERNAME || currentUser?.role === 'Super Admin';
  const isRequester = (r: FinWfRequest) => r.submittedBy === currentUser?.username;

  const [reqs, setReqs] = useState<FinWfRequest[]>(load);
  const defaultDash = (): 'employee' | 'finance' | 'manager' => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('finwf_dashboard') : null;
    if (saved === 'finance' || saved === 'manager' || saved === 'employee') return saved;
    if (currentUser?.username === MANAGER_USERNAME || currentUser?.role === 'Super Admin') return 'manager';
    if (currentUser?.dept === 'Finance') return 'finance';
    return 'employee';
  };
  const [dashboard, setDashboard] = useState<'employee' | 'finance' | 'manager'>(defaultDash);
  const setDashboardPersist = (d: 'employee' | 'finance' | 'manager') => { setDashboard(d); try { localStorage.setItem('finwf_dashboard', d); } catch {} };
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selectedReq, setSelectedReq] = useState<FinWfRequest | null>(null);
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
  const reqIdCounterRef = useRef(0);
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [assignToOfficer, setAssignToOfficer] = useState('');
  const [infoResponse, setInfoResponse] = useState('');
  const [letterResult, setLetterResult] = useState<FinWfRequest | null>(null);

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

  const filteredReqs = useMemo(() => {
    let list = reqs;
    if (dashboard === 'employee') list = list.filter(r => r.submittedBy === currentUser?.username);
    else if (dashboard === 'manager') list = list.filter(r => r.status === 'Pending Manager Approval' || r.status === 'Approved' || r.status === 'Rejected' || r.status === 'Returned by Manager');
    if (search) { const s = search.toLowerCase(); list = list.filter(r => r.id.toLowerCase().includes(s) || r.title.toLowerCase().includes(s) || r.submittedName.toLowerCase().includes(s) || r.vendorName.toLowerCase().includes(s) || r.lpoNumber.toLowerCase().includes(s) || r.invoiceNumber.toLowerCase().includes(s)); }
    if (typeFilter) list = list.filter(r => r.type === typeFilter);
    if (statusFilter) list = list.filter(r => r.status === statusFilter);
    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [reqs, dashboard, search, typeFilter, statusFilter, currentUser]);

  const openForm = (req?: FinWfRequest) => {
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
  const handleSave = (submit: boolean) => {
    if (!currentUser || !form.title) return;
    const id = editReq?.id || `FINWF-${Date.now()}-${++reqIdCounterRef.current}`;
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
    const lpoNum = `LPO-${Date.now()}-${++reqIdCounterRef.current}`;
    const updated = addHistory({ ...req, status: 'LPO Created', lpoNumber: lpoNum, lpoCreatedBy: currentUser?.name || '', lpoCreatedDate: now() }, 'LPO Created', `LPO ${lpoNum} created`);
    persistAndRefresh(req, updated);
  };

  // ─── Finance: Upload LPO (up to 3 files) ───
  const handleUploadLpo = (req: FinWfRequest) => {
    if (!lpoFiles.length) return;
    if (lpoFiles.length > 3) { alert('Maximum 3 LPO files allowed.'); return; }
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
      invoiceNumber: invoiceNumber || `INV-${Date.now()}-${++reqIdCounterRef.current}`,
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
    const updated = addHistory({ ...req, status: 'Payment Completed', paymentDate, paymentRef, paymentMethod, paidBy: currentUser?.name || '' }, 'Payment Completed', `Paid ${fc(req.invoiceAmount || req.estimatedAmount)} via ${paymentMethod}, ref: ${paymentRef}`);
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
  const handleCreateLetter = useCallback((r: FinWfRequest) => {
    const uid = () => `LTR-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
    const seq = (() => { try { const s = parseInt(localStorage.getItem('out_letter_seq') || '100'); localStorage.setItem('out_letter_seq', String(s+1)); return s+1; } catch { return 100; } })();
    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const today = new Date().toISOString().slice(0, 10);
    const fmtCur = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const body = `<div style="font-family:'Times New Roman',serif;font-size:12pt;line-height:1.6;padding:20px">
<p style="text-align:right;font-size:11px;color:#666">${today}</p>
<h2 style="color:#005172;border-bottom:2px solid #005172;padding-bottom:8px">Official Letter</h2>
<p><strong>Ref:</strong> ${r.id}</p>
<p><strong>To:</strong> ${r.vendorName || r.submittedName}</p>
<p><strong>Subject:</strong> ${r.title}</p>
<p>Dear ${r.vendorName || 'Sir/Madam'},</p>
<p>We are pleased to issue this official letter in reference to the request <strong>${r.id}</strong> submitted by <strong>${r.submittedName}</strong>.</p>
<table style="width:100%;border-collapse:collapse;margin:12px 0;font-size:11pt">
<tr><td style="border:1px solid #ccc;padding:6px 10px;font-weight:700;width:140">Request ID</td><td style="border:1px solid #ccc;padding:6px 10px">${r.id}</td></tr>
<tr><td style="border:1px solid #ccc;padding:6px 10px;font-weight:700">Type</td><td style="border:1px solid #ccc;padding:6px 10px">${r.type}</td></tr>
<tr><td style="border:1px solid #ccc;padding:6px 10px;font-weight:700">Title</td><td style="border:1px solid #ccc;padding:6px 10px">${r.title}</td></tr>
<tr><td style="border:1px solid #ccc;padding:6px 10px;font-weight:700">Vendor</td><td style="border:1px solid #ccc;padding:6px 10px">${r.vendorName || '—'}</td></tr>
<tr><td style="border:1px solid #ccc;padding:6px 10px;font-weight:700">Amount</td><td style="border:1px solid #ccc;padding:6px 10px">AED ${fmtCur(r.estimatedAmount)}</td></tr>
<tr><td style="border:1px solid #ccc;padding:6px 10px;font-weight:700">Department</td><td style="border:1px solid #ccc;padding:6px 10px">${r.dept}</td></tr>
</table>
<p>${r.description || ''}</p>
<p>This letter serves as an official confirmation of the above request. Please process accordingly.</p>
<p>Thank you for your continued cooperation.</p>
<br/>
<div style="margin-top:30px"><strong>${currentUser?.name || 'Finance Department'}</strong><br/><span style="font-size:11px;color:#666">${currentUser?.role || 'Finance Officer'}</span><br/><span style="font-size:11px;color:#666">Finance Department</span></div>
</div>`;
    const letter = {
      id: uid(), letterNo: `OUT/${new Date().getFullYear()}/${String(seq).padStart(3,'0')}`, date: today,
      subject: r.title, type: 'Internal', recipient: r.vendorName || r.submittedName,
      description: r.description, priority: 'Medium', status: 'Draft',
      createdBy: currentUser?.username || '', createdByName: currentUser?.name || '',
      attachments: [], comments: [], direction: 'Outgoing',
      body, signatures: [], qrData: '', auditTrail: [],
      tags: ['OUTGOING'], cc: [], bcc: [],
    };
    try {
      const existing = JSON.parse(localStorage.getItem('out_letters') || '[]');
      existing.unshift(letter);
      localStorage.setItem('out_letters', JSON.stringify(existing));
      addNotification({ message: `Official letter "${r.title}" created from request ${r.id}`, user: currentUser?.username || '', read: false, date: now, requestId: r.id, type: 'letters' });
      setLetterResult(r);
    } catch (e) { alert('Failed to save letter'); }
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
    <div>
      {/* Dashboard Tabs */}
      <div className="tab-bar" style={{ display: 'flex', gap: 0, marginBottom: 12 }}>
        {(['employee', 'finance', 'manager'] as const).map(d => (
          <button key={d} className={`tab ${dashboard === d ? 'active' : ''}`} onClick={() => { setDashboardPersist(d); setSelectedReq(null); }}
            style={{ padding: '8px 20px', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em' }}>
            {d === 'employee' ? 'Employee Dashboard' : d === 'finance' ? 'Finance Dashboard' : 'Manager Dashboard'}
          </button>
        ))}
      </div>

      {/* Employee Dashboard */}
      {dashboard === 'employee' && (
        <>
          <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
            <div className="stat-card" style={{ flex: 1, minWidth: 100 }}><div className="stat-value">{stats.employee.total}</div><div className="stat-label">My Requests</div></div>
            <div className="stat-card" style={{ flex: 1, minWidth: 100 }}><div className="stat-value" style={{ color: '#D97706' }}>{stats.employee.pending}</div><div className="stat-label">In Progress</div></div>
            <div className="stat-card" style={{ flex: 1, minWidth: 100 }}><div className="stat-value" style={{ color: '#16A34A' }}>{stats.employee.completed}</div><div className="stat-label">Completed</div></div>
            <button className="btn btn-primary" style={{ alignSelf: 'flex-end', marginLeft: 'auto' }} onClick={() => openForm()}>+ New Request</button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <input className="form-input" style={{ width: 220, padding: '6px 10px', fontSize: 12 }} placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
            <select className="form-select" style={{ width: 150, padding: '6px 10px', fontSize: 12 }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
              <option value="">All Types</option>
              {REQ_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <select className="form-select" style={{ width: 150, padding: '6px 10px', fontSize: 12 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              {['Draft','Submitted','Assigned','Under Finance Review','Returned for Correction','Pending Manager Approval','Approved','Rejected','Returned by Manager','LPO Created','LPO Uploaded','LPO Available for Download','LPO Downloaded','Invoice Submitted','Invoice Under Review','Invoice Returned','Invoice Approved','Payment Processing','Payment Completed','Completed'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </>
      )}

      {/* Finance Dashboard */}
      {dashboard === 'finance' && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 8, marginBottom: 12 }}>
            <div className="stat-card" style={{ borderTop: '3px solid #2563EB' }}><div className="stat-value" style={{ color: '#2563EB' }}>{stats.finance.newReqs}</div><div className="stat-label">New Requests</div></div>
            <div className="stat-card" style={{ borderTop: '3px solid #7C3AED' }}><div className="stat-value" style={{ color: '#7C3AED' }}>{stats.finance.assigned}</div><div className="stat-label">Assigned</div></div>
            <div className="stat-card" style={{ borderTop: '3px solid #D97706' }}><div className="stat-value" style={{ color: '#D97706' }}>{stats.finance.review}</div><div className="stat-label">Under Review</div></div>
            <div className="stat-card" style={{ borderTop: '3px solid #C46A35' }}><div className="stat-value" style={{ color: '#C46A35' }}>{stats.finance.lpoPending}</div><div className="stat-label">LPO Pending</div></div>
            <div className="stat-card" style={{ borderTop: '3px solid #0891B2' }}><div className="stat-value" style={{ color: '#0891B2' }}>{stats.finance.invoicePending}</div><div className="stat-label">Invoice Pending</div></div>
            <div className="stat-card" style={{ borderTop: '3px solid #059669' }}><div className="stat-value" style={{ color: '#059669' }}>{stats.finance.paymentPending}</div><div className="stat-label">Pay Pending</div></div>
            <div className="stat-card" style={{ borderTop: '3px solid #16A34A' }}><div className="stat-value" style={{ color: '#16A34A' }}>{stats.finance.completed}</div><div className="stat-label">Completed</div></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="form-input" style={{ width: 220, padding: '6px 10px', fontSize: 12 }} placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
            <select className="form-select" style={{ width: 150, padding: '6px 10px', fontSize: 12 }} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
              <option value="">All Types</option>
              {REQ_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
            <select className="form-select" style={{ width: 170, padding: '6px 10px', fontSize: 12 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              {['Submitted','Assigned','Under Finance Review','Returned for Correction','Pending Manager Approval','Approved','Returned by Manager','LPO Created','LPO Available for Download','Invoice Submitted','Invoice Under Review','Invoice Returned','Invoice Approved','Payment Processing','Payment Completed','Completed','Rejected'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Manager Dashboard */}
      {dashboard === 'manager' && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
            <div className="stat-card" style={{ flex: 1, minWidth: 100, borderTop: '3px solid #D97706' }}><div className="stat-value" style={{ color: '#D97706' }}>{stats.manager.awaiting}</div><div className="stat-label">Awaiting Approval</div></div>
            <div className="stat-card" style={{ flex: 1, minWidth: 100, borderTop: '3px solid #16A34A' }}><div className="stat-value" style={{ color: '#16A34A' }}>{stats.manager.approved}</div><div className="stat-label">Approved</div></div>
            <div className="stat-card" style={{ flex: 1, minWidth: 100, borderTop: '3px solid #A32A22' }}><div className="stat-value" style={{ color: '#A32A22' }}>{stats.manager.rejected}</div><div className="stat-label">Rejected</div></div>
            <div className="stat-card" style={{ flex: 1, minWidth: 100, borderTop: '3px solid #C46A35' }}><div className="stat-value" style={{ color: '#C46A35' }}>{stats.manager.returned}</div><div className="stat-label">Returned</div></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="form-input" style={{ width: 220, padding: '6px 10px', fontSize: 12 }} placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} />
            <select className="form-select" style={{ width: 150, padding: '6px 10px', fontSize: 12 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
              <option value="">All Status</option>
              {['Pending Manager Approval','Approved','Rejected','Returned by Manager'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      )}

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 380px)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#1e293b', color: '#fff' }}>
                {['ID','Type','Title','Requester','Dept','Vendor','Date','Req Date','LPO #','LPO Doc','Invoice #','Amount','Status','Assigned To','Mgr Approval','Updated','Actions'].map(h => (
                  <th key={h} style={{ padding: '10px 8px', fontWeight: 600, fontSize: 10, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: h === 'Amount' ? 'right' : 'left' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredReqs.length === 0 && (
                <tr><td colSpan={17} style={{ textAlign: 'center', padding: 40, color: '#9CA3AF', fontSize: 13 }}>No requests found.</td></tr>
              )}
              {filteredReqs.map((req, i) => (
                <tr key={req.id}
                  style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background 0.1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f0f7ff'}
                  onMouseLeave={e => e.currentTarget.style.background = i % 2 === 0 ? '#fff' : '#f8fafc'}
                  onClick={() => setSelectedReq(selectedReq?.id === req.id ? null : req)}>
                  <td style={{ padding: '8px 8px', fontWeight: 700, color: '#005172', fontSize: 9, fontFamily: 'monospace' }}>{req.id}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9 }}>{typeLabel(req.type)}</td>
                  <td style={{ padding: '8px 8px', fontSize: 10, fontWeight: 500, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{req.title}</td>
                  <td style={{ padding: '8px 8px', fontSize: 10 }}>{req.submittedName}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9, color: '#6B7280' }}>{req.dept}</td>
                  <td style={{ padding: '8px 8px' }}>{req.vendorName ? <span style={{ background: '#FEF3C7', color: '#92400E', padding: '2px 6px', borderRadius: 4, fontWeight: 600, fontSize: 9 }}>{req.vendorName}</span> : <span style={{ color: '#9CA3AF', fontSize: 9 }}>—</span>}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9, color: '#9CA3AF', fontFamily: 'monospace' }}>{req.date}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9, color: '#9CA3AF', fontFamily: 'monospace' }}>{req.requiredDate || '—'}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9, fontFamily: 'monospace', fontWeight: 600 }}>{req.lpoNumber || '—'}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9 }}>
                    {req.lpoAttachment ? <a href={req.lpoAttachment} download={req.lpoAttachmentName} onClick={e => e.stopPropagation()} style={{ color: '#005172', fontWeight: 600 }}>DL</a> : <span style={{ color: '#9CA3AF' }}>—</span>}
                  </td>
                  <td style={{ padding: '8px 8px', fontSize: 9, fontFamily: 'monospace' }}>{req.invoiceNumber || '—'}</td>
                  <td style={{ padding: '8px 8px', fontSize: 10, fontWeight: 600, fontFamily: 'monospace', textAlign: 'right' }}>{req.estimatedAmount ? fc(req.estimatedAmount) : <span style={{ color: '#9CA3AF' }}>—</span>}</td>
                  <td style={{ padding: '8px 8px', textAlign: 'center' }}>{statusBadge(req.status)}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9, color: '#6B7280' }}>{req.assignedToName || '—'}</td>
                  <td style={{ padding: '8px 8px', fontSize: 9, fontWeight: 600, color: req.managerApproval === 'Approved' ? '#16A34A' : req.managerApproval === 'Rejected' ? '#A32A22' : req.managerApproval === 'Returned' ? '#C46A35' : '#9CA3AF' }}>{req.managerApproval || '—'}</td>
                  <td style={{ padding: '8px 8px', fontSize: 8, color: '#9CA3AF', fontFamily: 'monospace' }}>{req.lastUpdated}</td>
                  <td style={{ padding: '8px 8px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <button className="btn btn-sm btn-ghost" onClick={e => { e.stopPropagation(); setSelectedReq(selectedReq?.id === req.id ? null : req); }} style={{ fontSize: 8, padding: '2px 5px' }}>View</button>
                      {req.status === 'Draft' && req.submittedBy === currentUser?.username && (
                        <button className="btn btn-sm btn-ghost" onClick={e => { e.stopPropagation(); openForm(req); }} style={{ fontSize: 8, padding: '2px 5px' }}>Edit</button>
                      )}
                      {req.lpoAttachment && <a href={req.lpoAttachment} download={req.lpoAttachmentName} onClick={e => { e.stopPropagation(); if (req.submittedBy === currentUser?.username) handleLpoDownload(req); }}><button className="btn btn-sm btn-ghost" style={{ fontSize: 8, padding: '2px 5px' }}>LPO</button></a>}
                      {req.invoiceAttachment && <a href={req.invoiceAttachment} download={req.invoiceAttachmentName} onClick={e => e.stopPropagation()}><button className="btn btn-sm btn-ghost" style={{ fontSize: 8, padding: '2px 5px' }}>Inv</button></a>}
                      <button className="btn btn-sm btn-ghost" onClick={e => { e.stopPropagation(); setShowTimeline(showTimeline === req.id ? null : req.id); }} style={{ fontSize: 8, padding: '2px 5px' }}>Timeline</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Timeline Drawer */}
      {showTimeline && (
        <div className="modal-overlay" onClick={() => setShowTimeline(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 500, maxHeight: '75vh' }}>
            <div className="form-head"><div className="form-title">Timeline — {reqs.find(r => r.id === showTimeline)?.id}</div><button className="form-close" onClick={() => setShowTimeline(null)}>✕</button></div>
            <div className="form-body">
              {(() => { const r = reqs.find(x => x.id === showTimeline); return r ? (
                <div style={{ maxHeight: 400, overflowY: 'auto', padding: '8px 0' }}>
                  {[...r.history].reverse().map((h, i) => (
                    <div key={i} style={{ display: 'flex', gap: 10, padding: '6px 12px', position: 'relative' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 20 }}>
                        <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#005172', flexShrink: 0 }} />
                        {i < r.history.length - 1 && <div style={{ width: 1, flex: 1, background: 'var(--border)', marginTop: 2 }} />}
                      </div>
                      <div style={{ flex: 1, fontSize: 12 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text)' }}>{h.action}</div>
                        <div style={{ color: 'var(--text-sub)' }}>{h.userName} — {h.date}</div>
                        {h.details && <div style={{ color: 'var(--text-sub)', fontStyle: 'italic', marginTop: 2 }}>{h.details}</div>}
                      </div>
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
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 780, maxHeight: '95vh' }}>
            <div className="form-head"><div className="form-title">{selectedReq.id} — {selectedReq.title}</div><button className="form-close" onClick={() => setSelectedReq(null)}>✕</button></div>
            <div className="form-body" style={{ maxHeight: 'calc(95vh - 60px)', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 16, fontSize: 12 }}>
                <div><strong>Type:</strong> {typeLabel(selectedReq.type)}</div>
                <div><strong>Status:</strong> {statusBadge(selectedReq.status)}</div>
                <div><strong>Priority:</strong> {selectedReq.priority}</div>
                <div><strong>Requester:</strong> {selectedReq.submittedName}</div>
                <div><strong>Department:</strong> {selectedReq.dept}</div>
                <div><strong>Vendor:</strong> {selectedReq.vendorName || '—'}</div>
                <div><strong>Amount:</strong> {fc(selectedReq.estimatedAmount)}</div>
                <div><strong>Required Date:</strong> {selectedReq.requiredDate || '—'}</div>
                <div><strong>Submitted:</strong> {selectedReq.date}</div>
                <div><strong>Finance Officer:</strong> {selectedReq.assignedToName || '—'}</div>
                <div><strong>Manager Approval:</strong> <span style={{ fontWeight: 600, color: selectedReq.managerApproval === 'Approved' ? '#16A34A' : selectedReq.managerApproval === 'Rejected' ? '#A32A22' : selectedReq.managerApproval === 'Returned' ? '#C46A35' : '#9CA3AF' }}>{selectedReq.managerApproval}</span></div>
                <div><strong>Last Updated:</strong> {selectedReq.lastUpdated}</div>
              </div>
              {selectedReq.purpose && <div style={{ fontSize: 12, marginBottom: 12, padding: '8px 12px', background: 'var(--row-hover)', borderRadius: 6 }}><strong>Purpose:</strong> {selectedReq.purpose}</div>}
              {selectedReq.description && <div style={{ fontSize: 12, marginBottom: 12, padding: '8px 12px', background: 'var(--row-hover)', borderRadius: 6 }}><strong>Description:</strong> {selectedReq.description}</div>}

              {selectedReq.attachments.length > 0 && (
                <div style={{ marginBottom: 12 }}><div style={{ fontSize: 11, fontWeight: 600, marginBottom: 4 }}>Supporting Documents</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{selectedReq.attachments.map((a, i) => <a key={i} href={a.data} download={a.name} style={{ fontSize: 11, color: '#005172', textDecoration: 'underline' }}>{a.name}</a>)}</div>
                </div>
              )}

              {/* Return Info */}
              {selectedReq.returnedForCorrectionComment && selectedReq.status === 'Returned for Correction' && (
                <div style={{ marginBottom: 12, padding: '10px 14px', background: '#FEF3C7', border: '1px solid #FDE68A', borderRadius: 6, fontSize: 12, color: '#92400E' }}>
                  <strong>Finance Requested Correction:</strong> {selectedReq.returnedForCorrectionComment}
                </div>
              )}
              {selectedReq.managerComment && (selectedReq.status === 'Returned by Manager') && (
                <div style={{ marginBottom: 12, padding: '10px 14px', background: '#FEF3C7', border: '1px solid #FDE68A', borderRadius: 6, fontSize: 12, color: '#92400E' }}>
                  <strong>Manager Comment:</strong> {selectedReq.managerComment}
                </div>
              )}

              {/* LPO Section */}
              <div style={{ marginBottom: 12, padding: 12, background: 'var(--row-hover)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#005172', marginBottom: 8 }}>LPO</div>
                <div style={{ fontSize: 12 }}>LPO Number: <strong>{selectedReq.lpoNumber || '—'}</strong></div>
                {selectedReq.lpoCreatedBy && <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Created by {selectedReq.lpoCreatedBy} on {selectedReq.lpoCreatedDate}</div>}
                {selectedReq.lpoAttachment ? (
                  <div style={{ marginTop: 8 }}>
                    {(selectedReq.lpoAttachment.includes('|') ? selectedReq.lpoAttachment.split('|') : [selectedReq.lpoAttachment]).map((att, idx) => {
                      const names = selectedReq.lpoAttachmentName.split('|');
                      return (
                        <div key={idx} style={{ background: '#D1FAE5', border: '1px solid #A7F3D0', borderRadius: 6, padding: '10px 14px', marginBottom: 8 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#065F46', marginBottom: 4 }}>
                            LPO Document {selectedReq.lpoAttachment.includes('|') ? ` (${idx + 1}/${names.length})` : ''}
                          </div>
                          <a href={att} download={names[idx] || `lpo_${idx + 1}`}
                            onClick={() => handleLpoDownload(selectedReq)}
                            style={{ color: '#005172', fontWeight: 600, textDecoration: 'underline', fontSize: 12 }}>{names[idx] || `lpo_${idx + 1}`}</a>
                          <span style={{ color: 'var(--text-sub)', marginLeft: 8, fontSize: 11 }}>uploaded by {selectedReq.lpoUploadedBy} on {selectedReq.lpoUploadedDate}</span>
                        </div>
                      );
                    })}
                    {selectedReq.lpoDownloadedBy && <div style={{ fontSize: 11, color: '#16A34A', marginTop: 4 }}>Downloaded by {selectedReq.lpoDownloadedBy} on {selectedReq.lpoDownloadedDate}</div>}
                  </div>
                ) : <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 4 }}>Not yet uploaded.</div>}
                {(isFinance || selectedReq.submittedBy === currentUser?.username) && selectedReq.status !== 'Draft' && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                    <button className="btn btn-sm btn-primary" onClick={() => handleCreateLetter(selectedReq)}>📝 Create Official Letter</button>
                    {isFinance && selectedReq.status === 'Approved' && <button className="btn btn-sm btn-primary" onClick={() => handleCreateLpo(selectedReq)}>Create LPO</button>}
                  </div>
                )}
                {isFinance && selectedReq.status === 'LPO Created' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, color: '#005172' }}>Upload LPO (max 3 files, PDF/DOC/DOCX, max 5 MB each)</div>
                    <FileUpload files={lpoFiles} setFiles={setLpoFiles} color="#005172" />
                    <button className="btn btn-sm btn-primary" disabled={!lpoFiles.length} onClick={() => handleUploadLpo(selectedReq)}>Upload LPO ({lpoFiles.length}/3)</button>
                  </div>
                )}
              </div>

              {/* Invoice Section */}
              <div style={{ marginBottom: 12, padding: 12, background: 'var(--row-hover)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Invoice</div>
                {selectedReq.invoiceAttachment ? (
                  <div style={{ fontSize: 12 }}>
                    <div>Invoice: <strong>{selectedReq.invoiceNumber}</strong></div>
                    <div>Amount: <strong>{fc(selectedReq.invoiceAmount)}</strong> {selectedReq.invoiceVat ? `(VAT: ${fc(selectedReq.invoiceVat)})` : ''}</div>
                    <div>Doc: <a href={selectedReq.invoiceAttachment} download={selectedReq.invoiceAttachmentName} style={{ color: '#005172', textDecoration: 'underline' }}>{selectedReq.invoiceAttachmentName}</a></div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 11 }}>Uploaded by {selectedReq.invoiceUploadedBy} on {selectedReq.invoiceUploadedDate}</div>
                    {selectedReq.invoiceReturnedComment && (
                      <div style={{ marginTop: 6, padding: '6px 10px', borderRadius: 6, background: '#FEF3C7', fontSize: 11 }}>
                        <strong>Finance Comment:</strong> {selectedReq.invoiceReturnedComment}
                      </div>
                    )}
                  </div>
                ) : <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No invoice uploaded yet.</div>}

                {/* Employee: Upload invoice */}
                {isRequester(selectedReq) && !selectedReq.invoiceAttachment && (
                  ['LPO Uploaded', 'LPO Available for Download', 'LPO Downloaded', 'Returned for Correction', 'Invoice Returned', 'Returned by Manager'].includes(selectedReq.status)
                ) && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ background: '#FEF3C7', border: '1px solid #FDE68A', borderRadius: 6, padding: '10px 14px', marginBottom: 12, fontSize: 12, color: '#92400E' }}>
                      Upload the supplier invoice (number, amount, VAT, document).
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
                      <div><label style={{ fontSize: 10, fontWeight: 600, display: 'block', marginBottom: 3 }}>Invoice No</label><input className="form-input" style={{ width: '100%', padding: '6px 10px', fontSize: 12 }} placeholder="INV-001" value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} /></div>
                      <div><label style={{ fontSize: 10, fontWeight: 600, display: 'block', marginBottom: 3 }}>Amount (AED)</label><input className="form-input" style={{ width: '100%', padding: '6px 10px', fontSize: 12 }} type="number" value={invoiceAmount || ''} onChange={e => setInvoiceAmount(Number(e.target.value))} /></div>
                      <div><label style={{ fontSize: 10, fontWeight: 600, display: 'block', marginBottom: 3 }}>VAT (AED)</label><input className="form-input" style={{ width: '100%', padding: '6px 10px', fontSize: 12 }} type="number" value={invoiceVat || ''} onChange={e => setInvoiceVat(Number(e.target.value))} /></div>
                      <div><label style={{ fontSize: 10, fontWeight: 600, display: 'block', marginBottom: 3 }}>Document</label><input type="file" className="form-input" style={{ width: '100%', padding: '4px 8px', fontSize: 11 }} accept=".pdf,.jpg,.png" onChange={e => { const f = e.target.files?.[0]; if (!f) return; if (f.size > 5 * 1024 * 1024) { alert('Max 5 MB'); return; } const reader = new FileReader(); reader.onload = () => setInvoiceFile({ name: f.name, size: f.size, type: f.type, data: reader.result as string }); reader.readAsDataURL(f); }} /></div>
                    </div>
                    {invoiceFile && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 8 }}>File: {invoiceFile.name}</div>}
                    <button className="btn btn-sm btn-primary" disabled={!invoiceFile} onClick={() => handleUploadInvoice(selectedReq)}>Submit Invoice</button>
                  </div>
                )}
              </div>

              {/* Payment Section */}
              <div style={{ marginBottom: 12, padding: 12, background: 'var(--row-hover)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Payment</div>
                {selectedReq.paymentRef ? (
                  <div style={{ fontSize: 12 }}>Date: {selectedReq.paymentDate} | Ref: {selectedReq.paymentRef} | Method: {selectedReq.paymentMethod} | By: {selectedReq.paidBy}</div>
                ) : <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Not yet processed.</div>}
                {isFinance && selectedReq.status === 'Invoice Approved' && (
                  <button className="btn btn-sm btn-primary" style={{ marginTop: 8 }} onClick={() => handleProcessPayment(selectedReq)}>Process Payment</button>
                )}
                {isFinance && selectedReq.status === 'Payment Processing' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                    <input type="date" className="form-input" style={{ width: 130, padding: '6px 10px', fontSize: 12 }} value={paymentDate} onChange={e => setPaymentDate(e.target.value)} />
                    <input className="form-input" style={{ width: 140, padding: '6px 10px', fontSize: 12 }} placeholder="Ref Number" value={paymentRef} onChange={e => setPaymentRef(e.target.value)} />
                    <select className="form-select" style={{ width: 120, padding: '6px 10px', fontSize: 12 }} value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Cheque">Cheque</option>
                      <option value="Cash">Cash</option>
                      <option value="Credit Card">Credit Card</option>
                    </select>
                    <button className="btn btn-sm btn-primary" disabled={!paymentRef} onClick={() => handleMarkPaid(selectedReq)}>Mark Paid</button>
                  </div>
                )}
              </div>

              {/* Workflow Actions */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16, alignItems: 'flex-start' }}>
                {/* Finance: Assign to officer */}
                {isFinance && selectedReq.status === 'Submitted' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <select className="form-select" style={{ width: 180, padding: '6px 10px', fontSize: 12 }} value={assignToOfficer} onChange={e => setAssignToOfficer(e.target.value)}>
                      <option value="">— Assign to Officer —</option>
                      {financeUsers.filter(u => u.username !== currentUser?.username).map(u => <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>)}
                    </select>
                    <button className="btn btn-sm btn-primary" disabled={!assignToOfficer} onClick={() => handleAssign(selectedReq)}>Assign</button>
                    <button className="btn btn-sm btn-ghost" onClick={() => { setAssignToOfficer(currentUser?.username || ''); handleAssign(selectedReq); }}>Assign to Me</button>
                    <input className="form-input" style={{ width: 160, padding: '6px 10px', fontSize: 12 }} placeholder="Rejection reason" value={comment} onChange={e => setComment(e.target.value)} />
                    <button className="btn btn-sm btn-danger" disabled={!comment} onClick={() => handleReject(selectedReq)}>Reject</button>
                  </div>
                )}

                {/* Finance: Review actions */}
                {isFinance && selectedReq.status === 'Assigned' && selectedReq.assignedTo === currentUser?.username && (
                  <button className="btn btn-sm btn-primary" onClick={() => handleStartReview(selectedReq)}>Start Review</button>
                )}
                {isFinance && selectedReq.status === 'Under Finance Review' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-sm btn-primary" onClick={() => handleCreateLetter(selectedReq)}>📝 Create Official Letter</button>
                    <button className="btn btn-sm btn-primary" onClick={() => handleForwardToManager(selectedReq)}>Forward to Manager</button>
                    <input className="form-input" style={{ width: 180, padding: '6px 10px', fontSize: 12 }} placeholder="Request additional info" value={comment} onChange={e => setComment(e.target.value)} />
                    <button className="btn btn-sm btn-info" disabled={!comment} onClick={() => handleRequestInfo(selectedReq)}>Request Info</button>
                    <button className="btn btn-sm btn-warning" disabled={!comment} onClick={() => handleReturnForCorrection(selectedReq)}>Return for Correction</button>
                    <button className="btn btn-sm btn-danger" disabled={!comment} onClick={() => handleReject(selectedReq)}>Reject</button>
                  </div>
                )}

                {/* Employee: respond to additional info request */}
                {selectedReq.submittedBy === currentUser?.username && selectedReq.status === 'Under Finance Review' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                    <input className="form-input" style={{ width: 300, padding: '6px 10px', fontSize: 12 }} placeholder="Add additional information..." value={infoResponse} onChange={e => setInfoResponse(e.target.value)} />
                    <button className="btn btn-sm btn-primary" disabled={!infoResponse} onClick={() => handleSubmitInfo(selectedReq)}>Submit Info</button>
                  </div>
                )}

                {/* Employee: Resubmit after correction + Create Official Letter */}
                {selectedReq.submittedBy === currentUser?.username && selectedReq.status === 'Returned for Correction' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
                    <button className="btn btn-sm btn-primary" onClick={() => { openForm(selectedReq); }}>✏ Edit & Resubmit</button>
                    <button className="btn btn-sm btn-primary" onClick={() => handleCreateLetter(selectedReq)}>📝 Create Official Letter</button>
                    <button className="btn btn-sm btn-primary" onClick={() => handleResubmit(selectedReq)}> Resubmit (no changes)</button>
                  </div>
                )}

                {/* Manager: Approve / Return / Reject */}
                {isManager && selectedReq.status === 'Pending Manager Approval' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-sm btn-primary" onClick={() => handleManagerApprove(selectedReq)}>Approve</button>
                    <input className="form-input" style={{ width: 180, padding: '6px 10px', fontSize: 12 }} placeholder="Comment" value={comment} onChange={e => setComment(e.target.value)} />
                    <button className="btn btn-sm btn-warning" disabled={!comment} onClick={() => handleManagerReturn(selectedReq)}>Return for Changes</button>
                    <button className="btn btn-sm btn-danger" disabled={!comment} onClick={() => handleManagerReject(selectedReq)}>Reject</button>
                  </div>
                )}
                {(isFinance || selectedReq.submittedBy === currentUser?.username) && selectedReq.status !== 'Draft' && (
                  <button className="btn btn-sm btn-primary" onClick={() => handleCreateLetter(selectedReq)}>📝 Create Official Letter</button>
                )}

                {/* Finance: Invoice verification */}
                {isFinance && selectedReq.status === 'Invoice Submitted' && (
                  <button className="btn btn-sm btn-primary" onClick={() => handleStartInvoiceReview(selectedReq)}>Start Invoice Review</button>
                )}
                {isFinance && selectedReq.status === 'Invoice Under Review' && (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <button className="btn btn-sm btn-primary" onClick={() => handleApproveInvoice(selectedReq)}>Approve Invoice</button>
                    <input className="form-input" style={{ width: 200, padding: '6px 10px', fontSize: 12 }} placeholder="Return reason" value={returnComment} onChange={e => setReturnComment(e.target.value)} />
                    <button className="btn btn-sm btn-warning" disabled={!returnComment} onClick={() => handleReturnInvoice(selectedReq)}>Return Invoice</button>
                  </div>
                )}

                {/* Finance: Complete */}
                {isFinance && selectedReq.status === 'Payment Completed' && (
                  <button className="btn btn-sm btn-primary" onClick={() => handleComplete(selectedReq)}>Complete Request</button>
                )}
              </div>

              {/* Audit Trail */}
              <div style={{ fontSize: 12, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Audit Trail</div>
              <div style={{ maxHeight: 200, overflowY: 'auto', padding: '4px 0' }}>
                {selectedReq.history.map((h, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, padding: '4px 8px', position: 'relative' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 16 }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#005172', flexShrink: 0 }} />
                      {i < selectedReq.history.length - 1 && <div style={{ width: 1, flex: 1, background: 'var(--border)', marginTop: 2 }} />}
                    </div>
                    <div style={{ flex: 1, fontSize: 11 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>{h.action}</div>
                      <div style={{ color: 'var(--text-sub)' }}>{h.userName} — {h.date}</div>
                      {h.details && <div style={{ color: 'var(--text-sub)', fontStyle: 'italic', marginTop: 1, fontSize: 10 }}>{h.details}</div>}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}><button className="btn btn-sm btn-ghost" onClick={() => setSelectedReq(null)}>Close</button></div>
            </div>
          </div>
        </div>
      )}

      {/* New/Edit Form */}
      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 600 }}>
            <div className="form-head"><div className="form-title">{editReq ? `Edit ${editReq.id}` : 'New Finance Request'}</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Request Type *</label>
                  <select className="form-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value as ReqType }))}>
                    {REQ_TYPES.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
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
                <label className="form-label">Purpose</label>
                <input className="form-input" placeholder="Why is this request needed?" value={form.purpose} onChange={e => setForm(f => ({ ...f, purpose: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={2} placeholder="Describe your request..." value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group" style={{ flex: 1 }}>
                  <label className="form-label">Vendor Name</label>
                  <select className="form-select" value={form.vendorName} onChange={e => setForm(f => ({ ...f, vendorName: e.target.value }))}>
                    <option value="">— Select Vendor —</option>
                    {SUPPLIERS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ flex: 1 }}>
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
                <button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                {(!editReq || editReq.status === 'Draft') && (
                  <button className="btn btn-sm btn-ghost" disabled={!form.title} onClick={() => handleSave(false)}>Save Draft</button>
                )}
                <button className="btn-submit" disabled={!form.title} onClick={() => handleSave(true)}>Submit</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Letter preview modal */}
      {letterResult && (() => {
        const r = letterResult;
        return <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setLetterResult(null)}>
          <div className="form-window" style={{ width: 800, height: '90vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">✅ Letter Saved — {r.title}</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn-submit" style={{ fontSize: 11, padding: '4px 14px' }} onClick={() => {
                  const out = JSON.parse(localStorage.getItem('out_letters') || '[]');
                  const letter = out[0];
                  if (!letter) return;
                  const h = sanitizeRichHtml(letter.body || '');
                  const win = window.open('', '_blank');
                  if (!win) return;
                  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Official Letter - ${r.id}</title>
                  <style>body{font-family:'Times New Roman',serif;font-size:12pt;line-height:1.6;padding:40px;color:#222}
                  table{border-collapse:collapse;width:100%;font-size:11pt}td{border:1px solid #ccc;padding:6px 10px}
                  </style></head><body>${h}</body></html>`);
                  setTimeout(() => win.print(), 300);
                }}>🖨 Print</button>
                <button className="form-close" onClick={() => setLetterResult(null)}>✕</button>
              </div>
            </div>
            <div style={{ flex: 1, overflow: 'auto', padding: 40, fontFamily: "'Times New Roman',serif", fontSize: 12, lineHeight: 1.6 }}>
              You can find this letter in <strong>Administration → Outgoing Letters</strong> to edit, sign, or submit for approval.
              <hr style={{ margin: '12px 0' }} />
              <div dangerouslySetInnerHTML={{ __html: (() => { try { const out = JSON.parse(localStorage.getItem('out_letters') || '[]'); return sanitizeRichHtml(out[0]?.body || ''); } catch { return ''; } })() }} />
            </div>
          </div>
        </div>;
      })()}
    </div>
  );
}
