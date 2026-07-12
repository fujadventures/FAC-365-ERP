'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { USERS } from '@/data/users';
import type { SystemUser } from '@/types';
import CalendarView from '@/components/ui/CalendarView';

export default function AdminPanel() {
  const {
    currentUser, requests, auditLogs, addUser, updateUser, lang,
  } = useERP();

  const [tab, setTab] = useState<'overview' | 'users' | 'audit' | 'calendar'>('overview');
  const [userModal, setUserModal] = useState(false);
  const [editUser, setEditUser] = useState<SystemUser | null>(null);
  const [userForm, setUserForm] = useState({ username: '', password: '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', name: '', role: 'Employee', dept: '', email: '', files: [] as Attachment[] });

  const isAdmin = currentUser?.role === 'Super Admin';

  const pending = requests.filter(r => r.status === 'Pending').length;
  const accepted = requests.filter(r => r.status === 'Accepted').length;
  const completed = requests.filter(r => r.status === 'Completed').length;
  const rejected = requests.filter(r => r.status === 'Rejected').length;
  const total = requests.length;

  const resetUserForm = () => {
    setUserForm({ username: '', password: '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92', name: '', role: 'Employee', dept: '', email: '', files: [] });
    setEditUser(null);
  };

  const openEditUser = (u: SystemUser) => {
    setEditUser(u);
    setUserForm({ username: u.username, password: u.password, name: u.name, role: u.role, dept: u.dept, email: u.email, files: [] });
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
          <div style={{ fontSize: 48, marginBottom: 14 }}></div>
          <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-main)', marginBottom: 8 }}>Access Denied</div>
          <div style={{ fontSize: 13, color: 'var(--text-sub)' }}>Super Admin access required for this module.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="module-content">
      <ModuleHeader moduleId="admin" />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Admin Panel</div>
          {(['overview', 'users', 'audit', 'calendar'] as const).map(t => (
            <div key={t} className={`mn-item${tab === t ? ' active' : ''}`} onClick={() => setTab(t)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {t === 'overview' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
                {t === 'users' && <><circle cx="10" cy="7" r="3" /><path d="M5 17c0-3 2-6 5-6s5 3 5 6" /></>}
                {t === 'audit' && <><rect x="5" y="3" width="10" height="14" rx="1" /><path d="M8 3V2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1" /><path d="M7 8h6M7 11h6M7 14h6" /></>}
                {t === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{t === 'overview' ? 'Overview' : t === 'users' ? 'Users' : t === 'audit' ? 'Audit Log' : 'Calendar'}</span>
            </div>
          ))}
        </nav>
        <div style={{ flex: 1, minWidth: 0 }}>

      {tab === 'overview' && (
        <>
          {/* Warm Header */}
          <div style={{ background: 'linear-gradient(135deg,rgba(0,81,114,0.06),rgba(168,86,34,0.06))', borderRadius: 16, padding: '20px 24px', marginBottom: 18, border: '1px solid rgba(161,92,47,0.1)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 40, height: 40, borderRadius: 10, background: 'linear-gradient(135deg,#005172,#006B97)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: '0 2px 8px rgba(0,81,114,0.2)' }}>
                <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" width="18" height="18"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>
              </div>
              <div>
                <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-dark)', fontFamily: "'Poppins',sans-serif" }}>Admin Dashboard</div>
                <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>Full system overview at a glance</div>
              </div>
            </div>
          </div>

          {/* Glass KPI Cards */}
          <div className="kpi-grid" style={{gridTemplateColumns:'repeat(6,1fr)'}}>
            {[
              { value: total, label: 'Total Requests', sub: 'All time', icon: <><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></>, cl: 'k1', trendCl: 'trend-up' },
              { value: pending, label: 'Pending', sub: 'Awaiting review', icon: <><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/></>, cl: 'k2', trendCl: 'trend-up' },
              { value: accepted, label: 'Accepted', sub: 'In progress', icon: <><circle cx="7" cy="6" r="2.5"/><path d="M2 17c0-2.5 2.5-4.5 5-4.5s5 2 5 4.5"/></>, cl: 'k3', trendCl: 'trend-up' },
              { value: completed, label: 'Completed', sub: 'Finished', icon: <><path d="M14.5 2 8.5 8a4.5 4.5 0 1 0 3 3l6-6a2 2 0 0 0-3-3z"/></>, cl: 'k4', trendCl: 'trend-up' },
              { value: rejected, label: 'Rejected', sub: 'Needs attention', icon: <><circle cx="10" cy="10" r="7"/><path d="M6 10l3 3 5-5"/></>, cl: 'k5', trendCl: 'trend-down' },
              { value: USERS.length, label: 'Total Users', sub: 'System accounts', icon: <><circle cx="10" cy="7" r="3"/><path d="M5 17c0-3 2-6 5-6s5 3 5 6"/></>, cl: 'k6', trendCl: 'trend-up' },
            ].map(k => (
              <div key={k.label} className={`kpi-card ${k.cl}`} style={{ background: 'rgba(255,255,255,0.82)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
                <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" width="18" height="18">{k.icon}</svg></div></div>
                <div className="kpi-label">{k.label}</div>
                <div className="kpi-value">{k.value}</div>
                <div className={`kpi-trend ${k.trendCl}`}>{k.sub}</div>
              </div>
            ))}
          </div>

          {/* Request Overview Section */}
          <div className="section-header" style={{ marginTop: 22 }}>
            <div>
              <div className="section-title">Request Overview</div>
              <div className="section-sub">Pipeline distribution, recent activity & monthly trends</div>
            </div>
          </div>
          <div className="panel-row">
            {/* Status Distribution */}
            <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <div className="panel-title">Status Distribution</div>
                  <div className="panel-sub">Request counts by status</div>
                </div>
              </div>
              <div>
                {[
                  { label: 'Pending', value: pending, color: '#C98A1B', bg: 'rgba(201,138,27,0.1)' },
                  { label: 'Accepted', value: accepted, color: '#005172', bg: 'rgba(0,81,114,0.1)' },
                  { label: 'Completed', value: completed, color: '#2E8B57', bg: 'rgba(46,139,87,0.1)' },
                  { label: 'Rejected', value: rejected, color: '#B4432E', bg: 'rgba(180,67,46,0.1)' },
                ].map(s => (
                  <div key={s.label} className="legend-row">
                    <div className="legend-left"><div className="legend-dot" style={{ background: s.color }}/>{s.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="bar-track" style={{ width: 80, height: 5, background: 'rgba(161,92,47,0.08)', borderRadius: 3, overflow: 'hidden' }}>
                        <div className="bar-fill" style={{ width: `${total ? (s.value / total * 100) : 0}%`, background: `linear-gradient(90deg,${s.color},${s.color}88)`, borderRadius: 3 }}/>
                      </div>
                      <span className="legend-val">{s.value}</span>
                    </div>
                  </div>
                ))}
                {total === 0 && <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)', fontSize: 12 }}>No request data</div>}
              </div>
            </div>

            {/* Recent Requests */}
            <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
              <div className="panel-head" style={{ marginBottom: 6 }}>
                <div>
                  <div className="panel-title">Recent Requests</div>
                  <div className="panel-sub">Latest 5 requests</div>
                </div>
              </div>
              <div>
                {requests.slice(0, 5).map(r => (
                  <div key={r.id} className="list-item" style={{ padding: '7px 0' }}>
                    <div className="list-icon" style={{ background: r.status === 'Completed' ? 'rgba(46,139,87,0.1)' : r.status === 'Rejected' ? 'rgba(180,67,46,0.1)' : r.status === 'Accepted' ? 'rgba(0,81,114,0.1)' : 'rgba(201,138,27,0.1)', color: r.status === 'Completed' ? '#2E8B57' : r.status === 'Rejected' ? '#B4432E' : r.status === 'Accepted' ? '#005172' : '#C98A1B' }}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" width="15" height="15"><rect x="4" y="2" width="12" height="16" rx="1"/><path d="M7 7h6M7 10h6M7 13h4"/></svg>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="list-title" style={{ fontSize: 11.5 }}>{r.title}</div>
                      <div className="list-meta">{r.submittedName} &middot; {r.date}</div>
                    </div>
                    <span className={`status-tag ${r.status === 'Completed' ? 'tag-completed' : r.status === 'Rejected' ? 'tag-rejected' : r.status === 'Accepted' ? 'tag-progress' : 'tag-pending'}`}>{r.status}</span>
                  </div>
                ))}
                {requests.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>No requests yet</div>}
              </div>
            </div>

            {/* Timeline by Month */}
            <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <div className="panel-title">Request Timeline</div>
                  <div className="panel-sub">Monthly request volume</div>
                </div>
              </div>
              <div>
                {(() => {
                  const months: Record<string, number> = {};
                  requests.forEach(r => {
                    const m = r.date?.slice(0, 7) || 'Unknown';
                    months[m] = (months[m] || 0) + 1;
                  });
                  const entries = Object.entries(months).sort(([a],[b]) => a.localeCompare(b));
                  const maxVal = Math.max(...entries.map(([,v])=>v), 1);
                  return entries.length > 0 ? entries.slice(-6).map(([m, c]) => (
                    <div key={m} className="legend-row">
                      <div className="legend-left" style={{ fontSize: 10.5, minWidth: 55 }}>{m.slice(5)}/{m.slice(2,4)}</div>
                      <div className="bar-track" style={{ flex: 1, height: 6, background: 'rgba(161,92,47,0.08)', borderRadius: 3, overflow: 'hidden' }}>
                        <div className="bar-fill" style={{ width: `${(c/maxVal)*100}%`, background: 'linear-gradient(90deg,#005172,#006B97)', borderRadius: 3 }}/>
                      </div>
                      <span className="legend-val" style={{ minWidth: 24, textAlign: 'right' }}>{c}</span>
                    </div>
                  )) : <div style={{ textAlign: 'center', padding: 24, color: 'var(--text-sub)', fontSize: 12 }}>No timeline data</div>;
                })()}
              </div>
            </div>
          </div>

          {/* System Activity Section */}
          <div className="section-header" style={{ marginTop: 6 }}>
            <div>
              <div className="section-title">System Activity</div>
              <div className="section-sub">Audit trail, user breakdown & quick statistics</div>
            </div>
          </div>
          <div className="panel-row">
            {/* Recent Audit Logs */}
            <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
              <div className="panel-head" style={{ marginBottom: 6 }}>
                <div>
                  <div className="panel-title">Recent Audit Logs</div>
                  <div className="panel-sub">Latest system actions</div>
                </div>
              </div>
              <div>
                {auditLogs.slice(0, 6).map((log, i) => (
                  <div key={i} className="activity-item" style={{ padding: '7px 0' }}>
                    <div className="activity-dot" style={{ background: log.action?.toLowerCase().includes('delete') ? '#B4432E' : log.action?.toLowerCase().includes('create') ? '#2E8B57' : log.action?.toLowerCase().includes('update') ? '#C98A1B' : '#005172' }}/>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="list-title" style={{ fontSize: 11 }}>{log.action}</div>
                      <div className="list-meta">{log.user} &middot; {log.module} &middot; {log.time}</div>
                    </div>
                  </div>
                ))}
                {auditLogs.length === 0 && <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>No audit logs</div>}
              </div>
            </div>

            {/* User Activity Summary */}
            <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <div className="panel-title">User Activity Summary</div>
                  <div className="panel-sub">Accounts by role & status</div>
                </div>
              </div>
              <div>
                {[
                  { label: 'Super Admin', value: USERS.filter(u => u.role === 'Super Admin').length, color: '#B83030', bg: 'rgba(184,48,48,0.1)' },
                  { label: 'Manager', value: USERS.filter(u => u.role === 'Manager').length, color: '#A85622', bg: 'rgba(168,86,34,0.1)' },
                  { label: 'Employee', value: USERS.filter(u => u.role === 'Employee').length, color: '#005172', bg: 'rgba(0,81,114,0.1)' },
                ].map(s => (
                  <div key={s.label} className="legend-row">
                    <div className="legend-left"><div className="legend-dot" style={{ background: s.color }}/>{s.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="bar-track" style={{ width: 60, height: 5, background: 'rgba(161,92,47,0.08)', borderRadius: 3, overflow: 'hidden' }}>
                        <div className="bar-fill" style={{ width: `${USERS.length ? (s.value / USERS.length * 100) : 0}%`, background: `linear-gradient(90deg,${s.color},${s.color}88)`, borderRadius: 3 }}/>
                      </div>
                      <span className="legend-val">{s.value}</span>
                    </div>
                  </div>
                ))}
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--border)' }}>
                  <div className="legend-row">
                    <div className="legend-left" style={{ fontSize: 11 }}>Active</div>
                    <span className="legend-val" style={{ color: 'var(--success)' }}>{USERS.filter(u => u.status === 'Active').length}</span>
                  </div>
                  <div className="legend-row" style={{ borderBottom: 'none' }}>
                    <div className="legend-left" style={{ fontSize: 11 }}>Departments</div>
                    <span className="legend-val">{new Set(USERS.map(u => u.dept)).size}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Stats */}
            <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
              <div className="panel-head" style={{ marginBottom: 10 }}>
                <div>
                  <div className="panel-title">Quick Stats</div>
                  <div className="panel-sub">System at a glance</div>
                </div>
              </div>
              <div>
                {[
                  { icon: <><rect x="4" y="2" width="12" height="16" rx="1"/><path d="M7 7h6M7 10h6M7 13h4"/></>, label: 'Total Requests', value: total, bg: 'rgba(0,81,114,0.1)', col: '#005172' },
                  { icon: <><circle cx="10" cy="10" r="7"/><path d="M10 6v4l3 2"/></>, label: 'Pending', value: pending, bg: 'rgba(201,138,27,0.1)', col: '#C98A1B' },
                  { icon: <><path d="M14.5 2 8.5 8a4.5 4.5 0 1 0 3 3l6-6a2 2 0 0 0-3-3z"/></>, label: 'Completion Rate', value: total ? `${Math.round(completed/total*100)}%` : '0%', bg: 'rgba(46,139,87,0.1)', col: '#2E8B57' },
                  { icon: <><circle cx="10" cy="7" r="3"/><path d="M5 17c0-3 2-6 5-6s5 3 5 6"/></>, label: 'Audit Entries', value: auditLogs.length, bg: 'rgba(168,86,34,0.1)', col: '#A85622' },
                ].map((s, i) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: i < 3 ? '1px dashed var(--border)' : 'none' }}>
                    <div style={{ width: 30, height: 30, borderRadius: 8, background: s.bg, color: s.col, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" width="14" height="14">{s.icon}</svg>
                    </div>
                    <div style={{ flex: 1, fontSize: 12, fontWeight: 600, color: 'var(--text-dark)' }}>{s.label}</div>
                    <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-dark)', fontFamily: "'Poppins',sans-serif" }}>{s.value}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'users' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">User Accounts</div>
              <div className="panel-sub">{USERS.length} total users</div>
            </div>
            <button className="btn-primary" onClick={() => { resetUserForm(); setUserModal(true); }}>+ Add User</button>
          </div>
          <div>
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
                      <td><span className={`status-tag ${u.role === 'Super Admin' ? 'tag-rejected' : 'tag-pending'}`}>{u.role}</span></td>
                      <td className="td-sub">{u.dept}</td>
                      <td><span className={`status-tag ${u.status === 'Active' ? 'tag-completed' : 'tag-draft'}`}>{u.status}</span></td>
                      <td><button className="btn-sm" onClick={() => openEditUser(u)}>Edit</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">System Audit Log</div>
              <div className="panel-sub">Track all system changes</div>
            </div>
          </div>
          <div>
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
        </div>
      )}

      {tab === 'calendar' && (
        <CalendarView moduleName="Admin Panel" lsKey="admin_panel_calendar" eventTypes={[
          { type: 'User Action', color: '#005172', icon: '' },
          { type: 'Audit Event', color: '#EA580C', icon: '' },
          { type: 'System Change', color: '#1A6B4A', icon: '' },
          { type: 'Access', color: '#4B471A', icon: '' },
          { type: 'Maintenance', color: '#A85622', icon: '' },
        ]} />
      )}

        </div>
      </div>

      {/* User Modal */}
      {userModal && (
        <div className="modal-overlay" onClick={() => { setUserModal(false); resetUserForm(); }}>
          <div className="form-window" onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title">{editUser ? ' Edit User' : ' Add User'}</div>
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
                <label className="form-label">Password Hash</label>
                <input className="form-input" type="text" value={userForm.password} onChange={e => setUserForm(f => ({ ...f, password: e.target.value }))} />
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
              <FileUpload files={userForm.files} setFiles={(fn) => setUserForm(s => ({...s, files: typeof fn === 'function' ? fn(s.files) : fn}))} color="#A85622"/>
              <div className="form-actions">
                <button className="btn-secondary" onClick={() => { setUserModal(false); resetUserForm(); }}>Cancel</button>
                <button className="btn-primary" onClick={handleUserSubmit} disabled={!userForm.name || !userForm.username}>{editUser ? 'Update' : 'Add User'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
