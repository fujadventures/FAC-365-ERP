'use client';

import { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';
import { DEPARTMENTS } from '@/data/users';

export default function ManagerDashboard() {
  const { setActiveModule, openReqModal, currentUser } = useERP();
  const [today, setToday] = useState('');
  useEffect(() => {
    setToday(new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }));
  }, []);

  const go = (mod: string) => setActiveModule(mod as any);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const userName = currentUser?.name || 'Super Admin';

  const sysHealth = '—';
  const totalBudget = 0;
  const totalUsed = 0;
  const totalRemaining = 0;
  const budgetUtilPct = 0;
  const approvedCount = 0;
  const pendingCount = 0;
  const inProgCount = 0;
  const rejectedCount = 0;
  const reqTotal = 1;

  const monthlyData: { reqs: number; apps: number }[] = [];
  for (let i = 5; i >= 0; i--) monthlyData.push({ reqs: 0, apps: 0 });

  const chartMax = 1;
  const svgH = 120;
  const pts = monthlyData.map((m, i) => {
    const x = 21 + i * 42;
    return {
      req: { x, y: svgH },
      app: { x, y: svgH },
    };
  });
  const reqPoly = '';
  const appPoly = '';

  const circ = 2 * Math.PI * 48;
  const appDash = 0;
  const pendDash = 0;
  const ipDash = 0;
  const rejDash = 0;

  const deptLabels = ['Administration', 'Finance', 'Human Resources', 'Destination', 'Marketing'];
  const deptOverview = deptLabels.map(label => {
    const deptId = DEPARTMENTS.find(d => d.label === label)?.id || label.toLowerCase();
    const color = (deptId === 'hr' || deptId === 'marketing') ? '#A85622' : '#005172';
    return { name: label, pct: 0, count: '0/0', color };
  });

  const recentActs = [{ title: 'No recent activities yet', meta: 'Start using the system to see activities here', tag: '', type: '' }];

  const topProjects = [{ name: 'No active projects', pct: 0 }];

  const announcements = [{ msg: 'No announcements yet', time: '', bg: '#F0F0F0', color: 'var(--text-soft)' }];

  const tagClass = (s: string) => s === 'New' ? 'tag-new' : s === 'Completed' ? 'tag-completed' : s === 'Approved' ? 'tag-approved' : '';

  const actIcon = (type: string) => {
    if (type === 'notif') return <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" stroke="currentColor" strokeWidth="1.8"/>;
    return <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2"/>;
  };

  function timeAgo(dateStr: string): string {
    if (!dateStr) return '';
    const d = new Date(dateStr).getTime();
    if (!d) return '';
    const diff = Math.floor((Date.now() - d) / 60000);
    if (diff < 1) return 'just now';
    if (diff < 60) return `${diff}m ago`;
    const hrs = Math.floor(diff / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  }

  return (
    <div className="mdash">
      <div className="welcome-row">
        <div>
          <div className="welcome-title">{greeting}, {userName} 👋</div>
          <div className="welcome-sub">Here&apos;s what&apos;s happening across Fujairah Adventure today.</div>
          <div className="date-chip">{today}</div>
        </div>
      </div>

      <div className="quick-grid">
        <div className="quick-card q1" onClick={() => openReqModal()}>
          <div className="quick-icon qic1"><svg viewBox="0 0 24 24" fill="none"><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></svg></div>
          <div><div className="quick-title">Create Request</div><div className="quick-sub">New Request</div></div>
        </div>
        <div className="quick-card q2" onClick={() => go('requests')}>
          <div className="quick-icon qic2"><svg viewBox="0 0 24 24" fill="none"><path d="M4 12l5 5L20 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
          <div><div className="quick-title">Approve Request</div><div className="quick-sub">0 Pending</div></div>
        </div>
        <div className="quick-card q3" onClick={() => go('reports')}>
          <div className="quick-icon qic3"><svg viewBox="0 0 24 24" fill="none"><path d="M4 20V10M11 20V4M18 20v-7" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></svg></div>
          <div><div className="quick-title">View Reports</div><div className="quick-sub">Analytics &amp; Reports</div></div>
        </div>
        <div className="quick-card q4" onClick={() => go('hr')}>
          <div className="quick-icon qic4"><svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.9"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.9"/><path d="M16 5.5c1.7.4 3 2 3 3.9 0 1.9-1.3 3.5-3 3.9" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"/></svg></div>
          <div><div className="quick-title">Employee Directory</div><div className="quick-sub">0 Employees</div></div>
        </div>
        <div className="quick-card q5" onClick={() => go('finance')}>
          <div className="quick-icon qic5"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.9"/><path d="M3 12h18" stroke="currentColor" strokeWidth="1.9"/></svg></div>
          <div><div className="quick-title">Finance Overview</div><div className="quick-sub">Budget &amp; Expenses</div></div>
        </div>
        <div className="quick-card q6" onClick={() => go('administration')}>
          <div className="quick-icon qic6"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.9"/><rect x="14" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.9"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.9"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.9"/></svg></div>
          <div><div className="quick-title">Department Dashboards</div><div className="quick-sub">{DEPARTMENTS.length} Departments</div></div>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card k1">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Total Departments</div>
          <div className="kpi-value">{DEPARTMENTS.length}</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
        <div className="kpi-card k2">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Total Employees</div>
          <div className="kpi-value">0</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
        <div className="kpi-card k3">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></div></div>
          <div className="kpi-label">Pending Requests</div>
          <div className="kpi-value">0</div>
          <div className="kpi-trend"><span className="trend-up">All clear</span></div>
        </div>
        <div className="kpi-card k4">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="2.5" stroke="currentColor" strokeWidth="1.8"/><path d="M8 12h8M8 8h8M8 16h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></div></div>
          <div className="kpi-label">Active Projects</div>
          <div className="kpi-value">0</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
        <div className="kpi-card k5">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 21s7-5.2 7-11a7 7 0 00-14 0c0 5.8 7 11 7 11z" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Destinations</div>
          <div className="kpi-value">0</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
        <div className="kpi-card k6">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z" stroke="currentColor" strokeWidth="1.8"/><path d="M9.5 11l1.8 1.8L15 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></div></div>
          <div className="kpi-label">System Health</div>
          <div className="kpi-value">—</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 12h18" stroke="currentColor" strokeWidth="1.8"/></svg></div></div>
          <div className="kpi-label">Total Budget</div>
          <div className="kpi-value">—</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M4 20V10M11 20V4M18 20v-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg></div></div>
          <div className="kpi-label">Used Budget</div>
          <div className="kpi-value">—</div>
          <div className="kpi-trend">0% utilized</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top"><div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none"><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z" stroke="currentColor" strokeWidth="1.8"/><path d="M9.5 11l1.8 1.8L15 9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></div></div>
          <div className="kpi-label">Remaining Budget</div>
          <div className="kpi-value">—</div>
          <div className="kpi-trend trend-up">—</div>
        </div>
      </div>

      <div className="panel-row">
        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Requests Overview</div>
              <div className="panel-sub">Monthly requests and approvals trend</div>
            </div>
          </div>
          <div className="empty-chart">No request data yet</div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Requests by Status</div>
              <div className="panel-sub">Current status distribution</div>
            </div>
          </div>
          <div className="empty-chart">No requests submitted yet</div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <div>
              <div className="panel-title">Department Overview</div>
              <div className="panel-sub">Request completion by department</div>
            </div>
          </div>
          <div className="dept-list">
            {deptOverview.map((d, i) => (
              <div key={i} className="dept-row" style={{cursor:'pointer'}} onClick={() => { const id = DEPARTMENTS.find(dd => dd.label === d.name)?.id; if (id) go(id); }}>
                <div className="dept-top">
                  <div className="dept-icon" style={{ background: d.color === '#A85622' ? '#F1E6DC' : '#DFEEF3', color: d.color }}>
                    <svg viewBox="0 0 24 24" fill="none">
                      {d.name === 'Administration' && <><rect x="3" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="4" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.8"/></>}
                      {d.name === 'Finance' && <><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 12h18" stroke="currentColor" strokeWidth="1.8"/></>}
                      {d.name === 'Human Resources' && <><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.8"/></>}
                      {d.name === 'Destination' && <><path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" strokeWidth="1.6"/></>}
                      {d.name === 'Marketing' && <><path d="M3 11l18-7-7 18-2-8-9-3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></>}
                    </svg>
                  </div>
                  <div className="dept-name">{d.name}</div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="dept-pct">{d.pct}%</div>
                    <div className="dept-count">{d.count}</div>
                  </div>
                </div>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${d.pct}%`, background: d.color === '#A85622' ? 'linear-gradient(90deg,#A85622,#c96f34)' : 'linear-gradient(90deg,#005172,#0d6d92)' }}></div></div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="bottom-row">
        <div className="panel">
          <div className="panel-head"><div><div className="panel-title">Recent Activities</div></div></div>
          {recentActs.map((a, i) => (
            <div key={i} className="list-item">
              <div className="list-icon" style={{ background: a.type === 'notif' ? '#DFEEF3' : '#F1E6DC', color: a.type === 'notif' ? 'var(--teal)' : 'var(--rust)' }}>
                <svg viewBox="0 0 24 24" fill="none">{actIcon(a.type)}</svg>
              </div>
              <div style={{ flex: 1 }}><div className="list-title">{a.title}</div><div className="list-meta">{a.meta}</div></div>
              {a.tag && <span className={`status-tag ${tagClass(a.tag)}`}>{a.tag}</span>}
            </div>
          ))}
          <div style={{ marginTop: 6 }}><a href="#" className="panel-link" onClick={e => { e.preventDefault(); go('requests'); }}>View all activities →</a></div>
        </div>

        <div className="panel">
          <div className="panel-head"><div><div className="panel-title">Top Projects</div><div className="panel-sub">{topProjects.length > 0 && topProjects[0].name !== 'No active projects' ? 'Active projects overview' : ''}</div></div></div>
          {topProjects.map((p, i) => (
            <div key={i} className="project-row" style={{cursor:'pointer'}} onClick={() => go('projects')}>
              <div className="project-top"><span className="project-name">{p.name}</span>{p.pct > 0 && <span className="project-pct">{p.pct}%</span>}</div>
              {p.pct > 0 && <div className="bar-track"><div className="bar-fill" style={{ width: `${p.pct}%`, background: i % 2 === 0 ? 'linear-gradient(90deg,var(--teal),var(--teal-light))' : 'linear-gradient(90deg,var(--rust),var(--rust-light))' }}></div></div>}
            </div>
          ))}
          <div style={{ marginTop: 6 }}><a href="#" className="panel-link" onClick={e => { e.preventDefault(); go('projects'); }}>View all projects →</a></div>
        </div>

        <div className="panel">
          <div className="panel-head"><div><div className="panel-title">Announcements</div></div></div>
          {announcements.map((a, i) => (
            <div key={i} className="list-item">
              <div className="list-icon" style={{ background: a.bg, color: a.color }}>
                <svg viewBox="0 0 24 24" fill="none"><path d="M12 9v4M12 17h.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/></svg>
              </div>
              <div style={{ flex: 1 }}><div className="list-title">{a.msg}</div>{a.time && <div className="list-meta">{a.time}</div>}</div>
            </div>
          ))}
          <div style={{ marginTop: 6 }}><a href="#" className="panel-link" onClick={e => { e.preventDefault(); }}>View all announcements →</a></div>
        </div>
      </div>

      <div className="footer">
        <b>Fujairah Adventure</b> Enterprise ERP &nbsp;•&nbsp; &copy; 2026 All rights reserved &nbsp;•&nbsp; v1.0
      </div>

      <style>{`
        .empty-chart { height: 140px; display: flex; align-items: center; justify-content: center; color: var(--text-soft); font-size: 13px; font-weight: 600; }
        .project-top .project-name { flex: 1; }
      `}</style>
    </div>
  );
}
