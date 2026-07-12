'use client';

import { useState, useMemo, useRef } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import type { LPO } from '@/types';

interface LPORecord {
  id: string;
  lpoNumber: string;
  requestId: string;
  requestTitle: string;
  supplier: string;
  amount: number;
  vat: number;
  totalAmount: number;
  status: 'Draft' | 'Generated' | 'Uploaded';
  attachmentName: string;
  attachmentData: string;
  attachmentType: string;
  createdBy: string;
  createdByName: string;
  createdDate: string;
  generatedBy: string;
  generatedDate: string;
  uploadedBy: string;
  uploadedDate: string;
  notes: string;
  dept: string;
  requestSubmittedBy: string;
}

interface FinWfRequest {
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
  estimatedAmount: number;
  lpoNumber: string;
  lastUpdated: string;
  history: { action: string; user: string; userName: string; date: string; details: string }[];
}

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const LS_KEY = 'fin_lpo_system_v1';
const WF_KEY = 'fin_wf_reqs_v2';
const LEGACY_LS_KEY = 'fin_lpos_v2';

const load = (): LPORecord[] => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } };
const save = (d: LPORecord[]) => { try { localStorage.setItem(LS_KEY, JSON.stringify(d)); } catch {} };

const loadWorkflowReqs = (): FinWfRequest[] => { try { return JSON.parse(localStorage.getItem(WF_KEY) || '[]'); } catch { return []; } };
const saveWorkflowReqs = (d: FinWfRequest[]) => { try { localStorage.setItem(WF_KEY, JSON.stringify(d)); } catch {} };

const loadLegacy = (): LPO[] => { try { return JSON.parse(localStorage.getItem(LEGACY_LS_KEY) || '[]'); } catch { return []; } };
const saveLegacy = (d: LPO[]) => { try { localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(d)); } catch {} };

const legacyToRecord = (l: LPO): LPORecord => ({
  id: `legacy-${l.id}`,
  lpoNumber: l.id,
  requestId: l.id,
  requestTitle: l.description || l.category || l.id,
  supplier: l.supplier,
  amount: l.amount,
  vat: 0,
  totalAmount: l.amount,
  status: l.paymentStatus === 'Paid' ? 'Uploaded' : (l.status === 'Approved' ? 'Generated' : l.status === 'Rejected' ? 'Generated' : 'Draft'),
  attachmentName: l.attachments?.[0]?.name || (l.files?.[0]?.name ?? ''),
  attachmentData: l.attachments?.[0]?.dataUrl || '',
  attachmentType: '',
  createdBy: l.createdBy || '',
  createdByName: l.createdBy || '',
  createdDate: l.date,
  generatedBy: l.approvedByManager || '',
  generatedDate: '',
  uploadedBy: l.approvedByFinance || '',
  uploadedDate: l.closedDate,
  notes: `Manager: ${l.managerApproval} | Finance: ${l.financeApproval} | Payment: ${l.paymentStatus}`,
  dept: l.dept,
  requestSubmittedBy: '',
});

const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');

const statusBadge = (s: string) => {
  const m: Record<string, string> = { Draft: 'badge-gray', Generated: 'badge-blue', Uploaded: 'badge-green' };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 9 }}>{s}</span>;
};

