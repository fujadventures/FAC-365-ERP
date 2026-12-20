/*
 * IT asset workspace — a department-IT view over the SHARED asset register
 * (`assets` table, same records the enterprise Assets module governs) plus the
 * IT-owned software licence register (`it_licences`). Assignment, transfer and
 * disposal workflows stay in the Assets module to avoid duplicate lifecycles.
 */
'use client';
import React, { useState } from 'react';
import {
  useIt, ITBadge as B, usePaged, useItDataset, formatMoney, daysUntil, thStyle, tdStyle, uid, today, nextRef,
} from './shared';
import type { ITLicence } from './shared';
import { IT_ASSET_FIELDS } from '@/lib/it-workflow';
import { useItRecordId } from './shared';

export default function AssetsView(): React.ReactElement {
  const it = useIt();
  const [tab, setTab] = useState<'register' | 'licences'>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab') === 'licences' ? 'licences' : 'register');
  return (
    <div>
      <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
        <button className={`btn-sm ${tab === 'register' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('register')}>IT Asset Register</button>
        <button className={`btn-sm ${tab === 'licences' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setTab('licences')}>Software Licences</button>
      </div>
      {tab === 'register' && <RegisterSection />}
      {tab === 'licences' && <LicenceSection />}
    </div>
  );
}

/* ═══════════════ Register (read over shared assets store) ═══════════════ */
export interface ItAssetRow {
  id: string; assetTag?: string; name: string; cat: string; status: string; condition: string; dept?: string;
  assignedEmp?: string | null; assignedTo?: string | null; manufacturer?: string | null;
  model?: string | null; serialNo?: string | null; purchaseDate?: string | null;
  purchaseCost?: number | null; warrantyEnd?: string | null; nextMaint?: string | null;
}

export function useItAssets() {
  return useItDataset<ItAssetRow>('assets', [], '/api/it?action=assets');
}

function RegisterSection(): React.ReactElement {
  const it = useIt();
  const ds = useItAssets();
  const assets = ds.rows;
  const recordId = useItRecordId();
  const [editingId, setEditingId] = useState(recordId);
  const editing = assets.find(row => row.id === editingId);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [status, setStatus] = useState('');
  const pg = usePaged(14);

  const cats = Array.from(new Set(assets.map(a => a.cat).filter(Boolean)));
  const filtered = assets.filter(a =>
    (!cat || a.cat === cat) &&
    (!status || a.status === status) &&
    (!q || `${a.id} ${a.assetTag || ''} ${a.name} ${a.serialNo || ''} ${a.assignedEmp || ''} ${a.manufacturer || ''} ${a.model || ''}`.toLowerCase().includes(q.toLowerCase())));

  const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name || ''));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ width: 190, fontSize: 12, padding: '4px 8px' }} placeholder="Search name, serial, holder…" value={q} onChange={e => { setQ(e.target.value); pg.setPage(0); }} />
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={cat} onChange={e => { setCat(e.target.value); pg.setPage(0); }}>
            <option value="">All Categories</option>{cats.map(c => <option key={c}>{c}</option>)}
          </select>
          <select className="form-select" style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }} value={status} onChange={e => { setStatus(e.target.value); pg.setPage(0); }}>
            <option value="">All Statuses</option>{Array.from(new Set(assets.map(a => a.status).filter(Boolean))).map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
        <button className="btn-sm" onClick={() => it.exportCsv('it-assets', sorted, a => ({
          Asset: a.id, Name: a.name, Department: a.dept || '', Category: a.cat, Manufacturer: a.manufacturer || '', Model: a.model || '',
          Serial: a.serialNo || '', AssignedTo: a.assignedTo || '', Status: a.status,
          Condition: a.condition || '', Purchase: a.purchaseDate || '', WarrantyEnd: a.warrantyEnd || '', Value: a.purchaseCost || 0,
        }))}>⇩ Export</button>
      </div>

      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        {/* Column widths: the asset name gets the room, short codes stay narrow, the row button always fits. */}
        <colgroup><col style={{ width: '20%' }} /><col style={{ width: '12%' }} /><col style={{ width: '10%' }} /><col style={{ width: '11%' }} /><col style={{ width: '9%' }} /><col style={{ width: '10%' }} /><col style={{ width: '8%' }} /><col style={{ width: '9%' }} /><col style={{ width: '9%' }} />{it.isItAdmin && <col style={{ width: 72 }} />}</colgroup>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Asset</th><th style={thStyle}>Department</th><th style={thStyle}>Category</th><th style={thStyle}>Model</th>
          <th style={thStyle}>Serial</th><th style={thStyle}>Assigned To</th><th style={{ ...thStyle, textAlign: 'center' }}>Status</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Warranty</th><th style={{ ...thStyle, textAlign: 'center' }}>Next Maint.</th>{it.isItAdmin && <th style={thStyle}>Actions</th>}
        </tr></thead>
        <tbody>{sorted.slice(pg.skip, pg.skip + pg.size).map(a => {
          const wd = a.warrantyEnd ? daysUntil(a.warrantyEnd) : null;
          return (
            <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600, overflowWrap: 'anywhere' }}>{a.name}{a.assetTag && <div>{a.assetTag}</div>}</td>
              <td style={tdStyle}>{a.dept || '—'}</td>
              <td style={tdStyle}>{a.cat}</td>
              <td style={tdStyle}>{a.manufacturer || ''} {a.model || ''}</td>
              <td style={{ ...tdStyle, fontSize: 12 }}>{a.serialNo || '—'}</td>
              <td style={tdStyle}>{a.assignedTo || <span style={{ color: 'var(--text-sub)' }}>—</span>}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={a.status} /></td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: wd !== null && wd < 0 ? '#A32A22' : wd !== null && wd <= 60 ? '#A85622' : undefined }}>
                {a.warrantyEnd || '—'}{wd !== null && wd >= 0 && wd <= 60 ? ` (${wd}d)` : ''}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: a.nextMaint && (daysUntil(a.nextMaint) || 0) < 0 ? '#A32A22' : undefined }}>{a.nextMaint || '—'}</td>
              {it.isItAdmin && <td style={tdStyle}><button className="btn-sm" aria-label={`Edit IT details for ${a.name}`} title="Edit IT details" onClick={() => setEditingId(a.id)}>Edit</button></td>}
            </tr>
          );
        })}</tbody>
      </table></div>
      {sorted.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>{ds.error || (!ds.hydrated ? 'Loading IT assets…' : assets.length ? 'No assets match these filters.' : 'No IT assets in the shared register.')}</div>}
      {sorted.length > pg.size && (
        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', padding: '10px 0' }}>
          <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>Page {pg.page + 1} of {Math.ceil(sorted.length / pg.size)}</span>
          <button className="btn-sm" disabled={pg.page === 0} style={{ opacity: pg.page === 0 ? 0.4 : 1 }} onClick={() => pg.setPage(pg.page - 1)}>‹ Prev</button>
          <button className="btn-sm" disabled={pg.skip + pg.size >= sorted.length} style={{ opacity: pg.skip + pg.size >= sorted.length ? 0.4 : 1 }} onClick={() => pg.setPage(pg.page + 1)}>Next ›</button>
        </div>
      )}
      {editing && it.isItAdmin && <EditItAsset key={editing.id} asset={editing} onClose={() => setEditingId('')} onSaved={patch => {
        ds.setRows(rows => rows.map(row => row.id === editing.id ? { ...row, ...patch } : row));
        setEditingId('');
      }} />}

    </div>
  );
}

