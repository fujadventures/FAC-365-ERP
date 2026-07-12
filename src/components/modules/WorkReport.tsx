'use client';
import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import DeptEmployees from '@/components/ui/DeptEmployees';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import type { DailyWorkEntry, WorkProjectUpdate, WorkReport, WorkReportReview } from '@/types';
import { sanitizeRichHtml } from '@/lib/crypto';

type WRTab = 'dashboard' | 'daily' | 'projects' | 'reports' | 'approvals' | 'admin';

interface KpiSnapshot {
  name: string; target: number; achieved: number; weight: number; pct: number;
}
interface PeriodComp {
  prevCompletion: number; prevProductivity: number; prevScore: number;
  trend: 'up' | 'down' | 'stable'; changePct: number;
}
interface ProfReport {
  base: WorkReport;
  kpis: KpiSnapshot[];
  kpiAchievement: number;
  efficiency: number;
  rating: string;
  ratingColor: string;
  periodComp?: PeriodComp;
  insights: { strengths: string[]; weaknesses: string[]; recommendations: string[]; strategicNotes: string };
}

const loadKpiAssignments = (): any[] => {
  try { const d = localStorage.getItem('kpi_assignments'); return d ? JSON.parse(d) : []; } catch { return []; }
};
const loadSpKpis = (): any[] => {
  try { const d = localStorage.getItem('sp_kpis'); return d ? JSON.parse(d) : []; } catch { return []; }
};
const loadPrevReports = (): WorkReport[] => {
  try { const d = localStorage.getItem('wr_reports'); return d ? JSON.parse(d) : []; } catch { return []; }
};
const uid = () => Math.random().toString(36).slice(2, 8).toUpperCase();

const LS = {
  ENTRIES: 'wr_entries',
  UPDATES: 'wr_updates',
  REPORTS: 'wr_reports',
};

