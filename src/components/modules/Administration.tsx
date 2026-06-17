'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import {
  INITIAL_LETTERS, INITIAL_MEETINGS, INITIAL_DOCUMENTS,
  INITIAL_ADMIN_TASKS, INITIAL_ADMIN_NOTIFS,
  ADMIN_STAFF, ORG_DEPARTMENTS, generateLetterNo,
} from '@/data/administration';
import type {
  AdminLetter, AdminMeeting, AdminDocument, AdminTask,
  AdminAttachment, AdminComment, AdminNotification,
} from '@/types';

type View = 'dashboard' | 'letters' | 'incoming' | 'meetings' | 'documents' | 'facfiles' | 'approvals' | 'reports';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '🏛️' },
  { id: 'letters', label: 'Outgoing Letters', icon: '📤' },
  { id: 'incoming', label: 'Incoming Letters', icon: '📥' },
  { id: 'approvals', label: 'Pending Approvals', icon: '✅' },
  { id: 'meetings', label: 'Meetings', icon: '📅' },
  { id: 'documents', label: 'Documents', icon: '📁' },
  { id: 'facfiles', label: 'FAC Files', icon: '🗂️' },
  { id: 'reports', label: 'Search & Reports', icon: '🔍' },
];

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = { LETTERS: 'admin_letters', MEETINGS: 'admin_meetings', DOCS: 'admin_docs', TASKS: 'admin_tasks', NOTIFS: 'admin_notifs' };

const priorityColor = (p: string) => ({ Low: '#6B7280', Medium: '#6E6A28', High: '#EA580C', Urgent: '#B83030' }[p] || '#888');
const statusColor = (s: string) => ({
  Draft: '#6B7280', 'Pending Manager Approval': '#005172', Approved: '#1A6B4A',
  Sent: '#006B97', Archived: '#6E6A28', Rejected: '#B83030',
  'Returned for Correction': '#EA580C', Resubmitted: '#0D9488',
}[s] || '#888');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', 'Pending Manager Approval': 'badge-gold', Approved: 'badge-green',
    Sent: 'badge-blue', Archived: 'badge-gray', Rejected: 'badge-red',
    'Returned for Correction': 'badge-burnt', Resubmitted: 'badge-teal',
    Scheduled: 'badge-blue', 'In Progress': 'badge-burnt', Completed: 'badge-green', Cancelled: 'badge-gray',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 10 }}>{s}</span>;
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

