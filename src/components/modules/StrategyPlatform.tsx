'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { Target, Activity, Building2, BarChart3, TrendingUp, Award, ShieldAlert, CheckCircle, Clock, AlertCircle, Plus, Lightbulb, Gauge, Users } from 'lucide-react';
import {
  STRATEGY_GOALS, STRATEGY_INITIATIVES, STRATEGY_KPIS,
  STRATEGY_NOTIFICATIONS, STRATEGY_AUDIT_LOGS,
  STRATEGY_DEPARTMENTS, STRATEGY_USERS,
} from '@/data/strategy';
import type { StrategyGoal, StrategyInitiative, StrategyKPI, StrategyNotification, AuditLogEntry, GoalStatus } from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import KPIReport from '@/components/ui/KPIReport';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import { OPS_FRAMEWORK_SEED } from '@/data/ops_framework';

type MenuId = 'dashboard' | 'strategic' | 'goals' | 'initiatives' | 'kpis' | 'organization' | 'operations' | 'processes' | 'improvement' | 'excellence' | 'risks' | 'digital' | 'innovation' | 'maturity' | 'compliance' | 'reports' | 'calendar' | 'evidence';

const BRAND = { burnt: '#A85622', olive: '#4B471A', teal: '#005172', beige: '#DAD7CB', navy: '#1E293B', slate: '#334155', crimson: '#B83030', amber: '#EA580C', green: '#1A6B4A', indigo: '#6366F1' };

const SC: Record<string, string> = {
  'Not Started': '#6B7280', 'In Progress': '#005172', 'Completed': '#1A6B4A', 'On Hold': '#B83030',
  'Draft': '#6B7280', 'Under Review': '#EA580C', 'Approved': '#005172', 'Archived': '#6B7280',
  'Critical': '#B83030', 'High': '#EA580C', 'Medium': '#6E6A28', 'Low': '#6B7280',
  'Green': '#1A6B4A', 'Yellow': '#EA580C', 'Red': '#B83030',
  'Submitted': '#6366F1', 'Evaluation': '#EA580C', 'Implementation': '#005172', 'Closure': '#1A6B4A',
};
const hc = (s: string) => SC[s] || '#6B7280';

const FONT = "'Futura', 'Segoe UI', system-ui, sans-serif";

const MNT_OVERLAY = 'radial-gradient(ellipse at 20% 0%, rgba(0,81,114,0.03) 0%, transparent 70%), radial-gradient(ellipse at 80% 100%, rgba(168,86,34,0.02) 0%, transparent 70%)';

const MENU: { id: MenuId; l: string; group: string; icon: string }[] = [
  { id: 'dashboard', l: 'Manager Dashboard', group: 'main', icon: '\u25C8' },

  { id: 'strategic', l: 'Strategic Planning', group: 'planning', icon: '\u25C6' },
  { id: 'goals', l: 'Strategic Goals', group: 'planning', icon: '\uD83C\uDFAF' },
  { id: 'initiatives', l: 'Strategic Initiatives', group: 'planning', icon: '\u26A1' },
  { id: 'kpis', l: 'KPI Management', group: 'planning', icon: '\uD83D\uDCCA' },
  { id: 'evidence', l: 'All Department KPIs', group: 'planning', icon: '\uD83D\uDCC1' },
  { id: 'organization', l: 'Org Structure', group: 'org', icon: '\uD83C\uDFDB' },
  { id: 'operations', l: 'Operations', group: 'org', icon: '\u2699' },
  { id: 'processes', l: 'Process Management', group: 'org', icon: '\uD83D\uDD04' },
  { id: 'improvement', l: 'Improvement', group: 'excellence', icon: '\uD83D\uDCC8' },
  { id: 'excellence', l: 'Operational Excellence', group: 'excellence', icon: '\u2728' },
  { id: 'risks', l: 'Risk Management', group: 'excellence', icon: '\u26A0' },
  { id: 'digital', l: 'Digital Transformation', group: 'excellence', icon: '\uD83D\uDCBB' },
  { id: 'innovation', l: 'Innovation Hub', group: 'excellence', icon: '\uD83D\uDCA1' },
  { id: 'maturity', l: 'Maturity Assessment', group: 'reports', icon: '\uD83D\uDCCB' },
  { id: 'compliance', l: 'Compliance & Audit', group: 'reports', icon: '\u2705' },
  { id: 'reports', l: 'Reports & Analytics', group: 'reports', icon: '\uD83D\uDCD1' },
  { id: 'calendar', l: 'Calendar', group: 'reports', icon: '\uD83D\uDCC5' },
];

const GROUP_LABELS: Record<string, string> = {
  main: 'Home', planning: 'Strategic Planning', org: 'Organization',
  excellence: 'Excellence & Risk', reports: 'Reports',
};

function num(n: number) { return n.toLocaleString('en-US'); }
function nv(v: any, f = 0) { return typeof v === 'number' ? v : f; }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function today() { return new Date().toISOString().slice(0, 10); }

interface BizProcess { id: string; name: string; dept: string; owner: string; desc: string; inputs: string; outputs: string; status: 'Draft' | 'Under Review' | 'Approved' | 'Archived'; efficiency: number; sla: number; slaCompliance: number; cycleTime: number; updated: string; }
interface Improvement { id: string; title: string; currentSituation: string; proposedImprovement: string; expectedBenefits: string; dept: string; costSaving: number; status: string; created: string; }
interface Risk { id: string; name: string; category: 'Strategic' | 'Financial' | 'Operational' | 'Process'; level: 'Low' | 'Medium' | 'High' | 'Critical'; probability: number; impact: number; owner: string; mitigation: string; status: string; impactDesc?: string; procedures?: string; followUp?: string; }
interface Innovation { id: string; title: string; idea: string; submitter: string; dept: string; benefits: string; status: string; created: string; }
interface OpPlan { id: string; dept: string; activity: string; planned: number; completed: number; delayed: number; cancelled: number; month: string; }

const PctCircle = ({ pct, color, size = 56, strokeW = 4 }: { pct: number; color: string; size?: number; strokeW?: number }) => {
  const r = (size - strokeW * 2) / 2; const circ = 2 * Math.PI * r;
  return <div style={{ width: size, height: size, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <svg width={size} height={size} style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={strokeW} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={strokeW} strokeLinecap="round" strokeDasharray={`${circ * pct / 100} ${circ}`} />
    </svg>
    <span style={{ fontSize: size * 0.22, fontWeight: 800, color }}>{pct}%</span>
  </div>;
};

const Tbl = ({ h, rows }: { h: string[]; rows: any[][] }) => (
  <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
    <thead><tr style={{ background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, color: '#fff' }}>{h.map(hh => <th key={hh} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>{hh}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>{r.map((c: any, j: number) => <td key={j} style={{ padding: '6px 10px' }}>{c}</td>)}</tr>)}</tbody>
  </table></div>
);

function FormModal({ title, onClose, onSave, children }: { title: string; onClose: () => void; onSave: () => void; children: React.ReactNode }) {
  return <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={onClose}>
    <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 450, maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.15)', border: '1px solid var(--card-border)' }} onClick={e => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: BRAND.teal }}>{title}</div>

      </div>
      {children}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
        <button className="btn-sm" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-sub)' }} onClick={onClose}>Cancel</button>
        <button className="btn-sm" style={{ background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, color: '#fff' }} onClick={onSave}>Save</button>
      </div>
    </div>
  </div>;
}


function Sidebar({ menu, setMenu, userName }: { menu: MenuId; setMenu: (m: MenuId) => void; userName: string }) {
  const icon = (id: MenuId) => {
    switch (id) {
      case 'dashboard': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="6" height="6" rx="1"/><rect x="12" y="2" width="6" height="6" rx="1"/><rect x="2" y="12" width="6" height="6" rx="1"/><rect x="12" y="12" width="6" height="6" rx="1"/></svg>;
      case 'strategic': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><polygon points="10 2 3 7 10 12 17 7 10 2"/><polyline points="3 14 10 19 17 14"/><polyline points="3 10 10 15 17 10"/></svg>;
      case 'goals': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="10" cy="10" r="8"/><circle cx="10" cy="10" r="5"/><circle cx="10" cy="10" r="2" fill="currentColor"/></svg>;
      case 'initiatives': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><polygon points="4 2 18 10 4 18 4 2"/></svg>;
      case 'kpis': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><line x1="3" y1="16" x2="3" y2="8"/><line x1="10" y1="16" x2="10" y2="4"/><line x1="17" y1="16" x2="17" y2="11"/></svg>;
      case 'evidence': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 6h4l1-2h5a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6z"/></svg>;
      case 'organization': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="12" y="3" width="5" height="5" rx="1"/><rect x="3" y="12" width="5" height="6" rx="1"/><rect x="12" y="12" width="5" height="6" rx="1"/></svg>;
      case 'operations': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="10" cy="10" r="3"/><path d="M10 4V2M10 18v-2M4 10H2M18 10h-2M5.3 5.3L4 4M15.7 15.7l-1.3-1.3M5.3 14.7L4 16M15.7 4.3l-1.3 1.3"/></svg>;
      case 'processes': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 5h12a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1H2"/><path d="M6 10v3a1 1 0 0 0 1 1h3"/><polyline points="14 12 17 15 14 18"/></svg>;
      case 'improvement': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><polyline points="18 4 11 11 8 8 2 14"/><polyline points="13 4 18 4 18 9"/></svg>;
      case 'excellence': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><polygon points="10 2 12.5 7.5 18 8.5 14 12.5 15 18 10 15.5 5 18 6 12.5 2 8.5 7.5 7.5 10 2"/></svg>;
      case 'risks': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 2l7 4v5c0 4-3 7-7 8-4-1-7-4-7-8V6l7-4z"/><circle cx="10" cy="12" r="1" fill="currentColor"/><line x1="10" y1="8" x2="10" y2="10"/></svg>;
      case 'digital': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="4" y="3" width="12" height="10" rx="1.5"/><path d="M7 17h6M10 15v2"/></svg>;
      case 'innovation': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 2v2M10 14v2M4 8H2M18 8h-2M5.3 5.3l-1-1M15.7 15.7l-1-1M15.7 5.3l-1 1M5.3 14.7l-1 1"/><circle cx="10" cy="9" r="4"/></svg>;
      case 'maturity': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="5" y="3" width="10" height="14" rx="1"/><path d="M7 9l2 2 4-4"/></svg>;
      case 'compliance': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 18s5-3 5-7V6l-5-2-5 2v5c0 4 5 7 5 7z"/><path d="M7.5 10l2 2 3-3"/></svg>;
      case 'reports': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 3h6l4 4v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><polyline points="11 3 11 7 15 7"/></svg>;
      case 'calendar': return <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="3" width="16" height="15" rx="1.5"/><line x1="2" y1="8" x2="18" y2="8"/><path d="M6 1v3M14 1v3"/></svg>;
      default: return null;
    }
  };
  return (
    <nav className="module-nav">
      <div style={{ background: `linear-gradient(135deg, ${BRAND.teal}, #003D55)`, borderRadius: 10, padding: 14, marginBottom: 8, color: '#fff', position: 'relative', overflow: 'hidden' }}>
        <svg style={{ position: 'absolute', right: -10, bottom: -10, opacity: 0.08, width: 100, height: 60 }} viewBox="0 0 100 60">
          <path d="M0 40 Q20 5 40 25 Q55 10 70 20 Q85 0 100 15 L100 60 L0 60 Z" fill="#fff" />
        </svg>
        <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: 0.3, position: 'relative' }}>Fujairah Adventure</div>
        <div style={{ fontSize: 9, opacity: 0.75, marginTop: 1, position: 'relative' }}>Strategy & Performance Management</div>
      </div>
      {Object.entries(GROUP_LABELS).map(([gid, glabel]) => {
        const items = MENU.filter(m => m.group === gid);
        return (
          <div key={gid}>
            <div className="mn-label">{glabel}</div>
            {items.map(m => (
              <div key={m.id} className={`mn-item${menu === m.id ? ' active' : ''}`} onClick={() => setMenu(m.id)}>
                {icon(m.id)}
                <span>{m.l}</span>
              </div>
            ))}
          </div>
        );
      })}
    </nav>
  );
}


