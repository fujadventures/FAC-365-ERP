/*
 * Gallery & Media — centralized marketing asset library with upload, preview,
 * download, versioning (replace), archive/restore, delete confirmation and
 * usage-rights expiry alerts.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import {
  Ctx, selStyle, inputStyle, Empty, StatusChip, nextId, useUnsavedGuard, Kpi,
} from './shared';
import {
  MediaItem, MEDIA_CATEGORIES, PLATFORMS, fmtDate, today, nowStr, exportCsv,
  isEndingSoon, isOverdue,
} from '@/data/marketing-entities';
import type { Attachment } from '@/components/ui/FileUpload';
import FileUpload from '@/components/ui/FileUpload';

const KIND_KINDS = ['Image', 'Video', 'Logo', 'Banner', 'Brochure', 'Advertisement', 'Brand Guidelines', 'Presentation', 'Document', 'Other'];

const EMPTY: MediaItem = {
  id: '', name: '', category: MEDIA_CATEGORIES[0], kind: KIND_KINDS[0], fileType: '', size: 0,
  tags: [], campaignId: '', campaignName: '', platform: '', rights: 'Approved for Marketing Use',
  copyrightInfo: '', expiry: '', access: 'Internal', uploadedBy: '', uploadDate: today(),
  fileData: '', archived: false, notes: '',
};

const fmtSize = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

export default function GalleryView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [kindF, setKindF] = useState('all');
  const [campaignF, setCampaignF] = useState('all');
  const [accessF, setAccessF] = useState('all');
  const [archivedF, setArchivedF] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<MediaItem>(EMPTY);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<MediaItem | null>(null);

  useEffect(() => {
    if (m.intent.nonce === 0 || m.intent.view !== 'gallery') return;
    if (m.intent.action === 'upload') openUpload();
  }, [m.intent.nonce]);

  const openUpload = () => {
    setEditId(null);
    setForm({ ...EMPTY, id: nextId(m.media.map(x => x.id), 'MM'), uploadedBy: m.userName });
    setFiles([]);
    setFormOpen(true);
  };

  const dirty = formOpen && (form.name !== '' || files.length > 0);
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  const save = () => {
    if (!form.name.trim()) { alert('Asset Name is required.'); return; }
    if (!files.length && !editId) { alert('Attach a file before saving.'); return; }
    const f = files[0];
    const rec: MediaItem = {
      ...form,
      name: form.name.trim(),
      fileType: f ? f.type : form.fileType,
      size: f ? f.size : form.size,
      fileData: f ? (f.data || '') : form.fileData,
      tags: typeof form.tags === 'string' ? String(form.tags).split(',').map(s => s.trim()).filter(Boolean) : form.tags,
      campaignName: m.campaigns.find(c => c.id === form.campaignId)?.name || '',
      uploadedBy: editId ? form.uploadedBy : m.userName,
      uploadDate: editId ? form.uploadDate : today(),
      notes: editId
        ? (form.notes + (files.length ? `\n[${nowStr()}] Replaced with new version by ${m.userName}` : ''))
        : form.notes,
      archived: form.archived,
    };
    if (editId) {
      m.setMedia(prev => prev.map(x => x.id === editId ? rec : x));
      m.addActivity('Media', rec.id, 'Media updated', rec.name);
      m.toast('Asset updated');
    } else {
      m.setMedia(prev => [...prev, rec]);
      m.addActivity('Media', rec.id, 'Media uploaded', rec.name);
      m.toast('Asset uploaded to library');
    }
    setFormOpen(false);
  };

  const listing = useMemo(() => {
    let rows = m.media.filter(x => archivedF ? x.archived : !x.archived);
    if (search.trim()) {
      const q = search.toLowerCase();
      rows = rows.filter(x => x.name.toLowerCase().includes(q) || (x.tags || []).some(t => t.toLowerCase().includes(q)) || x.id.toLowerCase().includes(q));
    }
    if (kindF !== 'all') rows = rows.filter(x => x.kind === kindF);
    if (campaignF !== 'all') rows = rows.filter(x => x.campaignId === campaignF);
    if (accessF !== 'all') rows = rows.filter(x => x.access === accessF);
    return [...rows].sort((a, b) => (b.uploadDate || '').localeCompare(a.uploadDate || ''));
  }, [m.media, search, kindF, campaignF, accessF, archivedF]);

  const expiring = m.media.filter(x => !x.archived && x.expiry && isEndingSoon(x.expiry, 30));
  const expired = m.media.filter(x => !x.archived && x.expiry && isOverdue(x.expiry));
  const detail = m.media.find(x => x.id === detailId) || null;
  const isImage = (t: string) => (t || '').startsWith('image/');

  const CSV_COLS = [
    { key: 'id', label: 'Asset ID' }, { key: 'name', label: 'Name' }, { key: 'kind', label: 'File Type' },
    { key: 'category', label: 'Category' }, { key: 'size', label: 'Size (bytes)' }, { key: 'campaignName', label: 'Campaign' },
    { key: 'rights', label: 'Usage Rights' }, { key: 'expiry', label: 'Expiry' }, { key: 'access', label: 'Access' },
    { key: 'uploadedBy', label: 'Uploaded By' }, { key: 'uploadDate', label: 'Upload Date' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Gallery & Media</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Gallery & Media · {m.media.filter(x => !x.archived).length} active assets</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-media', CSV_COLS, listing as unknown as Record<string, unknown>[]); m.toast('Media list exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={openUpload}>Upload Media</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
        <Kpi label="Total Assets" value={m.media.length} onClick={() => { setArchivedF(false); }} />
        <Kpi label="Images & Videos" value={m.media.filter(x => ['Image', 'Video'].includes(x.kind)).length} color="#1D4ED8" />
        <Kpi label="Expiring ≤30 days" value={expiring.length} color="#B45309" onClick={() => setSearch('')} sub="Usage rights lapsing" />
        <Kpi label="Expired Rights" value={expired.length} color="#B91C1C" />
        <Kpi label="Archived" value={m.media.filter(x => x.archived).length} color="#4D5F64" onClick={() => setArchivedF(a => !a)} />
      </div>

      {(expiring.length > 0 || expired.length > 0) && (
        <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: '#92400E', marginBottom: 12 }}>
          <b>Rights alerts:</b>{' '}
          {expired.length > 0 && <>{expired.length} asset(s) with expired usage rights ({expired.slice(0, 3).map(x => x.name).join(', ')}{expired.length > 3 ? '…' : ''}). </>}
          {expiring.length > 0 && <>{expiring.length} asset(s) expiring within 30 days ({expiring.slice(0, 3).map(x => x.name).join(', ')}{expiring.length > 3 ? '…' : ''}).</>}
        </div>
      )}

      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input placeholder="🔍 Search name or tag…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 200 }} />
        <select value={kindF} onChange={e => setKindF(e.target.value)} style={selStyle}><option value="all">All Kinds</option>{KIND_KINDS.map(k => <option key={k}>{k}</option>)}</select>
        <select value={campaignF} onChange={e => setCampaignF(e.target.value)} style={selStyle}><option value="all">All Campaigns</option>{m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={accessF} onChange={e => setAccessF(e.target.value)} style={selStyle}><option value="all">All Access</option>{['Public', 'Internal', 'Restricted'].map(a => <option key={a}>{a}</option>)}</select>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--fac-text-sub)' }}>
          <input type="checkbox" checked={archivedF} onChange={e => setArchivedF(e.target.checked)} /> Show archived
        </label>
      </div>

      {/* Grid */}
      {listing.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
          {listing.map(x => (
            <div key={x.id} style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'hidden' }}>
              <div onClick={() => setDetailId(x.id)} style={{ height: 110, background: 'var(--fac-surface-2)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', overflow: 'hidden' }}>
                {isImage(x.fileType) && x.fileData
                  ? <img src={x.fileData} alt={x.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <div style={{ fontSize: 26 }}>📄</div>}
              </div>
              <div style={{ padding: 10 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={x.name}>{x.name}</div>
                <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', margin: '2px 0 6px' }}>{x.id} · {x.kind} · {fmtSize(x.size)}</div>
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                  <StatusChip status={x.access === 'Public' ? 'Approved' : x.access === 'Restricted' ? 'Rejected' : 'Draft'} />
                  {x.expiry && isEndingSoon(x.expiry, 30) && <BadgeExp />}
                  {x.archived && <span style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>archived</span>}
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn-ghost btn-xs" onClick={() => setDetailId(x.id)}>Open</button>
                  <button className="btn-ghost btn-xs" onClick={() => {
                    setEditId(x.id); setForm(x);
                    setFiles(x.fileData ? [{ name: x.name, size: x.size, type: x.fileType, data: x.fileData }] : []);
                    setFormOpen(true);
                  }}>Edit</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : <Empty text={m.media.length ? (archivedF ? 'No archived assets' : 'No assets match the filters') : 'Media library is empty — upload the first asset'} />}

      {/* Upload / edit modal */}
      {formOpen && (
        <Modal open onClose={guard.ask} title={editId ? `Edit Asset — ${form.id}` : 'Upload Media'} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-primary btn-sm" onClick={save}>{editId ? 'Save Changes' : 'Add to Library'}</button>
          </>
        }>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
            {!editId && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase' }}>File * (max 1 MB per file)</div>
                <FileUpload files={files} setFiles={f2 => setFiles((Array.isArray(f2) ? f2 : []).slice(-1))} />
                <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Accepted: images, PDFs, Office documents. Only the first file is stored per asset.</div>
              </div>
            )}
            {editId && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 4, textTransform: 'uppercase' }}>Replace with New Version (optional)</div>
                <FileUpload files={files} setFiles={f2 => setFiles((Array.isArray(f2) ? f2 : []).slice(-1))} />
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Asset Name *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Kind</label>
                <select value={form.kind} onChange={e => setForm(f => ({ ...f, kind: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{KIND_KINDS.map(k => <option key={k}>{k}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Category</label>
                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{MEDIA_CATEGORIES.map(k => <option key={k}>{k}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Tags (comma separated)</label>
                <input value={Array.isArray(form.tags) ? form.tags.join(', ') : form.tags} onChange={e => setForm(f => ({ ...f, tags: e.target.value as unknown as string[] }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Campaign Association</label>
                <select value={form.campaignId} onChange={e => setForm(f => ({ ...f, campaignId: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                  <option value="">— none —</option>
                  {m.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Platform Association</label>
                <select value={form.platform} onChange={e => setForm(f => ({ ...f, platform: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                  <option value="">— none —</option>
                  {PLATFORMS.map(p => <option key={p}>{p}</option>)}
                </select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Usage Rights</label>
                <select value={form.rights} onChange={e => setForm(f => ({ ...f, rights: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>
                  {['Approved for Marketing Use', 'Internal Use Only', 'Licensed — Expiring', 'Purchased — Perpetual', 'Requires License Renewal'].map(r => <option key={r}>{r}</option>)}
                </select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Rights Expiry Date</label>
                <input type="date" value={form.expiry} onChange={e => setForm(f => ({ ...f, expiry: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Copyright Information</label>
                <input value={form.copyrightInfo} onChange={e => setForm(f => ({ ...f, copyrightInfo: e.target.value }))} placeholder="e.g. © Fujairah Adventures 2026" style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Access Level</label>
                <select value={form.access} onChange={e => setForm(f => ({ ...f, access: e.target.value as MediaItem['access'] }))} style={{ ...inputStyle, width: '100%' }}>
                  {['Public', 'Internal', 'Restricted'].map(a => <option key={a}>{a}</option>)}
                </select></div>
            </div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Notes</label>
              <textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></div>
          </div>
        </Modal>
      )}

      {/* Detail / preview */}
      {detail && (
        <Modal open onClose={() => setDetailId(null)} title={`Asset ${detail.id} — ${detail.name}`} size="md" footer={
          <>
            {detail.fileData && <a className="btn-outline btn-sm" href={detail.fileData} download={detail.name} style={{ textDecoration: 'none' }}>Download</a>}
            <button className="btn-secondary btn-sm" onClick={() => { setDetailId(null); setEditId(detail.id); setForm(detail); setFiles(detail.fileData ? [{ name: detail.name, size: detail.size, type: detail.fileType, data: detail.fileData }] : []); setFormOpen(true); }}>Replace Version</button>
            {detail.archived
              ? <button className="btn-secondary btn-sm" onClick={() => { m.setMedia(prev => prev.map(x => x.id === detail.id ? { ...x, archived: false } : x)); m.addActivity('Media', detail.id, 'Media restored from archive'); m.toast('Asset restored'); }}>Restore</button>
              : <button className="btn-secondary btn-sm" onClick={() => { m.setMedia(prev => prev.map(x => x.id === detail.id ? { ...x, archived: true } : x)); m.addActivity('Media', detail.id, 'Media archived'); m.toast('Asset archived'); setDetailId(null); }}>Archive</button>}
            <button className="btn-danger btn-sm" onClick={() => setConfirmDel(detail)}>Delete</button>
          </>
        }>
          {isImage(detail.fileType) && detail.fileData ? (
            <img src={detail.fileData} alt={detail.name} style={{ width: '100%', maxHeight: 300, objectFit: 'contain', background: 'var(--fac-surface-2)', borderRadius: 10, border: '1px solid #EDF1F7' }} />
          ) : (
            <div style={{ textAlign: 'center', padding: 24, background: 'var(--fac-surface-2)', borderRadius: 10, border: '1px solid #EDF1F7' }}>
              <div style={{ fontSize: 40 }}>📄</div>
              <div style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>No inline preview for this file type — use Download</div>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12, fontSize: 12, color: 'var(--fac-text-sub)' }}>
            <div>Asset ID: <b>{detail.id}</b></div>
            <div>Kind: <b>{detail.kind}</b></div>
            <div>File type: <b>{detail.fileType || '—'}</b></div>
            <div>Size: <b>{fmtSize(detail.size)}</b></div>
            <div>Category: <b>{detail.category}</b></div>
            <div>Access: <b>{detail.access}</b></div>
            <div>Campaign: <b>{detail.campaignName || '—'}</b></div>
            <div>Platform: <b>{detail.platform || '—'}</b></div>
            <div>Usage rights: <b>{detail.rights}</b></div>
            <div>Rights expiry: <b style={{ color: isOverdue(detail.expiry) ? '#B91C1C' : '#334155' }}>{detail.expiry ? fmtDate(detail.expiry) : '—'}{detail.expiry && isOverdue(detail.expiry) ? ' (expired)' : ''}</b></div>
            <div>Uploaded by: <b>{detail.uploadedBy || '—'}</b></div>
            <div>Upload date: <b>{fmtDate(detail.uploadDate)}</b></div>
            <div style={{ gridColumn: '1 / -1' }}>Tags: {(detail.tags || []).length ? detail.tags.join(', ') : '—'}</div>
            <div style={{ gridColumn: '1 / -1' }}>Copyright: {detail.copyrightInfo || '—'}</div>
            {detail.notes && <div style={{ gridColumn: '1 / -1', whiteSpace: 'pre-wrap' }}>Notes: {detail.notes}</div>}
          </div>
        </Modal>
      )}

      {/* Delete confirmation */}
      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete Asset" size="sm" footer={
        <>
          <button className="btn-outline btn-sm" onClick={() => setConfirmDel(null)}>Cancel</button>
          <button className="btn-danger btn-sm" onClick={() => {
            if (confirmDel) {
              m.addActivity('Media', confirmDel.id, 'Media deleted permanently', confirmDel.name);
              m.setMedia(prev => prev.filter(x => x.id !== confirmDel.id));
              m.toast('Asset deleted');
            }
            setConfirmDel(null);
          }}>Delete Permanently</button>
        </>
      }>
        <p style={{ fontSize: 12, color: '#334155' }}>
          Delete <b>{confirmDel?.name}</b> ({confirmDel?.id}) permanently? This cannot be undone — consider archiving instead to keep the audit trail.
        </p>
      </Modal>

      {guard.modal}
    </div>
  );
}

function BadgeExp() {
  return <span style={{ padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 700, background: '#FFF7ED', color: '#9A3412', border: '1px solid #FED7AA' }}>Expiring</span>;
}