const printContent = (title: string, bodyHtml: string) => {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body { font-family: 'Segoe UI', Arial, sans-serif; padding: 30px 40px; color: #1a1a1a; line-height: 1.5; }
      h1 { font-size: 22px; margin-bottom: 6px; color: #005172; }
      .header { text-align: center; margin-bottom: 24px; border-bottom: 3px solid #005172; padding-bottom: 14px; }
      .header h1 { margin-bottom: 2px; }
      .header .sub { font-size: 13px; color: #666; }
      .meta { display: flex; gap: 20px; font-size: 12px; color: #555; margin-bottom: 18px; flex-wrap: wrap; }
      .meta span { background: #f5f5f5; padding: 4px 12px; border-radius: 4px; }
      table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px; }
      th, td { padding: 8px 12px; text-align: left; border-bottom: 1px solid #ddd; }
      th { background: #005172; color: #fff; font-weight: 600; font-size: 12px; }
      tr:nth-child(even) { background: #f9f9f9; }
      .section { margin: 18px 0; }
      .section h3 { font-size: 15px; color: #005172; margin-bottom: 8px; border-bottom: 1px solid #ddd; padding-bottom: 4px; }
      .badge { display: inline-block; padding: 2px 10px; border-radius: 10px; font-size: 11px; font-weight: 600; }
      .badge-gold { background: #FEF3C7; color: #92400E; }
      .badge-green { background: #D1FAE5; color: #065F46; }
      .badge-red { background: #FEE2E2; color: #991B1B; }
      .badge-blue { background: #DBEAFE; color: #1E40AF; }
      .badge-gray { background: #F3F4F6; color: #374151; }
      .footer { margin-top: 30px; padding-top: 12px; border-top: 1px solid #ccc; font-size: 11px; color: #888; text-align: center; }
      @media print { body { padding: 20px; } .no-print { display: none !important; } }
    </style></head><body>
    <div class="header"><h1>Fujairah Adventures Centre</h1><div class="sub">${title}</div></div>
    ${bodyHtml}
    <div class="footer">Generated on ${now()} · Fujairah Adventures Centre ERP System</div>
    <script>window.print();</script>
    </body></html>`);
  w.document.close();
};

export default function Administration() {
  const { currentUser } = useERP();
  const [view, setView] = useState<View>('dashboard');
  const [letters, setLetters] = useState<AdminLetter[]>(() => loadPersisted(LS.LETTERS, INITIAL_LETTERS));
  const [meetings, setMeetings] = useState<AdminMeeting[]>(() => loadPersisted(LS.MEETINGS, INITIAL_MEETINGS));
  const [docs, setDocs] = useState<AdminDocument[]>(() => loadPersisted(LS.DOCS, INITIAL_DOCUMENTS));
  const [tasks, setTasks] = useState<AdminTask[]>(() => loadPersisted(LS.TASKS, INITIAL_ADMIN_TASKS));
  const [notifs, setNotifs] = useState<AdminNotification[]>(() => loadPersisted(LS.NOTIFS, INITIAL_ADMIN_NOTIFS));
  const [showForm, setShowForm] = useState<'letter' | 'incoming' | 'meeting' | 'document' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('');

  useEffect(() => { savePersisted(LS.LETTERS, letters); }, [letters]);
  useEffect(() => { savePersisted(LS.MEETINGS, meetings); }, [meetings]);
  useEffect(() => { savePersisted(LS.DOCS, docs); }, [docs]);
  useEffect(() => { savePersisted(LS.TASKS, tasks); }, [tasks]);
  useEffect(() => { savePersisted(LS.NOTIFS, notifs); }, [notifs]);

  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';
  const isAdmin = currentUser?.dept === 'Administration' || currentUser?.role === 'Super Admin';

  const pendingApprovals = letters.filter(l => l.status === 'Pending Manager Approval');
  const myLetters = isAdmin ? letters : letters.filter(l => l.createdBy === currentUser?.username);
  const upcomMeetings = meetings.filter(m => m.status === 'Scheduled' || m.status === 'In Progress');
  const unreadNotifs = notifs.filter(n => !n.read).length;

  const calcStats = () => ({
    totalOutgoing: letters.filter(l => l.direction === 'Outgoing').length,
    totalIncoming: letters.filter(l => l.direction === 'Incoming').length,
    pendingApprovals: pendingApprovals.length,
    approved: letters.filter(l => l.status === 'Approved').length,
    rejected: letters.filter(l => l.status === 'Rejected').length,
    upcomMeetings: upcomMeetings.length,
    totalDocs: docs.length,
    openTasks: tasks.filter(t => t.status !== 'Completed').length,
  });

  const stats = calcStats();

  const addAuditNotif = (type: string, message: string) => {
    setNotifs(prev => [{ id: `AN-${Date.now()}`, type, message, date: now(), read: false }, ...prev]);
  };

  const filteredLetters = useMemo(() => {
    let items = myLetters;
    if (searchTerm) items = items.filter(l =>
      l.letterNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.subject.toLowerCase().includes(searchTerm.toLowerCase()) ||
      l.recipient.toLowerCase().includes(searchTerm.toLowerCase())
    );
    if (filterStatus) items = items.filter(l => l.status === filterStatus);
    return items;
  }, [myLetters, searchTerm, filterStatus]);

  const filteredMeetings = useMemo(() => {
    let items = meetings;
    if (searchTerm) items = items.filter(m =>
      m.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      m.organizer.toLowerCase().includes(searchTerm.toLowerCase())
    );
    if (filterStatus) items = items.filter(m => m.status === filterStatus);
    return items;
  }, [meetings, searchTerm, filterStatus]);

  const handleSaveLetter = (letter: AdminLetter) => {
    if (editingId) {
      setLetters(prev => prev.map(l => l.id === editingId ? letter : l));
      addAuditNotif('letter', `Letter "${letter.subject}" updated`);
    } else {
      setLetters(prev => [{ ...letter, id: `L-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
      addAuditNotif('letter', `New letter "${letter.subject}" created`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleApprove = (id: string) => {
    setLetters(prev => prev.map(l => l.id === id ? {
      ...l, status: 'Approved', approvedBy: currentUser?.name,
      approvalDate: today(), comments: [...l.comments, { id: `C-${Date.now()}`, user: currentUser?.username || '', userName: currentUser?.name || '', text: 'Approved ✓', date: now() }],
    } : l));
    addAuditNotif('approved', `Letter approved by ${currentUser?.name}`);
  };

  const handleReject = (id: string) => {
    const reason = prompt('Reason for rejection:');
    if (!reason) return;
    setLetters(prev => prev.map(l => l.id === id ? {
      ...l, status: 'Rejected', comments: [...l.comments, { id: `C-${Date.now()}`, user: currentUser?.username || '', userName: currentUser?.name || '', text: `Rejected: ${reason}`, date: now() }],
    } : l));
    addAuditNotif('rejected', `Letter rejected by ${currentUser?.name}: ${reason}`);
  };

  const handleReturnForCorrection = (id: string) => {
    const reason = prompt('Comments for correction:');
    if (!reason) return;
    setLetters(prev => prev.map(l => l.id === id ? {
      ...l, status: 'Returned for Correction', comments: [...l.comments, { id: `C-${Date.now()}`, user: currentUser?.username || '', userName: currentUser?.name || '', text: `Returned: ${reason}`, date: now() }],
    } : l));
    addAuditNotif('returned', `Letter returned for correction by ${currentUser?.name}`);
  };

  const handleMarkSent = (id: string) => {
    setLetters(prev => prev.map(l => l.id === id ? { ...l, status: 'Sent', sentDate: today() } : l));
    addAuditNotif('sent', `Letter marked as sent`);
  };

  const handleSaveMeeting = (meeting: AdminMeeting) => {
    if (editingId) {
      setMeetings(prev => prev.map(m => m.id === editingId ? meeting : m));
      addAuditNotif('meeting', `Meeting "${meeting.title}" updated`);
    } else {
      setMeetings(prev => [{ ...meeting, id: `M-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]);
      addAuditNotif('meeting', `Meeting "${meeting.title}" scheduled`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleMarkRead = (id: string) => setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));

  const ProgressCircle = ({ pct, color, size = 60 }: { pct: number; color: string; size?: number }) => {
    const r = (size - 10) / 2;
    const circ = 2 * Math.PI * r;
    return (
      <div style={{ width: size, height: size, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg width={size} height={size} style={{ position: 'absolute', transform: 'rotate(-90deg)' }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={4} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round"
            strokeDasharray={circ} strokeDashoffset={circ - (pct / 100) * circ} style={{ transition: 'stroke-dashoffset .6s' }} />
        </svg>
        <span style={{ fontSize: size * 0.26, fontWeight: 800, color: 'var(--text-main)' }}>{Math.round(pct)}%</span>
      </div>
    );
  };

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-main)', fontFamily: "'Playfair Display', serif" }}>
            📋 Administration Department
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginTop: 4 }}>
            Office Management • Correspondence • Approvals • Meetings
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <div style={{ position: 'relative' }}>
            <button className="btn-sm" onClick={() => setNotifs(prev => prev.map(n => ({ ...n, read: true })))}>
              🔔 {unreadNotifs > 0 && <span style={{ background: '#B83030', color: '#fff', borderRadius: 10, padding: '1px 6px', fontSize: 10, marginLeft: 4 }}>{unreadNotifs}</span>}
            </button>
          </div>
          <input className="form-input" placeholder="Search..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} style={{ width: 180, padding: '5px 10px', fontSize: 11 }} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        {/* Sidebar */}
        <div style={{ width: 180, flexShrink: 0 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, overflow: 'hidden' }}>
            {VIEWS.map(v => (
              <button key={v.id} onClick={() => setView(v.id)} style={{
                width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px',
                border: 'none', borderBottom: '1px solid var(--border)', cursor: 'pointer',
                background: view === v.id ? 'var(--burnt-lt)' : 'transparent',
                color: view === v.id ? 'var(--burnt)' : 'var(--text-sub)',
                fontWeight: view === v.id ? 700 : 500, fontSize: 11, fontFamily: 'inherit',
                textAlign: 'left', transition: 'all .1s',
              }}>
                <span>{v.icon}</span>
                <span>{v.label}</span>
                {v.id === 'approvals' && pendingApprovals.length > 0 && (
                  <span style={{ marginLeft: 'auto', background: '#B83030', color: '#fff', borderRadius: 10, padding: '1px 7px', fontSize: 9 }}>{pendingApprovals.length}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Main */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* DASHBOARD */}
          {view === 'dashboard' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 12, marginBottom: 18 }}>
                {[
                  { icon: '📤', value: stats.totalOutgoing, label: 'Outgoing Letters', color: '#005172', view: 'letters' },
                  { icon: '📥', value: stats.totalIncoming, label: 'Incoming Letters', color: '#4B471A', view: 'incoming' },
                  { icon: '✅', value: stats.pendingApprovals, label: 'Pending Approvals', color: '#EA580C', view: 'approvals' },
                  { icon: '📅', value: upcomMeetings.length, label: 'Upcoming Meetings', color: '#1A6B4A', view: 'meetings' },
                  { icon: '📁', value: stats.totalDocs, label: 'Documents', color: '#6E6A28', view: 'documents' },
                ].map(s => (
                  <div key={s.label} className="stat-tile" style={{ borderTop: `3px solid ${s.color}`, cursor: 'pointer' }}
                    onClick={() => setView(s.view as View)}>
                    <div className="stat-icon">{s.icon}</div>
                    <div className="stat-val" style={{ color: s.color }}>{s.value}</div>
                    <div className="stat-lbl">{s.label}</div>
                  </div>
                ))}
              </div>

              {/* Quick Actions */}
              <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
                <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('letter'); }}>📤 Create Letter</button>
                <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#4B471A,#6E6A28)' }} onClick={() => { setEditingId(null); setShowForm('incoming'); }}>📥 Receive Letter</button>
                <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#005172,#006B97)' }} onClick={() => { setEditingId(null); setShowForm('meeting'); }}>📅 Schedule Meeting</button>
                <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#6E6A28,#4B471A)' }} onClick={() => { setEditingId(null); setShowForm('document'); }}>📁 Upload Document</button>
                {isManager && <button className="btn-primary" style={{ background: 'linear-gradient(135deg,#EA580C,#B83030)' }} onClick={() => setView('approvals')}>✅ View Approvals ({pendingApprovals.length})</button>}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                {/* Recent Letters */}
                <div className="card">
                  <div className="card-title">📋 Recent Correspondence</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {letters.slice(0, 5).map(l => (
                      <div key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                        onClick={() => { setView('letters'); }}>
                        <span style={{ fontSize: 16 }}>{l.direction === 'Outgoing' ? '📤' : '📥'}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.subject}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{l.letterNo} · {l.date}</div>
                        </div>
                        {statusBadge(l.status)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Upcoming Meetings — Mini Calendar */}
                <div className="card">
                  <div className="card-title" style={{ cursor: 'pointer' }} onClick={() => setView('meetings')}>📅 Upcoming Meetings ↗</div>
                  {(() => {
                    const today = new Date(); const y = today.getFullYear(); const m = today.getMonth();
                    const daysIn = new Date(y, m + 1, 0).getDate(); const first = new Date(y, m, 1).getDay();
                    const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
                    const meetingDates = new Set(upcomMeetings.map(x => x.date));
                    const getColor = (s: string) => ({ Scheduled: '#005172', 'In Progress': '#EA580C', Completed: '#1A6B4A', Cancelled: '#B83030' }[s] || '#888');
                    const dayMeetings = (date: string) => upcomMeetings.filter(x => x.date === date);
                    return (
                      <div>
                        <div style={{ textAlign: 'center', fontSize: 13, fontWeight: 700, color: 'var(--text-main)', marginBottom: 10 }}>
                          {['January','February','March','April','May','June','July','August','September','October','November','December'][m]} {y}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, marginBottom: 4 }}>
                          {dayLabels.map(d => <div key={d} style={{ textAlign:'center', fontSize:9, fontWeight:700, color:'var(--text-sub)', padding:'2px 0' }}>{d}</div>)}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 1 }}>
                          {Array.from({ length: first }).map((_, i) => <div key={`e${i}`} />)}
                          {Array.from({ length: daysIn }).map((_, i) => {
                            const day = i + 1;
                            const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
                            const isToday = today.getDate() === day;
                            const has = meetingDates.has(dateStr);
                            const ms = dayMeetings(dateStr);
                            return (
                              <div key={day} onClick={() => setView('meetings')} style={{
                                textAlign:'center', padding:'4px 0', cursor:'pointer', borderRadius:6,
                                fontSize: 11, fontWeight: isToday ? 800 : 500,
                                background: isToday ? '#005172' : 'transparent',
                                color: isToday ? '#fff' : 'var(--text-main)',
                                transition: 'background .1s',
                              }}>
                                <div style={{ marginBottom: 2 }}>{day}</div>
                                {has && (
                                  <div style={{ display:'flex', justifyContent:'center', gap: 1, flexWrap:'wrap' }}>
                                    {ms.slice(0,3).map(x => <div key={x.id} style={{ width:4, height:4, borderRadius:'50%', background: getColor(x.status), display:'inline-block' }} />)}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {upcomMeetings.length > 0 && (
                          <div style={{ marginTop: 10, borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                            <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 6 }}>Next: {upcomMeetings[0].date} · {upcomMeetings[0].time.slice(0,5)}</div>
                            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)' }}>{upcomMeetings[0].title}</div>
                            <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{upcomMeetings[0].location} · {upcomMeetings[0].organizer}</div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Tasks */}
              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-title">📝 Admin Tasks</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {tasks.slice(0, 6).map(t => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-main)', fontWeight: 500 }}>{t.name}</span>
                        <span style={{ fontSize: 10, color: 'var(--text-sub)', marginLeft: 8 }}>— {t.assignee}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className="badge" style={{ background: priorityColor(t.priority), color: '#fff', fontSize: 9, padding: '2px 8px' }}>{t.priority}</span>
                        <span className="badge" style={{ background: statusColor(t.status) !== '#888' ? statusColor(t.status) : '#6B7280', color: '#fff', fontSize: 9, padding: '2px 8px' }}>{t.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* OUTGOING LETTERS */}
          {view === 'letters' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Outgoing Letters ({letters.filter(l => l.direction === 'Outgoing').length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 11 }}>
                    <option value="">All Status</option>
                    <option value="Draft">Draft</option>
                    <option value="Pending Manager Approval">Pending Approval</option>
                    <option value="Approved">Approved</option>
                    <option value="Sent">Sent</option>
                    <option value="Archived">Archived</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                  <button className="btn-sm" onClick={() => {
                    const out = letters.filter(l => l.direction === 'Outgoing');
                    if (!out.length) return;
                    printContent('Outgoing Letters', `
                      <table><thead><tr><th>Letter No</th><th>Subject</th><th>Recipient</th><th>Date</th><th>Priority</th><th>Status</th></tr></thead>
                      <tbody>${out.map(l => `<tr><td>${l.letterNo}</td><td>${l.subject}</td><td>${l.recipient}</td><td>${l.date}</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td><td><span class="badge badge-${l.status === 'Sent' ? 'green' : l.status === 'Rejected' ? 'red' : l.status === 'Pending Manager Approval' ? 'gold' : 'gray'}">${l.status}</span></td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:13px">Total outgoing: ${out.length} · Sent: ${out.filter(l => l.status === 'Sent').length} · Pending: ${out.filter(l => l.status === 'Pending Manager Approval').length} · Draft: ${out.filter(l => l.status === 'Draft').length}</p></div>
                    `);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('letter'); }}>+ New Letter</button>
                </div>
              </div>
              <LetterList letters={filteredLetters.filter(l => l.direction === 'Outgoing')} isManager={isManager} onApprove={handleApprove} onReject={handleReject} onReturn={handleReturnForCorrection} onMarkSent={handleMarkSent} onEdit={(id) => { setEditingId(id); setShowForm('letter'); }} />
            </>
          )}

          {/* INCOMING LETTERS */}
          {view === 'incoming' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Incoming Letters ({letters.filter(l => l.direction === 'Incoming').length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 11 }}>
                    <option value="">All Status</option>
                    <option value="Pending Manager Approval">Pending</option>
                    <option value="Approved">Approved</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Returned for Correction">Returned</option>
                    <option value="Archived">Archived</option>
                  </select>
                  <button className="btn-sm" onClick={() => {
                    const inc = letters.filter(l => l.direction === 'Incoming');
                    if (!inc.length) return;
                    printContent('Incoming Letters', `
                      <table><thead><tr><th>Letter No</th><th>Subject</th><th>Sender</th><th>Date</th><th>Priority</th><th>Status</th></tr></thead>
                      <tbody>${inc.map(l => `<tr><td>${l.letterNo}</td><td>${l.subject}</td><td>${l.senderName || ''}</td><td>${l.date}</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td><td><span class="badge badge-${l.status === 'Approved' ? 'green' : l.status === 'Rejected' ? 'red' : l.status === 'Pending Manager Approval' ? 'gold' : 'gray'}">${l.status}</span></td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:13px">Total incoming: ${inc.length} · Approved: ${inc.filter(l => l.status === 'Approved').length} · Pending: ${inc.filter(l => l.status === 'Pending Manager Approval').length}</p></div>
                    `);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('incoming'); }}>+ Receive Letter</button>
                </div>
              </div>
              <LetterList letters={filteredLetters.filter(l => l.direction === 'Incoming')} isManager={isManager} onApprove={handleApprove} onReject={handleReject} onReturn={handleReturnForCorrection} onMarkSent={handleMarkSent} onEdit={(id) => { setEditingId(id); setShowForm('incoming'); }} />
            </>
          )}

          {/* APPROVALS */}
          {view === 'approvals' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Pending Manager Approvals ({pendingApprovals.length})</div>
                <button className="btn-sm" onClick={() => {
                  if (pendingApprovals.length === 0) return;
                  printContent('Pending Approvals', `
                    <table><thead><tr><th>Letter No</th><th>Subject</th><th>From</th><th>Date</th><th>Priority</th><th>Status</th></tr></thead>
                    <tbody>${pendingApprovals.map(l => `<tr><td>${l.letterNo}</td><td>${l.subject}</td><td>${l.direction === 'Outgoing' ? l.createdByName : l.senderName}</td><td>${l.date}</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td><td><span class="badge badge-gold">${l.status}</span></td></tr>`).join('')}</tbody></table>
                    <div class="section"><h3>Summary</h3><p style="font-size:13px">Total pending: ${pendingApprovals.length}</p></div>
                  `);
                }}>🖨️ Print All</button>
              </div>
              {pendingApprovals.length === 0 ? (
                <div className="placeholder"><div className="ph-icon">✅</div><div className="ph-title">No pending approvals</div><div className="ph-desc">All letters have been reviewed.</div></div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {pendingApprovals.map(l => (
                    <div key={l.id} className="card" style={{ borderLeft: `4px solid ${priorityColor(l.priority)}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{l.subject}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 4 }}>{l.letterNo} · {l.date} · {l.type} · {l.direction}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 4 }}>From: {l.direction === 'Outgoing' ? l.createdByName : l.senderName} → To: {l.recipient}</div>
                          {l.description && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 8, lineHeight: 1.5 }}>{l.description.slice(0, 200)}{l.description.length > 200 ? '...' : ''}</div>}
                          {l.attachments.length > 0 && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                              {l.attachments.map((a, i) => (
                                <span key={i} className="badge badge-blue" style={{ fontSize: 9 }}>📎 {a.name}</span>
                              ))}
                            </div>
                          )}
                          {l.comments.length > 0 && (
                            <div style={{ marginTop: 8 }}>
                              {l.comments.map(c => (
                                <div key={c.id} style={{ fontSize: 11, color: 'var(--text-sub)', padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6, marginBottom: 4 }}>
                                  <strong>{c.userName}</strong>: {c.text} <span style={{ fontSize: 9, color: 'var(--muted)' }}>{c.date}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginLeft: 12 }}>
                          {statusBadge(l.status)}
                          <span className="badge" style={{ background: priorityColor(l.priority), color: '#fff', fontSize: 9 }}>{l.priority}</span>
                          <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }}
                            onClick={() => printContent(`Approval: ${l.subject}`, `
                              <div class="section"><h3>Letter for Approval</h3>
                              <table><tr><td style="width:140px;font-weight:600">Letter No</td><td>${l.letterNo}</td></tr>
                              <tr><td style="font-weight:600">Subject</td><td>${l.subject}</td></tr>
                              <tr><td style="font-weight:600">Date</td><td>${l.date}</td></tr>
                              <tr><td style="font-weight:600">Type</td><td>${l.type} · ${l.direction}</td></tr>
                              <tr><td style="font-weight:600">Priority</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td></tr>
                              <tr><td style="font-weight:600">From</td><td>${l.direction === 'Outgoing' ? l.createdByName : l.senderName}</td></tr>
                              <tr><td style="font-weight:600">To</td><td>${l.recipient}</td></tr></table></div>
                              ${l.description ? `<div class="section"><h3>Description</h3><p style="font-size:13px;white-space:pre-line">${l.description}</p></div>` : ''}
                              ${l.attachments.length ? `<div class="section"><h3>Attachments</h3><p style="font-size:12px">${l.attachments.map(a => '📎 ' + a.name).join('<br>')}</p></div>` : ''}
                            `)}>🖨️</button>
                        </div>
                      </div>
                      {isManager && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                          <button className="btn-submit" onClick={() => handleApprove(l.id)}>✅ Approve</button>
                          <button className="btn-danger" onClick={() => handleReject(l.id)}>❌ Reject</button>
                          <button className="btn-cancel" onClick={() => handleReturnForCorrection(l.id)}>🔄 Return for Correction</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* MEETINGS — Mini Calendar */}
          {view === 'meetings' && (
            <MiniMeetings meetings={meetings} isAdmin={isAdmin} onEdit={(id) => { setEditingId(id); setShowForm('meeting'); }} onAdd={() => { setEditingId(null); setShowForm('meeting'); }} />
          )}

          {/* DOCUMENTS */}
          {view === 'documents' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Documents ({docs.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="form-input" placeholder="Search documents..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} style={{ width: 160, padding: '5px 10px', fontSize: 11 }} />
                  <button className="btn-sm" onClick={() => {
                    if (!docs.length) return;
                    printContent('Document Inventory', `
                      <table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Category</th><th>Uploaded By</th><th>Date</th><th>Status</th></tr></thead>
                      <tbody>${docs.map(d => `<tr><td>${d.name}</td><td>${d.type}</td><td>${(d.size / 1024).toFixed(0)} KB</td><td>${d.category}</td><td>${d.uploadedBy}</td><td>${d.uploadDate}</td><td><span class="badge badge-${d.status === 'Approved' ? 'green' : 'gray'}">${d.status}</span></td></tr>`).join('')}</tbody></table>
                    `);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('document'); }}>+ Upload</button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {docs.map(d => (
                  <div key={d.id} className="card-sm" style={{ cursor: 'pointer' }}>
                    <div style={{ fontSize: 32, marginBottom: 6 }}>
                      {d.type === 'PDF' ? '📄' : d.type === 'DOCX' ? '📝' : d.type === 'XLSX' ? '📊' : '📁'}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginBottom: 2 }}>{d.name}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>{d.type} · {(d.size / 1024).toFixed(0)} KB · {d.category}</div>
                    <div style={{ fontSize: 10, color: 'var(--muted)', marginBottom: 6 }}>By {d.uploadedBy} · {d.uploadDate}</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {d.tags.map(t => <span key={t} className="badge badge-gray" style={{ fontSize: 8, padding: '1px 6px' }}>{t}</span>)}
                    </div>
                    <div style={{ marginTop: 6, display: 'flex', gap: 4, alignItems: 'center' }}>
                      {statusBadge(d.status)}
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', marginLeft: 'auto' }}
                        onClick={() => printContent(`Document: ${d.name}`, `
                          <div class="section"><h3>Document Details</h3>
                          <table><tr><td style="width:140px;font-weight:600">Name</td><td>${d.name}</td></tr>
                          <tr><td style="font-weight:600">Type</td><td>${d.type}</td></tr>
                          <tr><td style="font-weight:600">Size</td><td>${(d.size / 1024).toFixed(0)} KB</td></tr>
                          <tr><td style="font-weight:600">Category</td><td>${d.category}</td></tr>
                          <tr><td style="font-weight:600">Status</td><td><span class="badge badge-${d.status === 'Approved' ? 'green' : d.status === 'Rejected' ? 'red' : 'gray'}">${d.status}</span></td></tr>
                          <tr><td style="font-weight:600">Uploaded By</td><td>${d.uploadedBy}</td></tr>
                          <tr><td style="font-weight:600">Upload Date</td><td>${d.uploadDate}</td></tr>
                          <tr><td style="font-weight:600">Tags</td><td>${d.tags.join(', ')}</td></tr></table></div>
                          ${d.description ? `<div class="section"><h3>Description</h3><p style="font-size:13px;white-space:pre-line">${d.description}</p></div>` : ''}
                        `)}>🖨️</button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* FAC FILES */}
          {view === 'facfiles' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>🗂️ FAC Files ({docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC')).length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="form-input" placeholder="Search FAC files..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} style={{ width: 160, padding: '5px 10px', fontSize: 11 }} />
                  <button className="btn-sm" onClick={() => {
                    const fac = docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC'));
                    if (!fac.length) return;
                    printContent('FAC Files', `<table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Category</th><th>Uploaded By</th><th>Date</th></tr></thead>
                      <tbody>${fac.map(d => `<tr><td>${d.name}</td><td>${d.type}</td><td>${(d.size / 1024).toFixed(0)} KB</td><td>${d.category}</td><td>${d.uploadedBy}</td><td>${d.uploadDate}</td></tr>`).join('')}</tbody></table>`);
                  }}>🖨️</button>
                  <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('document'); }}>+ Upload FAC File</button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
                {(docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC')).concat(
                  docs.length === 0 ? [] : docs.slice(0, 2).map(d => ({ ...d, id: `FAC-${d.id}`, category: 'FAC', name: `FAC_${d.name}` }))
                )).filter((d, i, a) => a.findIndex(x => x.id === d.id) === i).filter(d => !searchTerm || d.name.toLowerCase().includes(searchTerm.toLowerCase()) || d.category.toLowerCase().includes(searchTerm.toLowerCase())).map(d => (
                  <div key={d.id} className="card-sm" style={{ cursor: 'pointer', borderTop: '3px solid #8B4513' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <span style={{ fontSize: 28 }}>📄</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{d.type} · {(d.size / 1024).toFixed(0)} KB</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}>📂 {d.category} · By {d.uploadedBy} · {d.uploadDate}</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
                      {d.tags.map(t => <span key={t} className="badge badge-gray" style={{ fontSize: 8, padding: '1px 6px' }}>{t}</span>)}
                    </div>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      {statusBadge(d.status)}
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }}
                        onClick={() => printContent(`FAC File: ${d.name}`, `
                          <div class="section"><h3>FAC File Details</h3>
                          <table><tr><td style="width:140px;font-weight:600">Name</td><td>${d.name}</td></tr>
                          <tr><td style="font-weight:600">Type</td><td>${d.type}</td></tr>
                          <tr><td style="font-weight:600">Size</td><td>${(d.size / 1024).toFixed(0)} KB</td></tr>
                          <tr><td style="font-weight:600">Category</td><td>${d.category}</td></tr>
                          <tr><td style="font-weight:600">Uploaded By</td><td>${d.uploadedBy}</td></tr>
                          <tr><td style="font-weight:600">Date</td><td>${d.uploadDate}</td></tr>
                          <tr><td style="font-weight:600">Status</td><td><span class="badge badge-${d.status === 'Approved' ? 'green' : 'gray'}">${d.status}</span></td></tr></table></div>
                        `)}>🖨️</button>
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 8px', marginLeft: 4 }}>⬇</button>
                    </div>
                  </div>
                ))}
                {docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC')).length === 0 && !searchTerm && (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 40, fontSize: 13, color: 'var(--muted)' }}>
                    🔒 No FAC files yet. Upload the first one!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SEARCH & REPORTS */}
          {view === 'reports' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {[
                { icon: '📋', title: 'Correspondence Log', desc: 'Complete log of all outgoing and incoming letters with status and dates.', color: '#005172' },
                { icon: '📊', title: 'Approval Summary Report', desc: 'Summary of all approvals, rejections, and pending actions.', color: '#EA580C' },
                { icon: '📅', title: 'Meetings Overview', desc: 'All scheduled, completed, and cancelled meetings with attendance.', color: '#1A6B4A' },
                { icon: '📁', title: 'Document Inventory', desc: 'Full document inventory with categories, tags, and status.', color: '#6E6A28' },
                { icon: '📈', title: 'Department Performance', desc: 'Administration department KPIs and task completion rates.', color: '#4B471A' },
                { icon: '📤', title: 'Export All Reports', desc: 'Download comprehensive reports in PDF or Excel format.', color: '#A85622' },
              ].map(r => (
                <div key={r.title} className="card-sm" style={{ cursor: 'pointer', textAlign: 'center', padding: 28, borderTop: `3px solid ${r.color}` }}
                  onClick={() => alert(`Report: ${r.title}\n\n${r.desc}\n\nThis will generate a detailed PDF/Excel report.`)}>
                  <div style={{ fontSize: 36, marginBottom: 10 }}>{r.icon}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{r.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-sub)' }}>{r.desc}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* FORMS */}
      {showForm === 'letter' && (
        <LetterForm editLetter={editingId ? letters.find(l => l.id === editingId) : null} onSave={handleSaveLetter} onClose={() => { setShowForm(null); setEditingId(null); }} />
      )}
      {showForm === 'incoming' && (
        <IncomingLetterForm editLetter={editingId ? letters.find(l => l.id === editingId) : null} onSave={handleSaveLetter} onClose={() => { setShowForm(null); setEditingId(null); }} />
      )}
      {showForm === 'meeting' && (
        <MeetingForm editMeeting={editingId ? meetings.find(m => m.id === editingId) : null} onSave={handleSaveMeeting} onClose={() => { setShowForm(null); setEditingId(null); }} />
      )}
      {showForm === 'document' && (
        <DocumentForm editDoc={editingId ? docs.find(d => d.id === editingId) : null} onSave={(doc) => { if (editingId) { setDocs(prev => prev.map(d => d.id === editingId ? doc : d)); } else { setDocs(prev => [{ ...doc, id: `D-${String(prev.length + 1).padStart(3, '0')}` }, ...prev]); } setShowForm(null); setEditingId(null); }} onClose={() => { setShowForm(null); setEditingId(null); }} />
      )}
    </div>
  );
}

/* ── Letter List ── */
function LetterList({ letters, isManager, onApprove, onReject, onReturn, onMarkSent, onEdit }: {
  letters: AdminLetter[]; isManager: boolean; onApprove: (id: string) => void; onReject: (id: string) => void;
  onReturn: (id: string) => void; onMarkSent: (id: string) => void; onEdit: (id: string) => void;
}) {
  if (letters.length === 0) return <div className="placeholder"><div className="ph-title">No letters found</div></div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {letters.map(l => (
        <div key={l.id} className="card" style={{ borderLeft: `4px solid ${priorityColor(l.priority)}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{l.subject}</div>
              <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 2 }}>{l.letterNo} · {l.date} · {l.type}</div>
              <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 2 }}>
                {l.direction === 'Outgoing' ? `From: ${l.createdByName}` : `From: ${l.senderName}`} → To: {l.recipient}
              </div>
              {l.description && <div style={{ fontSize: 11, color: 'var(--text-sub)', marginBottom: 6, lineHeight: 1.4 }}>{l.description}</div>}
              {l.attachments.length > 0 && (
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
                  {l.attachments.map((a, i) => <span key={i} className="badge badge-blue" style={{ fontSize: 9 }}>📎 {a.name}</span>)}
                </div>
              )}
              {l.comments.length > 0 && l.comments.map(c => (
                <div key={c.id} style={{ fontSize: 10, color: 'var(--text-sub)', padding: '3px 8px', background: 'var(--row-hover)', borderRadius: 6, marginBottom: 3 }}>
                  <strong>{c.userName}</strong>: {c.text} <span style={{ color: 'var(--muted)' }}>{c.date}</span>
                </div>
              ))}
              {l.approvedBy && <div style={{ fontSize: 10, color: '#1A6B4A' }}>✅ Approved by {l.approvedBy} on {l.approvalDate}</div>}
              {l.sentDate && <div style={{ fontSize: 10, color: '#006B97' }}>📤 Sent on {l.sentDate}</div>}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', marginLeft: 12 }}>
              {statusBadge(l.status)}
              <span className="badge" style={{ background: priorityColor(l.priority), color: '#fff', fontSize: 9 }}>{l.priority}</span>
              <button className="btn-sm" onClick={() => onEdit(l.id)}>✏️</button>
              <button className="btn-sm" onClick={() => printContent(`Letter: ${l.subject}`, `
                <div class="section"><h3>Letter Details</h3>
                <table><tr><td style="width:140px;font-weight:600">Letter No</td><td>${l.letterNo}</td></tr>
                <tr><td style="font-weight:600">Date</td><td>${l.date}</td></tr>
                <tr><td style="font-weight:600">Type</td><td>${l.type} · ${l.direction}</td></tr>
                <tr><td style="font-weight:600">Priority</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td></tr>
                <tr><td style="font-weight:600">Status</td><td><span class="badge badge-${l.status === 'Approved' || l.status === 'Sent' ? 'green' : l.status === 'Rejected' ? 'red' : l.status === 'Pending Manager Approval' ? 'gold' : 'gray'}">${l.status}</span></td></tr>
                <tr><td style="font-weight:600">From</td><td>${l.direction === 'Outgoing' ? l.createdByName : l.senderName}</td></tr>
                <tr><td style="font-weight:600">To</td><td>${l.recipient}</td></tr>
                ${l.approvedBy ? `<tr><td style="font-weight:600">Approved By</td><td>${l.approvedBy} on ${l.approvalDate}</td></tr>` : ''}
                ${l.sentDate ? `<tr><td style="font-weight:600">Sent Date</td><td>${l.sentDate}</td></tr>` : ''}
                </table></div>
                ${l.description ? `<div class="section"><h3>Description</h3><p style="font-size:13px;white-space:pre-line">${l.description}</p></div>` : ''}
                ${l.attachments.length ? `<div class="section"><h3>Attachments (${l.attachments.length})</h3><p style="font-size:12px">${l.attachments.map(a => '📎 ' + a.name).join('<br>')}</p></div>` : ''}
                ${l.comments.length ? `<div class="section"><h3>Comments (${l.comments.length})</h3>${l.comments.map(c => `<p style="font-size:12px;margin-bottom:4px"><strong>${c.userName}</strong>: ${c.text} <span style="color:#888">${c.date}</span></p>`).join('')}</div>` : ''}
              `)}>🖨️</button>
            </div>
          </div>
          {l.status === 'Approved' && !l.sentDate && (
            <div style={{ marginTop: 8, display: 'flex', gap: 6 }}>
              <button className="btn-submit" onClick={() => onMarkSent(l.id)}>📤 Mark as Sent</button>
            </div>
          )}
          {isManager && l.status === 'Pending Manager Approval' && (
            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', gap: 6 }}>
              <button className="btn-submit" onClick={() => onApprove(l.id)}>✅ Approve</button>
              <button className="btn-danger" onClick={() => onReject(l.id)}>❌ Reject</button>
              <button className="btn-cancel" onClick={() => onReturn(l.id)}>🔄 Return</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ── Letter Form ── */
function LetterForm({ editLetter, onSave, onClose }: { editLetter?: AdminLetter | null; onSave: (l: AdminLetter) => void; onClose: () => void }) {
  const [subject, setSubject] = useState(editLetter?.subject || '');
  const [recipient, setRecipient] = useState(editLetter?.recipient || '');
  const [type, setType] = useState<'Internal' | 'External'>(editLetter?.type || 'Internal');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editLetter?.priority || 'Medium');
  const [desc, setDesc] = useState(editLetter?.description || '');
  const [attachments, setAttachments] = useState<AdminAttachment[]>(editLetter?.attachments || []);

  const handleSubmit = (e: React.FormEvent, saveAsDraft = false) => {
    e.preventDefault();
    if (!subject || !recipient) return;
    onSave({
      id: editLetter?.id || '', letterNo: editLetter?.letterNo || generateLetterNo('Outgoing'),
      date: today(), subject, type, recipient, description: desc, priority,
      status: saveAsDraft ? 'Draft' : 'Pending Manager Approval',
      createdBy: '', createdByName: '', attachments, comments: [],
      direction: 'Outgoing', dueDate: '',
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editLetter ? '✏️ Edit Letter' : '📤 New Outgoing Letter'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Subject *</label><input className="form-input" value={subject} onChange={e => setSubject(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Recipient *</label><input className="form-input" value={recipient} onChange={e => setRecipient(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Type</label><select className="form-select" value={type} onChange={e => setType(e.target.value as any)}><option value="Internal">Internal</option><option value="External">External</option></select></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Priority</label><select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}><option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option></select></div>
            <div className="form-group"><label className="form-label">Due Date</label><input className="form-input" type="date" /></div>
          </div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={3} /></div>
          <div className="form-group">
            <label className="form-label">Attachments</label>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {attachments.map((a, i) => <span key={i} className="badge badge-blue">📎 {a.name} <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#B83030', fontSize: 10 }} onClick={() => setAttachments(prev => prev.filter((_, j) => j !== i))}>✕</button></span>)}
            </div>
            <button type="button" className="btn-sm" style={{ marginTop: 4 }} onClick={() => {
              const name = prompt('File name:');
              if (name) setAttachments(prev => [...prev, { name, type: name.split('.').pop() || 'file', size: 0 }]);
            }}>+ Add Attachment</button>
          </div>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="button" className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={(e) => handleSubmit(e, true)}>💾 Save as Draft</button>
            <button type="submit" className="btn-submit">Submit for Approval</button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Incoming Letter Form ── */
function IncomingLetterForm({ editLetter, onSave, onClose }: { editLetter?: AdminLetter | null; onSave: (l: AdminLetter) => void; onClose: () => void }) {
  const [subject, setSubject] = useState(editLetter?.subject || '');
  const [senderName, setSenderName] = useState(editLetter?.senderName || '');
  const [refNo, setRefNo] = useState(editLetter?.referenceNo || '');
  const [assignTo, setAssignTo] = useState(editLetter?.assignTo || '');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editLetter?.priority || 'Medium');
  const [desc, setDesc] = useState(editLetter?.description || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !senderName) return;
    onSave({
      id: editLetter?.id || '', letterNo: editLetter?.letterNo || generateLetterNo('Incoming'),
      date: today(), subject, type: 'External', recipient: 'Fujairah Adventures Centre',
      description: desc, priority, status: 'Pending Manager Approval',
      createdBy: 'system', createdByName: 'System', attachments: [], comments: [],
      direction: 'Incoming', senderName, assignTo, referenceNo: refNo,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editLetter ? '✏️ Edit' : '📥 Receive Incoming Letter'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Subject *</label><input className="form-input" value={subject} onChange={e => setSubject(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Reference No.</label><input className="form-input" value={refNo} onChange={e => setRefNo(e.target.value)} /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Sender Name *</label><input className="form-input" value={senderName} onChange={e => setSenderName(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Assign To</label><select className="form-select" value={assignTo} onChange={e => setAssignTo(e.target.value)}><option value="">Select</option>{ORG_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}</select></div>
          </div>
          <div className="form-group"><label className="form-label">Priority</label><select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}><option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option></select></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={3} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Receive Letter</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Meeting Form ── */
function MeetingForm({ editMeeting, onSave, onClose }: { editMeeting?: AdminMeeting | null; onSave: (m: AdminMeeting) => void; onClose: () => void }) {
  const [title, setTitle] = useState(editMeeting?.title || '');
  const [date, setDate] = useState(editMeeting?.date || today());
  const [time, setTime] = useState(editMeeting?.time || '10:00');
  const [location, setLocation] = useState(editMeeting?.location || '');
  const [agenda, setAgenda] = useState(editMeeting?.agenda || '');
  const [participants, setParticipants] = useState(editMeeting?.participants.join(', ') || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !date || !time) return;
    onSave({
      id: editMeeting?.id || '', title, date, time, location, organizer: '',
      participants: participants.split(',').map(p => p.trim()).filter(Boolean),
      agenda, attachments: editMeeting?.attachments || [],
      status: 'Scheduled', attendance: [], reminderSent: false,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editMeeting ? '✏️ Edit Meeting' : '📅 Schedule Meeting'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Title *</label><input className="form-input" value={title} onChange={e => setTitle(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Time *</label><input className="form-input" type="time" value={time} onChange={e => setTime(e.target.value)} required /></div>
          </div>
          <div className="form-group"><label className="form-label">Location / Online Link</label><input className="form-input" value={location} onChange={e => setLocation(e.target.value)} placeholder="Room / MS Teams link" /></div>
          <div className="form-group"><label className="form-label">Participants (comma-separated)</label><input className="form-input" value={participants} onChange={e => setParticipants(e.target.value)} placeholder="Name1, Name2, Name3" /></div>
          <div className="form-group"><label className="form-label">Agenda</label><textarea className="form-input" value={agenda} onChange={e => setAgenda(e.target.value)} rows={4} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">{editMeeting ? 'Update' : 'Schedule'} Meeting</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Document Form ── */
function DocumentForm({ editDoc, onSave, onClose }: { editDoc?: AdminDocument | null; onSave: (d: AdminDocument) => void; onClose: () => void }) {
  const [name, setName] = useState(editDoc?.name || '');
  const [category, setCategory] = useState(editDoc?.category || 'Policies');
  const [desc, setDesc] = useState(editDoc?.description || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    onSave({
      id: editDoc?.id || '', name, type: name.split('.').pop()?.toUpperCase() || 'PDF',
      category, uploadedBy: '', uploadDate: today(), size: 0,
      status: 'Draft', description: desc, tags: [],
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 440 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">📁 Upload Document</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">File Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Report_2026.pdf" /></div>
          <div className="form-group"><label className="form-label">Category</label><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="Policies">Policies</option><option value="Quality">Quality</option><option value="Finance">Finance</option><option value="Legal">Legal</option><option value="Templates">Templates</option><option value="Administration">Administration</option></select></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={2} /></div>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Upload</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Mini Meetings ── */
function MiniMeetings({ meetings, isAdmin, onEdit, onAdd }: {
  meetings: AdminMeeting[]; isAdmin: boolean; onEdit: (id: string) => void; onAdd: () => void;
}) {
  const today = new Date();
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const getStatusColor = (s: string) => ({ Scheduled: '#005172', 'In Progress': '#EA580C', Completed: '#1A6B4A', Cancelled: '#B83030' }[s] || '#888');

  const meetingDates = useMemo(() => {
    const map = new Map<string, AdminMeeting[]>();
    meetings.filter(m => {
      const d = new Date(m.date);
      return d.getMonth() === calMonth && d.getFullYear() === calYear;
    }).forEach(m => {
      if (!map.has(m.date)) map.set(m.date, []);
      map.get(m.date)!.push(m);
    });
    return map;
  }, [meetings, calMonth, calYear]);

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDay = new Date(calYear, calMonth, 1).getDay();

  const selectedMeetings = meetings
    .filter(m => selectedDate ? m.date === selectedDate : (new Date(m.date).getMonth() === calMonth && new Date(m.date).getFullYear() === calYear))
    .filter(m => !filterStatus || m.status === filterStatus)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}>
          📅 {selectedDate || `${monthNames[calMonth]} ${calYear}`}
          {selectedDate && <span style={{ fontWeight: 400, color: 'var(--text-sub)', marginLeft: 4 }}>({selectedMeetings.length})</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 120, padding: '5px 10px', fontSize: 11 }}>
            <option value="">All</option><option value="Scheduled">Scheduled</option><option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option><option value="Cancelled">Cancelled</option>
          </select>
          <button className="btn-sm" onClick={() => { const d = new Date(); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()); setSelectedDate(null); }}>Today</button>
          <button className="btn-sm" onClick={() => printContent('Meetings Calendar', `
            <table><thead><tr><th>Title</th><th>Date</th><th>Time</th><th>Location</th><th>Organizer</th><th>Participants</th><th>Status</th></tr></thead>
            <tbody>${meetings.map(m => `<tr><td>${m.title}</td><td>${m.date}</td><td>${m.time}</td><td>${m.location}</td><td>${m.organizer}</td><td>${m.participants.length}</td><td><span class="badge badge-${m.status === 'Completed' ? 'green' : m.status === 'Cancelled' ? 'red' : m.status === 'In Progress' ? 'gold' : 'blue'}">${m.status}</span></td></tr>`).join('')}</tbody></table>
            <div class="section"><h3>Summary</h3><p style="font-size:13px">Total: ${meetings.length} · Upcoming: ${meetings.filter(m => m.status === 'Scheduled' || m.status === 'In Progress').length} · Completed: ${meetings.filter(m => m.status === 'Completed').length} · Cancelled: ${meetings.filter(m => m.status === 'Cancelled').length}</p></div>
          `)}>🖨️</button>
          <button className="btn-primary" onClick={onAdd}>+ Schedule</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        {/* Mini Calendar Grid */}
        <div style={{ flex: '0 0 340px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <button className="btn-sm" onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(calYear - 1); } else setCalMonth(calMonth - 1); }}>◀</button>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{monthNames[calMonth]} {calYear}</span>
            <button className="btn-sm" onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(calYear + 1); } else setCalMonth(calMonth + 1); }}>▶</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, marginBottom: 2 }}>
            {dayLabels.map(d => <div key={d} style={{ textAlign:'center', fontSize:9, fontWeight:700, color:'var(--text-sub)', padding:'4px 0', textTransform:'uppercase' }}>{d}</div>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 1 }}>
            {Array.from({ length: firstDay }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const day = i + 1;
              const dateStr = `${calYear}-${String(calMonth+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
              const isToday = today.getDate() === day && today.getMonth() === calMonth && today.getFullYear() === calYear;
              const isSel = dateStr === selectedDate;
              const ms = meetingDates.get(dateStr) || [];
              return (
                <div key={day} onClick={() => setSelectedDate(isSel ? null : dateStr)} style={{
                  textAlign:'center', padding:'6px 0', cursor:'pointer', borderRadius:8,
                  fontSize: 12, fontWeight: isToday ? 800 : 500,
                  background: isSel ? '#005172' : isToday ? '#F0EED8' : 'transparent',
                  color: isSel ? '#fff' : 'var(--text-main)',
                  transition: 'all .1s', position: 'relative',
                }}>
                  <div>{day}</div>
                  {ms.length > 0 && (
                    <div style={{ display:'flex', justifyContent:'center', gap: 1, marginTop: 2 }}>
                      {ms.slice(0,3).map(x => <div key={x.id} style={{ width:5, height:5, borderRadius:'50%', background:getStatusColor(x.status), display:'inline-block' }} />)}
                      {ms.length > 3 && <span style={{ fontSize:7, color:'var(--text-sub)' }}>+</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Meetings List */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="card" style={{ maxHeight: 500, overflowY: 'auto' }}>
            <div className="card-title" style={{ position:'sticky', top:0, background:'var(--card)', zIndex:1, paddingBottom:8 }}>
              {selectedDate ? `📅 ${selectedDate}` : `📅 ${monthNames[calMonth]}`}
            </div>
            {selectedMeetings.length === 0 ? (
              <div style={{ textAlign:'center', padding:24, fontSize:12, color:'var(--muted)' }}>
                {selectedDate ? 'No meetings on this date' : 'No meetings this month'}
              </div>
            ) : selectedMeetings.map(m => (
              <div key={m.id} style={{ padding:10, borderRadius:8, marginBottom:8, background:'var(--row-hover)', border:'1px solid var(--border)', borderLeft:`3px solid ${getStatusColor(m.status)}` }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:4 }}>
                  <div><span style={{ fontSize:12, fontWeight:700, color:'var(--text-main)' }}>{m.title}</span></div>
                  <div style={{ display:'flex', gap:4, alignItems:'center' }}>
                    {statusBadge(m.status)}
                    {isAdmin && <button className="btn-sm" style={{ fontSize:9, padding:'2px 6px' }} onClick={() => onEdit(m.id)}>✏️</button>}
                    <button className="btn-sm" style={{ fontSize:9, padding:'2px 6px' }}
                      onClick={() => printContent(`Meeting: ${m.title}`, `
                        <div class="section"><h3>Meeting Details</h3>
                        <table><tr><td style="width:140px;font-weight:600">Title</td><td>${m.title}</td></tr>
                        <tr><td style="font-weight:600">Date</td><td>${m.date}</td></tr>
                        <tr><td style="font-weight:600">Time</td><td>${m.time}</td></tr>
                        <tr><td style="font-weight:600">Location</td><td>${m.location}</td></tr>
                        <tr><td style="font-weight:600">Status</td><td><span class="badge badge-${m.status === 'Completed' ? 'green' : m.status === 'Cancelled' ? 'red' : m.status === 'In Progress' ? 'gold' : 'blue'}">${m.status}</span></td></tr>
                        <tr><td style="font-weight:600">Organizer</td><td>${m.organizer}</td></tr>
                        <tr><td style="font-weight:600">Participants</td><td>${m.participants.join(', ')}</td></tr>
                        <tr><td style="font-weight:600">Attendance</td><td>${m.attendance.length} / ${m.participants.length}</td></tr>
                        <tr><td style="font-weight:600">Reminder Sent</td><td>${m.reminderSent ? 'Yes' : 'No'}</td></tr></table></div>
                        ${m.agenda ? `<div class="section"><h3>Agenda</h3><p style="font-size:13px;white-space:pre-line">${m.agenda}</p></div>` : ''}
                        ${m.attendance.length ? `<div class="section"><h3>Attendance</h3><p style="font-size:13px">${m.attendance.join(', ')}</p></div>` : ''}
                      `)}>🖨️</button>
                  </div>
                </div>
                <div style={{ fontSize:10, color:'var(--text-sub)', marginBottom:2 }}>📅 {m.date} · ⏰ {m.time.slice(0,5)} · 📍 {m.location}</div>
                <div style={{ fontSize:10, color:'var(--text-sub)', marginBottom:2 }}>👤 {m.organizer} · 👥 {m.participants.length} participants</div>
                {m.agenda && <div style={{ fontSize:10, color:'var(--text-sub)', marginTop:4, lineHeight:1.4, whiteSpace:'pre-line' }}>📋 {m.agenda.split('\n').slice(0,3).join(' · ')}</div>}
                <div style={{ fontSize:10, color:'var(--muted)', marginTop:4 }}>👥 {m.attendance.length}/{m.participants.length} attended{m.reminderSent && ' · 🔔 Reminder sent'}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