export default function LPOSystem() {
  const { currentUser, addNotification, addAuditLog } = useERP();
  const isFinance = currentUser?.role === 'Super Admin' || currentUser?.dept === 'Finance';
  const [records, setRecords] = useState<LPORecord[]>(() => {
    const newRecs = load();
    const legacyRecs = loadLegacy().map(legacyToRecord);
    const existingIds = new Set(newRecs.map(r => r.id));
    return [...newRecs, ...legacyRecs.filter(r => !existingIds.has(r.id))];
  });
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'all' | 'generated' | 'uploaded'>('all');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<LPORecord | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<string | null>(null);
  const [uploadFile, setUploadFile] = useState<{ name: string; data: string; type: string } | null>(null);
  const [createForm, setCreateForm] = useState({ requestId: '', supplier: '', amount: 0, vat: 0, notes: '' });
  const counterRef = useRef(0);
  const [loading, setLoading] = useState(false);

  const workflowReqs = useMemo(() => {
    const all = loadWorkflowReqs();
    const existingLpoRefs = new Set(records.filter(r => !r.id.startsWith('legacy-')).map(r => r.requestId));
    return all.filter(r => r.status === 'Approved' && !existingLpoRefs.has(r.id));
  }, [records]);

  const filtered = useMemo(() => {
    let list = records;
    if (tab === 'generated') list = list.filter(r => r.status === 'Generated');
    else if (tab === 'uploaded') list = list.filter(r => r.status === 'Uploaded');
    if (search) { const s = search.toLowerCase(); list = list.filter(r => r.lpoNumber.toLowerCase().includes(s) || r.requestTitle.toLowerCase().includes(s) || r.supplier.toLowerCase().includes(s)); }
    if (statusFilter) list = list.filter(r => r.status === statusFilter);
    return list.sort((a, b) => b.createdDate.localeCompare(a.createdDate));
  }, [records, tab, search, statusFilter]);

  const updateWorkflowRequest = (requestId: string, updates: Record<string, any>) => {
    const wfReqs = loadWorkflowReqs();
    const idx = wfReqs.findIndex(r => r.id === requestId);
    if (idx === -1) return;
    const updated = { ...wfReqs[idx], ...updates, lastUpdated: now() };
    updated.history = [{ action: 'LPO Generated from LPO System', user: currentUser?.username || '', userName: currentUser?.name || '', date: now(), details: `LPO ${updates.lpoNumber} created and uploaded` }, ...updated.history];
    wfReqs[idx] = updated;
    saveWorkflowReqs(wfReqs);
  };

  const handleCreate = () => {
    if (!createForm.requestId || !currentUser) return;
    const wfReq = loadWorkflowReqs().find(r => r.id === createForm.requestId);
    if (!wfReq) return;
    const lpoNum = `LPO-${Date.now()}-${++counterRef.current}`;
    const rec: LPORecord = {
      id: `LPOS-${Date.now()}-${counterRef.current}`,
      lpoNumber: lpoNum,
      requestId: wfReq.id,
      requestTitle: wfReq.title,
      supplier: createForm.supplier || wfReq.supplierCompany,
      amount: createForm.amount || wfReq.estimatedAmount,
      vat: createForm.vat,
      totalAmount: (createForm.amount || wfReq.estimatedAmount) + createForm.vat,
      status: 'Generated',
      attachmentName: '', attachmentData: '', attachmentType: '',
      createdBy: currentUser.username, createdByName: currentUser.name, createdDate: now(),
      generatedBy: currentUser.name, generatedDate: now(),
      uploadedBy: '', uploadedDate: '',
      notes: createForm.notes,
      dept: wfReq.dept,
      requestSubmittedBy: wfReq.submittedBy,
    };
    const updated = [rec, ...records];
    setRecords(updated);
    save(updated);
    updateWorkflowRequest(wfReq.id, { lpoNumber: lpoNum, lpoGeneratedBy: currentUser.name, lpoGeneratedDate: now(), status: 'LPO Created' });
    addNotification({ message: `LPO ${lpoNum} generated for "${wfReq.title}"`, user: currentUser.username, read: false, date: now(), requestId: wfReq.id });
    addAuditLog({ user: currentUser.username, action: 'Generate LPO', module: 'LPO System', ip: '127.0.0.1' });
    setShowCreateModal(false);
    setCreateForm({ requestId: '', supplier: '', amount: 0, vat: 0, notes: '' });
  };

  const handleUpload = () => {
    if (!selected || !uploadFile || !currentUser) return;
    const updated: LPORecord = {
      ...selected,
      status: 'Uploaded',
      attachmentName: uploadFile.name,
      attachmentData: uploadFile.data,
      attachmentType: uploadFile.type,
      uploadedBy: currentUser.name,
      uploadedDate: now(),
    };
    const list = records.map(r => r.id === selected.id ? updated : r);
    setRecords(list);
    save(list);
    setSelected(updated);
    updateWorkflowRequest(selected.requestId, {
      lpoAttachment: uploadFile.data,
      lpoAttachmentName: uploadFile.name,
      lpoUploadedBy: currentUser.name,
      lpoUploadedDate: now(),
      status: 'LPO Available for Download',
    });
    addNotification({ message: `Signed LPO "${uploadFile.name}" uploaded for "${selected.requestTitle}" — awaiting supplier invoice from employee`, user: currentUser.username, read: false, date: now(), requestId: selected.requestId });
    notifyEmployee(`LPO uploaded for "${selected.requestTitle}" — please upload supplier invoice`, selected.requestSubmittedBy, selected.requestId);
    setUploadFile(null);
  };

  const notifyEmployee = (msg: string, username: string, reqId: string) => {
    addNotification({ message: msg, user: username, read: false, date: now(), requestId: reqId });
  };

  const handleDelete = (id: string) => {
    const rec = records.find(r => r.id === id);
    if (!rec) return;
    const isLegacy = id.startsWith('legacy-');
    if (isLegacy) {
      const legacyId = id.replace('legacy-', '');
      const legacyList = loadLegacy().filter(l => l.id !== legacyId);
      saveLegacy(legacyList);
    }
    const list = records.filter(r => r.id !== id);
    setRecords(list);
    save(list.filter(r => !r.id.startsWith('legacy-')));
    setShowDeleteConfirm(null);
    if (selected?.id === id) setSelected(null);
    addAuditLog({ user: currentUser?.username || '', action: 'Delete LPO', module: 'LPO System', ip: '127.0.0.1' });
  };

  const stats = useMemo(() => ({
    total: records.length,
    generated: records.filter(r => r.status === 'Generated').length,
    uploaded: records.filter(r => r.status === 'Uploaded').length,
  }), [records]);

  return (
    <div>
      <ModuleHeader moduleId="lpo-system">
        {isFinance && (
          <button className="btn btn-primary" onClick={() => {
            setCreateForm({ requestId: '', supplier: '', amount: 0, vat: 0, notes: '' });
            setShowCreateModal(true);
          }}>+ Create LPO</button>
        )}
      </ModuleHeader>

      {/* Stats */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 12, flexWrap: 'wrap' }}>
        <div className="stat-card" style={{ flex: 1, minWidth: 120 }}><div className="stat-value">{stats.total}</div><div className="stat-label">Total LPOs</div></div>
        <div className="stat-card" style={{ flex: 1, minWidth: 120 }}><div className="stat-value" style={{ color: '#2563EB' }}>{stats.generated}</div><div className="stat-label">Generated</div></div>
        <div className="stat-card" style={{ flex: 1, minWidth: 120 }}><div className="stat-value" style={{ color: '#16A34A' }}>{stats.uploaded}</div><div className="stat-label">Uploaded</div></div>
      </div>

      {/* Tabs */}
      <div className="tab-bar" style={{ display: 'flex', gap: 0, marginBottom: 10 }}>
        {(['all', 'generated', 'uploaded'] as const).map(t => (
          <button key={t} className={`tab ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)} style={{ padding: '6px 16px', fontSize: 12 }}>
            {t === 'all' ? 'All LPOs' : t === 'generated' ? 'Generated' : 'Uploaded'}
          </button>
        ))}
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10, flexWrap: 'wrap' }}>
        <input className="form-input" style={{ width: 240, padding: '6px 10px', fontSize: 12 }} placeholder="Search LPOs..." value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" style={{ width: 140, padding: '6px 10px', fontSize: 12 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="Draft">Draft</option>
          <option value="Generated">Generated</option>
          <option value="Uploaded">Uploaded</option>
        </select>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.04)' }}>
        <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#1e293b', color: '#fff' }}>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>LPO No</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Request</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Supplier</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'right' }}>Amount</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'right' }}>VAT</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'right' }}>Total</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'center' }}>Status</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Created By</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Date</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'left' }}>Document</th>
                <th style={{ padding: '12px 12px', fontWeight: 600, fontSize: 11, whiteSpace: 'nowrap', letterSpacing: '0.03em', textTransform: 'uppercase', textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={11} style={{ textAlign: 'center', padding: 40, color: '#9CA3AF', fontSize: 13 }}>No LPOs found.</td></tr>
              )}
              {filtered.map((rec, i) => (
                <tr key={rec.id}
                  style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc', borderBottom: '1px solid #f1f5f9', cursor: 'pointer', transition: 'background 0.1s' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f0f7ff'}
                  onMouseLeave={e => e.currentTarget.style.background = i % 2 === 0 ? '#fff' : '#f8fafc'}
                  onClick={() => setSelected(selected?.id === rec.id ? null : rec)}>
                  <td style={{ padding: '10px 12px', fontWeight: 700, color: '#005172', fontSize: 11, fontFamily: 'monospace' }}>{rec.lpoNumber}</td>
                  <td style={{ padding: '10px 12px', fontWeight: 500, color: '#111827' }}>{rec.requestTitle}</td>
                  <td style={{ padding: '10px 12px' }}>
                    <span style={{ background: '#FEF3C7', color: '#92400E', padding: '2px 8px', borderRadius: 4, fontWeight: 600, fontSize: 10 }}>{rec.supplier}</span>
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 500 }}>{fc(rec.amount)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', color: rec.vat ? undefined : '#9CA3AF' }}>{rec.vat ? fc(rec.vat) : '—'}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#111827' }}>{fc(rec.totalAmount)}</td>
                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>{statusBadge(rec.status)}</td>
                  <td style={{ padding: '10px 12px', color: '#6B7280', fontSize: 11 }}>{rec.createdByName}</td>
                  <td style={{ padding: '10px 12px', color: '#9CA3AF', fontSize: 11, fontFamily: 'monospace' }}>{rec.createdDate}</td>
                  <td style={{ padding: '10px 12px' }}>
                    {rec.attachmentData ? (
                      <a href={rec.attachmentData} download={rec.attachmentName} onClick={e => e.stopPropagation()} style={{ color: '#005172', fontWeight: 600, textDecoration: 'underline', fontSize: 11 }}>{rec.attachmentName}</a>
                    ) : <span style={{ color: '#9CA3AF' }}>—</span>}
                  </td>
                  <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                      <button className="btn btn-sm btn-ghost" onClick={e => { e.stopPropagation(); setSelected(selected?.id === rec.id ? null : rec); }}>View</button>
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
        <div className="modal-overlay" onClick={() => setSelected(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 640, maxHeight: '92vh' }}>
            <div className="form-head">
              <div className="form-title">{selected.lpoNumber}</div>
              <button className="form-close" onClick={() => setSelected(null)}>✕</button>
            </div>
            <div className="form-body" style={{ maxHeight: 'calc(92vh - 60px)', overflowY: 'auto' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16, fontSize: 12 }}>
                <div><strong>LPO Number:</strong> {selected.lpoNumber}</div>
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
              <div style={{ marginBottom: 16, padding: 12, background: 'var(--row-hover)', borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)', marginBottom: 8 }}>LPO Document</div>
                {selected.attachmentData ? (
                  <div>
                    <div style={{ background: '#D1FAE5', border: '1px solid #A7F3D0', borderRadius: 6, padding: '10px 14px', marginBottom: 8 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, color: '#065F46', marginBottom: 4 }}>Document Ready</div>
                      <div style={{ fontSize: 12 }}>
                        <a href={selected.attachmentData} download={selected.attachmentName} style={{ color: 'var(--primary)', fontWeight: 600, textDecoration: 'underline' }}>{selected.attachmentName}</a>
                        <span style={{ color: 'var(--text-sub)', marginLeft: 8, fontSize: 11 }}>uploaded by {selected.uploadedBy} on {selected.uploadedDate}</span>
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
                      <div style={{ marginTop: 8, padding: 12, fontSize: 12, color: 'var(--text-sub)', background: '#FEF3C7', borderRadius: 6 }}>
                        Preview not available for this file type. <a href={selected.attachmentData} download={selected.attachmentName} style={{ color: 'var(--primary)', fontWeight: 600 }}>Download file</a> to view.
                      </div>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No document uploaded yet.</div>
                )}

                {isFinance && selected.status === 'Generated' && (
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input type="file" className="form-input" style={{ padding: '4px 8px', fontSize: 11, width: 220 }} accept=".pdf,.doc,.docx,.jpg,.png" onChange={e => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (f.size > 5 * 1024 * 1024) { alert('File too large. Max 5 MB.'); return; }
                      const reader = new FileReader();
                      reader.onload = () => setUploadFile({ name: f.name, data: reader.result as string, type: f.type });
                      reader.readAsDataURL(f);
                    }} />
                    <button className="btn btn-sm btn-primary" disabled={!uploadFile} onClick={handleUpload}>Upload Signed LPO</button>
                  </div>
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
                <button className="btn btn-sm btn-ghost" onClick={() => setSelected(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create LPO Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 560 }}>
            <div className="form-head">
              <div className="form-title">Create LPO from Approved Request</div>
              <button className="form-close" onClick={() => setShowCreateModal(false)}>✕</button>
            </div>
            <div className="form-body">
              <div className="form-group">
                <label className="form-label">Select Approved Request *</label>
                <select className="form-select" value={createForm.requestId} onChange={e => {
                  const wf = loadWorkflowReqs().find(r => r.id === e.target.value);
                  setCreateForm(f => ({ ...f, requestId: e.target.value, supplier: wf?.supplierCompany || '', amount: wf?.estimatedAmount || 0 }));
                }}>
                  <option value="">— Select —</option>
                  {workflowReqs.map(wf => (
                    <option key={wf.id} value={wf.id}>{wf.id} — {wf.title} ({wf.supplierCompany || 'No supplier'}) — {fc(wf.estimatedAmount)}</option>
                  ))}
                </select>
                {workflowReqs.length === 0 && <div style={{ fontSize: 11, color: '#D97706', marginTop: 4 }}>No approved requests pending LPO generation.</div>}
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
                <button className="btn-cancel" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <button className="btn-submit" disabled={!createForm.requestId} onClick={handleCreate}>Generate LPO</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {showDeleteConfirm && (
        <div className="modal-overlay" onClick={() => setShowDeleteConfirm(null)}>
          <div className="form-window" onClick={e => e.stopPropagation()} style={{ width: 400 }}>
            <div className="form-head">
              <div className="form-title">Confirm Delete</div>
              <button className="form-close" onClick={() => setShowDeleteConfirm(null)}>✕</button>
            </div>
            <div className="form-body">
              <p style={{ fontSize: 13, marginBottom: 16 }}>Are you sure you want to delete this LPO? This action cannot be undone.</p>
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => setShowDeleteConfirm(null)}>Cancel</button>
                <button className="btn btn-danger" onClick={() => handleDelete(showDeleteConfirm)}>Delete</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}