export default function StrategyPlatform() {
  const ctx = useERP();
  const { currentUser, lang, employees } = ctx;

  const [menu, setMenu] = useState<MenuId>('dashboard');
  const [filterS, setFilterS] = useState('');
  const [showFacKpi, setShowFacKpi] = useState(false);

  const loadP = <T,>(key: string, fb: T): T => { try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fb; } catch { return fb; } };
  const saveP = (key: string, d: any) => { try { localStorage.setItem(key, JSON.stringify(d)); } catch {} };

  const LS = {
    GOALS: 'sp_goals', INITS: 'sp_inits', KPIS: 'sp_kpis', NOTIFS: 'sp_notifs', AUDIT: 'sp_audit',
    PROCS: 'sp_processes', IMPS: 'sp_improvements', RISKS: 'sp_risks', INNOV: 'sp_innovations', OPS: 'sp_operations',
  };

  /* Clear stale dummy data from localStorage on first load */
  useEffect(() => {
    try {
      Object.entries({ [LS.GOALS]: STRATEGY_GOALS, [LS.INITS]: STRATEGY_INITIATIVES, [LS.KPIS]: STRATEGY_KPIS, [LS.NOTIFS]: STRATEGY_NOTIFICATIONS, [LS.AUDIT]: STRATEGY_AUDIT_LOGS }).forEach(([key, seed]) => {
        if (!Array.isArray(seed) || seed.length === 0) {
          const stored = localStorage.getItem(key);
          if (stored) {
            const parsed = JSON.parse(stored);
            if (Array.isArray(parsed) && parsed.length > 0) { localStorage.removeItem(key); }
          }
        }
      });
    } catch {}
  }, []);

  const [goals, setGoals] = useState<StrategyGoal[]>(() => loadP(LS.GOALS, STRATEGY_GOALS));
  const [initiatives, setInits] = useState<StrategyInitiative[]>(() => loadP(LS.INITS, STRATEGY_INITIATIVES));
  const [kpis, setKpis] = useState<StrategyKPI[]>(() => loadP(LS.KPIS, STRATEGY_KPIS));
  const [notifs, setNotifs] = useState<StrategyNotification[]>(() => loadP(LS.NOTIFS, STRATEGY_NOTIFICATIONS));
  const [auditLogs, setAudit] = useState<AuditLogEntry[]>(() => loadP(LS.AUDIT, STRATEGY_AUDIT_LOGS));
  const [processes, setProcs] = useState<BizProcess[]>(() => loadP(LS.PROCS, []));
  const [improvements, setImps] = useState<Improvement[]>(() => loadP(LS.IMPS, []));
  const [risks, setRisks] = useState<Risk[]>(() => loadP(LS.RISKS, []));
  const [innovations, setInns] = useState<Innovation[]>(() => loadP(LS.INNOV, []));
  const [operations, setOps] = useState<OpPlan[]>(() => loadP(LS.OPS, []));
  const [showF, setShowF] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [attachData, setAttachData] = useState<Record<string, { name: string; type: string; data: string; date: string }[]>>(() => loadP('sp_attach', {}));
  const [attachModal, setAttachModal] = useState<{ key: string; label: string } | null>(null);
  const [detailItem, setDetailItem] = useState<{ type: string; data: any } | null>(null);
  const [detailTab, setDetailTab] = useState<'info' | 'attachments'>('info');
  const [readingDrawer, setReadingDrawer] = useState(false);
  const [formFile, setFormFile] = useState<{ file: File; dataUrl: string } | null>(null);

  useEffect(() => { saveP(LS.GOALS, goals); }, [goals]);
  useEffect(() => { saveP(LS.INITS, initiatives); }, [initiatives]);
  useEffect(() => { saveP(LS.KPIS, kpis); }, [kpis]);
  useEffect(() => { saveP(LS.NOTIFS, notifs); }, [notifs]);
  useEffect(() => { saveP(LS.AUDIT, auditLogs); }, [auditLogs]);
  useEffect(() => { saveP(LS.PROCS, processes); }, [processes]);
  useEffect(() => { saveP(LS.IMPS, improvements); }, [improvements]);
  useEffect(() => { saveP(LS.RISKS, risks); }, [risks]);
  useEffect(() => { saveP(LS.INNOV, innovations); }, [innovations]);
  useEffect(() => { saveP(LS.OPS, operations); }, [operations]);
  useEffect(() => { saveP('sp_attach', attachData); }, [attachData]);

  if (!currentUser) return null;

  const unreadN = notifs.filter(n => !n.read).length;

  const gStats = useMemo(() => ({
    total: goals.length, ip: goals.filter(g => g.status === 'In Progress').length, done: goals.filter(g => g.status === 'Completed').length,
    avgP: Math.round(goals.reduce((s, g) => s + g.progress, 0) / (goals.length || 1)),
  }), [goals]);

  const iStats = useMemo(() => ({
    total: initiatives.length, ip: initiatives.filter(i => i.status === 'In Progress').length, done: initiatives.filter(i => i.status === 'Completed').length,
    budget: initiatives.reduce((s, i) => s + i.budget, 0), spent: initiatives.reduce((s, i) => s + i.spent, 0),
  }), [initiatives]);

  const kStats = useMemo(() => ({
    total: kpis.length, onTarget: kpis.filter(k => k.currentValue >= k.targetValue).length,
    avgAch: kpis.length ? Math.round(kpis.reduce((s, k) => s + k.achievementPct, 0) / kpis.length) : 0,
  }), [kpis]);

  const orgScore = Math.round((gStats.avgP * 0.3) + (kStats.avgAch * 0.3) + (processes.length ? Math.round(processes.reduce((s, p) => s + p.efficiency, 0) / processes.length) * 0.2 : 0) + (risks.filter(r => r.level !== 'Critical').length / (risks.length || 1)) * 100 * 0.2);
  const opScore = operations.length ? Math.round(operations.reduce((s, o) => s + (o.delayed + o.cancelled > 0 ? 60 : 90), 0) / operations.length) : 0;

  const visionIdx = kpis.length ? Math.round(kpis.reduce((s, k) => s + k.achievementPct, 0) / kpis.length) : 0;
  const commitIdx = Math.round((visionIdx * 0.6) + (orgScore * 0.4));

  const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
  const addAudit = (a: string, d: string) => setAudit(prev => [{ id: uid(), action: a, user: currentUser?.name || 'System', date: now(), details: d, module: 'Strategy' }, ...prev]);

  const sb = (s: string) => <span className="badge" style={{ background: hc(s) + '18', color: hc(s), fontSize: 10, fontWeight: 700 }}>{s}</span>;

  const DEPTS = ['Strategy', 'Management', 'IT', 'Marketing', 'Projects', 'Finance', 'HR', 'Training', 'Rangers', 'Permits', 'Assets', 'Destination'];
  const PROCESS_STATUSES: BizProcess['status'][] = ['Draft', 'Under Review', 'Approved', 'Archived'];
  const IMPROVEMENT_STATUSES = ['Submitted', 'Review', 'Evaluation', 'Approval', 'Implementation', 'Closure'];
  const RISK_LEVELS: Risk['level'][] = ['Low', 'Medium', 'High', 'Critical'];
  const INNOVATION_STATUSES = ['Submitted', 'Evaluation', 'Approved', 'Rejected', 'Implemented'];

  /* Attachment System */
  const getAttachments = (module: string, id: string) => attachData[`${module}_${id}`] || [];
  const addAttachment = (module: string, id: string, file: File, dataUrl: string) => {
    const key = `${module}_${id}`;
    setAttachData(prev => ({ ...prev, [key]: [...(prev[key] || []), { name: file.name, type: file.type, data: dataUrl, date: today() }] }));
  };
  const delAttachment = (module: string, id: string, idx: number) => {
    const key = `${module}_${id}`;
    setAttachData(prev => ({ ...prev, [key]: (prev[key] || []).filter((_, i) => i !== idx) }));
  };


  function FormFileUpload() {
    return <label style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', border: '2px dashed var(--border)', borderRadius: 8, cursor: 'pointer', fontSize: 10, color: 'var(--text-sub)', marginTop: 8 }}>
      {formFile ? <span>📎 {formFile.file.name}</span> : '+ Upload Attachment'}
      <input type="file" accept=".pdf,.docx,.xlsx,.xls,.jpg,.jpeg,.png" style={{ display: 'none' }} onChange={e => {
        const f = e.target.files?.[0];
        if (f) { const r = new FileReader(); r.onload = () => setFormFile({ file: f, dataUrl: r.result as string }); r.readAsDataURL(f); }
      }} />
      {formFile && <button type="button" style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', fontSize: 12 }} onClick={() => setFormFile(null)}>×</button>}
    </label>;
  }

  function AttachBtn({ mod, id, label }: { mod: string; id: string; label?: string }) {
    const files = getAttachments(mod, id);
    return (
      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', background: files.length ? '#dbeafe' : 'transparent', color: files.length ? '#1e40af' : 'var(--text-sub)' }}
        onClick={() => setAttachModal({ key: `${mod}_${id}`, label: label || id })}>
         {files.length > 0 ? files.length : ''}
      </button>
    );
  }

  const handleFileUpload = (key: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        import('xlsx').then(XLSX => {
          const data = XLSX.read(dataUrl, { type: 'base64' });
          const sheet = data.Sheets[data.SheetNames[0]];
          const json = XLSX.utils.sheet_to_json(sheet);
          if (json.length > 0) {
            addAttachment(key.split('_')[0], key.split('_')[1], file, dataUrl);
            setExcelPreview({ key, data: json as Record<string, unknown>[] });
          }
        }).catch(() => addAttachment(key.split('_')[0], key.split('_')[1], file, dataUrl));
      } else {
        addAttachment(key.split('_')[0], key.split('_')[1], file, dataUrl);
      }
    };
    if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) reader.readAsBinaryString(file);
    else reader.readAsDataURL(file);
  };
  const [excelPreview, setExcelPreview] = useState<{ key: string; data: Record<string, unknown>[] } | null>(null);

  function AttachModalView() {
    if (!attachModal) return null;
    const files = attachData[attachModal.key] || [];
    return <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={() => setAttachModal(null)}>
      <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 450, maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: BRAND.teal }}>Evidence: {attachModal.label}</div>

        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', border: '2px dashed var(--border)', borderRadius: 8, cursor: 'pointer', fontSize: 11, color: 'var(--text-sub)', marginBottom: 12 }}>
          + Upload Evidence (PDF, DOCX, XLSX, JPG, PNG)
          <input type="file" accept=".pdf,.docx,.xlsx,.xls,.jpg,.jpeg,.png" style={{ display: 'none' }} onChange={e => handleFileUpload(attachModal.key, e)} />
        </label>
        {files.length === 0 ? <div style={{ textAlign: 'center', padding: 20, color: 'var(--text-sub)', fontSize: 12 }}>No evidence attached</div> :
          files.map((f, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: 14 }}>{f.type.startsWith('image') ? '🖼' : f.type.includes('pdf') ? '📄' : f.name.endsWith('.xlsx') ? '📊' : '📎'}</span>
              <span style={{ fontWeight: 600 }}>{f.name}</span>
              <span style={{ color: 'var(--text-sub)', fontSize: 9 }}>{f.date}</span>
            </div>
            <button style={{ background: '#fee2e2', border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 9, color: '#B83030', cursor: 'pointer' }}
              onClick={() => { delAttachment(attachModal.key.split('_')[0], attachModal.key.split('_')[1], i); }}>×</button>
          </div>)}
        {excelPreview?.key === attachModal.key && <div style={{ marginTop: 8, padding: 8, background: '#f0fdf4', borderRadius: 6, fontSize: 10 }}>
          <strong>Excel Preview</strong> ({excelPreview.data.length} rows)
          <div style={{ maxHeight: 100, overflow: 'auto' }}><pre>{JSON.stringify(excelPreview.data.slice(0, 3), null, 1)}</pre></div>
        </div>}
      </div>
    </div>;
  }

  function DetailModal() {
    if (!detailItem) return null;
    const { type, data } = detailItem;
    const attachKey = `goal_${data.id}`;
    const files = attachData[attachKey] || [];
    return <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={() => setDetailItem(null)}>
      <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 500, maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: BRAND.teal }}>{data.title || data.name} <span style={{ fontSize: 10, color: 'var(--text-sub)', fontWeight: 400 }}>({type})</span></div>

        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 14, borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
          {(['info', 'attachments'] as const).map(tab => (
            <button key={tab} style={{ padding: '4px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', background: detailTab === tab ? BRAND.teal : 'transparent', color: detailTab === tab ? '#fff' : 'var(--text-sub)', fontSize: 11, fontWeight: 600 }}
              onClick={() => setDetailTab(tab)}>{tab === 'info' ? 'Details' : `Attachments (${files.length})`}</button>
          ))}
        </div>
        {detailTab === 'info' ? <div style={{ fontSize: 11, lineHeight: 1.6 }}>
          {Object.entries(data || {}).filter(([k]) => !['id', 'monthlyValues', 'months'].includes(k)).map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontWeight: 600, color: 'var(--text-sub)', textTransform: 'capitalize' }}>{k.replace(/([A-Z])/g, ' $1')}</span>
              <span>{String(v)}</span>
            </div>
          ))}
        </div> : <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', border: '2px dashed var(--border)', borderRadius: 8, cursor: 'pointer', fontSize: 11, color: 'var(--text-sub)', marginBottom: 12 }}>
            + Upload Evidence
            <input type="file" accept=".pdf,.docx,.xlsx,.xls,.jpg,.jpeg,.png" style={{ display: 'none' }} onChange={e => handleFileUpload(attachKey, e)} />
          </label>
          {files.map((f, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
            <span style={{ fontWeight: 600 }}>{f.name}</span>
            <button style={{ background: '#fee2e2', border: 'none', borderRadius: 4, padding: '2px 6px', fontSize: 9, color: '#B83030', cursor: 'pointer' }}
              onClick={() => delAttachment(attachKey.split('_')[0], attachKey.split('_')[1], i)}>×</button>
          </div>)}
        </div>}
      </div>
    </div>;
  }


  const renderContent = () => {
    switch (menu) {
    case 'dashboard': return <ExecutiveDashboardView />;

    case 'strategic': return <StrategicPlanningView />;
      case 'goals': return <GoalsView />;
      case 'initiatives': return <InitiativesView />;
      case 'kpis': return <KPIsView />;
      case 'organization': return <OrganizationView />;
      case 'operations': return <OperationsView />;
      case 'processes': return <ProcessView />;
      case 'improvement': return <ImprovementView />;
      case 'excellence': return <ExcellenceView />;
      case 'risks': return <RiskView />;
      case 'digital': return <DigitalView />;
      case 'innovation': return <InnovationView />;
      case 'maturity': return <MaturityView />;
      case 'compliance': return <ComplianceView />;
      case 'reports': return <ReportsView />;
      case 'evidence': return <KPIEvidenceView />;
      case 'calendar': return <CalendarView moduleName="Strategy" lsKey="strat_calendar" eventTypes={[{ type: 'Review', color: '#005172', icon: '' }, { type: 'Deadline', color: '#C53030', icon: '' }, { type: 'KPI Review', color: '#6366F1', icon: '' }, { type: 'Audit', color: '#1A6B4A', icon: '' }]} />;
      default: return null;
    }
  };

  /* ====== EXECUTIVE VISION DASHBOARD ====== */
  function ExecutiveDashboardView() {
    const alerts = [
      ...goals.filter(g => g.status === 'On Hold').map(g => ({ l: g.title, v: 'On Hold', s: 'Warning' })),
      ...kpis.filter(k => k.achievementPct < 50).map(k => ({ l: k.name, v: k.achievementPct + '%', s: 'Critical' })),
      ...risks.filter(r => r.level === 'Critical').map(r => ({ l: r.name, s: 'Critical', v: r.level })),
    ].slice(0, 6);

    const overdueCount = kpis.filter(k => {
      if (!k.frequency) return false;
      const freqMap: Record<string, number> = { Monthly: 30, Quarterly: 90, Semiannually: 180, Annually: 360 };
      const days = freqMap[k.frequency] || 90;
      const lastReading = k.lastReading || k.createdAt || today();
      const nextDue = new Date(lastReading);
      nextDue.setDate(nextDue.getDate() + days);
      return nextDue < new Date();
    }).length;

    const dueReadings = kpis.slice(0, 8).map(k => {
      const freqMap: Record<string, number> = { Monthly: 30, Quarterly: 90, Semiannually: 180, Annually: 360 };
      const days = freqMap[k.frequency] || 90;
      const last = k.lastReading || k.createdAt || today();
      const next = new Date(last);
      next.setDate(next.getDate() + days);
      const isOverdue = next < new Date();
      return { kpi: k, nextDate: next.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), isOverdue };
    });

    const orgUnits = [
      { name: 'Strategy & Innovation', score: kpis.filter(k => k.ownerDept === 'strategy' || k.ownerDept === 'Strategy').length ? Math.round(kpis.filter(k => k.ownerDept === 'strategy' || k.ownerDept === 'Strategy').reduce((s, k) => s + k.achievementPct, 0) / kpis.filter(k => k.ownerDept === 'strategy' || k.ownerDept === 'Strategy').length) : 0, color: BRAND.teal, icon: '\u25C6' },
      { name: 'Operations', score: kpis.filter(k => k.ownerDept === 'operations' || k.ownerDept === 'Operations').length ? Math.round(kpis.filter(k => k.ownerDept === 'operations' || k.ownerDept === 'Operations').reduce((s, k) => s + k.achievementPct, 0) / kpis.filter(k => k.ownerDept === 'operations' || k.ownerDept === 'Operations').length) : 0, color: BRAND.burnt, icon: '\u2699' },
      { name: 'Infrastructure Development', score: kpis.filter(k => k.ownerDept === 'IT' || k.ownerDept === 'Assets').length ? Math.round(kpis.filter(k => k.ownerDept === 'IT' || k.ownerDept === 'Assets').reduce((s, k) => s + k.achievementPct, 0) / kpis.filter(k => k.ownerDept === 'IT' || k.ownerDept === 'Assets').length) : 0, color: BRAND.olive, icon: '\uD83C\uDFD7' },
      { name: 'Support Services', score: kpis.filter(k => k.ownerDept === 'HR' || k.ownerDept === 'Finance').length ? Math.round(kpis.filter(k => k.ownerDept === 'HR' || k.ownerDept === 'Finance').reduce((s, k) => s + k.achievementPct, 0) / kpis.filter(k => k.ownerDept === 'HR' || k.ownerDept === 'Finance').length) : 0, color: BRAND.indigo, icon: '\uD83C\uDFDB' },
    ];

    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1.5, marginBottom: 4 }}>Organization Employee Dashboard</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: BRAND.teal }}>Fujairah Adventure Center</div>
          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 4 }}>Welcome, {currentUser?.name} — Strategic Performance at a Glance</div>
        </div>
        <div style={{ display: 'flex', gap: 20, alignItems: 'center' }}>
          <div style={{ textAlign: 'center' }}>
            <PctCircle pct={commitIdx} color={BRAND.teal} size={72} strokeW={5} />
            <div style={{ fontSize: 8, fontWeight: 700, color: BRAND.teal, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>Vision Achievement Commitment Index</div>
          </div>
          <div style={{ textAlign: 'center' }}>
            <PctCircle pct={visionIdx} color={BRAND.indigo} size={72} strokeW={5} />
            <div style={{ fontSize: 8, fontWeight: 700, color: BRAND.indigo, marginTop: 4, textTransform: 'uppercase', letterSpacing: 0.5 }}>Vision Achievement Index</div>
          </div>
        </div>
      </div>


      <div className="card" style={{ padding: 16, marginBottom: 16, background: `linear-gradient(135deg, ${BRAND.teal}06, ${BRAND.burnt}04)`, border: `1px solid ${BRAND.beige}`, position: 'relative', overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          {[
            { l: 'Founding Year', v: '2017', c: BRAND.teal },
            { l: 'Human Capital', v: STRATEGY_USERS.length + 16, c: BRAND.teal },
            { l: 'Completed Initiatives', v: gStats.done, c: BRAND.green },
            { l: 'Strategic KPIs', v: kStats.total, c: BRAND.indigo },
            { l: 'Active Goals', v: gStats.ip, c: BRAND.burnt },
            { l: 'Active Initiatives', v: iStats.ip, c: '#0D9488' },
          ].map(s => (
            <div key={s.l} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 14px', background: 'rgba(255,255,255,0.7)', borderRadius: 8, border: `1px solid ${BRAND.beige}` }}>
              <span style={{ fontSize: 16, fontWeight: 900, color: s.c }}>{s.v}</span>
              <span style={{ fontSize: 9, color: 'var(--text-sub)' }}>{s.l}</span>
            </div>
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 10, color: 'var(--text-sub)', lineHeight: 1.5 }}>
          <div style={{ background: 'rgba(255,255,255,0.5)', padding: 8, borderRadius: 6 }}><strong style={{ color: BRAND.teal }}>Vision:</strong> To be a global destination for sustainable adventure tourism.</div>
          <div style={{ background: 'rgba(255,255,255,0.5)', padding: 8, borderRadius: 6 }}><strong style={{ color: BRAND.olive }}>Mission:</strong> Empower the community through adventure sports with safe, specialized infrastructure.</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10, marginBottom: 16 }}>
        {orgUnits.map(u => (
          <div key={u.name} className="card" style={{ padding: 14, borderTop: `3px solid ${u.color}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>{u.name}</div>
              <div style={{ width: 28, height: 28, borderRadius: 8, background: u.color + '18', display: 'flex', alignItems: 'center', justifyContent: 'center', color: u.color }}>
                {u.name === 'Strategy & Innovation' && <Target size={16} />}
                {u.name === 'Operations' && <Activity size={16} />}
                {u.name === 'Infrastructure Development' && <Building2 size={16} />}
                {u.name === 'Support Services' && <Users size={16} />}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <PctCircle pct={u.score} color={u.color} size={40} />
              <div style={{ fontSize: 9, color: 'var(--text-sub)', lineHeight: 1.4 }}>
                <div>KPIs: {kpis.filter(k => k.ownerDept === u.name.split(' ')[0].toLowerCase() || k.ownerDept === u.name).length}</div>
                <div>Processes: {processes.filter(p => p.dept === u.name || p.dept === u.name.split(' ')[0]).length}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10 }}>Progress by Category</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              { l: 'Human Capital', v: gStats.avgP, c: BRAND.teal },
              { l: 'Unit Goals', v: goals.length ? Math.round(goals.filter(g => g.status === 'In Progress').length / goals.length * 100) : 0, c: BRAND.indigo },
              { l: 'Services', v: improvements.length ? Math.round(improvements.filter(i => i.status === 'Closure').length / improvements.length * 100) : 0, c: BRAND.burnt },
              { l: 'Processes', v: processes.length ? Math.round(processes.reduce((s, p) => s + p.efficiency, 0) / processes.length) : 0, c: BRAND.olive },
            ].map(cat => (
              <div key={cat.l} style={{ background: 'var(--input-bg)', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 10, fontWeight: 600, color: 'var(--text-sub)', marginBottom: 6 }}>{cat.l}</div>
                <PctCircle pct={Math.round(cat.v)} color={cat.c} size={48} />
              </div>
            ))}
          </div>
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div className="section-label" style={{ margin: 0 }}>Due KPI Readings</div>
            <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff' }} onClick={() => setReadingDrawer(true)}><Plus size={12} /> Add Reading</button>
          </div>
          <div style={{ fontSize: 9, color: 'var(--muted)', marginBottom: 6 }}>Overdue: {overdueCount} · {dueReadings.length} upcoming</div>
          <div style={{ maxHeight: 180, overflow: 'auto' }}>
            <Tbl h={['Status', 'Next Reading', 'Freq', 'Type', 'KPI Name']}
              rows={dueReadings.map(dr => [
                <span key="s" style={{ color: dr.isOverdue ? BRAND.crimson : BRAND.green, fontSize: 9, fontWeight: 700 }}>{dr.isOverdue ? 'Overdue' : 'Upcoming'}</span>,
                dr.nextDate,
                dr.kpi.frequency || 'Quarterly',
                dr.kpi.unit === '%' ? 'Efficiency' : dr.kpi.unit === 'AED' ? 'Financial' : 'Operational',
                <span style={{ fontSize: 9 }}>{dr.kpi.name.slice(0, 25)}</span>,
              ])} />
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10 }}>Department Performance</div>
          {STRATEGY_DEPARTMENTS.sort((a, b) => {
            const aKpis = kpis.filter(k => k.ownerDept === a.id); const bKpis = kpis.filter(k => k.ownerDept === b.id);
            const aAvg = aKpis.length ? Math.round(aKpis.reduce((s, k) => s + k.achievementPct, 0) / aKpis.length) : 0;
            const bAvg = bKpis.length ? Math.round(bKpis.reduce((s, k) => s + k.achievementPct, 0) / bKpis.length) : 0;
            return bAvg - aAvg;
          }).slice(0, 6).map(d => {
            const dKpis = kpis.filter(k => k.ownerDept === d.id);
            const avg = dKpis.length ? Math.round(dKpis.reduce((s, k) => s + k.achievementPct, 0) / dKpis.length) : 0;
            return <div key={d.id} className="project-row">
                <div className="project-top"><span className="project-name">{d.name}</span><span className="project-pct">{avg}%</span></div>
                <div className="bar-track"><div className="bar-fill" style={{width:avg+'%',background:avg>=75?'#1A6B4A':avg>=50?'#EA580C':'#B83030'}}></div></div>
              </div>;
          })}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 10 }}>Alerts & Risks</div>
          {alerts.length === 0 ? <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-sub)', fontSize: 12 }}>No critical alerts</div> :
            alerts.map((a, i) => <div key={i} className="list-item" style={{ padding: '8px 10px', marginBottom: 6, borderRadius: 8, border: `1px solid ${a.s === 'Critical' ? 'rgba(184,48,48,0.2)' : 'rgba(234,88,12,0.2)'}`, background: 'transparent' }}>
              <div className="list-icon" style={{background:a.s==='Critical'?'#FCEAEA':'#FFF3E0',color:a.s==='Critical'?'#B83030':'#EA580C'}}>
                {a.s==='Critical'?<ShieldAlert size={16} />:<AlertCircle size={16} />}
              </div>
              <div style={{ flex: 1, fontSize: 11 }}><div className="list-title">{a.l}</div><div className="list-meta">{a.v}</div></div>
              <span className={`status-tag ${a.s === 'Critical' ? 'tag-rejected' : 'tag-pending'}`}>{a.s}</span>
            </div>)}
          <div className="list-item" style={{ padding: '8px 12px', borderRadius: 8, background: `rgba(0,81,114,0.06)`, border: 'none', marginTop: 4 }}>
            <div className="list-icon" style={{background:'#DFEEF3',color:'#005172'}}><Lightbulb size={16} /></div>
            <div style={{ flex: 1, fontSize: 10, color: 'var(--text-sub)' }}><div className="list-title">AI Insights</div><div className="list-meta">{goals.filter(g => g.status === 'On Hold').length} goals on hold, {risks.filter(r => r.level === 'Critical').length} critical risks, {kpis.filter(k => k.achievementPct < 50).length} KPIs below target</div></div>
          </div>
        </div>
      </div>

      {readingDrawer && <KPIReadingDrawer />}
    </div>;
  }


  function KPIReadingDrawer() {
    const [selKpi, setSelKpi] = useState(kpis[0]?.id || '');
    const [readingVal, setReadingVal] = useState(0);
    const submitReading = () => {
      if (!selKpi) return;
      setKpis(prev => prev.map(k => k.id === selKpi ? { ...k, currentValue: readingVal, achievementPct: Math.round((readingVal / k.targetValue) * 100), lastReading: today() } : k));
      addAudit('KPI Reading Submitted', kpis.find(k => k.id === selKpi)?.name || '');
      setReadingDrawer(false);
    };
    return <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={() => setReadingDrawer(false)}>
      <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 14, fontWeight: 800, color: BRAND.teal, marginBottom: 14 }}>+ Add New KPI Reading</div>
        <div className="form-group" style={{ marginBottom: 12 }}>
          <label className="form-label" style={{ fontSize: 10, marginBottom: 4 }}>Select KPI</label>
          <select className="form-select" value={selKpi} onChange={e => setSelKpi(e.target.value)} style={{ fontSize: 12 }}>
            {kpis.map(k => <option key={k.id} value={k.id}>{k.name} (Target: {k.targetValue}{k.unit})</option>)}
          </select>
        </div>
        <div className="form-group" style={{ marginBottom: 12 }}>
          <label className="form-label" style={{ fontSize: 10, marginBottom: 4 }}>Current Reading Value</label>
          <input type="number" className="form-input" value={readingVal} onChange={e => setReadingVal(Number(e.target.value))} style={{ fontSize: 12 }} placeholder="Enter current value..." />
        </div>
        {selKpi && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 12 }}>
          Target: {kpis.find(k => k.id === selKpi)?.targetValue}{kpis.find(k => k.id === selKpi)?.unit} · Achievement: {Math.round((readingVal / (kpis.find(k => k.id === selKpi)?.targetValue || 1)) * 100)}%
        </div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="btn-sm" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-sub)' }} onClick={() => setReadingDrawer(false)}>Cancel</button>
          <button className="btn-sm" style={{ background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, color: '#fff' }} onClick={submitReading}>Submit Reading</button>
        </div>
      </div>
    </div>;
  }


  /* ====== STRATEGIC PLANNING ====== */
  function StrategicPlanningView() {
    const [alignOpen, setAlignOpen] = useState(true);
    const [vpEdit, setVpEdit] = useState<{ vision: string; mission: string; values: string[]; pillars: string[]; objectives: string[] } | null>(null);
    const [vpForm, setVpForm] = useState({ vision: '', mission: '', valuesStr: '', pillarsStr: '', objectivesStr: '' });
    const [vp, setVp] = useState<{ vision: string; mission: string; values: string[]; pillars: string[]; objectives: string[] }>(() => loadP('sp_vision', {
      vision: 'To be a global destination for sustainable adventure tourism.',
      mission: 'Empower the community through adventure sports with safe, specialized infrastructure.',
      values: ['Safety', 'Adventure Spirit', 'Community Responsibility', 'Innovation', 'Sustainability'],
      pillars: ['Attract & Develop Citizen Adventurers', 'Enhance Global Partnership Network',
        'Create a Safe Adventure Environment', 'Develop Infrastructure & Expand Mountain Trails',
        "Enhance Fujairah's Position in Adventure Tourism"],
      objectives: ['Build sustainable national competencies', 'Build integrated system with global partners',
        'Ensure highest safety & security standards', 'Develop integrated sustainable infrastructure',
        'Establish Fujairah as leading adventure tourism destination'],
    }));
    useEffect(() => { saveP('sp_vision', vp); }, [vp]);

    const openVpEdit = () => {
      setVpForm({ vision: vp.vision, mission: vp.mission, valuesStr: vp.values.join('\n'), pillarsStr: vp.pillars.join('\n'), objectivesStr: vp.objectives.join('\n') });
      setVpEdit(vp);
    };
    const saveVp = () => {
      setVp({ vision: vpForm.vision, mission: vpForm.mission, values: vpForm.valuesStr.split('\n').map(s => s.trim()).filter(Boolean), pillars: vpForm.pillarsStr.split('\n').map(s => s.trim()).filter(Boolean), objectives: vpForm.objectivesStr.split('\n').map(s => s.trim()).filter(Boolean) });
      addAudit('Vision/Mission Updated', 'Strategic Planning');
      setVpEdit(null);
    };

    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <div className="section-label" style={{ margin: 0 }}>Strategic Planning Office</div>
        <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff' }} onClick={openVpEdit}>Edit</button>
      </div>
      <div className="card" style={{ padding: '12px 16px', marginBottom: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }} onClick={() => setAlignOpen(!alignOpen)}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 32, height: 32, borderRadius: 8, background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.indigo})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#fff' }}>\u25C6</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-main)' }}>Organization Strategy Alignment</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>See how your work connects to organizational success</div>
          </div>
        </div>
        <span style={{ fontSize: 18, color: 'var(--text-sub)', transition: 'transform .2s', transform: alignOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>\u25BC</span>
      </div>
      {alignOpen && <>
        <div className="card" style={{ padding: '20px 24px', marginBottom: 16, background: 'linear-gradient(180deg, var(--card) 0%, rgba(99,102,241,0.03) 100%)', border: '1px solid var(--card-border)', borderRadius: 14 }}>
          <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(5,1fr)', gap: 8 }}>
            {[
              { label: 'Vision', val: 'To be a global destination for sustainable adventure tourism.', color: BRAND.teal, icon: <svg viewBox="0 0 24 24" fill="none"><path d="M12 3l3 6 6 3-6 3-3 6-3-6-6-3 6-3 3-6z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/></svg>, iconBg: '#DFEEF3' },
              { label: 'Strategic Goal', val: (STRATEGY_GOALS[0]?.title || '').slice(0, 40) + '...', color: BRAND.indigo, icon: <svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>, iconBg: '#E8E8FD' },
              { label: 'Dept Goal', val: 'Deliver 20% increase in departmental efficiency', color: '#0D9488', icon: <svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="1.8"/><path d="M8 8h3v3H8zM13 8h3v3h-3zM8 13h8v7H8z" stroke="currentColor" strokeWidth="1.8"/></svg>, iconBg: '#E4F2EA' },
              { label: 'My Objective', val: 'Complete Q2 strategic milestones', color: BRAND.burnt, icon: <svg viewBox="0 0 24 24" fill="none"><path d="M5 21V4h12l-1 5 1 5H5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M17 10h3v5h-3" stroke="currentColor" strokeWidth="1.8"/></svg>, iconBg: '#F3E3DC' },
              { label: 'My Task', val: 'Implement process improvement initiative', color: BRAND.green, icon: <svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="3" stroke="currentColor" strokeWidth="1.8"/><path d="M8 12l3 3 5-5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>, iconBg: '#E4F2EA' },
            ].map((item, i) => <div key={i} className="kpi-card" style={{ borderTop: `3px solid ${item.color}` }}>
              <div className="kpi-top"><div className="kpi-icon" style={{ background: item.iconBg, color: item.color }}>{item.icon}</div></div>
              <div className="kpi-label">{item.label}</div>
              <div style={{ fontSize: 10, color: 'var(--text-sub)', lineHeight: 1.4, marginTop: 2 }}>{item.val}</div>
            </div>)}
          </div>
          <div style={{ marginTop: 10, padding: '10px 14px', background: 'rgba(99,102,241,0.06)', borderRadius: 8, textAlign: 'center', fontSize: 10, color: 'var(--text-sub)' }}>
            <strong>Strategy Cascading:</strong> Vision \u2192 Strategic Goals \u2192 Department Goals \u2192 Employee Objectives \u2192 Daily Tasks
          </div>
        </div>
      </>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}><div style={{ fontSize: 11, fontWeight: 700, color: BRAND.teal, marginBottom: 6 }}>Vision</div><div style={{ fontSize: 12, color: 'var(--text-main)', lineHeight: 1.4 }}>{vp.vision}</div></div>
        <div className="card" style={{ padding: 16 }}><div style={{ fontSize: 11, fontWeight: 700, color: BRAND.green, marginBottom: 6 }}>Mission</div><div style={{ fontSize: 12, color: 'var(--text-main)', lineHeight: 1.4 }}>{vp.mission}</div></div>
        <div className="card" style={{ padding: 16 }}><div style={{ fontSize: 11, fontWeight: 700, color: BRAND.burnt, marginBottom: 6 }}>Core Values</div><div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{vp.values.map(v => <span key={v} className="badge" style={{ background: BRAND.burnt, color: '#fff', fontSize: 10 }}>{v}</span>)}</div></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 8 }}>Strategic Pillars</div>
          {vp.pillars.map((p, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ width: 22, height: 22, borderRadius: '50%', background: BRAND.teal, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{i + 1}</div>
            <span style={{ fontSize: 12 }}>{p}</span>
          </div>)}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 8 }}>Strategic Objectives</div>
          {vp.objectives.map((o, i) => <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 14 }}>\uD83C\uDFAF</span>
            <span style={{ fontSize: 11 }}>{o}</span>
          </div>)}
        </div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 10 }}>Annual Strategic Plan 2026</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
          {['Q1 (Jan-Mar)', 'Q2 (Apr-Jun)', 'Q3 (Jul-Sep)', 'Q4 (Oct-Dec)'].map((q, i) => (
            <div key={q} style={{ background: 'var(--input-bg)', borderRadius: 8, padding: 10, textAlign: 'center' }}>
              <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 4 }}>{q}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: [BRAND.green, '#0D9488', BRAND.indigo, BRAND.burnt][i] }}>{[85, 72, 45, 15][i]}%</div>
              <div style={{ height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden', marginTop: 4 }}>
                <div style={{ height: '100%', width: [85, 72, 45, 15][i] + '%', background: [BRAND.green, '#0D9488', BRAND.indigo, BRAND.burnt][i], borderRadius: 2 }} />
              </div>
            </div>
          ))}
        </div>
      </div>
      {vpEdit && <FormModal title="Edit Vision / Mission / Strategic Elements" onClose={() => setVpEdit(null)} onSave={saveVp}>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10 }}>Vision</label>
          <textarea className="form-input" value={vpForm.vision} onChange={e => setVpForm(p => ({ ...p, vision: e.target.value }))} style={{ fontSize: 12, minHeight: 40 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10 }}>Mission</label>
          <textarea className="form-input" value={vpForm.mission} onChange={e => setVpForm(p => ({ ...p, mission: e.target.value }))} style={{ fontSize: 12, minHeight: 40 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10 }}>Core Values (one per line)</label>
          <textarea className="form-input" value={vpForm.valuesStr} onChange={e => setVpForm(p => ({ ...p, valuesStr: e.target.value }))} style={{ fontSize: 12, minHeight: 60 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10 }}>Strategic Pillars (one per line)</label>
          <textarea className="form-input" value={vpForm.pillarsStr} onChange={e => setVpForm(p => ({ ...p, pillarsStr: e.target.value }))} style={{ fontSize: 12, minHeight: 60 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10 }}>Strategic Objectives (one per line)</label>
          <textarea className="form-input" value={vpForm.objectivesStr} onChange={e => setVpForm(p => ({ ...p, objectivesStr: e.target.value }))} style={{ fontSize: 12, minHeight: 60 }} /></div>
      </FormModal>}
    </div>;
  }

  /* ====== STRATEGIC GOALS ====== */
  function GoalsView() {
    const [f, setF] = useState({ title: '', description: '', owner: currentUser?.name || '', ownerDept: currentUser?.dept || '', departmentId: '', startDate: today(), endDate: '', status: 'Not Started' as string, priority: 'Medium' as string, progress: 0, alignment: '', weight: 20 });
    const items = goals.filter(g => !filterS || g.status === filterS);
    const save = () => {
      if (!f.title) return;
      let newId = '';
      if (editId) { setGoals(prev => prev.map(g => g.id === editId ? { ...g, ...f, status: f.status as GoalStatus, updatedAt: now() } : g)); addAudit('Goal Updated', f.title); }
      else { newId = 'SG-' + String(goals.length + 1).padStart(3, '0'); setGoals(prev => [{ ...f, status: f.status as GoalStatus, id: newId, createdAt: now(), updatedAt: now() } as unknown as StrategyGoal, ...prev]); addAudit('Goal Created', f.title); }
      if (formFile) { addAttachment('goal', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Strategic Goals ({items.length})</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterS} onChange={e => setFilterS(e.target.value)}><option value="">All Status</option><option>Not Started</option><option>In Progress</option><option>Completed</option><option>On Hold</option></select>
          <button className="btn-primary" onClick={() => { setFormFile(null); setF({ title: '', description: '', owner: currentUser?.name || '', ownerDept: currentUser?.dept || '', departmentId: '', startDate: today(), endDate: '', status: 'Not Started', priority: 'Medium', progress: 0, alignment: '', weight: 20 } as any); setShowF('goal'); setEditId(null); }}>+ New Goal</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 10 }}>
        {items.map(g => {
          const relKpis = kpis.filter(k => k.goalId === g.id);
          const relInits = initiatives.filter(i => i.goalId === g.id);
          return <div key={g.id} className="card" style={{ padding: 14, borderLeft: '4px solid ' + hc(g.priority), position: 'relative', overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ display: 'flex', gap: 4 }}>{sb(g.status)}{sb(g.priority)}</div>
              <span className="badge" style={{ background: BRAND.teal + '18', color: BRAND.teal, fontSize: 9 }}>Weight {(g as any).weight || 20}%</span>
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{g.title}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 6 }}>{(g.description || '').slice(0, 80)}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <div style={{ flex: 1, height: 5, background: 'var(--input-bg)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: g.progress + '%', background: hc(g.status), borderRadius: 3 }} />
              </div>
              <span style={{ fontSize: 12, fontWeight: 800, color: hc(g.status) }}>{g.progress}%</span>
            </div>
            <div style={{ display: 'flex', gap: 4, fontSize: 9, color: 'var(--muted)', marginBottom: 4, flexWrap: 'wrap' }}>
              <span className="badge" style={{ background: BRAND.indigo + '12', color: BRAND.indigo }}>KPIs: {relKpis.length}</span>
              <span className="badge" style={{ background: '#0D948812', color: '#0D9488' }}>Initiatives: {relInits.length}</span>
            </div>
            <div style={{ fontSize: 9, color: 'var(--muted)' }}>Contribution: {Math.round(g.progress * ((g as any).weight || 20) / 100)}% · Owner: {g.owner}</div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'goal', data: g })}>👁</button>
              <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(g.id); setF(g as any); setShowF('goal'); }}>✎</button>
              <AttachBtn mod="goal" id={g.id} label={g.title} />
              <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) { setGoals(prev => prev.filter(x => x.id !== g.id)); addAudit('Goal Deleted', g.title); } }}>×</button>
            </div>
          </div>;
        })}
      </div>
      {showF === 'goal' && <FormModal title={editId ? 'Edit Goal' : 'New Strategic Goal'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Basic Information</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Goal Title</label>
          <input className="form-input" placeholder="e.g. Develop Employee Capability & Leadership" value={f.title} onChange={e => setF(p => ({ ...p, title: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Description</label>
          <textarea className="form-input" placeholder="Describe the strategic goal in detail..." value={f.description} onChange={e => setF(p => ({ ...p, description: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Owner</label><input className="form-input" placeholder="Responsible person" value={f.owner} onChange={e => setF(p => ({ ...p, owner: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Status</label><select className="form-select" value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}><option>Not Started</option><option>In Progress</option><option>Completed</option><option>On Hold</option></select></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Timeline & Progress</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Start Date</label><input type="date" className="form-input" value={f.startDate} onChange={e => setF(p => ({ ...p, startDate: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>End Date</label><input type="date" className="form-input" value={f.endDate} onChange={e => setF(p => ({ ...p, endDate: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Performance Metrics</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Progress (0-100%)</label><input type="number" min="0" max="100" className="form-input" value={f.progress} onChange={e => setF(p => ({ ...p, progress: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Weight (%)</label><input type="number" min="0" max="100" className="form-input" value={(f as any).weight || 20} onChange={e => setF(p => ({ ...p, weight: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Priority Level</label><select className="form-select" value={f.priority} onChange={e => setF(p => ({ ...p, priority: e.target.value }))} style={{ fontSize: 12 }}><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></div>
            <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Strategic Alignment</label><input className="form-input" placeholder="e.g. UAE Vision 2030" value={f.alignment} onChange={e => setF(p => ({ ...p, alignment: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== STRATEGIC INITIATIVES ====== */
  function InitiativesView() {
    const [goalFilter, setGoalFilter] = useState('');
    const [f, setF] = useState({ goalId: goals[0]?.id || '', name: '', description: '', lead: currentUser?.name || '', department: currentUser?.dept || '', budget: 0, spent: 0, startDate: today(), endDate: '', status: 'Planning' as string, progress: 0, priority: 'Medium' as string });
    const items = initiatives.filter(i => (!filterS || i.status === filterS) && (!goalFilter || i.goalId === goalFilter));
    const save = () => {
      if (!f.name) return;
      let newId = '';
      if (editId) { setInits(prev => prev.map(i => i.id === editId ? { ...i, ...f } : i)); addAudit('Initiative Updated', f.name); }
      else { newId = 'SI-' + String(initiatives.length + 1).padStart(3, '0'); setInits(prev => [{ ...f, id: newId } as StrategyInitiative, ...prev]); addAudit('Initiative Created', f.name); }
      if (formFile) { addAttachment('init', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12, flexWrap: 'wrap', gap: 6 }}>
        <div className="section-label" style={{ margin: 0 }}>Strategic Initiatives ({items.length})</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={goalFilter} onChange={e => setGoalFilter(e.target.value)}>
            <option value="">All Goals</option>
            {goals.map(g => <option key={g.id} value={g.id}>{g.title.slice(0, 30)}</option>)}
          </select>
          <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterS} onChange={e => setFilterS(e.target.value)}><option value="">All Status</option><option>Planning</option><option>In Progress</option><option>Completed</option></select>
          <button className="btn-primary" onClick={() => { setFormFile(null); setF({ goalId: goals[0]?.id || '', name: '', description: '', lead: currentUser?.name || '', department: currentUser?.dept || '', budget: 0, spent: 0, startDate: today(), endDate: '', status: 'Planning', progress: 0, priority: 'Medium' }); setShowF('init'); setEditId(null); }}>+ New Initiative</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 10 }}>
        {items.map(i => {
          const parentGoal = goals.find(g => g.id === i.goalId);
          const relKpis = kpis.filter(k => k.goalId === i.goalId);
          return <div key={i.id} className="card" style={{ padding: 14, borderLeft: '4px solid ' + hc(i.priority) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{i.name}</span>
              {sb(i.status)}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{parentGoal ? <span style={{ color: BRAND.teal, fontWeight: 600 }}>Goal: {parentGoal.title.slice(0, 40)}</span> : ''}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{(i.description || '').slice(0, 80)}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <div style={{ flex: 1, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: i.progress + '%', background: hc(i.status), borderRadius: 2 }} />
              </div>
              <span style={{ fontSize: 11, fontWeight: 700, color: hc(i.status) }}>{i.progress}%</span>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>AED {num(i.budget)} · Spent AED {num(i.spent)} · {i.budget ? Math.round(i.spent / i.budget * 100) : 0}%</div>
            <div style={{ display: 'flex', gap: 6, fontSize: 9, color: 'var(--muted)', marginTop: 4 }}>
              <span className="badge" style={{ background: BRAND.indigo + '12', color: BRAND.indigo }}>KPIs: {relKpis.length}</span>
              <span className="badge" style={{ background: '#0D948812', color: '#0D9488' }}>Activities: {operations.filter(o => o.dept === i.department).length}</span>
              <span className="badge" style={{ background: BRAND.burnt + '12', color: BRAND.burnt }}>{i.lead}</span>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'init', data: i })}>👁</button>
              <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(i.id); setF(i as any); setShowF('init'); }}>✎</button>
              <AttachBtn mod="init" id={i.id} label={i.name} />
              <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) { setInits(prev => prev.filter(x => x.id !== i.id)); addAudit('Initiative Deleted', i.name); } }}>×</button>
            </div>
          </div>;
        })}
      </div>
      {showF === 'init' && <FormModal title={editId ? 'Edit Initiative' : 'New Strategic Initiative'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Basic Information</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Initiative Name</label>
          <input className="form-input" placeholder="e.g. Leadership Development Program" value={f.name} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Description</label>
          <textarea className="form-input" placeholder="Describe the initiative scope and objectives..." value={f.description} onChange={e => setF(p => ({ ...p, description: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Linked Goal</label><select className="form-select" value={f.goalId} onChange={e => setF(p => ({ ...p, goalId: e.target.value }))} style={{ fontSize: 12 }}>{goals.map(g => <option key={g.id} value={g.id}>{g.title.slice(0, 35)}</option>)}</select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label><select className="form-select" value={f.department} onChange={e => setF(p => ({ ...p, department: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Assignment & Status</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Lead / Owner</label><input className="form-input" placeholder="Responsible person" value={f.lead} onChange={e => setF(p => ({ ...p, lead: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Status</label><select className="form-select" value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}><option>Planning</option><option>In Progress</option><option>Completed</option></select></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Budget & Timeline</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Budget (AED)</label><input type="number" min="0" className="form-input" value={f.budget} onChange={e => setF(p => ({ ...p, budget: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Spent (AED)</label><input type="number" min="0" className="form-input" value={f.spent} onChange={e => setF(p => ({ ...p, spent: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Start Date</label><input type="date" className="form-input" value={f.startDate} onChange={e => setF(p => ({ ...p, startDate: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>End Date</label><input type="date" className="form-input" value={f.endDate} onChange={e => setF(p => ({ ...p, endDate: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Performance</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Progress (0-100%)</label><input type="number" min="0" max="100" className="form-input" value={f.progress} onChange={e => setF(p => ({ ...p, progress: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
            <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Priority</label><select className="form-select" value={f.priority} onChange={e => setF(p => ({ ...p, priority: e.target.value }))} style={{ fontSize: 12 }}><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></div></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== KPI MANAGEMENT ====== */
  function KPIsView() {
    const [f, setF] = useState({ name: '', goalId: goals[0]?.id || '', targetValue: 100, currentValue: 0, unit: '%', owner: currentUser?.name || '', ownerDept: currentUser?.dept || '', frequency: 'Monthly' as string, trend: 'up' as string, achievementPct: 0, monthlyValues: [] as number[], months: [] as string[], year: 2026, lastReading: today(), createdAt: today() });
    const save = () => {
      if (!f.name) return;
      const ach = Math.round((f.currentValue / f.targetValue) * 100);
      let newId = '';
      if (editId) { setKpis(prev => prev.map(k => k.id === editId ? { ...k, ...f, frequency: f.frequency as StrategyKPI['frequency'], trend: f.trend as StrategyKPI['trend'], achievementPct: ach } : k)); addAudit('KPI Updated', f.name); }
      else { newId = 'SK-' + String(kpis.length + 1).padStart(3, '0'); setKpis(prev => [{ ...f, frequency: f.frequency as StrategyKPI['frequency'], trend: f.trend as StrategyKPI['trend'], id: newId, achievementPct: ach } as StrategyKPI, ...prev]); addAudit('KPI Created', f.name); }
      if (formFile) { addAttachment('kpi', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>KPI Management ({kpis.length})</div>
        <button className="btn-primary" onClick={() => { setFormFile(null); setF({ name: '', goalId: goals[0]?.id || '', targetValue: 100, currentValue: 0, unit: '%', owner: currentUser?.name || '', ownerDept: currentUser?.dept || '', frequency: 'Monthly', trend: 'up', achievementPct: 0, monthlyValues: [], months: [], year: 2026, lastReading: today(), createdAt: today() } as any); setShowF('kpi'); setEditId(null); }}>+ New KPI</button>
      </div>
      <div className="table-wrap" style={{ marginBottom: 12 }}>
        <Tbl h={['KPI Name', 'Goal', 'Target', 'Current', 'Ach. %', 'Freq', 'Unit', 'Owner', 'Actions']}
          rows={kpis.map(k => {
            const goalName = goals.find(g => g.id === k.goalId)?.title?.slice(0, 25) || '\u2014';
            return [
              <span key="n" style={{ fontWeight: 600, fontSize: 11 }}>{k.name}</span>,
              <span key="g" style={{ fontSize: 10, color: 'var(--text-sub)' }}>{goalName}</span>,
              <span key="t" style={{ fontWeight: 600 }}>{k.targetValue}</span>,
              <span key="c" style={{ fontWeight: 600 }}>{k.currentValue}</span>,
              <span key="p" style={{ fontWeight: 700, color: k.achievementPct >= 100 ? BRAND.green : k.achievementPct >= 60 ? BRAND.amber : BRAND.crimson }}>{k.achievementPct}%</span>,
              k.frequency || '\u2014',
              k.unit || '\u2014',
              <span key="o" style={{ fontSize: 10 }}>{k.owner}</span>,
              <div key="a" style={{ display: 'flex', gap: 3 }}>
                <button className="btn-sm" style={{ fontSize: 9, padding: '2px 5px', background: '#0D9488', color: '#fff' }} onClick={() => setDetailItem({ type: 'kpi', data: k })}>👁</button>
                <button className="btn-sm" style={{ fontSize: 9, padding: '2px 5px', background: BRAND.teal, color: '#fff' }} onClick={() => { setEditId(k.id); setF(k as any); setShowF('kpi'); }}>✎</button>
                <button className="btn-sm" style={{ fontSize: 9, padding: '2px 5px', background: '#B83030', color: '#fff' }} onClick={() => { if (confirm('Delete?')) { setKpis(prev => prev.filter(x => x.id !== k.id)); addAudit('KPI Deleted', k.name); } }}>×</button>
              </div>,
            ];
          })} />
      </div>
      {showF === 'kpi' && <FormModal title={editId ? 'Edit KPI' : 'New KPI'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>KPI Definition</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>KPI Name</label>
          <input className="form-input" placeholder="e.g. Customer Satisfaction Score" value={f.name} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Linked Goal</label><select className="form-select" value={f.goalId} onChange={e => setF(p => ({ ...p, goalId: e.target.value }))} style={{ fontSize: 12 }}>{goals.map(g => <option key={g.id} value={g.id}>{g.title.slice(0, 30)}</option>)}</select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Unit of Measure</label><select className="form-select" value={f.unit} onChange={e => setF(p => ({ ...p, unit: e.target.value }))} style={{ fontSize: 12 }}><option>%</option><option>AED</option><option>Count</option><option>Score</option><option>Days</option></select></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Target Values</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Target Value</label><input type="number" min="0" className="form-input" value={f.targetValue} onChange={e => setF(p => ({ ...p, targetValue: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Current Value</label><input type="number" min="0" className="form-input" value={f.currentValue} onChange={e => setF(p => ({ ...p, currentValue: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Reporting</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Reporting Frequency</label><select className="form-select" value={f.frequency} onChange={e => setF(p => ({ ...p, frequency: e.target.value }))} style={{ fontSize: 12 }}><option>Monthly</option><option>Quarterly</option><option>Semiannually</option><option>Annually</option></select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Trend Direction</label><select className="form-select" value={f.trend} onChange={e => setF(p => ({ ...p, trend: e.target.value }))} style={{ fontSize: 12 }}><option value="up">Upward</option><option value="down">Downward</option><option value="stable">Stable</option></select></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Owner</label><input className="form-input" placeholder="Responsible person" value={f.owner} onChange={e => setF(p => ({ ...p, owner: e.target.value }))} style={{ fontSize: 12 }} /></div>
            <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label><select className="form-select" value={f.ownerDept} onChange={e => setF(p => ({ ...p, ownerDept: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== ORG STRUCTURE ====== */
  const ORG_DATA = {
    director: { name: 'Omar Zain Al-Din', title: 'Director of Fujairah Adventures Center', email: 'amr@adventures.fujairah.ae', phone: '0562202053' },
    departments: [
      { name: "Director's Office", color: '#6366F1', employees: [
        { name: 'Mozoun Mohammed Al-Kaabi', title: 'Senior Administrative Specialist', email: 'mozoun.ak@adventures.fujairah.ae', phone: '552425533' },
      ]},
      { name: 'Strategic Planning & Performance Office', color: '#0D9488', employees: [
        { name: 'Bainah Humaid Khameis Al-Yammahi', title: 'Strategic Planning and Performance Unit Head', email: 'bainah@adventures.fujairah.ae', phone: '0507506333' },
        { name: 'Shorouq Al-Zaabi', title: 'Quality and Institutional Excellence Specialist', email: 'Shorouq@adventures.fujairah.ae', phone: '561389900' },
      ]},
      { name: 'Marketing & Events Office', color: '#EA580C', employees: [
        { name: 'Ghayah Mohammed Ahmed Al-Bulghouni', title: 'Marketing and Events Office Director', email: 'Ghayah@adventures.fujairah.ae', phone: '052428000' },
        { name: 'Ramy Osama Mohammed', title: 'Senior Marketing and Events Executive', email: 'ramy@adventures.fujairah.ae', phone: '0545629080' },
        { name: 'Abdulbaset Mohammed Keilani', title: 'Events and Activities Coordinator', email: 'a.alkeilani@adventures.fujairah.ae', phone: '559169093' },
        { name: 'Mohammed Ahmed Diaa', title: 'Senior Graphic Designer Executive', email: 'diaa@adventures.fujairah.ae', phone: '566258345' },
        { name: 'Omar Abdulaziz Farouq', title: 'Photographer', email: 'omar.az@adventures.fujairah.ae', phone: '+971 58 887 2030' },
      ]},
      { name: 'Support Services Dept.', color: '#1A6B4A', employees: [
        { name: 'Halima Khameis Al-Kaabi', title: 'Human Resources Unit Head', email: 'halima@adventures.fujairah.ae', phone: '0503811990' },
        { name: 'Mohammed Arshed Udayaburath Majid', title: 'Senior IT Executive', email: 'arshed@adventures.fujairah.ae', phone: '0562842326' },
        { name: 'Halima Al-Kindi', title: 'Financial and Administrative Resources Unit Head', email: 'h.alkendi@adventures.fujairah.ae', phone: '566766008' },
        { name: 'Amjad Mohammed Mohammed Qayoom', title: 'Driver', email: 'm.amjad@adventures.fujairah.ae', phone: '0554745531' },
        { name: 'Aishah Al-Kindi', title: 'Assets Specialist', email: 'aishah.ak@adventure.fujairah.ae', phone: '509606306' },
        { name: 'Asma Ali Al-Kaabi', title: 'Senior Accounts Auditor', email: 'asma@adventures.fujairah.ae', phone: '0508496559' },
      ]},
      { name: 'Regulation & Control Dept.', color: '#B83030', employees: [
        { name: 'Mohammed Abu Bakr Mohammed', title: 'Senior Permits Executive', email: 'm.abubaker@adventures.fujairah.ae', phone: '0526287965' },
        { name: 'Mustafa Ahmed Bakhsh', title: 'Administrative Inspector', email: 'm.bakhsh@adventures.fujairah.ae', phone: '505885282' },
        { name: 'Mateen Ahmed Mohammed', title: 'Inspector', email: 'mateen.a@adventures.fujairah.ae', phone: '0552515226' },
        { name: 'Salem Hassan Abdullah Al-Dhanhani', title: 'Inspector', email: 'salimaldhanhani@adventures.fujairah.ae', phone: '0501318926' },
        { name: 'Mark Anthony Rivera', title: 'Inspector', email: 'mark.a@adventures.fujairah.ae', phone: '554161146' },
        { name: 'Haitham Abdulkarim', title: 'Development Unit Head', email: 'haitham@adventures.fujairah.ae', phone: '0501032314' },
      ]},
      { name: 'Infrastructure Dept.', color: '#A85622', employees: [
        { name: 'Abdulrahman Al-Awdah', title: 'Senior Projects Executive', email: 'abdelrahman@adventures.fujairah.ae', phone: '0561741124' },
        { name: 'Ali Abdullah Al-Dhanhani', title: 'Explorer', email: 'aliabdulla@adventures.fujairah.ae', phone: '505304440' },
        { name: 'Saif Ahmed Al-Hefeiti', title: 'Exploration Office Manager', email: 's.alhefeti@adventures.fujairah.ae', phone: '569344044' },
        { name: 'Manei Rabie Al-Sereidi', title: 'Explorer', email: 'm.alsereidi@adventures.fujairah.ae', phone: '569962998' },
      ]},
    ],
  };

  function OrganizationView() {
    const totalEmployees = ORG_DATA.departments.reduce((s, d) => s + d.employees.length, 0);
    return <div style={{ fontFamily: FONT }}>
      {/* Hero header */}
      <div style={{ background: `linear-gradient(135deg, ${BRAND.teal}, #003D55)`, borderRadius: 14, padding: '20px 24px', marginBottom: 20, color: '#fff', position: 'relative', overflow: 'hidden' }}>
        <svg style={{ position: 'absolute', right: -20, bottom: -20, opacity: 0.06, width: 200, height: 160 }} viewBox="0 0 200 160">
          <path d="M0 100 Q30 20 60 60 Q80 10 100 40 Q120 0 140 30 Q160 10 180 40 L200 0 L200 160 L0 160 Z" fill="#fff" />
        </svg>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, position: 'relative', zIndex: 1 }}>
          <div style={{ width: 44, height: 44, background: 'rgba(255,255,255,0.15)', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22 }}>🏛</div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 900, letterSpacing: '-0.3px' }}>Fujairah Adventures Center</div>
            <div style={{ fontSize: 11, opacity: 0.7, marginTop: 2 }}>{ORG_DATA.departments.length} departments · {totalEmployees} employees</div>
          </div>
        </div>
      </div>

      {/* Director */}
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 16, background: '#fff', borderRadius: 14, padding: '14px 24px', border: '1px solid var(--border)', boxShadow: '0 2px 8px rgba(0,0,0,0.04)' }}>
          <div style={{ width: 48, height: 48, borderRadius: '50%', background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, color: '#fff', fontWeight: 900 }}>OZ</div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: 9, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 1 }}>Director</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: BRAND.navy }}>{ORG_DATA.director.name}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{ORG_DATA.director.title}</div>
          </div>
          <div style={{ borderLeft: '1px solid var(--border)', paddingLeft: 14, display: 'flex', flexDirection: 'column', gap: 2, fontSize: 9, color: 'var(--text-sub)' }}>
            <span>✉ {ORG_DATA.director.email}</span>
            <span>📞 {ORG_DATA.director.phone}</span>
          </div>
        </div>
      </div>

      {/* Org tree */}
      <div style={{ position: 'relative', padding: '8px 0' }}>
        {/* Vertical connector from director */}
        <div style={{ position: 'absolute', top: 0, left: '50%', width: 2, height: 20, background: `linear-gradient(180deg, ${BRAND.teal}40, ${BRAND.teal}20)`, transform: 'translateX(-50%)' }} />
        {/* Horizontal connector bar */}
        <div style={{ position: 'absolute', top: 20, left: '8%', right: '8%', height: 2, background: `linear-gradient(90deg, transparent, ${BRAND.teal}25, ${BRAND.teal}25, transparent)` }} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
          {ORG_DATA.departments.map((dept, di) => (
            <div key={di} style={{ position: 'relative', paddingTop: 16 }}>
              {/* Small connector from horizontal bar to card */}
              <div style={{ position: 'absolute', top: 0, left: '50%', width: 1, height: 16, background: `${dept.color}30` }} />
              <div style={{ background: '#fff', borderRadius: 12, border: '1px solid var(--border)', boxShadow: '0 1px 4px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
                {/* Dept header */}
                <div style={{ background: `linear-gradient(135deg, ${dept.color}10, ${dept.color}04)`, padding: '10px 14px', borderBottom: `1px solid ${dept.color}20`, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: dept.color, flexShrink: 0 }} />
                  <span style={{ fontSize: 11, fontWeight: 800, color: BRAND.navy, flex: 1 }}>{dept.name}</span>
                  <span style={{ fontSize: 9, color: dept.color, fontWeight: 700, background: dept.color + '12', padding: '1px 7px', borderRadius: 8 }}>{dept.employees.length}</span>
                </div>
                {/* Employees */}
                <div style={{ padding: '4px 10px 8px' }}>
                  {dept.employees.map((emp, ei) => (
                    <div key={ei} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', borderBottom: ei < dept.employees.length - 1 ? '1px solid var(--border)' : 'none' }}>
                      <div style={{
                        width: 28, height: 28, borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontSize: 9, fontWeight: 800, color: '#fff', background: dept.color,
                      }}>{emp.name.split(' ').map(s => s[0]).slice(0, 2).join('')}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.navy, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emp.name}</div>
                        <div style={{ fontSize: 8, color: 'var(--text-sub)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{emp.title}</div>
                      </div>
                      <span style={{ fontSize: 8, color: dept.color, cursor: 'pointer', flexShrink: 0, opacity: 0.5 }} title={emp.email}>✉</span>
                      {emp.phone && <span style={{ fontSize: 8, color: dept.color, flexShrink: 0, opacity: 0.4 }} title={emp.phone}>📞</span>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>;
  }

  /* ====== OPERATIONS ====== */
  function OperationsView() {
    const LS_OPS_FW = 'sp_ops_framework';
    interface OpsFwRow { id?: string; goal: string; unit: string; process: string; sub: string; kpi: string; freq: string; target: number; achieved: number; }
    const [fwData, setFwData] = useState<OpsFwRow[]>(() => { const d = loadP<OpsFwRow[] | null>(LS_OPS_FW, null); return d && d.length && d.some(r => r.achieved) ? d : OPS_FRAMEWORK_SEED.map(r => ({ ...r, id: uid() })); });
    useEffect(() => { saveP(LS_OPS_FW, fwData); }, [fwData]);
    const [expandedGoals, setExpandedGoals] = useState<Record<string, boolean>>({});
    const [expandedUnits, setExpandedUnits] = useState<Record<string, boolean>>({});
    const [expandedProcs, setExpandedProcs] = useState<Record<string, boolean>>({});
    const [fwEditIdx, setFwEditIdx] = useState<number | null>(null);
    const [fwForm, setFwForm] = useState<OpsFwRow>({ goal: '', unit: '', process: '', sub: '', kpi: '', freq: '', target: 0, achieved: 0 });
    const [showFwModal, setShowFwModal] = useState(false);
    const [cardDetail, setCardDetail] = useState<string | null>(null);

    const goals = [...new Set(fwData.map(r => r.goal).filter(Boolean))];
    const units = [...new Set(fwData.map(r => r.unit).filter(Boolean))];
    const processes = [...new Set(fwData.map(r => r.process).filter(Boolean))];
    const kpis = fwData.filter(r => r.kpi);
    const achieved = kpis.filter(r => r.achieved >= r.target);
    const avgAch = kpis.length ? Math.round(kpis.reduce((s, r) => s + (r.target ? r.achieved / r.target : 0), 0) / kpis.length * 100) : 0;

    const handleFwUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        import('xlsx').then(XLSX => {
          const wb = XLSX.read(reader.result as ArrayBuffer, { type: 'array' });
          const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: '' });
          const parsed: OpsFwRow[] = [];
          let curGoal = '', curUnit = '', curProc = '', curSub = '';
          rows.forEach(r => {
            const v = (k: string) => r[k] ?? r[Object.keys(r).find(o => o.includes(k)) ?? ''];
            const goal = String(v('goal') || v('Goal') || v('Strategic Goal') || v('الاستراتيجي') || v('الهدف الاستراتيجي') || '').trim();
            const unit = String(v('unit') || v('Unit') || v('Org Unit') || v('Department') || v('التنظيمية') || v('الوحدة التنظيمية') || '').trim();
            const proc = String(v('process') || v('Process') || v('الرئيسية') || v('العملية الرئيسية') || '').trim();
            const sub = String(v('sub') || v('Sub') || v('Sub-Process') || v('Sub Process') || v('الفرعية') || v('العمليات الفرعية') || '').trim();
            const kpi = String(v('kpi') || v('KPI') || v('Kpi') || v('المؤشرات') || v('مؤشر') || '').trim();
            const freq = String(v('freq') || v('Freq') || v('Frequency') || v('دورية') || v('القياس') || v('دورية القياس') || '').trim();
            const target = Number(v('target') || v('Target') || v('المستهدف') || 0) || 0;
            const achieved = Number(v('achieved') || v('Achieved') || v('Achievement') || v('المتحقق') || 0) || 0;
            if (goal) curGoal = goal;
            if (unit) curUnit = unit;
            if (proc) curProc = proc;
            if (sub) curSub = sub;
            if (kpi) parsed.push({ goal: curGoal, unit: curUnit, process: curProc, sub: curSub, kpi, freq, target, achieved });
          });
          if (parsed.length) { setFwData(parsed); addAudit('Operations Framework Uploaded', `${parsed.length} KPIs from ${file.name}`); }
        }).catch(() => {});
      };
      reader.readAsArrayBuffer(file);
    };
    const saveFwRow = () => {
      if (!fwForm.kpi || !fwForm.goal) return;
      if (fwEditIdx !== null) {
        setFwData(prev => prev.map((r, i) => i === fwEditIdx ? { ...fwForm, id: r.id } : r));
        addAudit('Framework KPI Updated', fwForm.kpi);
      } else {
        setFwData(prev => [{ ...fwForm, id: uid() }, ...prev]);
        addAudit('Framework KPI Created', fwForm.kpi);
      }
      if (formFile) { addAttachment('fw', fwEditIdx !== null ? String(fwEditIdx) : 'new', formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowFwModal(false); setFwEditIdx(null);
    };
    const delFwRow = (i: number) => {
      if (confirm('Delete this KPI?')) { setFwData(prev => prev.filter((_, idx) => idx !== i)); addAudit('Framework KPI Deleted', fwData[i]?.kpi || ''); }
    };
    /* Monthly ops plan helpers removed */

    const goalColors = ['#005172','#0D9488','#EA580C','#6366F1','#1A6B4A','#A85622','#B83030','#4B471A'];
    const fwColors = goalColors;

    return <div style={{ fontFamily: FONT }}>
      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 12, marginBottom: 20 }}>
        {[
          { l: 'Strategic Goals', v: goals.length, c: '#005172', ic: '🎯', bg: 'linear-gradient(135deg, #00517208, #00517218)' },
          { l: 'Org Units', v: units.length, c: '#0D9488', ic: '🏛', bg: 'linear-gradient(135deg, #0D948808, #0D948818)' },
          { l: 'Processes', v: processes.length, c: '#EA580C', ic: '⚙', bg: 'linear-gradient(135deg, #EA580C08, #EA580C18)' },
          { l: 'Sub-Processes', v: [...new Set(fwData.map(r => r.sub).filter(Boolean))].length, c: '#6366F1', ic: '📋', bg: 'linear-gradient(135deg, #6366F108, #6366F118)' },
          { l: 'KPIs Tracked', v: kpis.length, c: '#1A6B4A', ic: '📊', bg: 'linear-gradient(135deg, #1A6B4A08, #1A6B4A18)' },
          { l: 'Achievement', v: avgAch + '%', c: avgAch >= 70 ? '#1A6B4A' : avgAch >= 40 ? '#EA580C' : '#B83030', ic: '✅', bg: `linear-gradient(135deg, ${avgAch >= 70 ? '#1A6B4A' : avgAch >= 40 ? '#EA580C' : '#B83030'}08, ${avgAch >= 70 ? '#1A6B4A' : avgAch >= 40 ? '#EA580C' : '#B83030'}18)` },
          { l: 'Achieved', v: achieved.length + '/' + kpis.length, c: '#A85622', ic: '🏆', bg: 'linear-gradient(135deg, #A8562208, #A8562218)' },
        ].map(card => (
          <div key={card.l} className="card" style={{ padding: '14px 16px', borderLeft: `3px solid ${card.c}`, background: card.bg, borderRadius: 10, transition: 'transform 0.15s, box-shadow 0.15s', cursor: 'pointer' }}
            onClick={() => setCardDetail(card.l)}
            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-1px)'; e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.08)'; }}
            onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = ''; }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: card.c, lineHeight: 1.2 }}>{card.v}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 3, fontWeight: 500 }}>{card.ic} {card.l}</div>
          </div>
        ))}
      <BudgetSummaryCard dept="Strategy" />
      </div>

      {/* Operations Framework Section Header */}
      <div className="ops-fw-section" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, paddingBottom: 10, borderBottom: '2px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 16 }}>⚙</span>
          <span className="section-label" style={{ margin: 0, fontSize: 13, fontWeight: 700 }}>Operations Framework</span>
          <span style={{ fontSize: 10, color: 'var(--text-sub)', background: 'var(--card-bg)', padding: '2px 8px', borderRadius: 10, fontWeight: 600 }}>{kpis.length} KPIs</span>
        </div>
        <label className="btn-sm" style={{ background: `linear-gradient(135deg, ${BRAND.teal}, #0D9488)`, color: '#fff', cursor: 'pointer', fontSize: 10, padding: '6px 14px', borderRadius: 6, fontWeight: 600, transition: 'opacity 0.15s' }}>
          + Upload Excel
          <input type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={handleFwUpload} />
        </label>
      </div>

      {/* Category-based Grouped View */}
      {fwData.length === 0 ? <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)', fontSize: 12, borderRadius: 10, background: 'linear-gradient(135deg, var(--card-bg), var(--bg))' }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>📂</div>
        <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>No Framework Data</div>
        <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>Upload an Excel file to populate the operations framework.</div>
      </div> :
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {goals.map((goal, gi) => {
            const gColor = goalColors[gi % goalColors.length];
            const goalRows = fwData.filter(r => r.goal === goal);
            const goalKpis = goalRows.filter(r => r.kpi);
            const goalUnits = [...new Set(goalRows.map(r => r.unit))];
            const goalPct = goalKpis.length ? Math.round(goalKpis.reduce((s, r) => s + (r.target ? r.achieved / r.target : 0), 0) / goalKpis.length * 100) : 0;
            const gPctColor = goalPct >= 70 ? '#1A6B4A' : goalPct >= 40 ? '#EA580C' : '#B83030';
            return <div key={goal} className="card" style={{ padding: 0, overflow: 'hidden', borderRadius: 10, border: 'none', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
              <div style={{ background: `linear-gradient(135deg, ${gColor}15, ${gColor}05)`, borderLeft: `4px solid ${gColor}`, padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 900, color: gColor }}>{goal}</span>
                  <span style={{ fontSize: 9, color: 'var(--text-sub)', background: gColor + '18', padding: '1px 7px', borderRadius: 8, fontWeight: 600 }}>{goalKpis.length}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{ width: 50, height: 4, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
                    <div style={{ width: goalPct + '%', height: '100%', background: gPctColor, borderRadius: 2 }} />
                  </div>
                  <span style={{ fontSize: 10, fontWeight: 700, color: gPctColor }}>{goalPct}%</span>
                </div>
              </div>
              <div style={{ padding: '8px 14px 12px' }}>
                {goalUnits.map(unit => {
                  const unitRows = goalRows.filter(r => r.unit === unit);
                  return <div key={unit} style={{ marginBottom: unit === goalUnits[goalUnits.length - 1] ? 0 : 10 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#0D9488', marginBottom: 5, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <span style={{ width: 3, height: 10, borderRadius: 1.5, background: '#0D9488', display: 'inline-block' }} />{unit}
                      <span style={{ fontSize: 8, color: 'var(--text-sub)', fontWeight: 400 }}>({unitRows.length})</span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 5 }}>
                      {unitRows.map((r, ri) => {
                        const globalIdx = fwData.indexOf(r);
                        const pct = r.target ? Math.min(100, Math.round(r.achieved / r.target * 100)) : 0;
                        const pColor = pct >= 100 ? '#1A6B4A' : pct >= 50 ? '#EA580C' : '#B83030';
                        return <div key={ri} style={{ padding: '7px 9px', background: 'var(--card-bg)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-main)', marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={r.kpi}>{r.kpi}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-sub)', display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
                              <span>⚙ {r.process}</span>
                              {r.sub && <span>▸ {r.sub}</span>}
                              <span style={{ color: BRAND.teal, fontWeight: 500 }}>· {r.freq}</span>
                            </div>
                            <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 1 }}>T: <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{r.target}</span> · A: <span style={{ fontWeight: 600, color: r.achieved >= r.target ? '#1A6B4A' : 'var(--text-main)' }}>{r.achieved}</span></div>
                          </div>
                          <div style={{ width: 40, textAlign: 'center' }}>
                            <div style={{ width: '100%', height: 3, borderRadius: 1.5, background: 'var(--border)', overflow: 'hidden' }}>
                              <div style={{ width: pct + '%', height: '100%', background: pColor, borderRadius: 1.5 }} />
                            </div>
                            <div style={{ fontSize: 8, fontWeight: 700, color: pColor }}>{pct}%</div>
                          </div>
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button className="btn-sm" style={{ fontSize: 7, padding: '1px 4px', background: '#0D9488', color: '#fff', borderRadius: 3, border: 'none', cursor: 'pointer' }} onClick={() => setDetailItem({ type: 'fw', data: { ...r, name: r.kpi } })}>👁</button>
                            <button className="btn-sm" style={{ fontSize: 7, padding: '1px 4px', background: BRAND.teal, color: '#fff', borderRadius: 3, border: 'none', cursor: 'pointer' }} onClick={() => { setFormFile(null); setFwForm({ ...r }); setFwEditIdx(globalIdx); setShowFwModal(true); }}>✎</button>
                            <button className="btn-sm" style={{ fontSize: 7, padding: '1px 4px', background: '#B83030', color: '#fff', borderRadius: 3, border: 'none', cursor: 'pointer' }} onClick={() => delFwRow(globalIdx)}>×</button>
                          </div>
                        </div>;
                      })}
                    </div>
                  </div>;
                })}
              </div>
            </div>;
          })}
        </div>
      }
      {showFwModal && <FormModal title={fwEditIdx !== null ? 'Edit Framework KPI' : 'New Framework KPI'} onClose={() => { setShowFwModal(false); setFwEditIdx(null); }} onSave={saveFwRow}>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Strategic Goal</label>
          <input className="form-input" value={fwForm.goal} onChange={e => setFwForm(p => ({ ...p, goal: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Org Unit</label>
          <input className="form-input" value={fwForm.unit} onChange={e => setFwForm(p => ({ ...p, unit: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Process</label>
          <input className="form-input" value={fwForm.process} onChange={e => setFwForm(p => ({ ...p, process: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Sub-Process</label>
          <input className="form-input" value={fwForm.sub} onChange={e => setFwForm(p => ({ ...p, sub: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Frequency</label>
          <input className="form-input" value={fwForm.freq} onChange={e => setFwForm(p => ({ ...p, freq: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>KPI / Indicator</label>
          <input className="form-input" value={fwForm.kpi} onChange={e => setFwForm(p => ({ ...p, kpi: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Target</label>
          <input type="number" min="0" step="any" className="form-input" value={fwForm.target} onChange={e => setFwForm(p => ({ ...p, target: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Achieved</label>
          <input type="number" min="0" step="any" className="form-input" value={fwForm.achieved} onChange={e => setFwForm(p => ({ ...p, achieved: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <FormFileUpload />
      </FormModal>}
      {cardDetail && (() => {
        const close = () => setCardDetail(null);
        const subData = [...new Set(fwData.map(r => r.sub).filter(Boolean))];
        const goalStats = goals.map(g => {
          const rows = fwData.filter(r => r.goal === g);
          const kpiRows = rows.filter(r => r.kpi);
          return { goal: g, units: [...new Set(rows.map(r => r.unit))].length, kpis: kpiRows.length, pct: kpiRows.length ? Math.round(kpiRows.reduce((s, r) => s + (r.target ? r.achieved / r.target : 0), 0) / kpiRows.length * 100) : 0 };
        });
        const unitStats = units.map(u => {
          const rows = fwData.filter(r => r.unit === u);
          const kpiRows = rows.filter(r => r.kpi);
          return { unit: u, goal: rows[0]?.goal || '', kpis: kpiRows.length, pct: kpiRows.length ? Math.round(kpiRows.reduce((s, r) => s + (r.target ? r.achieved / r.target : 0), 0) / kpiRows.length * 100) : 0 };
        });
        const notAchieved = kpis.filter(r => r.achieved < r.target);
        return <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={close}>
          <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 500, maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: BRAND.teal }}>{cardDetail}</div>
              <button onClick={close} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: 'var(--text-sub)', padding: '0 4px' }}>×</button>
            </div>
            {cardDetail === 'Strategic Goals' && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {goalStats.map((g, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'var(--card-bg)', borderRadius: 8, borderLeft: `3px solid ${fwColors[i % fwColors.length]}` }}>
                <div><div style={{ fontSize: 11, fontWeight: 700 }}>{g.goal}</div><div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{g.units} units · {g.kpis} KPIs</div></div>
                <div style={{ fontSize: 12, fontWeight: 800, color: g.pct >= 70 ? '#1A6B4A' : g.pct >= 40 ? '#EA580C' : '#B83030' }}>{g.pct}%</div>
              </div>)}
            </div>}
            {cardDetail === 'Org Units' && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {unitStats.map((u, i) => <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: 'var(--card-bg)', borderRadius: 8, borderLeft: '3px solid #0D9488' }}>
                <div><div style={{ fontSize: 11, fontWeight: 700 }}>{u.unit}</div><div style={{ fontSize: 9, color: 'var(--text-sub)' }}>Goal: {u.goal} · {u.kpis} KPIs</div></div>
                <div style={{ fontSize: 12, fontWeight: 800, color: u.pct >= 70 ? '#1A6B4A' : u.pct >= 40 ? '#EA580C' : '#B83030' }}>{u.pct}%</div>
              </div>)}
            </div>}
            {cardDetail === 'Processes' && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {processes.map((p, i) => {
                const cnt = fwData.filter(r => r.process === p && r.kpi).length;
                return <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--card-bg)', borderRadius: 6, fontSize: 11 }}>
                  <span style={{ fontWeight: 600 }}>{p}</span>
                  <span style={{ color: 'var(--text-sub)' }}>{cnt} KPIs</span>
                </div>;
              })}
            </div>}
            {cardDetail === 'Sub-Processes' && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {subData.map((s, i) => {
                const cnt = fwData.filter(r => r.sub === s && r.kpi).length;
                return <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--card-bg)', borderRadius: 6, fontSize: 11 }}>
                  <span style={{ fontWeight: 600 }}>{s}</span>
                  <span style={{ color: 'var(--text-sub)' }}>{cnt} KPIs</span>
                </div>;
              })}
            </div>}
            {cardDetail === 'KPIs Tracked' && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {kpis.map((r, i) => {
                const pct = r.target ? Math.min(100, Math.round(r.achieved / r.target * 100)) : 0;
                return <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 8px', background: 'var(--card-bg)', borderRadius: 6, fontSize: 10 }}>
                  <span style={{ flex: 1, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.kpi}</span>
                  <span style={{ color: 'var(--text-sub)', margin: '0 8px', flexShrink: 0 }}>{r.target}/{r.achieved}</span>
                  <span style={{ fontWeight: 700, color: pct >= 100 ? '#1A6B4A' : pct >= 50 ? '#EA580C' : '#B83030', flexShrink: 0 }}>{pct}%</span>
                </div>;
              })}
            </div>}
            {cardDetail === 'Achievement' && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {goalStats.map((g, i) => <div key={i} style={{ padding: '8px 10px', background: 'var(--card-bg)', borderRadius: 8, borderLeft: `3px solid ${fwColors[i % fwColors.length]}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>{g.goal}</span>
                  <span style={{ fontSize: 12, fontWeight: 800, color: g.pct >= 70 ? '#1A6B4A' : g.pct >= 40 ? '#EA580C' : '#B83030' }}>{g.pct}%</span>
                </div>
                <div style={{ width: '100%', height: 4, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: g.pct + '%', height: '100%', borderRadius: 2, background: g.pct >= 70 ? '#1A6B4A' : g.pct >= 40 ? '#EA580C' : '#B83030' }} />
                </div>
                <div style={{ fontSize: 9, color: 'var(--text-sub)', marginTop: 3 }}>{g.kpis} KPIs across {g.units} units</div>
              </div>)}
            </div>}
            {cardDetail === 'Achieved' && <div>
              <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 8 }}>{achieved.length} achieved · {notAchieved.length} below target</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {achieved.map((r, i) => <div key={i} style={{ padding: '5px 8px', background: '#1A6B4A12', borderRadius: 6, fontSize: 10, fontWeight: 600, borderLeft: '2px solid #1A6B4A' }}>✅ {r.kpi}</div>)}
                {notAchieved.map((r, i) => {
                  const pct = r.target ? Math.round(r.achieved / r.target * 100) : 0;
                  return <div key={i} style={{ padding: '5px 8px', background: 'var(--card-bg)', borderRadius: 6, fontSize: 10, fontWeight: 600, display: 'flex', justifyContent: 'space-between' }}>
                    <span>⚠ {r.kpi}</span>
                    <span style={{ color: 'var(--text-sub)', fontWeight: 400 }}>{pct}%</span>
                  </div>;
                })}
              </div>
            </div>}
          </div>
        </div>;
      })()}
    </div>;
  }

  /* ====== PROCESS MANAGEMENT ====== */
  function ProcessView() {
    const [f, setF] = useState<Partial<BizProcess>>({ name: '', dept: currentUser?.dept || '', owner: currentUser?.name || '', desc: '', inputs: '', outputs: '', status: 'Draft', efficiency: 0, sla: 0, slaCompliance: 0, cycleTime: 0 });
    const save = () => {
      if (!f.name) return;
      let newId = '';
      if (editId) { setProcs(prev => prev.map(p => p.id === editId ? { ...p, ...f } as BizProcess : p)); addAudit('Process Updated', f.name); }
      else { newId = 'PROC-' + uid(); setProcs(prev => [{ ...f, id: newId } as BizProcess, ...prev]); addAudit('Process Created', f.name); }
      if (formFile) { addAttachment('proc', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    const subProcesses = ['Sub-Process A', 'Sub-Process B', 'Sub-Process C'];
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Processes & Services ({processes.length})</div>
        <button className="btn-primary" onClick={() => { setFormFile(null); setF({ name: '', dept: currentUser?.dept || '', owner: currentUser?.name || '', desc: '', inputs: '', outputs: '', status: 'Draft', efficiency: 0, sla: 0, slaCompliance: 0, cycleTime: 0 }); setShowF('proc'); setEditId(null); }}>+ New Process</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {processes.map(p => {
          const relKpis = kpis.filter(k => k.ownerDept === p.dept);
          return <div key={p.id} className="card" style={{ padding: 14, borderTop: '3px solid ' + hc(p.status) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{p.name}</span>
              {sb(p.status)}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{p.owner} \\u00B7 {p.dept}</div>
            <div style={{ display: 'flex', gap: 6, fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>
              <span>Efficiency: <strong style={{ color: p.efficiency >= 80 ? BRAND.green : BRAND.amber }}>{p.efficiency}%</strong></span>
              <span>SLA: <strong>{p.slaCompliance}%</strong></span>
            </div>
            <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 4 }}><strong>Sub-Processes:</strong> {subProcesses.join(' \\u00B7 ')}</div>
            <div style={{ display: 'flex', gap: 4, fontSize: 9 }}>
              <span className="badge" style={{ background: BRAND.indigo + '12', color: BRAND.indigo }}>KPIs: {relKpis.length}</span>
              <span className="badge" style={{ background: BRAND.olive + '12', color: BRAND.olive }}>Sub: {subProcesses.length}</span>
            </div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'process', data: p })}>👁</button>
              <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(p.id); setF(p); setShowF('proc'); }}>✎</button>
              <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) { setProcs(prev => prev.filter(x => x.id !== p.id)); addAudit('Process Deleted', p.name); } }}>×</button>
            </div>
          </div>;
        })}
      </div>
      {processes.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-sub)', fontSize: 13 }}>No processes defined. Click "+ New Process" to start.</div>}
      {showF === 'proc' && <FormModal title={editId ? 'Edit Process' : 'New Process'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Process Definition</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Process Name</label>
          <input className="form-input" placeholder="e.g. Trail Permit Issuance" value={f.name || ''} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Description</label>
          <textarea className="form-input" placeholder="Describe the process flow and purpose..." value={f.desc || ''} onChange={e => setF(p => ({ ...p, desc: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Assignment</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label><select className="form-select" value={f.dept || ''} onChange={e => setF(p => ({ ...p, dept: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Process Owner</label><input className="form-input" placeholder="Responsible person" value={f.owner || ''} onChange={e => setF(p => ({ ...p, owner: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Inputs / Outputs</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Inputs (resources required)</label><input className="form-input" placeholder="e.g. Application form, ID copy" value={f.inputs || ''} onChange={e => setF(p => ({ ...p, inputs: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Outputs (deliverables)</label><input className="form-input" placeholder="e.g. Approved permit, Invoice" value={f.outputs || ''} onChange={e => setF(p => ({ ...p, outputs: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Performance Indicators</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Efficiency (%)</label><input type="number" min="0" max="100" className="form-input" value={f.efficiency || 0} onChange={e => setF(p => ({ ...p, efficiency: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>SLA Compliance (%)</label><input type="number" min="0" max="100" className="form-input" value={f.slaCompliance || 0} onChange={e => setF(p => ({ ...p, slaCompliance: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Status</label><select className="form-select" value={f.status || 'Draft'} onChange={e => setF(p => ({ ...p, status: e.target.value as BizProcess['status'] }))} style={{ fontSize: 12 }}>{PROCESS_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
            <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Cycle Time (days)</label><input type="number" min="0" className="form-input" value={f.cycleTime || 0} onChange={e => setF(p => ({ ...p, cycleTime: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== IMPROVEMENT ====== */
  function ImprovementView() {
    const [f, setF] = useState<Partial<Improvement>>({ title: '', currentSituation: '', proposedImprovement: '', expectedBenefits: '', dept: currentUser?.dept || '', costSaving: 0, status: 'Submitted' });
    const save = () => {
      if (!f.title) return;
      let newId = '';
      if (editId) { setImps(prev => prev.map(i => i.id === editId ? { ...i, ...f } as Improvement : i)); addAudit('Improvement Updated', f.title); }
      else { newId = uid(); setImps(prev => [{ ...f, id: newId, created: today() } as Improvement, ...prev]); addAudit('Improvement Created', f.title); }
      if (formFile) { addAttachment('imp', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Improvement Initiatives ({improvements.length})</div>
        <button className="btn-primary" onClick={() => { setFormFile(null); setF({ title: '', currentSituation: '', proposedImprovement: '', expectedBenefits: '', dept: currentUser?.dept || '', costSaving: 0, status: 'Submitted' }); setShowF('imp'); setEditId(null); }}>+ New Improvement</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {improvements.map(imp => <div key={imp.id} className="card" style={{ padding: 14, borderLeft: '4px solid ' + hc(imp.status) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>{imp.title}</span>
            {sb(imp.status)}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{imp.dept} \\u00B7 {imp.created}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 2 }}><strong>Proposed:</strong> {(imp.proposedImprovement || '').slice(0, 80)}</div>
          <div style={{ fontSize: 10, color: BRAND.green, fontWeight: 600 }}>Cost Saving: AED {num(imp.costSaving || 0)}</div>
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(imp.id); setF(imp); setShowF('imp'); }}>✎</button>
            <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) { setImps(prev => prev.filter(x => x.id !== imp.id)); addAudit('Improvement Deleted', imp.title); } }}>×</button>
          </div>
        </div>)}
      </div>
      {showF === 'imp' && <FormModal title={editId ? 'Edit Improvement' : 'New Improvement'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Improvement Details</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Improvement Title</label>
          <input className="form-input" placeholder="e.g. Reduce Permit Processing Time" value={f.title || ''} onChange={e => setF(p => ({ ...p, title: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Current Situation</label>
          <textarea className="form-input" placeholder="Describe the current state, pain points, and inefficiencies..." value={f.currentSituation || ''} onChange={e => setF(p => ({ ...p, currentSituation: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Proposed Improvement</label>
          <textarea className="form-input" placeholder="Describe the improvement initiative in detail..." value={f.proposedImprovement || ''} onChange={e => setF(p => ({ ...p, proposedImprovement: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Expected Benefits</label>
          <textarea className="form-input" placeholder="What outcomes and benefits are expected?" value={f.expectedBenefits || ''} onChange={e => setF(p => ({ ...p, expectedBenefits: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Classification</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label><select className="form-select" value={f.dept || ''} onChange={e => setF(p => ({ ...p, dept: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Cost Saving (AED)</label><input type="number" min="0" className="form-input" value={f.costSaving || 0} onChange={e => setF(p => ({ ...p, costSaving: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Status</label><select className="form-select" value={f.status || 'Submitted'} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}>{IMPROVEMENT_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== OPERATIONAL EXCELLENCE ====== */
  function ExcellenceView() {
    const total = processes.length + improvements.length + innovations.length;
    const avgEfficiency = processes.length ? Math.round(processes.reduce((s, p) => s + p.efficiency, 0) / processes.length) : 0;
    return <div style={{ fontFamily: FONT }}>
      <div className="section-label" style={{ margin: 0, marginBottom: 12 }}>Operational Excellence</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 10, marginBottom: 16 }}>
        {[
          { l: 'Processes', v: processes.length, c: BRAND.teal },
          { l: 'Improvements', v: improvements.length, c: BRAND.indigo },
          { l: 'Innovations', v: innovations.length, c: BRAND.burnt },
          { l: 'Avg Efficiency', v: avgEfficiency + '%', c: BRAND.green },
        ].map(s => <div key={s.l} className="card" style={{ padding: 14, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 900, color: s.c }}>{s.v}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{s.l}</div>
        </div>)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 8, fontSize: 11 }}>Recent Improvements</div>
          {improvements.slice(0, 5).map(imp => <div key={imp.id} style={{ padding: '6px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
            <div style={{ fontWeight: 600 }}>{imp.title}</div>
            <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{imp.status} \\u00B7 AED {num(imp.costSaving || 0)} saved</div>
          </div>)}
          {improvements.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No improvements yet</div>}
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 8, fontSize: 11 }}>Process Efficiency</div>
          {processes.slice(0, 5).map(p => <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ flex: 1, fontSize: 11, fontWeight: 600 }}>{p.name}</div>
            <div style={{ width: 50, height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: p.efficiency + '%', background: p.efficiency >= 80 ? BRAND.green : BRAND.amber, borderRadius: 2 }} />
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, color: p.efficiency >= 80 ? BRAND.green : BRAND.amber }}>{p.efficiency}%</span>
          </div>)}
          {processes.length === 0 && <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>No processes yet</div>}
        </div>
      </div>
    </div>;
  }

  /* ====== RISK MANAGEMENT ====== */
  function RiskView() {
    const [f, setF] = useState<Partial<Risk>>({ name: '', category: 'Operational', level: 'Medium', probability: 3, impact: 3, owner: currentUser?.name || '', mitigation: '', impactDesc: '', procedures: '', followUp: '' });
    const save = () => {
      if (!f.name) return;
      let newId = '';
      if (editId) { setRisks(prev => prev.map(r => r.id === editId ? { ...r, ...f } as Risk : r)); addAudit('Risk Updated', f.name); }
      else { newId = 'RISK-' + uid(); setRisks(prev => [{ ...f, id: newId } as Risk, ...prev]); addAudit('Risk Created', f.name); }
      if (formFile) { addAttachment('risk', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    const catColors: Record<string, string> = { Strategic: BRAND.teal, Financial: BRAND.green, Operational: BRAND.burnt, Process: BRAND.indigo };
    const levelIcons: Record<string, string> = { Critical: '\uD83D\uDD34', High: '\uD83D\uDFE0', Medium: '\uD83D\uDFE1', Low: '\uD83D\uDFE2' };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Risk Management Matrix ({risks.length})</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <select className="form-select" style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }} value={filterS} onChange={e => setFilterS(e.target.value)}><option value="">All Categories</option><option>Strategic</option><option>Financial</option><option>Operational</option><option>Process</option></select>
          <button className="btn-primary" onClick={() => { setFormFile(null); setF({ name: '', category: 'Operational', level: 'Medium', probability: 3, impact: 3, owner: currentUser?.name || '', mitigation: '', impactDesc: '', procedures: '', followUp: '' }); setShowF('risk'); setEditId(null); }}>+ New Risk</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
        {risks.filter(r => !filterS || r.category === filterS).map(r => <div key={r.id} className="card" style={{ padding: 14, borderLeft: '4px solid ' + hc(r.level) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>{levelIcons[r.level] || '\u26A0'}</span>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{r.name}</span>
            </div>
            <div style={{ display: 'flex', gap: 3 }}>{sb(r.level)}{sb(r.category)}</div>
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>Owner: {r.owner} · Risk Score: {r.probability * r.impact}/25</div>
          <div style={{ display: 'flex', gap: 6, fontSize: 9, color: 'var(--muted)', marginBottom: 4 }}>
            <span>Probability: {r.probability}/5</span><span>Impact: {r.impact}/5</span>
          </div>
          {r.impactDesc && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 2 }}><strong>Impact:</strong> {r.impactDesc.slice(0, 60)}</div>}
          {r.procedures && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 2 }}><strong>Procedures:</strong> {r.procedures.slice(0, 60)}</div>}
          {r.followUp && <div style={{ fontSize: 10, color: BRAND.amber }}><strong>Follow-Up:</strong> {r.followUp.slice(0, 60)}</div>}
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'risk', data: r })}>👁</button>
            <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(r.id); setF(r); setShowF('risk'); }}>✎</button>
            <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) { setRisks(prev => prev.filter(x => x.id !== r.id)); addAudit('Risk Deleted', r.name); } }}>×</button>
          </div>
        </div>)}
      </div>
      {risks.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-sub)', fontSize: 13 }}>No risks registered</div>}
      {showF === 'risk' && <FormModal title={editId ? 'Edit Risk' : 'New Risk'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Risk Identification</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Risk Name</label>
          <input className="form-input" placeholder="e.g. Budget Overrun on Trail Project" value={f.name || ''} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Category</label><select className="form-select" value={f.category || 'Operational'} onChange={e => setF(p => ({ ...p, category: e.target.value as Risk['category'] }))} style={{ fontSize: 12 }}><option>Strategic</option><option>Financial</option><option>Operational</option><option>Process</option></select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Severity Level</label><select className="form-select" value={f.level || 'Medium'} onChange={e => setF(p => ({ ...p, level: e.target.value as Risk['level'] }))} style={{ fontSize: 12 }}>{RISK_LEVELS.map(l => <option key={l}>{l}</option>)}</select></div></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Impact Description</label>
          <textarea className="form-input" placeholder="Describe the potential impact if this risk materializes..." value={f.impactDesc || ''} onChange={e => setF(p => ({ ...p, impactDesc: e.target.value }))} style={{ fontSize: 12, minHeight: 40 }} /></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Risk Score (1-5 each)</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Probability (1-5)</label><input type="number" min="1" max="5" step="1" className="form-input" value={f.probability || 3} onChange={e => setF(p => ({ ...p, probability: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Impact (1-5)</label><input type="number" min="1" max="5" step="1" className="form-input" value={f.impact || 3} onChange={e => setF(p => ({ ...p, impact: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Mitigation & Controls</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Current Applied Procedures</label>
          <textarea className="form-input" placeholder="What controls are currently in place?" value={f.procedures || ''} onChange={e => setF(p => ({ ...p, procedures: e.target.value }))} style={{ fontSize: 12, minHeight: 40 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Mitigation Strategy</label>
          <input className="form-input" placeholder="How will this risk be mitigated?" value={f.mitigation || ''} onChange={e => setF(p => ({ ...p, mitigation: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Follow-Up Actions</label>
          <textarea className="form-input" placeholder="Ongoing monitoring and follow-up plan..." value={f.followUp || ''} onChange={e => setF(p => ({ ...p, followUp: e.target.value }))} style={{ fontSize: 12, minHeight: 40 }} /></div>
        <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Risk Owner</label>
          <input className="form-input" placeholder="Person responsible for this risk" value={f.owner || ''} onChange={e => setF(p => ({ ...p, owner: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== DIGITAL TRANSFORMATION ====== */
  function DigitalView() {
    const digitals = innovations.filter(i => i.title.toLowerCase().includes('digital') || i.title.toLowerCase().includes('transform'));
    const [digF, setDigF] = useState({ title: '', idea: '', submitter: currentUser?.name || '', dept: currentUser?.dept || '', benefits: '', status: 'Submitted' });
    const saveDig = () => {
      if (!digF.title) return;
      const newId = uid();
      setInns(prev => [{ ...digF, id: newId, created: today() } as Innovation, ...prev]);
      if (formFile) { addAttachment('inn', newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      addAudit('Digital Initiative Created', digF.title);
      setShowF(null); setDigF({ title: '', idea: '', submitter: currentUser?.name || '', dept: currentUser?.dept || '', benefits: '', status: 'Submitted' });
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Digital Transformation ({digitals.length})</div>
        <button className="btn-primary" onClick={() => { setFormFile(null); setDigF({ title: '', idea: '', submitter: currentUser?.name || '', dept: currentUser?.dept || '', benefits: '', status: 'Submitted' }); setShowF('dig'); }}>+ New Digital Initiative</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10 }}>
        {digitals.map(d => <div key={d.id} className="card" style={{ padding: 14 }}><div style={{ fontWeight: 700, fontSize: 12 }}>{d.title}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>{(d.idea || '').slice(0, 80)}</div>
          <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>{sb(d.status)}<button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '1px 4px', marginLeft: 'auto' }} onClick={() => { if (confirm('Delete?')) { setInns(prev => prev.filter(x => x.id !== d.id)); addAudit('Digital Initiative Deleted', d.title); } }}>×</button></div>
        </div>)}
        {digitals.length === 0 && <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-sub)', fontSize: 13 }}>No digital transformation initiatives yet</div>}
      </div>
      {showF === 'dig' && <FormModal title="New Digital Initiative" onClose={() => setShowF(null)} onSave={saveDig}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Digital Initiative Details</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Initiative Title</label>
          <input className="form-input" placeholder="e.g. Digital Trail Booking System" value={digF.title} onChange={e => setDigF(p => ({ ...p, title: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Description</label>
          <textarea className="form-input" placeholder="Describe the digital initiative, technology stack, and scope..." value={digF.idea} onChange={e => setDigF(p => ({ ...p, idea: e.target.value }))} style={{ fontSize: 12, minHeight: 60 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Expected Benefits</label>
          <textarea className="form-input" placeholder="Efficiency gains, cost savings, user experience improvements..." value={digF.benefits} onChange={e => setDigF(p => ({ ...p, benefits: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Submission Info</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Submitter</label><input className="form-input" placeholder="Name of submitter" value={digF.submitter} onChange={e => setDigF(p => ({ ...p, submitter: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label><select className="form-select" value={digF.dept} onChange={e => setDigF(p => ({ ...p, dept: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== INNOVATION HUB ====== */
  function InnovationView() {
    const [f, setF] = useState<Partial<Innovation>>({ title: '', idea: '', submitter: currentUser?.name || '', dept: currentUser?.dept || '', benefits: '', status: 'Submitted' });
    const save = () => {
      if (!f.title) return;
      let newId = '';
      if (editId) { setInns(prev => prev.map(i => i.id === editId ? { ...i, ...f } as Innovation : i)); addAudit('Innovation Updated', f.title); }
      else { newId = uid(); setInns(prev => [{ ...f, id: newId, created: today() } as Innovation, ...prev]); addAudit('Innovation Created', f.title); }
      if (formFile) { addAttachment('inn', editId || newId, formFile.file, formFile.dataUrl); setFormFile(null); }
      setShowF(null); setEditId(null);
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Innovation Hub ({innovations.length})</div>
        <button className="btn-primary" onClick={() => { setFormFile(null); setF({ title: '', idea: '', submitter: currentUser?.name || '', dept: currentUser?.dept || '', benefits: '', status: 'Submitted' }); setShowF('inn'); setEditId(null); }}>+ New Idea</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {innovations.map(inn => <div key={inn.id} className="card" style={{ padding: 14, borderLeft: '4px solid ' + hc(inn.status) }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700 }}>{inn.title}</span>
            {sb(inn.status)}
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{inn.submitter} · {inn.dept} · {inn.created}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{(inn.idea || '').slice(0, 100)}</div>
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(inn.id); setF(inn); setShowF('inn'); }}>✎</button>
            <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) { setInns(prev => prev.filter(x => x.id !== inn.id)); addAudit('Innovation Deleted', inn.title); } }}>×</button>
          </div>
        </div>)}
      </div>
      {showF === 'inn' && <FormModal title={editId ? 'Edit Idea' : 'New Innovation Idea'} onClose={() => setShowF(null)} onSave={save}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Idea Details</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Idea Title</label>
          <input className="form-input" placeholder="e.g. AI-Powered Trail Recommendations" value={f.title || ''} onChange={e => setF(p => ({ ...p, title: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Describe Your Idea</label>
          <textarea className="form-input" placeholder="Explain the concept, how it works, and what problem it solves..." value={f.idea || ''} onChange={e => setF(p => ({ ...p, idea: e.target.value }))} style={{ fontSize: 12, minHeight: 60 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Expected Benefits</label>
          <textarea className="form-input" placeholder="Value to the organization, customers, and stakeholders..." value={f.benefits || ''} onChange={e => setF(p => ({ ...p, benefits: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '12px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Classification</div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Submitter</label><input className="form-input" placeholder="Your name" value={f.submitter || ''} onChange={e => setF(p => ({ ...p, submitter: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label><select className="form-select" value={f.dept || ''} onChange={e => setF(p => ({ ...p, dept: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div></div>
        <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Status</label><select className="form-select" value={f.status || 'Submitted'} onChange={e => setF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}>{INNOVATION_STATUSES.map(s => <option key={s}>{s}</option>)}</select></div>
        <FormFileUpload />
      </FormModal>}
    </div>;
  }

  /* ====== MATURITY ASSESSMENT ====== */
  function MaturityView() {
    const [maturityAreas, setMaturityAreas] = useState<{ area: string; score: number }[]>(() => loadP('sp_maturity', [
      { area: 'Process Management', score: 72 },
      { area: 'Technology & Infrastructure', score: 58 },
      { area: 'People & Culture', score: 80 },
      { area: 'Data & Analytics', score: 45 },
      { area: 'Governance & Compliance', score: 68 },
      { area: 'Innovation Capability', score: 55 },
    ]));
    useEffect(() => { saveP('sp_maturity', maturityAreas); }, [maturityAreas]);
    const levels = [
      { level: 1, name: 'Initial', pct: 100, color: BRAND.crimson },
      { level: 2, name: 'Managed', pct: 65, color: BRAND.amber },
      { level: 3, name: 'Defined', pct: 30, color: BRAND.indigo },
      { level: 4, name: 'Quantitatively Managed', pct: 15, color: BRAND.teal },
      { level: 5, name: 'Optimizing', pct: 5, color: BRAND.green },
    ];
    const overall = Math.round(maturityAreas.reduce((s, a) => s + a.score, 0) / maturityAreas.length);
    const currentLevel = overall >= 80 ? 4 : overall >= 60 ? 3 : overall >= 40 ? 2 : 1;
    const [matEdit, setMatEdit] = useState<{ area: string; score: number; idx: number } | null>(null);
    return <div style={{ fontFamily: FONT }}>
      <div className="section-label" style={{ margin: 0, marginBottom: 12 }}>Maturity Assessment</div>
      <div className="card" style={{ padding: 16, marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 10 }}>Current Maturity Level: Level {currentLevel} - {levels[currentLevel - 1]?.name || 'Initial'}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          {levels.map(l => <div key={l.level} style={{ flex: 1, textAlign: 'center', padding: 10, borderRadius: 8, background: l.pct > 0 ? l.color + '15' : 'var(--input-bg)', border: '1px solid ' + (l.pct > 0 ? l.color + '30' : 'var(--border)') }}>
            <div style={{ fontSize: 18, fontWeight: 900, color: l.color }}>{l.level}</div>
            <div style={{ fontSize: 9, fontWeight: 700, marginTop: 2 }}>{l.name}</div>
            <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden', marginTop: 6 }}>
              <div style={{ height: '100%', width: l.pct + '%', background: l.color, borderRadius: 2 }} />
            </div>
          </div>)}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        {maturityAreas.map((cat, idx) => <div key={cat.area} className="card" style={{ padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
            <span style={{ fontWeight: 600 }}>{cat.area}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontWeight: 700, color: cat.score >= 70 ? BRAND.green : cat.score >= 50 ? BRAND.amber : BRAND.crimson }}>{cat.score}%</span>
              <button className="btn-sm" style={{ fontSize: 9, padding: '1px 5px', background: BRAND.teal, color: '#fff' }} onClick={() => setMatEdit({ area: cat.area, score: cat.score, idx })}>✎</button>
            </div>
          </div>
          <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden', marginTop: 4 }}>
            <div style={{ height: '100%', width: cat.score + '%', background: cat.score >= 70 ? BRAND.green : cat.score >= 50 ? BRAND.amber : BRAND.crimson, borderRadius: 2 }} />
          </div>
        </div>)}
      </div>
      {matEdit && <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={() => setMatEdit(null)}>
        <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 350, boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
          <div style={{ fontSize: 14, fontWeight: 800, color: BRAND.teal, marginBottom: 12 }}>Edit Score: {matEdit.area}</div>
          <input type="range" min="0" max="100" value={matEdit.score} onChange={e => setMatEdit(prev => prev ? { ...prev, score: Number(e.target.value) } : null)} style={{ width: '100%' }} />
          <div style={{ textAlign: 'center', fontSize: 18, fontWeight: 700, color: BRAND.teal, marginBottom: 12 }}>{matEdit.score}%</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn-sm" style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text-sub)' }} onClick={() => setMatEdit(null)}>Cancel</button>
            <button className="btn-sm" style={{ background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, color: '#fff' }} onClick={() => { setMaturityAreas(prev => prev.map((a, i) => i === matEdit.idx ? { ...a, score: matEdit.score } : a)); addAudit('Maturity Score Updated', matEdit.area); setMatEdit(null); }}>Save</button>
          </div>
        </div>
      </div>}
    </div>;
  }

  /* ====== COMPLIANCE & AUDIT ====== */
  function ComplianceView() {
    const [checklist, setChecklist] = useState<{ item: string; status: string }[]>(() => loadP('sp_checklist', [
      { item: 'Strategic Goals aligned with Vision & Mission', status: 'Compliant' },
      { item: 'KPIs measured and reported quarterly', status: 'Compliant' },
      { item: 'Risk register updated within last 30 days', status: 'Attention Needed' },
      { item: 'Process documentation current', status: 'Compliant' },
      { item: 'Evidence attachments present for all completed goals', status: 'In Progress' },
    ]));
    useEffect(() => { saveP('sp_checklist', checklist); }, [checklist]);
    const [auditF, setAuditF] = useState({ action: '', details: '' });
    const saveAudit = () => {
      if (!auditF.action) return;
      addAudit(auditF.action, auditF.details);
      setShowF(null); setAuditF({ action: '', details: '' });
    };
    const [checkF, setCheckF] = useState({ item: '', status: 'Compliant' });
    const saveCheck = () => {
      if (!checkF.item) return;
      setChecklist(prev => [...prev, checkF]);
      addAudit('Checklist Item Added', checkF.item);
      setShowF(null); setCheckF({ item: '', status: 'Compliant' });
    };
    const cycleStatus = (idx: number) => {
      const statuses = ['Compliant', 'Attention Needed', 'In Progress', 'N/A'];
      setChecklist(prev => prev.map((c, i) => i === idx ? { ...c, status: statuses[(statuses.indexOf(c.status) + 1) % statuses.length] } : c));
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Compliance & Audit</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: BRAND.green, color: '#fff' }} onClick={() => { setCheckF({ item: '', status: 'Compliant' }); setShowF('check'); }}>+ New Checklist Item</button>
          <button className="btn-primary" onClick={() => { setAuditF({ action: '', details: '' }); setShowF('audit'); }}>+ New Audit Entry</button>
        </div>
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="section-label" style={{ margin: 0, fontSize: 11 }}>Audit Trail Log ({auditLogs.length})</div>
        </div>
        <div style={{ maxHeight: 300, overflow: 'auto' }}>
          <Tbl h={['Date', 'User', 'Action', 'Details', 'Module']}
            rows={auditLogs.slice(0, 20).map(log => [
              log.date,
              log.user,
              <span key="a" style={{ fontWeight: 600 }}>{log.action}</span>,
              <span key="d" style={{ fontSize: 10, color: 'var(--text-sub)' }}>{(log.details || '').slice(0, 40)}</span>,
              log.module || 'Strategy',
            ])} />
        </div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="section-label" style={{ margin: 0, fontSize: 11 }}>Compliance Checklist ({checklist.length})</div>
        </div>
        {checklist.map((c, idx) => <div key={c.item + idx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
          <span style={{ fontSize: 14 }}>{c.status === 'Compliant' ? '\u2705' : c.status === 'Attention Needed' ? '\u26A0\uFE0F' : c.status === 'In Progress' ? '\uD83D\uDD04' : '\u2796'}</span>
          <div style={{ flex: 1, cursor: 'pointer' }} onClick={() => cycleStatus(idx)}>{c.item}</div>
          <span className="badge" style={{ background: hc(c.status) + '18', color: hc(c.status), cursor: 'pointer' }} onClick={() => cycleStatus(idx)}>{c.status}</span>
          <button className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 9, padding: '1px 4px', border: 'none', cursor: 'pointer' }} onClick={() => { if (confirm('Remove?')) { setChecklist(prev => prev.filter((_, i) => i !== idx)); }} }>×</button>
        </div>)}
      </div>
      {showF === 'audit' && <FormModal title="New Audit Entry" onClose={() => setShowF(null)} onSave={saveAudit}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Audit Details</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Action</label>
          <input className="form-input" placeholder="e.g. Compliance Review Completed" value={auditF.action} onChange={e => setAuditF(p => ({ ...p, action: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Details</label>
          <textarea className="form-input" placeholder="Describe the audit action, findings, and outcomes..." value={auditF.details} onChange={e => setAuditF(p => ({ ...p, details: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
      </FormModal>}
      {showF === 'check' && <FormModal title="New Checklist Item" onClose={() => setShowF(null)} onSave={saveCheck}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Checklist Entry</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Checklist Item</label>
          <input className="form-input" placeholder="e.g. Risk register updated within last 30 days" value={checkF.item} onChange={e => setCheckF(p => ({ ...p, item: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Compliance Status</label>
          <select className="form-select" value={checkF.status} onChange={e => setCheckF(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}><option>Compliant</option><option>Attention Needed</option><option>In Progress</option><option>N/A</option></select></div>
      </FormModal>}
    </div>;
  }

  /* ====== REPORTS & ANALYTICS ====== */
  function ReportsView() {
    const genPDF = () => window.print();
    const genCSV = (name: string, h: string[], rows: string[][]) => {
      const csv = '\uFEFF' + [h.join(','), ...rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = name + '.csv'; a.click();
    };
    if (showFacKpi) return <div><button onClick={() => setShowFacKpi(false)} style={{ padding: '5px 12px', borderRadius: 6, border: '1px solid var(--card-border)', cursor: 'pointer', fontSize: 11, background: 'transparent', color: 'var(--text-main)', fontWeight: 600, marginBottom: 16 }}>&larr; Back to Reports</button><KPIReport employees={employees} /></div>;
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div className="section-label" style={{ margin: 0 }}>Reports & Analytics</div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff' }} onClick={() => genCSV('goals', ['Title', 'Status', 'Progress', 'Weight'], goals.map(g => [g.title, g.status, String(g.progress), String((g as any).weight || 20)]))}>Export Goals CSV</button>
          <button className="btn-sm" style={{ background: BRAND.burnt, color: '#fff' }} onClick={() => genCSV('kpis', ['Name', 'Target', 'Current', 'Ach%'], kpis.map(k => [k.name, String(k.targetValue), String(k.currentValue), String(k.achievementPct)]))}>Export KPIs CSV</button>
          <button className="btn-sm" style={{ background: BRAND.navy, color: '#fff' }} onClick={genPDF}>Export PDF</button>
          <button className="btn-sm" style={{ background: BRAND.amber, color: '#fff' }} onClick={() => setShowFacKpi(true)}>FAC KPI</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 8, fontSize: 11 }}>Strategic Goals Status</div>
          <Tbl h={['Goal', 'Status', 'Progress', 'Weight', 'KPIs']}
            rows={goals.map(g => [
              <span key="t" style={{ fontWeight: 600, fontSize: 10 }}>{g.title.slice(0, 25)}</span>,
              sb(g.status),
              <span key="p" style={{ fontWeight: 600, fontSize: 11 }}>{g.progress}%</span>,
              String((g as any).weight || 20) + '%',
              String(kpis.filter(k => k.goalId === g.id).length),
            ])} />
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: 0, marginBottom: 8, fontSize: 11 }}>KPI Performance Summary</div>
          <Tbl h={['KPI', 'Target', 'Current', 'Ach%', 'Freq']}
            rows={kpis.map(k => [
              <span key="n" style={{ fontWeight: 600, fontSize: 10 }}>{k.name.slice(0, 20)}</span>,
              String(k.targetValue),
              String(k.currentValue),
              <span key="p" style={{ fontWeight: 700, color: k.achievementPct >= 100 ? BRAND.green : k.achievementPct >= 60 ? BRAND.amber : BRAND.crimson }}>{k.achievementPct}%</span>,
              k.frequency || '\u2014',
            ])} />
        </div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div className="section-label" style={{ margin: 0, marginBottom: 8, fontSize: 11 }}>Risk Register</div>
        <Tbl h={['Risk', 'Category', 'Level', 'Score', 'Owner']}
          rows={risks.map(r => [
            <span key="n" style={{ fontWeight: 600, fontSize: 10 }}>{r.name.slice(0, 25)}</span>,
            r.category,
            sb(r.level),
            String(r.probability * r.impact) + '/25',
            r.owner,
          ])} />
      </div>
    </div>;
  }

  /* ====== MY TO-DO & PLANNER ====== */
  function PlannerView() {
    const LS = 'sp_planner';
    interface PlanTask { id: string; title: string; desc: string; category: string; priority: string; status: string; startDate: string; dueDate: string; startTime: string; endTime: string; reminder: string; assignee: string; department: string; project: string; checklist: { text: string; done: boolean }[]; notes: string; created: string; }
    interface PlanMeeting { id: string; title: string; date: string; time: string; location: string; link: string; participants: string[]; agenda: string; minutes: string; actionItems: string; created: string; }
    const blankTask = (): PlanTask => ({ id: '', title: '', desc: '', category: 'Work', priority: 'Medium', status: 'Not Started', startDate: today(), dueDate: '', startTime: '', endTime: '', reminder: '10 minutes', assignee: currentUser?.name || '', department: currentUser?.dept || '', project: '', checklist: [], notes: '', created: today() });
    const now = () => new Date().toISOString();
    const [tasks, setTasks] = useState<PlanTask[]>(() => loadP(LS + '_tasks', []));
    const [meetings, setMeetings] = useState<PlanMeeting[]>(() => loadP(LS + '_meetings', []));
    const [tab, setTab] = useState<'dashboard' | 'calendar' | 'kanban' | 'meetings' | 'reports'>('dashboard');
    const [fTask, setFTask] = useState<PlanTask>(blankTask());
    const [fMeet, setFMeet] = useState<PlanMeeting>({ id: '', title: '', date: today(), time: '', location: '', link: '', participants: [], agenda: '', minutes: '', actionItems: '', created: today() });
    const [showTask, setShowTask] = useState(false);
    const [showMeet, setShowMeet] = useState(false);
    const [editTaskId, setEditTaskId] = useState<string | null>(null);
    const [editMeetId, setEditMeetId] = useState<string | null>(null);
    const [calView, setCalView] = useState<'day' | 'week' | 'month'>('month');
    const [calDate, setCalDate] = useState(new Date());
    const [search, setSearch] = useState('');
    const [filters, setFilters] = useState({ status: '', priority: '', category: '', assignee: '' });
    const [kanbanCol, setKanbanCol] = useState<string | null>(null);
    const [detailTask, setDetailTask] = useState<PlanTask | null>(null);
    useEffect(() => { saveP(LS + '_tasks', tasks); }, [tasks]);
    useEffect(() => { saveP(LS + '_meetings', meetings); }, [meetings]);

    const todayStr = today();
    const todayTasks = tasks.filter(t => t.startDate === todayStr || t.dueDate === todayStr);
    const overdue = tasks.filter(t => t.dueDate && t.dueDate < todayStr && t.status !== 'Completed');
    const completed = tasks.filter(t => t.status === 'Completed');
    const upcoming = tasks.filter(t => t.status !== 'Completed' && t.dueDate && t.dueDate >= todayStr);
    const prodPct = tasks.length ? Math.round(completed.length / tasks.length * 100) : 0;
    const todayMeetings = meetings.filter(m => m.date === todayStr);
    const catData = [{ l: 'Work', v: tasks.filter(t => t.category === 'Work').length, c: '#005172' }, { l: 'Meeting', v: tasks.filter(t => t.category === 'Meeting').length, c: '#EA580C' }, { l: 'Personal', v: tasks.filter(t => t.category === 'Personal').length, c: '#1A6B4A' }, { l: 'Project', v: tasks.filter(t => t.category === 'Project').length, c: '#6366F1' }, { l: 'Follow-up', v: tasks.filter(t => t.category === 'Follow-up').length, c: '#A85622' }];
    const catMax = Math.max(...catData.map(c => c.v), 1);

    const saveTask = () => {
      if (!fTask.title.trim()) return;
      if (editTaskId) { setTasks(prev => prev.map(t => t.id === editTaskId ? { ...fTask, id: editTaskId } : t)); }
      else { setTasks(prev => [{ ...fTask, id: uid(), created: now() }, ...prev]); }
      setShowTask(false); setEditTaskId(null);
    };
    const saveMeet = () => {
      if (!fMeet.title.trim()) return;
      if (editMeetId) { setMeetings(prev => prev.map(m => m.id === editMeetId ? { ...fMeet, id: editMeetId } : m)); }
      else { setMeetings(prev => [{ ...fMeet, id: uid(), created: now() }, ...prev]); }
      setShowMeet(false); setEditMeetId(null);
    };
    const delTask = (id: string) => { if (confirm('Delete this task?')) setTasks(prev => prev.filter(t => t.id !== id)); };
    const delMeet = (id: string) => { if (confirm('Delete this meeting?')) setMeetings(prev => prev.filter(m => m.id !== id)); };

    /* Kanban drag helpers */
    const handleDragStart = (e: React.DragEvent, taskId: string) => { e.dataTransfer.setData('taskId', taskId); };
    const handleDrop = (e: React.DragEvent, status: string) => { e.preventDefault(); const id = e.dataTransfer.getData('taskId'); if (id) setTasks(prev => prev.map(t => t.id === id ? { ...t, status } : t)); };

    /* Calendar navigation */
    const goCal = (d: Date) => setCalDate(d);
    const calDays: Date[] = [];
    if (calView === 'month') {
      const y = calDate.getFullYear(), m = calDate.getMonth();
      const first = new Date(y, m, 1).getDay();
      const days = new Date(y, m + 1, 0).getDate();
      for (let i = 0; i < first; i++) calDays.push(new Date(y, m, -first + i + 1));
      for (let i = 1; i <= days; i++) calDays.push(new Date(y, m, i));
      const rem = 42 - calDays.length;
      for (let i = 1; i <= rem; i++) calDays.push(new Date(y, m + 1, i));
    } else if (calView === 'week') {
      const start = new Date(calDate); start.setDate(start.getDate() - start.getDay());
      for (let i = 0; i < 7; i++) { const d = new Date(start); d.setDate(d.getDate() + i); calDays.push(d); }
    } else {
      calDays.push(calDate);
    }

    const dateStr = (d: Date) => d.toISOString().slice(0, 10);
    const tasksForDay = (d: Date) => tasks.filter(t => t.startDate === dateStr(d) || t.dueDate === dateStr(d));
    const filteredTasks = tasks.filter(t => {
      if (search && !t.title.toLowerCase().includes(search.toLowerCase()) && !t.desc.toLowerCase().includes(search.toLowerCase())) return false;
      if (filters.status && t.status !== filters.status) return false;
      if (filters.priority && t.priority !== filters.priority) return false;
      if (filters.category && t.category !== filters.category) return false;
      if (filters.assignee && t.assignee !== filters.assignee) return false;
      return true;
    });

    const todayPct = tasks.length ? Math.round(todayTasks.filter(t => t.status === 'Completed').length / todayTasks.length * 100) : 0;

    /* Reports computed */
    const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - weekStart.getDay());
    const weekStr = dateStr(weekStart);
    const weekTasks = tasks.filter(t => t.created >= weekStr);
    const monthStr = new Date().toISOString().slice(0, 7);
    const monthTasks = tasks.filter(t => t.created.startsWith(monthStr));
    const deptTasks = tasks.reduce((acc: Record<string, number>, t) => { acc[t.department] = (acc[t.department] || 0) + 1; return acc; }, {});
    const deptMax = Math.max(...Object.values(deptTasks), 1);

    return <div style={{ fontFamily: FONT }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 34, height: 34, background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, color: '#fff' }}>📋</div>
          <div>
            <div style={{ fontSize: 17, fontWeight: 900, color: BRAND.navy }}>My To-Do & Planner</div>
            <div style={{ fontSize: 11, color: 'var(--text-sub)', marginTop: 1 }}>{tasks.length} tasks · {meetings.length} meetings</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn-sm" style={{ background: tab === 'dashboard' ? BRAND.teal : 'transparent', color: tab === 'dashboard' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10, padding: '5px 10px', fontWeight: 600 }} onClick={() => setTab('dashboard')}>📊 Dashboard</button>
          <button className="btn-sm" style={{ background: tab === 'kanban' ? BRAND.teal : 'transparent', color: tab === 'kanban' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10, padding: '5px 10px', fontWeight: 600 }} onClick={() => setTab('kanban')}>📋 Kanban</button>
          <button className="btn-sm" style={{ background: tab === 'calendar' ? BRAND.teal : 'transparent', color: tab === 'calendar' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10, padding: '5px 10px', fontWeight: 600 }} onClick={() => setTab('calendar')}>📅 Calendar</button>
          <button className="btn-sm" style={{ background: tab === 'meetings' ? BRAND.teal : 'transparent', color: tab === 'meetings' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10, padding: '5px 10px', fontWeight: 600 }} onClick={() => setTab('meetings')}>🤝 Meetings</button>
          <button className="btn-sm" style={{ background: tab === 'reports' ? BRAND.teal : 'transparent', color: tab === 'reports' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10, padding: '5px 10px', fontWeight: 600 }} onClick={() => setTab('reports')}>📈 Reports</button>
        </div>
      </div>

      {/* Quick Actions */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 10, padding: '5px 12px', fontWeight: 700 }}
          onClick={() => { setFTask(blankTask()); setEditTaskId(null); setShowTask(true); }}>➕ New Task</button>
        <button className="btn-sm" style={{ background: BRAND.amber, color: '#fff', fontSize: 10, padding: '5px 12px', fontWeight: 700 }}
          onClick={() => { setFMeet({ id: '', title: '', date: today(), time: '', location: '', link: '', participants: [], agenda: '', minutes: '', actionItems: '', created: today() }); setEditMeetId(null); setShowMeet(true); }}>📅 New Meeting</button>
        <button className="btn-sm" style={{ background: BRAND.green, color: '#fff', fontSize: 10, padding: '5px 12px', fontWeight: 700 }}
          onClick={() => setTab('reports')}>📥 Export</button>
      </div>

      {/* === DASHBOARD === */}
      {tab === 'dashboard' && <div>
        {/* Summary cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
          {[
            { l: "Today's Tasks", v: todayTasks.length, c: BRAND.teal, ic: '📅' },
            { l: 'Upcoming', v: upcoming.length, c: BRAND.indigo, ic: '⏰' },
            { l: 'Overdue', v: overdue.length, c: BRAND.crimson, ic: '⚠️' },
            { l: 'Completed', v: completed.length, c: BRAND.green, ic: '✅' },
            { l: 'Productivity', v: prodPct + '%', c: prodPct >= 70 ? BRAND.green : prodPct >= 40 ? BRAND.amber : BRAND.crimson, ic: '📊' },
            { l: "Today's Meetings", v: todayMeetings.length, c: BRAND.burnt, ic: '🤝' },
          ].map(s => (
            <div key={s.l} className="card" style={{ padding: '12px 14px', borderLeft: `3px solid ${s.c}`, background: `linear-gradient(135deg, ${s.c}06, transparent)` }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: s.c }}>{s.v}</div>
              <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>{s.ic} {s.l}</div>
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 14, marginBottom: 14 }}>
          {/* Today's Tasks + Overdue */}
          <div>
            <div className="section-label" style={{ marginBottom: 8, fontSize: 12 }}>Today's Tasks ({todayTasks.length})</div>
            {todayTasks.length === 0 ? <div className="card" style={{ padding: 20, textAlign: 'center', fontSize: 11, color: 'var(--text-sub)' }}>No tasks for today. Enjoy your day! 🌟</div> :
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {todayTasks.map(t => {
                  const pColor = t.priority === 'Urgent' ? BRAND.crimson : t.priority === 'High' ? BRAND.amber : t.priority === 'Medium' ? '#6E6A28' : '#6B7280';
                  return <div key={t.id} className="card" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, borderLeft: `3px solid ${pColor}` }}>
                    <input type="checkbox" checked={t.status === 'Completed'} onChange={() => setTasks(prev => prev.map(x => x.id === t.id ? { ...x, status: x.status === 'Completed' ? 'Not Started' : 'Completed' } : x))} style={{ cursor: 'pointer' }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: 600, textDecoration: t.status === 'Completed' ? 'line-through' : 'none', color: t.status === 'Completed' ? 'var(--text-sub)' : 'var(--text-main)' }}>{t.title}</div>
                      <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{t.category} · {t.priority} {t.startTime ? '· ' + t.startTime : ''}</div>
                    </div>
                    <button className="btn-sm" style={{ fontSize: 8, padding: '2px 5px', background: BRAND.teal, color: '#fff' }} onClick={() => { setDetailTask(t); }}>👁</button>
                    <button className="btn-sm" style={{ fontSize: 8, padding: '2px 5px', background: '#B83030', color: '#fff' }} onClick={() => delTask(t.id)}>×</button>
                  </div>;
                })}
              </div>
            }
            {overdue.length > 0 && <div style={{ marginTop: 12 }}>
              <div className="section-label" style={{ marginBottom: 6, fontSize: 12, color: BRAND.crimson }}>⚠ Overdue ({overdue.length})</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {overdue.slice(0, 5).map(t => (
                  <div key={t.id} style={{ fontSize: 11, padding: '6px 10px', background: BRAND.crimson + '08', borderRadius: 6, borderLeft: `2px solid ${BRAND.crimson}`, display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ fontWeight: 600 }}>{t.title}</span>
                    <span style={{ color: 'var(--text-sub)' }}>{t.dueDate}</span>
                  </div>
                ))}
              </div>
            </div>}
          </div>

          {/* Today's Meetings + Productivity */}
          <div>
            <div className="section-label" style={{ marginBottom: 8, fontSize: 12 }}>Today's Meetings ({todayMeetings.length})</div>
            {todayMeetings.length === 0 ? <div className="card" style={{ padding: 20, textAlign: 'center', fontSize: 11, color: 'var(--text-sub)' }}>No meetings today.</div> :
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {todayMeetings.map(m => (
                  <div key={m.id} className="card" style={{ padding: '10px 12px', borderLeft: `3px solid ${BRAND.burnt}`, fontSize: 11 }}>
                    <div style={{ fontWeight: 700 }}>{m.title}</div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 10 }}>{m.time} {m.location ? '· ' + m.location : ''}</div>
                    <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                      <button className="btn-sm" style={{ fontSize: 8, padding: '1px 5px', background: BRAND.teal, color: '#fff' }} onClick={() => { setFMeet(m); setEditMeetId(m.id); setShowMeet(true); }}>✎</button>
                      <button className="btn-sm" style={{ fontSize: 8, padding: '1px 5px', background: '#B83030', color: '#fff' }} onClick={() => delMeet(m.id)}>×</button>
                    </div>
                  </div>
                ))}
              </div>
            }
            {/* Category chart */}
            <div className="card" style={{ padding: 14, marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 8 }}>Tasks by Category</div>
              {catData.map(c => c.v > 0 && <div key={c.l} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 10, width: 70, fontWeight: 500, color: 'var(--text-sub)' }}>{c.l}</span>
                <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: (c.v / catMax * 100) + '%', height: '100%', background: c.c, borderRadius: 3 }} />
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, minWidth: 20, textAlign: 'right' }}>{c.v}</span>
              </div>)}
            </div>
            {/* Productivity circle */}
            <div className="card" style={{ padding: 14, marginTop: 12, display: 'flex', alignItems: 'center', gap: 14 }}>
              <PctCircle pct={prodPct} color={prodPct >= 70 ? BRAND.green : prodPct >= 40 ? BRAND.amber : BRAND.crimson} size={48} strokeW={3} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: BRAND.navy }}>Overall Productivity</div>
                <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{completed.length} of {tasks.length} tasks completed</div>
              </div>
            </div>
          </div>
        </div>
      </div>}

      {/* === KANBAN === */}
      {tab === 'kanban' && <div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
          <input className="form-input" placeholder="Search tasks..." value={search} onChange={e => setSearch(e.target.value)} style={{ fontSize: 11, padding: '6px 10px', width: 200 }} />
          <select className="form-select" style={{ fontSize: 11, padding: '4px 8px', width: 'auto' }} value={filters.priority} onChange={e => setFilters(p => ({ ...p, priority: e.target.value }))}>
            <option value="">All Priorities</option>
            <option>Low</option><option>Medium</option><option>High</option><option>Urgent</option>
          </select>
          <select className="form-select" style={{ fontSize: 11, padding: '4px 8px', width: 'auto' }} value={filters.category} onChange={e => setFilters(p => ({ ...p, category: e.target.value }))}>
            <option value="">All Categories</option>
            <option>Work</option><option>Meeting</option><option>Personal</option><option>Project</option><option>Follow-up</option>
          </select>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
          {['To Do', 'In Progress', 'Waiting', 'Review', 'Completed'].map(col => {
            const colTasks = filteredTasks.filter(t => t.status === col);
            const colColor = col === 'To Do' ? '#6B7280' : col === 'In Progress' ? BRAND.teal : col === 'Waiting' ? BRAND.amber : col === 'Review' ? BRAND.indigo : BRAND.green;
            return <div key={col} style={{ background: 'var(--card-bg)', borderRadius: 8, padding: 8, minHeight: 200 }}
              onDragOver={e => e.preventDefault()} onDrop={e => handleDrop(e, col)}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingBottom: 6, borderBottom: `2px solid ${colColor}` }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: colColor }}>{col}</span>
                <span style={{ fontSize: 10, background: colColor + '15', color: colColor, padding: '1px 7px', borderRadius: 6, fontWeight: 600 }}>{colTasks.length}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {colTasks.map(t => (
                  <div key={t.id} draggable onDragStart={e => handleDragStart(e, t.id)}
                    style={{ padding: '8px 9px', background: '#fff', borderRadius: 6, borderLeft: `3px solid ${t.priority === 'Urgent' ? BRAND.crimson : t.priority === 'High' ? BRAND.amber : t.priority === 'Medium' ? '#6E6A28' : '#6B7280'}`, cursor: 'grab', fontSize: 10, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
                    <div style={{ fontWeight: 600, marginBottom: 2 }}>{t.title}</div>
                    <div style={{ color: 'var(--text-sub)', fontSize: 9 }}>{t.category} · {t.priority}</div>
                    <div style={{ display: 'flex', gap: 3, marginTop: 4 }}>
                      <button className="btn-sm" style={{ fontSize: 7, padding: '1px 4px', background: BRAND.teal, color: '#fff' }} onClick={() => { setDetailTask(t); }}>👁</button>
                      <button className="btn-sm" style={{ fontSize: 7, padding: '1px 4px', background: BRAND.green, color: '#fff' }}
                        onClick={() => setTasks(prev => prev.map(x => x.id === t.id ? { ...x, status: col === 'Completed' ? 'To Do' : 'Completed' } : x))}>✓</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>;
          })}
        </div>
      </div>}

      {/* === CALENDAR === */}
      {tab === 'calendar' && <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-sm" style={{ background: calView === 'month' ? BRAND.teal : 'transparent', color: calView === 'month' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10 }} onClick={() => setCalView('month')}>Month</button>
            <button className="btn-sm" style={{ background: calView === 'week' ? BRAND.teal : 'transparent', color: calView === 'week' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10 }} onClick={() => setCalView('week')}>Week</button>
            <button className="btn-sm" style={{ background: calView === 'day' ? BRAND.teal : 'transparent', color: calView === 'day' ? '#fff' : 'var(--text-sub)', border: '1px solid var(--border)', fontSize: 10 }} onClick={() => setCalView('day')}>Day</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="btn-sm" style={{ border: '1px solid var(--border)', fontSize: 10, background: 'transparent' }} onClick={() => { const d = new Date(calDate); d.setMonth(d.getMonth() - 1); goCal(d); }}>◀</button>
            <span style={{ fontSize: 13, fontWeight: 700, color: BRAND.navy, minWidth: 130, textAlign: 'center' }}>
              {calView === 'month' ? calDate.toLocaleString('default', { month: 'long', year: 'numeric' }) :
               calView === 'week' ? `Week of ${calDays[0]?.toLocaleDateString()}` : calDate.toLocaleDateString()}
            </span>
            <button className="btn-sm" style={{ border: '1px solid var(--border)', fontSize: 10, background: 'transparent' }} onClick={() => { const d = new Date(calDate); d.setMonth(d.getMonth() + 1); goCal(d); }}>▶</button>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} style={{ fontSize: 10, fontWeight: 700, color: BRAND.navy, textAlign: 'center', padding: '4px 0' }}>{d}</div>)}
          {calDays.map((d, i) => {
            const ds = dateStr(d);
            const dayTasks = tasksForDay(d);
            const isToday = ds === todayStr;
            const isOther = d.getMonth() !== calDate.getMonth();
            return <div key={i} style={{ minHeight: 70, background: isToday ? BRAND.teal + '08' : 'var(--card-bg)', borderRadius: 6, padding: 4, border: isToday ? `1px solid ${BRAND.teal}` : '1px solid var(--border)', opacity: isOther ? 0.4 : 1 }}
              onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('taskId'); if (id) setTasks(prev => prev.map(t => t.id === id ? { ...t, startDate: ds } : t)); }}>
              <div style={{ fontSize: 10, fontWeight: isToday ? 800 : 600, color: isToday ? BRAND.teal : 'var(--text-main)', textAlign: 'right', marginBottom: 2 }}>{d.getDate()}</div>
              {dayTasks.slice(0, 3).map(t => (
                <div key={t.id} draggable onDragStart={e => handleDragStart(e, t.id)}
                  style={{ fontSize: 8, padding: '1px 4px', background: t.status === 'Completed' ? BRAND.green + '20' : BRAND.teal + '10', borderRadius: 3, marginBottom: 1, cursor: 'grab', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: t.status === 'Completed' ? 'line-through' : 'none' }}>
                  {t.title}
                </div>
              ))}
              {dayTasks.length > 3 && <div style={{ fontSize: 8, color: 'var(--text-sub)' }}>+{dayTasks.length - 3}</div>}
            </div>;
          })}
        </div>
      </div>}

      {/* === MEETINGS === */}
      {tab === 'meetings' && <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="section-label" style={{ margin: 0, fontSize: 12 }}>All Meetings ({meetings.length})</div>
        </div>
        {meetings.length === 0 ? <div className="card" style={{ padding: 30, textAlign: 'center', fontSize: 11, color: 'var(--text-sub)' }}>No meetings scheduled.</div> :
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {meetings.sort((a, b) => a.date.localeCompare(b.date)).map(m => (
              <div key={m.id} className="card" style={{ padding: '12px 14px', borderLeft: `3px solid ${BRAND.burnt}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: BRAND.navy }}>{m.title}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 2 }}>📅 {m.date} {m.time ? '· 🕐 ' + m.time : ''} {m.location ? '· 📍 ' + m.location : ''}</div>
                  {m.participants.length > 0 && <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 1 }}>👥 {m.participants.join(', ')}</div>}
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', background: BRAND.teal, color: '#fff' }} onClick={() => { setFMeet(m); setEditMeetId(m.id); setShowMeet(true); }}>✎</button>
                  <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', background: '#B83030', color: '#fff' }} onClick={() => delMeet(m.id)}>×</button>
                </div>
              </div>
            ))}
          </div>
        }
      </div>}

      {/* === REPORTS === */}
      {tab === 'reports' && <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10, marginBottom: 16 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 6 }}>Daily Summary</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Today: {todayTasks.length} tasks</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Completed: {todayTasks.filter(t => t.status === 'Completed').length}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Pending: {todayTasks.filter(t => t.status !== 'Completed').length}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Meetings: {todayMeetings.length}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 6 }}>Weekly Summary</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>New: {weekTasks.length} tasks</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Completed: {weekTasks.filter(t => t.status === 'Completed').length}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Overdue: {overdue.length}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 6 }}>Monthly Summary</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Created: {monthTasks.length} tasks</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Completion: {monthTasks.length ? Math.round(monthTasks.filter(t => t.status === 'Completed').length / monthTasks.length * 100) + '%' : '0%'}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 6 }}>Overall</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>All Tasks: {tasks.length}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Completed: {completed.length} ({prodPct}%)</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Overdue: {overdue.length}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>Meetings: {meetings.length}</div>
          </div>
        </div>
        {/* Dept distribution */}
        <div className="card" style={{ padding: 14, marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 8 }}>Tasks by Department</div>
          {Object.entries(deptTasks).map(([d, cnt]) => (
            <div key={d} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
              <span style={{ fontSize: 10, width: 90, fontWeight: 500, color: 'var(--text-sub)' }}>{d}</span>
              <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--border)', overflow: 'hidden' }}>
                <div style={{ width: (cnt / deptMax * 100) + '%', height: '100%', background: BRAND.teal, borderRadius: 4 }} />
              </div>
              <span style={{ fontSize: 10, fontWeight: 700 }}>{cnt}</span>
            </div>
          ))}
        </div>
        {/* Priority breakdown */}
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: BRAND.navy, marginBottom: 8 }}>Priority Breakdown</div>
          {['Urgent', 'High', 'Medium', 'Low'].map(p => {
            const cnt = tasks.filter(t => t.priority === p).length;
            const total = tasks.length || 1;
            return <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
              <span style={{ fontSize: 10, width: 60, fontWeight: 600, color: p === 'Urgent' ? BRAND.crimson : p === 'High' ? BRAND.amber : p === 'Medium' ? '#6E6A28' : '#6B7280' }}>{p}</span>
              <div style={{ flex: 1, height: 8, borderRadius: 4, background: 'var(--border)', overflow: 'hidden' }}>
                <div style={{ width: (cnt / total * 100) + '%', height: '100%', borderRadius: 4, background: p === 'Urgent' ? BRAND.crimson : p === 'High' ? BRAND.amber : p === 'Medium' ? '#6E6A28' : '#6B7280' }} />
              </div>
              <span style={{ fontSize: 10, fontWeight: 700 }}>{cnt} ({Math.round(cnt / total * 100)}%)</span>
            </div>;
          })}
        </div>
      </div>}

      {/* === TASK MODAL === */}
      {showTask && <FormModal title={editTaskId ? 'Edit Task' : 'New Task'} onClose={() => { setShowTask(false); setEditTaskId(null); }} onSave={saveTask}>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8, paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Basic Information</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Task Title *</label>
          <input className="form-input" value={fTask.title} onChange={e => setFTask(p => ({ ...p, title: e.target.value }))} style={{ fontSize: 12 }} placeholder="e.g. Send Monthly Report" /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Description</label>
          <textarea className="form-input" value={fTask.desc} onChange={e => setFTask(p => ({ ...p, desc: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} placeholder="Task details..." /></div>
        <div className="form-row">
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Category</label>
            <select className="form-select" value={fTask.category} onChange={e => setFTask(p => ({ ...p, category: e.target.value }))} style={{ fontSize: 12 }}>
              <option>Work</option><option>Meeting</option><option>Personal</option><option>Project</option><option>Follow-up</option>
            </select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Priority</label>
            <select className="form-select" value={fTask.priority} onChange={e => setFTask(p => ({ ...p, priority: e.target.value }))} style={{ fontSize: 12 }}>
              <option>Low</option><option>Medium</option><option>High</option><option>Urgent</option>
            </select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Status</label>
            <select className="form-select" value={fTask.status} onChange={e => setFTask(p => ({ ...p, status: e.target.value }))} style={{ fontSize: 12 }}>
              <option>Not Started</option><option>In Progress</option><option>Completed</option><option>On Hold</option>
            </select></div>
        </div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '10px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Schedule & Reminder</div>
        <div className="form-row">
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Start Date</label>
            <input type="date" className="form-input" value={fTask.startDate} onChange={e => setFTask(p => ({ ...p, startDate: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Due Date</label>
            <input type="date" className="form-input" value={fTask.dueDate} onChange={e => setFTask(p => ({ ...p, dueDate: e.target.value }))} style={{ fontSize: 12 }} /></div>
        </div>
        <div className="form-row">
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Start Time</label>
            <input type="time" className="form-input" value={fTask.startTime} onChange={e => setFTask(p => ({ ...p, startTime: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>End Time</label>
            <input type="time" className="form-input" value={fTask.endTime} onChange={e => setFTask(p => ({ ...p, endTime: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Reminder</label>
            <select className="form-select" value={fTask.reminder} onChange={e => setFTask(p => ({ ...p, reminder: e.target.value }))} style={{ fontSize: 12 }}>
              <option>10 minutes</option><option>30 minutes</option><option>1 hour</option><option>1 day</option><option>Custom</option>
            </select></div>
        </div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '10px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Assignment</div>
        <div className="form-row">
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Assignee</label>
            <input className="form-input" value={fTask.assignee} onChange={e => setFTask(p => ({ ...p, assignee: e.target.value }))} style={{ fontSize: 12 }} placeholder="Assign to..." /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Department</label>
            <select className="form-select" value={fTask.department} onChange={e => setFTask(p => ({ ...p, department: e.target.value }))} style={{ fontSize: 12 }}>
              {DEPTS.map(d => <option key={d}>{d}</option>)}
            </select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Project</label>
            <input className="form-input" value={fTask.project} onChange={e => setFTask(p => ({ ...p, project: e.target.value }))} style={{ fontSize: 12 }} placeholder="Project name" /></div>
        </div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '10px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Notes</div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Notes</label>
          <textarea className="form-input" value={fTask.notes} onChange={e => setFTask(p => ({ ...p, notes: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} placeholder="Rich notes..." /></div>
        <div style={{ fontSize: 10, fontWeight: 700, color: BRAND.teal, textTransform: 'uppercase', letterSpacing: 1, margin: '10px 0 8px', paddingBottom: 4, borderBottom: '1px solid var(--border)' }}>Checklist</div>
        <div style={{ marginBottom: 8 }}>
          {(fTask.checklist || []).map((item, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
              <input type="checkbox" checked={item.done} onChange={() => setFTask(p => ({ ...p, checklist: p.checklist.map((c, ci) => ci === i ? { ...c, done: !c.done } : c) }))} />
              <input className="form-input" value={item.text} onChange={e => setFTask(p => ({ ...p, checklist: p.checklist.map((c, ci) => ci === i ? { ...c, text: e.target.value } : c) }))} style={{ fontSize: 11, flex: 1 }} />
              <button style={{ background: 'none', border: 'none', color: BRAND.crimson, cursor: 'pointer', fontSize: 12 }} onClick={() => setFTask(p => ({ ...p, checklist: p.checklist.filter((_, ci) => ci !== i) }))}>×</button>
            </div>
          ))}
          <button style={{ fontSize: 10, color: BRAND.teal, background: 'none', border: '1px dashed var(--border)', borderRadius: 4, padding: '4px 10px', cursor: 'pointer', width: '100%' }}
            onClick={() => setFTask(p => ({ ...p, checklist: [...(p.checklist || []), { text: '', done: false }] }))}>+ Add Checklist Item</button>
        </div>
      </FormModal>}

      {/* === MEETING MODAL === */}
      {showMeet && <FormModal title={editMeetId ? 'Edit Meeting' : 'New Meeting'} onClose={() => { setShowMeet(false); setEditMeetId(null); }} onSave={saveMeet}>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Meeting Title *</label>
          <input className="form-input" value={fMeet.title} onChange={e => setFMeet(p => ({ ...p, title: e.target.value }))} style={{ fontSize: 12 }} /></div>
        <div className="form-row">
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Date</label>
            <input type="date" className="form-input" value={fMeet.date} onChange={e => setFMeet(p => ({ ...p, date: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Time</label>
            <input type="time" className="form-input" value={fMeet.time} onChange={e => setFMeet(p => ({ ...p, time: e.target.value }))} style={{ fontSize: 12 }} /></div>
        </div>
        <div className="form-row">
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Location</label>
            <input className="form-input" value={fMeet.location} onChange={e => setFMeet(p => ({ ...p, location: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Online Link</label>
            <input className="form-input" value={fMeet.link} onChange={e => setFMeet(p => ({ ...p, link: e.target.value }))} style={{ fontSize: 12 }} placeholder="https://..." /></div>
        </div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Participants (comma separated)</label>
          <input className="form-input" value={fMeet.participants.join(', ')} onChange={e => setFMeet(p => ({ ...p, participants: e.target.value.split(',').map(x => x.trim()).filter(Boolean) }))} style={{ fontSize: 12 }} placeholder="Name1, Name2" /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Agenda</label>
          <textarea className="form-input" value={fMeet.agenda} onChange={e => setFMeet(p => ({ ...p, agenda: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Meeting Minutes</label>
          <textarea className="form-input" value={fMeet.minutes} onChange={e => setFMeet(p => ({ ...p, minutes: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
        <div className="form-group" style={{ marginBottom: 8 }}><label className="form-label" style={{ fontSize: 10, marginBottom: 2 }}>Action Items</label>
          <textarea className="form-input" value={fMeet.actionItems} onChange={e => setFMeet(p => ({ ...p, actionItems: e.target.value }))} style={{ fontSize: 12, minHeight: 50 }} /></div>
      </FormModal>}

      {/* Detail modal */}
      {detailTask && <div style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }} onClick={() => setDetailTask(null)}>
        <div style={{ background: '#DAD7CB', borderRadius: 16, padding: 24, width: '90%', maxWidth: 450, maxHeight: '90vh', overflow: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.15)' }} onClick={e => e.stopPropagation()}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: BRAND.teal }}>{detailTask.title}</div>
            <button onClick={() => setDetailTask(null)} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer', color: 'var(--text-sub)' }}>×</button>
          </div>
          <div style={{ fontSize: 11, lineHeight: 1.6 }}>
            {detailTask.desc && <div style={{ marginBottom: 6 }}><span style={{ fontWeight: 600 }}>Description:</span> {detailTask.desc}</div>}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
              <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 10, background: BRAND.teal + '12', color: BRAND.teal, fontWeight: 600 }}>{detailTask.category}</span>
              <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 10, background: detailTask.priority === 'Urgent' ? BRAND.crimson + '15' : BRAND.amber + '15', color: detailTask.priority === 'Urgent' ? BRAND.crimson : BRAND.amber, fontWeight: 600 }}>{detailTask.priority}</span>
              <span style={{ padding: '2px 8px', borderRadius: 4, fontSize: 10, background: detailTask.status === 'Completed' ? BRAND.green + '15' : '#6B728015', color: detailTask.status === 'Completed' ? BRAND.green : '#6B7280', fontWeight: 600 }}>{detailTask.status}</span>
            </div>
            <div style={{ color: 'var(--text-sub)' }}>📅 {detailTask.startDate} {detailTask.dueDate ? '→ ' + detailTask.dueDate : ''}</div>
            {detailTask.startTime && <div style={{ color: 'var(--text-sub)' }}>🕐 {detailTask.startTime}{detailTask.endTime ? ' - ' + detailTask.endTime : ''}</div>}
            <div style={{ color: 'var(--text-sub)' }}>👤 {detailTask.assignee} · 🏢 {detailTask.department}</div>
            {detailTask.project && <div style={{ color: 'var(--text-sub)' }}>📁 Project: {detailTask.project}</div>}
            {detailTask.notes && <div style={{ marginTop: 6 }}><span style={{ fontWeight: 600 }}>Notes:</span><br />{detailTask.notes}</div>}
            {detailTask.checklist && detailTask.checklist.length > 0 && <div style={{ marginTop: 6 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>Checklist:</div>
              {detailTask.checklist.map((c, i) => <div key={i} style={{ fontSize: 10, padding: '2px 0' }}>{c.done ? '✅' : '☐'} {c.text}</div>)}
            </div>}
          </div>
        </div>
      </div>}
    </div>;
  }

  const DEPT_KPI_FRAMEWORK = {"depts":[{"name":"قسم الرقابة و التنظيم","divisions":[{"name":"التصاريح","operations":[{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التصاريح","mainProcess":"ادارة التصاريح","subProcess":"تجديد تصريح تشغيل سنوي","indicator":"نسبة الالتزام بتجديد التصاريح ضمن الوقت المحدد","frequency":"شهري","target":"1"},{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التصاريح","mainProcess":"ادارة التصاريح","subProcess":"إصدار تصريح تشغيل سنوي","indicator":"نسبة الالتزام بالوقت المحدد لاصدار التصاريح","frequency":"شهري","target":"1"},{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التصاريح","mainProcess":"ادارة التصاريح","subProcess":"إلغاء تصريح تشغيل","indicator":"نسبة الالتزام بإلغاء التصاريح ضمن الوقت المحدد","frequency":"شهري","target":"1"},{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التصاريح","mainProcess":"ادارة التصاريح","subProcess":"إصدار تصريح مؤقت","indicator":"نسبة التصاريح المؤقتة الصادرة ضمن الوقت","frequency":"شهري","target":"1"}],"goals":[],"strategic":[]},{"name":"التسويق و الفعاليات","operations":[{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ادارة الاتصال و التسويق","subProcess":"التغطية الإعلامية","indicator":"نسبة الالتزام بخطة نشر الأخبار الصحفية","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ادارة الاتصال و التسويق","subProcess":"النشر على القنوات الرقمية","indicator":"عدد المنشورات في القنوات الرقمية","frequency":"ربع سنوي","target":"22"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ادارة الاتصال و التسويق","subProcess":"تنفيذ الحملات التسويقية","indicator":"عدد الحملات التسويقية المنفذة","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ادارة الاتصال و التسويق","subProcess":"إعداد الخطة السنوية للتسويق","indicator":"خطة تسويق معدة و معتمدة","frequency":"سنوي","target":"0.01"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ترويج سياحة المغامرات","subProcess":"تنظيم الفعاليات","indicator":"نسبة رضا المتعاملين عن الفعاليات","frequency":"ربع سنوي","target":"0.9"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ترويج سياحة المغامرات","subProcess":"إعداد اجندة الفعاليات","indicator":"نسبة الالتزام بخطة الفعاليات السنوية","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ترويج سياحة المغامرات","subProcess":"المشاركة في فعالية خارجية","indicator":"نسبة الالتزام بخطة المشاركات الخارجية","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"استقطاب و تنمية مهارات المغامرين","orgUnit":"التسويق و الفعاليات","mainProcess":"ترويج سياحة المغامرات","subProcess":"الموافقة على إقامة فعالية","indicator":"نسبة الفعاليات المنفذة من اجمالي الطلبات الواردة","frequency":"ربع سنوي","target":"0.8"}],"goals":[],"strategic":[]},{"name":"التخطيط الاستراتيجي","operations":[{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"التخطيط الاستراتيجي","mainProcess":"ادارة الاستراتيجية","subProcess":"تنفيذ المقارنات المعيارية","indicator":"عدد المقارنات المعيارية","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"التخطيط الاستراتيجي","mainProcess":"ادارة الاستراتيجية","subProcess":"قياس اداء العمليات","indicator":"نسبة تحقيق الغايات الاستراتيجية و التشغيلية","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"التخطيط الاستراتيجي","mainProcess":"ادارة الاستراتيجية","subProcess":"تنفيذ استبيان","indicator":"نسبة تنفيذ الاستبيانات المخططة لقياس رضا الفئات المستهدفة خلال فترة زمنية محددة","frequency":"ربع سنوي","target":"0.8"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"التخطيط الاستراتيجي","mainProcess":"التخطيط الاستراتيجي","subProcess":"إعداد المبادرات و المشاريع و البرامج","indicator":"مبادرات و مشاريع و برامج معدة و معتمدة","frequency":"ربع سنوي","target":"10"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"التخطيط الاستراتيجي","mainProcess":"التخطيط الاستراتيجي","subProcess":"إعداد الأهداف الاستراتيجية","indicator":"أهداف استراتيجية معدة و معتمدة","frequency":"ربع سنوي","target":"5"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"التخطيط الاستراتيجي","mainProcess":"التخطيط الاستراتيجي","subProcess":"إعداد الخطة التشغيلية","indicator":"خطط تشغيلية معدة و معتمدة","frequency":"ربع سنوي","target":"5"}],"goals":[],"strategic":[]},{"name":"الأصول","operations":[{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"الأصول","mainProcess":"ادارة الأصول","subProcess":"اجرائات الصيانة التصحيحية","indicator":"نسبة الصيانة المستقلة المنفذة","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"الأصول","mainProcess":"ادارة الأصول","subProcess":"اجراء إصلاح الحوادث","indicator":"البعد الزمني المستغرق لصيانة الحوادث","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"تعزيز مكانة الفجيرة في سياحة المغامرات","orgUnit":"الأصول","mainProcess":"ادارة الأصول","subProcess":"ادارة الأصول","indicator":"نسبة الالتزام بتسجيل أصول المركز","frequency":"شهري","target":"1"}],"goals":[],"strategic":[]},{"name":"التفتيش","operations":[{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"التفتيش","mainProcess":"التفتيش و التقييم","subProcess":"اعداد الخطة السنوية للتفتيش","indicator":"نسية الالتزام بتنفيذ خطة التفتيش السنوية","frequency":"شهري","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"التفتيش","mainProcess":"التفتيش و التقييم","subProcess":"تقييم اداء المشغل","indicator":"عدد الشركات المحققة للحد الادنى من المعايير","frequency":"شهري","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"التفتيش","mainProcess":"التفتيش و التقييم","subProcess":"زيارة ميدانية لموقع تشغيل قيد الإنشاء","indicator":"نسبة التزام المواقع بمعايير الأمن و السلامة","frequency":"شهري","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"التفتيش","mainProcess":"التفتيش و التقييم","subProcess":"زيارة ميدانية لموقع تشغيل قائم","indicator":"نسبة التزام الشركات بمتطلبات انشطة المغامرات","frequency":"شهري","target":"0.8"}],"goals":[],"strategic":[]},{"name":"صيانة المواقع","operations":[{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"صيانة المواقع","mainProcess":"تشغيل انشطة المغامرات","subProcess":"اعداد الخطة السنوية للصيانة","indicator":"نسبة المواقع و المسارات التي تم صيانتها","frequency":"نصف سنوي","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"صيانة المواقع","mainProcess":"تشغيل انشطة المغامرات","subProcess":"صيانة موقع تشغيل","indicator":"نسبة مواقع التشغيل المنجزة ضمن الوقت","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"صيانة المواقع","mainProcess":"تشغيل انشطة المغامرات","subProcess":"صيانة مسار جبلي","indicator":"نسبة المسارات الجبلية المنجزة ضمن الوقت","frequency":"ربع سنوي","target":"1"}],"goals":[],"strategic":[]},{"name":"الاستكشاف","operations":[{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"الاستكشاف","mainProcess":"تشغيل انشطة المغامرات (البحث و اكتشاف مواقع المغامرات","subProcess":"تصميم باقات المغامرات (بحري - جوي - ارضي)","indicator":"عدد الباقات الجديدة المعتمدة حسب الخطة","frequency":"ربع سنوي","target":"3"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"الاستكشاف","mainProcess":"تشغيل انشطة المغامرات (البحث و اكتشاف مواقع المغامرات","subProcess":"إنشاء مسار جبلي","indicator":"عدد المسارات الجبلية الجديدة المنشأة","frequency":"ربع سنوي","target":"3"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"الاستكشاف","mainProcess":"تشغيل انشطة المغامرات (البحث و اكتشاف مواقع المغامرات","subProcess":"تحديد موقع تشغيل","indicator":"عدد مواقع التشغيل الجديدة المعتمدة","frequency":"ربع سنوي","target":"4"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"الاستكشاف","mainProcess":"تشغيل انشطة المغامرات (البحث و اكتشاف مواقع المغامرات","subProcess":"تعديل و تطوير مسار جبلي قائم","indicator":"عدد المسارات الجبلية التي تم التطوير عليها","frequency":"ربع سنوي","target":"1"}],"goals":[],"strategic":[]},{"name":"ادارة المشاريع","operations":[{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"ادارة المشاريع","mainProcess":"تطوير البنية التحتية","subProcess":"ادارة المشاريع (اغلاق المشروع)","indicator":"نسبة الالتزام بخطوات اغلاق المشروع","frequency":"سنوي","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"ادارة المشاريع","mainProcess":"تطوير البنية التحتية","subProcess":"ادارة المشاريع  (التحضير لتنفيذ المشروع)","indicator":"نسبة الالتزام بالتحضير ضمن الوقت المحدد","frequency":"نصف سنوي","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"ادارة المشاريع","mainProcess":"تطوير البنية التحتية","subProcess":"ادارة المشاريع (متابعة إنجاز مشروع)","indicator":"نسبة الالتزام بالانتهاء من تسليم المشروع","frequency":"نصف سنوي","target":"1"},{"strategicGoal":"تطوير البنية التحتية و توسعة المسارات الجبلية لتعزيز ممارسة انشطة المغامرات في الفجيرة","orgUnit":"ادارة المشاريع","mainProcess":"تطوير البنية التحتية","subProcess":"ادارة المشاريع (اعداد خطة المشاريع السنوية)","indicator":"نسبة الالتزام بإعداد خطة المشاريع السنوية ضمن الوقت المحدد","frequency":"نصف سنوي","target":"1"}],"goals":[],"strategic":[]},{"name":"التدريب الفني","operations":[{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التدريب الفني","mainProcess":"تنمية مهارات ممارسة المغامرات","subProcess":"تسجيل الدورة التدريبية","indicator":"نسبة الالتزام بالتسجيل بالدورة التدريبية","frequency":"شهري","target":"1"},{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التدريب الفني","mainProcess":"تنمية مهارات ممارسة المغامرات","subProcess":"تنفيذ التدريب الفني","indicator":"عدد المتدربين الذين اجتازو التدريب بنجاح","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التدريب الفني","mainProcess":"تنمية مهارات ممارسة المغامرات","subProcess":"اعداد الحقيبة التدريبية","indicator":"نسبة الالتزام بمعايير جودة المواد التدريبية","frequency":"ربع سنوي","target":"1"},{"strategicGoal":"خلق بيئة آمنة للمارسة المغامرات","orgUnit":"التدريب الفني","mainProcess":"تنمية مهارات ممارسة المغامرات","subProcess":"اعداد خطة التدريب الفني السنوية","indicator":"خطة تدريب معدة و معتمدة","frequency":"ربع سنوي","target":"1"}],"goals":[],"strategic":[]}]}]};
  function KPIEvidenceView() {
    const LS_FW = 'sp_dept_framework';
    interface SectionItem { strategicGoal: string; orgUnit?: string; mainProcess?: string; subProcess?: string; goal?: string; indicator: string; frequency: string; target: string; }
    interface Division { name: string; operations: SectionItem[]; goals: SectionItem[]; strategic: SectionItem[]; }
    interface Dept { name: string; divisions: Division[]; }
    const [fwData, setFwData] = useState<Dept[]>(() => { const d = loadP(LS_FW, null); return d || DEPT_KPI_FRAMEWORK.depts; });
    const [expandedDivs, setExpandedDivs] = useState<Record<string, boolean>>({});
    const [fwTab, setFwTab] = useState<'framework' | 'monthly'>('framework');
    const [editModal, setEditModal] = useState<{ deptIdx: number; divIdx: number; section: 'operations' | 'goals' | 'strategic'; item: SectionItem; idx: number | null } | null>(null);
    const [addDeptModal, setAddDeptModal] = useState(false);
    const [addDivModal, setAddDivModal] = useState<{ deptIdx: number } | null>(null);
    const [editName, setEditName] = useState('');
    const [editForm, setEditForm] = useState<SectionItem | null>(null);
    useEffect(() => { saveP(LS_FW, fwData); }, [fwData]);
    const allOps = fwData.reduce((s, d) => s + d.divisions.reduce((s2, dv) => s2 + dv.operations.length, 0), 0);
    const allGoals = fwData.reduce((s, d) => s + d.divisions.reduce((s2, dv) => s2 + dv.goals.length, 0), 0);
    const allStrat = fwData.reduce((s, d) => s + d.divisions.reduce((s2, dv) => s2 + dv.strategic.length, 0), 0);
    const divKey = (d: string, dv: string) => d + '|' + dv;
    const itemFields = (sec: string) => {
      if (sec === 'operations') return ['strategicGoal','orgUnit','mainProcess','subProcess','indicator','frequency','target'];
      if (sec === 'goals') return ['strategicGoal','orgUnit','goal','indicator','frequency','target'];
      return ['strategicGoal','indicator','frequency','target'];
    };
    const emptyItem = (sec: string): SectionItem => {
      const base = { strategicGoal: '', indicator: '', frequency: '', target: '' };
      if (sec === 'operations') return { ...base, orgUnit: '', mainProcess: '', subProcess: '' };
      if (sec === 'goals') return { ...base, orgUnit: '', goal: '' };
      return base;
    };
    const saveItem = () => {
      if (!editModal || !editForm) return;
      const { deptIdx, divIdx, section, idx } = editModal;
      setFwData(prev => {
        const next = JSON.parse(JSON.stringify(prev));
        const arr = next[deptIdx].divisions[divIdx][section];
        if (idx !== null) arr[idx] = editForm; else arr.push(editForm);
        return next;
      });
      setEditModal(null); setEditForm(null);
    };
    const deleteItem = (deptIdx: number, divIdx: number, section: 'operations' | 'goals' | 'strategic', idx: number) => {
      if (!confirm('Delete this KPI?')) return;
      setFwData(prev => {
        const next = JSON.parse(JSON.stringify(prev));
        next[deptIdx].divisions[divIdx][section].splice(idx, 1);
        return next;
      });
    };
    const addDept = () => {
      if (!editName.trim()) return;
      setFwData(prev => [...prev, { name: editName.trim(), divisions: [] }]);
      setEditName(''); setAddDeptModal(false);
    };
    const addDiv = () => {
      if (!addDivModal || !editName.trim()) return;
      setFwData(prev => {
        const next = JSON.parse(JSON.stringify(prev));
        next[addDivModal.deptIdx].divisions.push({ name: editName.trim(), operations: [], goals: [], strategic: [] });
        return next;
      });
      setEditName(''); setAddDivModal(null);
    };
    if (fwTab === 'monthly') return <MonthlyEvidenceTab onBack={() => setFwTab('framework')} addAudit={addAudit} />;
    const renderTable = (sec: 'operations' | 'goals' | 'strategic', items: SectionItem[], deptIdx: number, divIdx: number) => {
      const fields = itemFields(sec);
      const secColor = sec === 'operations' ? BRAND.burnt : sec === 'goals' ? BRAND.green : BRAND.indigo;
      const filtered = items.filter(i => i.indicator);
      return <div style={{ marginBottom: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: secColor }}>{sec === 'operations' ? 'Operations KPIs' : sec === 'goals' ? 'Unit Goals KPIs' : 'Strategic KPIs'}</span>
          <span style={{ fontSize: 11, color: secColor, background: secColor + '12', padding: '1px 8px', borderRadius: 4 }}>{filtered.length}</span>
          <button style={{ fontSize: 11, padding: '3px 10px', background: secColor, color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer', marginLeft: 'auto', fontWeight: 600 }}
            onClick={() => { setEditModal({ deptIdx, divIdx, section: sec, item: emptyItem(sec), idx: null }); setEditForm(emptyItem(sec)); }}>+ Add</button>
        </div>
        {filtered.length > 0 && <div style={{ border: `1px solid var(--border)`, borderRadius: 6, overflow: 'hidden' }}>
          {filtered.map((item, idx) => {
            const vals = fields.map(f => (item as any)[f] || '');
            return <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderBottom: idx < filtered.length - 1 ? '1px solid var(--border)' : 'none', background: idx % 2 === 0 ? '#fff' : secColor + '03' }}>
              {vals.map((v: string, vi: number) => <span key={vi} style={{ fontSize: 12, flex: vi === 0 ? 2 : 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{v}</span>)}
              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                <button style={{ fontSize: 11, padding: '2px 8px', background: BRAND.teal + '15', color: BRAND.teal, border: 'none', borderRadius: 3, cursor: 'pointer' }} onClick={() => { setEditModal({ deptIdx, divIdx, section: sec, item: { ...item }, idx }); setEditForm({ ...item }); }}>✎</button>
                <button style={{ fontSize: 11, padding: '2px 8px', background: '#B83030' + '15', color: '#B83030', border: 'none', borderRadius: 3, cursor: 'pointer' }} onClick={() => deleteItem(deptIdx, divIdx, sec, idx)}>✕</button>
              </div>
            </div>;
          })}
        </div>}
      </div>;
    };
    const sc = (s: string) => s === 'operations' ? BRAND.burnt : s === 'goals' ? BRAND.green : BRAND.indigo;
    return <div style={{ fontFamily: FONT }}>
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 36, height: 36, background: `linear-gradient(135deg, ${BRAND.teal}, ${BRAND.navy})`, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 17 }}>📊</div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: BRAND.navy }}>Department KPI Framework</div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 1 }}>{fwData.length} departments · {fwData.reduce((s, d) => s + d.divisions.length, 0)} divisions</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button className="btn-sm" style={{ background: '#fff', color: BRAND.navy, border: '1px solid var(--border)', borderRadius: 8, padding: '7px 14px', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
            onClick={() => setFwTab('monthly')}>📁 Monthly Evidence</button>
          <label style={{ padding: '7px 16px', background: BRAND.teal, color: '#fff', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            + Upload Excel
            <input type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={e => {
              const f = e.target.files?.[0]; if (!f) return;
              const r = new FileReader();
              r.onload = () => {
                import('xlsx').then(XLSX => {
                  const wb = XLSX.read(r.result as string, { type: 'binary' });
                  const raw = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[wb.SheetNames[0]], { defval: '', header: 1 });
                  const parsed: Dept[] = []; let curDept: Dept | null = null; let curDiv: Division | null = null; let sec: 'operations' | 'goals' | 'strategic' | null = null;
                  for (const row of raw) {
                    const c = row.map((x: any) => String(x).trim());
                    if (c[0].startsWith('قسم ')) { curDept = { name: c[0], divisions: [] }; parsed.push(curDept); curDiv = null; sec = null; }
                    else if (c[0].startsWith('شعبة ')) { curDiv = { name: c[0], operations: [], goals: [], strategic: [] }; if (curDept) curDept.divisions.push(curDiv); sec = null; }
                    else if (c[0].includes('مؤشرات العمليات')) sec = 'operations';
                    else if (c[0].includes('مؤشرات اهداف') || c[0].includes('مؤشرات أهداف')) sec = 'goals';
                    else if (c[0] === 'مؤشرات الاستراتيجي' || c[0] === 'مؤشرات الاستراتيجي ') sec = 'strategic';
                    else if (c[0] === 'الهدف الاستراتيجي' || c[0] === 'الهدف الاستراتيجي ' || c[0] === 'اسم الهدف الاستراتيجي') continue;
                    else if (c[0] === '' && c[1] === '' && c[2] === '' && c[3] === '') continue;
                    else if (curDiv && sec) {
                      const t = sec === 'operations' ? curDiv.operations : sec === 'goals' ? curDiv.goals : curDiv.strategic;
                      if (sec === 'operations') t.push({ strategicGoal: c[0], orgUnit: c[1], mainProcess: c[2], subProcess: c[3], indicator: c[4], frequency: c[5] || '', target: c[6] || '' });
                      else if (sec === 'goals') t.push({ strategicGoal: c[0], orgUnit: c[1], goal: c[2], indicator: c[3], frequency: c[4] || '', target: c[5] || '' });
                      else t.push({ strategicGoal: c[0], indicator: c[1], frequency: c[2] || '', target: c[3] || '' });
                    }
                  }
                  if (parsed.length) { setFwData(parsed); addAudit('Framework Uploaded', `${parsed.length} departments from ${f.name}`); }
                }).catch(() => {});
              }; r.readAsBinaryString(f);
            }} />
          </label>
          <button style={{ padding: '7px 16px', background: BRAND.navy, color: '#fff', borderRadius: 8, fontSize: 12, fontWeight: 700, border: 'none', cursor: 'pointer' }}
            onClick={() => { setEditName(''); setAddDeptModal(true); }}>+ Add Dept</button>
        </div>
      </div>

      {/* Summary bar */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        {[
          { l: 'Departments', v: fwData.length, c: BRAND.teal },
          { l: 'Divisions', v: fwData.reduce((s, d) => s + d.divisions.length, 0), c: BRAND.indigo },
          { l: 'Operations KPIs', v: allOps, c: BRAND.burnt },
          { l: 'Unit Goals', v: allGoals, c: BRAND.green },
          { l: 'Strategic KPIs', v: allStrat, c: BRAND.navy },
        ].map(s => (
          <div key={s.l} style={{ display: 'flex', alignItems: 'center', gap: 6, background: '#fff', borderRadius: 8, padding: '6px 12px', border: '1px solid var(--border)' }}>
            <span style={{ fontSize: 16, fontWeight: 900, color: s.c }}>{s.v}</span>
            <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>{s.l}</span>
          </div>
        ))}
      </div>

      {/* Departments */}
      {fwData.length === 0 && (
        <div style={{ textAlign: 'center', padding: '60px 20px', background: '#fff', borderRadius: 12, border: '2px dashed var(--border)' }}>
          <div style={{ fontSize: 36, marginBottom: 8 }}>📋</div>
          <div style={{ fontSize: 16, fontWeight: 700, color: BRAND.navy, marginBottom: 6 }}>No departments defined</div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 14 }}>Upload an Excel file or click + Add Dept to create one</div>
          <button style={{ padding: '8px 20px', background: BRAND.navy, color: '#fff', borderRadius: 8, fontSize: 13, fontWeight: 700, border: 'none', cursor: 'pointer' }}
            onClick={() => { setEditName(''); setAddDeptModal(true); }}>+ Add Department</button>
        </div>
      )}

      {fwData.map((dept, di) => {
        const deptOpen = expandedDivs['dept_' + di] ?? true;
        const totalDivs = dept.divisions.length;
        return <div key={di} style={{ marginBottom: 12, background: '#fff', borderRadius: 10, border: '1px solid var(--border)', overflow: 'hidden' }}>
          {/* Dept header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 16px', cursor: 'pointer', borderLeft: `4px solid ${BRAND.teal}`, background: BRAND.teal + '04' }}
            onClick={() => setExpandedDivs(prev => ({ ...prev, ['dept_' + di]: !prev['dept_' + di] }))}>
            <span style={{ fontSize: 13, color: 'var(--text-sub)', transition: 'transform .15s', transform: deptOpen ? 'rotate(90deg)' : '' }}>▶</span>
            <span style={{ fontSize: 15, fontWeight: 800, color: BRAND.navy, flex: 1 }}>{dept.name}</span>
            <span style={{ fontSize: 11, color: 'var(--text-sub)', background: BRAND.teal + '10', padding: '2px 10px', borderRadius: 6 }}>{totalDivs} division{totalDivs !== 1 ? 's' : ''}</span>
            <div style={{ display: 'flex', gap: 4 }}>
              <button style={{ fontSize: 11, padding: '3px 8px', background: 'transparent', color: BRAND.green, border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer' }}
                onClick={e => { e.stopPropagation(); setEditName(dept.name); setAddDeptModal(true); }}>✎</button>
              <button style={{ fontSize: 11, padding: '3px 8px', background: 'transparent', color: BRAND.teal, border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer' }}
                onClick={e => { e.stopPropagation(); setEditName(''); setAddDivModal({ deptIdx: di }); }}>+</button>
              <button style={{ fontSize: 11, padding: '3px 8px', background: 'transparent', color: '#B83030', border: '1px solid var(--border)', borderRadius: 4, cursor: 'pointer' }}
                onClick={e => { e.stopPropagation(); if (confirm(`Delete "${dept.name}"?`)) setFwData(prev => prev.filter((_, i) => i !== di)); }}>✕</button>
            </div>
          </div>

          {/* Divisions */}
          {deptOpen && dept.divisions.map((dv, dvi) => {
            const ek = 'div_' + di + '_' + dvi;
            const isOpen = expandedDivs[ek] ?? true;
            const opCount = dv.operations.filter(i => i.indicator).length;
            const goCount = dv.goals.filter(i => i.indicator).length;
            const stCount = dv.strategic.filter(i => i.indicator).length;
            return <div key={dvi} style={{ borderTop: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 16px 8px 34px', cursor: 'pointer', background: 'var(--input-bg)' }}
                onClick={() => setExpandedDivs(prev => ({ ...prev, [ek]: !prev[ek] }))}>
                <span style={{ fontSize: 11, color: 'var(--text-sub)', transition: 'transform .15s', transform: isOpen ? 'rotate(90deg)' : '' }}>▶</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: BRAND.navy, flex: 1 }}>{dv.name}</span>
                {opCount > 0 && <span style={{ fontSize: 11, background: BRAND.burnt + '15', color: BRAND.burnt, padding: '2px 10px', borderRadius: 8, fontWeight: 600 }}>⚙ {opCount}</span>}
                {goCount > 0 && <span style={{ fontSize: 11, background: BRAND.green + '15', color: BRAND.green, padding: '2px 10px', borderRadius: 8, fontWeight: 600 }}>🎯 {goCount}</span>}
                {stCount > 0 && <span style={{ fontSize: 11, background: BRAND.indigo + '15', color: BRAND.indigo, padding: '2px 10px', borderRadius: 8, fontWeight: 600 }}>🏆 {stCount}</span>}
              </div>
              {isOpen && <div style={{ padding: '8px 16px 12px 34px' }}>
                {renderTable('operations', dv.operations, di, dvi)}
                {renderTable('goals', dv.goals, di, dvi)}
                {renderTable('strategic', dv.strategic, di, dvi)}
              </div>}
            </div>;
          })}
        </div>;
      })}

      {/* Edit/Add KPI Modal */}
      {editModal && editForm && <FormModal title={editModal.idx !== null ? 'Edit KPI' : 'Add KPI'} onClose={() => { setEditModal(null); setEditForm(null); }} onSave={() => { if (editForm.indicator.trim()) saveItem(); }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: sc(editModal.section), marginBottom: 12, padding: '8px 12px', background: sc(editModal.section) + '08', borderRadius: 6 }}>
            <span>{editModal.section === 'operations' ? '⚙' : editModal.section === 'goals' ? '🎯' : '🏆'}</span>
            {editModal.section === 'operations' ? 'Operations KPI' : editModal.section === 'goals' ? 'Unit Goal KPI' : 'Strategic KPI'}
          </div>
          {itemFields(editModal.section).map(f => (
            <div key={f} className="form-group" style={{ marginBottom: 8 }}>
              <label className="form-label" style={{ fontSize: 11, marginBottom: 3, fontWeight: 600, color: BRAND.navy }}>{f.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase())}</label>
              <input className="form-input" value={(editForm as any)[f] || ''} onChange={e => setEditForm(prev => prev ? { ...prev, [f]: e.target.value } : null)} style={{ fontSize: 12, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--border)' }} />
            </div>
          ))}
        </div>
      </FormModal>}

      {/* Add Department Modal */}
      {addDeptModal && <FormModal title="Department" onClose={() => setAddDeptModal(false)} onSave={addDept}>
        <div className="form-group" style={{ marginBottom: 8 }}>
          <label className="form-label" style={{ fontSize: 11, marginBottom: 3, fontWeight: 600 }}>Department Name (Arabic)</label>
          <input className="form-input" value={editName} onChange={e => setEditName(e.target.value)} style={{ fontSize: 13, padding: '8px 12px', borderRadius: 6, border: '1px solid var(--border)' }} placeholder="e.g. قسم الرقابة و التنظيم" autoFocus />
        </div>
      </FormModal>}

      {/* Add Division Modal */}
      {addDivModal && <FormModal title="Division" onClose={() => setAddDivModal(null)} onSave={addDiv}>
        <div className="form-group" style={{ marginBottom: 8 }}>
          <label className="form-label" style={{ fontSize: 11, marginBottom: 3, fontWeight: 600 }}>Division Name (Arabic)</label>
          <input className="form-input" value={editName} onChange={e => setEditName(e.target.value)} style={{ fontSize: 13, padding: '8px 12px', borderRadius: 6, border: '1px solid var(--border)' }} placeholder="e.g. شعبة التدريب" autoFocus />
        </div>
      </FormModal>}
    </div>;
  }

  const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const EVIDENCE_MONTH_KEYS = ['2026-01','2026-02','2026-03','2026-04','2026-05','2026-06','2026-07','2026-08','2026-09','2026-10','2026-11','2026-12'];

  /* ====== MONTHLY EVIDENCE (sub-view) ====== */
  const SEED_KPI_EVIDENCE = { '2026-05': [{"name":"نسبة توفر الأنظمة والمنصة الرقمية للمركز","owner":"أرشد","achievement":1,"evidence":"https://adaadevelopment.sharepoint.com/:f:/r/sites/FADVENTURES/DocLib3/%D8%A7%D8%AF%D9%84%D8%A9%20%D8%A7%D9%84%D9%85%D8%A4%D8%B4%D8%B1%D8%A7%D8%AA/May/May%20-%20%D9%86%D8%B3%D8%A8%D8%A9%20%D8%AA%D9%88%D9%81%D8%B1%20%D8%A7%D9%84%D8%A3%D9%86%D8%B8%D9%85%D8%A9%20%D9%88%D8%A7%D9%84%D9%85%D9%86%D8%B5%D8%A9%20%D8%A7%D9%84%D8%B1%D9%82%D9%85%D9%8A%D8%A9%20%D9%84%D9%84%D9%85%D8%B1%D9%83%D8%B2?csf=1&web=1&e=EE4N5w","sheet":"1","note":"الموقع الالكتروني"},{"name":"نسبة الالتزام بتجديد التصاريح ضمن الوقت المحدد","owner":"محمد ابو بكر","achievement":1,"evidence":"لم يتم تجديد اي تصريح في شهر مايو، وفي حال وجود اي طلب تجديد يتم عمله بالوقت المحدد","sheet":"1","note":"نعتبره تراكمي"},{"name":"نسبة الالتزام بإلغاء  التصاريح ضمن الوقت المحدد","owner":"محمد ابو بكر","achievement":1,"evidence":"لا يوجد طلبات لإلغاء التصاريح, وفي حال وجود طلبات يتم الغائها بالوقت المحدد بعد مناقشة اسباب طلب الإلغاء.","sheet":"1","note":"نعتبره تراكمي"},{"name":"نسبة الالتزام بتنفيذ خطة التفتيش السنوية","owner":"مصفطى","achievement":1,"evidence":"https://adaadevelopment.sharepoint.com/:f:/r/sites/FADVENTURES/DocLib3/%D8%A7%D8%AF%D9%84%D8%A9%20%D8%A7%D9%84%D9%85%D8%A4%D8%B4%D8%B1%D8%A7%D8%AA/May/%D9%86%D8%B3%D8%A8%D8%A9%20%D8%A7%D9%84%D8%A7%D9%84%D8%AA%D8%B2%D8%A7%D9%85%20%D8%A8%D8%AA%D9%86%D9%81%D9%8A%D8%B0%20%D8%AE%D8%B7%D8%A9%20%D8%A7%D9%84%D8%AA%D9%81%D8%AA%D9%8A%D8%B4%20%D8%A7%D9%84%D8%B3%D9%86%D9%88%D9%8A%D8%A9?csf=1&web=1&e=feoQGM","sheet":"1","note":""},{"name":"نسبة التزام الشركات بمتطلبات انشطة المغامرات","owner":"محمد ابو بكر","achievement":1,"evidence":"جميع الشركات المسجلة ملتزمة بمتطلبات انشطة المغامرات","sheet":"1","note":"تم رفع التامين و الرخصة"},{"name":"نسبة التزام المواقع بمعايير الأمن والسلامة","owner":"مصطفى","achievement":1,"evidence":"جميع المسارات سليمة وجاهزة للاستخدام من قبل المغامرين","sheet":"1","note":""},{"name":"عدد الشركات المحققة للحد الأدنى من المعايير","owner":"محمد ابو بكر","achievement":1,"evidence":"جميع الشركات الحاصلة على تصريح محققة للحد الأدنى من المعايير وكذلك الشركات الحاصلة على الرخصة التجارية تم تخصيص تصريح لكل منها","sheet":"1","note":""},{"name":"نسبة الالتزام بتسجيل أصول المركز","owner":"عايشة","achievement":1,"evidence":"عدد الأصول 395 وتم تسجيلها في النظام","sheet":"1","note":"تراكمي"},{"name":"عدد حالات الصيانة التي تم تنفيذها لمناطق التخييم","owner":"مصطفى","achievement":0,"evidence":"لم يتم عمل اي حالة صيانة خلال شهر مايو","sheet":"1","note":"لم يتم"},{"name":"نسبة الالتزام بالتسجيل بالدورة التدريبية","owner":"هيثم","achievement":0,"evidence":"لم يتم عقد اي دورة تدريبية خلال شهر مايو","sheet":"1","note":"لم يتم"},{"name":"نسبة الالتزام بالوقت المحدد لإصدار التصاريح","owner":"محمد ابو بكر","achievement":1,"evidence":"لم يتم إصدار اي تصريح جديد خلال شهر مايو","sheet":"1","note":"تراكمي"},{"name":"متوسط نسبة الإنجاز الفعلي لمحفظة المشاريع (شهري)","owner":"عبدالرحمن","achievement":0,"evidence":"لم يتم اعتماد موازنة المشاريع من قبل الجهات المختصة","sheet":"1","note":""},{"name":"نسبة الالتزام بإعداد الخطة التسويقية السنوية","owner":"رامي","achievement":1,"evidence":"تم إعداد خطة التسويق السنوية خلال الوقت المحدد","sheet":"1","note":""},{"name":"نسبة إصدار بطاقات العضوية","owner":"هيثم","achievement":0,"evidence":"تم إعداد مسودة بطاقات العضوية مع لجنة إدارة المرافق","sheet":"1","note":""},{"name":"معدل رصد المخالفات التفتيشية","owner":"مصطفى - ابو بكر","achievement":1,"evidence":"تم رصد المخالفات التفتيشية خلال شهرالمايو","sheet":"1","note":""},{"name":"نسبة رضا المتدربين","owner":"هيثم","achievement":0,"evidence":"لا يوجد دورة تدريبية","sheet":"1","note":"لم يتم"},{"name":"نسبة المتدربين حسب الخطة","owner":"هيثم","achievement":0,"evidence":"لم يتم عقد دورة تدريبية","sheet":"1","note":"لم يتم"},{"name":"نسبة المسارات الجبلية التي تم صيانتها ضمن البعد الزمني المحدد","owner":"مصطفى","achievement":0,"evidence":"لم يتم صيانة المسارات الجبلية خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة مواقع التشغيل الجبلية التي تم صيانتها ضمن البعد الزمني المحدد","owner":"مصطفى","achievement":0,"evidence":"لم يتم تنفيذ اي أعمال صيانة خلال شهر مايو","sheet":"2","note":""},{"name":"إجمالي عدد الشركات المشغلة","owner":"ابو بكر","achievement":1,"evidence":"يوجد 18 شركة مشغلة","sheet":"2","note":""},{"name":"معدل التطوير على المسارات الجبلية القائمة","owner":"مصطفى","achievement":0,"evidence":"لم يتم التطوير على المسارات الجبلية","sheet":"2","note":"لم يتم"},{"name":"نسبة إصدار تصاريح جديدة","owner":"ابو بكر","achievement":0,"evidence":"لم يتم إصدار اي تصريح تشغيل جديد خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة إصدار التصاريح المؤقتة","owner":"ابو بكر","achievement":0,"evidence":"لم يتم إصدار اي تصريح مؤقت خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة الالتزام بإنشاء المسارات الجبلية الجديدة حسب الخطة","owner":"مصطفى","achievement":0,"evidence":"لم يتم إنشاء مسارات جبلية خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة الالتزام بإنشاء مواقع التشغيل الجديدة حسب الخطة المعتمدة","owner":"عبدالرحمن","achievement":0,"evidence":"لم يتم إنشاء مواقع تشغيل جديدة خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة الالتزام بتنفيذ الحملات التسويقية حسب الخطة","owner":"رامي","achievement":1,"evidence":"تم تنفيذ الحملات التسويقية خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة الالتزام بخطة الفعاليات السنوية","owner":"عبدالباسط","achievement":1,"evidence":"تم تنفيذ 3 فعاليات خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة الالتزام بخطة نشر الأخبار الصحفية للترويج","owner":"رامي","achievement":0,"evidence":"لم يتم نشر اخبار صحفية خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة الالتزام برفع التقارير التفتيشية","owner":"مصطفى","achievement":1,"evidence":"يتم رفع التقارير من قبل المفتشين","sheet":"2","note":""},{"name":"نسبة إلغاء تصاريح التشغيل","owner":"ابو بكر","achievement":1,"evidence":"لا يوجد اي تصاريح ملغاة خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة تجديد التصاريح","owner":"ابو بكر","achievement":1,"evidence":"لم يتم تجديد تصاريح التشغيل خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة تنفيذ الخطة التدريبية","owner":"هيثم","achievement":0,"evidence":"لم يتم عقد اي دورة تدريبية خلال شهر مايو","sheet":"2","note":""},{"name":"نسبة معالجة حالات عدم المطابقة","owner":"الاستراتيجية","achievement":1,"evidence":"تم معالجة حالات عدم المطابقة","sheet":"2","note":""},{"name":"نسبة التصاريح المؤقتة الصادرة ضمن الوقت","owner":"ابو بكر","achievement":1,"evidence":"لم يتم اصدار تصاريح مؤقتة خلال شهر مايو","sheet":"2","note":""}] };
  function MonthlyEvidenceTab({ onBack, addAudit }: { onBack: () => void; addAudit: (a: string, d: string) => void }) {
    const LS_EV = 'sp_kpi_evidence';
    interface KpiEvidence { name: string; owner: string; achievement: number; evidence: string; sheet: string; note?: string; }
    const [evMonthly, setEvMonthly] = useState<Record<string, KpiEvidence[]>>(() => { const d = loadP(LS_EV, null); if (d && !Array.isArray(d)) return d; const seed = SEED_KPI_EVIDENCE as Record<string, KpiEvidence[]>; seed['2026-06'] = (seed['2026-05'] || []).map(k => ({ ...k, achievement: 0, evidence: '', note: '' })); return seed; });
    const [selectedMonth, setSelectedMonth] = useState('2026-06');
    const [expandedSheets, setExpandedSheets] = useState<Record<string, boolean>>({ '1': true, '2': true, '3': true });
    useEffect(() => { saveP(LS_EV, evMonthly); }, [evMonthly]);
    const evData = evMonthly[selectedMonth] || [];
    const sheet1 = evData.filter(r => r.sheet === '1' || r.sheet === '');
    const sheet2 = evData.filter(r => r.sheet === '2');
    const s1Done = sheet1.filter(r => r.achievement >= 1).length;
    const s2Done = sheet2.filter(r => r.achievement >= 1).length;
    const s1Pct = sheet1.length ? Math.round(s1Done / sheet1.length * 100) : 0;
    const s2Pct = sheet2.length ? Math.round(s2Done / sheet2.length * 100) : 0;
    /* Project Management KPIs from KPI report */
    const projKpiMonthly: Record<string, any[]> = typeof window !== 'undefined' ? (() => { try { const s = localStorage.getItem('proj_kpi_monthly'); return s ? JSON.parse(s) : {}; } catch { return {}; } })() : {};
    const projData: KpiEvidence[] = (projKpiMonthly[selectedMonth] || []).map((k: any) => ({ name: k.name, owner: k.owner, achievement: k.achievement, evidence: k.evidence, sheet: k.sheet, note: k.remarks || '' }));
    const s3Done = projData.filter(r => r.achievement >= 1).length;
    const s3Pct = projData.length ? Math.round(s3Done / projData.length * 100) : 0;
    const genCSV = () => {
      const csv = '\uFEFF' + 'Indicator Name,Owner,Achievement %,Evidence,Section,Notes\n' +
        evData.map(r => `"${r.name}","${r.owner}",${r.achievement},"${r.evidence}","${r.sheet}","${r.note || ''}"`).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `kpi_evidence_${selectedMonth}.csv`; a.click();
    };
    const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]; if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        import('xlsx').then(XLSX => {
          const wb = XLSX.read(reader.result as string, { type: 'binary' });
          const all: KpiEvidence[] = [];
          wb.SheetNames.forEach((name, si) => {
            const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: '' });
            json.forEach(r => {
              const keys = Object.keys(r);
              const v = (k: string) => r[k] ?? r[keys.find(o => o.includes(k)) ?? ''];
              const kpiName = String(v('المؤشر') || v('name') || v('Name') || '').trim();
              const owner = String(v('المسؤول') || v('owner') || v('Owner') || '').trim();
              const rawAch = v('الانجاز') || v('الإنجاز') || v('achievement') || v('%') || 0;
              const ach = typeof rawAch === 'number' ? rawAch : parseFloat(String(rawAch).replace('%',''))/100 || 0;
              const evidence = String(v('الادلة') || v('evidence') || v('الدليل') || '').trim();
              const note = keys.length > 4 ? String(r[keys[4]] || '').trim() : '';
              if (kpiName) all.push({ name: kpiName, owner, achievement: ach, evidence, sheet: String(si + 1), note });
            });
          });
          if (all.length) { setEvMonthly(prev => ({ ...prev, [selectedMonth]: [...(prev[selectedMonth] || []), ...all] })); addAudit('KPI Evidence Uploaded', `${all.length} indicators from ${file.name}`); }
        }).catch(() => {});
      };
      reader.readAsBinaryString(file);
    };
    const delRow = (idx: number) => {
      if (confirm('Delete?')) {
        setEvMonthly(prev => ({ ...prev, [selectedMonth]: (prev[selectedMonth] || []).filter((_, i) => i !== idx) }));
      }
    };
    const renderSection = (label: string, icon: string, data: KpiEvidence[], pct: number, done: number, sheetKey: string) => {
      const isOpen = expandedSheets[sheetKey];
      const bgColor = pct >= 70 ? BRAND.green : pct >= 40 ? BRAND.amber : BRAND.crimson;
      return <div className="card" style={{ marginBottom: 14, padding: 0, overflow: 'hidden' }}>
        <div style={{ padding: '12px 14px', background: `linear-gradient(135deg, ${BRAND.teal}08, ${BRAND.navy}04)`, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
          onClick={() => setExpandedSheets(prev => ({ ...prev, [sheetKey]: !prev[sheetKey] }))}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 18 }}>{icon}</span>
            <div>
              <div style={{ fontSize: 13, fontWeight: 800, color: BRAND.teal }}>{label}</div>
              <div style={{ fontSize: 9, color: 'var(--text-sub)', marginTop: 1 }}>{data.length} indicators · {done} achieved ({pct}%)</div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <PctCircle pct={pct} color={bgColor} size={36} strokeW={3} />
            <span style={{ fontSize: 12, color: 'var(--text-sub)', transition: 'transform .2s', transform: isOpen ? 'rotate(180deg)' : '' }}>▼</span>
          </div>
        </div>
        {isOpen && <div style={{ padding: '4px 12px 12px' }}>
          <div style={{ height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden', marginBottom: 10 }}>
            <div style={{ height: '100%', width: pct + '%', background: bgColor, borderRadius: 2 }} />
          </div>
            <Tbl h={sheetKey === '3' ? ['#', 'Indicator', 'Responsible', 'Ach.', 'Evidence', 'Notes'] : ['#', 'Indicator', 'Responsible', 'Ach.', 'Evidence', 'Notes', '']}
              rows={data.map((r, i) => [
                <span key="n" style={{ fontSize: 9, color: 'var(--muted)' }}>{i + 1}</span>,
                <span key="name" style={{ fontWeight: 600, fontSize: 10 }}>{r.name}</span>,
                <span key="own" style={{ fontSize: 9 }}>{r.owner}</span>,
                <span key="ach" style={{ fontWeight: 800, fontSize: 11, color: r.achievement >= 1 ? BRAND.green : r.achievement >= 0.5 ? BRAND.amber : BRAND.crimson }}>{(r.achievement * 100).toFixed(0)}%</span>,
                <span key="ev" style={{ fontSize: 9, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block' }}>
                  {r.evidence.startsWith('http') ? <a href={r.evidence} target="_blank" rel="noopener noreferrer" style={{ color: BRAND.indigo, textDecoration: 'underline', fontWeight: 600 }}>View</a> : r.evidence.slice(0, 35)}
                </span>,
                <span key="nt" style={{ fontSize: 8, color: 'var(--text-sub)' }}>{r.note || ''}</span>,
                sheetKey !== '3' ? <button key="del" className="btn-sm" style={{ background: '#fee2e2', color: '#B83030', fontSize: 8, padding: '1px 4px', border: 'none', cursor: 'pointer' }}
                  onClick={() => { const idx = evData.findIndex(e => e === r); if (idx > -1) delRow(idx); }}>×</button> : <span key="del" />,
            ])} />
        </div>}
      </div>;
    };
    return <div style={{ fontFamily: FONT }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff' }} onClick={onBack}>← Back to Framework</button>
          <div>
            <div className="section-label" style={{ margin: 0, marginBottom: 2 }}>Monthly KPI Evidence</div>
            <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{evData.length + projData.length} total indicators · {selectedMonth}</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <label className="btn-primary" style={{ cursor: 'pointer', padding: '4px 10px', fontSize: 10 }}>
            + Upload
            <input type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={handleUpload} />
          </label>
          <button className="btn-sm" style={{ background: BRAND.teal, color: '#fff', fontSize: 10 }} onClick={genCSV}>CSV</button>
          <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 10 }} onClick={() => { if (confirm('Clear all for this month?')) { setEvMonthly(prev => ({ ...prev, [selectedMonth]: [] })); addAudit('Evidence Cleared', `All evidence removed for ${selectedMonth}`); }}}>Clear</button>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 4, padding: 3, background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        {EVIDENCE_MONTH_KEYS.map(mk => (
          <button key={mk}
            style={{ padding: '4px 10px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: selectedMonth === mk ? 700 : 500,
              background: selectedMonth === mk ? '#005172' : 'transparent', color: selectedMonth === mk ? '#fff' : 'var(--text-main)' }}
            onClick={() => setSelectedMonth(mk)}>{MONTHS_SHORT[parseInt(mk.split('-')[1]) - 1]}</button>
        ))}
      </div>
      {renderSection('Section 1 — Core Operations', '📋', sheet1, s1Pct, s1Done, '1')}
      {renderSection('Section 2 — Infrastructure & Services', '🏔️', sheet2, s2Pct, s2Done, '2')}
      {projData.length > 0 && renderSection('Section 3 — Project Management KPIs', '📊', projData, s3Pct, s3Done, '3')}
      {evData.length === 0 && projData.length === 0 && <div style={{ textAlign: 'center', padding: 30, color: 'var(--text-sub)', fontSize: 12 }}>No evidence data for {selectedMonth}. Upload an Excel file or switch months.</div>}
    </div>;
  }

  /* ====== MAIN RETURN ====== */
  return (
    <div style={{ background: MNT_OVERLAY, minHeight: '100vh', fontFamily: FONT }}>
      <div style={{ display: 'flex', gap: 20, padding: 16 }}>
        <Sidebar menu={menu} setMenu={setMenu} userName={currentUser?.name || 'User'} />
        <div style={{ flex: 1, minWidth: 0 }}>
          {renderContent()}
        </div>
      </div>
      <AttachModalView />
      <DetailModal />
    </div>
  );
}
