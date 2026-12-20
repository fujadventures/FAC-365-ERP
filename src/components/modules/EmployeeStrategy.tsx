'use client';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { useState, useEffect, useMemo, type ReactNode } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleNav from '@/components/ui/ModuleNav';
import ModuleShell from '@/components/ui/ModuleShell';
import DeptEmployees from '@/components/ui/DeptEmployees';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import {
  STRATEGY_GOALS, STRATEGY_INITIATIVES, STRATEGY_KPIS,
  STRATEGY_DEPARTMENTS,
} from '@/data/strategy';
import type { StrategyGoal, StrategyInitiative } from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import type { CalEventType } from '@/components/ui/CalendarView';
import { DashboardMetric, DashboardMetricGrid } from "@/components/ui/DashboardPrimitives";
import { Users, Target, TrendingUp, CheckCircle2, AlertTriangle, CalendarDays, Award, ClipboardList, Gauge, ListChecks, BarChart3 } from 'lucide-react';
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';


type MenuId = 'dashboard' | 'objectives' | 'kpis' | 'tasks' | 'reviews' | 'recognition' | 'manager' | 'calendar';

const MENU: { id: MenuId; l: string; icon: ReactNode }[] = [
  { id: 'dashboard', l: 'Overview', icon: <Target size={15} /> },
  { id: 'objectives', l: 'Objectives (OKR)', icon: <ListChecks size={15} /> },
  { id: 'kpis', l: 'KPI Dashboard', icon: <Gauge size={15} /> },
  { id: 'tasks', l: 'Strategic Tasks', icon: <ClipboardList size={15} /> },
  { id: 'reviews', l: 'Performance Review', icon: <BarChart3 size={15} /> },
  { id: 'recognition', l: 'Recognition & Rewards', icon: <Award size={15} /> },
  { id: 'manager', l: 'Manager Dashboard', icon: <Users size={15} /> },
  { id: 'calendar', l: 'Calendar', icon: <CalendarDays size={15} /> },
];

/* Views grouped under one sidebar entry become tabs above the content. */
const MENU_TABS: Partial<Record<MenuId, { id: MenuId; l: string }[]>> = {
  dashboard: [
    { id: 'dashboard', l: 'Overview' },
    { id: 'calendar', l: 'Calendar' },
  ],
  objectives: [
    { id: 'objectives', l: 'Objectives (OKR)' },
    { id: 'kpis', l: 'KPIs' },
  ],
  reviews: [
    { id: 'reviews', l: 'Performance Review' },
    { id: 'recognition', l: 'Recognition & Rewards' },
  ],
};

const MENU_PARENT: Partial<Record<MenuId, MenuId>> = {
  calendar: 'dashboard',
  kpis: 'objectives',
  recognition: 'reviews',
};

const SC: Record<string, string> = {
  'Not Started': '#767266', 'In Progress': '#005172', 'Completed': '#1F6E43', 'Delayed': '#A32A22',
  'On Target': '#1F6E43', 'Needs Improvement': '#C46A34', 'Critical': '#A32A22',
  'Assigned': '#0A3E56', 'Accepted': '#126B93', 'Extension Requested': '#C46A34',
  'Draft': '#767266', 'Submitted': '#0A3E56', 'Reviewed': '#126B93',
  'Quarterly': '#005172', 'Annual': '#A85622',
};

const hc = (s: string) => SC[s] || '#767266';

