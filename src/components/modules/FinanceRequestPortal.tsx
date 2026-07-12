'use client';

import { useState, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { SUPPLIERS, ORG_DEPARTMENTS_FINANCE } from '@/data/finance';

type ReqType =
  | 'purchase-requisition' | 'lpo' | 'supplier-invoice' | 'petty-cash'
  | 'payment-request' | 'vendor-registration' | 'budget-transfer'
  | 'budget-approval' | 'advance-payment' | 'expense-reimbursement'
  | 'asset-purchase' | 'service-purchase';

const REQ_TYPES: { id: ReqType; label: string }[] = [
  { id: 'purchase-requisition', label: 'Purchase Requisition' },
  { id: 'lpo', label: 'Local Purchase Order (LPO)' },
  { id: 'supplier-invoice', label: 'Supplier Invoice' },
  { id: 'petty-cash', label: 'Petty Cash Request' },
  { id: 'payment-request', label: 'Payment Request' },
  { id: 'vendor-registration', label: 'Vendor Registration' },
  { id: 'budget-transfer', label: 'Budget Transfer' },
  { id: 'budget-approval', label: 'Budget Approval' },
  { id: 'advance-payment', label: 'Advance Payment Request' },
  { id: 'expense-reimbursement', label: 'Expense Reimbursement' },
  { id: 'asset-purchase', label: 'Asset Purchase Request' },
  { id: 'service-purchase', label: 'Service Purchase Request' },
];

interface FinReq {
  id: string;
  type: ReqType;
  title: string;
  status: string;
  submittedBy: string;
  submittedName: string;
  dept: string;
  date: string;
  priority: string;
  data: Record<string, any>;
  mgrApproval: 'Pending' | 'Approved' | 'Rejected';
  mgrApprovedBy: string;
  mgrComment: string;
  finApproval: 'Pending' | 'Approved' | 'Rejected';
  finApprovedBy: string;
  finComment: string;
  gmApproval: 'Pending' | 'Approved' | 'Rejected';
  gmApprovedBy: string;
  gmComment: string;
  history: { action: string; user: string; date: string; comment: string }[];
  attachments: Attachment[];
  routedTo: string;
  routedRef: string;
}

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const LS_KEY = 'fin_reqs_v1';
const load = (): FinReq[] => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } };
const save = (d: FinReq[]) => { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch { alert('Storage full'); } };

const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', Submitted: 'badge-blue', 'Pending Manager Approval': 'badge-gold',
    'Pending Finance Review': 'badge-gold', 'Pending GM Approval': 'badge-gold',
    Approved: 'badge-green', Rejected: 'badge-red', Cancelled: 'badge-gray',
    Routed: 'badge-green',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 9 }}>{s}</span>;
};

