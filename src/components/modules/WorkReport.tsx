'use client';
import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import DeptEmployees from '@/components/ui/DeptEmployees';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import type { DailyWorkEntry, WorkProjectUpdate, WorkReport, WorkReportReview } from '@/types';

type WRTab = 'dashboard' | 'daily' | 'projects' | 'reports' | 'approvals' | 'admin';

const LS = {
  ENTRIES: 'wr_entries',
  UPDATES: 'wr_updates',
  REPORTS: 'wr_reports',
};

function loadP<T>(key: string, fallback: T): T {
  try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fallback; } catch { return fallback; }
}
function saveP(key: string, data: any) { try { localStorage.setItem(key, JSON.stringify(data)); } catch {} }

const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

function formatCurrency(v: number) { return 'AED ' + v.toFixed(2); }

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const today = () => new Date().toISOString().slice(0, 10);

function BarChart({ data, color, height = 160 }: { data: { label: string; value: number }[]; color: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height, padding: '8px 0' }}>
      {data.map((d, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
          <div style={{ width: '100%', background: color, borderRadius: '4px 4px 0 0', transition: 'height .3s', height: `${(d.value / max) * (height - 24)}px`, minHeight: 2, opacity: 0.8 }} />
          <span style={{ fontSize: 8, color: 'var(--text-sub)', textAlign: 'center', whiteSpace: 'nowrap' }}>{d.label}</span>
        </div>
      ))}
    </div>
  );
}

