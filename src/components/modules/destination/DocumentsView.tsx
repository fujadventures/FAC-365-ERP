'use client';
import React, { useMemo, useState } from 'react';
import {
  useDestination, RecordForm, Modal, Panel, EvBadge, Kpi, Toolbar, EmptyRow, Pager, usePaged,
  formatMoney, toNum, today, uid, nextRef, daysUntil, DOCUMENT_CATEGORIES,
} from './shared';
import type { DestinationDocument, FieldDef } from './shared';

/**
 * Documents & records.
 * Only references and metadata are stored in the ERP database. Binary files
 * stay in the document store; `filePath` is the secure reference. Superseded
 * versions are retained (same document number, incremented version) so the
 * audit history is never overwritten.
 */
export default function DocumentsView() {
  const ctx = useDestination();
  const d = ctx.datasets;
  const [q, setQ] = useState('');
  const [destFilter, setDestFilter] = useState('');
  const [category, setCategory] = useState('');
  const [expiryFilter, setExpiryFilter] = useState('');
  const [form, setForm] = useState<{ mode: 'new' | 'edit'; row?: DestinationDocument } | null>(null);
  const [versionOf, setVersionOf] = useState<DestinationDocument | null>(null);
  const [detail, setDetail] = useState<DestinationDocument | null>(null);
  const { page, size, skip, setPage } = usePaged(12);

  const dests = useMemo(() => d.destinations.rows.filter(x => !Number(x.softDeleted || 0)), [d.destinations.rows]);

  const rows = useMemo(() => d.documents.rows.filter(x =>
    (!q || `${x.documentNo} ${x.name} ${x.destName} ${x.category} ${x.uploadedBy}`.toLowerCase().includes(q.toLowerCase())) &&
    (!destFilter || x.destId === destFilter) && (!category || x.category === category) &&
    (!expiryFilter || (expiryFilter === 'expired' ? !!x.expiryDate && (daysUntil(x.expiryDate) ?? 0) < 0
      : expiryFilter === 'soon' ? !!x.expiryDate && (daysUntil(x.expiryDate) ?? 999) >= 0 && (daysUntil(x.expiryDate) ?? 999) <= 30
        : expiryFilter === 'none' ? !x.expiryDate : true))
  ).sort((a, b) => String(b.uploadedDate || b.createdDate).localeCompare(String(a.uploadedDate || a.createdDate))), [d.documents.rows, q, destFilter, category, expiryFilter]);

  const latestByNo = useMemo(() => {
    const m = new Map<string, number>();
    d.documents.rows.forEach(x => m.set(x.documentNo, Math.max(m.get(x.documentNo) || 0, toNum(x.version) || 1)));
    return m;
  }, [d.documents.rows]);

  const paged = rows.slice(skip, skip + size);
  const expiring = rows.filter(x => x.expiryDate && (daysUntil(x.expiryDate) ?? 999) >= 0 && (daysUntil(x.expiryDate) ?? 999) <= 30);
  const expired = rows.filter(x => x.expiryDate && (daysUntil(x.expiryDate) ?? 0) < 0);
  const permits = rows.filter(x => ['Permit', 'Insurance'].includes(x.category));

  const fields: FieldDef[] = [
    { key: 'destId', label: 'Destination', type: 'select', optionPairs: ctx.destinationOptions, required: true },
    { key: 'name', label: 'Document name', required: true },
    { key: 'category', label: 'Category', type: 'select', options: DOCUMENT_CATEGORIES, required: true },
    { key: 'filePath', label: 'Secure file reference / path', required: true, placeholder: 'documents/dest/DEST-0001/report.pdf' },
    { key: 'fileType', label: 'File type', placeholder: 'PDF, JPG, DOCX…' },
    { key: 'fileSize', label: 'File size (KB)', type: 'number' },
    { key: 'expiryDate', label: 'Expiry date', type: 'date' },
    { key: 'uploadedBy', label: 'Uploaded by', type: 'select', optionPairs: ctx.employeeOptions },
    { key: 'uploadedDate', label: 'Uploaded date', type: 'date' },
  ];

  const save = (data: Record<string, unknown>) => {
    const existing = form?.mode === 'edit' ? form.row : undefined;
    const dest = dests.find(x => x.id === data.destId);
    const row: DestinationDocument = {
      ...(existing || {} as DestinationDocument),
      id: existing?.id || `DOC-${uid()}`,
      documentNo: existing?.documentNo || nextRef(d.documents.rows, 'documentNo', 'DOC-'),
      destId: String(data.destId || ''), destName: dest?.name || '', name: String(data.name || ''),
      category: String(data.category || ''), filePath: String(data.filePath || ''),
      fileSize: toNum(data.fileSize), fileType: String(data.fileType || ''),
      version: toNum(data.version) || existing?.version || 1, expiryDate: String(data.expiryDate || ''),
      uploadedBy: String(data.uploadedBy || ctx.currentUser?.name || ''),
      uploadedDate: String(data.uploadedDate || today()),
      createdBy: existing?.createdBy || ctx.currentUser?.username || '',
      createdDate: existing?.createdDate || today(), updatedDate: today(),
    };
    d.documents.setRows(prev => existing ? prev.map(x => x.id === row.id ? row : x) : [row, ...prev]);
    d.documents.pushRow(row);
    ctx.audit(existing ? 'Document metadata updated' : 'Document registered', 'destination_documents', row.id, `${row.documentNo} · ${row.name} · v${row.version}`);
    if (row.expiryDate && (daysUntil(row.expiryDate) ?? 999) <= 30) {
      ctx.notify('Permits', `Document expiring: ${row.name}`, `${row.destName}: ${row.category} expires ${row.expiryDate}.`, row.id, 'destination_documents', 'High');
    }
    ctx.toast(existing ? 'Document updated.' : 'Document registered.');
    setForm(null);
  };

  const versionFields: FieldDef[] = [
    { key: 'filePath', label: 'New secure file reference / path', required: true },
    { key: 'fileType', label: 'File type' },
    { key: 'fileSize', label: 'File size (KB)', type: 'number' },
    { key: 'expiryDate', label: 'Expiry date', type: 'date' },
    { key: 'changeNote', label: 'Revision note', type: 'textarea', required: true },
  ];

  const addVersion = (data: Record<string, unknown>) => {
    if (!versionOf) return;
    const maxV = latestByNo.get(versionOf.documentNo) || toNum(versionOf.version) || 1;
    const row: DestinationDocument = {
      ...versionOf,
      id: `DOC-${uid()}`,
      version: maxV + 1,
      filePath: String(data.filePath || ''),
      fileType: String(data.fileType || versionOf.fileType),
      fileSize: toNum(data.fileSize),
      expiryDate: String(data.expiryDate || versionOf.expiryDate || ''),
      uploadedBy: ctx.currentUser?.name || '',
      uploadedDate: today(),
      createdBy: ctx.currentUser?.username || '',
      createdDate: today(),
      updatedDate: today(),
    };
    d.documents.setRows(prev => [row, ...prev]);
    d.documents.pushRow(row);
    ctx.audit('Document version added', 'destination_documents', row.id, `${row.documentNo} v${row.version} · ${String(data.changeNote).slice(0, 140)}`);
    ctx.notify('Permits', `New version: ${row.name}`, `${row.destName}: version ${row.version} registered. ${String(data.changeNote).slice(0, 90)}`, row.id, 'destination_documents');
    ctx.toast(`Version ${row.version} registered; prior versions retained.`);
    setVersionOf(null);
  };

  const versions = detail ? d.documents.rows.filter(x => x.documentNo === detail.documentNo).sort((a, b) => (toNum(b.version) || 1) - (toNum(a.version) || 1)) : [];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Documents & Records</h2>
          <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Controlled register of reports, permits, certificates, drawings and evidence with version history and expiry control.</div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" onClick={() => ctx.exportCsv('destination-documents', rows, x => ({ Document: x.documentNo, Name: x.name, Destination: x.destName, Category: x.category, Version: x.version, Expiry: x.expiryDate, UploadedBy: x.uploadedBy, Reference: x.filePath }))}>Export register</button>
          <button className="btn-submit" onClick={() => setForm({ mode: 'new' })}>+ Register Document</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 8, marginTop: 10, marginBottom: 10 }}>
        <Kpi label="Documents" value={rows.length} />
        <Kpi label="Expiring (30d)" value={expiring.length} warn={expiring.length > 0} />
        <Kpi label="Expired" value={expired.length} warn={expired.length > 0} />
        <Kpi label="Permits & insurance" value={permits.length} />
        <Kpi label="Destinations covered" value={new Set(rows.map(x => x.destId)).size} />
      </div>

      <div className="card" style={{ padding: 10 }}>
        <Toolbar>
          <input className="form-input" placeholder="Search documents…" value={q} onChange={e => { setQ(e.target.value); setPage(0); }} style={{ minWidth: 220 }} />
          <select className="form-select" value={destFilter} onChange={e => { setDestFilter(e.target.value); setPage(0); }}>
            <option value="">All destinations</option>
            {dests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <select className="form-select" value={category} onChange={e => { setCategory(e.target.value); setPage(0); }}>
            <option value="">All categories</option>
            {DOCUMENT_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="form-select" value={expiryFilter} onChange={e => { setExpiryFilter(e.target.value); setPage(0); }}>
            <option value="">Any expiry</option>
            <option value="soon">Expiring in 30 days</option>
            <option value="expired">Expired</option>
            <option value="none">No expiry</option>
          </select>
        </Toolbar>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Document', 'Destination', 'Category', 'Version', 'Expiry', 'Uploaded', 'File', 'Actions'].map(h => <th key={h} style={{ padding: 6, fontSize: 12, textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
            <tbody>
              {paged.map(x => {
                const days = daysUntil(x.expiryDate);
                const isLatest = (latestByNo.get(x.documentNo) || 1) === (toNum(x.version) || 1);
                return (
                  <tr key={x.id} style={{ borderTop: '1px solid var(--border-color, var(--fac-line))', cursor: 'pointer' }} onClick={() => setDetail(x)}>
                    <td style={{ padding: 6, fontSize: 12, fontWeight: 600 }}>{x.documentNo}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{x.name}</div></td>
                    <td style={{ padding: 6, fontSize: 12 }}>{x.destName}</td>
                    <td style={{ padding: 6, fontSize: 12 }}>{x.category}</td>
                    <td style={{ padding: 6, fontSize: 12 }}>v{x.version || 1} {isLatest ? <span className="badge badge-green" style={{ fontSize: 12 }}>current</span> : <span className="badge badge-gray" style={{ fontSize: 12 }}>superseded</span>}</td>
                    <td style={{ padding: 6, fontSize: 12, color: days !== null && days < 0 ? '#A32A22' : days !== null && days <= 30 ? '#B45309' : undefined }}>{x.expiryDate || '—'}{days !== null && days < 0 ? ' (expired)' : days !== null && days <= 30 ? ` (${days}d)` : ''}</td>
                    <td style={{ padding: 6, fontSize: 12 }}>{x.uploadedDate || '—'}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{x.uploadedBy}</div></td>
                    <td style={{ padding: 6, fontSize: 12 }}>{x.fileType || '—'}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{toNum(x.fileSize) ? `${toNum(x.fileSize)} KB` : ''}</div></td>
                    <td style={{ padding: 6, whiteSpace: 'nowrap' }} onClick={e => e.stopPropagation()}>
                      <button className="btn-sm" onClick={() => setDetail(x)}>View</button>{' '}
                      <button className="btn-sm" onClick={() => setVersionOf(x)}>New version</button>{' '}
                      <button className="btn-sm" onClick={() => setForm({ mode: 'edit', row: x })}>Edit</button>
                    </td>
                  </tr>
                );
              })}
              {!paged.length && <EmptyRow colSpan={8} msg="No documents match the filters." />}
            </tbody>
          </table>
        </div>
        <Pager page={page} size={size} total={rows.length} setPage={setPage} />
      </div>

      <div style={{ height: 10 }} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 10 }}>
        <Panel title="Expiry watchlist">
          {[...expired, ...expiring.filter(x => !expired.some(y => y.id === x.id))].slice(0, 10).map(x => (
            <div key={x.id} style={{ display: 'flex', gap: 6, fontSize: 12, padding: '3px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>
              <span style={{ flex: 1 }}>{x.name}<div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{x.destName} · {x.category}</div></span>
              <span style={{ color: 'var(--fac-danger)' }}>{x.expiryDate}</span>
            </div>
          ))}
          {!expired.length && !expiring.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No expiry risks in the next 30 days.</div>}
        </Panel>
        <Panel title="Register by category">
          {Array.from(rows.reduce((m, x) => m.set(x.category || 'Other', (m.get(x.category || 'Other') || 0) + 1), new Map<string, number>()).entries())
            .sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '2px 0' }}>
                <span>{k}</span><strong>{v}</strong>
              </div>
            ))}
          {!rows.length && <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>No documents registered.</div>}
        </Panel>
      </div>

      {form && <RecordForm title={form.mode === 'edit' ? `Edit ${form.row?.name}` : 'Register document'} fields={fields}
        initial={form.mode === 'edit' && form.row ? { ...form.row } : { destId: destFilter, uploadedDate: today(), uploadedBy: ctx.currentUser?.name || '', version: 1 }}
        onSubmit={save} onClose={() => setForm(null)} width={720} />}

      {versionOf && <RecordForm title={`New version — ${versionOf.name} (current v${latestByNo.get(versionOf.documentNo) || 1})`} fields={versionFields}
        initial={{ filePath: versionOf.filePath, fileType: versionOf.fileType, fileSize: versionOf.fileSize, expiryDate: versionOf.expiryDate }}
        onSubmit={addVersion} onClose={() => setVersionOf(null)} submitLabel="Register version" />}

      {detail && (
        <Modal title={`${detail.documentNo} · ${detail.name}`} onClose={() => setDetail(null)} width={720}
          footer={<><button className="btn-cancel" onClick={() => setDetail(null)}>Close</button><button className="btn-submit" onClick={() => { setVersionOf(detail); setDetail(null); }}>Register new version</button></>}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
            {[['Destination', detail.destName], ['Category', detail.category], ['Version', `v${detail.version || 1}`], ['Expiry date', detail.expiryDate || '—'], ['Uploaded by', detail.uploadedBy], ['Uploaded date', detail.uploadedDate], ['File type', detail.fileType], ['File size', toNum(detail.fileSize) ? `${toNum(detail.fileSize)} KB` : '—'], ['Secure reference', detail.filePath]].map(([k, v]) => (
              <div key={k} style={k === 'Secure reference' ? { gridColumn: '1 / -1' } : undefined}>
                <div style={{ fontSize: 12, color: 'var(--text-sub)', textTransform: 'uppercase' }}>{k}</div>
                <div style={{ fontSize: 12, wordBreak: 'break-all' }}>{v || '—'}</div>
              </div>
            ))}
          </div>
          <Panel title={`Version history (${versions.length})`}>
            {versions.map(v => (
              <div key={v.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--border-color, var(--fac-line))' }}>
                <strong style={{ width: 34 }}>v{v.version || 1}</strong>
                <span style={{ flex: 1, wordBreak: 'break-all' }}>{v.filePath}</span>
                <span style={{ color: 'var(--text-sub)' }}>{v.uploadedDate}</span>
                <span style={{ color: 'var(--text-sub)' }}>{v.uploadedBy}</span>
                {v.id === detail.id && <span className="badge badge-blue" style={{ fontSize: 12 }}>viewing</span>}
              </div>
            ))}
          </Panel>
        </Modal>
      )}
    </div>
  );
}