function num(n: number) { return n.toLocaleString('en-US'); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function today() { return new Date().toISOString().slice(0, 10); }

const DEPTS = ['Strategy', 'Management', 'IT', 'Marketing', 'Projects', 'Finance', 'HR', 'Training', 'Rangers', 'Permits', 'Assets', 'Destination'];

interface EmpObjective {
  id: string; objNumber: string; name: string; description: string;
  relatedGoalId: string; weight: number; startDate: string; endDate: string;
  progress: number; status: 'Not Started' | 'In Progress' | 'Completed' | 'Delayed';
  evidence: string[]; createdAt: string; updatedAt: string;
}

interface EmpKPI {
  id: string; name: string; target: number; currentValue: number; unit: string;
  dueDate: string; status: 'On Target' | 'Needs Improvement' | 'Critical';
  monthlyValues: number[]; year: number;
}

interface StrategicTask {
  id: string; title: string; description: string;
  type: 'Strategic Task' | 'Strategic Initiative' | 'Improvement Action' | 'Performance Action' | 'Department Deliverable';
  status: 'Assigned' | 'Accepted' | 'In Progress' | 'Completed' | 'Extension Requested';
  progress: number; documents: string[]; extensionReason: string;
  completionReport: string; dueDate: string; createdAt: string;
}

interface PerfReview {
  id: string; type: 'Quarterly' | 'Annual'; quarter?: number; year: number;
  achievements: string; challenges: string; improvements: string;
  managerFeedback: string; employeeComments: string;
  finalScore: number; strategicContributionScore: number;
  promotionRecommendations: string; developmentPlan: string;
  status: 'Draft' | 'Submitted' | 'Reviewed' | 'Completed';
}

interface Recognition {
  id: string; awardType: string; rank: number; score: number; date: string;
}

interface FormModalProps { title: string; children: React.ReactNode; onClose: () => void; onSave: () => void; }
function FormModal({ title, children, onClose, onSave }: FormModalProps) {
  return <div className="modal-overlay" onClick={onClose}>
    <div className="modal" onClick={e => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>{title}</div>
        <button className="btn-cancel" onClick={onClose} style={{ fontSize: 12, padding: '3px 10px' }}>✕</button>
      </div>
      {children}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
        <button className="btn-cancel" onClick={onClose} style={{ fontSize: 12 }}>Cancel</button>
        <button className="btn-submit" onClick={onSave} style={{ fontSize: 12 }}>Save</button>
      </div>
    </div>
  </div>;
}

function StatTile({ icon, val, lbl, col }: { icon: React.ReactNode; val: string; lbl: string; col?: string }) {
  return <DashboardMetric className="stat-tile">
    <div className="stat-icon" style={col ? { background: col + '18', color: col } : undefined}>{icon}</div>
    <div data-metric-value className="stat-val">{val}</div>
    <div data-metric-label className="stat-lbl">{lbl}</div>
  </DashboardMetric>;
}

export default function EmployeeStrategy() {
  const ctx = useERP();
  const { currentUser, lang } = ctx;
  if (!currentUser) return null;

  const [menu, setMenu] = useState<MenuId>('dashboard');

  const load = <T,>(key: string, fb: T): T => { try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fb; } catch { return fb; } };
  const save = (key: string, d: any) => { try { localStorage.setItem(key, JSON.stringify(d)); } catch {} };

  const LS = {
    OBJS: 'es_objs', KPIS: 'es_kpis', TASKS: 'es_tasks',
    REVIEWS: 'es_reviews', RECOG: 'es_recog',
  };

  const [objs, setObjs] = useState<EmpObjective[]>(() => load(LS.OBJS, []));
  const [kpis, setKpis] = useState<EmpKPI[]>(() => load(LS.KPIS, []));
  const [tasks, setTasks] = useState<StrategicTask[]>(() => load(LS.TASKS, []));
  const [reviews, setReviews] = useState<PerfReview[]>(() => load(LS.REVIEWS, []));
  const [recogs, setRecogs] = useState<Recognition[]>(() => load(LS.RECOG, []));
  const [showF, setShowF] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [selDept, setSelDept] = useState('');
  const [alignOpen, setAlignOpen] = useState(true);

  useEffect(() => { save(LS.OBJS, objs); }, [objs]);
  useEffect(() => { save(LS.KPIS, kpis); }, [kpis]);
  useEffect(() => { save(LS.TASKS, tasks); }, [tasks]);
  useEffect(() => { save(LS.REVIEWS, reviews); }, [reviews]);
  useEffect(() => { save(LS.RECOG, recogs); }, [recogs]);

  const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

  const oStats = useMemo(() => ({
    total: objs.length, ip: objs.filter(o => o.status === 'In Progress').length,
    done: objs.filter(o => o.status === 'Completed').length,
    avgP: Math.round(objs.reduce((s, o) => s + o.progress, 0) / (objs.length || 1)),
  }), [objs]);

  const kStats = useMemo(() => ({
    total: kpis.length, onTarget: kpis.filter(k => k.status === 'On Target').length,
    avgAch: kpis.length ? Math.round(kpis.reduce((s, k) => s + (k.currentValue / k.target * 100), 0) / kpis.length) : 0,
  }), [kpis]);

  const taskStats = useMemo(() => ({
    total: tasks.length, done: tasks.filter(t => t.status === 'Completed').length,
    ip: tasks.filter(t => t.status === 'In Progress' || t.status === 'Accepted').length,
    avgP: Math.round(tasks.reduce((s, t) => s + t.progress, 0) / (tasks.length || 1)),
  }), [tasks]);

  const perfScore = useMemo(() => {
    const kpi = kStats.avgAch || 70;
    const task = taskStats.avgP || 75;
    const att = 92;
    const trn = 85;
    return Math.round(kpi * 0.35 + task * 0.3 + att * 0.2 + trn * 0.15);
  }, [kStats.avgAch, taskStats.avgP]);

  const deptPerf: Record<string, { goals: number; kpis: number; perf: number }> = {
    'Management': { goals: 85, kpis: 90, perf: 88 },
    'Strategy': { goals: 78, kpis: 82, perf: 80 },
    'Finance': { goals: 92, kpis: 95, perf: 93 },
    'Marketing': { goals: 70, kpis: 75, perf: 72 },
    'IT': { goals: 88, kpis: 85, perf: 86 },
    'Projects': { goals: 76, kpis: 80, perf: 78 },
    'HR': { goals: 82, kpis: 86, perf: 84 },
    'Training': { goals: 74, kpis: 78, perf: 76 },
    'Assets': { goals: 80, kpis: 84, perf: 82 },
    'Rangers': { goals: 86, kpis: 88, perf: 87 },
    'Permits': { goals: 72, kpis: 76, perf: 74 },
    'Destination': { goals: 84, kpis: 82, perf: 83 },
  };

  const navMenu: MenuId = MENU_PARENT[menu] ?? menu;
  const groupTabs = MENU_TABS[navMenu] ?? [];

  const sidebar = () => (
    <ModuleNav
      sections={[{ label: 'My Strategy', items: MENU.map(m => ({ id: m.id, label: m.l, icon: m.icon })) }]}
      active={menu}
      onChange={id => setMenu(id as MenuId)}
      ariaLabel="Employee strategy sections"
    />
  );

  // ─── DASHBOARD ─────────────────────────────────────────────
  function DashboardView() {
    const org = {
      vision: 'أن تكون الفجيرة وجهة عالمية لسياحة المغامرات المستدامة',
      visionEn: 'To be a global destination for sustainable adventure tourism.',
      mission: 'تمكين المجتمع من ممارسة رياضة المغامرات من خلال تطوير المسارات الجبلية والبيئية، وتوفير بنية تحتية متخصصة وخدمات آمنة تعزز الهوية الطبيعية والسياحية لإمارة الفجيرة',
      missionEn: 'Empower the community to practice adventure sports by developing mountain and environmental trails, providing specialized infrastructure and safe services.',
      values: [
        { ar: 'السلامة', en: 'Safety', icon: '', color: '#005172' },
        { ar: 'روح المغامرة', en: 'Adventure Spirit', icon: '', color: '#C46A34' },
        { ar: 'المسؤولية المجتمعية', en: 'Community Responsibility', icon: '', color: '#1F6E43' },
        { ar: 'الابتكار', en: 'Innovation', icon: '', color: '#0A3E56' },
        { ar: 'الاستدامة', en: 'Sustainability', icon: '', color: '#126B93' },
      ],
      pillars: [
        { ar: 'استقطاب وتنمية مهارات المغامرين المواطنين', en: 'Attract & Develop Citizen Adventurers', icon: '', color: '#005172' },
        { ar: 'تعزيز شبكة الشراكات العالمية', en: 'Enhance Global Partnership Network', icon: '', color: '#0A3E56' },
        { ar: 'خلق بيئة آمنة لممارسة أنشطة المغامرات', en: 'Create a Safe Adventure Environment', icon: '', color: '#1F6E43' },
        { ar: 'تطوير البنية التحتية وتوسعة المسارات الجبلية', en: 'Develop Infrastructure & Expand Trails', icon: '', color: '#C46A34' },
        { ar: 'تعزيز مكانة الفجيرة في سياحة المغامرات', en: 'Enhance Fujairah\'s Position in Adventure Tourism', icon: '', color: '#A85622' },
      ],
      objectives: [
        'بناء قاعدة مستدامة من الكفاءات الوطنية في مجال أنشطة المغامرات',
        'بناء منظومة متكاملة تربط المركز مع أبرز الشركات والمنظمات الدولية',
        'ضمان أعلى معايير السلامة والأمن في جميع أنشطة المغامرات',
        'تطوير بنية تحتية متكاملة ومستدامة تدعم أنشطة المغامرات',
        'ترسيخ موقع إمارة الفجيرة كوجهة رائدة في سياحة المغامرات',
      ],
    };

    /* Dashboard shell needs-attention items drawn from the employee's own data. */
    const esPending: PendingItem[] = [
      ...objs.filter(o => o.status === 'Delayed').slice(0, 2).map(o => ({
        id: `obj-${o.id}`,
        title: o.name,
        refNo: o.objNumber,
        submitted: o.startDate,
        due: o.endDate,
        priority: 'High',
        status: o.status,
        onClick: () => setMenu('objectives'),
      })),
      ...tasks.filter(t => t.status === 'Extension Requested' || t.status === 'Assigned').slice(0, 2).map(t => ({
        id: `task-${t.id}`,
        title: t.title,
        refNo: t.type,
        submitted: t.createdAt,
        due: t.dueDate,
        status: t.status,
        onClick: () => setMenu('tasks'),
      })),
      ...kpis.filter(k => k.status === 'Critical').slice(0, 1).map(k => ({
        id: `kpi-${k.id}`,
        title: k.name,
        refNo: `${k.currentValue}/${k.target}${k.unit}`,
        due: k.dueDate,
        priority: 'Critical',
        status: k.status,
        onClick: () => setMenu('kpis'),
      })),
    ].slice(0, 5);

    const esActions: DashboardAction[] = [
      { label: 'Objectives', icon: '☑', tone: 'teal', primary: true, onClick: () => setMenu('objectives') },
      { label: 'KPI dashboard', icon: '◉', tone: 'green', onClick: () => setMenu('kpis') },
      { label: 'Strategic tasks', icon: '≡', tone: 'orange', onClick: () => setMenu('tasks') },
      { label: 'Performance review', icon: '▤', tone: 'teal', onClick: () => setMenu('reviews') },
      { label: 'Recognition', icon: '★', tone: 'green', onClick: () => setMenu('recognition') },
      { label: 'Calendar', icon: '▦', tone: 'ghost', onClick: () => setMenu('calendar') },
    ];

    return <div data-kpi-preserve>
      <DeptEmployees dept="Strategy" />
      <EnterpriseDashboard
        department="MyStrategy"
        sources={{objectives:objs,kpis,tasks,reviews}}
        description="See how your objectives, KPIs and strategic tasks connect to the organisation's goals, with delayed work and critical measures surfaced for action."
        pending={esPending}
        quickActions={esActions}
      />
      {/* Toggle Header */}
      <div className="panel" style={{ marginBottom: 12 }}>
        <div className="panel-head" style={{ cursor: 'pointer' }} onClick={() => setAlignOpen(!alignOpen)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 32, height: 32, borderRadius: 10, background: 'linear-gradient(135deg, #005172, #0A3E56)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#fff' }}></div>
            <div>
              <div className="panel-title">Organization Strategy Alignment</div>
              <div className="panel-sub">See how your work connects to organizational success — اضغط لعرض الاستراتيجية</div>
            </div>
          </div>
          <div className="panel-select" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--text-sub)', background: 'var(--input-bg)', padding: '4px 10px', borderRadius: 6, fontWeight: 600 }}>{alignOpen ? ' Enabled' : ' Disabled'}</span>
            <span style={{ fontSize: 20, color: 'var(--text-sub)', transition: 'transform .2s', transform: alignOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
          </div>
        </div>
      </div>

      {alignOpen && <>
        {/* Vision, Mission, Values Cards */}
        <div className="panel-row" style={{ marginBottom: 16 }}>
          <div className="panel" style={{ borderTop: '3px solid var(--fac-primary)' }}>
            <div className="panel-head">
              <div>
                <div className="panel-title">Vision — الرؤية</div>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-main)', lineHeight: 1.5, marginBottom: 4 }}>{org.vision}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', fontStyle: 'italic' }}>{org.visionEn}</div>
            </div>
          </div>
          <div className="panel" style={{ borderTop: '3px solid #1F6E43' }}>
            <div className="panel-head">
              <div>
                <div className="panel-title">Mission — الرسالة</div>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: 'var(--text-main)', lineHeight: 1.5, marginBottom: 4 }}>{org.mission}</div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', fontStyle: 'italic' }}>{org.missionEn}</div>
            </div>
          </div>
          <div className="panel" style={{ borderTop: '3px solid var(--fac-accent)' }}>
            <div className="panel-head">
              <div>
                <div className="panel-title">Core Values — القيم</div>
              </div>
            </div>
            <div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {org.values.map(v => <span key={v.en} className="badge" style={{ background: v.color + '15', color: v.color, fontSize: 12, padding: '4px 8px', borderRadius: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span>{v.icon}</span><span>{v.en} | {v.ar}</span>
                </span>)}
              </div>
            </div>
          </div>
        </div>

        {/* Pillars & Objectives */}
        <div className="panel-row" style={{ marginBottom: 16 }}>
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">Strategic Pillars</div>
                <div className="panel-sub">الأعمدة الاستراتيجية</div>
              </div>
            </div>
            <div>
              {org.pillars.map((p, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ width: 26, height: 26, borderRadius: 10, background: p.color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>{p.icon}</div>
                <div style={{ flex: 1 }}><div style={{ fontSize: 12, fontWeight: 600 }}>{p.en}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{p.ar}</div></div>
              </div>)}
            </div>
          </div>
          <div className="panel">
            <div className="panel-head">
              <div>
                <div className="panel-title">Strategic Objectives</div>
                <div className="panel-sub">الأهداف الاستراتيجية</div>
              </div>
            </div>
            <div>
              {org.objectives.map((o, i) => <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
                <span style={{ fontSize: 16, flexShrink: 0 }}>{['', '', '', '', ''][i]}</span>
                <span style={{ fontSize: 12 }}>{o}</span>
              </div>)}
            </div>
          </div>
        </div>
      </>}

      {/* Stats */}
      <div className="section-header">
        <div className="section-title">My Strategic Contribution</div>
        <div className="section-sub">مساهمتي الاستراتيجية</div>
      </div>
      

      {/* Annual Priorities */}
      <div className="panel">
        <div className="panel-head">
          <div>
            <div className="panel-title">Annual Priorities 2026</div>
            <div className="panel-sub">الأولويات السنوية</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {['Q1 (Jan-Mar)', 'Q2 (Apr-Jun)', 'Q3 (Jul-Sep)', 'Q4 (Oct-Dec)'].map((q, i) => (
            <div key={q} style={{ background: 'var(--input-bg)', borderRadius: 10, padding: 10, textAlign: 'center' }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{q}</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: i === 0 ? '#1F6E43' : i === 1 ? '#126B93' : i === 2 ? '#0A3E56' : '#A85622' }}>{[85, 72, 45, 15][i]}%</div>
              <div style={{ height: 3, background: 'var(--border)', borderRadius: 2, overflow: 'hidden', marginTop: 4 }}>
                <div style={{ height: '100%', width: [85, 72, 45, 15][i] + '%', background: i === 0 ? '#1F6E43' : i === 1 ? '#126B93' : i === 2 ? '#0A3E56' : '#A85622', borderRadius: 2 }} />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 2 }}>{['Completed', 'In Progress', 'Planned', 'Upcoming'][i]}</div>
            </div>
          ))}
        </div>
      </div>
    </div>;
  }

  // ─── OBJECTIVES (OKR) ──────────────────────────────────────
  function ObjectivesView() {
    const [f, setF] = useState({ name: '', description: '', relatedGoalId: STRATEGY_GOALS[0]?.id || '', weight: 50, startDate: today(), endDate: '', progress: 0, status: 'Not Started' as string, files: [] as Attachment[] });
    const [query, setQuery] = useState('');
    const items = objs.filter(o => !selDept || o.status === selDept);
    const shown = filterByQuery(items, query);
    useFinanceReport(() => financeReport('My Objectives', shown, [
      ['Reference', 'objNumber'], ['Objective', 'name'], ['Description', 'description'], ['Status', 'status'],
      ['Weight %', 'weight'], ['Progress %', 'progress'], ['Start', 'startDate'], ['End', 'endDate'],
    ]));
    const save = () => {
      if (!f.name) return;
      if (editId) { setObjs(prev => prev.map(o => o.id === editId ? { ...o, ...f, status: f.status as EmpObjective['status'], updatedAt: now() } : o)); }
      else { setObjs(prev => [{ ...f, status: f.status as EmpObjective['status'], id: uid(), objNumber: `OBJ-${String(prev.length + 1).padStart(3, '0')}`, evidence: [], createdAt: now(), updatedAt: now() } as EmpObjective, ...prev]); }
      setShowF(null); setEditId(null);
    };
    return <div>
      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search objective, description…" />
        <select className="form-select pa-filter" value={selDept} onChange={e => setSelDept(e.target.value)} aria-label="Filter objectives by status"><option value="">All</option><option>Not Started</option><option>In Progress</option><option>Completed</option><option>Delayed</option></select>
        <button className="btn-primary btn-sm" onClick={() => { setF({ name: '', description: '', relatedGoalId: STRATEGY_GOALS[0]?.id || '', weight: 50, startDate: today(), endDate: '', progress: 0, status: 'Not Started', files: [] }); setShowF('obj'); setEditId(null); }}>+ New Objective</button>
      </PageActionBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {shown.map(o => <div key={o.id} className="card" style={{ padding: 14, borderLeft: `4px solid ${hc(o.status)}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span className="badge" style={{ background: '#0A3E5618', color: '#0A3E56', fontSize: 12 }}>{o.objNumber}</span>
            <span className="badge" style={{ background: hc(o.status) + '18', color: hc(o.status), fontSize: 12 }}>{o.status}</span>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{o.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{o.description?.slice(0, 80)}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>
            <span> {o.weight}%</span><span> {o.endDate}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <div style={{ flex: 1, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: o.progress + '%', background: hc(o.status), borderRadius: 2 }} />
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: hc(o.status) }}>{o.progress}%</span>
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button className="btn-sm" title="Edit" aria-label="Edit" style={{ background: 'var(--fac-primary)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { setEditId(o.id); setF({ name: o.name, description: o.description, relatedGoalId: o.relatedGoalId, weight: o.weight, startDate: o.startDate, endDate: o.endDate, progress: o.progress, status: o.status, files: (o as any).files || [] }); setShowF('obj'); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
            <button className="btn-sm" title="Delete" aria-label="Delete" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) setObjs(prev => prev.filter(x => x.id !== o.id)); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>
            <button className="btn-sm" style={{ background: '#126B93', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { setObjs(prev => prev.map(x => x.id === o.id ? { ...x, progress: Math.min(100, x.progress + 10), status: x.progress + 10 >= 100 ? 'Completed' : 'In Progress' as EmpObjective['status'] } : x)); }}>+10%</button>
          </div>
        </div>)}
      </div>
      {showF === 'obj' && <FormModal title={editId ? 'Edit Objective' : 'New Objective (OKR)'} onClose={() => setShowF(null)} onSave={save}>
        <input className="form-input" placeholder="Objective Name" value={f.name} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ marginBottom: 8, fontSize: 12 }} />
        <textarea className="form-input" placeholder="Description" value={f.description} onChange={e => setF(p => ({ ...p, description: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 50 }} />
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Related Goal</label><select className="form-select" value={f.relatedGoalId} onChange={e => setF(p => ({ ...p, relatedGoalId: e.target.value }))} style={{ fontSize: 12 }}>{STRATEGY_GOALS.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}</select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Weight %</label><input type="number" className="form-input" value={f.weight} onChange={e => setF(p => ({ ...p, weight: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Start</label><input type="date" className="form-input" value={f.startDate} onChange={e => setF(p => ({ ...p, startDate: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>End</label><input type="date" className="form-input" value={f.endDate} onChange={e => setF(p => ({ ...p, endDate: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Progress %</label><input type="number" className="form-input" value={f.progress} onChange={e => setF(p => ({ ...p, progress: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Status</label><select className="form-select" value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}><option>Not Started</option><option>In Progress</option><option>Completed</option><option>Delayed</option></select></div></div>
        <FileUpload files={f.files} setFiles={(fn) => setF(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files) : fn }))} color="#005172" />
      </FormModal>}
    </div>;
  }

  // ─── KPI DASHBOARD ─────────────────────────────────────────
  function KPIsView() {
    const [f, setF] = useState({ name: '', target: 100, currentValue: 0, unit: '%', dueDate: '', status: 'On Target' as string, monthlyValues: [] as number[], year: 2026, description: '', files: [] as Attachment[] });
    const [query, setQuery] = useState('');
    const items = kpis.filter(k => !selDept || k.status === selDept);
    const shown = filterByQuery(items, query);
    useFinanceReport(() => financeReport('My KPIs', shown, [
      ['KPI', 'name'], ['Status', 'status'], ['Target', 'target'], ['Current', 'currentValue'],
      ['Unit', 'unit'], ['Achievement %', k => Math.round((k.currentValue / k.target) * 100)],
      ['Due Date', 'dueDate'], ['Year', 'year'],
    ]));
    const save = () => {
      if (!f.name) return;
      const ach = Math.round((f.currentValue / f.target) * 100);
      const st = ach >= 80 ? 'On Target' : ach >= 50 ? 'Needs Improvement' : 'Critical';
      if (editId) { setKpis(prev => prev.map(k => k.id === editId ? { ...k, ...f, status: st as EmpKPI['status'] } : k)); }
      else { setKpis(prev => [{ ...f, status: st as EmpKPI['status'], id: uid() } as EmpKPI, ...prev]); }
      setShowF(null); setEditId(null);
    };
    return <div>
      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search KPI…" />
        <select className="form-select pa-filter" value={selDept} onChange={e => setSelDept(e.target.value)} aria-label="Filter KPIs by status"><option value="">All</option><option>On Target</option><option>Needs Improvement</option><option>Critical</option></select>
        <button className="btn-primary btn-sm" onClick={() => { setF({ name: '', target: 100, currentValue: 0, unit: '%', dueDate: '', status: 'On Target', monthlyValues: [], year: 2026, description: '', files: [] }); setShowF('kpi'); setEditId(null); }}>+ New KPI</button>
      </PageActionBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
        {shown.map(k => {
          const ach = Math.round((k.currentValue / k.target) * 100);
          const col = ach >= 80 ? '#1F6E43' : ach >= 50 ? '#C46A34' : '#A32A22';
          return <div key={k.id} className="card" style={{ padding: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{k.name}</span>
              <span style={{ fontSize: ach >= 80 ? 18 : ach >= 50 ? 18 : 18 }}>{ach >= 80 ? '' : ach >= 50 ? '' : ''}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-sub)', marginBottom: 6 }}>
              <span>Target: {num(k.target)}{k.unit}</span><span>Current: {num(k.currentValue)}{k.unit}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <div style={{ flex: 1, height: 6, background: 'var(--input-bg)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: Math.min(ach, 100) + '%', background: col, borderRadius: 3 }} />
              </div>
              <span style={{ fontSize: 14, fontWeight: 800, color: col }}>{ach}%</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-sub)' }}>
              <span className="badge" style={{ background: col + '18', color: col, fontSize: 12 }}>{k.status}</span>
              <span> {k.dueDate || 'N/A'}</span>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              <button className="btn-sm" title="Edit" aria-label="Edit" style={{ background: 'var(--fac-primary)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { setEditId(k.id); setF({ name: k.name, target: k.target, currentValue: k.currentValue, unit: k.unit, dueDate: k.dueDate, status: k.status, monthlyValues: k.monthlyValues, year: k.year, description: (k as any).description || '', files: (k as any).files || [] }); setShowF('kpi'); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
              <button className="btn-sm" title="Delete" aria-label="Delete" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) setKpis(prev => prev.filter(x => x.id !== k.id)); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>
            </div>
          </div>;
        })}
      </div>
      {showF === 'kpi' && <FormModal title={editId ? 'Edit KPI' : 'New KPI'} onClose={() => setShowF(null)} onSave={save}>
        <input className="form-input" placeholder="KPI Name" value={f.name} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ marginBottom: 8, fontSize: 12 }} />
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Target</label><input type="number" className="form-input" value={f.target} onChange={e => setF(p => ({ ...p, target: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Current</label><input type="number" className="form-input" value={f.currentValue} onChange={e => setF(p => ({ ...p, currentValue: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Unit</label><input className="form-input" placeholder="%" value={f.unit} onChange={e => setF(p => ({ ...p, unit: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Due Date</label><input type="date" className="form-input" value={f.dueDate} onChange={e => setF(p => ({ ...p, dueDate: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Year</label><input type="number" className="form-input" value={f.year} onChange={e => setF(p => ({ ...p, year: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={f.description} onChange={e => setF(p => ({...p, description: e.target.value}))} placeholder="Describe in detail" /></div>
        <FileUpload files={f.files} setFiles={(fn) => setF(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files) : fn }))} color="#005172" />
      </FormModal>}
    </div>;
  }

  // ─── STRATEGIC TASKS ───────────────────────────────────────
  function TasksView() {
    const [f, setF] = useState({ title: '', description: '', type: 'Strategic Task' as string, dueDate: '', progress: 0, status: 'Assigned' as string, extensionReason: '', completionReport: '', files: [] as Attachment[] });
    const [query, setQuery] = useState('');
    const items = tasks.filter(t => !selDept || t.status === selDept);
    const shown = filterByQuery(items, query);
    useFinanceReport(() => financeReport('Strategic Tasks', shown, [
      ['Task', 'title'], ['Description', 'description'], ['Type', 'type'], ['Status', 'status'],
      ['Progress %', 'progress'], ['Due', 'dueDate'], ['Extension Reason', 'extensionReason'],
    ]));
    const save = () => {
      if (!f.title) return;
      if (editId) { setTasks(prev => prev.map(t => t.id === editId ? { ...t, ...f, type: f.type as StrategicTask['type'], status: f.status as StrategicTask['status'] } : t)); }
      else { setTasks(prev => [{ ...f, type: f.type as StrategicTask['type'], status: f.status as StrategicTask['status'], id: uid(), documents: [], createdAt: now() } as StrategicTask, ...prev]); }
      setShowF(null); setEditId(null);
    };
    return <div>
      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search task, type, status…" />
        <select className="form-select pa-filter" value={selDept} onChange={e => setSelDept(e.target.value)} aria-label="Filter tasks by status"><option value="">All</option><option>Assigned</option><option>Accepted</option><option>In Progress</option><option>Completed</option><option>Extension Requested</option></select>
      </PageActionBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {shown.map(t => <div key={t.id} className="card" style={{ padding: 14, borderLeft: `4px solid ${hc(t.status)}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span className="badge" style={{ background: hc(t.type) + '18', color: hc(t.type), fontSize: 12 }}>{t.type}</span>
            <span className="badge" style={{ background: hc(t.status) + '18', color: hc(t.status), fontSize: 12 }}>{t.status}</span>
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{t.title}</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{t.description?.slice(0, 80)}</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}> {t.dueDate}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <div style={{ flex: 1, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: t.progress + '%', background: hc(t.status), borderRadius: 2 }} />
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: hc(t.status) }}>{t.progress}%</span>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {t.status === 'Assigned' && <button className="btn-sm" style={{ background: '#126B93', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => setTasks(prev => prev.map(x => x.id === t.id ? { ...x, status: 'Accepted' as StrategicTask['status'] } : x))}>✓ Accept</button>}
            {t.status !== 'Completed' && <button className="btn-sm" title="Edit" aria-label="Edit" style={{ background: 'var(--fac-primary)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { setEditId(t.id); setF({ title: t.title, description: t.description, type: t.type, dueDate: t.dueDate, progress: t.progress, status: t.status, extensionReason: t.extensionReason, completionReport: t.completionReport, files: (t as any).files || [] }); setShowF('task'); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>}
            {t.status !== 'Completed' && <button className="btn-sm" style={{ background: 'var(--fac-accent)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => setTasks(prev => prev.map(x => x.id === t.id ? { ...x, progress: Math.min(100, x.progress + 10), status: x.progress + 10 >= 100 ? 'Completed' as StrategicTask['status'] : 'In Progress' as StrategicTask['status'] } : x))}>+10%</button>}
          </div>
        </div>)}
      </div>
      {showF === 'task' && <FormModal title={editId ? 'Update Task' : 'New Strategic Task'} onClose={() => setShowF(null)} onSave={save}>
        <input className="form-input" placeholder="Task Title" value={f.title} onChange={e => setF(p => ({ ...p, title: e.target.value }))} style={{ marginBottom: 8, fontSize: 12 }} />
        <textarea className="form-input" placeholder="Description" value={f.description} onChange={e => setF(p => ({ ...p, description: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 50 }} />
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Type</label><select className="form-select" value={f.type} onChange={e => setF(p => ({ ...p, type: e.target.value }))} style={{ fontSize: 12 }}><option>Strategic Task</option><option>Strategic Initiative</option><option>Improvement Action</option><option>Performance Action</option><option>Department Deliverable</option></select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Due</label><input type="date" className="form-input" value={f.dueDate} onChange={e => setF(p => ({ ...p, dueDate: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Progress %</label><input type="number" className="form-input" value={f.progress} onChange={e => setF(p => ({ ...p, progress: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Status</label><select className="form-select" value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}><option>Assigned</option><option>Accepted</option><option>In Progress</option><option>Completed</option><option>Extension Requested</option></select></div></div>
        {(f.status === 'Extension Requested' || editId) && <textarea className="form-input" placeholder="Extension Reason" value={f.extensionReason} onChange={e => setF(p => ({ ...p, extensionReason: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />}
        {f.status === 'Completed' && <textarea className="form-input" placeholder="Completion Report" value={f.completionReport} onChange={e => setF(p => ({ ...p, completionReport: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />}
        <FileUpload files={f.files} setFiles={(fn) => setF(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files) : fn }))} color="#005172" />
      </FormModal>}
    </div>;
  }

  // ─── PERFORMANCE REVIEW ────────────────────────────────────
  function ReviewsView() {
    const [f, setF] = useState({ type: 'Quarterly' as string, quarter: 1, year: 2026, achievements: '', challenges: '', improvements: '', managerFeedback: '', employeeComments: '', finalScore: 0, strategicContributionScore: 0, promotionRecommendations: '', developmentPlan: '', description: '', status: 'Draft' as string, files: [] as Attachment[] });
    const items = reviews.filter(r => !selDept || r.status === selDept);
    const [query, setQuery] = useState('');
    const shown = filterByQuery(items, query);
    useFinanceReport(() => financeReport('Performance Reviews', shown, [
      ['Type', 'type'], ['Quarter', 'quarter'], ['Year', 'year'], ['Status', 'status'],
      ['Final Score %', 'finalScore'], ['Strategic Contribution %', 'strategicContributionScore'],
      ['Achievements', 'achievements'], ['Challenges', 'challenges'], ['Improvements', 'improvements'],
    ]));
    const save = () => {
      if (editId) { setReviews(prev => prev.map(r => r.id === editId ? { ...r, ...f, status: f.status as PerfReview['status'], type: f.type as PerfReview['type'] } : r)); }
      else { setReviews(prev => [{ ...f, status: f.status as PerfReview['status'], type: f.type as PerfReview['type'], id: uid() } as PerfReview, ...prev]); }
      setShowF(null); setEditId(null);
    };
    return <div>
      <PageActionBar>
        <ActionSearch value={query} onChange={setQuery} placeholder="Search review, achievements…" />
        <select className="form-select pa-filter" value={selDept} onChange={e => setSelDept(e.target.value)} aria-label="Filter reviews by status"><option value="">All</option><option>Draft</option><option>Submitted</option><option>Reviewed</option><option>Completed</option></select>
        <button className="btn-primary btn-sm" onClick={() => { setF({ type: 'Quarterly', quarter: 1, year: 2026, achievements: '', challenges: '', improvements: '', managerFeedback: '', employeeComments: '', finalScore: 0, strategicContributionScore: 0, promotionRecommendations: '', developmentPlan: '', description: '', status: 'Draft', files: [] }); setShowF('rev'); setEditId(null); }}>+ New Review</button>
      </PageActionBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
        {shown.map(r => <div key={r.id} className="card" style={{ padding: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="badge" style={{ background: hc(r.type) + '18', color: hc(r.type), fontSize: 12 }}>{r.type} {r.quarter ? `Q${r.quarter}` : ''} {r.year}</span>
            <span className="badge" style={{ background: hc(r.status) + '18', color: hc(r.status), fontSize: 12 }}>{r.status}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
            <div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Final Score</div><div style={{ fontSize: 20, fontWeight: 800, color: r.finalScore >= 80 ? '#1F6E43' : r.finalScore >= 60 ? '#C46A34' : '#A32A22' }}>{r.finalScore}%</div></div>
            <div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Strategic Contribution</div><div style={{ fontSize: 20, fontWeight: 800, color: '#0A3E56' }}>{r.strategicContributionScore}%</div></div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}> {r.achievements?.slice(0, 60) || 'No achievements recorded'}</div>
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            <button className="btn-sm" title="Edit" aria-label="Edit" style={{ background: 'var(--fac-primary)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { setEditId(r.id); setF({ type: r.type, quarter: r.quarter || 1, year: r.year, achievements: r.achievements, challenges: r.challenges, improvements: r.improvements, managerFeedback: r.managerFeedback, employeeComments: r.employeeComments, finalScore: r.finalScore, strategicContributionScore: r.strategicContributionScore, promotionRecommendations: r.promotionRecommendations, developmentPlan: r.developmentPlan, description: (r as any).description || '', status: r.status, files: (r as any).files || [] }); setShowF('rev'); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>
            <button className="btn-sm" title="Delete" aria-label="Delete" style={{ background: 'var(--fac-danger)', color: '#fff', fontSize: 12, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) setReviews(prev => prev.filter(x => x.id !== r.id)); }}><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>
          </div>
        </div>)}
      </div>
      {showF === 'rev' && <FormModal title={editId ? 'Edit Review' : 'New Performance Review'} onClose={() => setShowF(null)} onSave={save}>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Type</label><select className="form-select" value={f.type} onChange={e => setF(p => ({ ...p, type: e.target.value }))} style={{ fontSize: 12 }}><option>Quarterly</option><option>Annual</option></select></div>
          {f.type === 'Quarterly' && <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Quarter</label><select className="form-select" value={f.quarter} onChange={e => setF(p => ({ ...p, quarter: Number(e.target.value) }))} style={{ fontSize: 12 }}><option value={1}>Q1</option><option value={2}>Q2</option><option value={3}>Q3</option><option value={4}>Q4</option></select></div>}
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Year</label><input type="number" className="form-input" value={f.year} onChange={e => setF(p => ({ ...p, year: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <textarea className="form-input" placeholder="Achievements" value={f.achievements} onChange={e => setF(p => ({ ...p, achievements: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <textarea className="form-input" placeholder="Challenges" value={f.challenges} onChange={e => setF(p => ({ ...p, challenges: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <textarea className="form-input" placeholder="Areas for Improvement" value={f.improvements} onChange={e => setF(p => ({ ...p, improvements: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Final Score %</label><input type="number" className="form-input" value={f.finalScore} onChange={e => setF(p => ({ ...p, finalScore: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 12 }}>Strategic Contribution %</label><input type="number" className="form-input" value={f.strategicContributionScore} onChange={e => setF(p => ({ ...p, strategicContributionScore: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <textarea className="form-input" placeholder="Manager Feedback" value={f.managerFeedback} onChange={e => setF(p => ({ ...p, managerFeedback: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <textarea className="form-input" placeholder="Employee Comments" value={f.employeeComments} onChange={e => setF(p => ({ ...p, employeeComments: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <textarea className="form-input" placeholder="Promotion Recommendations" value={f.promotionRecommendations} onChange={e => setF(p => ({ ...p, promotionRecommendations: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <textarea className="form-input" placeholder="Development Plan" value={f.developmentPlan} onChange={e => setF(p => ({ ...p, developmentPlan: e.target.value }))} style={{ marginBottom: 8, fontSize: 12, minHeight: 40 }} />
        <select className="form-select" value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12, width: '100%' }}><option>Draft</option><option>Submitted</option><option>Reviewed</option><option>Completed</option></select>
        <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={f.description} onChange={e => setF(p => ({...p, description: e.target.value}))} placeholder="Describe in detail" /></div>
        <FileUpload files={f.files} setFiles={(fn) => setF(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files) : fn }))} color="#005172" />
      </FormModal>}
    </div>;
  }

  // ─── RECOGNITION & LEADERBOARD ─────────────────────────────
  function RecognitionView() {
    const leaderboard = [
      { rank: 1, name: 'Ahmed Al Mansouri', dept: 'Strategy', score: 96, award: 'Top Performer' },
      { rank: 2, name: 'Fatima Al Zahra', dept: 'Finance', score: 92, award: 'Strategic Champion' },
      { rank: 3, name: 'Khalid Al Rashid', dept: 'IT', score: 89, award: 'Innovation Award' },
      { rank: 4, name: 'Mariam Al Ketbi', dept: 'Marketing', score: 87, award: 'KPI Achievement' },
      { rank: 5, name: 'Saeed Al Tenaiji', dept: 'Projects', score: 85, award: 'Department Excellence' },
    ];
    const awards = [
      { type: 'Top Performer', icon: '', desc: 'Highest overall performance score', count: 3 },
      { type: 'Strategic Champion', icon: '', desc: 'Best strategic alignment & contribution', count: 2 },
      { type: 'Innovation Award', icon: '', desc: 'Most innovative ideas implemented', count: 5 },
      { type: 'KPI Achievement', icon: '', desc: 'Consistent KPI target achievement', count: 4 },
      { type: 'Department Excellence', icon: '', desc: 'Best department performance', count: 1 },
    ];
    return <div>
      <div style={{ marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 4 }}> Recognition & Rewards</div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Celebrating excellence across the organization</div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 12 }}> Leaderboard</div>
          {leaderboard.map((l, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ fontSize: 24 }}>{['', '', '', '', ''][i]}</div>
            <div style={{ flex: 1 }}><div style={{ fontSize: 12, fontWeight: 700 }}>{l.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{l.dept} · {l.award}</div></div>
            <div style={{ fontSize: 20, fontWeight: 800, color: l.score >= 90 ? '#1F6E43' : l.score >= 80 ? '#126B93' : '#0A3E56' }}>{l.score}%</div>
          </div>)}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 12 }}> Award Categories</div>
          {awards.map((a, i) => <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 16 }}>{a.icon}</span>
            <div><div style={{ fontSize: 12, fontWeight: 700 }}>{a.type}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{a.desc}</div><span className="badge" style={{ background: '#00517218', color: 'var(--fac-primary)', fontSize: 12, marginTop: 2 }}>{a.count} awarded</span></div>
          </div>)}
        </div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 12 }}> Department Performance Ranking</div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table-wrap" style={{ fontSize: 12, width: '100%' }}>
            <thead><tr><th>Rank</th><th>Department</th><th>Goals</th><th>KPIs</th><th>Performance</th><th>Score</th></tr></thead>
            <tbody>{Object.entries(deptPerf).sort((a, b) => b[1].perf - a[1].perf).map(([dept, d], i) => (
              <tr key={dept}><td style={{ fontWeight: 700 }}>{['', '', '', ...[i + 1 + '']][i] || i + 1}</td><td>{dept}</td><td>{d.goals}%</td><td>{d.kpis}%</td><td>{d.perf}%</td>
                <td><div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}><div style={{ height: '100%', width: d.perf + '%', background: d.perf >= 85 ? '#1F6E43' : d.perf >= 70 ? '#C46A34' : '#A32A22', borderRadius: 2 }} /></div></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>;
  }

  // ─── MANAGER DASHBOARD ─────────────────────────────────────
  function ManagerView() {
    const teamMembers = [
      { name: 'Ahmed Al Mansouri', dept: 'Strategy', kpi: 94, tasks: 90, perf: 92, status: 'On Target' },
      { name: 'Noura Al Kaabi', dept: 'Strategy', kpi: 78, tasks: 85, perf: 81, status: 'Needs Improvement' },
      { name: 'Hamad Al Tenaiji', dept: 'Strategy', kpi: 65, tasks: 70, perf: 68, status: 'Critical' },
      { name: 'Mona Al Shamsi', dept: 'Strategy', kpi: 88, tasks: 92, perf: 90, status: 'On Target' },
      { name: 'Rashid Al Nuaimi', dept: 'Strategy', kpi: 72, tasks: 68, perf: 70, status: 'Needs Improvement' },
    ];
    const teamKpi = Math.round(teamMembers.reduce((s, m) => s + m.kpi, 0) / teamMembers.length);
    const teamPerf = Math.round(teamMembers.reduce((s, m) => s + m.perf, 0) / teamMembers.length);
    const onTarget = teamMembers.filter(m => m.status === 'On Target').length;
    const riskCount = teamMembers.filter(m => m.status === 'Critical').length;

    return <div>
      <div style={{ marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 4 }}> Manager Strategic Dashboard</div>
        <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Team performance overview and strategic contribution</div>
      </div>
      <DashboardMetricGrid style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 10, marginBottom: 16 }}>
        <StatTile icon={<Users size={18}/>} val={String(teamMembers.length)} lbl="Team Members" col="#0A3E56" />
        <StatTile icon={<Target size={18}/>} val={teamKpi + '%'} lbl="Team KPI Avg" col="#005172" />
        <StatTile icon={<TrendingUp size={18}/>} val={teamPerf + '%'} lbl="Team Performance" col="#1F6E43" />
        <StatTile icon={<CheckCircle2 size={18}/>} val={String(onTarget)} lbl="On Target" col="#126B93" />
        <StatTile icon={<AlertTriangle size={18}/>} val={String(riskCount)} lbl="Risk Areas" col="#A32A22" />
      </DashboardMetricGrid>
      <div className="card" style={{ padding: 16, marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 12 }}> Team Member Performance</div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table-wrap" style={{ fontSize: 12, width: '100%' }}>
            <thead><tr><th>Member</th><th>Dept</th><th>KPI</th><th>Tasks</th><th>Perf Score</th><th>Status</th></tr></thead>
            <tbody>{teamMembers.map((m, i) => (
              <tr key={i}>
                <td style={{ fontWeight: 600 }}>{m.name}</td><td>{m.dept}</td>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 4 }}><div style={{ width: 40, height: 4, background: 'var(--input-bg)', borderRadius: 2 }}><div style={{ height: '100%', width: m.kpi + '%', background: m.kpi >= 80 ? '#1F6E43' : m.kpi >= 60 ? '#C46A34' : '#A32A22', borderRadius: 2 }} /></div>{m.kpi}%</div></td>
                <td>{m.tasks}%</td><td><span style={{ fontWeight: 700, color: m.perf >= 80 ? '#1F6E43' : m.perf >= 60 ? '#C46A34' : '#A32A22' }}>{m.perf}%</span></td>
                <td><span className="badge" style={{ background: hc(m.status) + '18', color: hc(m.status), fontSize: 12 }}>{m.status === 'On Target' ? '' : m.status === 'Needs Improvement' ? '' : ''} {m.status}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 12 }}> Risk Areas</div>
          {teamMembers.filter(m => m.status !== 'On Target').map((m, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: m.status === 'Critical' ? 18 : 14 }}>{m.status === 'Critical' ? '' : ''}</span>
            <div style={{ flex: 1 }}><div style={{ fontSize: 12, fontWeight: 600 }}>{m.name}</div><div style={{ fontSize: 12, color: 'var(--text-sub)' }}>Score: {m.perf}% - Needs support</div></div>
          </div>)}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10, fontSize: 12 }}> Strategic Goal Progress</div>
          {STRATEGY_GOALS.slice(0, 4).map((g, i) => <div key={i} style={{ marginBottom: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
              <span>{g.title?.slice(0, 30)}</span><span style={{ fontWeight: 700 }}>{g.progress}%</span>
            </div>
            <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: g.progress + '%', background: g.progress >= 70 ? '#1F6E43' : g.progress >= 40 ? '#C46A34' : '#A32A22', borderRadius: 2 }} />
            </div>
          </div>)}
        </div>
      </div>
    </div>;
  }

  // ─── RENDER ────────────────────────────────────────────────
  return (
    <div id="module">
      <ModuleShell moduleId="employee-strategy" nav={sidebar()}>
        {menu === 'dashboard' && <DashboardView />}
        {menu === 'objectives' && <ObjectivesView />}
        {menu === 'kpis' && <KPIsView />}
        {menu === 'tasks' && <TasksView />}
        {menu === 'reviews' && <ReviewsView />}
        {menu === 'recognition' && <RecognitionView />}
        {menu === 'manager' && <ManagerView />}
        {menu === 'calendar' && (
          <CalendarView
            moduleName="Employee Strategy"
            lsKey="empstrat_calendar"
            eventTypes={[
              { type: 'Review', color: '#0A3E56', icon: '' },
              { type: 'KPI Due', color: '#A85622', icon: '' },
              { type: 'Training', color: '#126B93', icon: '' },
              { type: 'Meeting', color: '#005172', icon: '' },
            ]}
          />
        )}
      </ModuleShell>
    </div>
  );
}
