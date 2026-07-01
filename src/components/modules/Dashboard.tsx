'use client';

import { useState } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { DEPT_MAP, USERS, getManager } from '@/data/users';
import { DEPT_TO_MODULE, findNavItem } from '@/data/constants';
import type { ModuleId } from '@/types';
import CalendarView from '@/components/ui/CalendarView';

export default function Dashboard() {
  const { currentUser, requests, notifications, markNotifRead, setActiveModule } = useERP();
  if (!currentUser) return null;

  const myReqs = requests.filter(r => r.submittedBy === currentUser.username);
  const assignedReqs = requests.filter(r => r.assignedOfficer === currentUser.username);
  const deptLabel = DEPT_MAP[currentUser.dept.toLowerCase()] || currentUser.dept;
  const deptReqs = requests.filter(r => {
    const label = DEPT_MAP[r.targetDept] || r.targetDept;
    return label.toLowerCase() === deptLabel.toLowerCase();
  });
  const isMgr = currentUser.role === 'Manager' || currentUser.role === 'Super Admin';
  const deptModule = DEPT_TO_MODULE[currentUser.dept] || '';
  const deptNav = findNavItem(deptModule);
  const unreadNotifs = notifications.filter(n => n.user === currentUser.username && !n.read).length;
  const pendingAppr = requests.filter(r => {
    if (r.status !== 'Pending Department Approval') return false;
    const key = Object.keys(DEPT_MAP).find(k => DEPT_MAP[k].toLowerCase() === currentUser.dept.toLowerCase());
    return key === r.targetDept;
  }).length;

  const stats = [
    { icon: '', value: myReqs.length, label: 'My Requests', color: '#005172' },
    { icon: '', value: assignedReqs.length, label: 'Assigned to Me', color: '#4B471A' },
    { icon: '', value: deptReqs.length, label: 'Department Requests', color: '#1A6B4A' },
    { icon: '', value: isMgr ? pendingAppr : 0, label: isMgr ? 'Pending Approval' : 'Active Projects', color: '#EA580C' },
    { icon: '', value: USERS.filter(u => u.status === 'Active' && u.dept === currentUser.dept).length, label: 'Team Members', color: '#6E6A28' },
  ];

  const recentItems = [...myReqs, ...assignedReqs].slice(0, 5);

  return (
    <div>
      <ModuleHeader moduleId="dashboard" />

      {deptNav && deptModule !== 'admin' && (
        <div className="card-sm" style={{ cursor: 'pointer', marginBottom: 18, borderLeft: `4px solid ${deptNav.color}`, padding: 14 }}
          onClick={() => setActiveModule(deptNav.id as ModuleId)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 22 }}>{deptNav.icon}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 13, color: 'var(--text-main)' }}>{deptNav.label}</div>
              <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>View department dashboard →</div>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginBottom: 18 }}>
        {stats.map(s => (
          <div key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}`, cursor: s.label.includes('Request') ? 'pointer' : 'default' }}
            onClick={s.label.includes('Request') ? () => setActiveModule('requests') : undefined}>
            <div className="stat-icon">{s.icon}</div>
            <div className="stat-val" style={{ color: s.color }}>{s.value}</div>
            <div className="stat-lbl">{s.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
        <button className="btn-primary" onClick={() => setActiveModule('requests')}> New Request</button>
        {deptNav && deptModule !== 'admin' && (
          <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#4B471A,#6E6A28)' }} onClick={() => setActiveModule(deptNav.id as ModuleId)}>
            {deptNav.icon} {deptNav.label}
          </button>
        )}
        <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#005172,#006B97)' }} onClick={() => setActiveModule('requests')}>
           My Tasks
        </button>
      </div>

      <div className="section-label" style={{ margin: 0, marginBottom: 10 }}>Recent Requests ({recentItems.length})</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 20 }}>
        {recentItems.map(req => (
          <div key={req.id} className="card-sm" style={{ padding: '10px 14px', cursor: 'pointer' }} onClick={() => setActiveModule('requests')}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-main)' }}>{req.title}</span>
                <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{req.id} · {req.date}</div>
              </div>
              <span className={`badge ${statusBadgeClass(req.status)}`} style={{ fontSize: 10 }}>{req.status}</span>
            </div>
          </div>
        ))}
        {recentItems.length === 0 && (
          <div className="placeholder" style={{ padding: 32 }}>
            <div className="ph-icon"></div>
            <div className="ph-title">No Requests Yet</div>
            <div className="ph-desc">Go to Requests module to create your first request</div>
          </div>
        )}
      </div>

      <CalendarView moduleName="Department" lsKey="dash_calendar" eventTypes={[
        { type: 'Deadline', color: '#C53030', icon: '' },
        { type: 'Meeting', color: '#005172', icon: '' },
        { type: 'Task', color: '#1A6B4A', icon: '' },
        { type: 'Review', color: '#A85622', icon: '' },
        { type: 'Training', color: '#6366F1', icon: '' },
      ]} />
    </div>
  );
}

function statusBadgeClass(s: string): string {
  const m: Record<string, string> = {
    'Pending Department Approval': 'badge-gold', Assigned: 'badge-blue',
    'In Progress': 'badge-burnt', 'Pending Final Approval': 'badge-gold',
    Completed: 'badge-green', Closed: 'badge-gray', Rejected: 'badge-red',
    'On Hold': 'badge-gray', 'Under Review': 'badge-purple', Reopened: 'badge-orange',
  };
  return m[s] || 'badge-gray';
}