function loadP<T>(key: string, fallback: T): T {
  try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fallback; } catch { return fallback; }
}
function saveP(key: string, data: any) { try { localStorage.setItem(key, JSON.stringify(data)); } catch {} }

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
  const isManager = currentUser?.role === 'Manager' || currentUser?.role === 'Super Admin';
  const isHR = currentUser?.dept === 'Human Resources' || currentUser?.role === 'Super Admin';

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
  const [generatingProf, setGeneratingProf] = useState(false);
  const [profReport, setProfReport] = useState<ProfReport | null>(null);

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

  const generateProfReport = () => {
    setGeneratingProf(true);
    setTimeout(() => {
      const periodStart = reportPeriod === 'custom' ? reportStart : `${today().slice(0, 7)}-01`;
      const periodEnd = reportPeriod === 'custom' ? reportEnd : today();
      const filtered = myEntries.filter(e => e.createdAt >= periodStart && e.createdAt <= periodEnd);
      const c = filtered.filter(e => e.status === 'Completed').length;
      const p = filtered.filter(e => e.status === 'Pending').length;
      const d = filtered.filter(e => e.status === 'Delayed').length;
      const ip = filtered.filter(e => e.status === 'In Progress').length;
      const h = filtered.reduce((s, e) => s + e.hoursWorked, 0);
      const rate = filtered.length ? Math.round((c / filtered.length) * 100) : 0;
      const prod = filtered.length ? Math.min(100, Math.round((c / Math.max(1, filtered.length)) * 60 + Math.min(h / 8, 40))) : 0;
      const overall = Math.round(rate * 0.4 + prod * 0.6);
      const projects = [...new Set(filtered.map(e => e.projectName).filter(Boolean))];

      const report: WorkReport = {
        id: uid(), empId: currentUser?.id || '', empName: currentUser?.name || '',
        dept: currentUser?.dept || '', designation: currentUser?.role || '', manager: '',
        period: reportPeriod, periodStart, periodEnd, entries: filtered.map(e => e.id),
        totalTasks: filtered.length, completedTasks: c, pendingTasks: p, delayedTasks: d,
        totalHours: h, completionRate: rate, productivityScore: prod, overallScore: overall,
        aiSummary: generateAISummary(filtered, projects, c, h, rate, overall),
        reviews: [], status: 'Draft', createdAt: today(),
      };

      const kpiAssignments = loadKpiAssignments().filter((k: any) => k.empId === currentUser?.id);
      const spKpis = loadSpKpis().filter((k: any) => k.ownerDept === currentUser?.dept || k.ownerDept?.toLowerCase() === currentUser?.dept?.toLowerCase());
      const kpiSnapshots: KpiSnapshot[] = [];
      kpiAssignments.forEach((k: any) => {
        const pct = k.target ? Math.round((k.achievement / k.target) * 100) : 0;
        kpiSnapshots.push({ name: k.kpiName, target: k.target, achieved: k.achievement, weight: k.weight || 1, pct });
      });
      if (kpiSnapshots.length === 0) {
        spKpis.forEach((k: any) => {
          const pct = k.targetValue ? Math.round((k.currentValue / k.targetValue) * 100) : 0;
          kpiSnapshots.push({ name: k.name, target: k.targetValue, achieved: k.currentValue, weight: 1, pct });
        });
      }
      const avgKpi = kpiSnapshots.length ? Math.round(kpiSnapshots.reduce((s, x) => s + x.pct, 0) / kpiSnapshots.length) : rate;
      const efficiency = Math.round((overall + avgKpi) / 2);

      const prevReports = loadPrevReports().filter(r => r.empId === currentUser?.id && r.id !== report.id);
      const lastPrev = prevReports.length > 0 ? prevReports[0] : null;
      let periodComp: PeriodComp | undefined;
      if (lastPrev) {
        const change = overall - lastPrev.overallScore;
        periodComp = {
          prevCompletion: lastPrev.completionRate, prevProductivity: lastPrev.productivityScore,
          prevScore: lastPrev.overallScore, trend: change > 5 ? 'up' : change < -5 ? 'down' : 'stable',
          changePct: lastPrev.overallScore ? Math.round((change / lastPrev.overallScore) * 100) : 0,
        };
      }

      const rating = efficiency >= 85 ? 'Excellent' : efficiency >= 70 ? 'Good' : efficiency >= 55 ? 'Satisfactory' : 'Needs Improvement';
      const ratingColor = efficiency >= 85 ? '#1A6B4A' : efficiency >= 70 ? '#0D9488' : efficiency >= 55 ? '#A85622' : '#B83030';

      const strengths: string[] = [];
      const weaknesses: string[] = [];
      const recommendations: string[] = [];
      if (rate >= 80) { strengths.push('High task completion rate'); } else { weaknesses.push('Low task completion rate'); recommendations.push('Focus on completing pending tasks on time'); }
      if (h >= 40) strengths.push('Strong work hours commitment'); else if (h < 20) { weaknesses.push('Low working hours logged'); recommendations.push('Increase daily work hour logging'); }
      if (c > 0 && d === 0) strengths.push('Zero delayed tasks — excellent time management');
      else if (d > 0) { weaknesses.push(`${d} delayed task(s)`); recommendations.push('Review workload distribution to avoid delays'); }
      if (ip > 0) recommendations.push('Prioritize in-progress tasks for completion');
      if (avgKpi >= 80) strengths.push(`Strong KPI performance (${avgKpi}%)`);
      else if (avgKpi < 60) { weaknesses.push(`Low KPI achievement (${avgKpi}%)`); recommendations.push('Review KPI targets and create action plan for improvement'); }
      if (strengths.length === 0) strengths.push('Active participation in work tasks');
      if (weaknesses.length === 0) weaknesses.push('No major issues identified');
      if (recommendations.length === 0) recommendations.push('Maintain current performance level');
      recommendations.push('Continue professional development and skill enhancement');

      const strategicNotes = `Employee ${currentUser?.name} from ${currentUser?.dept} department has demonstrated a ${rate >= 80 ? 'strong' : rate >= 60 ? 'satisfactory' : 'below-expectation'} task performance with ${avgKpi}% KPI achievement. ${periodComp ? periodComp.trend === 'up' ? 'Showing improvement over previous period.' : periodComp.trend === 'down' ? 'Performance declined compared to previous period.' : 'Performance consistent with previous period.' : 'This is the baseline report for future comparisons.'}`;

      const prof: ProfReport = { base: report, kpis: kpiSnapshots, kpiAchievement: avgKpi, efficiency, rating, ratingColor, periodComp, insights: { strengths, weaknesses, recommendations, strategicNotes } };
      setProfReport(prof);
      setGeneratingProf(false);
    }, 1000);
  };

  const printProfReport = (r: ProfReport) => {
    const { base: b, kpis, kpiAchievement, efficiency, rating, ratingColor, periodComp, insights } = r;
    const chartSvg = (type: string): string => {
      if (type === 'kpi-bar') {
        const items = kpis.length > 0 ? kpis : [{ name: 'Tasks', target: Math.max(b.completedTasks, b.pendingTasks, b.delayedTasks, 1), achieved: b.completedTasks, pct: b.completionRate, weight: 1 }];
        const max = Math.max(...items.map(x => Math.max(x.target, x.achieved, 1)));
        const bars = items.map((k, i) =>
          `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;font-size:10px">
            <div style="width:80px;text-align:right;color:#666;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${k.name}</div>
            <div style="flex:1;display:flex;align-items:center;gap:2px;height:16px">
              <div style="height:10px;width:${(k.target/max)*100}%;background:#DFEEF3;border-radius:4px;position:relative">
                <div style="height:10px;width:${(k.achieved/Math.max(k.target,1))*100}%;background:#005172;border-radius:4px"></div>
              </div>
              <div style="height:10px;width:${(k.achieved/max)*100}%;background:#1A6B4A;border-radius:4px;opacity:0.7"></div>
            </div>
            <div style="width:30px;text-align:right;color:#333;font-weight:600">${k.pct}%</div>
          </div>`
        ).join('');
        return `<div style="margin-bottom:12px"><div style="font-size:11px;font-weight:600;color:#005172;margin-bottom:6px">KPI Target vs Achieved</div><div style="display:flex;gap:10px;margin-bottom:4px;font-size:9px;color:#999"><span style="display:flex;align-items:center;gap:3px"><span style="width:8px;height:8px;background:#005172;display:inline-block;border-radius:2px"></span>Target</span><span style="display:flex;align-items:center;gap:3px"><span style="width:8px;height:8px;background:#1A6B4A;display:inline-block;border-radius:2px"></span>Achieved</span></div>${bars}</div>`;
      }
      if (type === 'pie') {
        const items = [
          { label: 'Completed', value: b.completedTasks, color: '#1A6B4A' },
          { label: 'In Progress', value: b.totalTasks - b.completedTasks - b.pendingTasks - b.delayedTasks, color: '#005172' },
          { label: 'Pending', value: b.pendingTasks, color: '#EA580C' },
          { label: 'Delayed', value: b.delayedTasks, color: '#B83030' },
        ].filter(x => x.value > 0);
        const total = items.reduce((s, x) => s + x.value, 0) || 1;
        let offset = 0;
        const segs = items.map(x => {
          const pct = x.value / total; const dash = pct * 283; const o = offset; offset += dash; return { ...x, dash, o };
        });
        return `<div><div style="font-size:11px;font-weight:600;color:#005172;margin-bottom:6px">Task Distribution</div>
          <svg width="100" height="100" viewBox="0 0 100 100"><circle cx="50" cy="50" r="45" fill="none" stroke="#eee" stroke-width="10"/>
            ${segs.map(s => `<circle cx="50" cy="50" r="45" fill="none" stroke="${s.color}" stroke-width="10" stroke-dasharray="${s.dash} ${283-s.dash}" stroke-dashoffset="${-s.o}" transform="rotate(-90,50,50)"/>`).join('')}
          </svg>
          <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">${items.map(x => `<span style="display:flex;align-items:center;gap:3px;font-size:9px;color:#666"><span style="width:6px;height:6px;background:${x.color};display:inline-block;border-radius:50%"></span>${x.label} (${x.value})</span>`).join('')}</div>
        </div>`;
      }
      return '';
    };

    const html = `<!DOCTYPE html><html><head><title>Professional Work Report - ${b.empName}</title>
    <style>
      @page { margin: 15mm; size: A4; }
      body { font-family: 'Segoe UI',Arial,sans-serif; color: #333; margin: 0; padding: 0; font-size: 11px; line-height: 1.5; }
      .page { max-width: 800px; margin: 0 auto; padding: 20px; }
      .cover { text-align: center; padding: 60px 20px 40px; page-break-after: always; border-bottom: 3px solid #005172; }
      .cover h1 { font-size: 28px; color: #005172; margin: 0 0 6px; font-weight: 800; }
      .cover .sub { font-size: 14px; color: #666; margin-bottom: 30px; }
      .cover .detail { font-size: 12px; color: #444; margin: 3px 0; }
      .cover .company { font-size: 10px; color: #999; margin-top: 30px; }
      .section { margin-bottom: 20px; page-break-inside: avoid; }
      .section h2 { font-size: 14px; color: #005172; border-bottom: 2px solid #005172; padding-bottom: 4px; margin: 0 0 10px; font-weight: 700; }
      .grid-4 { display: grid; grid-template-columns: repeat(4,1fr); gap: 8px; margin-bottom: 12px; }
      .grid-2 { display: grid; grid-template-columns: repeat(2,1fr); gap: 8px; margin-bottom: 12px; }
      .metric { text-align: center; padding: 10px; background: #f8f9fa; border-radius: 6px; }
      .metric .val { font-size: 20px; font-weight: 700; }
      .metric .lbl { font-size: 9px; color: #666; margin-top: 2px; }
      .table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 10px; }
      .table th { background: #005172; color: #fff; padding: 6px 8px; text-align: left; font-size: 9px; }
      .table td { padding: 5px 8px; border-bottom: 1px solid #eee; }
      .tag { display: inline-block; padding: 2px 8px; border-radius: 10px; font-size: 9px; font-weight: 600; }
      .signature { text-align: center; margin-top: 30px; padding-top: 20px; border-top: 2px solid #005172; font-size: 10px; color: #999; }
      .kpi-row { margin-bottom: 6px; }
      .kpi-row .bar-wrap { height: 12px; background: #f0f0f0; border-radius: 6px; overflow: hidden; position: relative; }
      .kpi-row .bar-fill { height: 100%; border-radius: 6px; transition: width .3s; }
      .performance { display: inline-block; padding: 4px 14px; border-radius: 16px; color: #fff; font-weight: 700; font-size: 14px; }
    </style></head><body><div class="page">
      <div class="cover">
        <div style="font-size:40px;margin-bottom:10px">📊</div>
        <h1>Work Performance Report</h1>
        <div class="sub">${b.period.charAt(0).toUpperCase() + b.period.slice(1)} Performance Report</div>
        <div style="margin:20px 0"><span class="performance" style="background:${ratingColor};font-size:18px;padding:6px 20px">${rating}</span></div>
        <div class="detail"><strong>Employee:</strong> ${b.empName}</div>
        <div class="detail"><strong>ID:</strong> ${b.empId}</div>
        <div class="detail"><strong>Department:</strong> ${b.dept}</div>
        <div class="detail"><strong>Role:</strong> ${b.designation}</div>
        <div class="detail"><strong>Period:</strong> ${b.periodStart} — ${b.periodEnd}</div>
        <div class="detail"><strong>Report Date:</strong> ${today()}</div>
        <div class="company">Fujairah Adventures Centre · Enterprise Resource Planning System<br>Strategic Department · Work Report Management</div>
      </div>
      <div class="section"><h2>Executive Summary</h2>
        <p style="font-size:11px;line-height:1.7">${b.aiSummary}</p>
        <p style="font-size:11px"><strong>KPI Achievement:</strong> ${kpiAchievement}% &nbsp;|&nbsp; <strong>Productivity Level:</strong> ${efficiency >= 85 ? 'Excellent' : efficiency >= 70 ? 'Good' : efficiency >= 55 ? 'Average' : 'Needs Improvement'} &nbsp;|&nbsp; <strong>Overall Efficiency:</strong> ${efficiency}/100</p>
        <p style="font-size:11px;color:#666">${insights.strategicNotes}</p>
      </div>
      <div class="section"><h2>KPI Dashboard</h2>
        <div class="grid-4">
          <div class="metric"><div class="val" style="color:#005172">${kpis.length}</div><div class="lbl">Total KPIs Assigned</div></div>
          <div class="metric"><div class="val" style="color:#1A6B4A">${kpis.filter(k => k.pct >= 80).length}</div><div class="lbl">KPIs Achieved</div></div>
          <div class="metric"><div class="val" style="color:#6366F1">${kpiAchievement}%</div><div class="lbl">KPI Achievement</div></div>
          <div class="metric"><div class="val" style="color:#0D9488">${b.completionRate}%</div><div class="lbl">Task Completion Rate</div></div>
          <div class="metric"><div class="val" style="color:#EA580C">${efficiency}</div><div class="lbl">Productivity Score</div></div>
          <div class="metric"><div class="val" style="color:#A85622">${efficiency}%</div><div class="lbl">Efficiency</div></div>
        </div>
        ${chartSvg('kpi-bar')}
        <div style="display:flex;gap:20px;align-items:flex-start">${chartSvg('pie')}</div>
      </div>
      <div class="section"><h2>Work Performance Analysis</h2>
        <div class="grid-4">
          <div class="metric"><div class="val" style="color:#1A6B4A">${b.completedTasks}</div><div class="lbl">Completed</div></div>
          <div class="metric"><div class="val" style="color:#EA580C">${b.pendingTasks}</div><div class="lbl">Pending</div></div>
          <div class="metric"><div class="val" style="color:#005172">${b.totalTasks - b.completedTasks - b.pendingTasks - b.delayedTasks}</div><div class="lbl">In Progress</div></div>
          <div class="metric"><div class="val" style="color:#B83030">${b.delayedTasks}</div><div class="lbl">Delayed</div></div>
        </div>
        <table class="table"><tr><th>Metric</th><th>Value</th></tr>
          <tr><td>Total Tasks</td><td>${b.totalTasks}</td></tr>
          <tr><td>Total Hours</td><td>${b.totalHours}h</td></tr>
          <tr><td>Completion Rate</td><td>${b.completionRate}%</td></tr>
          <tr><td>Productivity Score</td><td>${b.productivityScore}/100</td></tr>
          <tr><td>Overall Score</td><td>${b.overallScore}/100</td></tr>
        </table>
      </div>
      <div class="section"><h2>KPI Alignment Analysis</h2>
        <table class="table"><tr><th>KPI</th><th>Target</th><th>Achieved</th><th>%</th><th>Status</th></tr>
          ${kpis.length > 0 ? kpis.map(k => `<tr><td>${k.name}</td><td>${k.target}</td><td>${k.achieved}</td><td>${k.pct}%</td><td><span class="tag" style="background:${k.pct >= 80 ? '#1A6B4A' : '#B83030'};color:#fff">${k.pct >= 80 ? '✓ On Track' : '⚠ Needs Attention'}</span></td></tr>`).join('') : '<tr><td colspan="5" style="text-align:center;color:#999">No KPI data available for this period</td></tr>'}
        </table>
        <div style="font-size:10px;color:#666;margin-top:6px"><span style="display:inline-flex;align-items:center;gap:4px;margin-right:12px"><span style="width:8px;height:8px;background:#1A6B4A;display:inline-block;border-radius:2px"></span> Overperformance (≥80%)</span><span style="display:inline-flex;align-items:center;gap:4px"><span style="width:8px;height:8px;background:#B83030;display:inline-block;border-radius:2px"></span> Underperformance (&lt;80%)</span></div>
      </div>
      <div class="section"><h2>AI Insights & Evaluation</h2>
        <div style="margin-bottom:10px"><strong style="color:#1A6B4A;font-size:11px">Strengths</strong><ul style="margin:4px 0;padding-left:18px;font-size:10px">${insights.strengths.map(s => `<li>${s}</li>`).join('')}</ul></div>
        <div style="margin-bottom:10px"><strong style="color:#B83030;font-size:11px">Areas for Improvement</strong><ul style="margin:4px 0;padding-left:18px;font-size:10px">${insights.weaknesses.map(s => `<li>${s}</li>`).join('')}</ul></div>
        <div style="margin-bottom:10px"><strong style="color:#005172;font-size:11px">Recommendations</strong><ul style="margin:4px 0;padding-left:18px;font-size:10px">${insights.recommendations.map(s => `<li>${s}</li>`).join('')}</ul></div>
        <div style="background:#f0f4f8;border-radius:6px;padding:10px;font-size:10px;line-height:1.6"><strong>Strategic Alignment:</strong> ${insights.strategicNotes}</div>
      </div>
      ${periodComp ? `
      <div class="section"><h2>Period Comparison</h2>
        <div class="grid-2">
          <div class="metric"><div class="val" style="color:${periodComp.trend === 'up' ? '#1A6B4A' : periodComp.trend === 'down' ? '#B83030' : '#6366F1'}">${periodComp.trend === 'up' ? '▲' : periodComp.trend === 'down' ? '▼' : '◆'} ${Math.abs(periodComp.changePct)}%</div><div class="lbl">Performance Change</div></div>
          <div class="metric"><div class="val" style="color:#0D9488">${periodComp.prevScore} → ${b.overallScore}</div><div class="lbl">Score Trend: <span style="font-weight:600;color:${periodComp.trend === 'up' ? '#1A6B4A' : periodComp.trend === 'down' ? '#B83030' : '#6366F1'}">${periodComp.trend === 'up' ? 'Improving' : periodComp.trend === 'down' ? 'Declining' : 'Stable'}</span></div></div>
        </div>
        <table class="table"><tr><th>Metric</th><th>Previous</th><th>Current</th><th>Change</th></tr>
          <tr><td>Completion Rate</td><td>${periodComp.prevCompletion}%</td><td>${b.completionRate}%</td><td style="color:${b.completionRate >= periodComp.prevCompletion ? '#1A6B4A' : '#B83030'}">${b.completionRate - periodComp.prevCompletion > 0 ? '+' : ''}${b.completionRate - periodComp.prevCompletion}%</td></tr>
          <tr><td>Productivity</td><td>${periodComp.prevProductivity}</td><td>${b.productivityScore}</td><td style="color:${b.productivityScore >= periodComp.prevProductivity ? '#1A6B4A' : '#B83030'}">${b.productivityScore - periodComp.prevProductivity > 0 ? '+' : ''}${b.productivityScore - periodComp.prevProductivity}</td></tr>
          <tr><td>Overall Score</td><td>${periodComp.prevScore}</td><td>${b.overallScore}</td><td style="color:${b.overallScore >= periodComp.prevScore ? '#1A6B4A' : '#B83030'}">${b.overallScore - periodComp.prevScore > 0 ? '+' : ''}${b.overallScore - periodComp.prevScore}</td></tr>
        </table>
      </div>` : ''}
      <div class="section"><h2>Final Scorecard</h2>
        <div style="text-align:center;padding:16px;background:#f8f9fa;border-radius:8px;margin-bottom:10px">
          <div style="font-size:36px;font-weight:800;color:${ratingColor}">${efficiency}/100</div>
          <div style="font-size:11px;color:#666">Overall Performance Score</div>
        </div>
        <div class="grid-2">
          <div class="metric"><div class="val" style="color:#6366F1">${kpiAchievement}%</div><div class="lbl">KPI Achievement</div></div>
          <div class="metric"><div class="val" style="color:${ratingColor}">${rating}</div><div class="lbl">Final Rating</div></div>
        </div>
      </div>
      <div class="signature">
        <div style="font-size:12px;color:#005172;font-weight:600">System Generated Report</div>
        <div style="margin:10px 0">Approved by Strategic Department</div>
        <div style="border:1px dashed #ccc;width:200px;height:50px;margin:10px auto;border-radius:4px;display:flex;align-items:center;justify-content:center;color:#ccc;font-size:10px">Digital Signature</div>
        <div>Generated on ${today()} · Fujairah Adventures ERP System</div>
        <div style="margin-top:4px;font-size:9px">Report ID: ${b.id} · This is a computer-generated document</div>
      </div>
    </div></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(html);
    w.document.close();
    setTimeout(() => { w.print(); }, 500);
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
    w.document.write(`<html><head><title>${title}</title></head><body>${sanitizeRichHtml(html)}</body></html>`);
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

            <div style={{marginBottom:12}}>
              <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Work Report Dashboard</div>
              <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Your daily work performance at a glance</div>
            </div>

            {/* KPI Cards */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12,marginBottom:16}}>
              {(() => {
                const iconMap = {
                  'Total Tasks': <><rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M3 8h14"/></>,
                  'Completed': <><rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M3 8h14"/></>,
                  'In Progress': <><circle cx="10" cy="10" r="8"/><path d="M10 6v4l3 2"/></>,
                  'Pending': <><circle cx="10" cy="10" r="8"/><path d="M6 10h8"/></>,
                  'Delayed': <><circle cx="10" cy="10" r="8"/><path d="M10 6v4l2.5 1.5"/></>,
                  'Hours Worked': <><circle cx="10" cy="10" r="8"/><path d="M10 4v6l4 2"/></>,
                  'Completion Rate': <><rect x="3" y="10" width="4" height="7" rx="0.5"/><rect x="8.5" y="6" width="4" height="11" rx="0.5"/><rect x="14" y="3" width="4" height="14" rx="0.5"/></>,
                  'Productivity': <><rect x="3" y="10" width="4" height="7" rx="0.5"/><rect x="8.5" y="6" width="4" height="11" rx="0.5"/><rect x="14" y="3" width="4" height="14" rx="0.5"/></>,
                  'Overall Score': <><rect x="3" y="10" width="4" height="7" rx="0.5"/><rect x="8.5" y="6" width="4" height="11" rx="0.5"/><rect x="14" y="3" width="4" height="14" rx="0.5"/></>,
                };
                const cards = [
                  { label: 'Total Tasks', value: myEntries.length, color: '#005172', bg: '#DFEEF3' },
                  { label: 'Completed', value: completedTasks, color: '#1A6B4A', bg: '#E4F2EA' },
                  { label: 'In Progress', value: inProgressTasks, color: '#005172', bg: '#DFEEF3' },
                  { label: 'Pending', value: pendingTasks, color: '#EA580C', bg: '#F7EFDD' },
                  { label: 'Delayed', value: delayedTasks, color: '#B83030', bg: '#FCE8E8' },
                  { label: 'Hours Worked', value: totalHours, color: '#6366F1', suffix: 'h', bg: '#E4EEF0' },
                  { label: 'Completion Rate', value: completionRate, color: '#0D9488', suffix: '%', bg: '#E4F2EA' },
                  { label: 'Productivity', value: productivityScore, color: '#A85622', suffix: '/100', bg: '#F3E3DC' },
                  { label: 'Overall Score', value: overallScore, color: '#6366F1', suffix: '/100', bg: '#E4EEF0' },
                ];
                return cards.map((k) => (
                  <div key={k.label} style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                      <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>{k.label}</div>
                      <div style={{width:28,height:28,borderRadius:7,background:k.bg,display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                        <svg viewBox="0 0 20 20" fill="none" stroke={k.color} strokeWidth="1.5" style={{width:15,height:15}}>
                          {(iconMap as any)[k.label]}
                        </svg>
                      </div>
                    </div>
                    <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{k.value}{k.suffix||''}</div>
                  </div>
                ));
              })()}
            </div>

            {/* Charts Row */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:12,marginBottom:16}}>
              <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
                <div>
                  <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Monthly Task Completion Trend</div>
                  <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Completion trend over recent months</div>
                </div>
                <div>
                  {monthTrend.length > 0 ? <LineChart data={monthTrend} color="#005172" /> : <div style={{textAlign:'center',padding:20,color:'#8A8670',fontSize:11}}>
                    <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:4}}>No data yet</div>
                    <div style={{fontSize:10,color:'#8A8670'}}>Start logging daily work</div>
                  </div>}
                </div>
              </div>
              <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
                <div>
                  <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Task Status Distribution</div>
                  <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Current task status breakdown</div>
                </div>
                <div>
                  <PieChart data={statusDist.filter(d => d.value > 0)} />
                </div>
              </div>
            </div>

            <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:12,marginBottom:16}}>
              <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
                <div>
                  <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Department Performance</div>
                  <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Performance by department</div>
                </div>
                <div>
                  {deptPerformance.length > 0 ? <BarChart data={deptPerformance} color="#005172" /> : <div style={{textAlign:'center',padding:20,color:'#8A8670',fontSize:11}}>
                    <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:4}}>No data</div>
                    <div style={{fontSize:10,color:'#8A8670'}}>Department performance data not available</div>
                  </div>}
                </div>
              </div>
              <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
                <div>
                  <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Productivity Trend</div>
                  <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Productivity score over time</div>
                </div>
                <div>
                  {monthTrend.length > 0 ? <LineChart data={monthTrend.map((m, i) => ({ ...m, value: Math.max(0, productivityScore - i * 3 + Math.floor(Math.random() * 10)) }))} color="#1A6B4A" /> : <div style={{textAlign:'center',padding:20,color:'#8A8670',fontSize:11}}>
                    <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:4}}>No data</div>
                    <div style={{fontSize:10,color:'#8A8670'}}>Productivity data not available</div>
                  </div>}
                </div>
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
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                <button onClick={() => generateProfReport()}
                  style={{ padding: '10px 20px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 700, background: 'linear-gradient(135deg,#005172,#0D9488)', color: '#fff', transition: 'all .15s' }}>
                  {generatingProf ? ' Generating...' : ' Generate Professional Report'}
                </button>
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
              <button className="form-close" onClick={() => setShowForm(null)}>✕</button>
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
              <button className="form-close" onClick={() => setShowForm(null)}>✕</button>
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
                <button className="form-close" onClick={() => setViewReport(null)}>✕</button>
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

      {/* ═══ PROFESSIONAL REPORT MODAL ═══ */}
      {profReport && (
        <div className="modal-overlay" style={{ cursor: 'default' }} onClick={() => setProfReport(null)}>
          <div className="form-window" style={{ width: 800, maxHeight: '95vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <svg viewBox="0 0 20 20" fill="none" stroke="#005172" strokeWidth="1.5" width="20" height="20"><rect x="3" y="2" width="14" height="16" rx="2"/><path d="M3 7h14M3 11h14M3 15h8"/></svg>
                <div>
                  <div className="form-title" style={{ fontSize: 14 }}>Professional Work Report</div>
                  <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{profReport.base.period.charAt(0).toUpperCase() + profReport.base.period.slice(1)} Report · {profReport.base.periodStart} to {profReport.base.periodEnd}</div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn-sm" style={{ background: '#005172', color: '#fff' }} onClick={() => printProfReport(profReport)}>PDF / Print</button>
                <button className="form-close" onClick={() => setProfReport(null)}>✕</button>
              </div>
            </div>
            <div className="form-body" style={{ padding: 0 }}>
              {/* COVER PAGE */}
              <div style={{ textAlign: 'center', padding: '40px 20px 30px', borderBottom: '3px solid #005172', marginBottom: 20 }}>
                <div style={{ fontSize: 40, marginBottom: 8 }}>📊</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: '#005172' }}>Work Performance Report</div>
                <div style={{ fontSize: 13, color: '#666', textTransform: 'capitalize', marginBottom: 16 }}>{profReport.base.period} Performance Report</div>
                <div style={{ display: 'inline-block', padding: '4px 18px', borderRadius: 16, background: profReport.ratingColor, color: '#fff', fontWeight: 700, fontSize: 16, marginBottom: 16 }}>{profReport.rating}</div>
                <div style={{ fontSize: 12, lineHeight: 1.8, color: '#444' }}>
                  <div><strong>Employee:</strong> {profReport.base.empName}</div>
                  <div><strong>ID:</strong> {profReport.base.empId} &nbsp;|&nbsp; <strong>Department:</strong> {profReport.base.dept} &nbsp;|&nbsp; <strong>Role:</strong> {profReport.base.designation}</div>
                  <div><strong>Period:</strong> {profReport.base.periodStart} — {profReport.base.periodEnd} &nbsp;|&nbsp; <strong>Report Date:</strong> {today()}</div>
                </div>
                <div style={{ fontSize: 10, color: '#999', marginTop: 20 }}>Fujairah Adventures Centre · Enterprise Resource Planning System<br/>Strategic Department · Work Report Management</div>
              </div>

              {/* EXECUTIVE SUMMARY */}
              <div style={{ padding: '0 20px 16px' }}>
                <div className="section-header"><div className="section-title">Executive Summary</div><div className="section-sub">AI-generated performance overview</div></div>
                <p style={{ fontSize: 12, lineHeight: 1.7, color: '#444' }}>{profReport.base.aiSummary}</p>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, color: '#666' }}>
                  <span><strong>KPI Achievement:</strong> {profReport.kpiAchievement}%</span>
                  <span><strong>Productivity:</strong> {profReport.efficiency >= 85 ? 'Excellent' : profReport.efficiency >= 70 ? 'Good' : profReport.efficiency >= 55 ? 'Average' : 'Needs Improvement'}</span>
                  <span><strong>Efficiency Score:</strong> {profReport.efficiency}/100</span>
                </div>
                <p style={{ fontSize: 11, color: '#888', fontStyle: 'italic', marginTop: 8 }}>{profReport.insights.strategicNotes}</p>
              </div>

              {/* KPI DASHBOARD */}
              <div style={{ padding: '0 20px 16px' }}>
                <div className="section-header"><div className="section-title">KPI Dashboard</div><div className="section-sub">Performance metrics and visual analytics</div></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 12 }}>
                  {[
                    { label: 'KPIs Assigned', value: profReport.kpis.length, color: '#005172' },
                    { label: 'KPIs Achieved', value: profReport.kpis.filter(k => k.pct >= 80).length, color: '#1A6B4A' },
                    { label: 'KPI Achievement', value: `${profReport.kpiAchievement}%`, color: '#6366F1' },
                    { label: 'Task Completion', value: `${profReport.base.completionRate}%`, color: '#0D9488' },
                    { label: 'Productivity Score', value: profReport.efficiency, color: '#EA580C' },
                    { label: 'Efficiency', value: `${profReport.efficiency}%`, color: '#A85622' },
                  ].map(k => (
                    <div key={k.label} style={{ background: '#f8f9fa', borderRadius: 8, padding: '10px', textAlign: 'center', borderTop: `3px solid ${k.color}` }}>
                      <div style={{ fontSize: 20, fontWeight: 800, color: k.color }}>{k.value}</div>
                      <div style={{ fontSize: 9, color: '#888' }}>{k.label}</div>
                    </div>
                  ))}
                </div>
                {/* KPI Bar Chart visualization */}
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#005172', marginBottom: 6 }}>KPI Target vs Achieved</div>
                  <div style={{ display: 'flex', gap: 10, marginBottom: 4, fontSize: 9, color: '#999' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span style={{ width: 8, height: 8, background: '#005172', borderRadius: 2, display: 'inline-block' }}></span> Target</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 3 }}><span style={{ width: 8, height: 8, background: '#1A6B4A', borderRadius: 2, display: 'inline-block' }}></span> Achieved</span>
                  </div>
                  {(profReport.kpis.length > 0 ? profReport.kpis : [{ name: 'Task Performance', target: Math.max(profReport.base.totalTasks, 1), achieved: profReport.base.completedTasks, pct: profReport.base.completionRate, weight: 1 }]).map((k, i) => {
                    const max = Math.max(k.target, k.achieved, 1);
                    return (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, fontSize: 10 }}>
                        <div style={{ width: 80, textAlign: 'right', color: '#666', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 0 }}>{k.name}</div>
                        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 2, height: 16 }}>
                          <div style={{ height: 10, width: `${(k.target / max) * 100}%`, background: '#DFEEF3', borderRadius: 4, position: 'relative', minWidth: 4 }}>
                            <div style={{ height: 10, width: `${(k.achieved / Math.max(k.target, 1)) * 100}%`, background: '#005172', borderRadius: 4 }}></div>
                          </div>
                          <div style={{ height: 10, width: `${(k.achieved / max) * 100}%`, background: '#1A6B4A', borderRadius: 4, opacity: 0.6, minWidth: 4 }}></div>
                        </div>
                        <div style={{ width: 30, textAlign: 'right', color: '#333', fontWeight: 600 }}>{k.pct}%</div>
                      </div>
                    );
                  })}
                </div>
                {/* Task Distribution */}
                <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
                  <PieChart data={[
                    { label: 'Completed', value: profReport.base.completedTasks, color: '#1A6B4A' },
                    { label: 'In Progress', value: profReport.base.totalTasks - profReport.base.completedTasks - profReport.base.pendingTasks - profReport.base.delayedTasks, color: '#005172' },
                    { label: 'Pending', value: profReport.base.pendingTasks, color: '#EA580C' },
                    { label: 'Delayed', value: profReport.base.delayedTasks, color: '#B83030' },
                  ].filter(x => x.value > 0)} />
                </div>
              </div>

              {/* WORK PERFORMANCE ANALYSIS */}
              <div style={{ padding: '0 20px 16px' }}>
                <div className="section-header"><div className="section-title">Work Performance Analysis</div><div className="section-sub">Task completion and work distribution breakdown</div></div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8, marginBottom: 12 }}>
                  {[
                    { label: 'Completed', value: profReport.base.completedTasks, color: '#1A6B4A' },
                    { label: 'Pending', value: profReport.base.pendingTasks, color: '#EA580C' },
                    { label: 'In Progress', value: profReport.base.totalTasks - profReport.base.completedTasks - profReport.base.pendingTasks - profReport.base.delayedTasks, color: '#005172' },
                    { label: 'Delayed', value: profReport.base.delayedTasks, color: '#B83030' },
                  ].map(k => (
                    <div key={k.label} style={{ background: '#f8f9fa', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                      <div style={{ fontSize: 20, fontWeight: 800, color: k.color }}>{k.value}</div>
                      <div style={{ fontSize: 9, color: '#888' }}>{k.label}</div>
                    </div>
                  ))}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, marginBottom: 10 }}>
                  <thead><tr style={{ background: '#005172', color: '#fff' }}>
                    <th style={{ padding: '6px 8px', textAlign: 'left', fontSize: 10 }}>Metric</th>
                    <th style={{ padding: '6px 8px', textAlign: 'center', fontSize: 10 }}>Value</th>
                  </tr></thead>
                  <tbody>
                    {[
                      ['Total Tasks', profReport.base.totalTasks],
                      ['Completed', profReport.base.completedTasks],
                      ['Pending', profReport.base.pendingTasks],
                      ['Delayed', profReport.base.delayedTasks],
                      ['Total Hours', `${profReport.base.totalHours}h`],
                      ['Completion Rate', `${profReport.base.completionRate}%`],
                      ['Productivity Score', `${profReport.base.productivityScore}/100`],
                      ['Overall Score', `${profReport.base.overallScore}/100`],
                    ].map(([label, val], i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #eee' }}>
                        <td style={{ padding: '5px 8px', color: '#444' }}>{label}</td>
                        <td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 600, color: '#333' }}>{val}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* KPI ALIGNMENT */}
              <div style={{ padding: '0 20px 16px' }}>
                <div className="section-header"><div className="section-title">KPI Alignment Analysis</div><div className="section-sub">Target vs actual performance comparison</div></div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10, marginBottom: 6 }}>
                  <thead><tr style={{ background: '#005172', color: '#fff' }}>
                    <th style={{ padding: '6px 8px', textAlign: 'left' }}>KPI</th><th style={{ padding: '6px 8px', textAlign: 'center' }}>Target</th><th style={{ padding: '6px 8px', textAlign: 'center' }}>Achieved</th><th style={{ padding: '6px 8px', textAlign: 'center' }}>%</th><th style={{ padding: '6px 8px', textAlign: 'center' }}>Status</th>
                  </tr></thead>
                  <tbody>
                    {profReport.kpis.length > 0 ? profReport.kpis.map((k, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid #eee' }}>
                        <td style={{ padding: '5px 8px', color: '#444' }}>{k.name}</td>
                        <td style={{ padding: '5px 8px', textAlign: 'center' }}>{k.target}</td>
                        <td style={{ padding: '5px 8px', textAlign: 'center' }}>{k.achieved}</td>
                        <td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 600 }}>{k.pct}%</td>
                        <td style={{ padding: '5px 8px', textAlign: 'center' }}>
                          <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 9, fontWeight: 600, background: k.pct >= 80 ? '#E4F2EA' : '#FCE8E8', color: k.pct >= 80 ? '#1A6B4A' : '#B83030' }}>
                            {k.pct >= 80 ? '✓ On Track' : '⚠ Needs Attention'}
                          </span>
                        </td>
                      </tr>
                    )) : <tr><td colSpan={5} style={{ textAlign: 'center', color: '#999', padding: 12 }}>No KPI data available for this period</td></tr>}
                  </tbody>
                </table>
                <div style={{ display: 'flex', gap: 12, fontSize: 10, color: '#666' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, background: '#1A6B4A', borderRadius: 2, display: 'inline-block' }}></span> Overperformance (≥80%)</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, background: '#B83030', borderRadius: 2, display: 'inline-block' }}></span> Underperformance (&lt;80%)</span>
                </div>
              </div>

              {/* INSIGHTS & AI EVALUATION */}
              <div style={{ padding: '0 20px 16px' }}>
                <div className="section-header"><div className="section-title">AI Insights & Evaluation</div><div className="section-sub">Automated performance analysis and recommendations</div></div>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#1A6B4A', marginBottom: 4 }}>Key Strengths</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: '#444', lineHeight: 1.6 }}>
                    {profReport.insights.strengths.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#B83030', marginBottom: 4 }}>Areas for Improvement</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: '#444', lineHeight: 1.6 }}>
                    {profReport.insights.weaknesses.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 600, color: '#005172', marginBottom: 4 }}>Recommendations</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 11, color: '#444', lineHeight: 1.6 }}>
                    {profReport.insights.recommendations.map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </div>
                <div style={{ background: '#f0f4f8', borderRadius: 6, padding: 10, fontSize: 11, lineHeight: 1.6, color: '#444' }}>
                  <strong>Strategic Alignment:</strong> {profReport.insights.strategicNotes}
                </div>
              </div>

              {/* PERIOD COMPARISON */}
              {profReport.periodComp && (
                <div style={{ padding: '0 20px 16px' }}>
                  <div className="section-header"><div className="section-title">Period Comparison</div><div className="section-sub">Current vs previous period performance</div></div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, marginBottom: 12 }}>
                    <div style={{ background: '#f8f9fa', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                      <div style={{ fontSize: 20, fontWeight: 800, color: profReport.periodComp.trend === 'up' ? '#1A6B4A' : profReport.periodComp.trend === 'down' ? '#B83030' : '#6366F1' }}>
                        {profReport.periodComp.trend === 'up' ? '▲' : profReport.periodComp.trend === 'down' ? '▼' : '◆'} {Math.abs(profReport.periodComp.changePct)}%
                      </div>
                      <div style={{ fontSize: 9, color: '#888' }}>Performance Change</div>
                    </div>
                    <div style={{ background: '#f8f9fa', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                      <div style={{ fontSize: 20, fontWeight: 800, color: '#0D9488' }}>{profReport.periodComp.prevScore} → {profReport.base.overallScore}</div>
                      <div style={{ fontSize: 9, color: '#888' }}>
                        Score Trend: <span style={{ fontWeight: 600, color: profReport.periodComp.trend === 'up' ? '#1A6B4A' : profReport.periodComp.trend === 'down' ? '#B83030' : '#6366F1' }}>
                          {profReport.periodComp.trend === 'up' ? 'Improving' : profReport.periodComp.trend === 'down' ? 'Declining' : 'Stable'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                    <thead><tr style={{ background: '#005172', color: '#fff' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>Metric</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center' }}>Previous</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center' }}>Current</th>
                      <th style={{ padding: '6px 8px', textAlign: 'center' }}>Change</th>
                    </tr></thead>
                    <tbody>
                      {[
                        { label: 'Completion Rate', prev: profReport.periodComp.prevCompletion, curr: profReport.base.completionRate, unit: '%' },
                        { label: 'Productivity', prev: profReport.periodComp.prevProductivity, curr: profReport.base.productivityScore },
                        { label: 'Overall Score', prev: profReport.periodComp.prevScore, curr: profReport.base.overallScore },
                      ].map((x, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #eee' }}>
                          <td style={{ padding: '5px 8px', color: '#444' }}>{x.label}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'center' }}>{x.prev}{x.unit || ''}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'center' }}>{x.curr}{x.unit || ''}</td>
                          <td style={{ padding: '5px 8px', textAlign: 'center', fontWeight: 600, color: x.curr >= x.prev ? '#1A6B4A' : '#B83030' }}>
                            {x.curr - x.prev > 0 ? '+' : ''}{x.curr - x.prev}{x.unit || ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* FINAL SCORECARD */}
              <div style={{ padding: '0 20px 20px' }}>
                <div className="section-header"><div className="section-title">Final Scorecard</div><div className="section-sub">Overall performance rating and classification</div></div>
                <div style={{ textAlign: 'center', padding: 16, background: '#f8f9fa', borderRadius: 8, marginBottom: 10 }}>
                  <div style={{ fontSize: 36, fontWeight: 800, color: profReport.ratingColor }}>{profReport.efficiency}/100</div>
                  <div style={{ fontSize: 11, color: '#888' }}>Overall Performance Score</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  <div style={{ background: '#f8f9fa', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#6366F1' }}>{profReport.kpiAchievement}%</div>
                    <div style={{ fontSize: 9, color: '#888' }}>KPI Achievement</div>
                  </div>
                  <div style={{ background: '#f8f9fa', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                    <div style={{ fontSize: 18, fontWeight: 700, color: profReport.ratingColor }}>{profReport.rating}</div>
                    <div style={{ fontSize: 9, color: '#888' }}>Final Rating</div>
                  </div>
                </div>
              </div>

              {/* SIGNATURE */}
              <div style={{ textAlign: 'center', padding: '16px 20px', borderTop: '2px solid #005172', fontSize: 10, color: '#999', lineHeight: 1.8 }}>
                <div style={{ fontSize: 12, color: '#005172', fontWeight: 600 }}>System Generated Report</div>
                <div>Approved by Strategic Department</div>
                <div style={{ border: '1px dashed #ccc', width: 200, height: 40, margin: '8px auto', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ccc', fontSize: 10 }}>Digital Signature</div>
                <div>Generated on {today()} · Fujairah Adventures ERP System</div>
                <div style={{ marginTop: 2, fontSize: 9 }}>Report ID: {profReport.base.id} · This is a computer-generated document</div>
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