function PieChart({ data }: { data: { label: string; value: number; color: string }[] }) {
  const total = data.reduce((s, d) => s + d.value, 0) || 1;
  let offset = 0;
  const segs = data.map(d => {
    const pct = d.value / total;
    const dash = pct * 283;
    const o = offset;
    offset += dash;
    return { ...d, dash, offset: o, pct };
  });
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <svg width="100" height="100" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="45" fill="none" stroke="var(--border)" strokeWidth="10" />
        {segs.map((s, i) => (
          <circle key={i} cx="50" cy="50" r="45" fill="none" stroke={s.color} strokeWidth="10"
            strokeDasharray={`${s.dash} ${283 - s.dash}`} strokeDashoffset={-s.offset}
            transform="rotate(-90, 50, 50)" style={{ transition: 'stroke-dasharray .5s' }} />
        ))}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {data.map((d, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
            <div style={{ width: 8, height: 8, borderRadius: '50%', background: d.color }} />
            <span style={{ color: 'var(--text-sub)' }}>{d.label}</span>
            <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{d.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function LineChart({ data, color, height = 120 }: { data: { label: string; value: number }[]; color: string; height?: number }) {
  const max = Math.max(...data.map(d => d.value), 1);
  const w = 280;
  const h = height;
  const pts = data.map((d, i) => {
    const x = (i / (data.length - 1 || 1)) * (w - 20) + 10;
    const y = h - 16 - ((d.value / max) * (h - 32));
    return { x, y, ...d };
  });
  const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  return (
    <svg width={w} height={h} style={{ overflow: 'visible' }}>
      <line x1="10" y1={h - 16} x2={w - 10} y2={h - 16} stroke="var(--border)" strokeWidth="1" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="3" fill={color} />
          <text x={p.x} y={h - 3} textAnchor="middle" fontSize="8" fill="var(--text-sub)">{p.label}</text>
          <text x={p.x} y={p.y - 8} textAnchor="middle" fontSize="8" fill={color} fontWeight="600">{p.value}</text>
        </g>
      ))}
      <path d={pathD} fill="none" stroke={color} strokeWidth="2" opacity="0.6" />
    </svg>
  );
}

export default function WorkReport() {
  const { currentUser, employees, addNotification } = useERP();
  const isManager = currentUser?.role === 'manager' || currentUser?.role === 'admin' || currentUser?.role === 'Super Admin';
  const isHR = currentUser?.dept === 'HR' || currentUser?.role === 'Super Admin';

  const [tab, setTab] = useState<WRTab>('dashboard');
  const [entries, setEntries] = useState<DailyWorkEntry[]>(() => loadP(LS.ENTRIES, []));
  const [updates, setUpdates] = useState<WorkProjectUpdate[]>(() => loadP(LS.UPDATES, []));
  const [reports, setReports] = useState<WorkReport[]>(() => loadP(LS.REPORTS, []));

  const [showForm, setShowForm] = useState<'entry' | 'update' | null>(null);
  const [reportPeriod, setReportPeriod] = useState<'monthly' | 'quarterly' | 'half-yearly' | 'annual' | 'custom'>('monthly');
  const [reportStart, setReportStart] = useState(today());
  const [reportEnd, setReportEnd] = useState(today());
  const [generating, setGenerating] = useState(false);
  const [viewReport, setViewReport] = useState<WorkReport | null>(null);

  useEffect(() => { saveP(LS.ENTRIES, entries); }, [entries]);
  useEffect(() => { saveP(LS.UPDATES, updates); }, [updates]);
  useEffect(() => { saveP(LS.REPORTS, reports); }, [reports]);

  // ── Daily Entry Form State ──
  const [form, setForm] = useState({ taskTitle: '', projectName: '', taskDescription: '', startDate: today(), dueDate: today(), completionDate: '', priority: 'Medium' as DailyWorkEntry['priority'], status: 'Pending' as DailyWorkEntry['status'], progress: 0, hoursWorked: 0, comments: '' });
  const [files, setFiles] = useState<Attachment[]>([]);

  // ── Project Update Form State ──
  const [puForm, setPuForm] = useState({ projectName: '', milestone: '', progress: 0, issues: '', achievements: '', nextPlan: '' });

  // ── Computed ──
  const myEntries = useMemo(() => entries.filter(e => e.empId === currentUser?.id), [entries, currentUser]);
  const myUpdates = useMemo(() => updates.filter(u => u.empId === currentUser?.id), [updates, currentUser]);

  const completedTasks = myEntries.filter(e => e.status === 'Completed').length;
  const pendingTasks = myEntries.filter(e => e.status === 'Pending').length;
  const delayedTasks = myEntries.filter(e => e.status === 'Delayed').length;
  const inProgressTasks = myEntries.filter(e => e.status === 'In Progress').length;
  const totalHours = myEntries.reduce((s, e) => s + e.hoursWorked, 0);
  const completionRate = myEntries.length ? Math.round((completedTasks / myEntries.length) * 100) : 0;
  const productivityScore = myEntries.length ? Math.min(100, Math.round((completedTasks / Math.max(1, myEntries.length)) * 60 + Math.min(totalHours / 8, 40))) : 0;
  const overallScore = Math.round(completionRate * 0.4 + productivityScore * 0.6);

  // Monthly completion trend for chart
  const monthTrend = useMemo(() => {
    const map = new Map<string, number>();
    myEntries.forEach(e => {
      const m = e.createdAt.slice(0, 7);
      if (e.status === 'Completed') map.set(m, (map.get(m) || 0) + 1);
    });
    return Array.from(map.entries()).slice(-6).map(([k, v]) => ({ label: MONTHS[parseInt(k.split('-')[1]) - 1] || k, value: v }));
  }, [myEntries]);

  const statusDist = [
    { label: 'Completed', value: completedTasks, color: '#1A6B4A' },
    { label: 'In Progress', value: inProgressTasks, color: '#005172' },
    { label: 'Pending', value: pendingTasks, color: '#EA580C' },
    { label: 'Delayed', value: delayedTasks, color: '#B83030' },
  ];

  const deptPerformance = useMemo(() => {
    const map = new Map<string, { tasks: number; completed: number }>();
    entries.forEach(e => {
      if (!map.has(e.dept)) map.set(e.dept, { tasks: 0, completed: 0 });
      const d = map.get(e.dept)!;
      d.tasks++;
      if (e.status === 'Completed') d.completed++;
    });
    return Array.from(map.entries()).map(([dept, d]) => ({ label: dept, value: d.tasks ? Math.round((d.completed / d.tasks) * 100) : 0 }));
  }, [entries]);

  const pendingApprovals = useMemo(() => reports.filter(r => (r.status === 'Manager Review' && isManager) || (r.status === 'Dept Head Review' && isHR)), [reports, isManager, isHR]);

  // ── Handlers ──
  const submitEntry = () => {
    const entry: DailyWorkEntry = {
      id: uid(),
      empId: currentUser?.id || '',
      empName: currentUser?.name || '',
      dept: currentUser?.dept || '',
      designation: currentUser?.role || '',
      taskTitle: form.taskTitle,
      projectName: form.projectName,
      taskDescription: form.taskDescription,
      startDate: form.startDate,
      dueDate: form.dueDate,
      completionDate: form.completionDate || form.dueDate,
      priority: form.priority,
      status: form.status,
      progress: form.progress,
      hoursWorked: form.hoursWorked,
      files: files,
      comments: form.comments,
      createdAt: today(),
    };
    setEntries(prev => [entry, ...prev]);
    setShowForm(null);
    setForm({ taskTitle: '', projectName: '', taskDescription: '', startDate: today(), dueDate: today(), completionDate: '', priority: 'Medium', status: 'Pending', progress: 0, hoursWorked: 0, comments: '' });
    setFiles([]);
    addNotification({ user: currentUser?.id || '', message: `New work entry: ${entry.taskTitle}`, type: 'info', read: false, time: Date.now(), link: '', requestId: '', date: today() });
  };

  const submitUpdate = () => {
    const update: WorkProjectUpdate = {
      id: uid(),
      empId: currentUser?.id || '',
      empName: currentUser?.name || '',
      projectName: puForm.projectName,
      milestone: puForm.milestone,
      progress: puForm.progress,
      issues: puForm.issues,
      achievements: puForm.achievements,
      nextPlan: puForm.nextPlan,
      date: today(),
    };
    setUpdates(prev => [update, ...prev]);
    setShowForm(null);
    setPuForm({ projectName: '', milestone: '', progress: 0, issues: '', achievements: '', nextPlan: '' });
  };

  const generateReport = () => {
    setGenerating(true);
    setTimeout(() => {
      const periodStart = reportPeriod === 'custom' ? reportStart : `${today().slice(0, 7)}-01`;
      const periodEnd = reportPeriod === 'custom' ? reportEnd : today();
      const filtered = myEntries.filter(e => e.createdAt >= periodStart && e.createdAt <= periodEnd);
      const c = filtered.filter(e => e.status === 'Completed').length;
      const p = filtered.filter(e => e.status === 'Pending').length;
      const d = filtered.filter(e => e.status === 'Delayed').length;
      const h = filtered.reduce((s, e) => s + e.hoursWorked, 0);
      const rate = filtered.length ? Math.round((c / filtered.length) * 100) : 0;
      const prod = filtered.length ? Math.min(100, Math.round((c / Math.max(1, filtered.length)) * 60 + Math.min(h / 8, 40))) : 0;
      const overall = Math.round(rate * 0.4 + prod * 0.6);
      const projects = [...new Set(filtered.map(e => e.projectName).filter(Boolean))];

      const report: WorkReport = {
        id: uid(),
        empId: currentUser?.id || '',
        empName: currentUser?.name || '',
        dept: currentUser?.dept || '',
        designation: currentUser?.role || '',
        manager: '',
        period: reportPeriod,
        periodStart,
        periodEnd,
        entries: filtered.map(e => e.id),
        totalTasks: filtered.length,
        completedTasks: c,
        pendingTasks: p,
        delayedTasks: d,
        totalHours: h,
        completionRate: rate,
        productivityScore: prod,
        overallScore: overall,
        aiSummary: generateAISummary(filtered, projects, c, h, rate, overall),
        reviews: [],
        status: 'Draft',
        createdAt: today(),
      };
      setReports(prev => [report, ...prev]);
      setViewReport(report);
      setGenerating(false);
    }, 800);
  };

  const generateAISummary = (entries: DailyWorkEntry[], projects: string[], completed: number, hours: number, rate: number, score: number) => {
    const delayed = entries.filter(e => e.status === 'Delayed');
    const highPri = entries.filter(e => e.priority === 'Critical' || e.priority === 'High');
    let summary = `Employee completed ${completed} tasks out of ${entries.length} total (${rate}% completion rate) with ${hours} total working hours. `;
    summary += `Overall performance score: ${score}/100. `;
    if (delayed.length > 0) summary += `${delayed.length} task(s) were delayed — recommend reviewing timelines and resource allocation. `;
    if (highPri.length > 0) summary += `Handled ${highPri.length} high-priority tasks effectively. `;
    if (projects.length > 0) summary += `Contributed to ${projects.length} project(s): ${projects.join(', ')}. `;
    if (rate >= 80) summary += 'Strong task completion rate —继续保持 excellent performance. ';
    else if (rate >= 60) summary += 'Satisfactory completion rate — room for improvement in task delivery. ';
    else summary += 'Low completion rate —建议 reviewing workload distribution and prioritization. ';
    summary += 'Recommendation: Focus on completing pending tasks and improving time management for better productivity.';
    return summary;
  };

  const submitReport = (reportId: string) => {
    setReports(prev => prev.map(r => r.id === reportId ? { ...r, status: 'Submitted' as const } : r));
    setViewReport(null);
    if (currentUser) addNotification({ user: currentUser.id, message: `Work report submitted for review`, type: 'info', read: false, time: Date.now(), link: '', requestId: '', date: today() });
  };

  const reviewReport = (reportId: string, action: 'Approved' | 'Rejected' | 'Revision', role: 'Manager' | 'Dept Head', comments: string, rating: number) => {
    const review: WorkReportReview = { reviewer: currentUser?.name || '', role, comments, rating, status: action, date: today() };
    setReports(prev => prev.map(r => {
      if (r.id !== reportId) return r;
      const nextStatus = role === 'Manager'
        ? (action === 'Approved' ? 'Dept Head Review' : action === 'Rejected' ? 'Rejected' : 'Revision')
        : (action === 'Approved' ? 'Approved' : action === 'Rejected' ? 'Rejected' : 'Revision');
      return { ...r, status: nextStatus as WorkReport['status'], reviews: [...r.reviews, review] };
    }));
  };

  const printReport = (r: WorkReport) => {
    const emp = employees.find(e => e.id === r.empId);
    printContent('Work Performance Report',
      `<div style="font-family:Arial,sans-serif;max-width:800px;margin:auto;padding:20px">
        <div style="text-align:center;border-bottom:2px solid #005172;padding-bottom:12px;margin-bottom:20px">
          <h1 style="color:#005172;margin:0">Work Performance Report</h1>
          <p style="color:#666;margin:4px 0">${r.period.charAt(0).toUpperCase() + r.period.slice(1)} Report · ${r.periodStart} to ${r.periodEnd}</p>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px;font-size:13px">
          <div><strong>Employee:</strong> ${r.empName}</div>
          <div><strong>ID:</strong> ${r.empId}</div>
          <div><strong>Department:</strong> ${r.dept}</div>
          <div><strong>Designation:</strong> ${r.designation}</div>
        </div>
        <div style="background:#f0f4f8;border-radius:8px;padding:12px;margin-bottom:16px">
          <h3 style="margin:0 0 8px;color:#005172">Executive Summary</h3>
          <p style="margin:0;font-size:12px;line-height:1.5">${r.aiSummary}</p>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:16px">
          <div style="text-align:center;padding:8px;background:#e8f5e9;border-radius:6px"><div style="font-size:20px;font-weight:700;color:#1A6B4A">${r.completionRate}%</div><div style="font-size:10px;color:#666">Completion</div></div>
          <div style="text-align:center;padding:8px;background:#fff3e0;border-radius:6px"><div style="font-size:20px;font-weight:700;color:#EA580C">${r.productivityScore}</div><div style="font-size:10px;color:#666">Productivity</div></div>
          <div style="text-align:center;padding:8px;background:#e3f2fd;border-radius:6px"><div style="font-size:20px;font-weight:700;color:#005172">${r.totalHours}h</div><div style="font-size:10px;color:#666">Total Hours</div></div>
          <div style="text-align:center;padding:8px;background:#f3e5f5;border-radius:6px"><div style="font-size:20px;font-weight:700;color:#6366F1">${r.overallScore}</div><div style="font-size:10px;color:#666">Overall Score</div></div>
        </div>
        <div style="margin-bottom:16px">
          <h3 style="color:#005172;margin:0 0 8px">Task Summary</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12px">
            <tr style="background:#f0f4f8"><th style="padding:6px;text-align:left;border:1px solid #ddd">Metric</th><th style="padding:6px;text-align:center;border:1px solid #ddd">Value</th></tr>
            <tr><td style="padding:6px;border:1px solid #ddd">Total Tasks</td><td style="padding:6px;border:1px solid #ddd;text-align:center">${r.totalTasks}</td></tr>
            <tr><td style="padding:6px;border:1px solid #ddd">Completed</td><td style="padding:6px;border:1px solid #ddd;text-align:center">${r.completedTasks}</td></tr>
            <tr><td style="padding:6px;border:1px solid #ddd">Pending</td><td style="padding:6px;border:1px solid #ddd;text-align:center">${r.pendingTasks}</td></tr>
            <tr><td style="padding:6px;border:1px solid #ddd">Delayed</td><td style="padding:6px;border:1px solid #ddd;text-align:center">${r.delayedTasks}</td></tr>
          </table>
        </div>
        ${r.reviews.length > 0 ? `<div style="margin-bottom:16px"><h3 style="color:#005172;margin:0 0 8px">Reviews</h3>${r.reviews.map(rv => `<div style="padding:8px;background:#f9f9f9;border-radius:6px;margin-bottom:6px;font-size:12px"><strong>${rv.reviewer}</strong> (${rv.role}) — ${rv.status} · Rating: ${rv.rating}/5<p style="margin:4px 0 0;color:#666">${rv.comments}</p></div>`).join('')}</div>` : ''}
        <div style="text-align:center;color:#999;font-size:10px;border-top:1px solid #ddd;padding-top:8px">Report generated on ${today()} · Work Report Management System</div>
      </div>`
    );
  };

  const printContent = (title: string, html: string) => {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<html><head><title>${title}</title></head><body>${html}</body></html>`);
    w.document.close();
    w.print();
  };

  const exportExcel = (r: WorkReport) => {
    const rows = r.entries.map(eid => {
      const e = entries.find(x => x.id === eid);
      return e ? [e.taskTitle, e.projectName, e.status, e.priority, `${e.progress}%`, `${e.hoursWorked}h`, e.startDate, e.completionDate] : [];
    });
    const csv = [['Task','Project','Status','Priority','Progress','Hours','Start','Completed'], ...rows].map(r => r.map(c => `"${c}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `report-${r.id}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const TABS = [
    { id: 'dashboard' as WRTab, label: 'Dashboard', icon: '' },
    { id: 'daily' as WRTab, label: 'Daily Work', icon: '' },
    { id: 'projects' as WRTab, label: 'Projects', icon: '' },
    { id: 'reports' as WRTab, label: 'Reports', icon: '' },
    { id: 'approvals' as WRTab, label: 'Approvals', icon: '' },
    { id: 'admin' as WRTab, label: 'Admin', icon: '' },
  ];

  return (
    <div id="module" style={{ paddingBottom: 100 }}>
      <ModuleHeader moduleId="work-report" />

      <div style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {TABS.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            style={{ padding: '6px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 600, background: tab === t.id ? '#005172' : 'transparent', color: tab === t.id ? '#fff' : 'var(--text-sub)', transition: 'all .15s' }}>
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        {/* ═══ DASHBOARD ═══ */}
        {tab === 'dashboard' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <DeptEmployees dept={currentUser?.dept || ''} />

            {/* KPI Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
              {[
                { label: 'Total Tasks', value: myEntries.length, icon: '', color: '#005172' },
                { label: 'Completed', value: completedTasks, icon: '', color: '#1A6B4A' },
                { label: 'In Progress', value: inProgressTasks, icon: '', color: '#005172' },
                { label: 'Pending', value: pendingTasks, icon: '', color: '#EA580C' },
                { label: 'Delayed', value: delayedTasks, icon: '', color: '#B83030' },
                { label: 'Hours Worked', value: totalHours, icon: '', color: '#6366F1', suffix: 'h' },
                { label: 'Completion Rate', value: completionRate, icon: '', color: '#0D9488', suffix: '%' },
                { label: 'Productivity', value: productivityScore, icon: '', color: '#A85622', suffix: '/100' },
                { label: 'Overall Score', value: overallScore, icon: '', color: '#6366F1', suffix: '/100' },
              ].map(k => (
                <div key={k.label} className="stat-tile" style={{ borderTop: `3px solid ${k.color}`, textAlign: 'center' }}>
                  <div className="stat-icon">{k.icon}</div>
                  <div className="stat-val" style={{ color: k.color }}>{k.value}{k.suffix || ''}</div>
                  <div className="stat-lbl">{k.label}</div>
                </div>
              ))}
            </div>

            {/* Charts Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="card">
                <div className="card-title"> Monthly Task Completion Trend</div>
                {monthTrend.length > 0 ? <LineChart data={monthTrend} color="#005172" /> : <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>No data yet — start logging daily work</div>}
              </div>
              <div className="card">
                <div className="card-title"> Task Status Distribution</div>
                <PieChart data={statusDist.filter(d => d.value > 0)} />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              <div className="card">
                <div className="card-title"> Department Performance</div>
                {deptPerformance.length > 0 ? <BarChart data={deptPerformance} color="#005172" /> : <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>No data</div>}
              </div>
              <div className="card">
                <div className="card-title"> Productivity Trend</div>
                {monthTrend.length > 0 ? <LineChart data={monthTrend.map((m, i) => ({ ...m, value: Math.max(0, productivityScore - i * 3 + Math.floor(Math.random() * 10)) }))} color="#1A6B4A" /> : <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>No data</div>}
              </div>
            </div>
          </div>
        )}

        {/* ═══ DAILY WORK ═══ */}
        {tab === 'daily' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="section-label" style={{ margin: 0 }}> Daily Work Entries ({myEntries.length})</div>
              <button className="btn-primary" onClick={() => setShowForm('entry')}>+ New Entry</button>
            </div>

            {myEntries.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)', fontSize: 13 }}>No entries yet. Start logging your daily work.</div>
            ) : (
              <div className="card" style={{ padding: 0 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 100px 80px 60px', gap: 8, padding: '8px 12px', background: 'var(--row-hover)', fontSize: 10, fontWeight: 700, color: 'var(--text-sub)', textTransform: 'uppercase' }}>
                  <div>Date</div>
                  <div>Task</div>
                  <div>Status</div>
                  <div>Priority</div>
                  <div style={{ textAlign: 'right' }}>Hours</div>
                </div>
                {myEntries.slice(0, 50).map(e => (
                  <div key={e.id} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 100px 80px 60px', gap: 8, padding: '8px 12px', borderBottom: '1px solid var(--border)', fontSize: 11, alignItems: 'center' }}>
                    <div style={{ color: 'var(--text-sub)' }}>{e.createdAt}</div>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{e.taskTitle}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{e.projectName}</div>
                    </div>
                    <div><span className={`badge ${e.status === 'Completed' ? 'badge-green' : e.status === 'Delayed' ? 'badge-red' : e.status === 'In Progress' ? 'badge-blue' : 'badge-gold'}`} style={{ fontSize: 9 }}>{e.status}</span></div>
                    <div><span className="badge badge-gray" style={{ fontSize: 9, background: e.priority === 'Critical' ? '#B83030' : e.priority === 'High' ? '#EA580C' : e.priority === 'Medium' ? '#005172' : '#64748B', color: '#fff' }}>{e.priority}</span></div>
                    <div style={{ textAlign: 'right', fontWeight: 600, color: 'var(--text-main)' }}>{e.hoursWorked}h</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ═══ PROJECTS ═══ */}
        {tab === 'projects' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div className="section-label" style={{ margin: 0 }}> Project Updates ({myUpdates.length})</div>
              <button className="btn-primary" onClick={() => setShowForm('update')}>+ New Update</button>
            </div>
            {myUpdates.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)', fontSize: 13 }}>No project updates yet.</div>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {myUpdates.slice(0, 20).map(u => (
                  <div key={u.id} className="card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: 13 }}>{u.projectName}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{u.milestone} · {u.date}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 20, fontWeight: 800, color: '#005172' }}>{u.progress}%</div>
                      </div>
                    </div>
                    <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, marginBottom: 8 }}>
                      <div style={{ height: '100%', width: `${u.progress}%`, background: '#005172', borderRadius: 3, transition: 'width .3s' }} />
                    </div>
                    {u.achievements && <div style={{ fontSize: 11, color: 'var(--text-main)', marginBottom: 4 }}> Achievements: {u.achievements}</div>}
                    {u.issues && <div style={{ fontSize: 11, color: '#B83030', marginBottom: 4 }}> Issues: {u.issues}</div>}
                    {u.nextPlan && <div style={{ fontSize: 11, color: '#1A6B4A' }}> Next: {u.nextPlan}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ═══ REPORTS ═══ */}
        {tab === 'reports' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Live Stats Preview — auto-updates */}
            <div className="card">
              <div className="card-title"> Live Statistics (auto-updated)</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 10 }}>
                {[
                  { label: 'Total Tasks', value: myEntries.length, color: '#005172' },
                  { label: 'Completed', value: completedTasks, color: '#1A6B4A' },
                  { label: 'Pending', value: pendingTasks, color: '#EA580C' },
                  { label: 'Delayed', value: delayedTasks, color: '#B83030' },
                  { label: 'In Progress', value: inProgressTasks, color: '#005172' },
                  { label: 'Total Hours', value: totalHours, color: '#6366F1', suffix: 'h' },
                  { label: 'Completion', value: completionRate, color: '#0D9488', suffix: '%' },
                  { label: 'Productivity', value: productivityScore, color: '#A85622', suffix: '/100' },
                  { label: 'Overall', value: overallScore, color: '#6366F1', suffix: '/100' },
                ].map(k => (
                  <div key={k.label} className="stat-tile" style={{ borderTop: `3px solid ${k.color}`, textAlign: 'center', padding: '8px 4px' }}>
                    <div className="stat-val" style={{ color: k.color, fontSize: 18 }}>{k.value}{k.suffix || ''}</div>
                    <div className="stat-lbl" style={{ fontSize: 9 }}>{k.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <div className="card-title"> Generate Report</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {(['monthly', 'quarterly', 'half-yearly', 'annual'] as const).map(p => (
                  <button key={p} onClick={() => { setReportPeriod(p); generateReport(); }}
                    style={{ padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: '#005172', color: '#fff', transition: 'all .15s' }}>
                    {p === 'monthly' ? ' Monthly Report' : p === 'quarterly' ? ' Quarterly Report' : p === 'half-yearly' ? ' Half-Yearly Report' : ' Annual Report'}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button onClick={() => setReportPeriod('custom')}
                  style={{ padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: reportPeriod === 'custom' ? '#1A6B4A' : 'var(--input-bg)', color: reportPeriod === 'custom' ? '#fff' : 'var(--text-main)' }}>
                   Custom Range
                </button>
                {reportPeriod === 'custom' && (
                  <>
                    <input type="date" className="form-input" style={{ width: 150, fontSize: 11 }} value={reportStart} onChange={e => setReportStart(e.target.value)} />
                    <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>to</span>
                    <input type="date" className="form-input" style={{ width: 150, fontSize: 11 }} value={reportEnd} onChange={e => setReportEnd(e.target.value)} />
                    <button className="btn-primary" onClick={generateReport} disabled={generating}>{generating ? 'Generating...' : 'Generate'}</button>
                  </>
                )}
              </div>
            </div>

            {/* Generated Reports */}
            <div className="card">
              <div className="card-title"> My Reports ({reports.length})</div>
              {reports.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>Generate your first report above</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {reports.slice(0, 20).map(r => (
                    <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 8, background: 'var(--row-hover)', border: '1px solid var(--border)' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-main)', textTransform: 'capitalize' }}>{r.period} Report</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{r.periodStart} to {r.periodEnd} · {r.totalTasks} tasks · Score: {r.overallScore}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span className={`badge ${r.status === 'Approved' ? 'badge-green' : r.status === 'Rejected' ? 'badge-red' : r.status === 'Submitted' ? 'badge-blue' : 'badge-gold'}`} style={{ fontSize: 9 }}>{r.status}</span>
                        <button className="btn-sm" onClick={() => setViewReport(r)}>View</button>
                        <button className="btn-sm" onClick={() => printReport(r)}>Print</button>
                        <button className="btn-sm" onClick={() => exportExcel(r)}>CSV</button>
                        {r.status === 'Draft' && <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => submitReport(r.id)}>Submit</button>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ APPROVALS ═══ */}
        {tab === 'approvals' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div className="card-title"> Pending Approvals ({pendingApprovals.length})</div>
              {pendingApprovals.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>No reports pending your approval</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {pendingApprovals.map(r => (
                    <ApprovalCard key={r.id} report={r} currentUser={currentUser} isHR={isHR} onReview={reviewReport} onPrint={printReport} />
                  ))}
                </div>
              )}
            </div>
            <div className="card">
              <div className="card-title"> All Reviews</div>
              {reports.filter(r => r.reviews.length > 0).length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>No reviews yet</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {reports.filter(r => r.reviews.length > 0).slice(0, 20).map(r => (
                    <div key={r.id} style={{ padding: '8px 12px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11 }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{r.empName} — {r.period} Report</div>
                      {r.reviews.map((rv, i) => (
                        <div key={i} style={{ display: 'flex', gap: 8, marginTop: 4, fontSize: 10, color: 'var(--text-sub)' }}>
                          <span style={{ fontWeight: 600 }}>{rv.reviewer}</span>
                          <span>({rv.role})</span>
                          <span className={`badge ${rv.status === 'Approved' ? 'badge-green' : rv.status === 'Rejected' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 8 }}>{rv.status}</span>
                          <span>Rating: {rv.rating}/5</span>
                        </div>
                      ))}
                      <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>Status: {r.status}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ═══ ADMIN ═══ */}
        {tab === 'admin' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div className="card-title"> Organization Performance — {reports.length} Reports</div>
              {reports.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--muted)', fontSize: 12 }}>No reports generated yet</div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, marginBottom: 16 }}>
                    {[
                      { label: 'Total Reports', value: reports.length, color: '#005172' },
                      { label: 'Approved', value: reports.filter(r => r.status === 'Approved').length, color: '#1A6B4A' },
                      { label: 'Pending Review', value: reports.filter(r => r.status === 'Submitted' || r.status === 'Manager Review' || r.status === 'Dept Head Review').length, color: '#EA580C' },
                      { label: 'Avg Score', value: reports.length ? Math.round(reports.reduce((s, r) => s + r.overallScore, 0) / reports.length) : 0, color: '#6366F1', suffix: '/100' },
                    ].map(k => (
                      <div key={k.label} className="stat-tile" style={{ borderTop: `3px solid ${k.color}`, textAlign: 'center' }}>
                        <div className="stat-icon"></div>
                        <div className="stat-val" style={{ color: k.color }}>{k.value}{k.suffix || ''}</div>
                        <div className="stat-lbl">{k.label}</div>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {reports.slice(0, 30).map(r => (
                      <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 10px', borderRadius: 6, background: 'var(--row-hover)', fontSize: 11 }}>
                        <div>
                          <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{r.empName}</span>
                          <span style={{ color: 'var(--text-sub)', marginLeft: 8 }}>{r.dept} · {r.period} report</span>
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <span style={{ fontWeight: 700, color: r.overallScore >= 70 ? '#1A6B4A' : r.overallScore >= 50 ? '#EA580C' : '#B83030' }}>{r.overallScore}/100</span>
                          <span className={`badge ${r.status === 'Approved' ? 'badge-green' : r.status === 'Rejected' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 8 }}>{r.status}</span>
                          <button className="btn-sm" onClick={() => setViewReport(r)}>View</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ═══ DAILY ENTRY FORM ═══ */}
      {showForm === 'entry' && (
        <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setShowForm(null)}>
          <div className="form-window" style={{ width: 600 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> New Work Entry</div>
              <button className="form-close" onClick={() => setShowForm(null)}></button>
            </div>
            <form className="form-body" onSubmit={e => { e.preventDefault(); submitEntry(); }}>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Task Title *</label><input className="form-input" value={form.taskTitle} onChange={e => setForm(f => ({ ...f, taskTitle: e.target.value }))} required /></div>
                <div className="form-group"><label className="form-label">Project Name</label><input className="form-input" value={form.projectName} onChange={e => setForm(f => ({ ...f, projectName: e.target.value }))} /></div>
              </div>
              <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={3} value={form.taskDescription} onChange={e => setForm(f => ({ ...f, taskDescription: e.target.value }))} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Start Date *</label><input type="date" className="form-input" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} required /></div>
                <div className="form-group"><label className="form-label">Due Date *</label><input type="date" className="form-input" value={form.dueDate} onChange={e => setForm(f => ({ ...f, dueDate: e.target.value }))} required /></div>
                <div className="form-group"><label className="form-label">Completion Date</label><input type="date" className="form-input" value={form.completionDate} onChange={e => setForm(f => ({ ...f, completionDate: e.target.value }))} /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Priority</label>
                  <select className="form-select" value={form.priority} onChange={e => setForm(f => ({ ...f, priority: e.target.value as any }))}>
                    <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Critical">Critical</option>
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Status</label>
                  <select className="form-select" value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value as any }))}>
                    <option value="Pending">Pending</option><option value="In Progress">In Progress</option><option value="Completed">Completed</option><option value="Delayed">Delayed</option>
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Progress %</label><input type="number" className="form-input" min={0} max={100} value={form.progress} onChange={e => setForm(f => ({ ...f, progress: Number(e.target.value) }))} /></div>
                <div className="form-group"><label className="form-label">Hours Worked</label><input type="number" className="form-input" min={0} step={0.5} value={form.hoursWorked} onChange={e => setForm(f => ({ ...f, hoursWorked: Number(e.target.value) }))} /></div>
              </div>
              <div className="form-group"><label className="form-label">Comments</label><textarea className="form-input" rows={2} value={form.comments} onChange={e => setForm(f => ({ ...f, comments: e.target.value }))} /></div>
              <FileUpload files={files} setFiles={setFiles} color="#005172" />
              <div className="form-actions"><button type="button" className="btn-cancel" onClick={() => setShowForm(null)}>Cancel</button><button type="submit" className="btn-submit">Save Entry</button></div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ PROJECT UPDATE FORM ═══ */}
      {showForm === 'update' && (
        <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setShowForm(null)}>
          <div className="form-window" style={{ width: 560 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> New Project Update</div>
              <button className="form-close" onClick={() => setShowForm(null)}></button>
            </div>
            <form className="form-body" onSubmit={e => { e.preventDefault(); submitUpdate(); }}>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Project Name *</label><input className="form-input" value={puForm.projectName} onChange={e => setPuForm(f => ({ ...f, projectName: e.target.value }))} required /></div>
                <div className="form-group"><label className="form-label">Milestone</label><input className="form-input" value={puForm.milestone} onChange={e => setPuForm(f => ({ ...f, milestone: e.target.value }))} /></div>
                <div className="form-group"><label className="form-label">Progress %</label><input type="number" className="form-input" min={0} max={100} value={puForm.progress} onChange={e => setPuForm(f => ({ ...f, progress: Number(e.target.value) }))} /></div>
              </div>
              <div className="form-group"><label className="form-label">Achievements</label><textarea className="form-input" rows={2} value={puForm.achievements} onChange={e => setPuForm(f => ({ ...f, achievements: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Issues/Risks</label><textarea className="form-input" rows={2} value={puForm.issues} onChange={e => setPuForm(f => ({ ...f, issues: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Next Action Plan</label><textarea className="form-input" rows={2} value={puForm.nextPlan} onChange={e => setPuForm(f => ({ ...f, nextPlan: e.target.value }))} /></div>
              <div className="form-actions"><button type="button" className="btn-cancel" onClick={() => setShowForm(null)}>Cancel</button><button type="submit" className="btn-submit">Save Update</button></div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ VIEW REPORT MODAL ═══ */}
      {viewReport && (
        <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setViewReport(null)}>
          <div className="form-window" style={{ width: 720, maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> Work Performance Report</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn-sm" onClick={() => printReport(viewReport)}>Print</button>
                <button className="btn-sm" onClick={() => exportExcel(viewReport)}>CSV</button>
                {viewReport.status === 'Draft' && <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => submitReport(viewReport.id)}>Submit</button>}
                <button className="form-close" onClick={() => setViewReport(null)}></button>
              </div>
            </div>
            <div className="form-body">
              <div style={{ textAlign: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#005172' }}>Work Performance Report</div>
                <div style={{ fontSize: 11, color: 'var(--text-sub)', textTransform: 'capitalize' }}>{viewReport.period} Report · {viewReport.periodStart} to {viewReport.periodEnd}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: 12, marginBottom: 16 }}>
                <DetailRow label="Employee" value={viewReport.empName} />
                <DetailRow label="Employee ID" value={viewReport.empId} />
                <DetailRow label="Department" value={viewReport.dept} />
                <DetailRow label="Designation" value={viewReport.designation} />
              </div>

              <div style={{ background: 'var(--row-hover)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#005172', marginBottom: 6 }}> Executive Summary</div>
                <div style={{ fontSize: 11, lineHeight: 1.6, color: 'var(--text-main)' }}>{viewReport.aiSummary}</div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 16 }}>
                {[
                  { label: 'Completion', value: `${viewReport.completionRate}%`, color: '#1A6B4A' },
                  { label: 'Productivity', value: viewReport.productivityScore.toString(), color: '#EA580C' },
                  { label: 'Total Hours', value: `${viewReport.totalHours}h`, color: '#005172' },
                  { label: 'Overall Score', value: viewReport.overallScore.toString(), color: '#6366F1' },
                ].map(k => (
                  <div key={k.label} style={{ textAlign: 'center', padding: 12, background: 'var(--row-hover)', borderRadius: 8 }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: k.color }}>{k.value}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{k.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ marginBottom: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 12, color: '#005172', marginBottom: 6 }}>Task Summary</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11 }}>
                  <div style={{ padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 4 }}>Total Tasks: <strong>{viewReport.totalTasks}</strong></div>
                  <div style={{ padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 4 }}>Completed: <strong style={{ color: '#1A6B4A' }}>{viewReport.completedTasks}</strong></div>
                  <div style={{ padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 4 }}>Pending: <strong style={{ color: '#EA580C' }}>{viewReport.pendingTasks}</strong></div>
                  <div style={{ padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 4 }}>Delayed: <strong style={{ color: '#B83030' }}>{viewReport.delayedTasks}</strong></div>
                </div>
              </div>

              {viewReport.reviews.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: '#005172', marginBottom: 6 }}>Reviews</div>
                  {viewReport.reviews.map((rv, i) => (
                    <div key={i} style={{ padding: 8, background: 'var(--row-hover)', borderRadius: 6, marginBottom: 6, fontSize: 11 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 4 }}>
                        <strong>{rv.reviewer}</strong>
                        <span style={{ color: 'var(--text-sub)' }}>({rv.role})</span>
                        <span className={`badge ${rv.status === 'Approved' ? 'badge-green' : rv.status === 'Rejected' ? 'badge-red' : 'badge-gold'}`} style={{ fontSize: 8 }}>{rv.status}</span>
                        <span style={{ color: 'var(--text-sub)' }}>Rating: {rv.rating}/5</span>
                      </div>
                      <div style={{ color: 'var(--text-sub)' }}>{rv.comments}</div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 10, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                Report generated on {viewReport.createdAt} · Work Report Management System
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', padding: '3px 0', fontSize: 12 }}>
      <div style={{ width: 120, fontWeight: 600, color: 'var(--text-sub)', flexShrink: 0 }}>{label}</div>
      <div style={{ flex: 1, color: 'var(--text-main)' }}>{value}</div>
    </div>
  );
}

function ApprovalCard({ report, currentUser, isHR, onReview, onPrint }:
  { report: WorkReport; currentUser: any; isHR: boolean; onReview: (id: string, action: 'Approved' | 'Rejected' | 'Revision', role: 'Manager' | 'Dept Head', comments: string, rating: number) => void; onPrint: (r: WorkReport) => void }) {
  const [comments, setComments] = useState('');
  const [rating, setRating] = useState(3);
  const role: 'Manager' | 'Dept Head' = report.status === 'Dept Head Review' ? 'Dept Head' : 'Manager';

  return (
    <div style={{ padding: 12, borderRadius: 8, background: 'var(--row-hover)', border: '1px solid var(--border)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-main)' }}>{report.empName} — {report.period} Report</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{report.periodStart} to {report.periodEnd} · Score: {report.overallScore}/100</div>
        </div>
        <button className="btn-sm" onClick={() => onPrint(report)}>View Report</button>
      </div>
      <div style={{ fontSize: 11, lineHeight: 1.5, marginBottom: 8, color: 'var(--text-sub)', background: 'var(--card)', padding: 8, borderRadius: 6 }}>
        {report.aiSummary.slice(0, 200)}...
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <label style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-sub)' }}>Comments</label>
          <textarea className="form-input" rows={2} value={comments} onChange={e => setComments(e.target.value)} style={{ fontSize: 11 }} />
        </div>
        <div>
          <label style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-sub)' }}>Rating /5</label>
          <select className="form-select" value={rating} onChange={e => setRating(Number(e.target.value))} style={{ fontSize: 11 }}>
            {[1,2,3,4,5].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff' }} onClick={() => onReview(report.id, 'Approved', role, comments, rating)}>Approve</button>
        <button className="btn-sm" style={{ background: '#EA580C', color: '#fff' }} onClick={() => onReview(report.id, 'Revision', role, comments, rating)}>Revise</button>
        <button className="btn-sm" style={{ background: '#B83030', color: '#fff' }} onClick={() => onReview(report.id, 'Rejected', role, comments, rating)}>Reject</button>
      </div>
    </div>
  );
}