export default function FinanceRequestPortal({ onNavigate }: { onNavigate?: (view: string) => void }) {
  const { currentUser } = useERP();
  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const isGM = currentUser?.role === 'Super Admin';
  const [reqs, setReqs] = useState<FinReq[]>(load);
  const [tab, setTab] = useState('my');
  const [showForm, setShowForm] = useState(false);
  const [viewId, setViewId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  const p = (d: FinReq[]) => { setReqs(d); save(d); };
  const upd = (id: string, u: Partial<FinReq>) => p(reqs.map(r => r.id === id ? { ...r, ...u } : r));

  const myReqs = useMemo(() => reqs.filter(r => r.submittedBy === currentUser?.username), [reqs, currentUser]);
  const mgrPending = useMemo(() => reqs.filter(r => r.status === 'Pending Manager Approval' && r.mgrApproval === 'Pending'), [reqs]);
  const finPending = useMemo(() => reqs.filter(r => r.status === 'Pending Finance Review' && r.finApproval === 'Pending'), [reqs]);
  const gmPending = useMemo(() => reqs.filter(r => r.status === 'Pending GM Approval' && r.gmApproval === 'Pending'), [reqs]);

  const tabs = [
    { id: 'my', label: `My Requests (${myReqs.length})` },
    ...(isManager ? [{ id: 'mgr', label: `Manager Approvals (${mgrPending.length})` }] : []),
    ...(isFinance ? [{ id: 'fin', label: `Finance Review (${finPending.length})` }] : []),
    ...(isGM ? [{ id: 'gm', label: `GM Approval (${gmPending.length})` }] : []),
    { id: 'all', label: `All (${reqs.length})` },
  ];

  const routeToModule = (r: FinReq) => {
    try {
      switch (r.type) {
        case 'purchase-requisition':
        case 'service-purchase': {
          const existing = JSON.parse(localStorage.getItem('procurement_v1') || '[]');
          existing.unshift({
            id: `PR-${Date.now()}`, dept: r.dept, requester: r.submittedBy, requesterName: r.submittedName,
            date: today(), items: [{ name: r.title, description: r.data.description || '', qty: 1, unitPrice: r.data.amount || 0 }],
            totalEstimated: r.data.amount || 0, requiredDate: r.data.requiredDate || today(), priority: r.data.priority || 'Medium',
            justification: r.data.justification || '', status: 'Quotations Pending',
            quotations: [], singleSourceJustification: '', singleSourceApproved: false,
            mgrApproval: 'Pending', mgrApprovedBy: '', mgrComment: '', selectedVendor: '',
            finApproval: 'Pending', finApprovedBy: '', finComment: '',
            lpoNumber: '', lpoDate: '', lpoTotal: 0, deliveryNote: '', grnRef: '', goodsStatus: '',
            invoiceNumber: '', invoiceDate: '', invoiceAmount: 0, invoiceVat: 0, invoiceFile: '', invoiceVerified: false,
            paymentVoucher: '', paymentDate: '', paymentMethod: '', paymentRef: '', paidAmount: 0, closedDate: '', attachments: [],
          });
          localStorage.setItem('procurement_v1', JSON.stringify(existing));
          return `Routed to Procurement (${r.title})`;
        }
        case 'lpo': {
          const lpos = JSON.parse(localStorage.getItem('fin_lpos_v2') || '[]');
          lpos.unshift({
            id: `LPO-${Date.now()}`, supplier: r.data.supplier || '', description: r.data.description || '',
            amount: r.data.amount || 0, status: 'Manager Approval', date: today(), dept: r.dept,
            category: r.data.category || 'Procurement', invoiceNo: '', priority: r.data.priority || 'Medium',
            attachments: [], createdBy: r.submittedName,
            approvedByManager: '', approvedByFinance: '', managerApproval: 'Pending',
            financeApproval: 'Pending', paymentStatus: 'Pending', closedDate: '',
          });
          localStorage.setItem('fin_lpos_v2', JSON.stringify(lpos));
          return `Routed to LPO System (${r.title})`;
        }
        case 'petty-cash': {
          const pc = JSON.parse(localStorage.getItem('fin_petty_v3') || '[]');
          pc.unshift({ type: 'topup', amount: r.data.amount || 0, description: r.data.purpose || r.title, date: today(), category: 'Top Up', receiptNo: '', department: r.dept, files: [] });
          localStorage.setItem('fin_petty_v3', JSON.stringify(pc));
          return `Routed to Petty Cash (${r.title})`;
        }
        case 'supplier-invoice': {
          const invKey = 'fin_invoices_v1';
          const invs = JSON.parse(localStorage.getItem(invKey) || '[]');
          invs.unshift({ id: `INV-${Date.now()}`, supplier: r.data.supplier, invoiceNo: r.data.invoiceNo, date: today(), amount: r.data.amount || 0, vat: r.data.vat || 0, lpoRef: r.data.lpoRef || '', status: 'Pending Verification', dept: r.dept, submittedBy: r.submittedName, attachment: '' });
          localStorage.setItem(invKey, JSON.stringify(invs));
          return `Routed to Invoice Module (${r.title})`;
        }
        case 'budget-transfer':
        case 'budget-approval': {
          const budgets = JSON.parse(localStorage.getItem('fin_budgets_v2') || '[]');
          const deptBudget = budgets.find((b: any) => b.department === r.data.targetDept);
          if (deptBudget) {
            deptBudget.totalAllocated = (deptBudget.totalAllocated || 0) + (r.data.amount || 0);
            deptBudget.remainingAmount = (deptBudget.remainingAmount || 0) + (r.data.amount || 0);
            localStorage.setItem('fin_budgets_v2', JSON.stringify(budgets));
          }
          return `Routed to Budget Module (${r.title})`;
        }
        default: return `Logged (${r.title})`;
      }
    } catch { return `Route failed (${r.title})`; }
  };

  const viewReq = viewId ? reqs.find(r => r.id === viewId) : null;

  return (
    <div>
      <div className="flex-between" style={{ marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}> Finance Request Portal</div>
        <button className="btn-primary btn-sm" onClick={() => setShowForm(true)}>+ New Request</button>
      </div>
      <nav className="module-nav" style={{ marginBottom: 12 }}>
        {tabs.map(t => (
          <button key={t.id} className={`module-nav-btn${tab === t.id ? ' active' : ''}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
        <input className="form-input" style={{ width: 160, fontSize: 11, marginLeft: 'auto' }} placeholder="Search..." value={filter} onChange={e => setFilter(e.target.value)} />
      </nav>

      {tab === 'my' && <ReqListView reqs={myReqs} filter={filter} setViewId={setViewId} statusBadge={statusBadge} fc={fc} />}
      {tab === 'mgr' && <ApprovalView reqs={mgrPending} label="Manager" onApprove={(id, c) => { upd(id, { mgrApproval: 'Approved', mgrApprovedBy: currentUser?.name || '', mgrComment: c || '', status: isFinance ? 'Pending Finance Review' : 'Approved' }); addHistory(id, 'Manager Approved', currentUser?.name || ''); }} onReject={(id, c) => { upd(id, { mgrApproval: 'Rejected', mgrComment: c || '', status: 'Rejected' }); addHistory(id, 'Manager Rejected', currentUser?.name || ''); }} setViewId={setViewId} statusBadge={statusBadge} fc={fc} />}
      {tab === 'fin' && <ApprovalView reqs={finPending} label="Finance" onApprove={(id, c) => { upd(id, { finApproval: 'Approved', finApprovedBy: currentUser?.name || '', finComment: c || '' }); const r = reqs.find(x => x.id === id); if (r && (r.type === 'budget-transfer' || r.type === 'budget-approval' || r.type === 'payment-request' || r.type === 'advance-payment')) { const msg = routeToModule({ ...r, status: 'Approved' }); upd(id, { status: 'Routed', routedTo: msg }); } else { upd(id, { status: isGM ? 'Pending GM Approval' : 'Approved' }); } addHistory(id, 'Finance Approved', currentUser?.name || ''); }} onReject={(id, c) => { upd(id, { finApproval: 'Rejected', finComment: c || '', status: 'Rejected' }); addHistory(id, 'Finance Rejected', currentUser?.name || ''); }} setViewId={setViewId} statusBadge={statusBadge} fc={fc} />}
      {tab === 'gm' && <ApprovalView reqs={gmPending} label="General Manager" onApprove={(id, c) => { upd(id, { gmApproval: 'Approved', gmApprovedBy: currentUser?.name || '', gmComment: c || '' }); const r = reqs.find(x => x.id === id); if (r) { const msg = routeToModule({ ...r, status: 'Approved' }); upd(id, { status: 'Routed', routedTo: msg }); } addHistory(id, 'GM Approved & Routed', currentUser?.name || ''); }} onReject={(id, c) => { upd(id, { gmApproval: 'Rejected', gmComment: c || '', status: 'Rejected' }); addHistory(id, 'GM Rejected', currentUser?.name || ''); }} setViewId={setViewId} statusBadge={statusBadge} fc={fc} />}
      {tab === 'all' && <ReqListView reqs={reqs} filter={filter} setViewId={setViewId} statusBadge={statusBadge} fc={fc} />}

      {showForm && <NewFinReqForm types={REQ_TYPES} onSave={(r) => { p([r, ...reqs]); setShowForm(false); }} onClose={() => setShowForm(false)} />}
      {viewId && viewReq && <FinReqDetail req={viewReq} onClose={() => setViewId(null)} statusBadge={statusBadge} fc={fc} />}
    </div>
  );

  function addHistory(id: string, action: string, user: string) {
    upd(id, { history: [...(reqs.find(r => r.id === id)?.history || []), { action, user, date: now(), comment: '' }] });
  }
}

function ReqListView({ reqs, filter, setViewId, statusBadge, fc }: { reqs: FinReq[]; filter: string; setViewId: (id: string) => void; statusBadge: any; fc: any }) {
  const filtered = filter ? reqs.filter(r => r.title.toLowerCase().includes(filter.toLowerCase()) || r.id.toLowerCase().includes(filter.toLowerCase()) || r.dept.toLowerCase().includes(filter.toLowerCase())) : reqs;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {filtered.length === 0 && <div className="empty-state"><div className="empty-title">No requests found</div></div>}
      {filtered.map(r => (
        <div key={r.id} className="card-sm" style={{ fontSize: 11, cursor: 'pointer' }} onClick={() => setViewId(r.id)}>
          <div className="flex-between">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <strong>{r.id}</strong>
              <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{REQ_TYPES.find(t => t.id === r.type)?.label || r.type}</span>
              {statusBadge(r.status)}
            </div>
            <div style={{ display: 'flex', gap: 12, color: 'var(--text-sub)', fontSize: 10 }}>
              <span>{r.dept}</span>
              <span>{r.submittedName}</span>
              <span>{r.date}</span>
            </div>
          </div>
          <div style={{ marginTop: 4, fontWeight: 600 }}>{r.title}</div>
          {r.routedTo && <div style={{ color: '#1A6B4A', fontSize: 10, marginTop: 2 }}>{r.routedTo}</div>}
        </div>
      ))}
    </div>
  );
}

function ApprovalView({ reqs, label, onApprove, onReject, setViewId, statusBadge, fc }: { reqs: FinReq[]; label: string; onApprove: (id: string, comment?: string) => void; onReject: (id: string, comment?: string) => void; setViewId: (id: string) => void; statusBadge: any; fc: any }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {reqs.length === 0 && <div className="empty-state"><div className="empty-title">No pending {label} approvals</div></div>}
      {reqs.map(r => (
        <div key={r.id} className="card-sm" style={{ fontSize: 11 }}>
          <div style={{ cursor: 'pointer' }} onClick={() => setViewId(r.id)}>
            <div className="flex-between">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <strong>{r.id}</strong>
                <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{REQ_TYPES.find(t => t.id === r.type)?.label || r.type}</span>
                {statusBadge(r.status)}
              </div>
              <span style={{ color: 'var(--text-sub)', fontSize: 10 }}>{r.dept} · {r.submittedName} · {r.date}</span>
            </div>
            <div style={{ marginTop: 4, fontWeight: 600 }}>{r.title}</div>
            {r.data.amount && <div style={{ color: '#1A6B4A', fontWeight: 700, fontSize: 12, marginTop: 2 }}>{fc(r.data.amount)}</div>}
          </div>
          <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
            <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => { const c = prompt('Comment (optional):'); onApprove(r.id, c || undefined); }}>Approve</button>
            <button className="btn-sm" style={{ background: '#DC2626', color: '#fff' }} onClick={() => { const c = prompt('Rejection reason:'); if (c !== null) onReject(r.id, c || undefined); }}>Reject</button>
          </div>
        </div>
      ))}
    </div>
  );
}

function NewFinReqForm({ types, onSave, onClose }: { types: { id: ReqType; label: string }[]; onSave: (r: FinReq) => void; onClose: () => void }) {
  const { currentUser } = useERP();
  const [type, setType] = useState<ReqType | ''>('');
  const [title, setTitle] = useState('');
  const [dept, setDept] = useState(currentUser?.dept || '');
  const [priority, setPriority] = useState('Medium');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [data, setData] = useState<Record<string, any>>({});

  const set = (k: string, v: any) => setData(prev => ({ ...prev, [k]: v }));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!type || !title) return;
    onSave({
      id: `FR-${Date.now()}`, type: type as ReqType, title, status: 'Submitted', submittedBy: currentUser?.username || '',
      submittedName: currentUser?.name || '', dept, date: today(), priority, data,
      mgrApproval: 'Pending', mgrApprovedBy: '', mgrComment: '',
      finApproval: 'Pending', finApprovedBy: '', finComment: '',
      gmApproval: 'Pending', gmApprovedBy: '', gmComment: '',
      history: [{ action: 'Created', user: currentUser?.name || '', date: now(), comment: '' }],
      attachments, routedTo: '', routedRef: '',
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">New Finance Request</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Request Type *</label>
              <select className="form-select" value={type} onChange={e => { setType(e.target.value as ReqType); setTitle(''); setData({}); }} required>
                <option value="">Select type...</option>
                {types.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div className="form-group"><label className="form-label">Title *</label><input className="form-input" value={title} onChange={e => setTitle(e.target.value)} required placeholder="Brief title for this request" /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Department</label><input className="form-input" value={dept} onChange={e => setDept(e.target.value)} /></div>
            <div className="form-group"><label className="form-label">Requested By</label><input className="form-input" value={currentUser?.name || ''} disabled /></div>
          </div>

          {/* Dynamic fields per type */}
          {type === 'purchase-requisition' && (
            <>
              <div className="form-group"><label className="form-label">Item/Service Description *</label><textarea className="form-input" rows={3} value={data.description || ''} onChange={e => set('description', e.target.value)} required /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Estimated Budget (AED) *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
                <div className="form-group"><label className="form-label">Required Date *</label><input type="date" className="form-input" value={data.requiredDate || ''} onChange={e => set('requiredDate', e.target.value)} required /></div>
              </div>
              <div className="form-group"><label className="form-label">Business Justification *</label><textarea className="form-input" rows={2} value={data.justification || ''} onChange={e => set('justification', e.target.value)} required /></div>
            </>
          )}
          {type === 'lpo' && (
            <>
              <div className="form-group"><label className="form-label">Supplier *</label>
                <select className="form-select" value={data.supplier || ''} onChange={e => set('supplier', e.target.value)} required>
                  <option value="">Select supplier</option>
                  {SUPPLIERS.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Item Description *</label><textarea className="form-input" rows={2} value={data.description || ''} onChange={e => set('description', e.target.value)} required /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Amount (AED) *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
                <div className="form-group"><label className="form-label">Delivery Date *</label><input type="date" className="form-input" value={data.deliveryDate || ''} onChange={e => set('deliveryDate', e.target.value)} required /></div>
              </div>
              <div className="form-group"><label className="form-label">Delivery Address</label><input className="form-input" value={data.deliveryAddress || ''} onChange={e => set('deliveryAddress', e.target.value)} /></div>
              <div className="form-group"><label className="form-label">Payment Terms</label><input className="form-input" placeholder="e.g. Net 30" value={data.paymentTerms || ''} onChange={e => set('paymentTerms', e.target.value)} /></div>
              <div style={{ background: '#FEF3C7', borderRadius: 6, padding: 8, fontSize: 10, marginBottom: 8 }}>Attach 3 quotations below (mandatory unless single-source approved)</div>
            </>
          )}
          {type === 'supplier-invoice' && (
            <>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Supplier *</label>
                  <select className="form-select" value={data.supplier || ''} onChange={e => set('supplier', e.target.value)} required>
                    <option value="">Select</option>{SUPPLIERS.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Invoice Number *</label><input className="form-input" value={data.invoiceNo || ''} onChange={e => set('invoiceNo', e.target.value)} required /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Invoice Amount *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
                <div className="form-group"><label className="form-label">VAT</label><input type="number" min={0} className="form-input" value={data.vat || ''} onChange={e => set('vat', Number(e.target.value))} /></div>
              </div>
              <div className="form-group"><label className="form-label">LPO Reference</label><input className="form-input" value={data.lpoRef || ''} onChange={e => set('lpoRef', e.target.value)} /></div>
            </>
          )}
          {type === 'petty-cash' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Amount (AED) *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
              <div className="form-group"><label className="form-label">Purpose *</label><input className="form-input" value={data.purpose || ''} onChange={e => set('purpose', e.target.value)} required /></div>
            </div>
          )}
          {type === 'payment-request' && (
            <>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Payee Name *</label><input className="form-input" value={data.payee || ''} onChange={e => set('payee', e.target.value)} required /></div>
                <div className="form-group"><label className="form-label">Amount *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
              </div>
              <div className="form-group"><label className="form-label">Invoice/LPO Reference</label><input className="form-input" value={data.ref || ''} onChange={e => set('ref', e.target.value)} /></div>
            </>
          )}
          {type === 'vendor-registration' && (
            <>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Company Name *</label><input className="form-input" value={data.company || ''} onChange={e => set('company', e.target.value)} required /></div>
                <div className="form-group"><label className="form-label">Contact Person</label><input className="form-input" value={data.contact || ''} onChange={e => set('contact', e.target.value)} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Email</label><input type="email" className="form-input" value={data.email || ''} onChange={e => set('email', e.target.value)} /></div>
                <div className="form-group"><label className="form-label">Phone</label><input className="form-input" value={data.phone || ''} onChange={e => set('phone', e.target.value)} /></div>
              </div>
              <div className="form-group"><label className="form-label">Services Provided</label><textarea className="form-input" rows={2} value={data.services || ''} onChange={e => set('services', e.target.value)} /></div>
            </>
          )}
          {type === 'budget-transfer' && (
            <>
              <div className="form-row">
                <div className="form-group"><label className="form-label">From Department *</label><input className="form-input" value={data.fromDept || ''} onChange={e => set('fromDept', e.target.value)} required /></div>
                <div className="form-group"><label className="form-label">To Department *</label><input className="form-input" value={data.targetDept || ''} onChange={e => set('targetDept', e.target.value)} required /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Amount *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
                <div className="form-group"><label className="form-label">Reason</label><input className="form-input" value={data.reason || ''} onChange={e => set('reason', e.target.value)} /></div>
              </div>
            </>
          )}
          {type === 'budget-approval' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Department *</label><input className="form-input" value={data.targetDept || ''} onChange={e => set('targetDept', e.target.value)} required /></div>
              <div className="form-group"><label className="form-label">Amount *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
            </div>
          )}
          {type === 'advance-payment' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Amount *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
              <div className="form-group"><label className="form-label">Purpose *</label><input className="form-input" value={data.purpose || ''} onChange={e => set('purpose', e.target.value)} required /></div>
            </div>
          )}
          {type === 'expense-reimbursement' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Amount *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
              <div className="form-group"><label className="form-label">Category</label>
                <select className="form-select" value={data.category || ''} onChange={e => set('category', e.target.value)}>
                  <option value="">Select</option>
                  <option value="Travel">Travel</option><option value="Meals">Meals</option><option value="Supplies">Supplies</option><option value="Transport">Transport</option><option value="Other">Other</option>
                </select>
              </div>
            </div>
          )}
          {type === 'asset-purchase' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Asset Name *</label><input className="form-input" value={data.assetName || ''} onChange={e => set('assetName', e.target.value)} required /></div>
              <div className="form-group"><label className="form-label">Estimated Cost *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
            </div>
          )}
          {type === 'service-purchase' && (
            <div className="form-row">
              <div className="form-group"><label className="form-label">Service Description *</label><input className="form-input" value={data.description || ''} onChange={e => set('description', e.target.value)} required /></div>
              <div className="form-group"><label className="form-label">Estimated Cost *</label><input type="number" min={0} className="form-input" value={data.amount || ''} onChange={e => set('amount', Number(e.target.value))} required /></div>
            </div>
          )}

          <FileUpload files={attachments} setFiles={setAttachments} color="#005172" />
          <div style={{ background: 'var(--row-hover)', borderRadius: 8, padding: '8px 12px', fontSize: 11, color: 'var(--text-sub)', marginBottom: 8 }}>
            After approval, this request will be automatically routed to the relevant module.
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit" disabled={!type || !title}>Submit for Approval</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function FinReqDetail({ req, onClose, statusBadge, fc }: { req: FinReq; onClose: () => void; statusBadge: any; fc: any }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 640 }} onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{req.id} — {REQ_TYPES.find(t => t.id === req.type)?.label}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <div className="form-body">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
            <div className="flex-between"><strong>Title:</strong> <span>{req.title}</span></div>
            <div className="flex-between"><strong>Status:</strong> {statusBadge(req.status)}</div>
            <div className="flex-between"><strong>Submitted by:</strong> <span>{req.submittedName} ({req.dept})</span></div>
            <div className="flex-between"><strong>Date:</strong> <span>{req.date}</span></div>
            <div className="flex-between"><strong>Priority:</strong> <span>{req.priority}</span></div>
            {req.data.amount && <div className="flex-between"><strong>Amount:</strong> <span style={{ fontWeight: 700, color: '#1A6B4A' }}>{fc(req.data.amount)}</span></div>}
            {req.routedTo && <div className="flex-between"><strong>Routed To:</strong> <span style={{ color: '#1A6B4A' }}>{req.routedTo}</span></div>}

            {/* Approval status */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 4 }}>
              <strong>Approval Chain</strong>
              <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11 }}>
                <div className="flex-between"><span>Manager: {req.mgrApproval === 'Approved' ? `Approved by ${req.mgrApprovedBy}` : req.mgrApproval === 'Rejected' ? `Rejected — ${req.mgrComment}` : 'Pending'}</span></div>
                <div className="flex-between"><span>Finance: {req.finApproval === 'Approved' ? `Approved by ${req.finApprovedBy}` : req.finApproval === 'Rejected' ? `Rejected — ${req.finComment}` : 'Pending'}</span></div>
                <div className="flex-between"><span>GM: {req.gmApproval === 'Approved' ? `Approved by ${req.gmApprovedBy}` : req.gmApproval === 'Rejected' ? `Rejected — ${req.gmComment}` : 'Pending'}</span></div>
              </div>
            </div>

            {/* Audit History */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 8, marginTop: 4 }}>
              <strong>Audit Trail ({req.history.length})</strong>
              <div style={{ marginTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {req.history.map((h, i) => (
                  <div key={i} style={{ fontSize: 10, color: 'var(--text-sub)', padding: '2px 0', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{h.action}</span> by {h.user} at {h.date}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
