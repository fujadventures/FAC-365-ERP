'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import EmployeeFolders from './EmployeeFolders';
import CompactHRActions from './CompactHRActions';
import { apiFetch } from '@/lib/api-client';
import type { Employee, EmployeeDocument } from '@/types';
import {
  EMP_DOC_CATEGORIES,
  EXPIRING_SOON_DAYS,
  MAX_EMPLOYEE_FILE_BYTES,
  REQUIRED_DOC_CATEGORIES,
  canManageEmployeeDocs,
  completenessFor,
  daysToExpiry,
  docStatus,
  fileExtension,
  formatFileSize,
  isSensitiveCategory,
  type DocViewer,
} from '@/lib/employee-docs';

/**
 * Employee File Management — central document workspace.
 *
 * All bytes live in private storage and are only reachable through
 * /api/hr/documents/[id] (permission check + audit). This component never
 * renders a storage path and never links directly to a file.
 */

interface Props {
  employees: Employee[];
  documents: EmployeeDocument[];
  loading: boolean;
  loadError: string;
  reload: () => void;
  currentUser?: DocViewer | null;
  th: React.CSSProperties;
  initialEmpId?: string | null;
  onOpenRequests: () => void;
}

interface UploadForm {
  empId: string;
  category: string;
  name: string;
  docNumber: string;
  issueDate: string;
  expiryDate: string;
  notes: string;
  description: string;
}

const emptyForm: UploadForm = {
  empId: '', category: EMP_DOC_CATEGORIES[0], name: '', docNumber: '',
  issueDate: '', expiryDate: '', notes: '', description: '',
};

const STATUS_STYLE: Record<string, { bg: string; fg: string }> = {
  Valid: { bg: '#E8F4EB', fg: '#187A48' },
  'Expiring Soon': { bg: '#F7F3DC', fg: '#A85622' },
  Expired: { bg: '#FDE8E5', fg: '#A32A22' },
  'No Expiry': { bg: '#F2F1ED', fg: '#465761' },
  Replaced: { bg: '#F2F1ED', fg: '#767266' },
  Active: { bg: '#E8F4EB', fg: '#187A48' },
};

const statusChip = (status: string) => {
  const s = STATUS_STYLE[status] || STATUS_STYLE['No Expiry'];
  return (
    <span style={{
      display: 'inline-block', padding: '2px 8px', borderRadius: 999,
      fontSize: 12, fontWeight: 700, letterSpacing: '.02em',
      background: s.bg, color: s.fg, whiteSpace: 'nowrap',
    }}>{status}</span>
  );
};

const fmtDate = (v?: string) => (v ? String(v).slice(0, 10) : '—');
const todayISO = () => new Date().toISOString().slice(0, 10);

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name || 'document';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportCsv(name: string, header: string[], rows: unknown[][]) {
  const csv = [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), name);
}

