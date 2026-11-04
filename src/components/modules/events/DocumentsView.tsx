/*
 * Documents & contracts library — uploads are stored as data URLs in
 * `event_documents` (metadata + content), versioned per document and linked to
 * the event. Includes expiry monitoring and approval status.
 */
'use client';
import React, { useMemo, useState } from 'react';
import FileUpload, { type Attachment } from '@/components/ui/FileUpload';
import {
  useEvents, EvBadge, Modal, Toolbar, Kpi, EmptyRow, Panel,
  thStyle, tdStyle, nextRef, uid, today, nowStr, daysUntil,
  DOCUMENT_CATEGORIES,
} from './shared';
import type { EventDocument } from './shared';

const APPROVAL_STATUSES = ['Draft', 'Pending Review', 'Approved', 'Rejected', 'Expired'];

export default function DocumentsView() {
  const ctx = useEvents();
  const ds = ctx.datasets.documents;

  const [eventFilter, setEventFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<EventDocument | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [form, setForm] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');

  const eventTitle = (id: string) => ctx.eventOptions.find(e => e.id === id)?.title || id;

  const rows = useMemo(() => ds.rows
    .filter(d => !eventFilter || d.eventId === eventFilter)
    .filter(d => !catFilter || d.category === catFilter)
    .filter(d => {
      if (!search) return true;
      const q = search.toLowerCase();
      return [d.name, d.documentNo, d.category, d.uploadedBy].some(x => String(x || '').toLowerCase().includes(q));
    })
    .sort((a, b) => String(b.uploadedDate || '').localeCompare(String(a.uploadedDate || ''))),
  [ds.rows, eventFilter, catFilter, search]);

  const expiring = ds.rows.filter(d => {
    const dd = daysUntil(d.expiryDate);
    return dd !== null && dd >= 0 && dd <= 30;
  });
  const expired = ds.rows.filter(d => d.expiryDate && d.expiryDate < today());
  const pending = ds.rows.filter(d => d.approvalStatus === 'Pending Review');

  const openNew = () => {
    setIsNew(true);
    setEditing(null);
    setFiles([]);
    setErr('');
    setForm({
      eventId: eventFilter || ctx.eventOptions[0]?.id || '',
      name: '', category: DOCUMENT_CATEGORIES[0], expiryDate: '', approvalStatus: 'Draft',
    });
  };

  const openEdit = (d: EventDocument) => {
    setIsNew(false);
    setEditing(d);
    setFiles(d.filePath && d.filePath.startsWith('data:') ? [{ name: d.name, size: Number(d.fileSize) || 0, type: d.fileType || '', data: d.filePath }] : []);
    setErr('');
    setForm({
      eventId: d.eventId, name: d.name, category: d.category,
      expiryDate: d.expiryDate || '', approvalStatus: d.approvalStatus || 'Draft',
    });
  };

  const save = () => {
    if (!form.eventId) { setErr('Select an event.'); return; }
    if (!form.name?.trim()) { setErr('Document name is required.'); return; }
    if (isNew && files.length === 0) { setErr('Attach at least one file.'); return; }
    const file = files[0];
    const eventId = form.eventId;
    const base = editing;
    const version = base ? (Number(base.version) || 1) + (file && file.data !== base.filePath ? 1 : 0) : 1;
    const rec: EventDocument = {
      ...(base as EventDocument),
      id: base ? base.id : uid(),
      documentNo: base?.documentNo || nextRef(ds.rows as unknown as Record<string, unknown>[], 'documentNo', 'DOC-'),
      eventId, eventTitle: eventTitle(eventId),
      name: form.name.trim(), category: form.category,
      filePath: file?.data || base?.filePath || '',
      fileSize: file ? file.size : (base?.fileSize || 0),
      fileType: file ? file.type : (base?.fileType || ''),
      version,
      approvalStatus: form.approvalStatus || 'Draft',
      expiryDate: form.expiryDate || '',
      uploadedBy: base?.uploadedBy || ctx.currentUser?.name || '',
      uploadedDate: base?.uploadedDate || nowStr(),
      createdBy: base?.createdBy || ctx.currentUser?.name || '',
      createdDate: base?.createdDate || nowStr(),
      updatedDate: nowStr(),
    };
    if (base) ds.setRows(prev => prev.map(x => x.id === rec.id ? rec : x)); else ds.setRows(prev => [rec, ...prev]);
    ds.pushRow(rec);
    ctx.audit(base ? 'Document updated' : 'Document uploaded', 'event_documents', rec.id, `${rec.documentNo} · ${rec.name} (v${rec.version})`);
    if (!base) ctx.notify('Documents', 'Document uploaded', `${rec.name} (${rec.category}) uploaded for ${rec.eventTitle}.`, rec.id, 'event_documents');
    ctx.toast(base ? `Document updated (v${rec.version}).` : 'Document uploaded.');
    setEditing(null); setIsNew(false); setFiles([]);
  };

  const setApproval = (d: EventDocument, status: string) => {
    const patch = { approvalStatus: status, updatedDate: nowStr() };
    ds.setRows(prev => prev.map(x => x.id === d.id ? { ...x, ...patch } : x));
    ds.pushRow({ ...d, ...patch });
    ctx.audit(`Document ${status.toLowerCase()}`, 'event_documents', d.id, d.documentNo);
    ctx.toast(`Document marked ${status.toLowerCase()}.`);
  };

  const remove = (d: EventDocument) => {
    if (!ctx.isEventsAdmin) { ctx.toast('Only event administrators can delete documents.'); return; }
    if (!window.confirm(`Delete document "${d.name}"?`)) return;
    ds.setRows(prev => prev.filter(x => x.id !== d.id));
    ctx.audit('Document deleted', 'event_documents', d.id, d.documentNo);
    ctx.toast('Document deleted.');
  };

  const fmtSize = (b: number) => b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

  return (
    <div>
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <div className="card-title" style={{ marginBottom: 2 }}>Documents & Contracts</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Central event document library with versioning, expiry and approval status.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: 'var(--input-bg)', color: 'var(--text-main)' }}
            onClick={() => ctx.exportCsv('event-documents', rows, d => ({
              Ref: d.documentNo, Name: d.name, Event: d.eventTitle, Category: d.category,
              Version: d.version, Size: d.fileSize, Approval: d.approvalStatus, Expiry: d.expiryDate, UploadedBy: d.uploadedBy,
            }))}>Export CSV</button>
          <button className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }} onClick={openNew}>+ Upload Document</button>
        </div>
      </div>

      <div className="stat-grid-4" style={{ marginBottom: 12 }}>
        <Kpi label="Documents" value={ds.rows.length} />
        <Kpi label="Approved" value={ds.rows.filter(d => d.approvalStatus === 'Approved').length} />
        <Kpi label="Pending review" value={pending.length} warn={pending.length > 0} />
        <Kpi label="Expiring in 30 days" value={expiring.length} warn={expiring.length > 0} />
        <Kpi label="Expired" value={expired.length} warn={expired.length > 0} />
        <Kpi label="Categories in use" value={new Set(ds.rows.map(d => d.category)).size} />
      </div>

      <Toolbar>
        <select className="form-select" style={{ maxWidth: 280 }} value={eventFilter} onChange={e => setEventFilter(e.target.value)}>
          <option value="">All events</option>
          {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
        </select>
        <select className="form-select" style={{ maxWidth: 200 }} value={catFilter} onChange={e => setCatFilter(e.target.value)}>
          <option value="">All categories</option>
          {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        <input className="form-input" style={{ maxWidth: 210 }} placeholder="Search documents…" value={search} onChange={e => setSearch(e.target.value)} />
      </Toolbar>

      <div className="table-wrap">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={thStyle}>Ref</th><th style={thStyle}>Document</th><th style={thStyle}>Event</th>
              <th style={thStyle}>Category</th><th style={thStyle}>Version</th><th style={thStyle}>Size</th>
              <th style={thStyle}>Approval</th><th style={thStyle}>Expiry</th><th style={thStyle}>Actions</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <EmptyRow colSpan={9} msg="No documents uploaded yet." />}
              {rows.map(d => {
                const dd = daysUntil(d.expiryDate);
                return (
                  <tr key={d.id}>
                    <td style={tdStyle}><strong>{d.documentNo}</strong></td>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 600 }}>{d.name}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{d.uploadedBy} · {d.uploadedDate}</div>
                    </td>
                    <td style={tdStyle}>{d.eventTitle || eventTitle(d.eventId)}</td>
                    <td style={tdStyle}>{d.category}</td>
                    <td style={tdStyle}>v{d.version}</td>
                    <td style={tdStyle}>{fmtSize(Number(d.fileSize) || 0)}</td>
                    <td style={tdStyle}><EvBadge s={d.approvalStatus || 'Draft'} /></td>
                    <td style={tdStyle}>{d.expiryDate || '—'}{d.expiryDate && dd !== null && dd <= 30 ? <div style={{ fontSize: 9.5, color: dd < 0 ? '#A32A22' : '#B45309' }}>{dd < 0 ? `${Math.abs(dd)}d ago` : `${dd}d left`}</div> : null}</td>
                    <td style={tdStyle}>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {d.filePath?.startsWith('data:') && <a className="btn-sm" style={{ background: 'var(--ocean-lt)', color: 'var(--ocean-blue)', fontSize: 10, textDecoration: 'none' }} href={d.filePath} download={d.name} target="_blank" rel="noreferrer">Open</a>}
                        {d.approvalStatus !== 'Approved' && ctx.canApprove && <button className="btn-sm" style={{ background: 'var(--good-bg)', color: 'var(--good)', fontSize: 10 }} onClick={() => setApproval(d, 'Approved')}>Approve</button>}
                        <button className="btn-sm" style={{ background: 'var(--input-bg)', fontSize: 10 }} onClick={() => openEdit(d)}>Replace / edit</button>
                        {ctx.isEventsAdmin && <button className="btn-sm" style={{ background: 'var(--crit-bg)', color: 'var(--crit)', fontSize: 10 }} onClick={() => remove(d)}>Delete</button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ marginTop: 10 }}>
        <Panel title="Document retention">
          <div style={{ fontSize: 10.5, color: 'var(--text-sub)' }}>
            Uploads are capped at 1 MB per file (max 10 per record). Replacing a file increments the version while preserving the document reference and audit trail.
          </div>
        </Panel>
      </div>

      {(editing || isNew) && (
        <Modal title={editing ? `Replace / edit — ${editing.documentNo}` : 'Upload document'} onClose={() => { setEditing(null); setIsNew(false); }} width={620}
          footer={<><button className="btn-cancel" onClick={() => { setEditing(null); setIsNew(false); }}>Cancel</button><button className="btn-submit" onClick={save}>{editing ? 'Save document' : 'Upload document'}</button></>}>
          {err && <div className="badge badge-red" style={{ display: 'block', padding: 6, marginBottom: 8 }}>{err}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
              <label className="form-label">Event *</label>
              <select className="form-select" style={{ width: '100%' }} value={form.eventId || ''} onChange={e => setForm(f => ({ ...f, eventId: e.target.value }))}>
                <option value="">— Select —</option>
                {ctx.eventOptions.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0, gridColumn: '1 / -1' }}>
              <label className="form-label">Document name *</label>
              <input className="form-input" value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Venue contract — signed" />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Category</label>
              <select className="form-select" style={{ width: '100%' }} value={form.category || ''} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
                {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Approval status</label>
              <select className="form-select" style={{ width: '100%' }} value={form.approvalStatus || ''} onChange={e => setForm(f => ({ ...f, approvalStatus: e.target.value }))}>
                {APPROVAL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Expiry date</label>
              <input className="form-input" type="date" value={form.expiryDate || ''} onChange={e => setForm(f => ({ ...f, expiryDate: e.target.value }))} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <FileUpload files={files} setFiles={setFiles} />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
