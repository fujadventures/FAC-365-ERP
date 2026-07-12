'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { ProgressBar } from '@/components/ui/Progress';
import { loadData, saveData, uid, today, num } from '@/data/marketing-data';
import CalendarView from '@/components/ui/CalendarView';
import type { CalEventType } from '@/components/ui/CalendarView';
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmtSize = (b: number) => b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

type Tab = 'dashboard' | 'requests' | 'team' | 'archive' | 'reports' | 'calendar';

const VIEWS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' }, { id: 'requests', label: 'Requests' },
  { id: 'team', label: 'Team' }, { id: 'archive', label: 'Archive' },
  { id: 'reports', label: 'Reports' },
  { id: 'calendar', label: 'Calendar' },
];

interface Attachment { name: string; size: number; type: string; }

interface DesignRequest {
  id: string; date: string; department: string; title: string;
  designType: string; description: string; priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  requiredDate: string; status: string; assignedTo: string;
  completedDate: string; notes: string; version: number;
  files: Attachment[];
}

interface DesignerTeam {
  id: string; name: string; role: string; speciality: string; status: string;
  tasksCompleted: number; rating: number;
}

const DESIGN_TYPES = ['Social Media Post', 'Banner', 'Flyer', 'Brochure', 'Certificate', 'Website Graphic', 'Advertisement', 'Event Branding', 'Rollup Banner', 'Other'];
const STATUSES = ['Pending', 'Assigned', 'In Progress', 'Under Review', 'Approved', 'Rejected', 'Completed'];
const STATUS_C = (s: string) => ({ Pending: '#64748B', Assigned: '#005172', 'In Progress': '#A85622', 'Under Review': '#6E6A28', Approved: '#1A6B4A', Rejected: '#C53030', Completed: '#0D9488' }[s] || '#64748B');
const PRIORITY_C = (p: string) => ({ Low: '#1A6B4A', Medium: '#A85622', High: '#EA580C', Urgent: '#C53030' }[p] || '#64748B');