export default function EmployeeDocumentsCenter({
  employees, documents, loading, loadError, reload, currentUser, th, initialEmpId, onOpenRequests,
}: Props) {
  const canManage = canManageEmployeeDocs(currentUser);
  const manageOnly = canManage;

  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [expiryWindow, setExpiryWindow] = useState(0);
  const [empFilter, setEmpFilter] = useState(initialEmpId || (typeof window!=='undefined'?new URLSearchParams(window.location.search).get('employee'):null) || 'all');
  const [focusedDoc,setFocusedDoc]=useState(typeof window!=='undefined'?new URLSearchParams(window.location.search).get('document')||'':'');
  const [share,setShare]=useState<{title:string;url:string}|null>(null),[copied,setCopied]=useState(false);
  const [sort, setSort] = useState<'upload' | 'expiry' | 'employee' | 'title'>('upload');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [modalOpen, setModalOpen] = useState(false);
  const [replacing, setReplacing] = useState<EmployeeDocument | null>(null);
  const [form, setForm] = useState<UploadForm>(emptyForm);
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => { if (initialEmpId) setEmpFilter(initialEmpId); }, [initialEmpId]);
  useEffect(() => { setPage(1); }, [q, category, status, expiryWindow, empFilter, sort]);

  const employeesById = useMemo(() => {
    const m = new Map<string, Employee>();
    employees.forEach(e => m.set(String(e.id), e));
    return m;
  }, [employees]);

  // Show the 10 canonical categories plus any legacy category that actually
  // has documents on file (so historical rows stay reachable).
  const categoryOptions = useMemo(() => {
    const legacy = Array.from(new Set(
      documents.map(d => d.category).filter(c => c && !(EMP_DOC_CATEGORIES as readonly string[]).includes(c)),
    ));
    return [...EMP_DOC_CATEGORIES, ...legacy];
  }, [documents,empFilter]);

  const nameOf = (empId: string) => {
    const e = employeesById.get(String(empId));
    return e?.name || documents.find(d => d.empId === empId)?.employeeName || empId;
  };

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const rows = documents.filter(d => {
      if (empFilter !== 'all' && d.empId !== empFilter) return false;
      if(focusedDoc&&d.id!==focusedDoc)return false;
      if (category !== 'all' && d.category !== category) return false;
      const computed = docStatus(d.expiryDate);
      if (status !== 'all' && computed !== status && d.status !== status) return false;
      if (expiryWindow > 0) {
        const n = daysToExpiry(d.expiryDate);
        if (n === null || n < 0 || n > expiryWindow) return false;
      }
      if (needle) {
        const hay = [d.name, d.docNumber, d.category, d.description, d.notes, d.fileName, d.employeeName, nameOf(d.empId)]
          .join(' ').toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
    const sorted = [...rows];
    sorted.sort((a, b) => {
      if (sort === 'expiry') return String(a.expiryDate || '9999').localeCompare(String(b.expiryDate || '9999'));
      if (sort === 'employee') return nameOf(a.empId).localeCompare(nameOf(b.empId));
      if (sort === 'title') return String(a.name).localeCompare(String(b.name));
      return String(b.uploadDate || '').localeCompare(String(a.uploadDate || ''));
    });
    return sorted;
  }, [documents, empFilter, category, status, expiryWindow, q, sort, employeesById,focusedDoc]);

  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));

  const stats = useMemo(() => {
    const live = documents.filter(d => d.status !== 'Replaced'&&(empFilter==='all'||d.empId===empFilter));
    return {
      total: live.length,
      expiring: live.filter(d => docStatus(d.expiryDate) === 'Expiring Soon').length,
      expired: live.filter(d => docStatus(d.expiryDate) === 'Expired').length,
      covered: new Set(live.map(d => d.empId)).size,
    };
  }, [documents]);

  const completeness = useMemo(
    () => employees
      .map(e => completenessFor(e, documents.filter(d => d.status !== 'Replaced')))
      .sort((a, b) => a.pct - b.pct || a.empName.localeCompare(b.empName)),
    [employees, documents],
  );

  const openUpload = (empId?: string, replace?: EmployeeDocument) => {
    if (!canManage) return;
    setFormError('');
    setNotice('');
    if (replace) {
      setReplacing(replace);
      setForm({
        empId: replace.empId,
        category: replace.category,
        name: replace.name,
        docNumber: replace.docNumber || '',
        issueDate: replace.issueDate || '',
        expiryDate: replace.expiryDate || '',
        notes: replace.notes || '',
        description: replace.description || '',
      });
    } else {
      setReplacing(null);
      setForm({ ...emptyForm, empId: empId || (initialEmpId && initialEmpId !== 'all' ? initialEmpId : '') });
    }
    setFile(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (busy) return;
    setModalOpen(false);
    setReplacing(null);
    setFile(null);
    setForm(emptyForm);
    setFormError('');
  };

  const pickFile = (f: File | null | undefined) => {
    if (!f) return;
    if (f.size > MAX_EMPLOYEE_FILE_BYTES) {
      setFormError(`File is too large — maximum ${MAX_EMPLOYEE_FILE_BYTES / (1024 * 1024)} MB.`);
      return;
    }
    setFormError('');
    setFile(f);
    // Title defaults to a friendly version of the file name.
    const base = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    setForm(prev => ({ ...prev, name: prev.name || base }));
  };

  const submit = async () => {
    if (busy) return;
    const skipCategory = isSensitiveCategory(form.category) && !canManage;
    if (!form.empId) return setFormError('Select the employee this document belongs to.');
    if (!form.category) return setFormError('Select a document category.');
    if (!form.name.trim()) return setFormError('Enter a document title.');
    if (!file) return setFormError('Attach the document file.');
    if (skipCategory) return setFormError('You are not authorised to add this document category.');
    if (!fileExtension(file.name) || !['pdf', 'jpg', 'jpeg', 'png', 'webp', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt'].includes(fileExtension(file.name))) {
      return setFormError('Unsupported file type. Allowed: PDF, JPG, PNG, WEBP, DOC/DOCX, XLS/XLSX, CSV, TXT.');
    }
    if (form.issueDate && form.expiryDate && form.expiryDate < form.issueDate) {
      return setFormError('Expiry date cannot be earlier than the issue date.');
    }

    const targetEmpId = form.empId;
    const targetName = form.name.trim() || file.name;
    const wasReplacing = !!replacing;

    setBusy(true);
    setFormError('');
    try {
      const fd = new FormData();
      fd.append('empId', form.empId);
      fd.append('category', form.category);
      fd.append('name', targetName);
      fd.append('docNumber', form.docNumber.trim());
      fd.append('issueDate', form.issueDate);
      fd.append('expiryDate', form.expiryDate);
      fd.append('notes', form.notes.trim());
      fd.append('description', form.description.trim());
      fd.append('file', file);
      if (replacing) fd.append('replaceId', replacing.id);

      const res = await apiFetch('/api/hr/documents', { method: 'POST', body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && (data.error || data.message)) || `Upload failed (HTTP ${res.status}).`);

      setModalOpen(false);
      setReplacing(null);
      setFile(null);
      setForm(emptyForm);
      setNotice(`${wasReplacing ? 'Replaced' : 'Added'} "${targetName}" for ${nameOf(targetEmpId)}.`);
      reload();
    } catch (e) {
      setFormError((e as Error).message || 'Could not save the document.');
    } finally {
      setBusy(false);
    }
  };

  const openFile = async (doc: EmployeeDocument, mode: 'preview' | 'download' | 'print') => {
    const printWindow=mode==='print'?window.open('','_blank'):null;
    try {
      const res = await apiFetch(`/api/hr/documents/${encodeURIComponent(doc.id)}?mode=${mode==='print'?'preview':mode}`);
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        printWindow?.close();
        alert((data && (data.error || data.message)) || 'You cannot open this document.');
        return;
      }
      const blob = await res.blob();
      const name = doc.fileName || doc.name || 'document';
      const mime = blob.type || doc.fileType || '';
      if(mode==='print'){if(!printWindow){alert('Allow pop-ups to print this document.');return;}if(!mime.includes('pdf')&&!mime.startsWith('image/')){printWindow.close();alert('Download this file and print it from its original application.');return;}const url=URL.createObjectURL(blob);printWindow.opener=null;printWindow.addEventListener('load',()=>{printWindow.focus();printWindow.print()},{once:true});printWindow.location.href=url;setTimeout(()=>URL.revokeObjectURL(url),120000);return;}
      if (mode === 'preview' && (mime.includes('pdf') || mime.startsWith('image/') || mime.startsWith('text/'))) {
        const url = URL.createObjectURL(blob);
        const win = window.open(url, '_blank', 'noopener');
        if (!win) downloadBlob(blob, name);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        downloadBlob(blob, name);
      }
    } catch {
      printWindow?.close();alert('Could not reach the document service.');
    }
  };

  const removeDoc = async (doc: EmployeeDocument) => {
    if (!canManage) return;
    if (!confirm(`Delete "${doc.name}" for ${nameOf(doc.empId)}?\n\nThe file is removed from private storage and the deletion is recorded in the audit log.`)) return;
    try {
      const res = await apiFetch(`/api/hr/documents/${encodeURIComponent(doc.id)}`, { method: 'DELETE' });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && (data.error || data.message)) || 'Delete failed.');
      setNotice(`Deleted "${doc.name}".`);
      reload();
    } catch (e) {
      alert((e as Error).message || 'Could not delete the document.');
    }
  };

  const exportFiltered = () => {
    exportCsv(
      `employee-documents-${todayISO()}.csv`,
      ['Employee ID', 'Employee', 'Department', 'Document', 'Category', 'Document No', 'Issue Date', 'Status', 'Version', 'File', 'Size', 'Uploaded By', 'Uploaded On'],
      filtered.map(d => [
        d.empId, nameOf(d.empId), employeesById.get(d.empId)?.dept || '',
        d.name, d.category, d.docNumber, d.issueDate, docStatus(d.expiryDate),
        d.version, d.fileName || '', d.fileSize ? formatFileSize(d.fileSize) : '',
        d.uploadedBy, String(d.uploadDate || '').slice(0, 10),
      ]),
    );
  };

  const exportCompleteness = () => {
    exportCsv(
      `employee-document-completeness-${todayISO()}.csv`,
      ['Employee ID', 'Employee', 'Department', 'Required Present', 'Required Total', 'Completeness %', 'Total Documents', 'Missing Categories'],
      completeness.map(c => [c.empId, c.empName, c.dept, c.requiredPresent, c.requiredTotal, `${c.pct}%`, c.total, c.missing.join(' | ')]),
    );
  };

  const printRegister = () => {
    const escape=(value:unknown)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
    const rows = filtered.map(d => `<tr><td>${escape(nameOf(d.empId))}<br><span style="color:#666;font-size:12px">${escape(d.empId)}</span></td><td>${escape(d.name)}</td><td>${escape(d.category)}</td><td>${escape(d.docNumber||'—')}</td><td>${escape(fmtDate(d.issueDate))}</td><td>${escape(docStatus(d.expiryDate))}</td><td>v${escape(d.version)}</td></tr>`).join('');
    const html = `<html><head><title>Employee Documents</title><style>body{font-family:Segoe UI,Arial,sans-serif;padding:24px;color:#111}h1{color:#005172;font-size:20px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#DAD7CB}</style></head><body><h1>FAC 360 ERP — Employee Documents</h1><p style="font-size:12px;color:#666">Generated ${new Date().toLocaleString()} · ${filtered.length} document(s)</p><table><thead><tr><th>Employee</th><th>Document</th><th>Category</th><th>Number</th><th>Issue</th><th>Status</th><th>Version</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  const canStandalone = (d: EmployeeDocument) => docStatus(d.expiryDate);

  const folderEmployees=employees.filter(e=>canManage||documents.some(d=>d.empId===e.id)||(!!currentUser?.email&&e.email?.toLowerCase()===currentUser.email.toLowerCase()));
  const folder=folderEmployees.find(e=>e.id===empFilter);
  const openFolder=(emp:Employee)=>{setEmpFilter(emp.id);setFocusedDoc('');setQ('');setCategory('all');setStatus('all');setExpiryWindow(0);};
  const secureShare=(doc?:EmployeeDocument)=>{const url=new URL('/hr/documents',window.location.origin);url.searchParams.set('employee',doc?.empId||empFilter);if(doc)url.searchParams.set('document',doc.id);setCopied(false);setShare({title:doc?.name||((folder?.name||'Employee')+' document folder'),url:url.toString()});};
  if(empFilter==='all')return <section><div className="section-label">Employee Document Folders</div><p style={{fontSize:12,color:'var(--text-sub)'}}>Open an employee folder to upload, search, preview, download, print or share secure links. Folders use the existing employee records; documents remain in private storage.</p>{loadError&&<p role="alert">{loadError} <button className="btn-sm btn-outline" onClick={reload}>Retry</button></p>}{loading&&<p role="status">Loading authorised documents…</p>}<EmployeeFolders mode="documents" employees={folderEmployees} departments={[...new Set(folderEmployees.map(e=>e.dept))]} documentCount={id=>documents.filter(d=>d.empId===id&&d.status!=='Replaced').length} canEdit={false} onEdit={()=>{}} onDocuments={openFolder}/></section>;
  if(!folder&&!loading)return <section><button className="btn-sm btn-outline" onClick={()=>setEmpFilter('all')}>Back to employee folders</button><p role="alert">This employee folder is unavailable or you do not have permission to view it.</p></section>;
  return (
    <>
      {share&&<div className="modal-overlay" onClick={()=>setShare(null)}><div className="modal" role="dialog" aria-modal="true" aria-label="Share secure employee document link" style={{padding:24,maxWidth:600}} onClick={e=>e.stopPropagation()}><h3>Share secure link</h3><p>{share.title}</p><p>Recipients must sign in and already have permission to access this employee document. This link does not grant access or make the file public.</p><label>Secure link<input readOnly className="form-input" value={share.url} onFocus={e=>e.target.select()}/></label><button className="btn-primary" onClick={async()=>{try{await navigator.clipboard.writeText(share.url);setCopied(true)}catch{setNotice('Select and copy the link manually.')}}}>{copied?'Copied':'Copy link'}</button><button className="btn-sm btn-outline" onClick={()=>setShare(null)}>Close sharing</button></div></div>}
      <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',marginBottom:16,flexWrap:'wrap'}}><button className="btn-sm btn-outline" onClick={()=>{setEmpFilter('all');setFocusedDoc('');setQ('');}}>← Employee folders</button><strong>{folder?.name||empFilter} · {empFilter}</strong><button className="btn-sm btn-outline" onClick={()=>secureShare()}>Share folder link</button></div>
      {focusedDoc&&<p>Shared document selected. <button className="btn-sm btn-outline" onClick={()=>setFocusedDoc('')}>Show all folder documents</button></p>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div className="section-label" style={{ margin: 0 }}>Employee Files &amp; Documents</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 3 }}>
            Private per-employee folders · linked by employee ID · access and every download are audited
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn-sm" onClick={() => setReportOpen(true)}>📊 Completeness</button>
          <button className="btn-sm" onClick={printRegister}>🖨 Print</button>
          <button className="btn-sm" onClick={exportFiltered}>⬇ Export CSV</button>
          <button className="btn-sm" style={{ background: '#282313', color: '#fff' }} onClick={onOpenRequests}>📄 Document Requests</button>
          {manageOnly && (
            <button className="btn-primary" onClick={() => openUpload(empFilter!=='all'?empFilter:undefined)}>＋ Add Document</button>
          )}
        </div>
      </div>

      {notice && (
        <div style={{ marginBottom: 12, padding: '8px 12px', borderRadius: 10, background: '#E8F4EB', color: '#187A48', fontSize: 12, display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>✅ {notice}</span>
          <button onClick={() => setNotice('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#187A48', fontWeight: 700 }}>×</button>
        </div>
      )}
      {loadError && (
        <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 10, background: '#FDE8E5', color: 'var(--fac-danger)', fontSize: 12 }}>
          {loadError}{' '}
          <button className="btn-sm" style={{ marginLeft: 8 }} onClick={reload}>Retry</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 14 }}>
        <div className="kpi-card k1" style={{ padding: 14 }}>
          <div className="kpi-value">{loading ? '—' : stats.total}</div>
          <div className="kpi-label">Documents on File</div>
        </div>
        <div className="kpi-card k2" style={{ padding: 14 }}>
          <div className="kpi-value" style={{ color: '#A85622' }}>{loading ? '—' : stats.expiring}</div>
          <div className="kpi-label">Expiring ≤ {EXPIRING_SOON_DAYS} Days</div>
        </div>
        <div className="kpi-card k3" style={{ padding: 14 }}>
          <div className="kpi-value" style={{ color: 'var(--fac-danger)' }}>{loading ? '—' : stats.expired}</div>
          <div className="kpi-label">Expired</div>
        </div>
        <div className="kpi-card k5" style={{ padding: 14 }}>
          <div className="kpi-value">{loading ? '—' : `${stats.covered}/${empFilter==='all'?employees.length:1}`}</div>
          <div className="kpi-label">Employees With Files</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
        <input
          className="form-input"
          style={{ width: 240, fontSize: 12, padding: '5px 8px' }}
          placeholder="Search title, employee, number, notes…"
          value={q}
          onChange={e => setQ(e.target.value)}
        />
        <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '5px 8px' }} value={empFilter} onChange={e => {setEmpFilter(e.target.value);setFocusedDoc('');setQ('');}}>
          <option value="all">All employees</option>
          {folderEmployees.map(e => <option key={e.id} value={e.id}>{e.id} — {e.name}</option>)}
        </select>
        <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '5px 8px' }} value={category} onChange={e => setCategory(e.target.value)}>
          <option value="all">All categories</option>
          {categoryOptions.map(c => <option key={c} value={c}>{c}</option>)}        </select>
        <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '5px 8px' }} value={status} onChange={e => setStatus(e.target.value)}>
          <option value="all">Any status</option>
          <option value="Valid">Valid</option>
          <option value="Expiring Soon">Expiring Soon</option>
          <option value="Expired">Expired</option>
          <option value="No Expiry">No Expiry</option>
        </select>

        <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '5px 8px' }} value={sort} onChange={e => setSort(e.target.value as typeof sort)}>
          <option value="upload">Newest upload</option>
          <option value="employee">Employee name</option>
          <option value="title">Document title</option>
        </select>
        <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{filtered.length} shown</span>
      </div>

      <div className="table-wrap">
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
              <th style={th}>Employee</th>
              <th style={th}>Document</th>
              <th style={th}>Category</th>
              <th style={th}>File</th>
              <th style={th}>Uploaded</th>
              <th style={th}>Status</th>
              <th style={th}>Version</th>
              <th style={th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {paged.map(d => {
              const st = canStandalone(d);
              const n = daysToExpiry(d.expiryDate);
              const emp = employeesById.get(d.empId);
              return (
                <tr key={d.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ fontSize: 12 }}>
                    <div style={{ fontWeight: 600 }}>{nameOf(d.empId)}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{d.empId}{emp?.dept ? ` · ${emp.dept}` : ''}</div>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <div>{d.name}</div>
                    {d.docNumber && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No. {d.docNumber}</div>}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-sub)', maxWidth: 180 }}>
                    {d.category}
                    {isSensitiveCategory(d.category) && <span title="Restricted category" style={{ marginLeft: 4 }}>🔒</span>}
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                    {d.hasFile === false ? <span style={{ color: 'var(--fac-danger)' }}>no file</span> : <>
                      <div>{(fileExtension(d.fileName || '') || d.type || 'file').toUpperCase()}</div>
                      <div>{formatFileSize(Number(d.fileSize) || 0)}</div>
                    </>}
                  </td>
                  <td style={{ fontSize: 12, textAlign: 'center' }}>{fmtDate(d.uploadDate)}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{d.uploadedBy || '—'}</div></td>

                  <td style={{ textAlign: 'center' }}>{statusChip(st)}</td>
                  <td style={{ fontSize: 12, textAlign: 'center' }}>v{d.version || 1}</td>
                  <td>
                    <CompactHRActions>
                      <button className="btn-sm" title="Preview" disabled={d.hasFile === false} onClick={() => openFile(d, 'preview')}>👁</button>
                      <button className="btn-sm" title="Download" disabled={d.hasFile === false} onClick={() => openFile(d, 'download')}>⬇</button>
                      <button className="btn-sm" title="Print document" aria-label="Print document" disabled={d.hasFile===false} onClick={()=>openFile(d,'print')}>Print document</button>
                      <button className="btn-sm" title="Share secure document link" aria-label="Share secure document link" disabled={d.hasFile===false} onClick={()=>secureShare(d)}>Share document</button>
                      {canManage && <button className="btn-sm" title="Replace with a new version" onClick={() => openUpload(d.empId, d)}>⟳</button>}
                      {canManage && <button className="btn-sm" title="Delete" style={{ color: 'var(--fac-danger)' }} onClick={() => removeDoc(d)}>🗑</button>}
                    </CompactHRActions>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!loading && filtered.length === 0 && (
        <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-sub)', fontSize: 12 }}>
          <div style={{ fontSize: 24, marginBottom: 6 }}>🗂️</div>
          {documents.length === 0
            ? 'No employee documents are on file yet.'
            : 'No documents match the current filters.'}
          {canManage && (
            <div style={{ marginTop: 12 }}>
              <button className="btn-primary" onClick={() => openUpload(empFilter !== 'all' ? empFilter : undefined)}>＋ Add the first document</button>
            </div>
          )}
        </div>
      )}

      {pageCount > 1 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, marginTop: 10, fontSize: 12 }}>
          <button className="btn-sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>‹ Prev</button>
          <span style={{ color: 'var(--text-sub)' }}>Page {page} of {pageCount}</span>
          <button className="btn-sm" disabled={page >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))}>Next ›</button>
        </div>
      )}

      {/* ─────────── Upload / replace modal ─────────── */}
      {modalOpen && (
        <div className="modal-overlay" onClick={closeModal}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 640, width: '95%', padding: 0, borderRadius: 14, maxHeight: '90vh', overflow: 'auto' }}>
            <div style={{ background: 'var(--fac-primary)', color: '#fff', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{replacing ? 'Replace Document' : 'Add Employee Document'}</div>
                <div style={{ fontSize: 12, opacity: 0.8 }}>
                  {replacing ? `New version of "${replacing.name}" — the previous file is kept in history` : 'Stored privately · validated · audit-logged'}
                </div>
              </div>
              <button onClick={closeModal} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>

            <div style={{ padding: 16, display: 'grid', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Employee *</label>
                  <select className="form-select" value={form.empId} disabled={busy||empFilter!=='all'||!!replacing} onChange={e => setForm(s => ({ ...s, empId: e.target.value }))}>
                    <option value="">— Select employee —</option>
                    {employees.map(e => <option key={e.id} value={e.id}>{e.id} — {e.name} ({e.dept})</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Category *</label>
                  <select className="form-select" value={form.category} onChange={e => setForm(s => ({ ...s, category: e.target.value }))}>
                    {EMP_DOC_CATEGORIES.map(c => <option key={c} value={c}>{c}{isSensitiveCategory(c) ? ' 🔒' : ''}</option>)}
                  </select>
                  {isSensitiveCategory(form.category) && (
                    <div style={{ fontSize: 12, color: '#A85622', marginTop: 3 }}>Restricted — visible to HR administrators only.</div>
                  )}
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Document title *</label>
                <input className="form-input" value={form.name} onChange={e => setForm(s => ({ ...s, name: e.target.value }))} placeholder="e.g. Emirates ID — front & back" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Document number</label>
                  <input className="form-input" value={form.docNumber} onChange={e => setForm(s => ({ ...s, docNumber: e.target.value }))} placeholder="Optional" />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Issue date</label>
                  <input type="date" className="form-input" value={form.issueDate} onChange={e => setForm(s => ({ ...s, issueDate: e.target.value }))} />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label">Expiry date</label>
                  <input type="date" className="form-input" value={form.expiryDate} onChange={e => setForm(s => ({ ...s, expiryDate: e.target.value }))} />
                </div>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Description</label>
                <input className="form-input" value={form.description} onChange={e => setForm(s => ({ ...s, description: e.target.value }))} placeholder="Short description shown in the register" />
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Internal notes</label>
                <textarea className="form-input" rows={2} value={form.notes} onChange={e => setForm(s => ({ ...s, notes: e.target.value }))} placeholder="Only visible to users who can access this category" />
              </div>

              <div
                onDragOver={e => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={e => { e.preventDefault(); setDragActive(false); pickFile(e.dataTransfer.files?.[0]); }}
                onClick={() => fileInput.current?.click()}
                style={{
                  border: `2px dashed ${dragActive ? '#A85622' : '#C8C4AE'}`,
                  background: dragActive ? '#FCF2ED' : '#FBFAF5',
                  borderRadius: 10, padding: '18px 14px', textAlign: 'center', cursor: 'pointer',
                }}
              >
                <div style={{ fontSize: 24 }}>📎</div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fac-primary)' }}>
                  {file ? file.name : 'Drag & drop a file here, or click to browse'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 3 }}>
                  PDF, Word, Excel, JPG, PNG, WEBP, CSV, TXT · max {MAX_EMPLOYEE_FILE_BYTES / (1024 * 1024)} MB
                </div>
                {file && (
                  <div style={{ fontSize: 12, color: 'var(--fac-text)', marginTop: 4 }}>
                    {formatFileSize(file.size)} · {file.type || 'unknown type'} · {' '}
                    <span style={{ color: 'var(--fac-danger)', fontWeight: 600 }} onClick={e => { e.stopPropagation(); setFile(null); }}>remove</span>
                  </div>
                )}
                <input ref={fileInput} type="file" style={{ display: 'none' }} accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ''; }} />
              </div>

              {form.expiryDate && (
                <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                  Status will be recorded as <strong>{docStatus(form.expiryDate)}</strong>
                  {daysToExpiry(form.expiryDate) !== null ? ` (${daysToExpiry(form.expiryDate)} days from today)` : ''}.
                </div>
              )}

              {formError && (
                <div style={{ padding: '8px 10px', borderRadius: 6, background: '#FDE8E5', color: 'var(--fac-danger)', fontSize: 12 }}>{formError}</div>
              )}
            </div>

            <div style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn-sm" onClick={closeModal} disabled={busy}>Cancel</button>
              <button className="btn-primary" onClick={submit} disabled={busy}>{busy ? 'Uploading…' : replacing ? 'Upload New Version' : 'Upload Document'}</button>
            </div>
          </div>
        </div>
      )}

      {/* ─────────── Completeness report ─────────── */}
      {reportOpen && (
        <div className="modal-overlay" onClick={() => setReportOpen(false)}>
          <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 760, width: '95%', padding: 0, borderRadius: 14, maxHeight: '88vh', overflow: 'auto' }}>
            <div style={{ background: '#282313', color: '#fff', padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Document Completeness</div>
                <div style={{ fontSize: 12, opacity: 0.85 }}>Required: {REQUIRED_DOC_CATEGORIES.join(' · ')}</div>
              </div>
              <button onClick={() => setReportOpen(false)} style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', fontSize: 16 }}>✕</button>
            </div>
            <div style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                <button className="btn-sm" onClick={exportCompleteness}>⬇ Export CSV</button>
              </div>
              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--table-head)' }}>
                      <th style={th}>Employee</th><th style={th}>Department</th><th style={th}>Required</th>
                      <th style={th}>Completeness</th><th style={th}>Total Docs</th><th style={th}>Missing</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completeness.map(c => (
                      <tr key={c.empId} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ fontSize: 12 }}>{c.empName}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{c.empId}</div></td>
                        <td style={{ fontSize: 12 }}>{c.dept}</td>
                        <td style={{ fontSize: 12, textAlign: 'center' }}>{c.requiredPresent}/{c.requiredTotal}</td>
                        <td style={{ fontSize: 12 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <div style={{ flex: 1, height: 6, background: '#E6E4D8', borderRadius: 999, overflow: 'hidden', minWidth: 60 }}>
                              <div style={{ width: `${c.pct}%`, height: '100%', background: c.pct === 100 ? '#187A48' : c.pct >= 67 ? '#A85622' : '#A32A22' }} />
                            </div>
                            <span style={{ fontWeight: 700, fontSize: 12 }}>{c.pct}%</span>
                          </div>
                        </td>
                        <td style={{ fontSize: 12, textAlign: 'center' }}>{c.total}</td>
                        <td style={{ fontSize: 12, color: 'var(--text-sub)', maxWidth: 220 }}>{c.missing.length ? c.missing.join(', ') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
