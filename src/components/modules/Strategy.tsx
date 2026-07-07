'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import {
  STRATEGY_GOALS, STRATEGY_INITIATIVES, STRATEGY_KPIS,
  STRATEGY_NOTIFICATIONS, STRATEGY_AUDIT_LOGS,
  STRATEGY_DEPARTMENTS, STRATEGY_USERS, calculateGoalProgress,
} from '@/data/strategy';
import type {
  StrategyGoal, StrategyInitiative, StrategyKPI,
  StrategyNotification, AuditLogEntry, GoalStatus,
} from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import KPIReport from '@/components/ui/KPIReport';

type MenuId = 'dashboard' | 'goals' | 'initiatives' | 'kpis' | 'reports' | 'organization' | 'departments' | 'users' | 'audit' | 'calendar';

const MENU_ITEMS: { id: MenuId; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '' },
  { id: 'goals', label: 'Strategic Goals', icon: '' },
  { id: 'initiatives', label: 'Initiatives', icon: '' },
  { id: 'kpis', label: 'KPIs', icon: '' },
  { id: 'reports', label: 'Reports', icon: '' },
  { id: 'organization', label: 'Organization', icon: '' },
  { id: 'departments', label: 'Departments', icon: '' },
  { id: 'users', label: 'Users', icon: '' },
  { id: 'audit', label: 'Audit Logs', icon: '' },
  { id: 'calendar', label: 'Calendar', icon: '' },
];

const STATUS_COLORS: Record<string, string> = {
  'Not Started': '#6B7280', 'In Progress': '#005172', 'Completed': '#1A6B4A', 'On Hold': '#B83030',
  'Critical': '#B83030', 'High': '#EA580C', 'Medium': '#6E6A28', 'Low': '#6B7280',
};

interface OrgUnit { id: string; name: string; nameAr: string; type: 'Directorate' | 'Department' | 'Section' | 'Unit'; parentId: string | null; head: string; headTitle: string; members: number; color: string; children?: OrgUnit[]; }

const ORG_TREE: OrgUnit[] = [
  { id: 'dir-exec', name: 'Executive Directorate', nameAr: 'الإدارة التنفيذية', type: 'Directorate', parentId: null, head: 'Omar Zain Al-Din', headTitle: 'Executive Director', members: 3, color: '#A85622', children: [
    { id: 'dep-deputy', name: 'Deputy Director Office', nameAr: 'مكتب نائب المدير', type: 'Department', parentId: 'dir-exec', head: 'Bainah Al Yammahi', headTitle: 'Deputy Director', members: 2, color: '#7A3B15', children: [
      { id: 'sec-admin', name: 'Administration Section', nameAr: 'قسم الإدارة', type: 'Section', parentId: 'dep-deputy', head: 'Fatima Al Ketbi', headTitle: 'Section Head', members: 4, color: '#6E6A28' },
      { id: 'sec-quality', name: 'Quality & Excellence Section', nameAr: 'قسم الجودة والتميز', type: 'Section', parentId: 'dep-deputy', head: 'Noora Al Mansoori', headTitle: 'Section Head', members: 3, color: '#0D9488' },
    ]},
  ]},
  { id: 'dir-strategy', name: 'Strategy & Innovation Directorate', nameAr: 'إدارة الاستراتيجية والابتكار', type: 'Directorate', parentId: null, head: 'Shorouq Al Zeyoudi', headTitle: 'Director of Strategy', members: 5, color: '#005172', children: [
    { id: 'dep-planning', name: 'Strategic Planning Department', nameAr: 'إدارة التخطيط الاستراتيجي', type: 'Department', parentId: 'dir-strategy', head: 'Shorouq Al Zeyoudi', headTitle: 'Department Head', members: 3, color: '#006B97', children: [
      { id: 'sec-kpi', name: 'KPI & Performance Section', nameAr: 'قسم مؤشرات الأداء', type: 'Section', parentId: 'dep-planning', head: 'Haitham Abdulkarim', headTitle: 'Section Head', members: 2, color: '#6366F1' },
      { id: 'sec-initiatives', name: 'Initiatives Section', nameAr: 'قسم المبادرات', type: 'Section', parentId: 'dep-planning', head: 'Haitham Abdulkarim', headTitle: 'Section Head', members: 2, color: '#1A6B4A' },
    ]},
    { id: 'dep-innovation', name: 'Innovation & Digital Transformation', nameAr: 'إدارة الابتكار والتحول الرقمي', type: 'Department', parentId: 'dir-strategy', head: 'Shorouq Al Zeyoudi', headTitle: 'Department Head', members: 3, color: '#4B471A', children: [
      { id: 'sec-digital', name: 'Digital Solutions Section', nameAr: 'قسم الحلول الرقمية', type: 'Section', parentId: 'dep-innovation', head: 'Mohammed Arshed', headTitle: 'Section Head', members: 3, color: '#0D9488' },
    ]},
    { id: 'dep-rangers', name: 'Ranger Operations Department', nameAr: 'إدارة عمليات الحراس', type: 'Department', parentId: 'dir-strategy', head: 'Bainah Al Yammahi', headTitle: 'Department Head', members: 5, color: '#4B471A' },
  ]},
  { id: 'dir-ops', name: 'Operations Directorate', nameAr: 'إدارة العمليات', type: 'Directorate', parentId: null, head: 'Bainah Al Yammahi', headTitle: 'Director of Operations', members: 15, color: '#6E6A28', children: [
    { id: 'dep-marketing', name: 'Marketing & Events Department', nameAr: 'إدارة التسويق والفعاليات', type: 'Department', parentId: 'dir-ops', head: 'Ghayah Al Bulghouni', headTitle: 'Marketing Manager', members: 6, color: '#6E6A28' },
    { id: 'dep-projects', name: 'Project Management Department', nameAr: 'إدارة المشاريع', type: 'Department', parentId: 'dir-ops', head: 'Abdulrahman Al Awdah', headTitle: 'Projects Manager', members: 3, color: '#DC2626' },
    { id: 'dep-training', name: 'Training Department', nameAr: 'إدارة التدريب', type: 'Department', parentId: 'dir-ops', head: 'Shorouq Al Zeyoudi', headTitle: 'Training Manager', members: 2, color: '#A85622' },
    { id: 'dep-permits', name: 'Permit Management Department', nameAr: 'إدارة التصاريح', type: 'Department', parentId: 'dir-ops', head: 'Omar Zain Al-Din', headTitle: 'Department Head', members: 2, color: '#EA580C' },
  ]},
  { id: 'dir-support', name: 'Support Services Directorate', nameAr: 'إدارة الخدمات المساندة', type: 'Directorate', parentId: null, head: 'Omar Zain Al-Din', headTitle: 'Director', members: 8, color: '#1A6B4A', children: [
    { id: 'dep-finance', name: 'Finance & Accounts Department', nameAr: 'إدارة المالية والحسابات', type: 'Department', parentId: 'dir-support', head: 'Halima Al-Kindi', headTitle: 'Finance Manager', members: 3, color: '#1A6B4A' },
    { id: 'dep-hr', name: 'Human Resources Department', nameAr: 'إدارة الموارد البشرية', type: 'Department', parentId: 'dir-support', head: 'Bainah Al Yammahi', headTitle: 'HR Manager', members: 2, color: '#005172' },
    { id: 'dep-it', name: 'IT & System Administration', nameAr: 'إدارة تقنية المعلومات', type: 'Department', parentId: 'dir-support', head: 'Mohammed Arshed', headTitle: 'IT Manager', members: 2, color: '#4B471A' },
    { id: 'dep-assets', name: 'Asset Management Department', nameAr: 'إدارة الأصول', type: 'Department', parentId: 'dir-support', head: 'Omar Zain Al-Din', headTitle: 'Department Head', members: 2, color: '#0D9488' },
  ]},
];