/* ═══════════════ Software licences (IT-owned register) ═══════════════ */
function LicenceSection(): React.ReactElement {
  const it = useIt();
  const ds = it.datasets.licences;
  const rows = ds.rows as ITLicence[];
  const [showForm, setShowForm] = useState(false);
  const [f, setF] = useState({ name: '', licenceType: 'Perpetual', qtyPurchased: 1, qtyAllocated: 0, vendor: '', contractRef: '', renewalDate: '', subscriptionCost: 0, complianceStatus: 'Compliant', notes: '' });

  const create = () => {
    const row: ITLicence = {
      id: `ITLIC-${uid()}`, name: f.name, licenceType: f.licenceType,
      qtyPurchased: Number(f.qtyPurchased) || 0, qtyAllocated: Number(f.qtyAllocated) || 0,
      vendor: f.vendor, contractRef: f.contractRef, renewalDate: f.renewalDate,
      subscriptionCost: Number(f.subscriptionCost) || 0, complianceStatus: f.complianceStatus,
      notes: f.notes, createdBy: it.currentUser?.username || '', createdDate: today(),
    };
    ds.setRows(p => [row, ...p]); ds.pushRow(row);
    it.audit('licence registered', 'it_licences', row.name, `${row.qtyPurchased} seats`);
    setShowForm(false);
  };

  const setAlloc = (l: ITLicence, qty: number) => {
    if (qty > l.qtyPurchased) {
      it.toast(`Over-allocation: only ${l.qtyPurchased} seats purchased. Compliance will be flagged until entitlements are increased.`);
      ds.mutateField(l.id, { qtyAllocated: qty, complianceStatus: 'Over-allocated' });
      it.audit('licence over-allocation flagged', 'it_licences', l.name, `${qty}/${l.qtyPurchased}`);
      return;
    }
    ds.mutateField(l.id, { qtyAllocated: qty, complianceStatus: 'Compliant' });
    it.audit('licence allocation updated', 'it_licences', l.name, `${qty}/${l.qtyPurchased}`);
  };

  const expiring = rows.filter(l => l.renewalDate && (daysUntil(l.renewalDate) || 999) <= 30);
  const overAllocated = rows.filter(l => l.qtyAllocated > l.qtyPurchased);

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
          {expiring.length > 0 && <span style={{ color: '#A85622' }}>⚠ {expiring.length} licence(s) renew within 30 days. </span>}
          {overAllocated.length > 0 && <span style={{ color: 'var(--fac-danger)' }}>⚠ {overAllocated.length} over-allocated. </span>}
          {expiring.length === 0 && overAllocated.length === 0 && <span>No licence alerts.</span>}
          {' '}Compliance is verified from recorded seats only — entitlement data from vendors is required for a full compliance statement.
        </div>
        {it.isItAdmin && <button className="btn-primary" onClick={() => setShowForm(true)}>+ New Licence</button>}
      </div>

      <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ background: 'var(--table-head)', borderBottom: '2px solid var(--card-border)' }}>
          <th style={thStyle}>Software</th><th style={thStyle}>Type</th><th style={{ ...thStyle, textAlign: 'center' }}>Seats</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Available</th><th style={thStyle}>Vendor</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Renewal</th><th style={{ ...thStyle, textAlign: 'center' }}>Annual Cost</th>
          <th style={{ ...thStyle, textAlign: 'center' }}>Compliance</th>
        </tr></thead>
        <tbody>{rows.map(l => {
          const rd = l.renewalDate ? daysUntil(l.renewalDate) : null;
          return (
            <tr key={l.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ ...tdStyle, fontWeight: 600 }}>{l.name}{l.notes ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{l.notes}</div> : null}</td>
              <td style={tdStyle}>{l.licenceType}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>
                {it.isItAdmin ? (
                  <input type="number" min={0} className="form-input" style={{ width: 60, fontSize: 12, padding: '1px 4px' }}
                    defaultValue={l.qtyAllocated} onBlur={e => setAlloc(l, Number(e.target.value) || 0)} />
                ) : l.qtyAllocated}
                <span style={{ color: 'var(--text-sub)' }}> / {l.qtyPurchased}</span>
              </td>
              <td style={{ ...tdStyle, textAlign: 'center', color: l.qtyAllocated > l.qtyPurchased ? '#A32A22' : '#1F6E43' }}>
                {Math.max(0, l.qtyPurchased - l.qtyAllocated)}
              </td>
              <td style={tdStyle}>{l.vendor || '—'}{l.contractRef ? <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{l.contractRef}</div> : null}</td>
              <td style={{ ...tdStyle, textAlign: 'center', fontSize: 12, color: rd !== null && rd <= 30 ? '#A85622' : undefined }}>
                {l.renewalDate || '—'}{rd !== null && rd >= 0 && rd <= 30 ? ` (${rd}d)` : ''}
              </td>
              <td style={{ ...tdStyle, textAlign: 'center' }}>{l.subscriptionCost ? formatMoney(l.subscriptionCost) : '—'}</td>
              <td style={{ ...tdStyle, textAlign: 'center' }}><B s={l.complianceStatus} color={l.complianceStatus === 'Compliant' ? 'badge-green' : 'badge-red'} /></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {rows.length === 0 && <div style={{ textAlign: 'center', padding: 32, color: 'var(--text-sub)', fontSize: 12 }}>No software licences registered.</div>}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">New Software Licence</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <div className="form-body">
              <div className="form-group"><label className="form-label">Software product *</label>
                <input className="form-input" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Licence type</label>
                  <select className="form-select" value={f.licenceType} onChange={e => setF({ ...f, licenceType: e.target.value })}>
                    <option>Perpetual</option><option>Subscription</option><option>Volume</option><option>Site</option><option>OEM</option>
                  </select></div>
                <div className="form-group"><label className="form-label">Seats purchased</label>
                  <input className="form-input" type="number" min={0} value={f.qtyPurchased} onChange={e => setF({ ...f, qtyPurchased: Number(e.target.value) })} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Seats allocated</label>
                  <input className="form-input" type="number" min={0} value={f.qtyAllocated} onChange={e => setF({ ...f, qtyAllocated: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Renewal date</label>
                  <input className="form-input" type="date" value={f.renewalDate} onChange={e => setF({ ...f, renewalDate: e.target.value })} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Vendor</label>
                  <input className="form-input" value={f.vendor} onChange={e => setF({ ...f, vendor: e.target.value })} placeholder="Use the shared ERP vendor master" /></div>
                <div className="form-group"><label className="form-label">Contract ref</label>
                  <input className="form-input" value={f.contractRef} onChange={e => setF({ ...f, contractRef: e.target.value })} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Annual subscription cost</label>
                  <input className="form-input" type="number" min={0} value={f.subscriptionCost} onChange={e => setF({ ...f, subscriptionCost: Number(e.target.value) })} /></div>
                <div className="form-group"><label className="form-label">Compliance status</label>
                  <select className="form-select" value={f.complianceStatus} onChange={e => setF({ ...f, complianceStatus: e.target.value })}>
                    <option>Compliant</option><option>Over-allocated</option><option>Expired</option><option>Unverified</option>
                  </select></div>
              </div>
              <div className="form-group"><label className="form-label">Notes</label>
                <input className="form-input" value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></div>
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button>
                <button className="btn-submit" disabled={!f.name.trim()} onClick={create}>Register Licence</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


const assetFieldLabels = {
  manufacturer: 'Manufacturer', model: 'Model', serialNo: 'Serial number',
  warrantyEnd: 'Warranty expiry', nextMaint: 'Next maintenance',
};

function EditItAsset({ asset, onClose, onSaved }: {
  asset: ItAssetRow;
  onClose: () => void;
  onSaved: (patch: Partial<ItAssetRow>) => void;
}) {
  const it = useIt();
  const [fields, setFields] = useState(() => Object.fromEntries(IT_ASSET_FIELDS.map(key => [key, asset[key] || ''])));
  const [saving, setSaving] = useState(false);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const changed = Object.fromEntries(IT_ASSET_FIELDS.filter(key => fields[key] !== (asset[key] || '')).map(key => [key, fields[key]]));
    const patch = await it.workflow({ kind: 'asset', id: asset.id, action: 'Update IT details', fields: changed, previous: asset });
    if (patch) { it.toast('Asset Register updated.'); onSaved(patch); }
    setSaving(false);
  };
  return (
    <div className="modal-overlay" onClick={() => { if (!saving) onClose(); }}>
      <form className="form-window" style={{ width: 520 }} onClick={event => event.stopPropagation()} onSubmit={save} aria-label="Edit IT asset details">
        <div className="form-head"><div className="form-title">{asset.name}</div><button className="form-close" type="button" disabled={saving} onClick={onClose} aria-label="Close">×</button></div>
        <div className="form-body">
          {IT_ASSET_FIELDS.map(key => (
            <div className="form-group" key={key}>
              <label className="form-label" htmlFor={'it-asset-' + key}>{assetFieldLabels[key]}</label>
              <input id={'it-asset-' + key} className="form-input" maxLength={150} type={key === 'warrantyEnd' || key === 'nextMaint' ? 'date' : 'text'}
                value={fields[key]} onChange={event => setFields(current => ({ ...current, [key]: event.target.value }))} />
            </div>
          ))}
        </div>
        <div className="form-footer">
          <button type="button" className="btn-outline" disabled={saving} onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={saving || IT_ASSET_FIELDS.every(key => fields[key] === (asset[key] || ''))}>Save asset details</button>
        </div>
      </form>
    </div>
  );
}
