'use client';
import { useState, useEffect } from 'react';
import { useERP } from '@/context/ERPContext';

const BRAND = { burnt: '#A85622', olive: '#4B471A', teal: '#005172', beige: '#DAD7CB', navy: '#1E293B', slate: '#334155', crimson: '#B83030', amber: '#EA580C', green: '#1A6B4A', indigo: '#6366F1' };
const FONT = "'Futura', 'Segoe UI', system-ui, sans-serif";
const DEPTS = ['Strategy', 'Management', 'IT', 'Marketing', 'Projects', 'Finance', 'HR', 'Training', 'Rangers', 'Permits', 'Assets', 'Destination'];

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function today() { return new Date().toISOString().slice(0, 10); }
function loadP<T>(key: string, fb: T): T { try { const d = localStorage.getItem(key); return d ? JSON.parse(d) : fb; } catch { return fb; } }
function saveP(key: string, d: any) { try { localStorage.setItem(key, JSON.stringify(d)); } catch {} }

function PctCircle({ pct, color, size = 56, strokeW = 4 }: { pct: number; color: string; size?: number; strokeW?: number }) {
  const r = (size - strokeW * 2) / 2; const circ = 2 * Math.PI * r;
  return <div style={{ width: size, height: size, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
    <svg width={size} height={size} style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={strokeW} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={strokeW} strokeLinecap="round" strokeDasharray={`${circ * pct / 100} ${circ}`} />
    </svg>
    <span style={{ fontSize: size * 0.22, fontWeight: 800, color }}>{pct}%</span>
  </div>;
}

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

interface PlanTask { id: string; title: string; desc: string; category: string; priority: string; status: string; startDate: string; dueDate: string; startTime: string; endTime: string; reminder: string; assignee: string; department: string; project: string; checklist: { text: string; done: boolean }[]; notes: string; created: string; }
interface PlanMeeting { id: string; title: string; date: string; time: string; location: string; link: string; participants: string[]; agenda: string; minutes: string; actionItems: string; created: string; }

export default function PlannerView() {
  const LS = 'sp_planner';
  const { currentUser } = useERP();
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

  const handleDragStart = (e: React.DragEvent, taskId: string) => { e.dataTransfer.setData('taskId', taskId); };
  const handleDrop = (e: React.DragEvent, status: string) => { e.preventDefault(); const id = e.dataTransfer.getData('taskId'); if (id) setTasks(prev => prev.map(t => t.id === id ? { ...t, status } : t)); };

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
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,marginBottom:16}}>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Today's Tasks</div>
            <div style={{width:28,height:28,borderRadius:7,background:'#DFEEF3',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#005172" strokeWidth="1.5" style={{width:15,height:15}}><rect x="4" y="4" width="16" height="16" rx="2.5"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{todayTasks.length}</div>
          <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Due today</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Upcoming</div>
            <div style={{width:28,height:28,borderRadius:7,background:'#F3E3DC',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#A85622" strokeWidth="1.5" style={{width:15,height:15}}><path d="M12 21s7-5.2 7-11a7 7 0 00-14 0c0 5.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{upcoming.length}</div>
          <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Future tasks</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:11,fontWeight:500,color:'#8A8670'}}>Overdue</div>
            <div style={{width:28,height:28,borderRadius:7,background:'#FCE8E8',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#C53030" strokeWidth="1.5" style={{width:15,height:15}}><path d="M12 21s7-5.2 7-11a7 7 0 00-14 0c0 5.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{overdue.length}</div>
          <div style={{fontSize:11,fontWeight:500,color:'#8A8670',marginTop:4}}>Overdue</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Completed</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#0F4A31,#1A6B4A)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#1A6B4A" strokeWidth="1.5" style={{width:15,height:15}}><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z"/><path d="M9.5 11l1.8 1.8L15 9" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{completed.length}</div>
          <div style={{fontSize:10,color:'#8A8670',marginTop:4,fontFamily:"'Poppins',sans-serif"}}>Completed</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Productivity</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#4E4B20,#6E6A28)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#6E6A28" strokeWidth="1.5" style={{width:15,height:15}}><path d="M4 20V10M11 20V4M18 20v-7" strokeLinecap="round"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{prodPct}%</div>
          <div style={{fontSize:10,color:'#8A8670',marginTop:4,fontFamily:"'Poppins',sans-serif"}}>{completed.length}/{tasks.length}</div>
        </div>
        <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:'14px 16px',border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',flex:1,minWidth:0}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:8}}>
            <div style={{fontSize:10,fontWeight:600,color:'#8A8670',textTransform:'uppercase',letterSpacing:'0.3px',fontFamily:"'Poppins',sans-serif"}}>Today's Meetings</div>
            <div style={{width:32,height:32,borderRadius:10,background:'linear-gradient(135deg,#3B3DB8,#6366F1)',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>
              <svg viewBox="0 0 24 24" fill="none" stroke="#6366F1" strokeWidth="1.5" style={{width:15,height:15}}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/></svg>
            </div>
          </div>
          <div style={{fontSize:24,fontWeight:800,color:'#3C3625',fontFamily:"'Poppins',sans-serif",lineHeight:1.1}}>{todayMeetings.length}</div>
          <div style={{fontSize:10,color:'#8A8670',marginTop:4,fontFamily:"'Poppins',sans-serif"}}>Scheduled</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 14, marginBottom: 14 }}>
        <div>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
            <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Today's Tasks ({todayTasks.length})</div>
            <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Tasks due today</div>
          </div>

          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Today</div>
                <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>{todayTasks.length} tasks due today</div>
              </div>
            <div>
              {todayTasks.length === 0 ? (
                <div style={{textAlign:'center',padding:20,fontSize:11,color:'#8A8670'}}>
                  <div style={{marginBottom:8}}><svg viewBox="0 0 24 24" fill="none" width="36" height="36"><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z" stroke="currentColor" strokeWidth="1.5"/><path d="M9.5 11l1.8 1.8L15 9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
                  <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:4}}>No tasks for today</div>
                  <div style={{fontSize:10,color:'#8A8670'}}>Enjoy your day!</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {todayTasks.map(t => {
                    const pColor = t.priority === 'Urgent' ? BRAND.crimson : t.priority === 'High' ? BRAND.amber : t.priority === 'Medium' ? '#6E6A28' : '#6B7280';
                    return <div key={t.id} style={{background:'rgba(255,255,255,0.78)', padding: '10px 12px', display: 'flex', alignItems: 'center', gap: 10, borderLeft: `3px solid ${pColor}`, borderRadius:14}}>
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
              )}
            </div>
          </div>

          {overdue.length > 0 && <div style={{ marginTop: 12 }}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
              <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Overdue ({overdue.length})</div>
              <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Tasks past due date</div>
            </div>
            <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Overdue Tasks</div>
                <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>{overdue.length} tasks overdue</div>
              </div>
              <div>
                {overdue.slice(0, 5).map(t => (
                  <div key={t.id} style={{ fontSize: 11, padding: '6px 10px', background: BRAND.crimson + '08', borderRadius: 6, borderLeft: `2px solid ${BRAND.crimson}`, display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>{t.title}</span>
                    <span style={{ color: 'var(--text-sub)' }}>{t.dueDate}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>}
        </div>

        <div>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:12}}>
            <div style={{fontSize:14,fontWeight:700,color:'#3C3625',fontFamily:"'Poppins',sans-serif"}}>Today's Meetings ({todayMeetings.length})</div>
            <div style={{fontSize:10,color:'#8A8670',marginTop:1}}>Meetings scheduled today</div>
          </div>

          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)'}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Today</div>
                <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>{todayMeetings.length} meetings today</div>
              </div>
            <div>
              {todayMeetings.length === 0 ? (
                <div style={{textAlign:'center',padding:20,fontSize:11,color:'#8A8670'}}>
                  <div style={{marginBottom:8}}><svg viewBox="0 0 24 24" fill="none" width="36" height="36"><rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.5"/><path d="M3 9h18" stroke="currentColor" strokeWidth="1.5"/></svg></div>
                  <div style={{fontSize:12,fontWeight:600,color:'#3C3625',marginBottom:4}}>No meetings today</div>
                  <div style={{fontSize:10,color:'#8A8670'}}>Schedule a meeting to get started</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {todayMeetings.map(m => (
                    <div key={m.id} style={{background:'rgba(255,255,255,0.78)', padding: '10px 12px', borderLeft: `3px solid ${BRAND.burnt}`, fontSize: 11, borderRadius:14}}>
                      <div style={{ fontWeight: 700 }}>{m.title}</div>
                      <div style={{ color: 'var(--text-sub)', fontSize: 10 }}>{m.time} {m.location ? '· ' + m.location : ''}</div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
                        <button className="btn-sm" style={{ fontSize: 8, padding: '1px 5px', background: BRAND.teal, color: '#fff' }} onClick={() => { setFMeet(m); setEditMeetId(m.id); setShowMeet(true); }}>✎</button>
                        <button className="btn-sm" style={{ fontSize: 8, padding: '1px 5px', background: '#B83030', color: '#fff' }} onClick={() => delMeet(m.id)}>×</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',marginTop:12}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Tasks by Category</div>
                <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>Category distribution</div>
              </div>
            <div>
              {catData.map(c => c.v > 0 && <div key={c.l} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 10, width: 70, fontWeight: 500, color: 'var(--text-sub)' }}>{c.l}</span>
                <div style={{ flex: 1, height: 6, borderRadius: 3, background: 'var(--border)', overflow: 'hidden' }}>
                  <div style={{ width: (c.v / catMax * 100) + '%', height: '100%', background: c.c, borderRadius: 3 }} />
                </div>
                <span style={{ fontSize: 10, fontWeight: 700, minWidth: 20, textAlign: 'right' }}>{c.v}</span>
              </div>)}
            </div>
          </div>

          <div style={{background:'rgba(255,255,255,0.78)',backdropFilter:'blur(10px)',WebkitBackdropFilter:'blur(10px)',borderRadius:14,padding:16,border:'1px solid rgba(161,92,47,0.07)',boxShadow:'0 1px 3px rgba(161,92,47,0.04), 0 4px 16px rgba(161,92,47,0.04)',marginTop:12}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#3C3625',marginBottom:4,fontFamily:"'Poppins',sans-serif"}}>Overall Productivity</div>
                <div style={{fontSize:10,color:'#8A8670',marginBottom:8}}>{completed.length} of {tasks.length} tasks completed</div>
              </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 14px 14px' }}>
              <PctCircle pct={prodPct} color={prodPct >= 70 ? BRAND.green : prodPct >= 40 ? BRAND.amber : BRAND.crimson} size={64} strokeW={4} />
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} style={{ fontSize: 9, fontWeight: 700, color: BRAND.navy, textAlign: 'center', padding: '2px 0' }}>{d}</div>)}
        {calDays.map((d, i) => {
          const ds = dateStr(d);
          const dayTasks = tasksForDay(d);
          const isToday = ds === todayStr;
          const isOther = d.getMonth() !== calDate.getMonth();
          return <div key={i} style={{ minHeight: 48, background: isToday ? BRAND.teal + '08' : 'var(--card-bg)', borderRadius: 4, padding: 2, border: isToday ? `1px solid ${BRAND.teal}` : '1px solid var(--border)', opacity: isOther ? 0.4 : 1 }}
            onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const id = e.dataTransfer.getData('taskId'); if (id) setTasks(prev => prev.map(t => t.id === id ? { ...t, startDate: ds } : t)); }}>
            <div style={{ fontSize: 9, fontWeight: isToday ? 800 : 600, color: isToday ? BRAND.teal : 'var(--text-main)', textAlign: 'right', marginBottom: 1 }}>{d.getDate()}</div>
            {dayTasks.slice(0, 2).map(t => (
              <div key={t.id} draggable onDragStart={e => handleDragStart(e, t.id)}
                style={{ fontSize: 7, padding: '1px 2px', background: t.status === 'Completed' ? BRAND.green + '20' : BRAND.teal + '10', borderRadius: 2, marginBottom: 1, cursor: 'grab', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: t.status === 'Completed' ? 'line-through' : 'none' }}>
                {t.title}
              </div>
            ))}
            {dayTasks.length > 2 && <div style={{ fontSize: 7, color: 'var(--text-sub)' }}>+{dayTasks.length - 2}</div>}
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