function StatCard({ label, value, color, onClick }: { label: string; value: string | number; color: string; onClick?: () => void }) {
  return (
    <div className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}` }}>
      <div className="stat-icon"></div>
      <div className="stat-val" style={{ color }}>{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  );
}

export default function Designers() {
  const { currentUser } = useERP();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [requests, setRequests] = useState<DesignRequest[]>(() => loadData('design_reqs_full', []));
  const [team, setTeam] = useState<DesignerTeam[]>(() => loadData('design_team', []));
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [reqModal, setReqModal] = useState(false);
  const [reqEdit, setReqEdit] = useState<string | null>(null);
  const [reqForm, setReqForm] = useState({ title: '', department: 'Marketing', designType: 'Social Media Post', description: '', priority: 'Medium' as DesignRequest['priority'], requiredDate: '', files: [] as Attachment[] });
  const [teamModal, setTeamModal] = useState(false);
  const [teamEdit, setTeamEdit] = useState<string | null>(null);
  const [teamForm, setTeamForm] = useState({ name: '', role: 'Graphic Designer', speciality: '', status: 'Active', tasksCompleted: 0, rating: 0 });

  useEffect(() => { saveData('design_reqs_full', requests); }, [requests]);
  useEffect(() => { saveData('design_team', team); }, [team]);

  const pendingReqs = requests.filter(r => r.status === 'Pending');
  const activeReqs = requests.filter(r => ['Assigned', 'In Progress', 'Under Review'].includes(r.status));
  const completedReqs = requests.filter(r => r.status === 'Completed');
  const overdueReqs = requests.filter(r => r.status !== 'Completed' && r.status !== 'Rejected' && r.requiredDate && r.requiredDate < today());
  const totalTeam = team.length;
  const activeTeam = team.filter(t => t.status === 'Active').length;

  const filteredRequests = useMemo(() => {
    let items = requests;
    if (filter === 'pending') items = items.filter(r => r.status === 'Pending');
    else if (filter === 'active') items = items.filter(r => ['Assigned', 'In Progress', 'Under Review'].includes(r.status));
    else if (filter === 'completed') items = items.filter(r => r.status === 'Completed');
    if (search) items = items.filter(r => r.title.toLowerCase().includes(search.toLowerCase()) || r.id.includes(search));
    return items;
  }, [requests, filter, search]);

  const submitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (reqEdit) { setRequests(prev => prev.map(r => r.id === reqEdit ? { ...r, ...reqForm } : r)); }
    else { setRequests(prev => [{ id: uid(), date: today(), status: 'Pending', assignedTo: '', completedDate: '', notes: '', version: 1, ...reqForm, files: reqForm.files }, ...prev]); }
    setReqModal(false);
  };
  const updateStatus = (id: string, status: string) => {
    setRequests(prev => prev.map(r => r.id === id ? { ...r, status, completedDate: status === 'Completed' ? today() : r.completedDate } : r));
  };
  const submitTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (teamEdit) { setTeam(prev => prev.map(t => t.id === teamEdit ? { ...t, ...teamForm } : t)); }
    else { setTeam(prev => [...prev, { id: uid(), ...teamForm }]); }
    setTeamModal(false);
  };

  const teamRating = team.length > 0 ? (team.reduce((s, t) => s + t.rating, 0) / team.length).toFixed(1) : '0';
  const totalTasks = team.reduce((s, t) => s + t.tasksCompleted, 0);

  return (
    <div>
      <ModuleHeader moduleId="designers">
        {pendingReqs.length > 0 && <span className="badge badge-gold">{pendingReqs.length} Pending</span>}
        {activeReqs.length > 0 && <span className="badge badge-blue">{activeReqs.length} Active</span>}
      </ModuleHeader>

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Designers</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item${tab === v.id ? ' active' : ''}`} onClick={() => setTab(v.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {v.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
                {v.id === 'requests' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5" /></>}
                {v.id === 'team' && <><circle cx="10" cy="7" r="3" /><path d="M5 17c0-3 2-6 5-6s5 3 5 6" /></>}
                {v.id === 'archive' && <><path d="M3 7h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z" /><path d="M7 3h6l1 4H6l1-4z" /></>}
                {v.id === 'reports' && <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>}
                {v.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>
          {tab === 'dashboard' && (
            <div>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,marginBottom:16}}>
                <div onClick={() => setTab('requests')} style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0,cursor:'pointer'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Total Requests</div>
                    <div style={{width:28,height:28,borderRadius:7,background:'#F3E3DC',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#A85622" strokeWidth="1.5" style={{width:15,height:15}}><rect x="3" y="3" width="14" height="14" rx="2.5"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{requests.length}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>All requests</div>
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Pending</div>
                    <div style={{width:28,height:28,borderRadius:7,background:'#F7EFDD',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#EA580C" strokeWidth="1.5" style={{width:15,height:15}}><circle cx="10" cy="10" r="7.5"/><path d="M10 6v5l3 2" strokeLinecap="round"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{pendingReqs.length}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Needs action</div>
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Active</div>
                    <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#00517222,#00517244)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#005172" strokeWidth="1.5" style={{width:15,height:15}}><path d="M10 4v12M4 10h12" strokeLinecap="round"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{activeReqs.length}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>In progress</div>
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Completed</div>
                    <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#1A6B4A22,#1A6B4A44)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#1A6B4A" strokeWidth="1.5" style={{width:15,height:15}}><path d="M10 18c3.5-2.5 6.5-5.5 6.5-9.5a6.5 6.5 0 10-13 0c0 4 3 7 6.5 9.5z"/><path d="M8 10l1.5 1.5L13 8.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{completedReqs.length}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Finished</div>
                </div>
                <div onClick={() => setTab('team')} style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0,cursor:'pointer'}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Team Members</div>
                    <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#6366F122,#6366F144)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#6366F1" strokeWidth="1.5" style={{width:15,height:15}}><circle cx="8" cy="7" r="3"/><path d="M3 17c0-3 2.5-5.5 5-5.5s5 2.5 5 5.5"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{totalTeam}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>{activeTeam} active</div>
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Overdue Tasks</div>
                    <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#C5303022,#C5303044)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#C53030" strokeWidth="1.5" style={{width:15,height:15}}><path d="M10 17s6-4.5 6-9.5a6 6 0 10-12 0c0 5 6 9.5 6 9.5z"/><circle cx="10" cy="8.5" r="2"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{overdueReqs.length}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Needs attention</div>
                </div>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
                  <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
                    <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Avg Rating</div>
                    <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#6E6A2822,#6E6A2844)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
                      <svg viewBox="0 0 20 20" fill="none" stroke="#6E6A28" strokeWidth="1.5" style={{width:15,height:15}}><path d="M4 17V9M10 17V4M16 17v-6" strokeLinecap="round"/></svg>
                    </div>
                  </div>
                  <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{teamRating}</div>
                  <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Team score</div>
                </div>
              </div>

              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
                <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Requests by Status</div>
                <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Current status distribution</div>
              </div>

              <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,marginBottom:16}}>
                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div>
                    <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Status Breakdown</div>
                    <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Request status distribution</div>
                  </div>
                  <div>
                    {[{ l: 'Pending', v: pendingReqs.length, c: '#EA580C' }, { l: 'In Progress', v: requests.filter(r => r.status === 'In Progress').length, c: '#A85622' }, { l: 'Approved', v: requests.filter(r => r.status === 'Approved').length, c: '#1A6B4A' }, { l: 'Completed', v: completedReqs.length, c: '#0D9488' }].map(s => (
                      <div key={s.l} style={{ marginBottom: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}><span>{s.l}</span><span>{s.v}</span></div>
                        <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: requests.length > 0 ? (s.v / requests.length) * 100 + '%' : '0%', height: '100%', background: s.c, borderRadius: 4 }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1}}>
                  <div>
                    <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Design Team</div>
                    <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Team members overview</div>
                  </div>
                  <div>
                    {team.length === 0 ? (
                      <div className="empty-state">
                        <div className="empty-icon"><svg viewBox="0 0 24 24" fill="none" width="36" height="36"><circle cx="9" cy="8" r="3.2" stroke="currentColor" strokeWidth="1.5"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.5"/></svg></div>
                        <div className="empty-title">No team members</div>
                        <div className="empty-desc">Add team members to see them here</div>
                      </div>
                    ) : (
                      team.slice(0, 5).map(t => (
                        <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
                          <div><span style={{ fontWeight: 600 }}>{t.name}</span><span style={{ color: 'var(--muted)', marginLeft: 6 }}>{t.role}</span></div>
                          <span>{t.tasksCompleted} tasks</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'requests' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div className="section-label">Design Requests ({requests.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="form-input" placeholder="Search..." value={search} onChange={e => setSearch(e.target.value)} style={{ width: 160, padding: '6px 10px', fontSize: 11 }} />
                  <select className="form-select" value={filter} onChange={e => setFilter(e.target.value)} style={{ width: 110, padding: '6px 10px', fontSize: 11 }}>
                    <option value="all">All</option><option value="pending">Pending</option><option value="active">Active</option><option value="completed">Completed</option>
                  </select>
                  <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setReqEdit(null); setReqForm({ title: '', department: 'Marketing', designType: 'Social Media Post', description: '', priority: 'Medium', requiredDate: '', files: [] }); setReqModal(true); }}>+ New Request</button>
                </div>
              </div>

              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr className="table-header">
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>ID</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>Title</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Type</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Priority</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Dept</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Status</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Due</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Files</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRequests.length === 0 ? (
                      <tr><td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No requests</td></tr>
                    ) : filteredRequests.map(r => (
                      <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 10px', fontSize: 10, color: 'var(--muted)' }}>{r.id.slice(-8)}</td>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>{r.title}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{r.designType}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <span className="badge" style={{ background: PRIORITY_C(r.priority) + '18', color: PRIORITY_C(r.priority), border: `1px solid ${PRIORITY_C(r.priority)}30`, fontWeight: 600, fontSize: 10 }}>{r.priority}</span>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{r.department}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <select value={r.status} onChange={e => updateStatus(r.id, e.target.value)}
                            style={{ padding: '4px 6px', borderRadius: 4, border: `1px solid ${STATUS_C(r.status)}30`, background: STATUS_C(r.status) + '10', color: STATUS_C(r.status), fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>
                            {STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11, color: r.requiredDate && r.requiredDate < today() && r.status !== 'Completed' ? '#C53030' : 'inherit' }}>{r.requiredDate || '—'}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          {r.files && r.files.length > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#005172', cursor: 'pointer' }}
                              title={r.files.map(f => `${f.name} (${fmtSize(f.size)})`).join('\n')}>
                              <span style={{ fontSize: 12 }}>&#x1F4CE;</span>{r.files.length}
                            </span>
                          ) : <span style={{ color: 'var(--muted)', fontSize: 10 }}>—</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => { setReqEdit(r.id); setReqForm(r); setReqModal(true); }}>Edit</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'team' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label">Design Team ({totalTeam})</div>
                <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setTeamEdit(null); setTeamForm({ name: '', role: 'Graphic Designer', speciality: '', status: 'Active', tasksCompleted: 0, rating: 0 }); setTeamModal(true); }}>+ Add Member</button>
              </div>
              {team.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No team members</div>
              ) : (
                <div className="table-wrap">
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr className="table-header">
                        <th style={{ padding: '8px 10px', textAlign: 'left' }}>Name</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Role</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Speciality</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Status</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Tasks Done</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Rating</th>
                        <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {team.map(t => (
                        <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '8px 10px', fontWeight: 500 }}>{t.name}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{t.role}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{t.speciality}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <span className="badge" style={{ background: (t.status === 'Active' ? '#1A6B4A' : '#64748B') + '18', color: t.status === 'Active' ? '#1A6B4A' : '#64748B', border: `1px solid ${t.status === 'Active' ? '#1A6B4A' : '#64748B'}30`, fontWeight: 600, fontSize: 10 }}>{t.status}</span>
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{t.tasksCompleted}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{'★'.repeat(Math.round(t.rating))} ({t.rating})</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => { setTeamEdit(t.id); setTeamForm(t); setTeamModal(true); }}>Edit</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'archive' && (
            <div>
              <div className="section-label" style={{ marginBottom: 12 }}>Design Archive</div>
              {completedReqs.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No completed designs archived yet</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                  {completedReqs.map(r => (
                    <div key={r.id} className="card" style={{ borderLeft: '3px solid #1A6B4A' }}>
                      <div className="card-title" style={{ marginBottom: 2 }}>{r.title}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>{r.designType} · {r.department} · v{r.version}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Completed: {r.completedDate}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'calendar' && (
            <CalendarView
              moduleName="Designers"
              lsKey="design_calendar"
              eventTypes={[
                { type: 'Design Due', color: '#A85622', icon: '' },
                { type: 'Review', color: '#6366F1', icon: '' },
                { type: 'Meeting', color: '#005172', icon: '' },
                { type: 'Deadline', color: '#C53030', icon: '' },
              ]}
            />
          )}

          {tab === 'reports' && (
            <div>
              <div className="section-label" style={{ marginBottom: 14 }}>Design Department Reports</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Team Performance</div>
                  {team.map(t => (
                    <div key={t.id} style={{ marginBottom: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}>
                        <span>{t.name}</span><span>{t.tasksCompleted} tasks</span>
                      </div>
                      <ProgressBar label="" value={Math.min(100, t.tasksCompleted > 0 ? (t.tasksCompleted / Math.max(...team.map(x => x.tasksCompleted), 1)) * 100 : 0)} color="#6366F1" />
                    </div>
                  ))}
                  {team.length === 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>No data</span>}
                </div>
                <div className="card">
                  <div className="card-title">Monthly Activity</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120, padding: '10px 0' }}>
                    {MONTHS.map((m, i) => {
                      const count = requests.filter(r => new Date(r.date).getMonth() === i && new Date(r.date).getFullYear() === new Date().getFullYear()).length;
                      const monthCounts = requests.filter(r => new Date(r.date).getFullYear() === new Date().getFullYear()).reduce((acc, r) => { const mo = new Date(r.date).getMonth(); acc[mo] = (acc[mo] || 0) + 1; return acc; }, {} as Record<number, number>);
                      const max = Math.max(1, ...Object.values(monthCounts));
                      return (
                        <div key={m} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <div style={{ width: '100%', background: 'linear-gradient(180deg,#6366F1,#6366F1cc)', borderRadius: '4px 4px 0 0', height: count > 0 ? Math.max(20, (count / max) * 100) : 8, minHeight: 8 }} />
                          <div style={{ fontSize: 8, color: 'var(--muted)', transform: 'rotate(-45deg)', whiteSpace: 'nowrap' }}>{m}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="card">
                <div className="card-title">Quick Summary</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, fontSize: 12 }}>
                  <div><div style={{ fontWeight: 700, color: '#6366F1', marginBottom: 4 }}>Requests</div><div>Total: {requests.length}</div><div>Pending: {pendingReqs.length}</div><div>Completed: {completedReqs.length}</div><div>Overdue: {overdueReqs.length}</div></div>
                  <div><div style={{ fontWeight: 700, color: '#005172', marginBottom: 4 }}>Team</div><div>Members: {totalTeam}</div><div>Active: {activeTeam}</div><div>Total Tasks: {totalTasks}</div><div>Avg Rating: {teamRating}</div></div>
                  <div><div style={{ fontWeight: 700, color: '#A85622', marginBottom: 4 }}>Workload</div><div>Design Types: {new Set(requests.map(r => r.designType)).size}</div><div>Departments: {new Set(requests.map(r => r.department)).size}</div><div>Avg Turnaround: {completedReqs.length > 0 ? Math.round(completedReqs.reduce((s, r) => { const d1 = new Date(r.date); const d2 = new Date(r.completedDate); return s + Math.max(0, (d2.getTime() - d1.getTime()) / 86400000); }, 0) / completedReqs.length) : 0} days</div></div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Request Modal */}
      {reqModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{reqEdit ? 'Edit Request' : '+ New Design Request'}</span>
              <button className="form-close" onClick={() => setReqModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitRequest}>
              <div className="form-group">
                <label className="form-label">Title</label>
                <input className="form-input" value={reqForm.title} onChange={e => setReqForm(f => ({ ...f, title: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Department</label>
                  <select className="form-select" value={reqForm.department} onChange={e => setReqForm(f => ({ ...f, department: e.target.value }))}>
                    {['Administration','Finance','HR','Marketing','IT','Projects','Destination','Exploration','Training','Adventure','Services'].map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Design Type</label>
                  <select className="form-select" value={reqForm.designType} onChange={e => setReqForm(f => ({ ...f, designType: e.target.value }))}>
                    {DESIGN_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={3} value={reqForm.description} onChange={e => setReqForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={reqForm.priority} onChange={e => setReqForm(f => ({ ...f, priority: e.target.value as DesignRequest['priority'] }))}>
                    {['Low','Medium','High','Urgent'].map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Required Date</label>
                  <input type="date" className="form-input" value={reqForm.requiredDate} onChange={e => setReqForm(f => ({ ...f, requiredDate: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Attachments</label>
                <input type="file" multiple className="form-input" style={{ padding: '4px 8px', fontSize: 11 }} onChange={e => {
                  const picked = Array.from(e.target.files || []).map(f => ({ name: f.name, size: f.size, type: f.type }));
                  setReqForm(f => ({ ...f, files: [...f.files, ...picked] }));
                }} />
                {reqForm.files.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                    {reqForm.files.map((file, i) => (
                      <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#00517210', border: '1px solid #00517230', borderRadius: 4, padding: '2px 8px', fontSize: 10, color: '#005172' }}>
                        <span>{file.name}</span>
                        <span style={{ color: 'var(--muted)' }}>({fmtSize(file.size)})</span>
                        <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C53030', fontSize: 12, padding: 0, lineHeight: 1 }} onClick={() => setReqForm(f => ({ ...f, files: f.files.filter((_, j) => j !== i) }))}>&times;</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setReqModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{reqEdit ? 'Save' : 'Submit'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Team Modal */}
      {teamModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{teamEdit ? 'Edit Member' : '+ Add Team Member'}</span>
              <button className="form-close" onClick={() => setTeamModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitTeam}>
              <div className="form-group">
                <label className="form-label">Name</label>
                <input className="form-input" value={teamForm.name} onChange={e => setTeamForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Role</label>
                  <select className="form-select" value={teamForm.role} onChange={e => setTeamForm(f => ({ ...f, role: e.target.value }))}>
                    {['Graphic Designer', 'UI/UX Designer', 'Motion Designer', 'Illustrator', 'Brand Designer', 'Print Designer', 'Creative Director'].map(r => <option key={r}>{r}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select className="form-select" value={teamForm.status} onChange={e => setTeamForm(f => ({ ...f, status: e.target.value }))}>
                    <option value="Active">Active</option><option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Speciality</label>
                <input className="form-input" value={teamForm.speciality} onChange={e => setTeamForm(f => ({ ...f, speciality: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Tasks Completed</label>
                  <input type="number" className="form-input" value={teamForm.tasksCompleted} onChange={e => setTeamForm(f => ({ ...f, tasksCompleted: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Rating (0-5)</label>
                  <input type="number" className="form-input" min={0} max={5} step={0.1} value={teamForm.rating} onChange={e => setTeamForm(f => ({ ...f, rating: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setTeamModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{teamEdit ? 'Save' : 'Add'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
