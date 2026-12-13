/*
 * Vendors — marketing vendor directory with contract tracking, spending
 * derived from marketing expenses (no duplication of the finance vendor
 * master: names entered here feed the expense vendor picker).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Badge } from '@/components/ui/Badge';
import {
  Ctx, selStyle, inputStyle, Empty, nextId, useUnsavedGuard, Kpi, Panel,
  EMPLOYEE_NAMES,
} from './shared';
import { thP, td } from './CampaignsView';
import {
  MktVendorRec, VENDOR_CATEGORIES, fmtMoney, fmtDate, today, nowStr,
  isEndingSoon, isOverdue, exportCsv,
} from '@/data/marketing-entities';
import type { Attachment } from '@/components/ui/FileUpload';

const EMPTY: MktVendorRec = {
  id: '', name: '', category: VENDOR_CATEGORIES[0], contactPerson: '', email: '', phone: '',
  services: '', contractStatus: 'Active', contractExpiry: '', notes: '', createdAt: '',
};

export default function VendorsView({ m }: { m: Ctx }) {
  const [search, setSearch] = useState('');
  const [catF, setCatF] = useState('all');
  const [contractF, setContractF] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<MktVendorRec>(EMPTY);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<MktVendorRec | null>(null);

  useEffect(() => { /* placeholder for intent wiring parity */ }, [m.intent.nonce]);

  const openCreate = () => { setEditId(null); setForm({ ...EMPTY, id: nextId(m.vendors.map(v => v.id), 'MV'), createdAt: today() }); setFormOpen(true); };
  const dirty = formOpen && (form.name !== '' || form.contactPerson !== '');
  const guard = useUnsavedGuard(dirty, () => setFormOpen(false));

  const save = () => {
    if (!form.name.trim()) { alert('Vendor Name is required.'); return; }
    if (form.email && !/^\S+@\S+\.\S+$/.test(form.email)) { alert('Contact Email is not a valid email address.'); return; }
    const rec: MktVendorRec = { ...form, name: form.name.trim() };
    if (editId) {
      m.setVendors(prev => prev.map(v => v.id === editId ? rec : v));
      m.addActivity('Vendor', rec.id, 'Vendor updated', rec.name);
      m.toast('Vendor updated');
    } else {
      m.setVendors(prev => [...prev, rec]);
      m.addActivity('Vendor', rec.id, 'Vendor added', rec.name);
      m.toast('Vendor added to the directory');
    }
    setFormOpen(false);
  };

  /* Spending & campaign links from live expenses (single source of truth) */
  const vendorStats = useMemo(() => {
    const map = new Map<string, { total: number; n: number; campaigns: Set<string> }>();
    m.expenses.filter(e => e.vendor && !['Rejected', 'Cancelled', 'Draft'].includes(e.status)).forEach(e => {
      const s = map.get(e.vendor) || { total: 0, n: 0, campaigns: new Set<string>() };
      s.total += e.total; s.n += 1;
      if (e.campaignId) s.campaigns.add(e.campaignId);
      map.set(e.vendor, s);
    });
    return map;
  }, [m.expenses]);

  const listing = useMemo(() => {
    let rows = m.vendors;
    if (search.trim()) { const q = search.toLowerCase(); rows = rows.filter(v => v.name.toLowerCase().includes(q) || v.contactPerson.toLowerCase().includes(q) || v.id.toLowerCase().includes(q)); }
    if (catF !== 'all') rows = rows.filter(v => v.category === catF);
    if (contractF !== 'all') rows = rows.filter(v => v.contractStatus === contractF);
    return [...rows].sort((a, b) => a.name.localeCompare(b.name));
  }, [m.vendors, search, catF, contractF]);

  const expiring = m.vendors.filter(v => v.contractStatus === 'Active' && v.contractExpiry && isEndingSoon(v.contractExpiry, 30));
  const expiredContracts = m.vendors.filter(v => v.contractExpiry && isOverdue(v.contractExpiry));
  const detail = m.vendors.find(v => v.id === detailId) || null;
  const detailStats = detail ? vendorStats.get(detail.name) : undefined;
  const detailExpenses = detail ? m.expenses.filter(e => e.vendor === detail.name) : [];
  const detailCampaigns = detail ? Array.from(new Set(detailExpenses.map(e => e.campaignName).filter(Boolean))) : [];

  const CSV_COLS = [
    { key: 'id', label: 'Vendor ID' }, { key: 'name', label: 'Name' }, { key: 'category', label: 'Category' },
    { key: 'contactPerson', label: 'Contact' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
    { key: 'contractStatus', label: 'Contract' }, { key: 'contractExpiry', label: 'Contract Expiry' },
  ];

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: 'var(--fac-text)', margin: 0 }}>Vendors</h2>
          <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 2 }}>Home / Marketing / Vendors · marketing supplier directory · spending derived from expenses</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-outline btn-sm" onClick={() => { exportCsv('marketing-vendors', CSV_COLS, listing as unknown as Record<string, unknown>[]); m.toast('Vendors exported'); }}>Export CSV</button>
          <button className="btn-primary btn-sm" onClick={openCreate}>+ Add Vendor</button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
        <Kpi label="Total Vendors" value={m.vendors.length} />
        <Kpi label="Active Contracts" value={m.vendors.filter(v => v.contractStatus === 'Active').length} color="#15803D" />
        <Kpi label="Expiring ≤30 days" value={expiring.length} color="#B45309" />
        <Kpi label="Contract Expired" value={expiredContracts.length} color="#B91C1C" />
      </div>

      {expiring.length > 0 && (
        <div style={{ background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: '#92400E', marginBottom: 12 }}>
          ⚠ Contract expiry within 30 days: {expiring.map(v => `${v.name} (${fmtDate(v.contractExpiry)})`).join(' · ')}
        </div>
      )}

      {/* Toolbar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
        <input placeholder="🔍 Search vendors…" value={search} onChange={e => setSearch(e.target.value)} style={{ ...inputStyle, minWidth: 200 }} />
        <select value={catF} onChange={e => setCatF(e.target.value)} style={selStyle}><option value="all">All Categories</option>{VENDOR_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        <select value={contractF} onChange={e => setContractF(e.target.value)} style={selStyle}><option value="all">All Contracts</option>{['Active', 'Pending', 'Expired'].map(c => <option key={c}>{c}</option>)}</select>
      </div>

      {/* Table */}
      <div style={{ background: '#fff', borderRadius: 10, border: '1px solid #E7EBF0', boxShadow: '0 1px 2px rgba(16,42,67,0.04)', overflow: 'auto', maxHeight: 'calc(100vh - 380px)', marginBottom: 14 }}>
        {listing.length ? (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead><tr>{['Vendor ID', 'Name', 'Category', 'Contact Person', 'Email', 'Phone', 'Contract', 'Total Spending', 'Actions'].map(h => (
              <th key={h} style={{ padding: '8px 10px', fontSize: 12, textTransform: 'uppercase', color: 'var(--fac-text-sub)', borderBottom: '1px solid var(--fac-line)', textAlign: /Spending/.test(h) ? 'right' : 'left', whiteSpace: 'nowrap', position: 'sticky' as const, top: 0, background: 'var(--fac-surface-2)' }}>{h}</th>
            ))}</tr></thead>
            <tbody>
              {listing.map(v => {
                const s = vendorStats.get(v.name);
                return (
                  <tr key={v.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={td()}><span style={{ fontFamily: 'monospace', color: 'var(--fac-text-sub)' }}>{v.id}</span></td>
                    <td style={td()}>
                      <span onClick={() => setDetailId(v.id)} style={{ fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: '#CBD5E1' }}>{v.name}</span>
                    </td>
                    <td style={td()}>{v.category}</td>
                    <td style={td()}>{v.contactPerson || '—'}</td>
                    <td style={td()}>{v.email || '—'}</td>
                    <td style={td()}>{v.phone || '—'}</td>
                    <td style={td()}>
                      <Badge status={v.contractStatus === 'Active' ? 'Active' : v.contractStatus === 'Expired' ? 'Expired' : 'On Hold'} />
                      {v.contractExpiry ? <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>{fmtDate(v.contractExpiry)}</div> : null}
                    </td>
                    <td style={td(true)}>{s ? <b>{fmtMoney(s.total, m.settings.currency)}</b> : '—'}</td>
                    <td style={td()}>
                      <button className="btn-ghost btn-xs" onClick={() => setDetailId(v.id)}>View</button>
                      <button className="btn-ghost btn-xs" onClick={() => { setEditId(v.id); setForm(v); setFormOpen(true); }}>Edit</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : <Empty text={m.vendors.length ? 'No vendors match the filters' : 'No vendors yet — add your first marketing supplier (vendors entered here appear in the expense form)'} />}
      </div>

      {/* Create/edit */}
      {formOpen && (
        <Modal open onClose={guard.ask} title={editId ? `Edit Vendor — ${form.id}` : 'Add Vendor'} size="lg" footer={
          <>
            <button className="btn-outline btn-sm" onClick={guard.ask}>Cancel</button>
            <button className="btn-primary btn-sm" onClick={save}>{editId ? 'Save Changes' : 'Add Vendor'}</button>
          </>
        }>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: '62vh', overflow: 'auto', paddingRight: 4 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Vendor ID</label>
                <input value={form.id} readOnly style={{ ...inputStyle, width: '100%', background: 'var(--fac-surface-2)', color: 'var(--fac-text-sub)' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Vendor Name *</label>
                <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Category *</label>
                <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))} style={{ ...inputStyle, width: '100%' }}>{VENDOR_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Contact Person</label>
                <input value={form.contactPerson} onChange={e => setForm(f => ({ ...f, contactPerson: e.target.value }))} list="mkt-vendor-emp" style={{ ...inputStyle, width: '100%' }} />
                <datalist id="mkt-vendor-emp">{EMPLOYEE_NAMES.map(n => <option key={n} value={n} />)}</datalist></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Email</label>
                <input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Phone</label>
                <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Contract Status</label>
                <select value={form.contractStatus} onChange={e => setForm(f => ({ ...f, contractStatus: e.target.value as MktVendorRec['contractStatus'] }))} style={{ ...inputStyle, width: '100%' }}>{['Active', 'Pending', 'Expired'].map(c => <option key={c}>{c}</option>)}</select></div>
              <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Contract Expiry</label>
                <input type="date" value={form.contractExpiry} onChange={e => setForm(f => ({ ...f, contractExpiry: e.target.value }))} style={{ ...inputStyle, width: '100%' }} /></div>
            </div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Services</label>
              <textarea rows={2} value={form.services} onChange={e => setForm(f => ({ ...f, services: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></div>
            <div><label style={{ fontSize: 12, fontWeight: 700, color: 'var(--fac-text-sub)', marginBottom: 3, textTransform: 'uppercase', display: 'block' }}>Notes</label>
              <textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} style={{ ...inputStyle, width: '100%', resize: 'vertical' }} /></div>
            {editId && <div style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>Created {fmtDate(form.createdAt)} · spending history is derived from linked Marketing Expenses.</div>}
          </div>
        </Modal>
      )}

      {/* Detail */}
      {detail && (
        <Modal open onClose={() => setDetailId(null)} title={`Vendor ${detail.id} — ${detail.name}`} size="md" footer={
          <>
            <button className="btn-outline btn-sm" onClick={() => { setDetailId(null); setEditId(detail.id); setForm(detail); setFormOpen(true); }}>Edit</button>
            <button className="btn-danger btn-sm" onClick={() => setConfirmDel(detail)}>Delete</button>
          </>
        }>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 12, color: '#334155', marginBottom: 12 }}>
            <div>Category: <b>{detail.category}</b></div>
            <div>Contract: <b>{detail.contractStatus}</b>{detail.contractExpiry ? ` → expires ${fmtDate(detail.contractExpiry)}` : ''}</div>
            <div>Contact: <b>{detail.contactPerson || '—'}</b></div>
            <div>Email / Phone: <b>{detail.email || '—'}</b> · <b>{detail.phone || '—'}</b></div>
            <div style={{ gridColumn: '1 / -1' }}>Services: {detail.services || '—'}</div>
            {detail.notes && <div style={{ gridColumn: '1 / -1' }}>Notes: {detail.notes}</div>}
          </div>

          <Panel title="Financials (from Marketing Expenses)">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
              <div style={{ fontSize: 12 }}>Total Spending: <b>{detailStats ? fmtMoney(detailStats.total, m.settings.currency) : '—'}</b></div>
              <div style={{ fontSize: 12 }}>Expenses: <b>{detailStats?.n || 0}</b></div>
            </div>
            <b style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Related Campaigns:</b>{' '}
            {detailCampaigns.length ? detailCampaigns.join(', ') : <span style={{ fontSize: 12, color: 'var(--fac-text-mute)' }}>No expenses linked to campaigns yet</span>}
            <div style={{ marginTop: 10 }}>
              <b style={{ fontSize: 12, color: 'var(--fac-text-sub)' }}>Expense history:</b>
              {detailExpenses.length ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginTop: 6 }}>
                  <thead><tr><th style={thP()}>ID</th><th style={thP()}>Date</th><th style={thP()}>Category</th><th style={thP(true)}>Total</th><th style={thP()}>Status</th></tr></thead>
                  <tbody>{detailExpenses.slice(0, 8).map(e => (
                    <tr key={e.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={td()}>{e.id}</td><td style={td()}>{fmtDate(e.date)}</td><td style={td()}>{e.category}</td>
                      <td style={td(true)}>{fmtMoney(e.total, m.settings.currency)}</td><td style={td()}>{e.status}</td>
                    </tr>
                  ))}</tbody>
                </table>
              ) : <div style={{ fontSize: 12, color: 'var(--fac-text-mute)', marginTop: 4 }}>No expenses recorded for this vendor yet.</div>}
            </div>
          </Panel>
        </Modal>
      )}

      {/* Delete confirmation */}
      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete Vendor" size="sm" footer={
        <>
          <button className="btn-outline btn-sm" onClick={() => setConfirmDel(null)}>Cancel</button>
          <button className="btn-danger btn-sm" onClick={() => {
            if (confirmDel) {
              m.setVendors(prev => prev.filter(v => v.id !== confirmDel.id));
              m.addActivity('Vendor', confirmDel.id, 'Vendor deleted', confirmDel.name);
              m.toast('Vendor deleted');
            }
            setConfirmDel(null); setDetailId(null);
          }}>Delete Permanently</button>
        </>
      }>
        <p style={{ fontSize: 12, color: '#334155' }}>Delete vendor <b>{confirmDel?.name}</b>? Historic expenses keep their vendor name; only the directory record is removed.</p>
      </Modal>

      {guard.modal}
    </div>
  );
}
