'use client';

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { SUPPLIERS } from '@/data/finance';

// ─── Shared helpers ───
const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);
const fc = (n: number) => 'AED ' + (n || 0).toLocaleString('en-AE');
const toDate = (d: string) => d ? d.slice(0, 10) : '—';
const id = () => `LPO-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

type WfStatus =
  | 'Draft' | 'Submitted' | 'Assigned' | 'Under Finance Review'
  | 'Returned for Correction' | 'Pending Manager Approval'
  | 'Approved' | 'Rejected' | 'Returned by Manager'
  | 'LPO Created' | 'LPO Uploaded' | 'LPO Available for Download' | 'LPO Downloaded'
  | 'Invoice Submitted' | 'Invoice Under Review' | 'Invoice Returned' | 'Invoice Approved'
  | 'Payment Processing' | 'Payment Completed' | 'Completed';

interface AuditEntry { action: string; user: string; userName: string; date: string; details: string; }
interface WfComment { id: string; user: string; userName: string; date: string; text: string; }

interface WfRequest {
  id: string; type: string; title: string; description: string; status: WfStatus;
  submittedBy: string; submittedName: string; dept: string; date: string;
  vendorName: string; estimatedAmount: number; priority: string; requiredDate: string; purpose: string;
  lpoNumber: string; lpoAttachment: string; lpoAttachmentName: string;
  lpoCreatedBy: string; lpoCreatedDate: string;
  lpoUploadedBy: string; lpoUploadedDate: string;
  lpoDownloadedBy: string; lpoDownloadedDate: string;
  invoiceNumber: string; invoiceAmount: number; invoiceVat: number;
  invoiceAttachment: string; invoiceAttachmentName: string;
  invoiceUploadedBy: string; invoiceUploadedDate: string;
  invoiceReviewedBy: string; invoiceReviewDate: string;
  invoiceApprovedBy: string; invoiceApprovedDate: string;
  paymentDate: string; paymentRef: string; paymentMethod: string; paidBy: string;
  managerApproval: string; managerApprovedBy: string; managerApprovalDate: string;
  history: AuditEntry[]; comments: WfComment[]; lastUpdated: string;
}

interface LegacyLPO {
  id: string; supplier: string; description: string; amount: number; status: string;
  date: string; dept: string; invoiceNo: string; createdBy: string;
  paymentStatus: string; closedDate: string;
}

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    'LPO Created': 'badge-blue', 'LPO Uploaded': 'badge-blue', 'LPO Available for Download': 'badge-green',
    'LPO Downloaded': 'badge-blue', 'Invoice Submitted': 'badge-blue', 'Invoice Under Review': 'badge-gold',
    'Invoice Returned': 'badge-orange', 'Invoice Approved': 'badge-green',
    'Payment Processing': 'badge-blue', 'Payment Completed': 'badge-green', 'Completed': 'badge-green',
    Draft: 'badge-gray', Submitted: 'badge-blue', Approved: 'badge-green', Rejected: 'badge-red',
    Pending: 'badge-gold', Processing: 'badge-blue', Paid: 'badge-green', Closed: 'badge-gray',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 9 }}>{s}</span>;
};

const payBadge = (s: string) => {
  const m: Record<string, string> = { Pending: 'badge-gold', Processing: 'badge-blue', Paid: 'badge-green' };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 9 }}>{s}</span>;
};

const sortDir = (k: string, d: 'asc' | 'desc') => `${k}:${d}`;

const sortFn = <T,>(items: T[], sortKey: string, extract: (item: T) => string | number): T[] => {
  const [k, d] = sortKey.split(':');
  const dir = d === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    const va = extract(a);
    const vb = extract(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va).localeCompare(String(vb)) * dir;
  });
};

interface LPOData {
  id: string;
  lpoNumber: string;
  requestId: string;
  requestTitle: string;
  type: string;
  vendorName: string;
  dept: string;
  requester: string;
  requesterName: string;
  lpoDate: string;
  lpoAmount: number;
  invoiceNumber: string;
  invoiceDate: string;
  paymentStatus: string;
  paymentMethod: string;
  paymentRef: string;
  paymentDate: string;
  status: WfStatus;
  lpoAttachment: string;
  lpoAttachmentName: string;
  invoiceAttachment: string;
  invoiceAttachmentName: string;
  lpoCreatedBy: string;
  lpoCreatedDate: string;
  lpoUploadedBy: string;
  lpoUploadedDate: string;
  lpoDownloadedBy: string;
  lpoDownloadedDate: string;
  invoiceUploadedBy: string;
  invoiceUploadedDate: string;
  invoiceAmount: number;
  invoiceVat: number;
  managerApproval: string;
  managerApprovedBy: string;
  managerApprovalDate: string;
  assignedTo: string;
  paidBy: string;
  history: AuditEntry[];
  comments: WfComment[];
  lastUpdated: string;
}

export default function LPOManagementSystem() {
  const { currentUser, addAuditLog } = useERP();

  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('lpoCreatedDate:desc');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filterLpoNum, setFilterLpoNum] = useState('');
  const [filterReqId, setFilterReqId] = useState('');
  const [filterVendor, setFilterVendor] = useState('');
  const [filterDept, setFilterDept] = useState('');
  const [filterRequester, setFilterRequester] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterPayStatus, setFilterPayStatus] = useState('');
  const [filterInvoice, setFilterInvoice] = useState('');
  const [selectedLpo, setSelectedLpo] = useState<LPOData | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [data, setData] = useState<LPOData[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [depts, setDepts] = useState<string[]>([]);

  const loadData = useCallback(() => {
    const items: LPOData[] = [];

    // Workflow requests with LPOs
    try {
      const raw = localStorage.getItem('fin_wf_reqs_v2');
      if (raw) {
        const reqs: WfRequest[] = JSON.parse(raw);
        reqs.filter(r => r.lpoNumber).forEach(r => {
          const paids = ['Payment Completed', 'Completed'].includes(r.status);
          items.push({
            id: r.id,
            lpoNumber: r.lpoNumber,
            requestId: r.id,
            requestTitle: r.title,
            type: r.type || '—',
            vendorName: r.vendorName || '—',
            dept: r.dept || '—',
            requester: r.submittedBy,
            requesterName: r.submittedName,
            lpoDate: r.lpoCreatedDate || r.date,
            lpoAmount: r.estimatedAmount || 0,
            invoiceNumber: r.invoiceNumber || '',
            invoiceDate: r.invoiceUploadedDate || '',
            paymentStatus: paids ? 'Paid' : r.status === 'Payment Processing' ? 'Processing' : r.status === 'Invoice Approved' ? 'Pending' : r.status === 'Payment Completed' ? 'Paid' : 'Pending',
            paymentMethod: r.paymentMethod || '',
            paymentRef: r.paymentRef || '',
            paymentDate: r.paymentDate || '',
            status: r.status,
            lpoAttachment: r.lpoAttachment || '',
            lpoAttachmentName: r.lpoAttachmentName || '',
            invoiceAttachment: r.invoiceAttachment || '',
            invoiceAttachmentName: r.invoiceAttachmentName || '',
            lpoCreatedBy: r.lpoCreatedBy || '',
            lpoCreatedDate: r.lpoCreatedDate || '',
            lpoUploadedBy: r.lpoUploadedBy || '',
            lpoUploadedDate: r.lpoUploadedDate || '',
            lpoDownloadedBy: r.lpoDownloadedBy || '',
            lpoDownloadedDate: r.lpoDownloadedDate || '',
            invoiceUploadedBy: r.invoiceUploadedBy || '',
            invoiceUploadedDate: r.invoiceUploadedDate || '',
            invoiceAmount: r.invoiceAmount || 0,
            invoiceVat: r.invoiceVat || 0,
            managerApproval: r.managerApproval || 'Pending',
            managerApprovedBy: r.managerApprovedBy || '',
            managerApprovalDate: r.managerApprovalDate || '',
            assignedTo: r.lpoCreatedBy || r.invoiceReviewedBy || '',
            paidBy: r.paidBy || '',
            comments: r.comments || [],
            history: r.history || [],
            lastUpdated: r.lastUpdated || r.date,
          });
        });
      }
    } catch {}

    // Legacy LPOs from fin_lpos_v2
    try {
      const raw = localStorage.getItem('fin_lpos_v2');
      if (raw) {
        const legacy: LegacyLPO[] = JSON.parse(raw);
        legacy.forEach(l => {
          items.push({
            id: l.id,
            lpoNumber: l.id,
            requestId: '',
            requestTitle: l.description || '',
            type: 'Legacy',
            vendorName: l.supplier || '—',
            dept: l.dept || '—',
            requester: '',
            requesterName: l.createdBy || '—',
            lpoDate: l.date || '',
            lpoAmount: l.amount || 0,
            invoiceNumber: l.invoiceNo || '',
            invoiceDate: '',
            paymentStatus: l.paymentStatus || 'Pending',
            paymentMethod: '',
            paymentRef: '',
            paymentDate: '',
            status: l.status as WfStatus,
            lpoAttachment: '',
            lpoAttachmentName: '',
            invoiceAttachment: '',
            invoiceAttachmentName: '',
            lpoCreatedBy: l.createdBy || '',
            lpoCreatedDate: l.date || '',
            lpoUploadedBy: '',
            lpoUploadedDate: '',
            lpoDownloadedBy: '',
            lpoDownloadedDate: '',
            invoiceUploadedBy: '',
            invoiceUploadedDate: '',
            invoiceAmount: 0,
            invoiceVat: 0,
            managerApproval: 'Pending',
            managerApprovedBy: '',
            managerApprovalDate: '',
            assignedTo: l.createdBy || '',
            paidBy: '',
            comments: [],
            history: [],
            lastUpdated: l.closedDate || l.date || '',
          });
        });
      }
    } catch {}

    // Merge duplicates (workflow takes priority)
    const seen = new Set<string>();
    const merged: LPOData[] = [];
    for (const item of items) {
      if (!seen.has(item.lpoNumber)) {
        seen.add(item.lpoNumber);
        merged.push(item);
      }
    }

    // Extract unique departments
    const dSet = new Set(merged.map(i => i.dept).filter(Boolean));
    setDepts(Array.from(dSet).sort());

    setData(merged);
  }, []);

  // Initial load + reactive polling + cross-tab sync
  useEffect(() => {
    loadData();
    const poll = setInterval(loadData, 3000);
    window.addEventListener('storage', loadData);
    return () => { clearInterval(poll); window.removeEventListener('storage', loadData); };
  }, [loadData]);

  // Filtered + searched
  const filtered = useMemo(() => {
    let items = [...data];

    // Global search
    if (search) {
      const q = search.toLowerCase();
      items = items.filter(i =>
        i.lpoNumber.toLowerCase().includes(q) ||
        i.requestId.toLowerCase().includes(q) ||
        i.requestTitle.toLowerCase().includes(q) ||
        i.vendorName.toLowerCase().includes(q) ||
        i.invoiceNumber.toLowerCase().includes(q)
      );
    }

    // Filters
    if (dateFrom) items = items.filter(i => (i.lpoDate || '') >= dateFrom);
    if (dateTo) items = items.filter(i => (i.lpoDate || '') <= dateTo);
    if (filterLpoNum) items = items.filter(i => i.lpoNumber.toLowerCase().includes(filterLpoNum.toLowerCase()));
    if (filterReqId) items = items.filter(i => i.requestId.toLowerCase().includes(filterReqId.toLowerCase()));
    if (filterVendor) items = items.filter(i => i.vendorName.toLowerCase().includes(filterVendor.toLowerCase()));
    if (filterDept) items = items.filter(i => i.dept === filterDept);
    if (filterRequester) items = items.filter(i => i.requesterName.toLowerCase().includes(filterRequester.toLowerCase()));
    if (filterStatus) items = items.filter(i => i.status === filterStatus);
    if (filterPayStatus) items = items.filter(i => i.paymentStatus === filterPayStatus);
    if (filterInvoice) items = items.filter(i => i.invoiceNumber.toLowerCase().includes(filterInvoice.toLowerCase()));

    // Sort
    const sortMap: Record<string, (i: LPOData) => string | number> = {
      type: i => i.type,
      lpoNumber: i => i.lpoNumber,
      requestId: i => i.requestId,
      requestTitle: i => i.requestTitle,
      vendorName: i => i.vendorName,
      dept: i => i.dept,
      requesterName: i => i.requesterName,
      lpoDate: i => i.lpoDate,
      lpoAmount: i => i.lpoAmount,
      invoiceNumber: i => i.invoiceNumber,
      paymentStatus: i => i.paymentStatus,
      status: i => i.status,
      assignedTo: i => i.assignedTo,
      managerApproval: i => i.managerApproval,
      lastUpdated: i => i.lastUpdated,
      lpoCreatedDate: i => i.lpoCreatedDate,
    };
    const extract = sortMap[sortKey.split(':')[0]] || (i => i.lpoCreatedDate);
    items = sortFn(items, sortKey, extract);

    return items;
  }, [data, search, sortKey, dateFrom, dateTo, filterLpoNum, filterReqId, filterVendor, filterDept, filterRequester, filterStatus, filterPayStatus, filterInvoice]);

  const totalPages = Math.ceil(filtered.length / pageSize);
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  // Stats
  const stats = useMemo(() => {
    const all = data;
    return {
      total: all.length,
      pendingLpo: all.filter(i => i.status === 'LPO Created' || i.status === 'LPO Uploaded' || i.status === 'LPO Available for Download').length,
      pendingInvoice: all.filter(i => i.status === 'Invoice Submitted' || i.status === 'Invoice Under Review').length,
      pendingPayment: all.filter(i => i.status === 'Invoice Approved').length,
      paid: all.filter(i => i.paymentStatus === 'Paid').length,
      closed: all.filter(i => i.status === 'Completed').length,
      totalValue: all.reduce((s, i) => s + i.lpoAmount, 0),
    };
  }, [data]);

  const toggleSort = (key: string) => {
    const [k, d] = sortKey.split(':');
    setSortKey(k === key ? `${key}:${d === 'asc' ? 'desc' : 'asc'}` : `${key}:desc`);
    setPage(1);
  };

  const sortIcon = (key: string) => {
    const [k, d] = sortKey.split(':');
    return k === key ? (d === 'asc' ? ' ▲' : ' ▼') : '';
  };

  const handlePrint = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html><head><title>LPO Report</title><style>
      body{font-family:Arial,sans-serif;font-size:12px;padding:20px}
      table{width:100%;border-collapse:collapse;margin-top:10px}
      th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}
      th{background:#f5f5f5}
      h1{font-size:18px;margin:0 0 5px}
      .summary{display:flex;gap:20px;margin-bottom:15px;flex-wrap:wrap}
      .card{background:#f9f9f9;border:1px solid #eee;border-radius:6px;padding:8px 14px;text-align:center}
      .val{font-size:18px;font-weight:700}
      .lbl{font-size:10px;color:#888}
    </style></head><body>
    <h1>LPO Management Report</h1>
    <p>Generated: ${now()}</p>
    <div class="summary">
      <div class="card"><div class="val">${stats.total}</div><div class="lbl">Total LPOs</div></div>
      <div class="card"><div class="val">${fc(stats.totalValue)}</div><div class="lbl">Total Value</div></div>
      <div class="card"><div class="val">${stats.pendingLpo}</div><div class="lbl">Pending LPOs</div></div>
      <div class="card"><div class="val">${stats.paid}</div><div class="lbl">Paid</div></div>
    </div>
    <table><thead><tr>
      <th>LPO No</th><th>Request</th><th>Vendor</th><th>Dept</th><th>Amount</th><th>Invoice</th><th>Payment</th><th>Status</th><th>Date</th>
    </tr></thead><tbody>
    ${filtered.map(i => `<tr>
      <td>${i.lpoNumber}</td>
      <td>${i.requestTitle || '—'}</td>
      <td>${i.vendorName}</td>
      <td>${i.dept}</td>
      <td>${fc(i.lpoAmount)}</td>
      <td>${i.invoiceNumber || '—'}</td>
      <td>${i.paymentStatus}</td>
      <td>${i.status}</td>
      <td>${toDate(i.lpoDate)}</td>
    </tr>`).join('')}
    </tbody></table></body></html>`);
    w.document.close();
    w.print();
  };

  const handleExportCsv = () => {
    const header = 'LPO Number,Request ID,Title,Vendor,Dept,Requester,LPO Date,Amount,Invoice No,Invoice Date,Payment Status,Status,Created,Updated';
    const rows = filtered.map(i =>
      `"${i.lpoNumber}","${i.requestId}","${i.requestTitle.replace(/"/g, '""')}","${i.vendorName.replace(/"/g, '""')}","${i.dept}","${i.requesterName.replace(/"/g, '""')}","${i.lpoDate}","${i.lpoAmount}","${i.invoiceNumber}","${toDate(i.invoiceDate)}","${i.paymentStatus}","${i.status}","${toDate(i.lpoCreatedDate)}","${toDate(i.lastUpdated)}"`
    ).join('\n');
    const blob = new Blob([`\uFEFF${header}\n${rows}`], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lpo_report_${today()}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
    addAuditLog({ user: currentUser?.username || '', action: 'Export LPO Report', module: 'Finance', ip: '127.0.0.1' });
  };

  const handleDelete = () => {
    if (selected.size === 0) return;
    if (!window.confirm(`Delete ${selected.size} selected LPO record(s)? This cannot be undone.`)) return;
    const toDelete = new Set(selected);
    // Remove from data state
    setData(prev => prev.filter(i => !toDelete.has(i.lpoNumber)));
    // Remove from localStorage — workflow requests
    try {
      const raw = localStorage.getItem('fin_wf_reqs_v2');
      if (raw) {
        const reqs = JSON.parse(raw);
        const updated = reqs.filter((r: any) => r.lpoNumber && !toDelete.has(r.lpoNumber));
        localStorage.setItem('fin_wf_reqs_v2', JSON.stringify(updated));
      }
    } catch {}
    // Remove from localStorage — legacy LPOs
    try {
      const raw = localStorage.getItem('fin_lpos_v2');
      if (raw) {
        const legacy = JSON.parse(raw);
        const updated = legacy.filter((l: any) => !toDelete.has(l.id));
        localStorage.setItem('fin_lpos_v2', JSON.stringify(updated));
      }
    } catch {}
    addAuditLog({ user: currentUser?.username || '', action: `Delete ${selected.size} LPO(s)`, module: 'Finance', ip: '127.0.0.1' });
    setSelected(new Set());
  };

  // ─── All unique statuses for filter dropdown ───
  const allStatuses = useMemo(() => {
    const s = new Set(data.map(i => i.status).filter(Boolean));
    return Array.from(s).sort();
  }, [data]);

  const allPayStatuses = useMemo(() => {
    const s = new Set(data.map(i => i.paymentStatus).filter(Boolean));
    return Array.from(s).sort();
  }, [data]);

  const clearFilters = () => {
    setDateFrom(''); setDateTo('');
    setFilterLpoNum(''); setFilterReqId(''); setFilterVendor('');
    setFilterDept(''); setFilterRequester(''); setFilterStatus('');
    setFilterPayStatus(''); setFilterInvoice('');
    setSearch('');
    setPage(1);
  };

  const hasFilters = dateFrom || dateTo || filterLpoNum || filterReqId || filterVendor || filterDept || filterRequester || filterStatus || filterPayStatus || filterInvoice;

  return (
    <div>
      {/* Dashboard Summary */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
        {[
          { label: 'Total LPOs', value: stats.total, color: '#005172' },
          { label: 'Total Value', value: fc(stats.totalValue), color: '#005172' },
          { label: 'Pending LPOs', value: stats.pendingLpo, color: '#D4A017' },
          { label: 'Pending Invoices', value: stats.pendingInvoice, color: '#C46A35' },
          { label: 'Pending Payments', value: stats.pendingPayment, color: '#A85622' },
          { label: 'Paid', value: stats.paid, color: '#16A34A' },
          { label: 'Closed', value: stats.closed, color: '#6B7280' },
        ].map(s => (
          <div key={s.label} className="kpi-card" style={{ minWidth: 100, flex: 1, borderTop: `3px solid ${s.color}` }}>
            <div className="kpi-value" style={{ color: s.color, fontSize: 18 }}>{s.value}</div>
            <div className="kpi-label" style={{ fontSize: 10 }}>{s.label}</div>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ flex: 1, minWidth: 200, position: 'relative' }}>
          <input className="form-input" style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: 13 }}
            placeholder="Search LPO No, Request ID, Title, Vendor, Invoice..."
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />
          <span style={{ position: 'absolute', left: 8, top: 8, fontSize: 14, color: '#9CA3AF' }}>🔍</span>
        </div>
        <button className="btn btn-sm btn-ghost" onClick={() => setShowFilters(!showFilters)}
          style={{ background: showFilters ? 'var(--border)' : undefined, fontSize: 11 }}>
          Filters {hasFilters ? `(${[dateFrom, dateTo, filterLpoNum, filterReqId, filterVendor, filterDept, filterRequester, filterStatus, filterPayStatus, filterInvoice].filter(Boolean).length})` : ''}
        </button>
        {hasFilters && <button className="btn btn-sm btn-ghost" onClick={clearFilters} style={{ fontSize: 11 }}>Clear</button>}
        <button className="btn btn-sm btn-ghost" onClick={handlePrint} style={{ fontSize: 11 }}>🖨️ Print</button>
        <button className="btn btn-sm btn-ghost" onClick={handleExportCsv} style={{ fontSize: 11 }}>📥 Export CSV</button>
        {selected.size > 0 && (
          <button className="btn btn-sm" style={{ background: '#A32A22', color: '#fff', fontSize: 11 }} onClick={handleDelete}>
            🗑️ Delete ({selected.size})
          </button>
        )}
        <span style={{ fontSize: 11, color: 'var(--text-sub)', marginLeft: 'auto' }}>{filtered.length} records</span>
      </div>

      {/* Advanced Filters */}
      {showFilters && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, padding: 12, background: 'var(--row-hover)', borderRadius: 8, fontSize: 12 }}>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Date From</label><input type="date" className="form-input" style={{ width: 130, padding: '4px 8px', fontSize: 11 }} value={dateFrom} onChange={e => { setDateFrom(e.target.value); setPage(1); }} /></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Date To</label><input type="date" className="form-input" style={{ width: 130, padding: '4px 8px', fontSize: 11 }} value={dateTo} onChange={e => { setDateTo(e.target.value); setPage(1); }} /></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>LPO No</label><input className="form-input" style={{ width: 120, padding: '4px 8px', fontSize: 11 }} placeholder="LPO-..." value={filterLpoNum} onChange={e => { setFilterLpoNum(e.target.value); setPage(1); }} /></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Request ID</label><input className="form-input" style={{ width: 120, padding: '4px 8px', fontSize: 11 }} placeholder="FINWF-..." value={filterReqId} onChange={e => { setFilterReqId(e.target.value); setPage(1); }} /></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Vendor</label><input className="form-input" style={{ width: 140, padding: '4px 8px', fontSize: 11 }} placeholder="Vendor name" value={filterVendor} onChange={e => { setFilterVendor(e.target.value); setPage(1); }} /></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Department</label><select className="form-select" style={{ width: 130, padding: '4px 8px', fontSize: 11 }} value={filterDept} onChange={e => { setFilterDept(e.target.value); setPage(1); }}><option value="">All</option>{depts.map(d => <option key={d}>{d}</option>)}</select></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Requester</label><input className="form-input" style={{ width: 130, padding: '4px 8px', fontSize: 11 }} placeholder="Name" value={filterRequester} onChange={e => { setFilterRequester(e.target.value); setPage(1); }} /></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Status</label><select className="form-select" style={{ width: 140, padding: '4px 8px', fontSize: 11 }} value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}><option value="">All</option>{allStatuses.map(s => <option key={s}>{s}</option>)}</select></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Payment</label><select className="form-select" style={{ width: 120, padding: '4px 8px', fontSize: 11 }} value={filterPayStatus} onChange={e => { setFilterPayStatus(e.target.value); setPage(1); }}><option value="">All</option>{allPayStatuses.map(s => <option key={s}>{s}</option>)}</select></div>
          <div><label style={{ display: 'block', fontSize: 9, fontWeight: 600, marginBottom: 2 }}>Invoice No</label><input className="form-input" style={{ width: 120, padding: '4px 8px', fontSize: 11 }} placeholder="INV-..." value={filterInvoice} onChange={e => { setFilterInvoice(e.target.value); setPage(1); }} /></div>
        </div>
      )}

      {/* Table */}
      <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid var(--border)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#1e293b', color: '#fff' }}>
              <th style={{ padding: '10px 8px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                <input type="checkbox" onChange={e => { if (e.target.checked) setSelected(new Set(paged.map(i => i.lpoNumber))); else setSelected(new Set()); }} checked={paged.length > 0 && paged.every(i => selected.has(i.lpoNumber))} />
              </th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('type')}>Type{sortIcon('type')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('requestTitle')}>Title{sortIcon('requestTitle')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('requesterName')}>Requester{sortIcon('requesterName')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('dept')}>Dept{sortIcon('dept')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('vendorName')}>Vendor{sortIcon('vendorName')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('lpoDate')}>Date{sortIcon('lpoDate')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('lpoDate')}>Req Date{sortIcon('lpoDate')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('lpoNumber')}>LPO #{sortIcon('lpoNumber')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', whiteSpace: 'nowrap' }}>LPO Doc</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('invoiceNumber')}>Invoice #{sortIcon('invoiceNumber')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'right', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('lpoAmount')}>Amount{sortIcon('lpoAmount')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('status')}>Status{sortIcon('status')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('assignedTo')}>Assigned To{sortIcon('assignedTo')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('managerApproval')}>Mgr Approval{sortIcon('managerApproval')}</th>
              <th style={{ padding: '10px 12px', textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap' }} onClick={() => toggleSort('lastUpdated')}>Updated{sortIcon('lastUpdated')}</th>
            </tr>
          </thead>
          <tbody>
            {paged.length === 0 ? (
              <tr><td colSpan={16} style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)', fontSize: 13 }}>No LPO records found.</td></tr>
            ) : paged.map((i, idx) => (
              <tr key={i.lpoNumber}
                style={{ cursor: 'pointer', background: idx % 2 === 0 ? '#fff' : '#F8FAFC', transition: 'background 0.15s' }}
                onMouseEnter={e => (e.currentTarget.style.background = '#E2E8F0')}
                onMouseLeave={e => (e.currentTarget.style.background = idx % 2 === 0 ? '#fff' : '#F8FAFC')}
                onClick={() => setSelectedLpo(i)}
              >
                <td style={{ padding: '8px 8px', textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                  <input type="checkbox" checked={selected.has(i.lpoNumber)} onChange={e => { const s = new Set(selected); if (e.target.checked) s.add(i.lpoNumber); else s.delete(i.lpoNumber); setSelected(s); }} />
                </td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{i.type || '—'}</td>
                <td style={{ padding: '8px 12px', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.requestTitle || '—'}</td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{i.requesterName || '—'}</td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{i.dept}</td>
                <td style={{ padding: '8px 12px' }}><span style={{ background: '#F0F9FF', color: '#005172', padding: '2px 8px', borderRadius: 10, fontSize: 10 }}>{i.vendorName}</span></td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{toDate(i.lpoDate)}</td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{toDate(i.lpoDate)}</td>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 11, fontWeight: 600, color: '#005172' }}>{i.lpoNumber}</td>
                <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                  {i.lpoAttachment ? (
                    <a href={i.lpoAttachment} download={i.lpoAttachmentName} onClick={e => e.stopPropagation()}
                      style={{ color: '#005172', fontSize: 10, textDecoration: 'underline' }}>View</a>
                  ) : <span style={{ color: '#D1D5DB', fontSize: 10 }}>—</span>}
                </td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{i.invoiceNumber || '—'}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontFamily: 'monospace', fontSize: 11, fontWeight: 600 }}>{fc(i.lpoAmount)}</td>
                <td style={{ padding: '8px 12px' }}>{statusBadge(i.status)}</td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{i.assignedTo || '—'}</td>
                <td style={{ padding: '8px 12px' }}><span className={`badge ${i.managerApproval === 'Approved' ? 'badge-green' : i.managerApproval === 'Rejected' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 9 }}>{i.managerApproval}</span></td>
                <td style={{ padding: '8px 12px', fontSize: 11 }}>{toDate(i.lastUpdated)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 4, marginTop: 12, fontSize: 12 }}>
          <button className="btn btn-sm btn-ghost" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>◀</button>
          {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
            let p: number;
            if (totalPages <= 7) p = i + 1;
            else if (page <= 4) p = i + 1;
            else if (page >= totalPages - 3) p = totalPages - 6 + i;
            else p = page - 3 + i;
            return (
              <button key={p} className={`btn btn-sm ${p === page ? 'btn-primary' : 'btn-ghost'}`}
                onClick={() => setPage(p)} style={{ minWidth: 28, padding: '4px 6px', fontSize: 11 }}>
                {p}
              </button>
            );
          })}
          <button className="btn btn-sm btn-ghost" disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>▶</button>
          <span style={{ marginLeft: 8, color: 'var(--text-sub)', fontSize: 11 }}>Page {page} of {totalPages}</span>
        </div>
      )}

      {/* Detail Modal */}
      {selectedLpo && (
        <div className="modal-overlay" onClick={() => setSelectedLpo(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 720, maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="form-head">
              <div className="form-title">LPO Detail — {selectedLpo.lpoNumber}</div>
              <button className="form-close" onClick={() => setSelectedLpo(null)}>✕</button>
            </div>
            <div className="form-body" style={{ fontSize: 12 }}>
              {/* Summary row */}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
                <div style={{ flex: 1, minWidth: 140, padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 9, fontWeight: 600, color: '#888', textTransform: 'uppercase' }}>Status</div>
                  <div style={{ marginTop: 4 }}>{statusBadge(selectedLpo.status)}</div>
                </div>
                <div style={{ flex: 1, minWidth: 140, padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 9, fontWeight: 600, color: '#888', textTransform: 'uppercase' }}>Payment</div>
                  <div style={{ marginTop: 4 }}>{payBadge(selectedLpo.paymentStatus)}</div>
                </div>
                <div style={{ flex: 1, minWidth: 140, padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 9, fontWeight: 600, color: '#888', textTransform: 'uppercase' }}>Amount</div>
                  <div style={{ marginTop: 4, fontFamily: 'monospace', fontWeight: 700, fontSize: 15, color: '#005172' }}>{fc(selectedLpo.lpoAmount)}</div>
                </div>
                <div style={{ flex: 1, minWidth: 140, padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 9, fontWeight: 600, color: '#888', textTransform: 'uppercase' }}>Updated</div>
                  <div style={{ marginTop: 4, fontSize: 11 }}>{toDate(selectedLpo.lastUpdated)}</div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                {/* Request Information */}
                <div style={{ padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Request Information</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '3px 8px', fontSize: 11 }}>
                    <span style={{ color: '#888' }}>ID:</span><span style={{ fontFamily: 'monospace' }}>{selectedLpo.requestId || '—'}</span>
                    <span style={{ color: '#888' }}>Title:</span><span style={{ fontWeight: 600 }}>{selectedLpo.requestTitle || '—'}</span>
                    <span style={{ color: '#888' }}>Requester:</span><span>{selectedLpo.requesterName || '—'}</span>
                    <span style={{ color: '#888' }}>Department:</span><span>{selectedLpo.dept || '—'}</span>
                  </div>
                </div>

                {/* Vendor Information */}
                <div style={{ padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Vendor Information</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '3px 8px', fontSize: 11 }}>
                    <span style={{ color: '#888' }}>Name:</span><span style={{ fontWeight: 600 }}>{selectedLpo.vendorName}</span>
                    <span style={{ color: '#888' }}>Amount:</span><span style={{ fontFamily: 'monospace' }}>{fc(selectedLpo.lpoAmount)}</span>
                  </div>
                </div>

                {/* LPO Details */}
                <div style={{ padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>LPO Details</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '3px 8px', fontSize: 11 }}>
                    <span style={{ color: '#888' }}>LPO No:</span><span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{selectedLpo.lpoNumber}</span>
                    <span style={{ color: '#888' }}>Created:</span><span>{toDate(selectedLpo.lpoCreatedDate)}</span>
                    <span style={{ color: '#888' }}>Created By:</span><span>{selectedLpo.lpoCreatedBy || '—'}</span>
                    <span style={{ color: '#888' }}>Uploaded:</span><span>{toDate(selectedLpo.lpoUploadedDate)}</span>
                    <span style={{ color: '#888' }}>Uploaded By:</span><span>{selectedLpo.lpoUploadedBy || '—'}</span>
                    <span style={{ color: '#888' }}>Downloaded:</span><span>{toDate(selectedLpo.lpoDownloadedDate)}{selectedLpo.lpoDownloadedBy ? ` by ${selectedLpo.lpoDownloadedBy}` : ''}</span>
                  </div>
                </div>

                {/* Invoice Information */}
                <div style={{ padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Invoice Information</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '3px 8px', fontSize: 11 }}>
                    <span style={{ color: '#888' }}>Invoice No:</span><span>{selectedLpo.invoiceNumber || '—'}</span>
                    <span style={{ color: '#888' }}>Amount:</span><span style={{ fontFamily: 'monospace' }}>{selectedLpo.invoiceAmount ? fc(selectedLpo.invoiceAmount) : '—'}</span>
                    <span style={{ color: '#888' }}>VAT:</span><span style={{ fontFamily: 'monospace' }}>{selectedLpo.invoiceVat ? fc(selectedLpo.invoiceVat) : '—'}</span>
                    <span style={{ color: '#888' }}>Uploaded:</span><span>{toDate(selectedLpo.invoiceUploadedDate)}{selectedLpo.invoiceUploadedBy ? ` by ${selectedLpo.invoiceUploadedBy}` : ''}</span>
                  </div>
                </div>

                {/* Payment Information */}
                <div style={{ padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Payment Information</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '3px 8px', fontSize: 11 }}>
                    <span style={{ color: '#888' }}>Method:</span><span>{selectedLpo.paymentMethod || '—'}</span>
                    <span style={{ color: '#888' }}>Reference:</span><span style={{ fontFamily: 'monospace' }}>{selectedLpo.paymentRef || '—'}</span>
                    <span style={{ color: '#888' }}>Date:</span><span>{toDate(selectedLpo.paymentDate)}</span>
                    <span style={{ color: '#888' }}>Processed By:</span><span>{selectedLpo.paidBy || '—'}</span>
                  </div>
                </div>

                {/* Approval History */}
                <div style={{ padding: 10, background: '#F8FAFC', borderRadius: 6, border: '1px solid var(--border)' }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Approval History</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '3px 8px', fontSize: 11 }}>
                    <span style={{ color: '#888' }}>Manager:</span><span>{selectedLpo.managerApprovedBy ? `Approved by ${selectedLpo.managerApprovedBy} on ${toDate(selectedLpo.managerApprovalDate)}` : '—'}</span>
                    <span style={{ color: '#888' }}>LPO Created:</span><span>{selectedLpo.lpoCreatedBy ? `${selectedLpo.lpoCreatedBy} on ${toDate(selectedLpo.lpoCreatedDate)}` : '—'}</span>
                    <span style={{ color: '#888' }}>LPO Uploaded:</span><span>{selectedLpo.lpoUploadedBy ? `${selectedLpo.lpoUploadedBy} on ${toDate(selectedLpo.lpoUploadedDate)}` : '—'}</span>
                    <span style={{ color: '#888' }}>Invoice:</span><span>{selectedLpo.invoiceUploadedBy ? `Uploaded by ${selectedLpo.invoiceUploadedBy} on ${toDate(selectedLpo.invoiceUploadedDate)}` : '—'}</span>
                    <span style={{ color: '#888' }}>Paid:</span><span>{selectedLpo.paidBy ? `By ${selectedLpo.paidBy} on ${toDate(selectedLpo.paymentDate)}` : '—'}</span>
                  </div>
                </div>
              </div>

              {/* Documents */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Documents</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  {selectedLpo.lpoAttachment ? (
                    <div style={{ background: '#D1FAE5', border: '1px solid #A7F3D0', borderRadius: 6, padding: '10px 14px', flex: 1, minWidth: 200 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: '#065F46', marginBottom: 4 }}>Signed LPO</div>
                      <a href={selectedLpo.lpoAttachment} download={selectedLpo.lpoAttachmentName}
                        style={{ color: '#005172', fontWeight: 600, textDecoration: 'underline', fontSize: 12 }}>{selectedLpo.lpoAttachmentName}</a>
                    </div>
                  ) : null}
                  {selectedLpo.invoiceAttachment ? (
                    <div style={{ background: '#FEF3C7', border: '1px solid #FDE68A', borderRadius: 6, padding: '10px 14px', flex: 1, minWidth: 200 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, color: '#92400E', marginBottom: 4 }}>Supplier Invoice</div>
                      <a href={selectedLpo.invoiceAttachment} download={selectedLpo.invoiceAttachmentName}
                        style={{ color: '#005172', fontWeight: 600, textDecoration: 'underline', fontSize: 12 }}>{selectedLpo.invoiceAttachmentName}</a>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Activity Timeline */}
              {selectedLpo.history.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Activity Timeline</div>
                  <div style={{ maxHeight: 180, overflowY: 'auto', padding: '4px 0' }}>
                    {selectedLpo.history.map((h, i) => (
                      <div key={i} style={{ display: 'flex', gap: 10, padding: '3px 8px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 14 }}>
                          <div style={{ width: 6, height: 6, borderRadius: '50%', background: '#005172', flexShrink: 0 }} />
                          {i < selectedLpo.history.length - 1 && <div style={{ width: 1, flex: 1, background: 'var(--border)', marginTop: 2 }} />}
                        </div>
                        <div style={{ flex: 1, fontSize: 10 }}>
                          <div style={{ fontWeight: 600, color: 'var(--text)' }}>{h.action}</div>
                          <div style={{ color: 'var(--text-sub)' }}>{h.userName} — {h.date}</div>
                          {h.details && <div style={{ color: 'var(--text-sub)', fontStyle: 'italic', fontSize: 9 }}>{h.details}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Comments */}
              {selectedLpo.comments.length > 0 && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#005172', marginBottom: 8 }}>Comments</div>
                  <div style={{ maxHeight: 140, overflowY: 'auto' }}>
                    {selectedLpo.comments.map((c, i) => (
                      <div key={c.id || i} style={{ padding: '6px 10px', background: '#F9FAFB', borderRadius: 6, marginBottom: 4, borderLeft: '3px solid #005172' }}>
                        <div style={{ fontSize: 10, fontWeight: 600 }}>{c.userName || c.user} <span style={{ fontWeight: 400, color: '#888' }}>— {c.date}</span></div>
                        <div style={{ fontSize: 11, marginTop: 2 }}>{c.text}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Action buttons */}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                {selectedLpo.lpoAttachment && (
                  <a href={selectedLpo.lpoAttachment} download={selectedLpo.lpoAttachmentName}>
                    <button className="btn btn-sm btn-primary">📄 Download LPO</button>
                  </a>
                )}
                {selectedLpo.invoiceAttachment && (
                  <a href={selectedLpo.invoiceAttachment} download={selectedLpo.invoiceAttachmentName}>
                    <button className="btn btn-sm btn-primary">📄 Download Invoice</button>
                  </a>
                )}
                <button className="btn btn-sm btn-ghost" onClick={handlePrint}>🖨️ Print</button>
                <button className="btn btn-sm btn-ghost" onClick={() => setSelectedLpo(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