function OrgNode({ unit, depth = 0 }: { unit: OrgUnit; depth?: number }) {
  const [expanded, setExpanded] = useState(depth < 2);
  const hasChildren = unit.children && unit.children.length > 0;
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', marginLeft: depth * 24, background: depth === 0 ? 'var(--burnt-lt)' : depth === 1 ? '#f8f6f0' : 'transparent', borderRadius: 8, marginBottom: 4, cursor: 'pointer', border: '1px solid var(--border)', transition: 'all .15s' }}
        onClick={() => hasChildren && setExpanded(!expanded)}>
        {hasChildren ? <span style={{ fontSize: 10, width: 16, textAlign: 'center', color: 'var(--muted)' }}>{expanded ? '▼' : '▶'}</span> : <span style={{ width: 16 }} />}
        <div style={{ width: 3, height: 28, borderRadius: 2, background: unit.color }} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, fontWeight: depth === 0 ? 700 : 600 }}>{unit.name}</div>
          <div style={{ fontSize: 10, color: 'var(--muted)', display: 'flex', gap: 8 }}>
            <span>{unit.head} · {unit.headTitle}</span>
            <span>{unit.members} members</span>
          </div>
        </div>
        <span className="badge" style={{ background: unit.color + '18', color: unit.color, border: `1px solid ${unit.color}30`, fontSize: 9, fontWeight: 600 }}>{unit.type}</span>
      </div>
      {expanded && hasChildren && unit.children!.map(child => <OrgNode key={child.id} unit={child} depth={depth + 1} />)}
    </div>
  );
}

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    'Not Started': 'badge-gray', 'In Progress': 'badge-blue', 'Completed': 'badge-green',
    'On Hold': 'badge-red', 'Planning': 'badge-gold', 'Critical': 'badge-red',
    'High': 'badge-burnt', 'Medium': 'badge-gold', 'Low': 'badge-gray',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`}>{s}</span>;
};

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as T) : fallback;
  } catch { return fallback; }
};

const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS_KEYS = { GOALS: 'strategy_goals', INITS: 'strategy_initiatives', KPIS: 'strategy_kpis', NOTIFS: 'strategy_notifs', AUDIT: 'strategy_audit' };

export default function StrategyManagement() {
  const { currentUser, lang, employees } = useERP();
  const [activeMenu, setActiveMenu] = useState<MenuId>('dashboard');
  const [goals, setGoals] = useState<StrategyGoal[]>(() => loadPersisted(LS_KEYS.GOALS, STRATEGY_GOALS));
  const [initiatives, setInitiatives] = useState<StrategyInitiative[]>(() => loadPersisted(LS_KEYS.INITS, STRATEGY_INITIATIVES));
  const [kpis, setKpis] = useState<StrategyKPI[]>(() => loadPersisted(LS_KEYS.KPIS, STRATEGY_KPIS));
  const [notifs, setNotifs] = useState<StrategyNotification[]>(() => loadPersisted(LS_KEYS.NOTIFS, STRATEGY_NOTIFICATIONS));
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => loadPersisted(LS_KEYS.AUDIT, STRATEGY_AUDIT_LOGS));
  const [showForm, setShowForm] = useState<'goal' | 'initiative' | 'kpi' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>('');
  const [reportView, setReportView] = useState<string | null>(null);

  useEffect(() => { savePersisted(LS_KEYS.GOALS, goals); }, [goals]);
  useEffect(() => { savePersisted(LS_KEYS.INITS, initiatives); }, [initiatives]);
  useEffect(() => { savePersisted(LS_KEYS.KPIS, kpis); }, [kpis]);
  useEffect(() => { savePersisted(LS_KEYS.NOTIFS, notifs); }, [notifs]);
  useEffect(() => { savePersisted(LS_KEYS.AUDIT, auditLogs); }, [auditLogs]);

  const isAdmin = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';
  const isStrategy = currentUser?.dept === 'Strategy';

  const stats = useMemo(() => {
    const g = goals;
    const i = initiatives;
    const k = kpis;
    return {
      totalGoals: g.length, inProgress: g.filter(x => x.status === 'In Progress').length,
      completed: g.filter(x => x.status === 'Completed').length,
      notStarted: g.filter(x => x.status === 'Not Started').length,
      onHold: g.filter(x => x.status === 'On Hold').length,
      totalInitiatives: i.length, initiativesInProgress: i.filter(x => x.status === 'In Progress').length,
      initiativesCompleted: i.filter(x => x.status === 'Completed').length,
      totalKPIs: k.length, kpisOnTarget: k.filter(x => x.currentValue >= x.targetValue).length,
      avgGoalProgress: Math.round(g.reduce((s, x) => s + x.progress, 0) / (g.length || 1)),
      totalBudget: i.reduce((s, x) => s + x.budget, 0),
      totalSpent: i.reduce((s, x) => s + x.spent, 0),
    };
  }, [goals, initiatives, kpis]);

  const filteredGoals = useMemo(() => {
    let items = isAdmin ? goals : goals.filter(g => g.ownerDept === currentUser?.dept || g.departmentId === currentUser?.dept);
    if (filterStatus) items = items.filter(g => g.status === filterStatus);
    return items;
  }, [goals, filterStatus, isAdmin, currentUser]);

  const filteredInitiatives = useMemo(() => {
    let items = initiatives;
    if (filterStatus) items = items.filter(i => i.status === filterStatus);
    return items;
  }, [initiatives, filterStatus]);

  const filteredKPIs = useMemo(() => {
    return kpis;
  }, [kpis]);

  const unreadNotifs = notifs.filter(n => !n.read).length;

  const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
  const today = () => new Date().toISOString().slice(0, 10);

  const addAudit = (action: string, details: string) => {
    setAuditLogs(prev => [{ id: `AL-${Date.now()}`, action, user: currentUser?.name || 'System', date: now(), details, module: 'Strategy' }, ...prev]);
  };

  const handleSaveGoal = (goal: StrategyGoal) => {
    if (editingId) {
      setGoals(prev => prev.map(g => g.id === editingId ? { ...goal, updatedAt: now() } : g));
      addAudit('Goal Updated', `Updated goal: ${goal.title}`);
    } else {
      setGoals(prev => [{ ...goal, id: `SG-${String(prev.length + 1).padStart(3, '0')}`, createdAt: now(), updatedAt: now() }, ...prev]);
      addAudit('Goal Created', `Created goal: ${goal.title}`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleDeleteGoal = (id: string) => {
    const goal = goals.find(g => g.id === id);
    if (goal && confirm(`Delete "${goal.title}"?`)) {
      setGoals(prev => prev.filter(g => g.id !== id));
      addAudit('Goal Deleted', `Deleted goal: ${goal.title}`);
    }
  };

  const handleSaveInitiative = (init: StrategyInitiative) => {
    if (editingId) {
      setInitiatives(prev => prev.map(i => i.id === editingId ? init : i));
      addAudit('Initiative Updated', `Updated initiative: ${init.name}`);
    } else {
      setInitiatives(prev => [{ ...init, id: `SI-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
      addAudit('Initiative Created', `Created initiative: ${init.name}`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleDeleteInitiative = (id: string) => {
    const init = initiatives.find(i => i.id === id);
    if (init && confirm(`Delete "${init.name}"?`)) {
      setInitiatives(prev => prev.filter(i => i.id !== id));
      addAudit('Initiative Deleted', `Deleted initiative: ${init.name}`);
    }
  };

  const handleSaveKPI = (kpi: StrategyKPI) => {
    if (editingId) {
      setKpis(prev => prev.map(k => k.id === editingId ? { ...kpi, achievementPct: Math.round((kpi.currentValue / kpi.targetValue) * 100) } : k));
      addAudit('KPI Updated', `Updated KPI: ${kpi.name}`);
    } else {
      setKpis(prev => [{ ...kpi, id: `SK-${String(prev.length + 1).padStart(3, '0')}`, achievementPct: Math.round((kpi.currentValue / kpi.targetValue) * 100) }, ...prev]);
      addAudit('KPI Created', `Created KPI: ${kpi.name}`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleDeleteKPI = (id: string) => {
    const kpi = kpis.find(k => k.id === id);
    if (kpi && confirm(`Delete KPI "${kpi.name}"?`)) {
      setKpis(prev => prev.filter(k => k.id !== id));
      addAudit('KPI Deleted', `Deleted KPI: ${kpi.name}`);
    }
  };

  const handleMarkNotifRead = (id: string) => setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));

  const getGoalTitle = (id: string) => goals.find(g => g.id === id)?.title || '—';

  const trendIcon = (t: string) => t === 'up' ? '↑' : t === 'down' ? '↓' : '→';
  const trendColor = (t: string) => t === 'up' ? '#1A6B4A' : t === 'down' ? '#B83030' : '#6E6A28';

  const ProgressCircle = ({ pct, color, size = 70 }: { pct: number; color: string; size?: number }) => {
    const r = (size - 10) / 2;
    const circ = 2 * Math.PI * r;
    return (
      <div style={{ width: size, height: size, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg width={size} height={size} style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={5} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={5} strokeLinecap="round"
            strokeDasharray={circ} strokeDashoffset={circ - (pct / 100) * circ} style={{ transition: 'stroke-dashoffset .6s' }} />
        </svg>
        <span style={{ fontSize: size * 0.26, fontWeight: 800, color: 'var(--text-main)' }}>{Math.round(pct)}%</span>
      </div>
    );
  };

  const BarChart = ({ data, color, height = 80 }: { data: number[]; color: string; height?: number }) => {
    const max = Math.max(...data, 1);
    return (
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height }}>
        {data.map((v, i) => (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
            <div style={{ width: '100%', height: `${(v / max) * 100}%`, background: color, borderRadius: '3px 3px 0 0', minHeight: 4, opacity: 0.8 }} />
            {data.length <= 12 && <span style={{ fontSize: 7, color: 'var(--text-sub)', transform: 'rotate(-45deg)', marginTop: 4 }}>{['J','A','S','O','N','D','J','F','M','A','M','J'][i]}</span>}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <ModuleHeader moduleId="strategy" />

      {/* Sidebar + Content */}
      <div style={{ display: 'flex', gap: 20 }}>
        {/* Module Sidebar */}
        <div style={{ width: 200, flexShrink: 0 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, overflow: 'hidden' }}>
            {MENU_ITEMS.map(item => (
              <button key={item.id} onClick={() => setActiveMenu(item.id)}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 16px',
                  border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer',
                  background: activeMenu === item.id ? 'var(--burnt-lt)' : 'transparent',
                  color: activeMenu === item.id ? 'var(--burnt)' : 'var(--text-sub)',
                  fontWeight: activeMenu === item.id ? 700 : 500, fontSize: 12, fontFamily: 'inherit',
                  textAlign: 'left', transition: 'all .1s',
                }}>
                <span style={{ fontSize: 16 }}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Main Content */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* DASHBOARD */}
          {activeMenu === 'dashboard' && (
            <>
              {/* Hero Stats */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 16 }}>
                {[
                  { value: stats.totalGoals, label: 'Total Goals', color: '#005172', icon: <><circle cx="10" cy="10" r="8"/><path d="M10 4v12M4 10h12"/></> },
                  { value: stats.totalInitiatives, label: 'Initiatives', color: '#006B97', icon: <path d="M4 16 8 4l4 6 4-8 2 14"/> },
                  { value: stats.totalKPIs, label: 'Total KPIs', color: '#4B471A', icon: <><rect x="3" y="4" width="14" height="12" rx="1.5"/><path d="M3 8h14"/></> },
                  { value: stats.completed, label: 'Goals Completed', color: '#1A6B4A', icon: <path d="M9 2 2 10h3v8h10v-8h3L11 2z" strokeLinejoin="round"/> },
                  { value: `${stats.avgGoalProgress}%`, label: 'Avg Progress', color: '#6E6A28', icon: <><rect x="3" y="10" width="4" height="7" rx="0.5"/><rect x="8.5" y="6" width="4" height="11" rx="0.5"/><rect x="14" y="3" width="4" height="14" rx="0.5"/></> },
                ].map(s => (
                  <div key={s.label} style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: '14px 16px', border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)', flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                      <div style={{ fontSize: 10, fontWeight: 600, color: '#8A8670', textTransform: 'uppercase', letterSpacing: '0.3px', fontFamily: "'Poppins',sans-serif" }}>{s.label}</div>
                      <div style={{ width: 32, height: 32, borderRadius: 10, background: `linear-gradient(135deg,${s.color}22,${s.color}44)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <svg viewBox="0 0 20 20" fill="none" stroke={s.color} strokeWidth="1.5" style={{ width: 15, height: 15 }}>{s.icon}</svg>
                      </div>
                    </div>
                    <div style={{ fontSize: 24, fontWeight: 800, color: '#3C3625', fontFamily: "'Poppins',sans-serif", lineHeight: 1.1 }}>{s.value}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                {/* Goals Progress */}
                <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 10, fontFamily: "'Poppins',sans-serif" }}> Strategic Goals Progress</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {goals.slice(0, 5).map(g => (
                      <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <ProgressCircle pct={g.progress} color={g.progress >= 75 ? '#1A6B4A' : g.progress >= 50 ? '#6E6A28' : '#B83030'} size={50} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.title}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>{g.owner} · {g.status}</div>
                        </div>
                        {statusBadge(g.status)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* KPI Scorecard */}
                <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 10, fontFamily: "'Poppins',sans-serif" }}> KPI Scorecard</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {kpis.slice(0, 5).map(k => {
                      const pct = Math.min(100, (k.currentValue / k.targetValue) * 100);
                      const barColor = pct >= 90 ? '#1A6B4A' : pct >= 70 ? '#6E6A28' : '#B83030';
                      return (
                        <div key={k.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                            <span style={{ color: 'var(--text-main)', fontWeight: 500 }}>{k.name}</span>
                            <span style={{ color: barColor, fontWeight: 700 }}>{k.currentValue}/{k.targetValue}{k.unit}</span>
                          </div>
                          <div className="prog-bg"><div className="prog-fill" style={{ width: `${pct}%`, height: 5, background: barColor }} /></div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Budget Overview */}
              <div style={{ marginTop: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 10, fontFamily: "'Poppins',sans-serif" }}> Budget Overview</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                    <div style={{ textAlign: 'center', padding: 16, background: 'rgba(0,81,114,0.04)', borderRadius: 10 }}>
                      <div style={{ fontSize: 11, color: '#8A8670' }}>Total Budget</div>
                      <div style={{ fontSize: 22, fontWeight: 900, color: '#005172', marginTop: 4 }}>AED {stats.totalBudget.toLocaleString()}</div>
                    </div>
                    <div style={{ textAlign: 'center', padding: 16, background: 'rgba(168,86,34,0.04)', borderRadius: 10 }}>
                      <div style={{ fontSize: 11, color: '#8A8670' }}>Total Spent</div>
                      <div style={{ fontSize: 22, fontWeight: 900, color: '#A85622', marginTop: 4 }}>AED {stats.totalSpent.toLocaleString()}</div>
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div className="prog-row">
                      <div className="prog-header">
                        <span className="prog-label">Utilization</span>
                        <span className="prog-val">{Math.round((stats.totalSpent / (stats.totalBudget || 1)) * 100)}%</span>
                      </div>
                      <div className="prog-bg">
                        <div className="prog-fill" style={{ width: `${Math.min(100, (stats.totalSpent / (stats.totalBudget || 1)) * 100)}%`, height: 8, background: 'linear-gradient(90deg, #005172, #A85622)' }} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recent Activity */}
                <div style={{ background: 'rgba(255,255,255,0.78)', backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)', borderRadius: 14, padding: 16, border: '1px solid rgba(161,92,47,0.07)', boxShadow: '0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)' }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#3C3625', marginBottom: 10, fontFamily: "'Poppins',sans-serif" }}> Recent Activity</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {auditLogs.slice(0, 5).map(log => (
                      <div key={log.id} style={{ display: 'flex', gap: 10, fontSize: 11, color: '#8A8670', padding: '6px 0', borderBottom: '1px solid rgba(161,92,47,0.07)' }}>
                        <span style={{ fontWeight: 700, color: '#A85622', whiteSpace: 'nowrap' }}>{log.action}</span>
                        <span style={{ flex: 1 }}>{log.details}</span>
                        <span style={{ color: '#A5A08A', fontSize: 10, whiteSpace: 'nowrap' }}>{log.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* STRATEGIC GOALS */}
          {activeMenu === 'goals' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Strategic Goals</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 11 }}>
                    <option value="">All Status</option>
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="On Hold">On Hold</option>
                  </select>
                  {isAdmin && <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('goal'); }}>+ New Goal</button>}
                </div>
              </div>

              {/* Goals List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {filteredGoals.map(g => (
                  <div key={g.id} className="card" style={{ borderLeft: `4px solid ${STATUS_COLORS[g.status] || '#888'}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-main)', marginBottom: 4 }}>{g.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 6 }}>{g.description}</div>
                        <div style={{ display: 'flex', gap: 16, fontSize: 11, color: 'var(--text-sub)', flexWrap: 'wrap' }}>
                          <span> {g.owner}</span>
                          <span> {g.ownerDept}</span>
                          <span> {g.startDate} → {g.endDate}</span>
                          <span> {g.priority}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <ProgressCircle pct={g.progress} color={g.progress >= 75 ? '#1A6B4A' : g.progress >= 50 ? '#6E6A28' : '#B83030'} size={56} />
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                          {statusBadge(g.status)}
                          {isAdmin && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="btn-sm" onClick={() => { setEditingId(g.id); setShowForm('goal'); }}></button>
                              <button className="btn-sm" onClick={() => handleDeleteGoal(g.id)} style={{ color: '#B83030' }}></button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="prog-row" style={{ marginTop: 10 }}>
                      <div className="prog-header"><span className="prog-label">Progress</span><span className="prog-val">{g.progress}%</span></div>
                      <div className="prog-bg"><div className="prog-fill" style={{ width: `${g.progress}%`, height: 6, background: g.progress >= 75 ? '#1A6B4A' : g.progress >= 50 ? '#6E6A28' : '#B83030' }} /></div>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>Aligned with: {g.alignment}</div>
                  </div>
                ))}
                {filteredGoals.length === 0 && (
                  <div className="placeholder" style={{ padding: 32 }}><div className="ph-title">No goals found</div></div>
                )}
              </div>

              {/* Goal Form Modal */}
              {showForm === 'goal' && (
                <GoalFormModal
                  editGoal={editingId ? goals.find(g => g.id === editingId) : null}
                  onSave={handleSaveGoal}
                  onClose={() => { setShowForm(null); setEditingId(null); }}
                />
              )}
            </>
          )}

          {/* INITIATIVES */}
          {activeMenu === 'initiatives' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Strategic Initiatives</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 11 }}>
                    <option value="">All Status</option>
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="On Hold">On Hold</option>
                  </select>
                  {isAdmin && <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('initiative'); }}>+ New Initiative</button>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
                {[
                  { icon: '', value: stats.totalInitiatives, label: 'Total Initiatives', color: '#005172' },
                  { icon: '', value: stats.initiativesInProgress, label: 'In Progress', color: '#006B97' },
                  { icon: '', value: stats.initiativesCompleted, label: 'Completed', color: '#1A6B4A' },
                ].map(s => (
                  <div key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}` }}>
                    <div className="stat-icon">{s.icon}</div>
                    <div className="stat-val" style={{ color: s.color }}>{s.value}</div>
                    <div className="stat-lbl">{s.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {filteredInitiatives.map(i => {
                  const goalTitle = getGoalTitle(i.goalId);
                  return (
                    <div key={i.id} className="card-sm">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-main)', marginBottom: 2 }}>{i.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 4 }}>{i.description}</div>
                          <div style={{ display: 'flex', gap: 12, fontSize: 11, color: 'var(--text-sub)', flexWrap: 'wrap' }}>
                            <span> {goalTitle}</span>
                            <span> {i.lead}</span>
                            <span> {i.department}</span>
                            <span> AED {i.budget.toLocaleString()} / AED {i.spent.toLocaleString()}</span>
                            <span> {i.startDate} → {i.endDate}</span>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {statusBadge(i.status)}
                          {isAdmin && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button className="btn-sm" onClick={() => { setEditingId(i.id); setShowForm('initiative'); }}></button>
                              <button className="btn-sm" onClick={() => handleDeleteInitiative(i.id)} style={{ color: '#B83030' }}></button>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="prog-row" style={{ marginTop: 8 }}>
                        <div className="prog-header"><span className="prog-label">Progress</span><span className="prog-val">{i.progress}%</span></div>
                        <div className="prog-bg"><div className="prog-fill" style={{ width: `${i.progress}%`, height: 5, background: STATUS_COLORS[i.status] || '#005172' }} /></div>
                      </div>
                    </div>
                  );
                })}
                {filteredInitiatives.length === 0 && (
                  <div className="placeholder" style={{ padding: 32 }}><div className="ph-title">No initiatives found</div></div>
                )}
              </div>

              {showForm === 'initiative' && (
                <InitiativeFormModal
                  editInitiative={editingId ? initiatives.find(i => i.id === editingId) : null}
                  goals={goals}
                  onSave={handleSaveInitiative}
                  onClose={() => { setShowForm(null); setEditingId(null); }}
                />
              )}
            </>
          )}

          {/* KPIs */}
          {activeMenu === 'kpis' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Key Performance Indicators</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {isAdmin && <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('kpi'); }}>+ New KPI</button>}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
                {[
                  { icon: '', value: stats.totalKPIs, label: 'Total KPIs', color: '#005172' },
                  { icon: '', value: stats.kpisOnTarget, label: 'On Target', color: '#1A6B4A' },
                  { icon: '', value: stats.totalKPIs - stats.kpisOnTarget, label: 'Behind Target', color: '#B83030' },
                  { icon: '', value: `${Math.round((stats.kpisOnTarget / (stats.totalKPIs || 1)) * 100)}%`, label: 'Achievement Rate', color: '#6E6A28' },
                ].map(s => (
                  <div key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}` }}>
                    <div className="stat-icon">{s.icon}</div>
                    <div className="stat-val" style={{ color: s.color }}>{s.value}</div>
                    <div className="stat-lbl">{s.label}</div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 14 }}>
                {filteredKPIs.map(k => {
                  const pct = Math.min(100, (k.currentValue / k.targetValue) * 100);
                  const barColor = pct >= 90 ? '#1A6B4A' : pct >= 70 ? '#6E6A28' : '#B83030';
                  return (
                    <div key={k.id} className="card-sm" style={{ borderTop: `3px solid ${barColor}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-main)' }}>{k.name}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}> {getGoalTitle(k.goalId)}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <span style={{ fontSize: 14, fontWeight: 700, color: trendColor(k.trend) }}>{trendIcon(k.trend)}</span>
                          {isAdmin && <button className="btn-sm" onClick={() => { setEditingId(k.id); setShowForm('kpi'); }}></button>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', marginBottom: 4 }}>
                        <span style={{ fontSize: 24, fontWeight: 900, color: barColor }}>{k.currentValue}</span>
                        <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>/ {k.targetValue}{k.unit}</span>
                      </div>
                      <div className="prog-bg"><div className="prog-fill" style={{ width: `${pct}%`, height: 6, background: barColor }} /></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-sub)', marginTop: 6 }}>
                        <span> {k.owner}</span>
                        <span>{k.frequency} · {k.achievementPct}% achieved</span>
                      </div>
                      {k.monthlyValues.length > 0 && (
                        <div style={{ marginTop: 10 }}>
                          <BarChart data={k.monthlyValues} color={barColor} height={60} />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {showForm === 'kpi' && (
                <KPIFormModal
                  editKPI={editingId ? kpis.find(k => k.id === editingId) : null}
                  goals={goals}
                  onSave={handleSaveKPI}
                  onClose={() => { setShowForm(null); setEditingId(null); }}
                />
              )}
            </>
          )}

          {/* REPORTS */}
          {activeMenu === 'reports' && !reportView && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {[
                { icon: '', title: 'Goal Achievement Report', desc: 'View comprehensive progress of all strategic goals with status breakdowns and trends.', color: '#005172' },
                { icon: '', title: 'KPI Performance Report', desc: 'Analyze KPI performance against targets with monthly trend data and achievement rates.', color: '#006B97' },
                { icon: '', title: 'Department Performance Report', desc: 'Department-level strategy alignment, initiative progress, and contribution analysis.', color: '#4B471A' },
                { icon: '', title: 'Initiatives Status Report', desc: 'Detailed status of all strategic initiatives including budget utilization and timelines.', color: '#A85622' },
                { icon: '', title: 'Budget vs Actual Report', desc: 'Compare planned initiative budgets against actual spending across all departments.', color: '#1A6B4A' },
                { icon: '', title: 'Executive Summary', desc: 'High-level strategic overview for leadership, stakeholders, and board presentations.', color: '#6E6A28' },
                { icon: '', title: 'Audit Trail Report', desc: 'Complete history of all strategic actions, changes, and approvals with timestamps.', color: '#7A3B15' },
                { icon: '', title: 'Compliance Report', desc: 'ISO 9001 compliance status, QMS documentation progress, and certification readiness.', color: '#0D9488' },
                { icon: '', title: 'Export All Reports', desc: 'Download all strategy reports in PDF or Excel format for offline review and distribution.', color: '#C46A35' },
                { icon: '', title: 'FAC KPI', desc: 'FAC monthly KPI dashboard with achievement tracking, file uploads, and CSV export.', color: '#EA580C' },
              ].map(r => (
                <div key={r.title} className="card-sm" style={{ cursor: 'pointer', textAlign: 'center', padding: 28, borderTop: `3px solid ${r.color}`, transition: 'transform .15s' }}
                  onClick={() => r.title === 'FAC KPI' ? setReportView('fac_kpi') : alert(`Report: ${r.title}\n\n${r.desc}\n\nThis feature will generate a detailed PDF/Excel report.`)}>
                  <div style={{ fontSize: 36, marginBottom: 10 }}>{r.icon}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6, color: 'var(--text-main)' }}>{r.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-sub)', lineHeight: 1.5 }}>{r.desc}</div>
                </div>
              ))}
            </div>
          )}
          {activeMenu === 'reports' && reportView === 'fac_kpi' && (
            <div>
              <button onClick={() => setReportView(null)}
                style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 11, background: 'transparent', color: 'var(--text-main)', fontWeight: 600, marginBottom: 16 }}>&larr; Back to Reports</button>
              <KPIReport employees={employees} />
            </div>
          )}

          {/* ORGANIZATION */}
          {activeMenu === 'organization' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Organization Structure</div>
                <div style={{ display: 'flex', gap: 8, fontSize: 10, color: 'var(--muted)', alignItems: 'center' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: '#A85622' }} /> Directorate</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: '#006B97' }} /> Department</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><span style={{ width: 8, height: 8, borderRadius: 2, background: '#6366F1' }} /> Section</span>
                </div>
              </div>
              <div className="card" style={{ padding: 16 }}>
                {ORG_TREE.map(unit => <OrgNode key={unit.id} unit={unit} />)}
              </div>
            </>
          )}

          {/* DEPARTMENTS */}
          {activeMenu === 'departments' && (
            <>
              <div className="section-label" style={{ marginBottom: 16 }}>Department Overview</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
                {STRATEGY_DEPARTMENTS.map(d => (
                  <div key={d.id} className="card-sm" style={{ borderTop: `3px solid ${d.color}` }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-main)', marginBottom: 4 }}>{d.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8 }}>
                      Head: {d.head} · {d.members} members
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {goals.filter(g => g.departmentId === d.id).slice(0, 3).map(g => (
                        <span key={g.id} className="badge badge-blue" style={{ fontSize: 10 }}>{g.title.slice(0, 25)}</span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* USERS */}
          {activeMenu === 'users' && (
            <>
              <div className="section-label" style={{ marginBottom: 16 }}>Strategy Team</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 14 }}>
                {STRATEGY_USERS.map(u => (
                  <div key={u.id} className="emp-card" style={{ textAlign: 'center', padding: 16 }}>
                    <div className="emp-avatar" style={{ background: `linear-gradient(135deg, ${u.color}, ${u.color}88)` }}>{u.avatar}</div>
                    <div className="emp-name">{u.name}</div>
                    <div className="emp-role">{u.role}</div>
                    <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 4 }}>{u.dept}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>{u.email}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* AUDIT LOGS */}
          {activeMenu === 'audit' && (
            <>
              <div className="section-label" style={{ marginBottom: 16 }}>Audit Trail</div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Action</th>
                      <th>User</th>
                      <th>Details</th>
                      <th>Module</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLogs.map(log => (
                      <tr key={log.id}>
                        <td className="td-mono" style={{ fontSize: 11 }}>{log.date}</td>
                        <td><span className="badge badge-burnt" style={{ fontSize: 10 }}>{log.action}</span></td>
                        <td style={{ fontWeight: 600 }}>{log.user}</td>
                        <td className="td-sub">{log.details}</td>
                        <td className="td-sub">{log.module}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeMenu === 'calendar' && (
            <CalendarView moduleName="Strategy" lsKey="strategy_calendar" eventTypes={[
              { type: 'Goal Review', color: '#6366F1', icon: '' },
              { type: 'Initiative', color: '#0D9488', icon: '' },
              { type: 'KPI Review', color: '#EA580C', icon: '' },
              { type: 'Report', color: '#005172', icon: '' },
              { type: 'Meeting', color: '#1A6B4A', icon: '' },
            ]} />
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Goal Form Modal ── */
function GoalFormModal({ editGoal, onSave, onClose }: { editGoal: StrategyGoal | null | undefined; onSave: (g: StrategyGoal) => void; onClose: () => void }) {
  const [title, setTitle] = useState(editGoal?.title || '');
  const [desc, setDesc] = useState(editGoal?.description || '');
  const [owner, setOwner] = useState(editGoal?.owner || '');
  const [ownerDept, setOwnerDept] = useState(editGoal?.ownerDept || 'Strategy');
  const [deptId, setDeptId] = useState(editGoal?.departmentId || 'strategy');
  const [startDate, setStartDate] = useState(editGoal?.startDate || '');
  const [endDate, setEndDate] = useState(editGoal?.endDate || '');
  const [status, setStatus] = useState<GoalStatus>(editGoal?.status || 'Not Started');
  const [priority, setPriority] = useState(editGoal?.priority || 'Medium');
  const [alignment, setAlignment] = useState(editGoal?.alignment || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !owner || !startDate || !endDate) return;
    onSave({
      id: editGoal?.id || '',
      title, description: desc, owner, ownerDept,
      departmentId: deptId, startDate, endDate, status, priority,
      progress: editGoal?.progress || 0, alignment,
      createdAt: editGoal?.createdAt || '', updatedAt: '',
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{editGoal ? ' Edit Goal' : ' New Strategic Goal'}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Goal Title</label>
            <input className="form-input" value={title} onChange={e => setTitle(e.target.value)} required placeholder="Enter goal title" />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={3} placeholder="Describe the strategic goal" style={{ resize: 'vertical' }} />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Owner</label>
              <input className="form-input" value={owner} onChange={e => setOwner(e.target.value)} required placeholder="Full name" />
            </div>
            <div className="form-group">
              <label className="form-label">Department</label>
              <select className="form-select" value={ownerDept} onChange={e => setOwnerDept(e.target.value)}>
                {STRATEGY_DEPARTMENTS.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Start Date</label>
              <input className="form-input" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">End Date</label>
              <input className="form-input" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value as GoalStatus)}>
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value)}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Strategic Alignment</label>
            <input className="form-input" value={alignment} onChange={e => setAlignment(e.target.value)} placeholder="e.g. UAE Vision 2030" />
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editGoal ? 'Update' : 'Create'} Goal</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Initiative Form Modal ── */
function InitiativeFormModal({ editInitiative, goals, onSave, onClose }: {
  editInitiative: StrategyInitiative | null | undefined; goals: StrategyGoal[]; onSave: (i: StrategyInitiative) => void; onClose: () => void;
}) {
  const [goalId, setGoalId] = useState(editInitiative?.goalId || goals[0]?.id || '');
  const [name, setName] = useState(editInitiative?.name || '');
  const [desc, setDesc] = useState(editInitiative?.description || '');
  const [lead, setLead] = useState(editInitiative?.lead || '');
  const [dept, setDept] = useState(editInitiative?.department || '');
  const [budget, setBudget] = useState(editInitiative?.budget || 0);
  const [startDate, setStartDate] = useState(editInitiative?.startDate || '');
  const [endDate, setEndDate] = useState(editInitiative?.endDate || '');
  const [status, setStatus] = useState(editInitiative?.status || 'Not Started');
  const [priority, setPriority] = useState(editInitiative?.priority || 'Medium');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !lead || !startDate || !endDate || !goalId) return;
    onSave({
      id: editInitiative?.id || '', goalId, name, description: desc, lead, department: dept,
      budget, spent: editInitiative?.spent || 0, startDate, endDate, status, progress: editInitiative?.progress || 0, priority,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{editInitiative ? ' Edit Initiative' : ' New Initiative'}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Linked Strategic Goal</label>
            <select className="form-select" value={goalId} onChange={e => setGoalId(e.target.value)} required>
              {goals.filter(g => g.status !== 'Completed').map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Initiative Name</label>
            <input className="form-input" value={name} onChange={e => setName(e.target.value)} required placeholder="Enter initiative name" />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={2} placeholder="Describe the initiative" />
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Lead</label>
              <input className="form-input" value={lead} onChange={e => setLead(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Department</label>
              <input className="form-input" value={dept} onChange={e => setDept(e.target.value)} placeholder="Department name" />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Budget (AED)</label>
              <input className="form-input" type="number" value={budget} onChange={e => setBudget(Number(e.target.value))} />
            </div>
            <div className="form-group">
              <label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value)}>
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Start Date</label>
              <input className="form-input" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">End Date</label>
              <input className="form-input" type="date" value={endDate} onChange={e => setEndDate(e.target.value)} required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="Not Started">Not Started</option>
                <option value="In Progress">In Progress</option>
                <option value="Completed">Completed</option>
                <option value="On Hold">On Hold</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Progress %</label>
              <input className="form-input" type="number" min={0} max={100} value={editInitiative?.progress || 0} disabled />
            </div>
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editInitiative ? 'Update' : 'Create'} Initiative</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── KPI Form Modal ── */
function KPIFormModal({ editKPI, goals, onSave, onClose }: {
  editKPI: StrategyKPI | null | undefined; goals: StrategyGoal[]; onSave: (k: StrategyKPI) => void; onClose: () => void;
}) {
  const [name, setName] = useState(editKPI?.name || '');
  const [goalId, setGoalId] = useState(editKPI?.goalId || goals[0]?.id || '');
  const [targetValue, setTargetValue] = useState(editKPI?.targetValue || 100);
  const [currentValue, setCurrentValue] = useState(editKPI?.currentValue || 0);
  const [unit, setUnit] = useState(editKPI?.unit || '%');
  const [owner, setOwner] = useState(editKPI?.owner || '');
  const [ownerDept, setOwnerDept] = useState(editKPI?.ownerDept || '');
  const [frequency, setFrequency] = useState<'Monthly' | 'Quarterly' | 'Annual'>(editKPI?.frequency || 'Monthly');
  const [trend, setTrend] = useState<'up' | 'down' | 'stable'>(editKPI?.trend || 'stable');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !owner) return;
    onSave({
      id: editKPI?.id || '', name, goalId, targetValue, currentValue, unit, owner, ownerDept,
      frequency, trend, achievementPct: Math.round((currentValue / targetValue) * 100),
      monthlyValues: editKPI?.monthlyValues || [], months: editKPI?.months || [],
      year: new Date().getFullYear(),
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" onClick={e => e.stopPropagation()}>
        <div className="form-head">
          <div className="form-title">{editKPI ? ' Edit KPI' : ' New KPI'}</div>
          <button className="form-close" onClick={onClose}>✕</button>
        </div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">KPI Name</label>
            <input className="form-input" value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Customer Satisfaction" />
          </div>
          <div className="form-group">
            <label className="form-label">Linked Strategic Goal</label>
            <select className="form-select" value={goalId} onChange={e => setGoalId(e.target.value)}>
              {goals.filter(g => g.status !== 'Completed').map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Target Value</label>
              <input className="form-input" type="number" value={targetValue} onChange={e => setTargetValue(Number(e.target.value))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Current Value</label>
              <input className="form-input" type="number" value={currentValue} onChange={e => setCurrentValue(Number(e.target.value))} required />
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Unit</label>
              <input className="form-input" value={unit} onChange={e => setUnit(e.target.value)} placeholder="%, AED, km, etc." />
            </div>
            <div className="form-group">
              <label className="form-label">Frequency</label>
              <select className="form-select" value={frequency} onChange={e => setFrequency(e.target.value as any)}>
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
                <option value="Annual">Annual</option>
              </select>
            </div>
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Owner</label>
              <input className="form-input" value={owner} onChange={e => setOwner(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Department</label>
              <input className="form-input" value={ownerDept} onChange={e => setOwnerDept(e.target.value)} />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label">Trend</label>
            <select className="form-select" value={trend} onChange={e => setTrend(e.target.value as any)}>
              <option value="up">↑ Upward</option>
              <option value="down">↓ Downward</option>
              <option value="stable">→ Stable</option>
            </select>
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn-submit">{editKPI ? 'Update' : 'Create'} KPI</button>
          </div>
        </form>
      </div>
    </div>
  );
}
