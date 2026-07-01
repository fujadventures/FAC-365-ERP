'use client';

import { useState, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS } from '@/data/users';
import { DEPT_TO_MODULE, NAV_ITEMS } from '@/data/constants';
import type { ModuleId } from '@/types';

function num(n: number) { return n.toLocaleString('en-US'); }

function nv(v: any, fallback = 0) { return typeof v === 'number' ? v : fallback; }

function today() { return new Date().toISOString().slice(0, 10); }

function pct(a: number, b: number) { return b > 0 ? Math.round((a / b) * 100) : 0; }

function downloadCSV(filename: string, headers: string[], rows: string[][]) {
  const csv = [headers.join(','), ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function downloadPDF() {
  window.print();
}

function readLS<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : fallback; } catch { return fallback; }
}

function depMetrics() {
  const mktPrefix = (k: string) => { if (typeof window === 'undefined') return []; try { const s = localStorage.getItem('mkt_data_' + k); return s ? JSON.parse(s) : []; } catch { return []; } };
  const trnPrefix = (k: string) => { if (typeof window === 'undefined') return []; try { const s = localStorage.getItem('trn_' + k); return s ? JSON.parse(s) : []; } catch { return []; } };
  const expPrefix = (k: string) => { if (typeof window === 'undefined') return []; try { const s = localStorage.getItem('exp_' + k); return s ? JSON.parse(s) : []; } catch { return []; } };
  return {
    designers: { total: (mktPrefix('design_reqs_full') as any[]).length, pending: (mktPrefix('design_reqs_full') as any[]).filter(r => r.status === 'Pending').length },
    photographers: { total: (mktPrefix('photo_assignments') as any[]).length, active: (mktPrefix('photo_assignments') as any[]).filter(a => ['On Site','Editing','Review'].includes(a.status)).length },
    training: { programs: (trnPrefix('programs') as any[]).length, enrolled: (trnPrefix('programs') as any[]).reduce((s, p) => s + (p.enrolledCount || 0), 0) },
    marketing: { events: (mktPrefix('events') as any[]).length },
    assets: { total: (readLS<any[]>('ast_assets', [])).length, requests: (readLS<any[]>('ast_requests', [])).length },
    it: { tickets: (readLS<any[]>('it_tickets', [])).length, projects: (readLS<any[]>('it_projects', [])).length },
    finance: { budgets: (readLS<any[]>('fin_budgets', [])).length, lpos: (readLS<any[]>('fin_lpos', [])).length },
    hr: { employees: (readLS<any[]>('hr_employees', [])).length, leave: (readLS<any[]>('hr_leaves', [])).length },
    exploration: { missions: (expPrefix('missions') as any[]).length, sites: (expPrefix('sites') as any[]).length },
    administration: { letters: (readLS<any[]>('admin_letters', [])).length, docs: (readLS<any[]>('admin_docs', [])).length },
  };
}

const hc = (s: string) => {
  const m: Record<string, string> = {
    Healthy: '#1A6B4A', 'Needs Attention': '#EA580C', Critical: '#C53030',
    Active: '#1A6B4A', 'In Progress': '#005172', Completed: '#0D9488',
    Delayed: '#C53030', 'On Hold': '#6B7280', Planning: '#6366F1',
    Pending: '#EA580C', Approved: '#1A6B4A', Rejected: '#C53030',
  };
  return m[s] || '#6B7280';
};

const deptConfigs = [
  { id: 'Admin', icon: '', color: '#005172', label: 'Administration', module: 'administration' as ModuleId },
  { id: 'Finance', icon: '', color: '#1A6B4A', label: 'Finance', module: 'finance' as ModuleId },
  { id: 'HR', icon: '', color: '#6E6A28', label: 'Human Resources', module: 'hr' as ModuleId },
  { id: 'IT', icon: '', color: '#4B471A', label: 'IT Department', module: 'it' as ModuleId },
  { id: 'Strategy', icon: '', color: '#6366F1', label: 'Strategy', module: 'strategy' as ModuleId },
  { id: 'Marketing', icon: '', color: '#A85622', label: 'Marketing', module: 'marketing' as ModuleId },
  { id: 'Destination', icon: '', color: '#0D9488', label: 'Destination', module: 'destination' as ModuleId },
  { id: 'Rangers', icon: '', color: '#4B471A', label: 'Rangers', module: 'exploration' as ModuleId },
  { id: 'Permits', icon: '', color: '#EA580C', label: 'Permits', module: 'requests' as ModuleId },
  { id: 'Training', icon: '', color: '#2563EB', label: 'Training', module: 'training' as ModuleId },
];

