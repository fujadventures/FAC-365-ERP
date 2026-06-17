'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { DEPT_COLORS, MODULE_ICONS, MODULE_LABELS, ACCESS_LVLS } from '@/data/constants';
import { Badge } from '@/components/ui/Badge';

function initials(name: string) {
  return name.split(' ').slice(0, 2).map(w => w[0]).join('');
}

export function EmployeeModal() {
  const { employees, empModalOpen, empModalId, empEditModalOpen, empEditModalId, closeEmpModal, openEmpEditModal, closeEmpEditModal, updateEmployee } = useERP();

  const emp = empModalOpen && empModalId ? employees.find(e => e.id === empModalId) : null;
  const editEmp = empEditModalOpen && empEditModalId ? employees.find(e => e.id === empEditModalId) : null;

  const [form, setForm] = useState<Record<string, string>>({});

  function openEdit() {
    if (!emp) return;
    setForm({
      name: emp.name, dept: emp.dept, status: emp.status, role: emp.role,
      email: emp.email || '', phone: emp.phone || '', nationality: emp.nationality || '',
      visa: emp.visa || '', join: emp.join || '', perf: String(emp.perf || 0),
    });
    openEmpEditModal(emp.id);
  }

  function saveEdit() {
    if (!editEmp) return;
    updateEmployee(editEmp.id, {
      name: form.name || editEmp.name,
      dept: form.dept,
      status: form.status,
      role: form.role || editEmp.role,
      email: form.email,
      phone: form.phone,
      nationality: form.nationality,
      visa: form.visa as 'Citizen' | 'Residence' | 'Visit',
      join: form.join,
      perf: parseInt(form.perf) || 0,
    });
    closeEmpEditModal();
    closeEmpModal();
  }

  if (empEditModalOpen && editEmp) {
    const depts = Object.keys(DEPT_COLORS);
    return (
      <div className="modal-overlay" onClick={closeEmpEditModal}>
        <div className="form-window" onClick={e => e.stopPropagation()}>
          <div className="form-head">
            <span className="form-title">✏️ Edit Employee — {editEmp.id}</span>
            <button className="form-close" onClick={closeEmpEditModal}>✕</button>
          </div>
          <div className="form-body">
            <div className="form-group">
              <label className="form-label">Full Name</label>
              <input className="form-input" value={form.name || ''} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Department</label>
                <select className="form-select" value={form.dept || ''} onChange={e => setForm(f => ({ ...f, dept: e.target.value }))}>
                  {depts.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="form-select" value={form.status || ''} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                  {['Active', 'Inactive', 'On Leave', 'Terminated'].map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Role / Title</label>
              <input className="form-input" value={form.role || ''} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Email</label>
                <input className="form-input" value={form.email || ''} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Phone</label>
                <input className="form-input" value={form.phone || ''} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Nationality</label>
                <input className="form-input" value={form.nationality || ''} onChange={e => setForm(f => ({ ...f, nationality: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Visa</label>
                <select className="form-select" value={form.visa || ''} onChange={e => setForm(f => ({ ...f, visa: e.target.value }))}>
                  <option>Citizen</option><option>Residence</option><option>Visit</option>
                </select>
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Join Date</label>
                <input className="form-input" type="date" value={form.join || ''} onChange={e => setForm(f => ({ ...f, join: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Performance %</label>
                <input className="form-input" type="number" min={0} max={100} value={form.perf || ''} onChange={e => setForm(f => ({ ...f, perf: e.target.value }))} />
              </div>
            </div>
            <div className="form-actions">
              <button className="btn-cancel" onClick={closeEmpEditModal}>Cancel</button>
              <button className="btn-submit" onClick={saveEdit}>💾 Save Changes</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!empModalOpen || !emp) return null;

  const col = DEPT_COLORS[emp.dept] || '#A85622';
  const perfColor = emp.perf >= 90 ? '#4B471A' : emp.perf >= 80 ? '#6E6A28' : emp.perf >= 70 ? '#A85622' : '#C53030';

  return (
    <div className="modal-overlay" onClick={closeEmpModal}>
      <div className="emp-modal-window" onClick={e => e.stopPropagation()}>
        <div className="emp-modal-head">
          <div className="emp-modal-avatar" style={{ background: `linear-gradient(135deg,${col},${col}99)` }}>
            {initials(emp.name)}
          </div>
          <div className="emp-modal-info">
            <div className="emp-modal-name">{emp.name}</div>
            <div className="emp-modal-role">{emp.role}</div>
            <div className="emp-modal-meta">
              <span>{emp.dept}</span>
              <span>{emp.email || '—'}</span>
              <span>{emp.phone || '—'}</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <button className="btn-sm" onClick={openEdit} style={{ background: col, color: '#fff', border: 'none', padding: '6px 12px' }}>✏️ Edit</button>
            <button className="emp-modal-close" onClick={closeEmpModal}>✕</button>
          </div>
        </div>
        <div className="emp-modal-body">
          <div className="emp-modal-section">
            <div className="emp-modal-section-title">Employee Details</div>
            <div className="emp-modal-details">
              {[
                ['Employee ID', emp.id],
                ['Department', <span style={{ color: col }}>{emp.dept}</span>],
                ['Nationality', emp.nationality || '—'],
                ['Visa Type', emp.visa || '—'],
                ['Status', <Badge status={emp.status || 'Active'} />],
                ['Joined', emp.join || '—'],
                ['Tasks', `${emp.tasks || 0} active`],
                ['Performance', <span style={{ color: perfColor, fontWeight: 800 }}>{emp.perf || 0}%</span>],
                ['Email', emp.email || '—'],
                ['Phone', emp.phone || '—'],
              ].map(([label, value], i) => (
                <div key={i} className="emp-detail-item">
                  <span className="emp-detail-label">{label as string}</span>
                  <span className="emp-detail-value">{value as React.ReactNode}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="emp-modal-section">
            <div className="emp-modal-section-title">System Access</div>
            <div className="access-grid">
              {Object.keys(emp.access || {}).length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>No access permissions configured.</div>
              ) : (
                Object.entries(emp.access).map(([module, lvl]) => (
                  <div key={module} className="access-item">
                    <div className="access-module">
                      <span>{MODULE_ICONS[module] || '📋'}</span>
                      {MODULE_LABELS[module] || module}
                    </div>
                    <span className={`access-lvl access-${lvl}`}>{ACCESS_LVLS[lvl] || lvl}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
