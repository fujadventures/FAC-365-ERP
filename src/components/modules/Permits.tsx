'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { Badge } from '@/components/ui/Badge';
import { StatTile } from '@/components/ui/StatTile';
import { PERMIT_CATS, PERMIT_TYPES } from '@/data/permits';
import type { Permit } from '@/types';

const num = (n: number) => n.toLocaleString();

type FilterStatus = 'All' | 'Active' | 'Pending' | 'Expiring';

interface PermitFormState {
  company: string;
  type: string;
  cat: string;
  status: string;
  expiry: string;
  revenue: string;
  invoice: string;
  invDate: string;
}

const PERMIT_STATUSES = ['Active', 'Pending', 'Expiring', 'Expired'];

const today = new Date().toISOString().slice(0, 10);

const EMPTY_FORM: PermitFormState = {
  company: '',
  type: PERMIT_TYPES[0],
  cat: PERMIT_CATS[0],
  status: 'Active',
  expiry: '',
  revenue: '',
  invoice: '',
  invDate: today,
};

export default function Permits() {
  const { permits, addPermit, updatePermit, deletePermit } = useERP();

  const [filter, setFilter] = useState<FilterStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPermit, setEditingPermit] = useState<Permit | null>(null);
  const [form, setForm] = useState<PermitFormState>(EMPTY_FORM);

  // Derived stats
  const activeCount = permits.filter((p) => p.status === 'Active').length;
  const expiringCount = permits.filter((p) => p.status === 'Expiring').length;
  const pendingCount = permits.filter((p) => p.status === 'Pending').length;
  const totalRevenue = permits.reduce((sum, p) => sum + p.revenue, 0);
  const avgRevenue = permits.length > 0 ? Math.round(totalRevenue / permits.length) : 0;

  // Filtered list
  const filtered =
    filter === 'All'
      ? permits
      : permits.filter((p) => p.status === filter);

  const openAdd = () => {
    setEditingPermit(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (p: Permit) => {
    setEditingPermit(p);
    setForm({
      company: p.company,
      type: p.type,
      cat: p.cat,
      status: p.status,
      expiry: p.expiry === '—' ? '' : p.expiry,
      revenue: String(p.revenue),
      invoice: p.invoice,
      invDate: p.invDate,
    });
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Omit<Permit, 'id'> = {
      company: form.company,
      type: form.type,
      cat: form.cat,
      status: form.status,
      expiry: form.expiry || '—',
      revenue: parseFloat(form.revenue) || 0,
      invoice: form.invoice,
      invDate: form.invDate,
    };
    if (editingPermit) {
      updatePermit(editingPermit.id, payload);
    } else {
      addPermit(payload);
    }
    setModalOpen(false);
  };

  const handleDelete = (id: string) => {
    if (window.confirm('Delete this permit?')) {
      deletePermit(id);
    }
  };

  return (
    <div className="module-content">
      {/* Hero */}
      <div
        className="dept-hero"
        style={{
          background: 'linear-gradient(135deg,#005172,#003A52)',
          marginBottom: 24,
        }}
      >
        <div className="dept-hero-content">
          <div className="dept-hero-title">Permit Management</div>
          <div className="dept-hero-sub">Commercial &amp; Government Permit Registry</div>
          <div className="dept-hero-stats">
            <div className="dept-hero-stat">
              <span className="dept-hero-stat-val">{activeCount}</span>
              <span className="dept-hero-stat-lbl">Active Permits</span>
            </div>
            <div className="dept-hero-stat">
              <span className="dept-hero-stat-val">AED {num(totalRevenue)}</span>
              <span className="dept-hero-stat-lbl">Total Revenue</span>
            </div>
            <div className="dept-hero-stat">
              <span className="dept-hero-stat-val">{expiringCount}</span>
              <span className="dept-hero-stat-lbl">Expiring Soon</span>
            </div>
            <div className="dept-hero-stat">
              <span className="dept-hero-stat-val">{pendingCount}</span>
              <span className="dept-hero-stat-lbl">Pending</span>
            </div>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid-4">
        <StatTile
          icon="🪪"
          value={activeCount}
          label="Active"
          color="#1A6B4A"
          stripe="#1A6B4A"
        />
        <StatTile
          icon="⚠️"
          value={expiringCount}
          label="Expiring"
          color="#C53030"
          stripe="#C53030"
        />
        <StatTile
          icon="⏳"
          value={pendingCount}
          label="Pending"
          color="#B45309"
          stripe="#B45309"
        />
        <StatTile
          icon="💰"
          value={`AED ${num(totalRevenue)}`}
          label="Total Revenue"
          color="#005172"
          stripe="#005172"
        />
        <StatTile
          icon="📊"
          value={`AED ${num(avgRevenue)}`}
          label="Avg Revenue"
          color="#A85622"
          stripe="#A85622"
        />
      </div>

      {/* Actions + filters */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 8,
        }}
      >
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['All', 'Active', 'Pending', 'Expiring'] as FilterStatus[]).map((s) => (
            <button
              key={s}
              className={`tab-btn${filter === s ? ' active' : ''}`}
              style={filter === s ? { background: '#005172', borderColor: 'transparent', color: '#fff' } : {}}
              onClick={() => setFilter(s)}
            >
              {s}
            </button>
          ))}
        </div>
        <button className="btn-primary" onClick={openAdd}>
          + Add Permit
        </button>
      </div>

      {/* Table */}
      <div className="table-wrap" style={{ marginTop: 8 }}>
        <table>
          <thead>
            <tr>
              <th>Permit ID</th>
              <th>Company</th>
              <th>Type</th>
              <th>Category</th>
              <th>Status</th>
              <th>Expiry</th>
              <th>Revenue (AED)</th>
              <th>Invoice</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td
                  colSpan={9}
                  style={{ textAlign: 'center', color: '#888', padding: '24px 0' }}
                >
                  No permits match this filter.
                </td>
              </tr>
            )}
            {filtered.map((p) => (
              <tr key={p.id}>
                <td className="td-mono">{p.id}</td>
                <td style={{ fontWeight: 600 }}>{p.company}</td>
                <td>{p.type}</td>
                <td>
                  <span className="badge badge-blue">{p.cat}</span>
                </td>
                <td>
                  <Badge status={p.status} />
                </td>
                <td
                  style={{
                    color:
                      p.status === 'Expiring'
                        ? '#C53030'
                        : p.expiry === '—'
                        ? 'var(--text-sub)'
                        : undefined,
                    fontWeight: p.status === 'Expiring' ? 700 : undefined,
                  }}
                >
                  {p.expiry}
                </td>
                <td style={{ fontWeight: 600, color: p.revenue > 0 ? '#1A6B4A' : 'var(--text-sub)' }}>
                  {p.revenue > 0 ? num(p.revenue) : '—'}
                </td>
                <td className="td-sub">{p.invoice || '—'}</td>
                <td>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn-sm" onClick={() => openEdit(p)}>
                      Edit
                    </button>
                    <button
                      className="btn-sm"
                      style={{ background: '#fee2e2', color: '#C53030' }}
                      onClick={() => handleDelete(p.id)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="form-window" onClick={(e) => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">
                🪪 {editingPermit ? `Edit — ${editingPermit.id}` : 'New Permit'}
              </div>
              <button className="form-close" onClick={() => setModalOpen(false)}>
                ✕
              </button>
            </div>
            <div className="form-body">
              <form onSubmit={handleSubmit}>
                {/* Company */}
                <div className="form-group">
                  <label className="form-label">Company</label>
                  <input
                    className="form-input"
                    required
                    value={form.company}
                    onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
                    placeholder="Company name"
                  />
                </div>

                {/* Type + Category */}
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Type</label>
                    <select
                      className="form-select"
                      value={form.type}
                      onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                    >
                      {PERMIT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Category</label>
                    <select
                      className="form-select"
                      value={form.cat}
                      onChange={(e) => setForm((f) => ({ ...f, cat: e.target.value }))}
                    >
                      {PERMIT_CATS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Status + Expiry */}
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Status</label>
                    <select
                      className="form-select"
                      value={form.status}
                      onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                    >
                      {PERMIT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Expiry Date</label>
                    <input
                      className="form-input"
                      type="date"
                      value={form.expiry}
                      onChange={(e) => setForm((f) => ({ ...f, expiry: e.target.value }))}
                    />
                  </div>
                </div>

                {/* Revenue */}
                <div className="form-group">
                  <label className="form-label">Revenue (AED)</label>
                  <input
                    className="form-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.revenue}
                    onChange={(e) => setForm((f) => ({ ...f, revenue: e.target.value }))}
                    placeholder="0.00"
                  />
                </div>

                {/* Invoice No + Invoice Date */}
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Invoice No.</label>
                    <input
                      className="form-input"
                      value={form.invoice}
                      onChange={(e) => setForm((f) => ({ ...f, invoice: e.target.value }))}
                      placeholder="INV-XXX"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Invoice Date</label>
                    <input
                      className="form-input"
                      type="date"
                      value={form.invDate}
                      onChange={(e) => setForm((f) => ({ ...f, invDate: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-actions">
                  <button
                    type="button"
                    className="btn-cancel"
                    onClick={() => setModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="btn-submit">
                    {editingPermit ? 'Save Changes' : 'Create Permit'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
