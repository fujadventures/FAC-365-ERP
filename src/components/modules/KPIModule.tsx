'use client';
import { useState, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import { USERS } from '@/data/users';
import CalendarView from '@/components/ui/CalendarView';

type MenuId = 'dashboard' | 'library' | 'assignments' | 'my-kpis' | 'review' | 'evaluation' | 'manager-dashboard' | 'hr-dashboard' | 'reports' | 'calendar';

const MENU: { id: MenuId; l: string }[] = [
  { id: 'dashboard', l: 'Dashboard' },
  { id: 'library', l: 'KPI Library' },
  { id: 'assignments', l: 'Assignments' },
  { id: 'my-kpis', l: 'My KPIs' },
  { id: 'review', l: 'Reviews' },
  { id: 'evaluation', l: 'Evaluation' },
  { id: 'manager-dashboard', l: 'Manager Dashboard' },
  { id: 'hr-dashboard', l: 'HR Dashboard' },
  { id: 'reports', l: 'Reports' },
  { id: 'calendar', l: 'Calendar' },
];

const FREQ = ['Monthly', 'Quarterly', 'Semi-Annual', 'Annual'] as const;
const CATS = ['Financial', 'Customer', 'Process', 'People', 'Technology', 'Safety', 'Quality', 'Sustainability'];
const PRIOS = ['Low', 'Medium', 'High', 'Critical'] as const;
const RATING_SCALE = [
  { min: 95, max: 100, label: 'Outstanding', color: '#1A6B4A' },
  { min: 85, max: 94, label: 'Excellent', color: '#0D9488' },
  { min: 75, max: 84, label: 'Very Good', color: '#6366F1' },
  { min: 60, max: 74, label: 'Good', color: '#A85622' },
  { min: 0, max: 59, label: 'Needs Improvement', color: '#B83030' },
];
const DEPTS = ['Management', 'Strategy', 'IT', 'Marketing', 'Projects', 'Finance', 'HR', 'Training', 'Rangers', 'Permits', 'Assets', 'Destination', 'Administration', 'Exploration'];

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function today() { return new Date().toISOString().slice(0, 10); }
function now() { return new Date().toISOString().slice(0, 16).replace('T', ' '); }
function num(n: number) { return n.toLocaleString('en-US'); }

interface KPITemplate {
  id: string; name: string; desc: string; category: string; goal: string; initiative: string;
  deptObjective: string; opObjective: string; unit: string; target: number; weight: number;
  start: string; end: string; freq: string; dept: string; status: 'Active' | 'Inactive';
  createdBy: string; createdAt: string;
}

interface KPIAssignment {
  id: string; templateId: string; kpiName: string; empId: string; empName: string; dept: string;
  target: number; weight: number; priority: string; dueDate: string; managerNotes: string;
  assignedBy: string; assignedAt: string; acceptedAt: string | null;
  status: 'Not Started' | 'In Progress' | 'Submitted' | 'Approved' | 'Rejected' | 'Completed' | 'Overdue' | 'Returned';
  achievement: number; progress: number; empComments: string; reviewComments: string;
  evidence: { name: string; type: string; data: string; date: string }[];
  reviewedBy: string | null; reviewedAt: string | null;
}

const hc = (s: string) => {
  const m: Record<string, string> = {
    'Not Started': '#6B7280', 'In Progress': '#005172', Submitted: '#C8960A',
    Approved: '#1A6B4A', Rejected: '#B83030', Completed: '#0D9488', Overdue: '#DC2626',
    Returned: '#EA580C',
    Active: '#1A6B4A', Inactive: '#6B7280',
    Low: '#6B7280', Medium: '#6E6A28', High: '#EA580C', Critical: '#B83030',
  };
  return m[s] || '#888';
};

const sb = (s: string) => <span className="badge" style={{ background: hc(s) + '18', color: hc(s), fontWeight: 700, fontSize: 9 }}>{s}</span>;

function calcScore(assignment: KPIAssignment): number {
  return Math.round((assignment.achievement / assignment.target) * assignment.weight * 100) / 100;
}

function calcPct(assignment: KPIAssignment): number {
  return assignment.target ? Math.round((assignment.achievement / assignment.target) * 100) : 0;
}

function getRating(score: number): { label: string; color: string } {
  for (const r of RATING_SCALE) if (score >= r.min && score <= r.max) return r;
  return RATING_SCALE[RATING_SCALE.length - 1];
}

function pc(pct: number, c?: string) {
  const col = c || (pct >= 80 ? '#1A6B4A' : pct >= 50 ? '#EA580C' : '#B83030');
  return <div style={{ width: '100%', height: 4, background: 'var(--input-bg)', borderRadius: 2, overflow: 'hidden' }}>
    <div style={{ height: '100%', width: Math.min(100, pct) + '%', background: col, borderRadius: 2 }} />
  </div>;
}

export default function KPIModule() {
  const ctx = useERP();
  const { currentUser } = ctx;
  if (!currentUser) return null;

  const [menu, setMenu] = useState<MenuId>('dashboard');

  const load = <T,>(k: string, fb: T): T => { try { const d = localStorage.getItem('kpi_' + k); return d ? JSON.parse(d) : fb; } catch { return fb; } };
  const save = (k: string, d: any) => { try { localStorage.setItem('kpi_' + k, JSON.stringify(d)); } catch {} };

  const [library, setLibrary] = useState<KPITemplate[]>(() => load('library', []));
  const [assignments, setAssignments] = useState<KPIAssignment[]>(() => load('assignments', []));
  const [filterS, setFilterS] = useState('');
  const [showF, setShowF] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [detailItem, setDetailItem] = useState<{ type: string; data: any } | null>(null);
  const [detailTab, setDetailTab] = useState<'info' | 'attachments'>('info');

  useMemo(() => save('library', library), [library]);
  useMemo(() => save('assignments', assignments), [assignments]);

  const isManager = currentUser.role === 'Manager' || currentUser.role === 'Super Admin';
  const isHR = currentUser.dept === 'HR' || currentUser.role === 'Super Admin';
  const isSuper = currentUser.role === 'Super Admin';

  const formatField = (k: string, v: any) => {
    if (v === null || v === undefined || v === '') return '—';
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (Array.isArray(v)) return `[${v.length} items]`;
    return String(v).slice(0, 120);
  };

  const pageTitle = (t: string) => <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text-main)', marginBottom: 14 }}>{t}</div>;

  const renderContent = () => {
    switch (menu) {
      case 'dashboard': return <DashboardView />;
      case 'library': return <LibraryView />;
      case 'assignments': return <AssignmentView />;
      case 'my-kpis': return <MyKPIsView />;
      case 'review': return <ReviewView />;
      case 'evaluation': return <EvaluationView />;
      case 'manager-dashboard': return <ManagerDashboardView />;
      case 'hr-dashboard': return <HRDashboardView />;
      case 'reports': return <ReportsView />;
      case 'calendar': return <CalendarView moduleName="KPI" lsKey="kpi_calendar" eventTypes={[{ type: 'KPI Review', color: '#6366F1', icon: '' }, { type: 'Deadline', color: '#DC2626', icon: '' }, { type: 'Evaluation', color: '#0D9488', icon: '' }]} />;
    }
  };

  function Sidebar() {
    const icon = (id: string) => {
      switch (id) {
        case 'dashboard': return <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>;
        case 'library': return <><path d="M4 3h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M10 7v6M7 9l3-2 3 2" /></>;
        case 'assignments': return <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5" /></>;
        case 'my-kpis': return <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l3 2" /></>;
        case 'review': return <><circle cx="10" cy="10" r="7" /><path d="M6 10l3 3 5-5" /></>;
        case 'evaluation': return <><path d="M10 2l8 5H2l8-5z" /><rect x="4" y="7" width="12" height="10" rx="1" /></>;
        case 'manager-dashboard': return <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>;
        case 'hr-dashboard': return <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>;
        case 'reports': return <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>;
        case 'calendar': return <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>;
        default: return null;
      }
    };
    return <nav className="module-nav">
      <div className="mn-label">KPI Module</div>
      {MENU.filter(m => m.id !== 'manager-dashboard' || currentUser?.username === 'omar.zain').map(m => (
        <div key={m.id} className={`mn-item${menu === m.id ? ' active' : ''}`} onClick={() => setMenu(m.id)}>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
            {icon(m.id)}
          </svg>
          <span>{m.l}</span>
        </div>
      ))}
    </nav>;
  }

  function FormModal({ title, onClose, onSave, children }: { title: string; onClose: () => void; onSave: () => void; children: React.ReactNode }) {
    return <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 520, background: 'var(--card)', borderRadius: 16, padding: 20, maxHeight: '90vh', overflow: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{title}</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-sub)' }}>✕</button>
        </div>
        {children}
        <div className="form-actions" style={{ marginTop: 12 }}>
          <button className="btn-cancel" onClick={onClose}>Cancel</button>
          <button className="btn-submit" style={{ background: '#6366F1' }} onClick={onSave}>Save</button>
        </div>
      </div>
    </div>;
  }

  function DetailModal() {
    if (!detailItem) return null;
    const d = detailItem.data;
    const mod = detailItem.type;
    const key = `${mod}_${d.id}`;
    const files = d.evidence || [];
    return <div className="modal-overlay" onClick={() => setDetailItem(null)}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: 560, background: 'var(--card)', borderRadius: 16, padding: 20, maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}> {d.kpiName || d.name || 'Details'}</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => setDetailTab(detailTab === 'info' ? 'attachments' : 'info')}
              style={{ background: 'rgba(99,102,241,0.1)', border: 'none', borderRadius: 6, padding: '4px 10px', cursor: 'pointer', fontSize: 10, fontWeight: 600, color: '#6366F1' }}>
              {detailTab === 'info' ? `📎 Attachments (${files.length})` : ' Info'}
            </button>
            <button onClick={() => setDetailItem(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: 'var(--text-sub)' }}>✕</button>
          </div>
        </div>
        <div style={{ flex: 1, overflow: 'auto' }}>
          {detailTab === 'info' ? (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {Object.entries(d).filter(([k]) => !['id', 'evidence', 'monthlyValues', 'months', 'history'].includes(k)).map(([k, v]) => {
                if (Array.isArray(v) || typeof v === 'object') return null;
                const label = k.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
                return <div key={k} style={{ padding: '6px 8px', background: 'var(--input-bg)', borderRadius: 6, fontSize: 11 }}>
                  <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', marginBottom: 2 }}>{label}</div>
                  <div style={{ fontWeight: 600, color: 'var(--text-main)', wordBreak: 'break-word' }}>{formatField(k, v)}</div>
                </div>;
              })}
            </div>
          ) : (
            <div>
              <div style={{ marginBottom: 10 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', background: '#6366F1', color: '#fff', borderRadius: 8, cursor: 'pointer', fontSize: 11, fontWeight: 600 }}>
                   Upload Evidence
                  <input type="file" accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png" style={{ display: 'none' }}
                    onChange={e => {
                      const file = e.target.files?.[0]; if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        const newEvidence = { name: file.name, type: file.type, data: reader.result as string, date: today() };
                        setAssignments(prev => prev.map(a => a.id === d.id ? { ...a, evidence: [...(a.evidence || []), newEvidence] } : a));
                        setDetailItem({ type: mod, data: { ...d, evidence: [...(d.evidence || []), newEvidence] } });
                      };
                      reader.readAsDataURL(file); e.target.value = '';
                    }} />
                </label>
              </div>
              {files.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-sub)', textAlign: 'center', padding: 20 }}>No evidence files</div> : null}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {files.map((f: any, i: number) => (
                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', background: 'var(--input-bg)', borderRadius: 8 }}>
                    <span style={{ fontSize: 14 }}>{f.type?.startsWith('image/') ? '' : f.name?.endsWith('.pdf') ? '' : ''}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                      <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{f.date || ''}</div>
                    </div>
                    {f.type?.startsWith('image/') && f.data && <img src={f.data} alt="" style={{ width: 32, height: 32, borderRadius: 4, objectFit: 'cover' }} />}
                    <div style={{ display: 'flex', gap: 4 }}>
                      {(f.type?.startsWith('image/') || f.name?.endsWith('.pdf')) && f.data && (
                        <button className="btn-sm" style={{ fontSize: 8, padding: '2px 6px', background: '#dbeafe', color: '#1e40af' }} onClick={() => window.open(f.data, '_blank')}></button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>;
  }

  function DashboardView() {
    const totalKpis = library.length;
    const activeKpis = library.filter(k => k.status === 'Active').length;
    const totalAssignments = assignments.length;
    const completed = assignments.filter(a => a.status === 'Completed' || a.status === 'Approved').length;
    const pendingReview = assignments.filter(a => a.status === 'Submitted').length;
    const overdue = assignments.filter(a => a.status === 'Overdue').length;
    const avgScore = assignments.length ? Math.round(assignments.reduce((s, a) => s + calcScore(a), 0) / assignments.length * 100) / 100 : 0;
    const rating = getRating(avgScore);

    return <div>
      <div style={{marginBottom:16}}>
        <div style={{fontSize:16,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>KPI & Performance Dashboard</div>
        <div style={{fontSize:10,color:'#8A8670',marginTop:2,fontFamily:"'Poppins',sans-serif"}}>Strategic alignment and performance tracking</div>
      </div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,marginBottom:16}}>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Active KPIs</div>
            <div style={{width:28,height:28,borderRadius:7,background:'#E4EEF0',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 20 20" fill="none" stroke="#6366F1" strokeWidth="1.5" style={{width:15,height:15}}><rect x="3" y="3" width="14" height="14" rx="2.5"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{activeKpis}/{totalKpis}</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Assignments</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#0D9488,#14B8A6)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 20 20" fill="none" stroke="#0D9488" strokeWidth="1.5" style={{width:15,height:15}}><rect x="2" y="5" width="16" height="12" rx="2"/><path d="M2 10h16"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{totalAssignments}</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Completed</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#1A6B4A,#22C55E)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 20 20" fill="none" stroke="#1A6B4A" strokeWidth="1.5" style={{width:15,height:15}}><path d="M10 17c3.5-2.5 6.5-5.5 6.5-9.5a6.5 6.5 0 10-13 0c0 4 3 7 6.5 9.5z"/><path d="M7.5 9l1.5 1.5L13 7" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{completed}</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Pending Review</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#C8960A,#EAB308)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 20 20" fill="none" stroke="#C8960A" strokeWidth="1.5" style={{width:15,height:15}}><circle cx="10" cy="10" r="7.5"/><path d="M10 5v5l3 2" strokeLinecap="round"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{pendingReview}</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Overdue</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#DC2626,#EF4444)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 20 20" fill="none" stroke="#DC2626" strokeWidth="1.5" style={{width:15,height:15}}><path d="M10 17s5.5-4 5.5-9a5.5 5.5 0 10-11 0c0 5 5.5 9 5.5 9z"/><circle cx="10" cy="8" r="2"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{overdue}</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Avg Score</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#6366F1,#818CF8)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 20 20" fill="none" stroke="#6366F1" strokeWidth="1.5" style={{width:15,height:15}}><path d="M3 17V8M10 17V3M17 17v-6" strokeLinecap="round"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{avgScore}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
          <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>KPI Completion Status</div>
          <div style={{fontSize:10,color:'#8A8670',marginBottom:10,fontFamily:"'Poppins',sans-serif"}}>Status distribution</div>
          <div>
            {['Not Started', 'In Progress', 'Submitted', 'Approved', 'Completed', 'Overdue'].map(s => {
              const cnt = assignments.filter(a => a.status === s).length;
              const pct = assignments.length ? Math.round(cnt / assignments.length * 100) : 0;
              return <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', borderBottom: '1px solid var(--border)' }}>
                <div style={{ flex: 1, fontSize: 11 }}>{sb(s)}</div>
                <div style={{ width: 80, height: 4, background: 'var(--input-bg)', borderRadius: 2 }}><div style={{ height: '100%', width: pct + '%', background: hc(s), borderRadius: 2 }} /></div>
                <span style={{ fontSize: 11, fontWeight: 700, width: 30, textAlign: 'right', color: hc(s) }}>{cnt}</span>
              </div>;
            })}
          </div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
          <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Performance Rating</div>
          <div style={{fontSize:10,color:'#8A8670',marginBottom:10,fontFamily:"'Poppins',sans-serif"}}>Overall score rating</div>
          <div>
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ fontSize: 42, fontWeight: 800, color: rating.color }}>{avgScore}</div>
              <div style={{ fontSize: 13, fontWeight: 600, color: rating.color }}>{rating.label}</div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {RATING_SCALE.map(r => (
                <div key={r.label} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10 }}>
                  <div style={{ width: 10, height: 10, borderRadius: 3, background: r.color }} />
                  <span style={{ flex: 1, color: 'var(--text-sub)' }}>{r.min}-{r.max}%</span>
                  <span style={{ fontWeight: 600, color: r.color }}>{r.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>;
  }

  function LibraryView() {
    const [f, setF] = useState({ name: '', desc: '', category: CATS[0], goal: '', initiative: '', deptObjective: '', opObjective: '', unit: '%', target: 100, weight: 10, start: today(), end: '', freq: 'Quarterly' as string, dept: currentUser?.dept || '', status: 'Active' as 'Active' | 'Inactive' });
    const items = library.filter(k => !filterS || k.category === filterS || k.dept === filterS);
    const save = () => {
      if (!f.name) return;
      if (editId) { setLibrary(prev => prev.map(k => k.id === editId ? { ...k, ...f } : k)); }
      else { setLibrary(prev => [{ ...f, id: `KPI-${String(prev.length + 1).padStart(3, '0')}`, createdBy: currentUser?.name || '', createdAt: today() }, ...prev]); }
      setShowF(null); setEditId(null);
    };
    return <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        {pageTitle(`KPI Library (${items.length})`)}
        <div style={{ display: 'flex', gap: 6 }}>
          <select className="form-select" style={{ padding: '4px 8px', fontSize: 11 }} value={filterS} onChange={e => setFilterS(e.target.value)}>
            <option value="">All</option>{CATS.map(c => <option key={c}>{c}</option>)}
          </select>
          {(isManager || isSuper) && <button className="btn-primary" style={{ background: '#6366F1' }} onClick={() => { setF({ name: '', desc: '', category: CATS[0], goal: '', initiative: '', deptObjective: '', opObjective: '', unit: '%', target: 100, weight: 10, start: today(), end: '', freq: 'Quarterly', dept: currentUser?.dept || '', status: 'Active' }); setShowF('kpi'); setEditId(null); }}>+ New KPI</button>}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
        {items.map(k => {
          const remaining = Math.round((new Date(k.end).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
          return <div key={k.id} className="card" style={{ padding: 14, borderLeft: `4px solid ${hc(k.status)}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}><span style={{ fontSize: 12, fontWeight: 700 }}>{k.name}</span>{sb(k.status)}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{k.category} · {k.dept} · {k.freq}</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <div style={{ textAlign: 'center', flex: 1, background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 14, fontWeight: 800, color: '#6366F1' }}>{k.weight}%</div><div style={{ fontSize: 8 }}>Weight</div></div>
              <div style={{ textAlign: 'center', flex: 1, background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 14, fontWeight: 800, color: '#005172' }}>{k.target}{k.unit}</div><div style={{ fontSize: 8 }}>Target</div></div>
              <div style={{ textAlign: 'center', flex: 1, background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 14, fontWeight: 800, color: remaining < 0 ? '#DC2626' : '#0D9488' }}>{remaining < 0 ? 'Overdue' : remaining + 'd'}</div><div style={{ fontSize: 8 }}>Remaining</div></div>
            </div>
            <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>Goal: {k.goal.slice(0, 50)}</div>
            <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
              <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'kpi-temp', data: k })}>👁</button>
              {(isManager || isSuper) && <button className="btn-sm" style={{ background: '#6366F1', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setEditId(k.id); setF(k); setShowF('kpi'); }}></button>}
              {isSuper && <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { if (confirm('Delete?')) setLibrary(prev => prev.filter(x => x.id !== k.id)); }}></button>}
            </div>
          </div>;
        })}
      </div>
      {showF === 'kpi' && <FormModal title={editId ? 'Edit KPI' : 'New KPI Template'} onClose={() => setShowF(null)} onSave={save}>
        <input className="form-input" placeholder="KPI Name *" value={f.name} onChange={e => setF(p => ({ ...p, name: e.target.value }))} style={{ marginBottom: 6, fontSize: 12 }} />
        <textarea className="form-input" placeholder="Description" value={f.desc} onChange={e => setF(p => ({ ...p, desc: e.target.value }))} style={{ marginBottom: 6, fontSize: 12, minHeight: 40 }} />
        <div className="form-row"><div className="form-group"><select className="form-select" value={f.category} onChange={e => setF(p => ({ ...p, category: e.target.value }))} style={{ fontSize: 12 }}>{CATS.map(c => <option key={c}>{c}</option>)}</select></div>
          <div className="form-group"><select className="form-select" value={f.freq} onChange={e => setF(p => ({ ...p, freq: e.target.value }))} style={{ fontSize: 12 }}>{FREQ.map(f => <option key={f}>{f}</option>)}</select></div></div>
        <input className="form-input" placeholder="Strategic Goal" value={f.goal} onChange={e => setF(p => ({ ...p, goal: e.target.value }))} style={{ marginBottom: 6, fontSize: 12 }} />
        <input className="form-input" placeholder="Strategic Initiative" value={f.initiative} onChange={e => setF(p => ({ ...p, initiative: e.target.value }))} style={{ marginBottom: 6, fontSize: 12 }} />
        <input className="form-input" placeholder="Dept Objective" value={f.deptObjective} onChange={e => setF(p => ({ ...p, deptObjective: e.target.value }))} style={{ marginBottom: 6, fontSize: 12 }} />
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Target</label><input type="number" className="form-input" value={f.target} onChange={e => setF(p => ({ ...p, target: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Unit</label><input className="form-input" value={f.unit} onChange={e => setF(p => ({ ...p, unit: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Weight %</label><input type="number" className="form-input" value={f.weight} onChange={e => setF(p => ({ ...p, weight: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Start</label><input type="date" className="form-input" value={f.start} onChange={e => setF(p => ({ ...p, start: e.target.value }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>End</label><input type="date" className="form-input" value={f.end} onChange={e => setF(p => ({ ...p, end: e.target.value }))} style={{ fontSize: 12 }} /></div></div>
        <div className="form-row"><div className="form-group"><select className="form-select" value={f.dept} onChange={e => setF(p => ({ ...p, dept: e.target.value }))} style={{ fontSize: 12 }}>{DEPTS.map(d => <option key={d}>{d}</option>)}</select></div>
          <div className="form-group"><select className="form-select" value={f.status} onChange={e => setF(p => ({ ...p, status: e.target.value as 'Active' | 'Inactive' }))} style={{ fontSize: 12 }}><option>Active</option><option>Inactive</option></select></div></div>
      </FormModal>}
    </div>;
  }

  function AssignmentView() {
    const [f, setF] = useState({ templateId: '', kpiName: '', empId: '', empName: '', dept: currentUser?.dept || '', target: 100, weight: 10, priority: 'Medium' as string, dueDate: '', managerNotes: '' });
    const items = assignments;
    const save = () => {
      if (!f.empId || !f.templateId) return;
      const tmpl = library.find(k => k.id === f.templateId);
      setAssignments(prev => [{
        id: uid(), templateId: f.templateId, kpiName: tmpl?.name || f.kpiName,
        empId: f.empId, empName: f.empName || USERS.find(u => u.username === f.empId)?.name || '',
        dept: f.dept, target: f.target, weight: f.weight, priority: f.priority,
        dueDate: f.dueDate || tmpl?.end || '', managerNotes: f.managerNotes,
        assignedBy: currentUser?.name || '', assignedAt: now(), acceptedAt: null,
        status: 'Not Started', achievement: 0, progress: 0, empComments: '',
        reviewComments: '', evidence: [], reviewedBy: null, reviewedAt: null,
      }, ...prev]);
      setShowF(null);
    };
    return <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        {pageTitle(`KPI Assignments (${items.length})`)}
        {(isManager || isSuper) && <button className="btn-primary" style={{ background: '#6366F1' }} onClick={() => { setF({ templateId: library[0]?.id || '', kpiName: '', empId: '', empName: '', dept: currentUser?.dept || '', target: 100, weight: 10, priority: 'Medium', dueDate: '', managerNotes: '' }); setShowF('assign'); }}>+ Assign KPI</button>}
      </div>
      <div className="table-wrap">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr style={{ background: '#6366F1', color: '#fff' }}>{['Employee', 'Department', 'KPI', 'Target', 'Weight', 'Achieved', 'Score', 'Status', 'Due', ''].map(h => <th key={h} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>{h}</th>)}</tr></thead>
          <tbody>{items.slice(0, 50).map(a => {
            const score = calcScore(a);
            const pct = calcPct(a);
            return <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '6px 10px', fontWeight: 600 }}>{a.empName}</td>
              <td style={{ padding: '6px 10px' }}>{a.dept}</td>
              <td style={{ padding: '6px 10px', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.kpiName}</td>
              <td style={{ padding: '6px 10px' }}>{a.target}</td>
              <td style={{ padding: '6px 10px' }}>{a.weight}%</td>
              <td style={{ padding: '6px 10px' }}>{a.achievement}</td>
              <td style={{ padding: '6px 10px', fontWeight: 700, color: hc(a.status) }}>{score}</td>
              <td style={{ padding: '6px 10px' }}>{sb(a.status)}</td>
              <td style={{ padding: '6px 10px', fontSize: 10, color: a.dueDate < today() && a.status !== 'Completed' && a.status !== 'Approved' ? '#DC2626' : 'var(--text-sub)' }}>{a.dueDate}</td>
              <td style={{ padding: '6px 10px' }}><button className="btn-sm" style={{ fontSize: 8, padding: '2px 5px', background: '#0D9488', color: '#fff' }} onClick={() => setDetailItem({ type: 'assign', data: a })}>👁</button></td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      {showF === 'assign' && <FormModal title="Assign KPI to Employee" onClose={() => setShowF(null)} onSave={save}>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>KPI Template</label>
          <select className="form-select" value={f.templateId} onChange={e => { const t = library.find(k => k.id === e.target.value); setF(p => ({ ...p, templateId: e.target.value, kpiName: t?.name || '', target: t?.target || 100, weight: t?.weight || 10 })); }} style={{ fontSize: 12 }}>
            {library.filter(k => k.status === 'Active').map(k => <option key={k.id} value={k.id}>{k.name} ({k.dept})</option>)}
          </select></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Employee</label>
          <select className="form-select" value={f.empId} onChange={e => { const u = USERS.find(u => u.username === e.target.value); setF(p => ({ ...p, empId: e.target.value, empName: u?.name || '', dept: u?.dept || '' })); }} style={{ fontSize: 12 }}>
            <option value="">Select…</option>{USERS.filter(u => u.status === 'Active').map(u => <option key={u.username} value={u.username}>{u.name} ({u.dept})</option>)}
          </select></div></div>
        <div className="form-row"><div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Target Value</label><input type="number" className="form-input" value={f.target} onChange={e => setF(p => ({ ...p, target: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Weight %</label><input type="number" className="form-input" value={f.weight} onChange={e => setF(p => ({ ...p, weight: Number(e.target.value) }))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Priority</label><select className="form-select" value={f.priority} onChange={e => setF(p => ({ ...p, priority: e.target.value }))} style={{ fontSize: 12 }}>{PRIOS.map(p => <option key={p}>{p}</option>)}</select></div></div>
        <input type="date" className="form-input" value={f.dueDate} onChange={e => setF(p => ({ ...p, dueDate: e.target.value }))} style={{ marginBottom: 6, fontSize: 12 }} />
        <textarea className="form-input" placeholder="Manager Comments" value={f.managerNotes} onChange={e => setF(p => ({ ...p, managerNotes: e.target.value }))} style={{ fontSize: 12, minHeight: 40 }} />
      </FormModal>}
    </div>;
  }

  function MyKPIsView() {
    const myKPIs = assignments.filter(a => a.empId === currentUser?.username);
    const [updateId, setUpdateId] = useState<string | null>(null);
    const [updAchieve, setUpdAchieve] = useState(0);
    const [updComments, setUpdComments] = useState('');

    const handleAccept = (id: string) => {
      setAssignments(prev => prev.map(a => a.id === id ? { ...a, status: 'In Progress', acceptedAt: now() } : a));
    };
    const handleSubmit = (id: string) => {
      setAssignments(prev => prev.map(a => a.id === id ? { ...a, status: 'Submitted', achievement: updAchieve || a.achievement, empComments: updComments || a.empComments } : a));
      setUpdateId(null); setUpdAchieve(0); setUpdComments('');
    };

    if (myKPIs.length === 0) return <div><div style={{ textAlign: 'center', padding: '40px', color: 'var(--text-sub)', fontSize: 14 }}>No KPIs assigned to you yet.</div></div>;

    return <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        {pageTitle(`My KPIs (${myKPIs.length})`)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 10 }}>
        {myKPIs.map(a => {
          const pct = calcPct(a);
          const score = calcScore(a);
          const col = hc(a.status);
          return <div key={a.id} className="card" style={{ padding: 14, borderLeft: `4px solid ${col}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{a.kpiName}</span>{sb(a.status)}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>Assigned by {a.assignedBy} · Due {a.dueDate}</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
              <div style={{ flex: 1, textAlign: 'center', background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 16, fontWeight: 800, color: '#6366F1' }}>{a.target}</div><div style={{ fontSize: 8 }}>Target</div></div>
              <div style={{ flex: 1, textAlign: 'center', background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 16, fontWeight: 800, color: pct >= 80 ? '#1A6B4A' : '#EA580C' }}>{a.achievement}</div><div style={{ fontSize: 8 }}>Achieved</div></div>
              <div style={{ flex: 1, textAlign: 'center', background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 16, fontWeight: 800, color: col }}>{score}</div><div style={{ fontSize: 8 }}>Score</div></div>
            </div>
            {pc(pct, col)}
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginTop: 4 }}>Weight: {a.weight}% · Priority: {a.priority}</div>
            {a.managerNotes && <div style={{ fontSize: 10, color: 'var(--text-sub)', background: 'var(--input-bg)', padding: 4, borderRadius: 4, marginTop: 4 }}>📝 {a.managerNotes}</div>}
            {a.reviewComments && <div style={{ fontSize: 10, color: '#EA580C', background: 'rgba(234,88,12,0.06)', padding: 4, borderRadius: 4, marginTop: 4 }}>Review: {a.reviewComments}</div>}
            <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
              <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'assign', data: a })}>👁 View</button>
              {a.status === 'Not Started' && <button className="btn-sm" style={{ background: '#005172', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => handleAccept(a.id)}> Accept</button>}
              {(a.status === 'In Progress' || a.status === 'Not Started') && (
                <button className="btn-sm" style={{ background: '#C8960A', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setUpdateId(a.id); setUpdAchieve(a.achievement); setUpdComments(a.empComments); }}> Update Progress</button>
              )}
              {a.status === 'Returned' && (
                <button className="btn-sm" style={{ background: '#EA580C', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setUpdateId(a.id); setUpdAchieve(a.achievement); setUpdComments(a.empComments); }}> Resubmit</button>
              )}
            </div>
          </div>;
        })}
      </div>
      {updateId && (() => {
        const a = assignments.find(x => x.id === updateId);
        return <FormModal title="Update KPI Progress" onClose={() => setUpdateId(null)} onSave={() => handleSubmit(updateId)}>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>KPI: {a?.kpiName}</label></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Current Achievement ({a?.target} target)</label>
            <input type="number" className="form-input" value={updAchieve} onChange={e => setUpdAchieve(Number(e.target.value))} style={{ fontSize: 12 }} /></div>
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Achievement %: {a?.target ? Math.round(updAchieve / a.target * 100) : 0}%</label></div>
          <input className="form-input" placeholder="Comments for manager" value={updComments} onChange={e => setUpdComments(e.target.value)} style={{ marginBottom: 6, fontSize: 12 }} />
          <div className="form-group"><label className="form-label" style={{ fontSize: 10 }}>Upload Evidence</label>
            <input type="file" accept=".pdf,.docx,.xlsx,.jpg,.jpeg,.png" onChange={e => {
              const file = e.target.files?.[0]; if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                setAssignments(prev => prev.map(x => x.id === updateId ? { ...x, evidence: [...(x.evidence || []), { name: file.name, type: file.type, data: reader.result as string, date: today() }] } : x));
              }; reader.readAsDataURL(file); e.target.value = '';
            }} /></div>
        </FormModal>;
      })()}
    </div>;
  }

  function ReviewView() {
    const pending = assignments.filter(a => a.status === 'Submitted' || a.status === 'Returned');
    const myDeptPending = currentUser?.dept ? pending.filter(a => a.dept === currentUser.dept || isSuper) : pending;
    const [reviewId, setReviewId] = useState<string | null>(null);
    const [reviewComment, setReviewComment] = useState('');

    const handleApprove = (id: string) => {
      const a = assignments.find(x => x.id === id);
      const pct = a ? calcPct(a) : 0;
      setAssignments(prev => prev.map(x => x.id === id ? { ...x, status: pct >= 100 ? 'Completed' : 'Approved', reviewComments: reviewComment || x.reviewComments, reviewedBy: currentUser?.name || '', reviewedAt: now() } : x));
      setReviewId(null); setReviewComment('');
    };
    const handleReject = (id: string) => {
      setAssignments(prev => prev.map(x => x.id === id ? { ...x, status: 'Rejected', reviewComments: reviewComment || x.reviewComments, reviewedBy: currentUser?.name || '', reviewedAt: now() } : x));
      setReviewId(null); setReviewComment('');
    };
    const handleReturn = (id: string) => {
      setAssignments(prev => prev.map(x => x.id === id ? { ...x, status: 'Returned', reviewComments: reviewComment || x.reviewComments, reviewedBy: currentUser?.name || '', reviewedAt: now() } : x));
      setReviewId(null); setReviewComment('');
    };

    if (!isManager && !isSuper) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)' }}>Only managers can access this view.</div>;
    if (myDeptPending.length === 0) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)' }}>No pending reviews.</div>;

    return <div>
      {pageTitle(`Pending Reviews (${myDeptPending.length})`)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: 10 }}>
        {myDeptPending.map(a => {
          const pct = calcPct(a);
          const score = calcScore(a);
          return <div key={a.id} className="card" style={{ padding: 14, borderLeft: `4px solid ${hc(a.status)}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ fontSize: 12, fontWeight: 700 }}>{a.kpiName}</span>{sb(a.status)}
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{a.empName} · {a.dept} · Due {a.dueDate}</div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
              <div style={{ textAlign: 'center', flex: 1, background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 14, fontWeight: 800, color: '#6366F1' }}>{a.target}</div><div style={{ fontSize: 8 }}>Target</div></div>
              <div style={{ textAlign: 'center', flex: 1, background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 14, fontWeight: 800, color: pct >= 80 ? '#1A6B4A' : '#EA580C' }}>{a.achievement}</div><div style={{ fontSize: 8 }}>Achieved</div></div>
              <div style={{ textAlign: 'center', flex: 1, background: 'var(--input-bg)', borderRadius: 6, padding: 4 }}><div style={{ fontSize: 14, fontWeight: 800, color: hc(a.status) }}>{pct}%</div><div style={{ fontSize: 8 }}>%</div></div>
            </div>
            {pc(pct)}
            {a.empComments && <div style={{ fontSize: 10, background: 'var(--input-bg)', padding: 4, borderRadius: 4, marginTop: 4 }}>Employee: {a.empComments}</div>}
            {reviewId === a.id ? (
              <div style={{ marginTop: 6 }}>
                <textarea className="form-input" placeholder="Review comments..." value={reviewComment} onChange={e => setReviewComment(e.target.value)} style={{ fontSize: 11, minHeight: 40, marginBottom: 6 }} />
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn-sm" style={{ background: '#1A6B4A', color: '#fff', fontSize: 9 }} onClick={() => handleApprove(a.id)}> Approve</button>
                  <button className="btn-sm" style={{ background: '#C8960A', color: '#fff', fontSize: 9 }} onClick={() => handleReturn(a.id)}> Return</button>
                  <button className="btn-sm" style={{ background: '#B83030', color: '#fff', fontSize: 9 }} onClick={() => handleReject(a.id)}> Reject</button>
                  <button className="btn-sm" style={{ background: 'transparent', color: 'var(--text-sub)', fontSize: 9 }} onClick={() => setReviewId(null)}>Cancel</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
                <button className="btn-sm" style={{ background: '#0D9488', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => setDetailItem({ type: 'assign', data: a })}>👁 View</button>
                <button className="btn-sm" style={{ background: '#6366F1', color: '#fff', fontSize: 9, padding: '2px 6px' }} onClick={() => { setReviewId(a.id); setReviewComment(a.reviewComments || ''); }}> Review</button>
              </div>
            )}
          </div>;
        })}
      </div>
    </div>;
  }

  function EvaluationView() {
    const calculated = assignments.map(a => {
      const pct = calcPct(a);
      const score = calcScore(a);
      const rating = getRating(pct);
      return { ...a, pct, score, rating };
    });
    const deptScores = DEPTS.map(d => {
      const deptItems = calculated.filter(a => a.dept === d && (a.status === 'Completed' || a.status === 'Approved'));
      const avg = deptItems.length ? Math.round(deptItems.reduce((s, a) => s + a.score, 0) / deptItems.length * 100) / 100 : 0;
      return { dept: d, count: deptItems.length, avg, rating: getRating(avg) };
    }).filter(d => d.count > 0);
    const orgScore = calculated.filter(a => a.status === 'Completed' || a.status === 'Approved').length
      ? Math.round(calculated.filter(a => a.status === 'Completed' || a.status === 'Approved').reduce((s, a) => s + a.score, 0) / calculated.filter(a => a.status === 'Completed' || a.status === 'Approved').length * 100) / 100 : 0;

    return <div>
      {pageTitle('Performance Evaluation')}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 14 }}>
        {[
          { l: 'Org Score', v: orgScore, c: getRating(orgScore).color },
          { l: 'Evaluated', v: calculated.filter(a => a.status === 'Completed' || a.status === 'Approved').length, c: '#1A6B4A' },
          { l: 'Pending', v: calculated.filter(a => a.status !== 'Completed' && a.status !== 'Approved' && a.status !== 'Overdue').length, c: '#C8960A' },
          { l: 'Overdue', v: calculated.filter(a => a.status === 'Overdue').length, c: '#DC2626' },
        ].map(k => <div key={k.l} className="stat-tile" style={{ borderTop: `3px solid ${k.c}` }}><div className="stat-val" style={{ color: k.c }}>{k.v}</div><div className="stat-lbl">{k.l}</div></div>)}
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <div className="section-label" style={{ margin: '0 0 10px' }}> Department Performance Scores</div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr style={{ background: '#6366F1', color: '#fff' }}>{['Department', 'Evaluated KPIs', 'Avg Score', 'Rating'].map(h => <th key={h} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>{h}</th>)}</tr></thead>
          <tbody>{deptScores.map(d => <tr key={d.dept} style={{ borderBottom: '1px solid var(--border)' }}>
            <td style={{ padding: '6px 10px', fontWeight: 600 }}>{d.dept}</td>
            <td style={{ padding: '6px 10px' }}>{d.count}</td>
            <td style={{ padding: '6px 10px', fontWeight: 700, color: d.rating.color }}>{d.avg}</td>
            <td style={{ padding: '6px 10px' }}><span className="badge" style={{ background: d.rating.color + '18', color: d.rating.color }}>{d.rating.label}</span></td>
          </tr>)}</tbody>
        </table></div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div className="section-label" style={{ margin: '0 0 10px' }}> Rating Scale Reference</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {RATING_SCALE.map(r => <div key={r.label} style={{ flex: 1, minWidth: 120, padding: 8, background: r.color + '10', borderRadius: 8, borderLeft: `3px solid ${r.color}` }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: r.color }}>{r.label}</div>
            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{r.min}–{r.max}%</div>
          </div>)}
        </div>
      </div>
    </div>;
  }

  function ManagerDashboardView() {
    const teamMembers = USERS.filter(u => {
      if (isSuper) return true;
      const mgr = USERS.find(m => m.username === currentUser?.username);
      return u.managerUsername === currentUser?.username || u.dept === currentUser?.dept;
    });
    const teamIds = teamMembers.map(u => u.username);
    const teamAssignments = assignments.filter(a => teamIds.includes(a.empId));
    const completed = teamAssignments.filter(a => a.status === 'Completed' || a.status === 'Approved').length;
    const pending = teamAssignments.filter(a => a.status === 'Submitted').length;
    const avgTeam = teamAssignments.length ? Math.round(teamAssignments.reduce((s, a) => s + calcScore(a), 0) / teamAssignments.length * 100) / 100 : 0;
    const empRanking = teamMembers.map(u => {
      const empKpis = assignments.filter(a => a.empId === u.username);
      const avg = empKpis.length ? Math.round(empKpis.reduce((s, a) => s + calcScore(a), 0) / empKpis.length * 100) / 100 : 0;
      return { ...u, kpiCount: empKpis.length, avgScore: avg };
    }).filter(e => e.kpiCount > 0).sort((a, b) => b.avgScore - a.avgScore);

    return <div>
      {pageTitle('Manager Dashboard')}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 14 }}>
        {[
          { l: 'Team Members', v: teamMembers.length, c: '#005172' },
          { l: 'Assigned KPIs', v: teamAssignments.length, c: '#6366F1' },
          { l: 'Completed', v: completed, c: '#1A6B4A' },
          { l: 'Pending Review', v: pending, c: '#C8960A' },
        ].map(k => <div key={k.l} className="stat-tile" style={{ borderTop: `3px solid ${k.c}` }}><div className="stat-val" style={{ color: k.c }}>{k.v}</div><div className="stat-lbl">{k.l}</div></div>)}
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <div className="section-label" style={{ margin: '0 0 10px' }}> Employee Performance Ranking</div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr style={{ background: '#005172', color: '#fff' }}>{['#', 'Employee', 'Department', 'KPIs', 'Avg Score', 'Rating'].map(h => <th key={h} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>{h}</th>)}</tr></thead>
          <tbody>{empRanking.map((e, i) => {
            const r = getRating(e.avgScore);
            return <tr key={e.username} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '6px 10px', fontWeight: 700, color: i < 3 ? '#0D9488' : 'var(--text-sub)' }}>#{i + 1}</td>
              <td style={{ padding: '6px 10px', fontWeight: 600 }}>{e.name}</td>
              <td style={{ padding: '6px 10px' }}>{e.dept}</td>
              <td style={{ padding: '6px 10px' }}>{e.kpiCount}</td>
              <td style={{ padding: '6px 10px', fontWeight: 700, color: r.color }}>{e.avgScore}</td>
              <td style={{ padding: '6px 10px' }}><span className="badge" style={{ background: r.color + '18', color: r.color }}>{r.label}</span></td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: '0 0 10px' }}> Top Performers</div>
          {empRanking.slice(0, 3).map((e, i) => <div key={e.username} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ width: 24, height: 24, borderRadius: '50%', background: ['#FFD700', '#C0C0C0', '#CD7F32'][i], color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{i + 1}</div>
            <div style={{ flex: 1, fontSize: 11, fontWeight: 600 }}>{e.name}</div>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#1A6B4A' }}>{e.avgScore}</span>
          </div>)}
        </div>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: '0 0 10px' }}> Needs Improvement</div>
          {empRanking.filter(e => e.avgScore < 60).slice(0, 3).map(e => <div key={e.username} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
            <div style={{ fontSize: 11, fontWeight: 600, flex: 1 }}>{e.name}</div>
            <span style={{ fontSize: 12, fontWeight: 700, color: '#B83030' }}>{e.avgScore}</span>
          </div>)}
          {empRanking.filter(e => e.avgScore < 60).length === 0 && <div style={{ fontSize: 11, color: 'var(--text-sub)', textAlign: 'center', padding: 10 }}>All team members performing well</div>}
        </div>
      </div>
    </div>;
  }

  function HRDashboardView() {
    if (!isHR) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-sub)' }}>Only HR can access this view.</div>;
    const deptPerf = DEPTS.map(d => {
      const deptKpis = assignments.filter(a => a.dept === d);
      const done = deptKpis.filter(a => a.status === 'Completed' || a.status === 'Approved');
      const avg = done.length ? Math.round(done.reduce((s, a) => s + calcScore(a), 0) / done.length * 100) / 100 : 0;
      return { dept: d, total: deptKpis.length, done: done.length, avg, pct: deptKpis.length ? Math.round(done.length / deptKpis.length * 100) : 0 };
    }).filter(d => d.total > 0);
    const topEmps = USERS.map(u => {
      const empKpis = assignments.filter(a => a.empId === u.username && (a.status === 'Completed' || a.status === 'Approved'));
      const avg = empKpis.length ? Math.round(empKpis.reduce((s, a) => s + calcScore(a), 0) / empKpis.length * 100) / 100 : 0;
      return { ...u, kpiCount: empKpis.length, avg };
    }).filter(e => e.kpiCount > 0).sort((a, b) => b.avg - a.avg);

    return <div>
      {pageTitle('HR Performance Dashboard')}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10, marginBottom: 14 }}>
        {[
          { l: 'Employees with KPIs', v: new Set(assignments.map(a => a.empId)).size, c: '#005172' },
          { l: 'Total Assignments', v: assignments.length, c: '#6366F1' },
          { l: 'Completed', v: assignments.filter(a => a.status === 'Completed' || a.status === 'Approved').length, c: '#1A6B4A' },
          { l: 'Avg Score', v: assignments.length ? Math.round(assignments.reduce((s, a) => s + calcScore(a), 0) / assignments.length) : 0, c: '#0D9488' },
        ].map(k => <div key={k.l} className="stat-tile" style={{ borderTop: `3px solid ${k.c}` }}><div className="stat-val" style={{ color: k.c }}>{k.v}</div><div className="stat-lbl">{k.l}</div></div>)}
      </div>
      <div className="card" style={{ padding: 16, marginBottom: 14 }}>
        <div className="section-label" style={{ margin: '0 0 10px' }}> Department Performance Summary</div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr style={{ background: '#005172', color: '#fff' }}>{['Department', 'Total KPIs', 'Completed', 'Completion %', 'Avg Score', 'Rating'].map(h => <th key={h} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>{h}</th>)}</tr></thead>
          <tbody>{deptPerf.map(d => {
            const r = getRating(d.avg);
            return <tr key={d.dept} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '6px 10px', fontWeight: 600 }}>{d.dept}</td>
              <td style={{ padding: '6px 10px' }}>{d.total}</td>
              <td style={{ padding: '6px 10px' }}>{d.done}</td>
              <td style={{ padding: '6px 10px' }}>{pc(d.pct)}{d.pct}%</td>
              <td style={{ padding: '6px 10px', fontWeight: 700, color: r.color }}>{d.avg}</td>
              <td style={{ padding: '6px 10px' }}><span className="badge" style={{ background: r.color + '18', color: r.color }}>{r.label}</span></td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
      <div className="card" style={{ padding: 16 }}>
        <div className="section-label" style={{ margin: '0 0 10px' }}> Top Performing Employees</div>
        <div className="table-wrap"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
          <thead><tr style={{ background: '#1A6B4A', color: '#fff' }}>{['#', 'Employee', 'Department', 'KPIs', 'Avg Score', 'Rating', 'Recommendation'].map(h => <th key={h} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600 }}>{h}</th>)}</tr></thead>
          <tbody>{topEmps.slice(0, 20).map((e, i) => {
            const r = getRating(e.avg);
            const rec = e.avg >= 85 ? 'Promotion Candidate' : e.avg >= 70 ? 'Bonuses Eligible' : e.avg < 60 ? 'Training Needed' : 'Satisfactory';
            const recColor = e.avg >= 85 ? '#0D9488' : e.avg >= 70 ? '#6366F1' : e.avg < 60 ? '#DC2626' : '#6E6A28';
            return <tr key={e.username} style={{ borderBottom: '1px solid var(--border)' }}>
              <td style={{ padding: '6px 10px', fontWeight: 700 }}>#{i + 1}</td>
              <td style={{ padding: '6px 10px', fontWeight: 600 }}>{e.name}</td>
              <td style={{ padding: '6px 10px' }}>{e.dept}</td>
              <td style={{ padding: '6px 10px' }}>{e.kpiCount}</td>
              <td style={{ padding: '6px 10px', fontWeight: 700, color: r.color }}>{e.avg}</td>
              <td style={{ padding: '6px 10px' }}><span className="badge" style={{ background: r.color + '18', color: r.color }}>{r.label}</span></td>
              <td style={{ padding: '6px 10px', color: recColor, fontWeight: 600, fontSize: 10 }}>{rec}</td>
            </tr>;
          })}</tbody>
        </table></div>
      </div>
    </div>;
  }

  function ReportsView() {
    const genReport = (type: string) => {
      const rows = assignments.map(a => {
        const pct = calcPct(a);
        const score = calcScore(a);
        return { Employee: a.empName, Department: a.dept, KPI: a.kpiName, Target: a.target, Achieved: a.achievement, 'Achievement %': pct + '%', Weight: a.weight + '%', Score: score, Status: a.status, Due: a.dueDate, 'Assigned By': a.assignedBy };
      });
      const csv = [Object.keys(rows[0] || {}).join(','), ...rows.map(r => Object.values(r).join(','))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `${type.replace(/\s+/g, '_')}_${today()}.csv`; a.click();
      URL.revokeObjectURL(url);
    };

    const reports = [
      { l: 'Employee KPI Report', ic: '', c: '#6366F1', desc: 'All employee KPIs with scores and ratings' },
      { l: 'Department KPI Report', ic: '', c: '#005172', desc: 'Department-level KPI aggregation' },
      { l: 'Strategic Goal Report', ic: '', c: '#1A6B4A', desc: 'KPI alignment with strategic goals' },
      { l: 'Monthly Performance Report', ic: '', c: '#0D9488', desc: 'Monthly achievement trends' },
      { l: 'Quarterly Performance Report', ic: '', c: '#A85622', desc: 'Quarterly evaluation summary' },
      { l: 'Annual Performance Report', ic: '', c: '#4B471A', desc: 'Year-end performance review data' },
      { l: 'HR Performance Report', ic: '', c: '#6E6A28', desc: 'HR analytics and training needs' },
      { l: 'Top Performers Report', ic: '', c: '#0D9488', desc: 'High-performer identification' },
    ];

    return <div>
      {pageTitle('Reports & Analytics')}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 10 }}>
        {reports.map(r => <div key={r.l} className="card" style={{ padding: 16, cursor: 'pointer', borderLeft: `4px solid ${r.c}` }} onClick={() => genReport(r.l)}>
          <div style={{ fontSize: 20, marginBottom: 4 }}>{r.ic}</div>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 4 }}>{r.l}</div>
          <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 6 }}>{r.desc}</div>
          <span className="badge" style={{ background: r.c, color: '#fff', fontSize: 9 }}> Export CSV</span>
        </div>)}
      </div>
      <div style={{ marginTop: 16 }}>
        <div className="card" style={{ padding: 16 }}>
          <div className="section-label" style={{ margin: '0 0 10px' }}> KPI Status Summary</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: 8 }}>
            {['Not Started', 'In Progress', 'Submitted', 'Approved', 'Completed', 'Rejected', 'Overdue'].map(s => {
              const cnt = assignments.filter(a => a.status === s).length;
              return <div key={s} style={{ background: 'var(--input-bg)', borderRadius: 8, padding: 10, textAlign: 'center' }}>
                <div style={{ fontSize: 18, fontWeight: 800, color: hc(s) }}>{cnt}</div>
                <div style={{ fontSize: 9, color: 'var(--text-sub)' }}>{s}</div>
              </div>;
            })}
          </div>
        </div>
      </div>
    </div>;
  }

  return (
    <>
      <DetailModal />
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <div>
            <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: "'FuturaCyrillic', sans-serif", display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: '#6366F1' }}> KPI Management & Performance Evaluation</span>
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
              Strategic Alignment · Performance Tracking · Manager Review · Automated Evaluation
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 20 }}>
          <Sidebar />
          <div style={{ flex: 1, minWidth: 0 }}>{renderContent()}</div>
        </div>
      </div>
    </>
  );
}
