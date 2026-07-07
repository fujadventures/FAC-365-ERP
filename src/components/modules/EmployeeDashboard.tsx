'use client';

import { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { DEPT_TO_MODULE } from '@/data/constants';
import { DEPARTMENTS } from '@/data/users';

const fmt = (n: number) => 'AED ' + n.toLocaleString('en-AE');

export default function EmployeeDashboard() {
  const { setActiveModule, openReqModal, currentUser, requests, employees, projects, deptBudgets } = useERP();
  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));
  }, []);

  const go = (mod: string) => setActiveModule(mod as any);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const userName = currentUser?.name || 'Employee';

  const deptName = currentUser?.dept || '';
  const deptId = DEPT_TO_MODULE[deptName] || '';
  const myRequests = requests.filter(r => r.submittedBy === currentUser?.username).slice(0, 5);

  const totalDepts = DEPARTMENTS.length;
  const totalEmps = employees.length;
  const pendingReqs = requests.filter(r => r.status === 'Pending').length;
  const activeProjectsCount = projects.filter(p => p.status !== 'Completed' && p.status !== 'Cancelled').length;
  const approvedCount = requests.filter(r => r.status === 'Approved' || r.status === 'Completed').length;
  const reqTotal = requests.length || 1;

  return (
    <div className="mdash" style={{ animation: 'fadeIn .35s ease' }}>
      <div className="welcome-row">
        <div>
          <div className="welcome-title">{greeting}, {userName} 👋</div>
          <div className="welcome-sub">Here&apos;s your department overview for today.</div>
          <div className="date-chip">{today}</div>
        </div>
        <button className="btn-primary" onClick={openReqModal}>
          <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>
          New Request
        </button>
      </div>

      <div className="quick-grid">
        <div className="quick-card q1" onClick={() => openReqModal()}>
          <div className="quick-icon qic1"><svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></svg></div>
          <div><div className="quick-title">Create Request</div><div className="quick-sub">New Request</div></div>
        </div>
        <div className="quick-card q2" onClick={() => go('requests')}>
          <div className="quick-icon qic2"><svg viewBox="0 0 24 24" fill="none"><path d="M4 12l5 5L20 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
          <div><div className="quick-title">My Requests</div><div className="quick-sub">{myRequests.length} Total</div></div>
        </div>
        <div className="quick-card q3" onClick={() => go('kpi')}>
          <div className="quick-icon qic3"><svg viewBox="0 0 24 24" fill="none"><path d="M4 20V10M11 20V4M18 20v-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></svg></div>
          <div><div className="quick-title">My KPIs</div><div className="quick-sub">Performance</div></div>
        </div>
        <div className="quick-card q4" onClick={() => go('planner')}>
          <div className="quick-icon qic4"><svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.8"/></svg></div>
          <div><div className="quick-title">My Planner</div><div className="quick-sub">To-Do &amp; Tasks</div></div>
        </div>
        {deptId && (
          <div className="quick-card q5" onClick={() => go(deptId)}>
            <div className="quick-icon qic5"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 12h18" stroke="currentColor" strokeWidth="1.8"/></svg></div>
            <div><div className="quick-title">Dept. Dashboard</div><div className="quick-sub">{deptName}</div></div>
          </div>
        )}
        <div className="quick-card q6" onClick={() => go('work-report')}>
          <div className="quick-icon qic6"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/></svg></div>
          <div><div className="quick-title">Work Report</div><div className="quick-sub">Generate Report</div></div>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card k1" style={{cursor:'pointer'}} onClick={() => go('administration')}>
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Total Departments</div>
          <div className="kpi-value">{totalDepts}</div>
          <div className="kpi-trend trend-up">View Departments →</div>
        </div>
        <div className="kpi-card k2" style={{cursor:'pointer'}} onClick={() => go('hr')}>
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Total Employees</div>
          <div className="kpi-value">{totalEmps}</div>
          <div className="kpi-trend trend-up">View Directory →</div>
        </div>
        <div className="kpi-card k3" style={{cursor:'pointer'}} onClick={() => go('requests')}>
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></div></div>
          <div className="kpi-label">Pending Requests</div>
          <div className="kpi-value">{pendingReqs}</div>
          <div className="kpi-trend">{pendingReqs > 0 ? <span className="trend-down">Awaiting action →</span> : <span className="trend-up">All clear</span>}</div>
        </div>
        <div className="kpi-card k4" style={{cursor:'pointer'}} onClick={() => go('projects')}>
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.8"/><path d="M8 12h8M8 8h8M8 16h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></div></div>
          <div className="kpi-label">Active Projects</div>
          <div className="kpi-value">{activeProjectsCount}</div>
          <div className="kpi-trend trend-up">View Projects →</div>
        </div>
        <div className="kpi-card k5" style={{cursor:'pointer'}} onClick={() => go('finance')}>
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 12h18" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Approved Requests</div>
          <div className="kpi-value">{approvedCount}</div>
          <div className="kpi-trend trend-up">{Math.round((approvedCount / reqTotal) * 100)}% rate</div>
        </div>
        {DEPARTMENTS.map(d => {
          const b = deptBudgets.find(b => b.department === d.label);
          if (!b || !b.totalAllocated) return null;
          const used = b?.usedAmount || 0;
          const remain = b?.remainingAmount || 0;
          const pct = Math.min((used / b.totalAllocated) * 100, 100);
          const barColor = pct > 90 ? '#B83030' : pct > 70 ? '#EA580C' : '#1A6B4A';
          return (
            <div key={d.id} className="kpi-card" style={{cursor:'pointer', borderTop: `3px solid ${barColor}`}} onClick={() => { if (d.id) go(d.id); }}>
              <div className="kpi-top">
                <div className="kpi-label" style={{fontWeight:700}}>{d.label}</div>
                <span style={{fontSize:9,fontWeight:600,color:'#8C9A9E'}}>{pct.toFixed(0)}% used</span>
              </div>
              <div className="kpi-value" style={{fontSize:16}}>{fmt(b.totalAllocated)}</div>
              <div style={{height:6,background:'#f0ede7',borderRadius:4,overflow:'hidden',marginTop:4}}>
                <div style={{height:'100%',width:`${pct}%`,background:barColor,borderRadius:4}} />
              </div>
              <div className="kpi-trend" style={{fontSize:10,marginTop:6,display:'flex',justifyContent:'space-between'}}>
                <span style={{color:barColor}}>{fmt(used)} used</span>
                <span style={{color:'#1A6B4A'}}>{fmt(Math.max(0,remain))} left</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="panel">
        <div className="panel-head"><div><div className="panel-title">My Recent Requests</div><div className="panel-sub">Latest 5 submissions</div></div></div>
        {myRequests.length > 0 ? myRequests.map(r => (
          <div key={r.id} className="list-item" style={{ cursor: 'pointer' }} onClick={() => go('requests')}>
            <div className="list-icon" style={{ background: '#DFEEF3', color: 'var(--teal)' }}>
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2"/></svg>
            </div>
            <div style={{ flex: 1 }}>
              <div className="list-title" style={{ fontSize: 11.5 }}>{r.title}</div>
              <div className="list-meta">{r.category} · {r.date?.slice(0, 10)}</div>
            </div>
            <span className={`status-tag ${r.status === 'Approved' || r.status === 'Completed' ? 'tag-completed' : r.status === 'Pending' ? 'tag-pending' : r.status === 'In Progress' ? 'tag-progress' : r.status === 'Rejected' ? 'tag-rejected' : 'tag-pending'}`}>{r.status}</span>
          </div>
        )) : (
          <div style={{ textAlign: 'center', padding: 24, color: '#8C9A9E', fontSize: 12 }}>No requests submitted yet</div>
        )}
        {myRequests.length > 0 && <div style={{ marginTop: 6 }}><a href="#" className="panel-link" onClick={e => { e.preventDefault(); go('requests'); }}>View all requests →</a></div>}
      </div>

      <div className="footer">
        <b>Fujairah Adventure</b> Enterprise ERP &nbsp;•&nbsp; &copy; 2026 All rights reserved &nbsp;•&nbsp; v1.0
      </div>
    </div>
  );
}