export default function ExecutiveDashboard() {
  const ctx = useERP();
  const { currentUser, projects, employees, requests, notifications, courses, campaigns, crossModuleData, sharedFiles, uploadFile } = ctx;
  if (!currentUser) return null;

  const [dateTime] = useState(() => {
    const d = new Date();
    return d.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  });
  const [expandedDept, setExpandedDept] = useState<string | null>(null);
  const [liveMetrics] = useState(() => depMetrics());

  const unreadNotifs = notifications.filter(n => n.user === currentUser.username && !n.read).length;
  const pendingDeptHead = requests.filter(r => r.deptHeadApproval === 'Pending').length;
  const pendingGM = requests.filter(r => r.deptHeadApproval === 'Approved' && (r.managerApproval === null || r.managerApproval === 'Pending')).length;
  const pendingAppr = pendingDeptHead + pendingGM + requests.filter(r => r.status === 'Pending Final Approval').length;
  const activeEmp = employees.filter(e => e.status === 'Active').length;
  const avgPerf = activeEmp ? Math.round(employees.reduce((s, e) => s + nv(e.perf), 0) / activeEmp) : 0;

  const pStats = useMemo(() => ({
    total: projects.length,
    active: projects.filter(p => p.status === 'In Progress').length,
    completed: projects.filter(p => p.status === 'Completed').length,
    delayed: projects.filter(p => p.status === 'Delayed').length,
    onHold: projects.filter(p => p.status === 'On Hold').length,
    avgCompletion: projects.length ? Math.round(projects.reduce((s, p) => s + nv(p.completion), 0) / projects.length) : 0,
  }), [projects]);

  const rStats = useMemo(() => ({
    total: requests.length,
    new: requests.filter(r => r.status === 'Pending Department Approval').length,
    deptHeadPending: pendingDeptHead,
    gmPending: pendingGM,
    inReview: requests.filter(r => r.status === 'Under Review' || r.status === 'Assigned').length,
    approved: requests.filter(r => r.status === 'Approved' || r.status === 'Completed').length,
    rejected: requests.filter(r => r.status === 'Rejected').length,
  }), [requests, pendingDeptHead, pendingGM]);

  const totalBudget = (() => { try { const d = localStorage.getItem('fin_budgets_v2'); if (d) { const arr = JSON.parse(d) as any[]; return arr.reduce((s, b) => s + (b.totalAllocated || 0), 0); } } catch {} return 0; })();
  const totalSpent = (() => { try { const d = localStorage.getItem('fin_budgets_v2'); if (d) { const arr = JSON.parse(d) as any[]; return arr.reduce((s, b) => s + (b.usedAmount || 0), 0); } } catch {} return 0; })();
  const budgetUtil = pct(totalSpent, totalBudget);

  const deptData = useMemo(() => deptConfigs.map(d => {
    const deptProjs = projects.filter(p => p.dept === d.id);
    const deptEmps = employees.filter(e => e.dept === d.id);
    const deptReqs = requests.filter(r => r.targetDept === d.id);
    const projComp = deptProjs.length ? Math.round(deptProjs.reduce((s, p) => s + nv(p.completion), 0) / deptProjs.length) : 0;
    const perf = deptEmps.length ? Math.round(deptEmps.reduce((s, e) => s + nv(e.perf), 0) / deptEmps.length) : 0;
    const health = perf >= 85 ? 'Healthy' : perf >= 70 ? 'Needs Attention' : 'Critical';
    return { ...d, projects: deptProjs.length, employees: deptEmps.length, requests: deptReqs.length, projComp, perf, health };
  }), [projects, employees, requests]);

  const topPerformers = [...employees].filter(e => e.status === 'Active').sort((a, b) => nv(b.perf) - nv(a.perf)).slice(0, 5);
  const needSupport = [...employees].filter(e => e.status === 'Active' && nv(e.perf) < 78).sort((a, b) => nv(a.perf) - nv(b.perf)).slice(0, 5);

  const overdueReqs = requests.filter(r => r.status !== 'Completed' && r.status !== 'Closed' && r.status !== 'Rejected' && r.date < today()).length;
  const criticalIssues = deptData.filter(d => d.health === 'Critical').length;
  const orgScore = Math.round((avgPerf * 0.4) + (pStats.avgCompletion * 0.3) + ((100 - pct(rStats.rejected, Math.max(1, rStats.total))) * 0.3));
  const strategicGoalAchievement = (() => { try { const d = localStorage.getItem('sp_kpis'); if (d) { const arr = JSON.parse(d) as any[]; return arr.length ? Math.round(arr.reduce((s, k) => s + (k.achievementPct || 0), 0) / arr.length) : 0; } } catch {} return 0; })();
  const initiativesProgress = (() => { try { const d = localStorage.getItem('sp_inits'); if (d) { const arr = JSON.parse(d) as any[]; return arr.length ? Math.round(arr.reduce((s, i) => s + (i.progress || 0), 0) / arr.length) : 0; } } catch {} return 0; })();

  const alerts = [
    { label: 'Overdue Projects', value: pStats.delayed, severity: pStats.delayed > 2 ? 'Critical' : pStats.delayed > 0 ? 'Attention' : 'Good', icon: '' },
    { label: 'Overdue Requests', value: overdueReqs, severity: overdueReqs > 5 ? 'Critical' : overdueReqs > 0 ? 'Attention' : 'Good', icon: '⏰' },
    { label: 'Budget Exceeded', value: projects.filter(p => nv(p.spent) > nv(p.budget)).length, severity: 'Critical', icon: '' },
    { label: 'Departments Needing Attention', value: criticalIssues, severity: criticalIssues > 1 ? 'Critical' : criticalIssues > 0 ? 'Attention' : 'Good', icon: '' },
    { label: 'Pending Approvals', value: pendingAppr, severity: pendingAppr > 10 ? 'Critical' : pendingAppr > 3 ? 'Attention' : 'Good', icon: '' },
  ];

  const aiInsights = [
    { type: 'positive', title: 'Top Department', desc: `${deptData.sort((a, b) => b.perf - a.perf)[0]?.label || 'N/A'} has the highest performance score (${deptData.sort((a, b) => b.perf - a.perf)[0]?.perf || 0}%)` },
    { type: 'warning', title: 'Project Risk', desc: `${pStats.delayed} project${pStats.delayed !== 1 ? 's' : ''} delayed — review resource allocation` },
    { type: 'positive', title: 'Employee Productivity', desc: `Average performance score ${avgPerf}% — ${avgPerf >= 85 ? 'excellent' : avgPerf >= 75 ? 'good' : 'needs improvement'}` },
    { type: 'info', title: 'Budget Health', desc: `Budget utilization at ${budgetUtil}% — ${budgetUtil > 80 ? 'approaching limit, review forecasts' : 'within healthy range'}` },
    { type: 'warning', title: 'Strategic KPI', desc: `Strategic goal achievement at ${strategicGoalAchievement}% — ${strategicGoalAchievement >= 80 ? 'on track' : 'needs focus'}` },
    { type: 'action', title: 'Recommended Action', desc: overdueReqs > 5 ? 'Expedite pending requests to reduce backlog' : pendingAppr > 3 ? 'Review and process pending approvals' : 'Maintain current operational trajectory' },
  ];

  const kpiCards = [
    { icon: '', value: activeEmp, label: 'Total Employees', change: '+3', color: '#005172', trend: 'up' },
    { icon: '', value: pStats.active, label: 'Active Projects', change: `+${pStats.active}`, color: '#0D9488', trend: 'up' },
    { icon: '', value: pStats.completed, label: 'Completed Projects', change: `+${pStats.completed}`, color: '#1A6B4A', trend: 'up' },
    { icon: '', value: rStats.total, label: 'Total Requests', change: `+${rStats.new}`, color: '#A85622', trend: rStats.new > 0 ? 'up' : 'flat' },
    { icon: '⏳', value: pendingAppr, label: 'Pending Approvals', change: `${pendingAppr}`, color: '#EA580C', trend: pendingAppr > 0 ? 'up' : 'down' },
    { icon: '', value: 'AED ' + num(totalSpent), label: 'Total Spent', change: `${budgetUtil}%`, color: '#4B471A', trend: budgetUtil > 75 ? 'up' : 'flat' },
    { icon: '', value: strategicGoalAchievement + '%', label: 'Strategic KPI', change: '+4%', color: '#6366F1', trend: 'up' },
    { icon: '', value: courses.length, label: 'Training Programs', change: `+${courses.length}`, color: '#2563EB', trend: 'up' },
    { icon: '', value: campaigns.length, label: 'Active Campaigns', change: `+${campaigns.length}`, color: '#6E6A28', trend: 'up' },
    { icon: '⭐', value: avgPerf + '%', label: 'Avg Performance', change: avgPerf >= 85 ? 'Excellent' : 'Good', color: '#1A6B4A', trend: avgPerf >= 85 ? 'up' : 'flat' },
  ];

  const ra = (v: number, mx: number) => Math.min(100, Math.max(0, mx > 0 ? (v / mx) * 100 : 0));

  return (
    <div>
      {/* ═══ EXECUTIVE HEADER ═══ */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: 'linear-gradient(135deg,#005172,#006B97)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, color: '#fff', boxShadow: '0 4px 14px rgba(0,81,114,0.3)' }}></div>
          <div>
            <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: "'FuturaCyrillic', sans-serif" }}>Manager Dashboard</div>
            <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 2 }}>{dateTime} · {currentUser.name} · {currentUser.role}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          
          {pendingAppr > 0 && <div className="badge" style={{ background: '#EA580C', color: '#fff', fontSize: 10 }}>{pendingAppr} Pending</div>}
        </div>
      </div>

      {/* ═══ QUICK ACTIONS ═══ */}
      <div className="section-label" style={{ margin: 0, marginBottom: 10 }}> Quick Actions</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
        {[
          { l: 'Create Project', ic: '', c: '#005172', m: 'projects' as ModuleId },
          { l: 'Approve Request', ic: '', c: '#1A6B4A', m: 'requests' as ModuleId },
          { l: 'View Reports', ic: '', c: '#4B471A', m: 'projects' as ModuleId },
          { l: 'Employee Directory', ic: '', c: '#A85622', m: 'hr' as ModuleId },
          { l: 'Finance Overview', ic: '', c: '#0D9488', m: 'finance' as ModuleId },
          { l: 'Department Dashboards', ic: '', c: '#6366F1', m: 'administration' as ModuleId },
        ].map(btn => (
          <button key={btn.l} className="btn-primary" style={{ background: `linear-gradient(135deg,${btn.c},${btn.c}dd)`, boxShadow: `0 4px 12px ${btn.c}33`, display: 'flex', alignItems: 'center', gap: 6 }}
            onClick={() => ctx.setActiveModule(btn.m)}>
            {btn.ic} {btn.l}
          </button>
        ))}
      </div>

      {/* ═══ ORGANIZATION HEALTH CENTER ═══ */}
      <div className="card" style={{ marginBottom: 20, padding: 20, background: 'linear-gradient(135deg,rgba(0,81,114,0.04),rgba(168,86,34,0.04))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div className="section-label" style={{ margin: 0 }}> Organization Health Center</div>
          <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            {[{ l: 'Healthy', c: '#1A6B4A' }, { l: 'Needs Attention', c: '#EA580C' }, { l: 'Critical', c: '#C53030' }].map(s => (
              <div key={s.l} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10 }}><div style={{ width: 8, height: 8, borderRadius: '50%', background: s.c }} />{s.l}</div>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 12 }}>
          {[
            { l: 'Total Departments', v: deptConfigs.length, ic: '', c: '#005172' },
            { l: 'Active Departments', v: deptData.filter(d => d.health === 'Healthy').length, ic: '', c: '#1A6B4A' },
            { l: 'Need Attention', v: criticalIssues, ic: '', c: '#EA580C' },
            { l: 'Critical Issues', v: alerts.filter(a => a.severity === 'Critical').length, ic: '', c: '#C53030' },
            { l: 'Org Performance', v: orgScore + '%', ic: '', c: orgScore >= 80 ? '#1A6B4A' : orgScore >= 60 ? '#EA580C' : '#C53030' },
            { l: 'Strategic Goals', v: strategicGoalAchievement + '%', ic: '', c: '#6366F1' },
            { l: 'Productivity', v: avgPerf + '%', ic: '⭐', c: avgPerf >= 85 ? '#1A6B4A' : '#EA580C' },
            { l: 'Budget Utilization', v: budgetUtil + '%', ic: '', c: budgetUtil > 80 ? '#EA580C' : '#1A6B4A' },
          ].map(k => (
            <div key={k.l} className="stat-tile" style={{ borderTop: `3px solid ${k.c}`, background: 'rgba(255,255,255,0.7)' }}>
              <div className="stat-icon">{k.ic}</div>
              <div className="stat-val" style={{ color: k.c, fontSize: 20 }}>{k.v}</div>
              <div className="stat-lbl">{k.l}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ═══ EXECUTIVE KPI CARDS ═══ */}
      <div className="section-label" style={{ margin: 0, marginBottom: 12 }}> Key Performance Indicators</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12, marginBottom: 20 }}>
        {kpiCards.map(k => (
          <div key={k.label} className="card" style={{ padding: '14px 12px', position: 'relative', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', top: -10, right: -10, width: 60, height: 60, borderRadius: '50%', background: k.color + '08' }} />
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: k.color + '12', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16 }}>{k.icon}</div>
              <div style={{ fontSize: 11, color: 'var(--text-sub)', flex: 1 }}>{k.label}</div>
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, color: k.color, lineHeight: 1.1 }}>{typeof k.value === 'number' ? k.value : k.value}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 4 }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: k.trend === 'up' ? '#1A6B4A' : k.trend === 'down' ? '#C53030' : 'var(--text-sub)' }}>{k.change}</span>
              <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{k.trend === 'up' ? '↑' : k.trend === 'down' ? '↓' : '→'}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ═══ DEPARTMENT LIVE METRICS ═══ */}
      <div className="section-label" style={{ margin: 0, marginBottom: 12 }}> Department Live Metrics</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10, marginBottom: 20 }}>
        {[
          { label: 'Design Studio', metrics: [`${liveMetrics.designers.pending} pending`, `${liveMetrics.designers.total} total`], color: '#6366F1', module: 'designers' as ModuleId, icon: '' },
          { label: 'Photography Unit', metrics: [`${liveMetrics.photographers.active} active`, `${liveMetrics.photographers.total} assignments`], color: '#0D9488', module: 'photographers' as ModuleId, icon: '' },
          { label: 'Training', metrics: [`${liveMetrics.training.programs} programs`, `${liveMetrics.training.enrolled} enrolled`], color: '#2563EB', module: 'training' as ModuleId, icon: '' },
          { label: 'Marketing', metrics: [`${liveMetrics.marketing.events} events`, `${campaigns.length} campaigns`], color: '#A85622', module: 'marketing' as ModuleId, icon: '' },
          { label: 'IT', metrics: [`${liveMetrics.it.tickets} tickets`, `${liveMetrics.it.projects} projects`], color: '#4B471A', module: 'it' as ModuleId, icon: '' },
          { label: 'Assets', metrics: [`${liveMetrics.assets.total} assets`, `${liveMetrics.assets.requests} requests`], color: '#0D9488', module: 'assets' as ModuleId, icon: '' },
          { label: 'Finance', metrics: [`${liveMetrics.finance.budgets} budgets`, `${liveMetrics.finance.lpos} LPOs`], color: '#1A6B4A', module: 'finance' as ModuleId, icon: '' },
          { label: 'HR', metrics: [`${liveMetrics.hr.employees} employees`, `${liveMetrics.hr.leave} leave`], color: '#6E6A28', module: 'hr' as ModuleId, icon: '' },
          { label: 'Exploration', metrics: [`${liveMetrics.exploration.missions} missions`, `${liveMetrics.exploration.sites} sites`], color: '#4B471A', module: 'exploration' as ModuleId, icon: '' },
          { label: 'Administration', metrics: [`${liveMetrics.administration.letters} letters`, `${liveMetrics.administration.docs} docs`], color: '#005172', module: 'administration' as ModuleId, icon: '' },
        ].map(d => (
          <div key={d.label} className="card" style={{ padding: '12px 14px', cursor: 'pointer', borderLeft: `3px solid ${d.color}` }}
            onClick={() => ctx.setActiveModule(d.module)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <div style={{ width: 28, height: 28, borderRadius: 6, background: d.color + '15', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>{d.icon}</div>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{d.label}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, fontSize: 10, color: 'var(--text-sub)' }}>
              {d.metrics.map((m, i) => <span key={i} style={{ background: d.color + '0a', padding: '2px 8px', borderRadius: 4 }}>{m}</span>)}
            </div>
          </div>
        ))}
      </div>

      {/* ═══ DEPARTMENT PERFORMANCE OVERVIEW ═══ */}
      <div className="section-label" style={{ margin: 0, marginBottom: 12 }}> Department Performance Overview</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12, marginBottom: 20 }}>
        {deptData.sort((a, b) => b.perf - a.perf).map(d => (
          <div key={d.id} className="card" style={{ padding: 16, cursor: 'pointer', borderLeft: `4px solid ${d.color}` }}
            onClick={() => { ctx.setActiveModule(d.module); }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 20 }}>{d.icon}</span>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700 }}>{d.label}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{d.employees} emp · {d.projects} proj</div>
                </div>
              </div>
              <span className="badge" style={{ background: hc(d.health) + '18', color: hc(d.health), fontWeight: 700, fontSize: 10 }}>{d.health}</span>
            </div>
            <div style={{ display: 'flex', gap: 12, marginBottom: 8 }}>
              <div style={{ textAlign: 'center', flex: 1 }}><div style={{ fontSize: 16, fontWeight: 800, color: d.color }}>{d.perf}%</div><div style={{ fontSize: 9, color: 'var(--text-sub)' }}>Perf</div></div>
              <div style={{ textAlign: 'center', flex: 1 }}><div style={{ fontSize: 16, fontWeight: 800, color: d.color }}>{d.projComp}%</div><div style={{ fontSize: 9, color: 'var(--text-sub)' }}>Projects</div></div>
              <div style={{ textAlign: 'center', flex: 1 }}><div style={{ fontSize: 16, fontWeight: 800, color: d.color }}>{d.requests}</div><div style={{ fontSize: 9, color: 'var(--text-sub)' }}>Requests</div></div>
            </div>
            <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: d.perf + '%', background: d.color, borderRadius: 2 }} />
            </div>
          </div>
        ))}
      </div>

      {/* ═══ CROSS-MODULE ACTIVITY ═══ */}
      {Object.keys(crossModuleData || {}).length > 0 && (
        <div className="card" style={{ padding: 14, marginBottom: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 11 }}> Cross-Module Activity</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {Object.entries(crossModuleData || {}).filter(([k]) => k.startsWith('approval_') || k.endsWith('_sync')).slice(0, 6).map(([k, v]: [string, any]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: v.status === 'Approved' ? '#1A6B4A10' : '#C5303010', borderRadius: 6, fontSize: 10 }}>
                <span>{v.status === 'Approved' ? '' : ''}</span>
                <span style={{ fontWeight: 600 }}>{v.title || v.dept || k.replace('approval_', '').slice(0, 8)}</span>
                <span style={{ color: 'var(--text-sub)' }}>{v.status}</span>
                {v.amount && <span style={{ color: '#4B471A', fontWeight: 600 }}>AED {Number(v.amount).toLocaleString()}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ═══ PROJECT COMMAND CENTER + REQUEST OVERVIEW ═══ */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        {/* Projects */}
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}> Project Command Center</div>
            <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => ctx.setActiveModule('projects')}>View All</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6, marginBottom: 12 }}>
            {[
              { l: 'Total', v: pStats.total, c: '#005172' },
              { l: 'Active', v: pStats.active, c: '#0D9488' },
              { l: 'Completed', v: pStats.completed, c: '#1A6B4A' },
              { l: 'Delayed', v: pStats.delayed, c: '#C53030' },
              { l: 'On Hold', v: pStats.onHold, c: '#6B7280' },
            ].map(k => (
              <div key={k.l} style={{ textAlign: 'center', padding: '8px 4px', background: k.c + '08', borderRadius: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: k.c }}>{k.v}</div>
                <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{k.l}</div>
              </div>
            ))}
          </div>
          <div className="table-wrap" style={{ maxHeight: 180, overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
              <thead><tr style={{ background: 'var(--table-head)', color: '#fff' }}>
                <th style={{ padding: '6px 8px', textAlign: 'left' }}>Project</th>
                <th style={{ padding: '6px 8px', textAlign: 'center' }}>Progress</th>
                <th style={{ padding: '6px 8px', textAlign: 'center' }}>Status</th>
                <th style={{ padding: '6px 8px', textAlign: 'center' }}>Budget</th>
              </tr></thead>
              <tbody>
                {projects.slice(0, 6).map(p => (
                  <tr key={p.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 600 }}>{p.name}</td>
                    <td style={{ padding: '5px 8px', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: 'center' }}>
                        <div style={{ width: 40, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: nv(p.completion) + '%', background: hc(p.status), borderRadius: 2 }} />
                        </div>
                        <span style={{ fontWeight: 700 }}>{nv(p.completion)}%</span>
                      </div>
                    </td>
                    <td style={{ padding: '5px 8px', textAlign: 'center' }}><span className="badge" style={{ background: hc(p.status) + '18', color: hc(p.status), fontSize: 9 }}>{p.status}</span></td>
                    <td style={{ padding: '5px 8px', textAlign: 'center', fontSize: 10 }}>{pct(nv(p.spent), nv(p.budget))}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Requests */}
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}> Request Management</div>
            <button className="btn-sm" style={{ background: '#A85622', color: '#fff' }} onClick={() => ctx.setActiveModule('requests')}>View All</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 12 }}>
            {[
              { l: 'Total', v: rStats.total, c: '#005172' },
              { l: 'Pending Dept Head', v: rStats.deptHeadPending, c: '#C8960A' },
              { l: 'Pending GM', v: rStats.gmPending, c: '#6366F1' },
              { l: 'Approved', v: rStats.approved, c: '#1A6B4A' },
            ].map(k => (
              <div key={k.l} style={{ textAlign: 'center', padding: '8px 4px', background: k.c + '08', borderRadius: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: k.c }}>{k.v}</div>
                <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{k.l}</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginBottom: 12 }}>
            {[
              { l: 'In Progress', v: rStats.inReview, c: '#2563EB' },
              { l: 'New', v: rStats.new, c: '#EA580C' },
              { l: 'Rejected', v: rStats.rejected, c: '#C53030' },
              { l: 'Approval Rate', v: rStats.total ? `${Math.round(rStats.approved / Math.max(1, rStats.approved + rStats.rejected) * 100)}%` : '0%', c: '#0D9488' },
            ].map(k => (
              <div key={k.l} style={{ textAlign: 'center', padding: '8px 4px', background: k.c + '08', borderRadius: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: k.c }}>{k.v}</div>
                <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{k.l}</div>
              </div>
            ))}
          </div>
          <div className="table-wrap" style={{ maxHeight: 180, overflowY: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
              <thead><tr style={{ background: 'var(--table-head)', color: '#fff' }}>
                <th style={{ padding: '6px 8px', textAlign: 'left' }}>Request</th>
                <th style={{ padding: '6px 8px', textAlign: 'center' }}>Priority</th>
                <th style={{ padding: '6px 8px', textAlign: 'center' }}>Status</th>
                <th style={{ padding: '6px 8px', textAlign: 'center' }}>Date</th>
              </tr></thead>
              <tbody>
                {requests.slice(0, 6).map(r => (
                  <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '5px 8px', fontWeight: 600, maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title}</td>
                    <td style={{ padding: '5px 8px', textAlign: 'center' }}><span className="badge" style={{ background: hc(r.priority || 'Medium') + '18', color: hc(r.priority || 'Medium'), fontSize: 9 }}>{r.priority || 'Medium'}</span></td>
                    <td style={{ padding: '5px 8px', textAlign: 'center' }}><span className="badge" style={{ background: hc(r.status) + '18', color: hc(r.status), fontSize: 9 }}>{r.status}</span></td>
                    <td style={{ padding: '5px 8px', textAlign: 'center', fontSize: 10 }}>{r.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ═══ EMPLOYEE PERFORMANCE + FINANCIAL + STRATEGIC ═══ */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginBottom: 20 }}>
        {/* Employee Performance */}
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}>⭐ Top Performers</div>
            <span style={{ fontSize: 10, color: 'var(--text-sub)' }}>Productivity: {avgPerf}%</span>
          </div>
          {topPerformers.map((e, i) => (
            <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: i < topPerformers.length - 1 ? '1px solid var(--border)' : 'none' }}>
              <div style={{ width: 22, height: 22, borderRadius: '50%', background: e.color || '#005172', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{i + 1}</div>
              <div style={{ flex: 1 }}><div style={{ fontSize: 11, fontWeight: 600 }}>{e.name}</div><div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{e.dept} · {e.role?.slice(0, 25)}</div></div>
              <div style={{ fontSize: 14, fontWeight: 800, color: e.color || '#005172' }}>{e.perf}%</div>
            </div>
          ))}
          {needSupport.length > 0 && (
            <div style={{ marginTop: 10, padding: '8px 10px', background: 'rgba(197,48,48,0.06)', borderRadius: 8 }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#C53030', marginBottom: 4 }}> Needs Support ({needSupport.length})</div>
              {needSupport.map(e => (
                <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, padding: '2px 0' }}>
                  <span>{e.name}</span><span style={{ fontWeight: 700, color: '#C53030' }}>{e.perf}%</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Financial */}
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}> Financial Intelligence</div>
            <button className="btn-sm" onClick={() => ctx.setActiveModule('finance')} style={{ background: '#1A6B4A', color: '#fff' }}>Details</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
            {[
              { l: 'Total Budget', v: 'AED ' + num(totalBudget), c: '#005172' },
              { l: 'Total Spent', v: 'AED ' + num(totalSpent), c: '#A85622' },
              { l: 'Remaining', v: 'AED ' + num(totalBudget - totalSpent), c: '#1A6B4A' },
              { l: 'Utilization', v: budgetUtil + '%', c: budgetUtil > 80 ? '#C53030' : '#0D9488' },
            ].map(k => (
              <div key={k.l} style={{ background: k.c + '06', borderRadius: 8, padding: '8px 10px' }}>
                <div style={{ fontSize: 9, color: 'var(--text-sub)', marginBottom: 2 }}>{k.l}</div>
                <div style={{ fontSize: 15, fontWeight: 800, color: k.c }}>{k.v}</div>
              </div>
            ))}
          </div>
          <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden', marginBottom: 4 }}>
            <div style={{ height: '100%', width: budgetUtil + '%', background: budgetUtil > 80 ? '#C53030' : '#1A6B4A', borderRadius: 2 }} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 9, color: 'var(--text-sub)' }}>
            <span>0%</span><span>Budget Utilization</span><span>100%</span>
          </div>
          <div style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {projects.filter(p => nv(p.spent) > 0).slice(0, 4).map(p => (
              <div key={p.id} style={{ fontSize: 9, background: 'var(--input-bg)', borderRadius: 4, padding: '3px 6px', display: 'flex', alignItems: 'center', gap: 4 }}>
                <span style={{ fontWeight: 600 }}>{p.name.slice(0, 15)}</span>
                <span style={{ color: nv(p.spent) > nv(p.budget) ? '#C53030' : '#1A6B4A' }}>{pct(nv(p.spent), nv(p.budget))}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Strategic */}
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div className="section-label" style={{ margin: 0 }}> Strategic Dashboard</div>
            <button className="btn-sm" onClick={() => ctx.setActiveModule('strategy')} style={{ background: '#6366F1', color: '#fff' }}>View</button>
          </div>
          <div style={{ textAlign: 'center', marginBottom: 12 }}>
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <svg width="80" height="80" viewBox="0 0 36 36">
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="var(--input-bg)" strokeWidth="3" />
                <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="#6366F1" strokeWidth="3" strokeDasharray={`${strategicGoalAchievement}, 100`} strokeLinecap="round" />
              </svg>
              <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', fontSize: 16, fontWeight: 800, color: '#6366F1' }}>{strategicGoalAchievement}%</div>
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 4 }}>Strategic Goal Achievement</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {[
              { l: 'KPI Achievement', v: strategicGoalAchievement + '%', c: '#6366F1' },
              { l: 'Initiatives Progress', v: initiativesProgress + '%', c: '#0D9488' },
              { l: 'Department Contribution', v: deptData.filter(d => d.perf >= 80).length + '/' + deptConfigs.length, c: '#005172' },
              { l: 'Annual Target', v: 'Q' + (Math.floor(new Date().getMonth() / 3) + 1) + ' ' + new Date().getFullYear(), c: '#A85622' },
            ].map(k => (
              <div key={k.l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ color: 'var(--text-sub)' }}>{k.l}</span><span style={{ fontWeight: 700, color: k.c }}>{k.v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ ALERTS + AI INSIGHTS ═══ */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
        {/* Alerts */}
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 12 }}> Alert & Risk Management</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {alerts.map(a => (
              <div key={a.label} style={{
                display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10,
                background: a.severity === 'Critical' ? 'rgba(197,48,48,0.08)' : a.severity === 'Attention' ? 'rgba(234,88,12,0.08)' : 'rgba(26,107,74,0.08)',
                border: `1px solid ${a.severity === 'Critical' ? 'rgba(197,48,48,0.2)' : a.severity === 'Attention' ? 'rgba(234,88,12,0.2)' : 'rgba(26,107,74,0.2)'}`,
              }}>
                <div style={{ fontSize: 18 }}>{a.icon}</div>
                <div style={{ flex: 1 }}><div style={{ fontSize: 11, fontWeight: 600 }}>{a.label}</div><div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{a.value} items</div></div>
                <span className="badge" style={{ background: hc(a.severity === 'Good' ? 'Healthy' : a.severity) + '18', color: hc(a.severity === 'Good' ? 'Healthy' : a.severity), fontWeight: 700, fontSize: 10 }}>{a.severity}</span>
              </div>
            ))}
          </div>
        </div>

        {/* AI Insights */}
        <div className="card" style={{ padding: 16, background: 'linear-gradient(135deg,rgba(99,102,241,0.04),rgba(0,81,114,0.04))' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <span style={{ fontSize: 18 }}></span>
            <div className="section-label" style={{ margin: 0 }}>AI Executive Insights</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {aiInsights.map((ins, i) => (
              <div key={i} style={{
                padding: '8px 12px', borderRadius: 8, fontSize: 11,
                background: ins.type === 'positive' ? 'rgba(26,107,74,0.06)' : ins.type === 'warning' ? 'rgba(234,88,12,0.06)' : ins.type === 'action' ? 'rgba(0,81,114,0.06)' : 'rgba(99,102,241,0.06)',
                borderLeft: `3px solid ${ins.type === 'positive' ? '#1A6B4A' : ins.type === 'warning' ? '#EA580C' : ins.type === 'action' ? '#005172' : '#6366F1'}`,
              }}>
                <div style={{ fontWeight: 700, marginBottom: 2 }}>{ins.title}</div>
                <div style={{ color: 'var(--text-sub)' }}>{ins.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ═══ SHARED FILES ═══ */}
      {ctx.sharedFiles?.length > 0 && (
        <div className="card" style={{ padding: 14, marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div className="section-label" style={{ margin: 0, fontSize: 11 }}> Shared Files ({ctx.sharedFiles.length})</div>
            <button className="btn-sm" style={{ fontSize: 10, padding: '4px 10px' }} onClick={() => ctx.setActiveModule('administration')}>View All</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {ctx.sharedFiles.slice(0, 8).map(f => (
              <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', background: 'var(--input-bg)', borderRadius: 6, fontSize: 10 }}>
                <span>{f.category === 'excel' ? '' : f.category === 'pdf' ? '' : f.category === 'image' ? '' : ''}</span>
                <span style={{ fontWeight: 600, maxWidth: 100, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
                <span style={{ color: 'var(--text-sub)' }}>{f.uploadedBy}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ═══ ANALYTICS & EXPORTS ═══ */}
      <div className="card-sm" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16 }}></span>
          <span style={{ fontSize: 12, fontWeight: 600 }}>Analytics & Reports</span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { l: 'Department', ic: '', m: 'administration' as ModuleId },
            { l: 'Financial', ic: '', m: 'finance' as ModuleId },
            { l: 'Projects', ic: '', m: 'projects' as ModuleId },
            { l: 'Employees', ic: '', m: 'hr' as ModuleId },
          ].map(btn => (
            <button key={btn.l} className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => ctx.setActiveModule(btn.m)}>
              {btn.ic} {btn.l}
            </button>
          ))}
          <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => downloadPDF()}> PDF</button>
          <button className="btn-sm" style={{ background: '#4B471A', color: '#fff' }} onClick={() => {
            const rows = deptData.map(d => [d.label, String(d.projects), String(d.employees), String(d.requests), d.health]);
            downloadCSV('executive-dashboard.csv', ['Department', 'Projects', 'Employees', 'Requests', 'Health'], rows);
          }}> Excel</button>
        </div>
      </div>
    </div>
  );
}
