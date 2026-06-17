'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS } from '@/data/users';
import type { SystemUser } from '@/types';

export default function AdminPanel() {
  const {
    currentUser, requests, auditLogs, addUser, updateUser, lang,
  } = useERP();

  const [tab, setTab] = useState<'overview' | 'users' | 'audit'>('overview');
  const [userModal, setUserModal] = useState(false);
  const [editUser, setEditUser] = useState<SystemUser | null>(null);
  const [userForm, setUserForm] = useState({ username: '', password: '123456', name: '', role: 'Employee', dept: '', email: '' });

  const isAdmin = currentUser?.role === 'Super Admin';

  const pending = requests.filter(r => r.status === 'Pending').length;
  const accepted = requests.filter(r => r.status === 'Accepted').length;
  const completed = requests.filter(r => r.status === 'Completed').length;
  const rejected = requests.filter(r => r.status === 'Rejected').length;
  const total = requests.length;

  const resetUserForm = () => {
    setUserForm({ username: '', password: '123456', name: '', role: 'Employee', dept: '', email: '' });
    setEditUser(null);
  };

  const openEditUser = (u: SystemUser) => {
    setEditUser(u);
    setUserForm({ username: u.username, password: u.password, name: u.name, role: u.role, dept: u.dept, email: u.email });
    setUserModal(true);
  };

  const handleUserSubmit = () => {
    if (editUser) {
      updateUser(editUser.username, {
        name: userForm.name,
        role: userForm.role,
        dept: userForm.dept,
        email: userForm.email,
        password: userForm.password,
      });
    } else {
      const initials = userForm.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
      addUser({ ...userForm, status: 'Active', lastLogin: null, avatar: initials });
    }
    resetUserForm();
    setUserModal(false);
  };

  if (!isAdmin) {
    return (
      <div className="module-content">
        <div className="card" style={{ textAlign: 'center', padding: '60px 20px' }}>
          <div style={{ fontSize: 48, marginBottom: 14 }}>🔒</div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-main)', marginBottom: 8 }}>Access Denied</div>
          <div style={{ fontSize: 13, color: 'var(--text-sub)' }}>Super Admin access required for this module.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="module-content">
      <div className="dept-hero" style={{ background: 'linear-gradient(135deg,#2A2510,#4B471A)', marginBottom: 24 }}>
        <div className="dept-hero-content">
          <div className="dept-hero-title">⚙️ Admin Control Panel</div>
          <div className="dept-hero-sub">System management, users, and audit</div>
        </div>
      </div>

      <div className="tab-bar" style={{ marginBottom: 16 }}>
        {(['overview', 'users', 'audit'] as const).map(t => (
          <button key={t} className={`tab-btn ${tab === t ? 'active' : ''}`} onClick={() => setTab(t)} style={tab === t ? { background: '#4B471A', color: '#fff', borderColor: '#4B471A' } : {}}>
            {t === 'overview' ? '📊 Overview' : t === 'users' ? '👥 Users' : '🔒 Audit Log'}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card"><div className="kpi-icon">📨</div><div className="kpi-value">{total}</div><div className="kpi-label">Total Requests</div></div>
            <div className="kpi-card"><div className="kpi-icon">⏳</div><div className="kpi-value">{pending}</div><div className="kpi-label">Pending</div></div>
            <div className="kpi-card"><div className="kpi-icon">✅</div><div className="kpi-value">{accepted}</div><div className="kpi-label">Accepted</div></div>
            <div className="kpi-card"><div className="kpi-icon">✔️</div><div className="kpi-value">{completed}</div><div className="kpi-label">Completed</div></div>
            <div className="kpi-card"><div className="kpi-icon">❌</div><div className="kpi-value">{rejected}</div><div className="kpi-label">Rejected</div></div>
          </div>
          <div className="card" style={{ marginTop: 16 }}>
            <div className="section-label">📋 Recent Requests</div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>ID</th><th>Title</th><th>Submitter</th><th>Dept</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>
                  {requests.slice(0, 10).map(r => (
                    <tr key={r.id}>
                      <td className="td-mono">{r.id}</td>
                      <td style={{ fontWeight: 600 }}>{r.title}</td>
                      <td className="td-sub">{r.submittedName}</td>
                      <td className="td-sub">{r.targetDept}</td>
                      <td><span className={`badge ${r.status === 'Completed' ? 'badge-green' : r.status === 'Rejected' ? 'badge-red' : r.status === 'Accepted' ? 'badge-blue' : 'badge-gold'}`}>{r.status}</span></td>
                      <td className="td-sub">{r.date}</td>
                    </tr>
                  ))}
                  {requests.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)' }}>No requests yet</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'users' && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <div className="section-label" style={{ margin: 0 }}>👥 User Accounts ({USERS.length})</div>
            <button className="btn-primary" onClick={() => { resetUserForm(); setUserModal(true); }}>+ Add User</button>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>User</th><th>Username</th><th>Role</th><th>Department</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {USERS.map(u => (
                  <tr key={u.id}>
                    <td style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div className="avatar" style={{ width: 28, height: 28, fontSize: 10, background: u.role === 'Super Admin' ? 'linear-gradient(135deg,#B83030,#4B471A)' : 'linear-gradient(135deg,#A85622,#4B471A)' }}>{u.avatar}</div>
                      <span style={{ fontWeight: 600 }}>{u.name}</span>
                    </td>
                    <td className="td-mono">{u.username}</td>
                    <td><span className={`badge ${u.role === 'Super Admin' ? 'badge-red' : 'badge-blue'}`}>{u.role}</span></td>
                    <td className="td-sub">{u.dept}</td>
                    <td><span className={`badge ${u.status === 'Active' ? 'badge-green' : 'badge-gray'}`}>{u.status}</span></td>
                    <td><button className="btn-sm" onClick={() => openEditUser(u)}>Edit</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="card">
          <div className="section-label">🔒 System Audit Log</div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>User</th><th>Action</th><th>Module</th><th>IP</th></tr></thead>
              <tbody>
                {auditLogs.map((log, i) => (
                  <tr key={i}>
                    <td className="td-sub">{log.time}</td>
                    <td className="td-mono">{log.user}</td>
                    <td style={{ fontWeight: 500 }}>{log.action}</td>
                    <td className="td-sub">{log.module}</td>
                    <td className="td-sub">{log.ip}</td>
                  </tr>
                ))}
                {auditLogs.length === 0 && <tr><td colSpan={5} style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)' }}>No audit logs yet</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* User Modal */}
      {userModal && (
        <div className="modal-overlay" onClick={() => { setUserModal(false); resetUserForm(); }}>
          <div className="form-window" onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">{editUser ? '✏️ Edit User' : '➕ Add User'}</div>
              <button className="form-close" onClick={() => { setUserModal(false); resetUserForm(); }}>✕</button>
            </div>
            <div className="form-body">
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input className="form-input" value={userForm.name} onChange={e => setUserForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Username</label>
                <input className="form-input" value={userForm.username} onChange={e => setUserForm(f => ({ ...f, username: e.target.value }))} disabled={!!editUser} />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input className="form-input" type="password" value={userForm.password} onChange={e => setUserForm(f => ({ ...f, password: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Role</label>
                <select className="form-select" value={userForm.role} onChange={e => setUserForm(f => ({ ...f, role: e.target.value }))}>
                  <option value="Employee">Employee</option>
                  <option value="Super Admin">Super Admin</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Department</label>
                <input className="form-input" value={userForm.dept} onChange={e => setUserForm(f => ({ ...f, dept: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Email</label>
                <input className="form-input" type="email" value={userForm.email} onChange={e => setUserForm(f => ({ ...f, email: e.target.value }))} />
              </div>
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => { setUserModal(false); resetUserForm(); }}>Cancel</button>
                <button className="btn-submit" onClick={handleUserSubmit} disabled={!userForm.name || !userForm.username}>{editUser ? 'Update' : 'Add User'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
