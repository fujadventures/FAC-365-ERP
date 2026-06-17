'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';

const num = (n: number) => n.toLocaleString();
const today = new Date().toISOString().slice(0, 10);

const FINE_TYPES = ['Speeding', 'Parking', 'Signal', 'Other'];

const initials = (name: string) =>
  name.split(' ').slice(0, 2).map(w => w[0]).join('');

interface FineForm {
  vehicle: string;
  driver: string;
  amount: string;
  date: string;
  type: string;
  notes: string;
}

const EMPTY_FORM: FineForm = { vehicle: '', driver: '', amount: '', date: today, type: 'Speeding', notes: '' };

export default function Rangers() {
  const { employees, fines, budgetData, addFine, updateFine, currentUser } = useERP();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FineForm>(EMPTY_FORM);

  const isSuperAdmin = currentUser?.role === 'Super Admin';
  const deptEmployees = currentUser && !isSuperAdmin ? employees.filter(e => e.dept === currentUser.dept) : employees;
  const rangers = deptEmployees;
  const onDuty = rangers.filter(e => e.status === 'Active').length;
  const activeFines = fines.filter(f => f.status === 'Unpaid').length;
  const rangerBudget = budgetData.find(b => b.dept === 'Rangers');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    addFine({
      vehicle: form.vehicle,
      driver: form.driver,
      amount: Number(form.amount),
      date: form.date,
      type: form.type,
      status: 'Unpaid',
      notes: form.notes,
    });
    setModalOpen(false);
    setForm(EMPTY_FORM);
  };

  const markPaid = (id: string) => updateFine(id, { status: 'Paid' });

  return (
    <div>
      {/* Hero */}
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#4B471A,#2A2510)' }}>
        <div>
          <div className="dept-hero-title">Ranger Operations</div>
          <div className="dept-hero-sub">Field Operations, Patrols &amp; Enforcement</div>
        </div>
        <div className="dept-hero-stats">
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{rangers.length}</div>
            <div className="dept-hero-stat-lbl">Rangers</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{onDuty}</div>
            <div className="dept-hero-stat-lbl">On Duty</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">{activeFines}</div>
            <div className="dept-hero-stat-lbl">Active Fines</div>
          </div>
          <div className="dept-hero-stat">
            <div className="dept-hero-stat-val">24</div>
            <div className="dept-hero-stat-lbl">Patrols</div>
          </div>
        </div>
      </div>

      {/* Stat Tiles */}
      <div className="stat-grid-4" style={{ gap: 12, marginBottom: 24 }}>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#4B471A' }} />
          <div className="stat-icon">🏔️</div>
          <div className="stat-val">{rangers.length}</div>
          <div className="stat-lbl">Rangers</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#1A6B4A' }} />
          <div className="stat-icon">✅</div>
          <div className="stat-val">{onDuty}</div>
          <div className="stat-lbl">On Duty</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#888' }} />
          <div className="stat-icon">⚠️</div>
          <div className="stat-val">0</div>
          <div className="stat-lbl">Incidents</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#C53030' }} />
          <div className="stat-icon">📋</div>
          <div className="stat-val">{fines.length}</div>
          <div className="stat-lbl">Fines</div>
        </div>
        <div className="stat-tile">
          <div className="stat-tile-stripe" style={{ background: '#A85622' }} />
          <div className="stat-icon">💰</div>
          <div className="stat-val">AED {rangerBudget ? num(rangerBudget.budget) : '—'}</div>
          <div className="stat-lbl">Budget</div>
        </div>
      </div>

      {/* Ranger Cards */}
      <div className="section-label" style={{ marginBottom: 12 }}>Ranger Team</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px,1fr))', gap: 12, marginBottom: 28 }}>
        {rangers.map(emp => (
          <div className="card" key={emp.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 44, height: 44, borderRadius: '50%', background: emp.color,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#fff', fontWeight: 700, fontSize: 16, flexShrink: 0,
            }}>
              {initials(emp.name)}
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{emp.name}</div>
              <div style={{ fontSize: 12, color: '#888' }}>{emp.role}</div>
              <span className="badge" style={{ background: emp.status === 'Active' ? '#1A6B4A' : '#888', color: '#fff', fontSize: 10, marginTop: 4, display: 'inline-block' }}>{emp.status}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Fines Section */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div className="section-label">Traffic Fines</div>
        <button className="btn-primary" onClick={() => { setForm(EMPTY_FORM); setModalOpen(true); }}>+ Add Fine</button>
      </div>

      <div className="table-wrap">
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr className="table-header">
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Fine ID</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Vehicle</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Driver</th>
              <th style={{ textAlign: 'right', padding: '8px 12px' }}>Amount</th>
              <th style={{ textAlign: 'center', padding: '8px 12px' }}>Type</th>
              <th style={{ textAlign: 'center', padding: '8px 12px' }}>Status</th>
              <th style={{ textAlign: 'left', padding: '8px 12px' }}>Notes</th>
              <th style={{ textAlign: 'center', padding: '8px 12px' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {fines.length === 0 ? (
              <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: '#888' }}>No fines recorded.</td></tr>
            ) : fines.map(f => (
              <tr key={f.id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={{ padding: '8px 12px', fontFamily: 'monospace', fontSize: 12 }}>{f.id}</td>
                <td style={{ padding: '8px 12px' }}>{f.vehicle}</td>
                <td style={{ padding: '8px 12px' }}>{f.driver}</td>
                <td style={{ padding: '8px 12px', textAlign: 'right', fontWeight: 600 }}>AED {num(f.amount)}</td>
                <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                  <span className="badge" style={{ background: '#6E6A28', color: '#fff', fontSize: 11 }}>{f.type}</span>
                </td>
                <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                  <span className="badge" style={{ background: f.status === 'Paid' ? '#1A6B4A' : '#C53030', color: '#fff', fontSize: 11 }}>{f.status}</span>
                </td>
                <td style={{ padding: '8px 12px', fontSize: 12, color: '#888' }}>{f.notes}</td>
                <td style={{ padding: '8px 12px', textAlign: 'center' }}>
                  {f.status !== 'Paid' && (
                    <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => markPaid(f.id)}>Mark Paid</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add Fine Modal */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">+ Add Fine</span>
              <button className="form-close" onClick={() => setModalOpen(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label">Vehicle</label>
                <input className="form-input" value={form.vehicle} onChange={e => setForm(f => ({ ...f, vehicle: e.target.value }))} placeholder="Plate / Vehicle ID" required />
              </div>
              <div className="form-group">
                <label className="form-label">Driver</label>
                <select className="form-select" value={form.driver} onChange={e => setForm(f => ({ ...f, driver: e.target.value }))}>
                  <option value="">Select Driver</option>
                  {deptEmployees.map(emp => <option key={emp.id} value={emp.name}>{emp.name}</option>)}
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Amount (AED)</label>
                  <input type="number" className="form-input" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Type</label>
                <select className="form-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                  {FINE_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Notes</label>
                <input className="form-input" value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-submit">Add Fine</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
