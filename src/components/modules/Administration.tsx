'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import DeptEmployees from '@/components/ui/DeptEmployees';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import {
  INITIAL_LETTERS, INITIAL_MEETINGS, INITIAL_DOCUMENTS,
  INITIAL_ADMIN_TASKS, INITIAL_ADMIN_NOTIFS,
  ADMIN_STAFF, ORG_DEPARTMENTS, generateLetterNo,
} from '@/data/administration';
import type {
  AdminLetter, AdminMeeting, AdminDocument, AdminTask,
  AdminAttachment, AdminComment, AdminNotification, AdminActionItem,
} from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import OfficialLetters from './OfficialLetters';

type View = 'dashboard' | 'letters' | 'incoming' | 'meetings' | 'documents' | 'facfiles' | 'approvals' | 'reports' | 'calendar' | 'official';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '' },
  { id: 'official', label: 'Official Letters', icon: '' },
  { id: 'letters', label: 'Outgoing Letters', icon: '' },
  { id: 'incoming', label: 'Incoming Letters', icon: '' },
  { id: 'approvals', label: 'Pending Approvals', icon: '' },
  { id: 'meetings', label: 'Meetings', icon: '' },
  { id: 'documents', label: 'Documents', icon: '' },
  { id: 'facfiles', label: 'FAC Files', icon: '' },
  { id: 'reports', label: 'Search & Reports', icon: '' },
  { id: 'calendar', label: 'Calendar', icon: '' },
];

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = { LETTERS: 'admin_letters', MEETINGS: 'admin_meetings', DOCS: 'admin_docs', TASKS: 'admin_tasks', NOTIFS: 'admin_notifs', ACTIONS: 'admin_action_items' };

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
    Scheduled: 'badge-blue', Confirmed: 'badge-teal', 'In Progress': 'badge-burnt',
    Completed: 'badge-green', 'Minutes Pending': 'badge-gold', Submitted: 'badge-purple',
    Closed: 'badge-gray', Cancelled: 'badge-gray',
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
  const [actionItems, setActionItems] = useState<AdminActionItem[]>(() => loadPersisted(LS.ACTIONS, []));
  const [showForm, setShowForm] = useState<'letter' | 'incoming' | 'meeting' | 'document' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');
  const [meetingSubView, setMeetingSubView] = useState<'calendar' | 'history' | 'actions'>('calendar');

  useEffect(() => { try { const v = localStorage.getItem('admin_meetings_v'); if (v !== '9') { localStorage.removeItem('admin_meetings'); 
  localStorage.removeItem('admin_letters'); localStorage.removeItem('admin_docs'); 
  localStorage.removeItem('admin_tasks'); localStorage.removeItem('admin_notifs'); setMeetings(INITIAL_MEETINGS); 
  setLetters(INITIAL_LETTERS); setDocs(INITIAL_DOCUMENTS); setTasks(INITIAL_ADMIN_TASKS); 
  setNotifs(INITIAL_ADMIN_NOTIFS); localStorage.setItem('admin_meetings_v', '9'); } } catch {} }, []);
  useEffect(() => { savePersisted(LS.LETTERS, letters); }, [letters]);
  useEffect(() => { savePersisted(LS.MEETINGS, meetings); }, [meetings]);
  useEffect(() => { savePersisted(LS.DOCS, docs); }, [docs]);
  useEffect(() => { savePersisted(LS.TASKS, tasks); }, [tasks]);
  useEffect(() => { savePersisted(LS.NOTIFS, notifs); }, [notifs]);
  useEffect(() => { savePersisted(LS.ACTIONS, actionItems); }, [actionItems]);

  const isManager = currentUser?.role === 'Super Admin' || currentUser?.role === 'Manager';
  const isAdmin = currentUser?.dept === 'Administration' || currentUser?.role === 'Super Admin';

  const pendingApprovals = letters.filter(l => l.status === 'Pending Manager Approval');
  const myLetters = isAdmin ? letters : letters.filter(l => l.createdBy === currentUser?.username);
  const upcomMeetings = meetings.filter(m => m.status === 'Scheduled' || m.status === 'Confirmed' || m.status === 'In Progress');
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
    return items;
  }, [myLetters, filterStatus]);

  const filteredMeetings = useMemo(() => {
    let items = meetings;
    return items;
  }, [meetings, filterStatus]);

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
      approvalDate: today(), comments: [...l.comments, { id: `C-${Date.now()}`, user: currentUser?.username || '', userName: currentUser?.name || '', text: 'Approved ', date: now() }],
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
    const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
    if (editingId) {
      setMeetings(prev => prev.map(m => m.id === editingId ? meeting : m));
      addAuditNotif('meeting', `Meeting "${meeting.title}" updated`);
    } else {
      const newMeeting: AdminMeeting = {
        ...meeting,
        id: `M-${String(meetings.length + 1).padStart(3, '0')}`,
        createdBy: currentUser?.name || '',
        createdAt: now,
        history: [{ action: 'Created', user: currentUser?.name || '', date: now }],
      };
      setMeetings(prev => [newMeeting, ...prev]);
      addAuditNotif('meeting', `Meeting "${meeting.title}" scheduled`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleMarkRead = (id: string) => setNotifs(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));

  const statusFlow: Record<string, string[]> = {
    Scheduled: ['Confirmed', 'Cancelled'],
    Confirmed: ['In Progress', 'Cancelled'],
    'In Progress': ['Completed', 'Cancelled'],
    Completed: ['Minutes Pending', 'Cancelled'],
    'Minutes Pending': ['Submitted', 'Cancelled'],
    Submitted: ['Closed', 'Cancelled'],
    Closed: [],
    Cancelled: [],
  };

  const handleSaveMinutes = (id: string, minutes: string, newAttachments: AdminAttachment[]) => {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
    setMeetings(prev => prev.map(m => m.id === id ? {
      ...m,
      minutes,
      notes: minutes,
      attachments: [...m.attachments, ...newAttachments],
      status: m.status === 'Scheduled' || m.status === 'Confirmed' ? 'Minutes Pending' : m.status === 'In Progress' ? 'Completed' : m.status,
      history: [...(m.history || []), { action: 'Minutes Saved', user: currentUser?.name || '', date: now }],
    } : m));
    addAuditNotif('meeting', `Minutes saved for meeting`);
  };

  const handleStatusChange = (id: string, newStatus: string) => {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
    setMeetings(prev => prev.map(m => m.id === id ? {
      ...m,
      status: newStatus as AdminMeeting['status'],
      history: [...(m.history || []), { action: `Status → ${newStatus}`, user: currentUser?.name || '', date: now }],
    } : m));
    addAuditNotif('meeting', `Meeting status changed to ${newStatus}`);
  };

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
      <ModuleHeader moduleId="administration" />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Administration</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item${view === v.id ? ' active' : ''}`} onClick={() => setView(v.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {v.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
                {v.id === 'official' && <><path d="M5 3h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M7 7h6M7 10h6M7 13h4" /></>}
                {v.id === 'letters' && <><path d="M3 17l14-7L3 3l3 7-3 7z" /><path d="M6 10h8" /></>}
                {v.id === 'incoming' && <><path d="M3 13h4l1 2h4l1-2h4" /><path d="M3 13V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v9" /><path d="M10 3v7M7 7l3 3 3-3" /></>}
                {v.id === 'approvals' && <><circle cx="10" cy="10" r="7" /><path d="M6 10l3 3 5-5" /></>}
                {v.id === 'meetings' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
                {v.id === 'documents' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5M7 9h6M7 12h4" /></>}
                {v.id === 'facfiles' && <><path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z" /></>}
                {v.id === 'reports' && <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>}
                {v.id === 'calendar' && <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></>}
              </svg>
              <span>{v.label}</span>
              {v.id === 'approvals' && pendingApprovals.length > 0 && (
                <span className="mn-count">{pendingApprovals.length}</span>
              )}
            </div>
          ))}
        </nav>

        {/* Main */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* DASHBOARD */}
          {view === 'dashboard' && (
            <>
              <DeptEmployees dept="Administration" />
              <div className="section-header">
                <div className="section-title">Administration Dashboard</div>
                <div className="section-sub">Overview of correspondence, meetings, and documents</div>
              </div>
              <div className="kpi-grid">
                {[
                  { label: 'Outgoing Letters', value: stats.totalOutgoing, view: 'letters', icon: <><path d="M3 17l14-7L3 3l3 7-3 7z" /><path d="M6 10h8" strokeWidth="1.5" /></> },
                  { label: 'Incoming Letters', value: stats.totalIncoming, view: 'incoming', icon: <><path d="M3 13h4l1 2h4l1-2h4" /><path d="M3 13V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v9" /><path d="M10 3v7M7 7l3 3 3-3" /></> },
                  { label: 'Pending Approvals', value: stats.pendingApprovals, view: 'approvals', icon: <><circle cx="10" cy="10" r="7" /><path d="M6 10l3 3 5-5" /></> },
                  { label: 'Upcoming Meetings', value: upcomMeetings.length, view: 'meetings', icon: <><rect x="3" y="4" width="14" height="13" rx="2" /><path d="M3 8h14M7 2v3M13 2v3" /></> },
                  { label: 'Documents', value: stats.totalDocs, view: 'documents', icon: <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5M7 9h6M7 12h4" /></> },
                ].map((k, idx) => (
                  <div key={k.label} className={`kpi-card k${idx + 1}`} onClick={() => setView(k.view as View)} style={{ cursor: 'pointer' }}>
                    <div className="kpi-top">
                      <div className="kpi-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" width="18" height="18">{k.icon}</svg></div>
                    </div>
                    <div className="kpi-label">{k.label}</div>
                    <div className="kpi-value">{k.value}</div>
                    <div className="kpi-trend trend-up">Active</div>
                  </div>
                ))}
              <BudgetSummaryCard dept="Administration" />
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 18, flexWrap: 'wrap' }}>
                <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('letter'); }}> Create Letter</button>
                <button className="btn-secondary" onClick={() => { setEditingId(null); setShowForm('incoming'); }}> Receive Letter</button>
                <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('meeting'); }}> Schedule Meeting</button>
                <button className="btn-secondary" onClick={() => { setEditingId(null); setShowForm('document'); }}> Upload Document</button>
                {isManager && <button className="btn-primary" onClick={() => setView('approvals')}> View Approvals ({pendingApprovals.length})</button>}
              </div>

              <div className="panel-row">
                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <div className="panel-title">Recent Correspondence</div>
                      <div className="panel-sub">Latest letters and communications</div>
                    </div>
                  </div>
                  <div>
                    {letters.slice(0, 5).length === 0 ? (
                      <div className="empty-state">
                        <div className="empty-title">No correspondence</div>
                        <div className="empty-desc">Create your first letter to get started</div>
                      </div>
                    ) : letters.slice(0, 5).map(l => (
                      <div key={l.id} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                        onClick={() => { setView('letters'); }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.subject}</div>
                          <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{l.letterNo} · {l.date}</div>
                        </div>
                        <span className={`status-tag ${l.status === 'Approved' || l.status === 'Sent' ? 'tag-completed' : l.status === 'Rejected' ? 'rejected' : l.status === 'Pending Manager Approval' ? 'pending' : 'draft'}`}>{l.status}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="panel">
                  <div className="panel-head">
                    <div>
                      <div className="panel-title">Upcoming Meetings</div>
                      <div className="panel-sub">Scheduled and confirmed meetings</div>
                    </div>
                  </div>
                  <div>
                    {(() => {
                      const today = new Date(); const y = today.getFullYear(); const m = today.getMonth();
                      const daysIn = new Date(y, m + 1, 0).getDate(); const first = new Date(y, m, 1).getDay();
                      const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
                      const meetingDates = new Set(upcomMeetings.map(x => x.date));
                      const getColor = (s: string) => ({ Scheduled: '#005172', Confirmed: '#0D9488', 'In Progress': '#EA580C', Completed: '#1A6B4A', 'Minutes Pending': '#D4A017', Submitted: '#7C3AED', Closed: '#6B7280', Cancelled: '#B83030' }[s] || '#888');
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
              </div>

              <div className="panel">
                <div className="panel-head">
                  <div>
                    <div className="panel-title">Admin Tasks</div>
                    <div className="panel-sub">Open and pending tasks</div>
                  </div>
                </div>
                <div>
                  {tasks.slice(0, 6).length === 0 ? (
                    <div className="empty-state">
                      <div className="empty-title">No tasks</div>
                      <div className="empty-desc">All tasks have been completed</div>
                    </div>
                  ) : tasks.slice(0, 6).map(t => (
                    <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontSize: 12, color: 'var(--text-main)', fontWeight: 500 }}>{t.name}</span>
                        <span style={{ fontSize: 10, color: 'var(--text-sub)', marginLeft: 8 }}>— {t.assignee}</span>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <span className={`status-tag ${t.priority === 'Urgent' ? 'overdue' : t.priority === 'High' ? 'rejected' : 'pending'}`} style={{ background: priorityColor(t.priority), color: '#fff', fontSize: 9, padding: '2px 8px' }}>{t.priority}</span>
                        <span className={`status-tag ${t.status === 'Completed' ? 'completed' : t.status === 'Cancelled' || t.status === 'Rejected' ? 'rejected' : t.status === 'Pending Manager Approval' || t.status === 'Draft' ? 'draft' : 'progress'}`} style={{ background: statusColor(t.status) !== '#888' ? statusColor(t.status) : '#6B7280', color: '#fff', fontSize: 9, padding: '2px 8px' }}>{t.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* OUTGOING LETTERS */}
          {view === 'official' && <OfficialLetters />}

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
                  }}></button>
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
                  }}></button>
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
                }}> Print All</button>
              </div>
              {pendingApprovals.length === 0 ? (
                <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No pending approvals</div><div className="ph-desc">All letters have been reviewed.</div></div>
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
                                <span key={i} className="badge badge-blue" style={{ fontSize: 9 }}> {a.name}</span>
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
                              ${l.attachments.length ? `<div class="section"><h3>Attachments</h3><p style="font-size:12px">${l.attachments.map(a => ' ' + a.name).join('<br>')}</p></div>` : ''}
                            `)}></button>
                        </div>
                      </div>
                      {isManager && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                          <button className="btn-submit" onClick={() => handleApprove(l.id)}> Approve</button>
                          <button className="btn-danger" onClick={() => handleReject(l.id)}> Reject</button>
                          <button className="btn-cancel" onClick={() => handleReturnForCorrection(l.id)}> Return for Correction</button>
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
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <button className={meetingSubView === 'calendar' ? 'btn-primary' : 'btn-sm'} onClick={() => setMeetingSubView('calendar')} style={{ fontSize: 11 }}>📅 Calendar</button>
                <button className={meetingSubView === 'history' ? 'btn-primary' : 'btn-sm'} onClick={() => setMeetingSubView('history')} style={{ fontSize: 11 }}> History</button>
                <button className={meetingSubView === 'actions' ? 'btn-primary' : 'btn-sm'} onClick={() => setMeetingSubView('actions')} style={{ fontSize: 11 }}> Action Items</button>
                <button className="btn-sm" style={{ fontSize: 11, borderColor: '#1A6B4A', color: '#1A6B4A' }} onClick={() => {
                  const completed = meetings.filter(m => ['Completed','Minutes Pending','Submitted','Closed'].includes(m.status));
                  const upcoming = meetings.filter(m => ['Scheduled','Confirmed','In Progress'].includes(m.status));
                  const cancelled = meetings.filter(m => m.status === 'Cancelled');
                  const relatedActions = actionItems;
                  printContent('Meetings Report', `
                    <div class="meta">
                      <span>Total: ${meetings.length}</span>
                      <span>Upcoming: ${upcoming.length}</span>
                      <span>Completed: ${completed.length}</span>
                      <span>Cancelled: ${cancelled.length}</span>
                      <span>Action Items: ${relatedActions.length}</span>
                    </div>
                    <div class="section"><h3>Upcoming Meetings (${upcoming.length})</h3>
                      <table><thead><tr><th>Title</th><th>Date</th><th>Time</th><th>Type</th><th>Priority</th><th>Status</th><th>Organizer</th><th>Department</th></tr></thead>
                      <tbody>${upcoming.map(m => `<tr><td>${m.title}</td><td>${m.date}</td><td>${m.time.slice(0,5)}</td><td>${m.meetingType || 'Internal'}</td><td><span class="badge badge-${(m.priority || 'Medium') === 'Urgent' ? 'red' : (m.priority || 'Medium') === 'High' ? 'gold' : 'blue'}">${m.priority || 'Medium'}</span></td><td><span class="badge badge-${m.status === 'Completed' ? 'green' : m.status === 'Cancelled' ? 'red' : 'gold'}">${m.status}</span></td><td>${m.organizer || '—'}</td><td>${m.department || 'Administration'}</td></tr>`).join('')}</tbody></table>
                    </div>
                    <div class="section"><h3>Completed Meetings (${completed.length})</h3>
                      <table><thead><tr><th>Title</th><th>Date</th><th>Priority</th><th>Status</th><th>Organizer</th><th>Participants</th><th>Attendance</th></tr></thead>
                      <tbody>${completed.map(m => `<tr><td>${m.title}</td><td>${m.date}</td><td><span class="badge badge-${(m.priority || 'Medium') === 'Urgent' ? 'red' : (m.priority || 'Medium') === 'High' ? 'gold' : 'blue'}">${m.priority || 'Medium'}</span></td><td><span class="badge badge-green">${m.status}</span></td><td>${m.organizer || '—'}</td><td>${m.participants.join(', ')}</td><td>${m.attendance.length}/${m.participants.length}</td></tr>`).join('')}</tbody></table>
                    </div>
                    ${cancelled.length ? `<div class="section"><h3>Cancelled Meetings (${cancelled.length})</h3>
                      <table><thead><tr><th>Title</th><th>Date</th><th>Organizer</th></tr></thead>
                      <tbody>${cancelled.map(m => `<tr><td>${m.title}</td><td>${m.date}</td><td>${m.organizer || '—'}</td></tr>`).join('')}</tbody></table>
                    </div>` : ''}
                    ${relatedActions.length ? `<div class="section"><h3>Action Items (${relatedActions.length})</h3>
                      <table><thead><tr><th>Description</th><th>Assignee</th><th>Due Date</th><th>Priority</th><th>Status</th></tr></thead>
                      <tbody>${relatedActions.map(a => `<tr><td>${a.description}</td><td>${a.assignee}</td><td>${a.dueDate}</td><td><span class="badge badge-${a.priority === 'Urgent' ? 'red' : a.priority === 'High' ? 'gold' : 'blue'}">${a.priority}</span></td><td>${a.status}</td></tr>`).join('')}</tbody></table>
                    </div>` : ''}
                  `);
                }}>📊 Report</button>
              </div>
              {meetingSubView === 'calendar' ? (
                <MiniMeetings meetings={meetings} isAdmin={isAdmin} statusFlow={statusFlow} onStatusChange={handleStatusChange} onSaveMinutes={handleSaveMinutes} onEdit={(id) => { setEditingId(id); setShowForm('meeting'); }} onAdd={() => { setEditingId(null); setShowForm('meeting'); }} />
              ) : meetingSubView === 'history' ? (
                <MeetingHistory meetings={meetings} />
              ) : (
                <ActionItemsView actionItems={actionItems} setActionItems={setActionItems} meetings={meetings} isAdmin={isAdmin} />
              )}
            </>
          )}

          {/* DOCUMENTS */}
          {view === 'documents' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Documents ({docs.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    if (!docs.length) return;
                    printContent('Document Inventory', `
                      <table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Category</th><th>Uploaded By</th><th>Date</th><th>Status</th></tr></thead>
                      <tbody>${docs.map(d => `<tr><td>${d.name}</td><td>${d.type}</td><td>${(d.size / 1024).toFixed(0)} KB</td><td>${d.category}</td><td>${d.uploadedBy}</td><td>${d.uploadDate}</td><td><span class="badge badge-${d.status === 'Approved' ? 'green' : 'gray'}">${d.status}</span></td></tr>`).join('')}</tbody></table>
                    `);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('document'); }}>+ Upload</button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {docs.map(d => (
                  <div key={d.id} className="card-sm" style={{ cursor: 'pointer' }}>
                    <div style={{ fontSize: 32, marginBottom: 6 }}>
                      {d.type === 'PDF' ? '' : d.type === 'DOCX' ? '' : d.type === 'XLSX' ? '' : ''}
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
                        `)}></button>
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
                <div className="section-label" style={{ margin: 0 }}> FAC Files ({docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC')).length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn-sm" onClick={() => {
                    const fac = docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC'));
                    if (!fac.length) return;
                    printContent('FAC Files', `<table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Category</th><th>Uploaded By</th><th>Date</th></tr></thead>
                      <tbody>${fac.map(d => `<tr><td>${d.name}</td><td>${d.type}</td><td>${(d.size / 1024).toFixed(0)} KB</td><td>${d.category}</td><td>${d.uploadedBy}</td><td>${d.uploadDate}</td></tr>`).join('')}</tbody></table>`);
                  }}></button>
                  <button className="btn-primary" onClick={() => { setEditingId(null); setShowForm('document'); }}>+ Upload FAC File</button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
                {(docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC')).concat(
                  docs.length === 0 ? [] : docs.slice(0, 2).map(d => ({ ...d, id: `FAC-${d.id}`, category: 'FAC', name: `FAC_${d.name}` }))
                )).filter((d, i, a) => a.findIndex(x => x.id === d.id) === i).map(d => (
                  <div key={d.id} className="card-sm" style={{ cursor: 'pointer', borderTop: '3px solid #8B4513' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                      <span style={{ fontSize: 28 }}></span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</div>
                        <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{d.type} · {(d.size / 1024).toFixed(0)} KB</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)', marginBottom: 4 }}> {d.category} · By {d.uploadedBy} · {d.uploadDate}</div>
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
                        `)}></button>
                      <button className="btn-sm" style={{ fontSize: 9, padding: '2px 8px', marginLeft: 4 }}></button>
                    </div>
                  </div>
                ))}
                {docs.filter(d => d.category === 'FAC' || d.name.startsWith('FAC')).length === 0 && (
                  <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 40, fontSize: 13, color: 'var(--muted)' }}>
                     No FAC files yet. Upload the first one!
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SEARCH & REPORTS */}
          {view === 'reports' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {[
                { icon: '', title: 'Correspondence Log', desc: 'Complete log of all outgoing and incoming letters with status and dates.', color: '#005172' },
                { icon: '', title: 'Approval Summary Report', desc: 'Summary of all approvals, rejections, and pending actions.', color: '#EA580C' },
                { icon: '', title: 'Meetings Overview', desc: 'All scheduled, completed, and cancelled meetings with attendance.', color: '#1A6B4A' },
                { icon: '', title: 'Document Inventory', desc: 'Full document inventory with categories, tags, and status.', color: '#6E6A28' },
                { icon: '', title: 'Department Performance', desc: 'Administration department KPIs and task completion rates.', color: '#4B471A' },
                { icon: '', title: 'Export All Reports', desc: 'Download comprehensive reports in PDF or Excel format.', color: '#A85622' },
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

          {view === 'calendar' && (
            <CalendarView moduleName="Administration" lsKey="admin_calendar" initialEvents={meetings.map(m => ({
              id: m.id, date: m.date, title: m.title, type: 'Meeting',
              description: `${m.time} · ${m.location} · ${m.organizer}`,
            }))} eventTypes={[
              { type: 'Meeting', color: '#005172', icon: '' },
              { type: 'Approval', color: '#EA580C', icon: '' },
              { type: 'Letter', color: '#1A6B4A', icon: '' },
              { type: 'Document', color: '#6E6A28', icon: '' },
              { type: 'Task', color: '#A85622', icon: '' },
            ]} />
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

/* ── Letter List (Table RTL) ── */
function LetterList({ letters, isManager, onApprove, onReject, onReturn, onMarkSent, onEdit }: {
  letters: AdminLetter[]; isManager: boolean; onApprove: (id: string) => void; onReject: (id: string) => void;
  onReturn: (id: string) => void; onMarkSent: (id: string) => void; onEdit: (id: string) => void;
}) {
  const [detailLetter, setDetailLetter] = useState<AdminLetter | null>(null);
  if (letters.length === 0) return <div className="placeholder"><div className="ph-title">No letters found</div></div>;
  const th: React.CSSProperties = { padding: '8px 10px', textAlign: 'right', fontWeight: 600, fontSize: 11 };
  const tc: React.CSSProperties = { padding: '8px 10px', textAlign: 'right', verticalAlign: 'top' };
  return (
    <>
      <div dir="rtl">
        <div style={{ overflowX: 'auto', borderRadius: 8, border: '1px solid var(--border)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: '#005172', color: '#fff' }}>
              <th style={th}>#</th>
              <th style={th}>الموضوع</th>
              <th style={{ ...th, textAlign: 'center' }}>مرفق</th>
              <th style={th}>الجهة</th>
              <th style={th}>رقم المرجع</th>
              <th style={th}>التاريخ</th>
              <th style={{ ...th, textAlign: 'center' }}>الأولوية</th>
              <th style={{ ...th, textAlign: 'center' }}>الحالة</th>
              <th style={{ ...th, textAlign: 'center' }}>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {letters.map((l, idx) => (
              <tr key={l.id} onClick={() => setDetailLetter(l)} style={{ cursor: 'pointer', borderBottom: '1px solid var(--border)', background: idx % 2 === 0 ? 'var(--card)' : 'var(--row-hover)' }}>
                <td style={{ ...tc, color: 'var(--muted)', fontSize: 11 }}>{idx + 1}</td>
                <td style={{ ...tc, fontWeight: 600, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.subject}</td>
                <td style={{ ...tc, textAlign: 'center' }}>
                  {l.attachments.length > 0 ? <span style={{ fontSize: 14, cursor: 'default' }} title={l.attachments.map(a => a.name).join(', ')}>📎</span> : '—'}
                </td>
                <td style={tc}>{l.direction === 'Outgoing' ? l.createdByName : (l.senderName || '—')}</td>
                <td style={{ ...tc, color: 'var(--text-sub)', fontSize: 11 }}>{l.referenceNo || '—'}</td>
                <td style={{ ...tc, color: 'var(--text-sub)', fontSize: 11, whiteSpace: 'nowrap' }}>{l.date}</td>
                <td style={{ ...tc, textAlign: 'center' }}>
                  <span className="badge" style={{ background: priorityColor(l.priority), color: '#fff', fontSize: 9 }}>{l.priority}</span>
                </td>
                <td style={{ ...tc, textAlign: 'center' }}>{statusBadge(l.status)}</td>
                <td style={{ ...tc, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                  <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                    <button className="btn-sm" style={{ fontSize: 9, padding: '3px 7px' }} onClick={() => onEdit(l.id)} title="تعديل"></button>
                    <button className="btn-sm" style={{ fontSize: 9, padding: '3px 7px' }} onClick={() => printContent(`Letter: ${l.subject}`, `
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
                      ${l.attachments.length ? `<div class="section"><h3>Attachments (${l.attachments.length})</h3><p style="font-size:12px">${l.attachments.map(a => ' ' + a.name).join('<br>')}</p></div>` : ''}
                      ${l.comments.length ? `<div class="section"><h3>Comments (${l.comments.length})</h3>${l.comments.map(c => `<p style="font-size:12px;margin-bottom:4px"><strong>${c.userName}</strong>: ${c.text} <span style="color:#888">${c.date}</span></p>`).join('')}</div>` : ''}
                    `)} title="طباعة"></button>
                    {l.status === 'Approved' && !l.sentDate && (
                      <button className="btn-sm" style={{ fontSize: 9, padding: '3px 7px', borderColor: '#1A6B4A', color: '#1A6B4A' }} onClick={() => onMarkSent(l.id)} title="تعيين مرسل"></button>
                    )}
                    {isManager && l.status === 'Pending Manager Approval' && (
                      <>
                        <button className="btn-sm" style={{ fontSize: 9, padding: '3px 7px', borderColor: '#1A6B4A', color: '#1A6B4A' }} onClick={() => onApprove(l.id)} title="اعتماد"></button>
                        <button className="btn-sm" style={{ fontSize: 9, padding: '3px 7px', borderColor: '#B83030', color: '#B83030' }} onClick={() => onReject(l.id)} title="رفض"></button>
                        <button className="btn-sm" style={{ fontSize: 9, padding: '3px 7px', borderColor: '#EA580C', color: '#EA580C' }} onClick={() => onReturn(l.id)} title="إعادة"></button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            </tbody>
              </table>
          </div>
      </div>

      {detailLetter && (
        <div className="modal-overlay" onClick={() => setDetailLetter(null)}>
          <div className="form-window" style={{ width: 560 }} onClick={e => e.stopPropagation()} dir="rtl">
            <div className="form-head">
              <div className="form-title">تفاصيل الخطاب — {detailLetter.letterNo}</div>
              <button className="form-close" onClick={() => setDetailLetter(null)}></button>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>رقم الخطاب</span><span style={{ fontSize: 13 }}>{detailLetter.letterNo}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>التاريخ</span><span style={{ fontSize: 13 }}>{detailLetter.date}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>النوع</span><span style={{ fontSize: 13 }}>{detailLetter.type} · {detailLetter.direction}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>رقم المرجع</span><span style={{ fontSize: 13 }}>{detailLetter.referenceNo || '—'}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>الأولوية</span><span>{statusBadge(detailLetter.priority)}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>الحالة</span><span>{statusBadge(detailLetter.status)}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>من</span><span style={{ fontSize: 13 }}>{detailLetter.direction === 'Outgoing' ? detailLetter.createdByName : (detailLetter.senderName || '—')}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>الجهة</span><span style={{ fontSize: 13 }}>{detailLetter.senderDept || '—'}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>إلى</span><span style={{ fontSize: 13 }}>{detailLetter.recipient}</span></div>
                {detailLetter.assignTo && <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>مسند إلى</span><span style={{ fontSize: 13 }}>{detailLetter.assignTo}</span></div>}
                {detailLetter.approvedBy && <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>اعتمد من</span><span style={{ fontSize: 13 }}>{detailLetter.approvedBy} في {detailLetter.approvalDate}</span></div>}
                {detailLetter.sentDate && <div><span style={{ fontWeight: 600, fontSize: 11, color: 'var(--text-sub)', display: 'block' }}>تاريخ الإرسال</span><span style={{ fontSize: 13 }}>{detailLetter.sentDate}</span></div>}

              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 12, paddingBottom: 8, borderBottom: '2px solid #005172', color: '#005172' }}>{detailLetter.subject}</div>

              {detailLetter.description && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>الوصف</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)', whiteSpace: 'pre-line', lineHeight: 1.5, padding: '10px 12px', background: 'var(--row-hover)', borderRadius: 6 }}>{detailLetter.description}</div>
                </div>
              )}

              {detailLetter.attachments.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>المرفقات ({detailLetter.attachments.length})</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {detailLetter.attachments.map((a, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 12px', background: 'var(--row-hover)', borderRadius: 6, border: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontSize: 16 }}>📄</span>
                          <span style={{ fontSize: 12, color: 'var(--text-main)' }}>{a.name}</span>
                        </div>
                        {a.url && (
                          <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn-sm" style={{ textDecoration: 'none', fontSize: 10, padding: '4px 10px', background: '#005172', color: '#fff', borderRadius: 4 }}>فتح</a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {detailLetter.comments.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>التعليقات ({detailLetter.comments.length})</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {detailLetter.comments.map(c => (
                      <div key={c.id} style={{ fontSize: 11, color: 'var(--text-sub)', padding: '6px 10px', background: 'var(--row-hover)', borderRadius: 6 }}>
                        <strong>{c.userName}</strong>: {c.text} <span style={{ color: 'var(--muted)', fontSize: 10 }}>{c.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Letter Form ── */
function LetterForm({ editLetter, onSave, onClose }: { editLetter?: AdminLetter | null; onSave: (l: AdminLetter) => void; onClose: () => void }) {
  const [subject, setSubject] = useState(editLetter?.subject || '');
  const [recipient, setRecipient] = useState(editLetter?.recipient || '');
  const [type, setType] = useState<'Internal' | 'External'>(editLetter?.type || 'Internal');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editLetter?.priority || 'Medium');
  const [desc, setDesc] = useState(editLetter?.description || '');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent, saveAsDraft = false) => {
    e.preventDefault();
    if (!subject || !recipient) return;
    onSave({
      id: editLetter?.id || '', letterNo: editLetter?.letterNo || generateLetterNo('Outgoing'),
      date: today(), subject, type, recipient, description: desc, priority,
      status: saveAsDraft ? 'Draft' : 'Pending Manager Approval',
      createdBy: '', createdByName: '', attachments: [...files, ...filesB, ...filesC], comments: [],
      direction: 'Outgoing', dueDate: '',
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editLetter ? ' Edit Letter' : ' New Outgoing Letter'}</div><button className="form-close" onClick={onClose}></button></div>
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
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#A85622"/>
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#A85622"/>
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#A85622"/>
          <div className="form-actions">
            <button type="button" className="btn-cancel" onClick={onClose}>Cancel</button>
            <button type="button" className="btn-sm" style={{ borderColor: '#6B7280' }} onClick={(e) => handleSubmit(e, true)}> Save as Draft</button>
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
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject || !senderName) return;
    onSave({
      id: editLetter?.id || '', letterNo: editLetter?.letterNo || generateLetterNo('Incoming'),
      date: today(), subject, type: 'External', recipient: 'Fujairah Adventures Centre',
      description: desc, priority, status: 'Pending Manager Approval',
      createdBy: 'system', createdByName: 'System', attachments: [...files, ...filesB, ...filesC], comments: [],
      direction: 'Incoming', senderName, assignTo, referenceNo: refNo,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editLetter ? ' Edit' : ' Receive Incoming Letter'}</div><button className="form-close" onClick={onClose}></button></div>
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
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#A85622"/>
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#A85622"/>
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#A85622"/>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Receive Letter</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Meeting Form (Enhanced) ── */
function MeetingForm({ editMeeting, onSave, onClose }: { editMeeting?: AdminMeeting | null; onSave: (m: AdminMeeting) => void; onClose: () => void }) {
  const [title, setTitle] = useState(editMeeting?.title || '');
  const [date, setDate] = useState(editMeeting?.date || today());
  const [time, setTime] = useState(editMeeting?.time || '10:00');
  const [location, setLocation] = useState(editMeeting?.location || '');
  const [onlineLink, setOnlineLink] = useState(editMeeting?.onlineLink || '');
  const [meetingType, setMeetingType] = useState<'Internal' | 'External' | 'Online'>(editMeeting?.meetingType || 'Internal');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>(editMeeting?.priority || 'Medium');
  const [department, setDepartment] = useState(editMeeting?.department || 'Administration');
  const [agenda, setAgenda] = useState(editMeeting?.agenda || '');
  const [description, setDescription] = useState(editMeeting?.notes || '');
  const [participants, setParticipants] = useState(editMeeting?.participants.join(', ') || '');
  const [reminderEnabled, setReminderEnabled] = useState(editMeeting?.reminderEnabled ?? true);
  const [reminderMinutes, setReminderMinutes] = useState(editMeeting?.reminderMinutesBefore || 15);
  const [recurrence, setRecurrence] = useState<'None' | 'Daily' | 'Weekly' | 'Biweekly' | 'Monthly'>(editMeeting?.recurrence || 'None');
  const [recurrenceEnd, setRecurrenceEnd] = useState(editMeeting?.recurrenceEndDate || '');
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !date || !time) return;
    const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
    onSave({
      id: editMeeting?.id || '',
      title, date, time, location, onlineLink, meetingType, priority, department,
      organizer: editMeeting?.organizer || '',
      participants: participants.split(',').map(p => p.trim()).filter(Boolean),
      agenda,
      notes: description,
      attachments: [...files, ...filesB, ...filesC],
      status: editMeeting?.status || 'Scheduled',
      attendance: editMeeting?.attendance || [],
      reminderSent: editMeeting?.reminderSent || false,
      reminderEnabled,
      reminderMinutesBefore: reminderMinutes,
      recurrence,
      recurrenceEndDate: recurrence || 'None',
      createdBy: editMeeting?.createdBy || '',
      createdAt: editMeeting?.createdAt || now,
      history: editMeeting?.history || [{ action: 'Created', user: '', date: now }],
    } as AdminMeeting);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 560 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editMeeting ? ' Edit Meeting' : ' Schedule Meeting'}</div><button className="form-close" onClick={onClose}></button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Title *</label><input className="form-input" value={title} onChange={e => setTitle(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
            <div className="form-group"><label className="form-label">Time *</label><input className="form-input" type="time" value={time} onChange={e => setTime(e.target.value)} required /></div>
          </div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Meeting Type</label>
              <select className="form-select" value={meetingType} onChange={e => setMeetingType(e.target.value as any)}>
                <option value="Internal">Internal</option><option value="External">External</option><option value="Online">Online</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Priority</label>
              <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}>
                <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
              </select>
            </div>
          </div>
          {meetingType === 'Online' ? (
            <div className="form-group"><label className="form-label">Online Meeting Link</label><input className="form-input" value={onlineLink} onChange={e => setOnlineLink(e.target.value)} placeholder="https://teams.microsoft.com/..." /></div>
          ) : (
            <div className="form-group"><label className="form-label">Location</label><input className="form-input" value={location} onChange={e => setLocation(e.target.value)} placeholder="Room / Hall" /></div>
          )}
          <div className="form-row">
            <div className="form-group"><label className="form-label">Department</label>
              <select className="form-select" value={department} onChange={e => setDepartment(e.target.value)}>
                {ORG_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Participants (comma-separated)</label><input className="form-input" value={participants} onChange={e => setParticipants(e.target.value)} placeholder="Name1, Name2" /></div>
          </div>
          <div className="form-group"><label className="form-label">Agenda</label><textarea className="form-input" value={agenda} onChange={e => setAgenda(e.target.value)} rows={3} /></div>
          <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" rows={2} value={description} onChange={e => setDescription(e.target.value)} /></div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Recurrence</label>
              <select className="form-select" value={recurrence} onChange={e => setRecurrence(e.target.value as any)}>
                <option value="None">None</option><option value="Daily">Daily</option><option value="Weekly">Weekly</option><option value="Biweekly">Bi-weekly</option><option value="Monthly">Monthly</option>
              </select>
            </div>
            {recurrence !== 'None' && (
              <div className="form-group"><label className="form-label">End Date</label><input className="form-input" type="date" value={recurrenceEnd} onChange={e => setRecurrenceEnd(e.target.value)} /></div>
            )}
          </div>
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">
                <input type="checkbox" checked={reminderEnabled} onChange={e => setReminderEnabled(e.target.checked)} style={{ marginRight: 6 }} />
                Send Reminder
              </label>
            </div>
            {reminderEnabled && (
              <div className="form-group"><label className="form-label">Reminder Before</label>
                <select className="form-select" value={reminderMinutes} onChange={e => setReminderMinutes(Number(e.target.value))}>
                  <option value={5}>5 min</option><option value={15}>15 min</option><option value={30}>30 min</option><option value={60}>1 hour</option><option value={1440}>1 day</option>
                </select>
              </div>
            )}
          </div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#A85622"/>
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#A85622"/>
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#A85622"/>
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
  const [files, setFiles] = useState<Attachment[]>([]);
  const [filesB, setFilesB] = useState<Attachment[]>([]);
  const [filesC, setFilesC] = useState<Attachment[]>([]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name) return;
    const allFiles = [...files, ...filesB, ...filesC];
    const f = allFiles[0];
    onSave({
      id: editDoc?.id || '', name: f?.name || name, type: f?.type || name.split('.').pop()?.toUpperCase() || 'PDF',
      category, uploadedBy: '', uploadDate: today(), size: f?.size || 0,
      status: 'Draft', description: desc, tags: [],
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 440 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Upload Document</div><button className="form-close" onClick={onClose}></button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">File Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Report_2026.pdf" /></div>
          <div className="form-group"><label className="form-label">Category</label><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="Policies">Policies</option><option value="Quality">Quality</option><option value="Finance">Finance</option><option value="Legal">Legal</option><option value="Templates">Templates</option><option value="Administration">Administration</option></select></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={2} /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#A85622"/>
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#A85622"/>
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#A85622"/>
          <div className="form-actions"><button type="button" className="btn-cancel" onClick={onClose}>Cancel</button><button type="submit" className="btn-submit">Upload</button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Mini Meetings ── */
function MiniMeetings({ meetings, isAdmin, statusFlow, onStatusChange, onSaveMinutes, onEdit, onAdd }: {
  meetings: AdminMeeting[]; isAdmin: boolean; statusFlow: Record<string, string[]>;
  onStatusChange: (id: string, s: string) => void; onSaveMinutes: (id: string, minutes: string, attachments: AdminAttachment[]) => void;
  onEdit: (id: string) => void; onAdd: () => void;
}) {
  const today = new Date();
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');
  const [detailMeeting, setDetailMeeting] = useState<AdminMeeting | null>(null);
  const [minutesEdit, setMinutesEdit] = useState<AdminMeeting | null>(null);
  const [minutesText, setMinutesText] = useState('');
  const [files, setFiles] = useState<Attachment[]>([]);

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const getStatusColor = (s: string) => ({ Scheduled: '#005172', Confirmed: '#0D9488', 'In Progress': '#EA580C', Completed: '#1A6B4A', 'Minutes Pending': '#D4A017', Submitted: '#7C3AED', Closed: '#6B7280', Cancelled: '#B83030' }[s] || '#888');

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
           {selectedDate || `${monthNames[calMonth]} ${calYear}`}
          {selectedDate && <span style={{ fontWeight: 400, color: 'var(--text-sub)', marginLeft: 4 }}>({selectedMeetings.length})</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 11 }}>
            <option value="">All</option><option value="Scheduled">Scheduled</option><option value="Confirmed">Confirmed</option>
            <option value="In Progress">In Progress</option><option value="Completed">Completed</option>
            <option value="Minutes Pending">Minutes Pending</option><option value="Submitted">Submitted</option>
            <option value="Closed">Closed</option><option value="Cancelled">Cancelled</option>
          </select>
          <button className="btn-sm" onClick={() => { const d = new Date(); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()); setSelectedDate(null); }}>Today</button>
          <button className="btn-sm" onClick={() => printContent('Meetings Calendar', `
            <table><thead><tr><th>Title</th><th>Date</th><th>Time</th><th>Location</th><th>Organizer</th><th>Participants</th><th>Status</th></tr></thead>
            <tbody>${meetings.map(m => `<tr><td>${m.title}</td><td>${m.date}</td><td>${m.time}</td><td>${m.location}</td><td>${m.organizer}</td><td>${m.participants.length}</td><td><span class="badge badge-${m.status === 'Completed' ? 'green' : m.status === 'Cancelled' ? 'red' : m.status === 'In Progress' ? 'gold' : 'blue'}">${m.status}</span></td></tr>`).join('')}</tbody></table>
            <div class="section"><h3>Summary</h3><p style="font-size:13px">Total: ${meetings.length} · Upcoming: ${meetings.filter(m => m.status === 'Scheduled' || m.status === 'In Progress').length} · Completed: ${meetings.filter(m => m.status === 'Completed').length} · Cancelled: ${meetings.filter(m => m.status === 'Cancelled').length}</p></div>
          `)}></button>
          <button className="btn-primary" onClick={onAdd}>+ Schedule</button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        {/* Mini Calendar Grid */}
        <div style={{ flex: '0 0 340px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <button className="btn-sm" onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(calYear - 1); } else setCalMonth(calMonth - 1); }}></button>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{monthNames[calMonth]} {calYear}</span>
            <button className="btn-sm" onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(calYear + 1); } else setCalMonth(calMonth + 1); }}></button>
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
              {selectedDate ? ` ${selectedDate}` : ` ${monthNames[calMonth]}`}
            </div>
            {selectedMeetings.length === 0 ? (
              <div style={{ textAlign:'center', padding:24, fontSize:12, color:'var(--muted)' }}>
                {selectedDate ? 'No meetings on this date' : 'No meetings this month'}
              </div>
            ) : selectedMeetings.map(m => (
              <div key={m.id} onClick={() => setDetailMeeting(m)} style={{ cursor:'pointer', padding:10, borderRadius:8, marginBottom:8, background:'var(--row-hover)', border:'1px solid var(--border)', borderLeft:`3px solid ${getStatusColor(m.status)}` }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:4 }}>
                  <div><span style={{ fontSize:12, fontWeight:700, color:'var(--text-main)' }}>{m.title}</span></div>
                  <div style={{ display:'flex', gap:4, alignItems:'center' }}>
                    {statusBadge(m.status)}
                    {isAdmin && <button className="btn-sm" style={{ fontSize:9, padding:'2px 6px' }} onClick={(e) => { e.stopPropagation(); onEdit(m.id); }}></button>}
                    <button className="btn-sm" style={{ fontSize:9, padding:'2px 6px' }}
                      onClick={(e) => { e.stopPropagation(); printContent(`Meeting: ${m.title}`, `
                        <div class="section"><h3>Meeting Details</h3>
                        <table><tr><td style="width:140px;font-weight:600">Title</td><td>${m.title}</td></tr>
                        <tr><td style="font-weight:600">Date</td><td>${m.date}</td></tr>
                        <tr><td style="font-weight:600">Time</td><td>${m.time}</td></tr>
                        <tr><td style="font-weight:600">Type</td><td>${m.meetingType || 'Internal'}</td></tr>
                        <tr><td style="font-weight:600">Location</td><td>${m.location || (m.onlineLink || '—')}</td></tr>
                        <tr><td style="font-weight:600">Priority</td><td><span class="badge badge-${(m.priority || 'Medium') === 'Urgent' ? 'red' : (m.priority || 'Medium') === 'High' ? 'gold' : 'blue'}">${m.priority || 'Medium'}</span></td></tr>
                        <tr><td style="font-weight:600">Status</td><td><span class="badge badge-${m.status === 'Completed' ? 'green' : m.status === 'Cancelled' ? 'red' : m.status === 'In Progress' || m.status === 'Confirmed' ? 'gold' : 'blue'}">${m.status}</span></td></tr>
                        <tr><td style="font-weight:600">Organizer</td><td>${m.organizer}</td></tr>
                        <tr><td style="font-weight:600">Department</td><td>${m.department || 'Administration'}</td></tr>
                        <tr><td style="font-weight:600">Participants</td><td>${m.participants.join(', ')}</td></tr>
                        <tr><td style="font-weight:600">Attendance</td><td>${m.attendance.length} / ${m.participants.length}</td></tr>
                        <tr><td style="font-weight:600">Reminder</td><td>${m.reminderSent ? 'Sent' : 'Not sent'}</td></tr>
                        <tr><td style="font-weight:600">Recurrence</td><td>${m.recurrence || 'None'}</td></tr></table></div>
                        ${m.agenda ? `<div class="section"><h3>Agenda</h3><p style="font-size:13px;white-space:pre-line">${m.agenda}</p></div>` : ''}
                        ${m.attendance.length ? `<div class="section"><h3>Attendance</h3><p style="font-size:13px">${m.attendance.map(a => typeof a === 'string' ? a : `${a.name} (${a.status})`).join(', ')}</p></div>` : ''}
                      `); }}></button>
                  </div>
                </div>
                <div style={{ fontSize:10, color:'var(--text-sub)', marginBottom:2 }}> {m.date} ·  {m.time.slice(0,5)} ·  {m.meetingType === 'Online' ? (m.onlineLink || m.location) : m.location}</div>
                <div style={{ fontSize:10, color:'var(--text-sub)', marginBottom:2 }}> {m.organizer} ·  {m.participants.length} participants ·  <span className="badge" style={{ background: priorityColor(m.priority || 'Medium'), color: '#fff', fontSize: 8, padding: '1px 6px' }}>{m.priority || 'Medium'}</span></div>
                {m.agenda && <div style={{ fontSize:10, color:'var(--text-sub)', marginTop:4, lineHeight:1.4, whiteSpace:'pre-line' }}> {m.agenda.split('\n').slice(0,3).join(' · ')}</div>}
                <div style={{ fontSize:10, color:'var(--muted)', marginTop:4 }}> {m.attendance.length}/{m.participants.length} attended{m.reminderSent && ' ·  Reminder sent'}{m.recurrence && m.recurrence !== 'None' ? ` ·  Repeats: ${m.recurrence}` : ''}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {detailMeeting && (
        <div className="modal-overlay" onClick={() => setDetailMeeting(null)}>
          <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> Meeting Details</div>
              <button className="form-close" onClick={() => setDetailMeeting(null)}></button>
            </div>
            <div className="form-body">
              <table style={{ width:'100%', borderCollapse:'collapse' }}>
                <tbody>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)', width:130 }}>Title</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.title}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Date</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.date}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Time</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.time || '—'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Type</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.meetingType || 'Internal'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Location</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.meetingType === 'Online' ? (detailMeeting.onlineLink || '—') : (detailMeeting.location || '—')}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Priority</td><td style={{ padding:'6px 10px', fontSize:13 }}><span className="badge" style={{ background: priorityColor(detailMeeting.priority || 'Medium'), color: '#fff', fontSize: 9 }}>{detailMeeting.priority || 'Medium'}</span></td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Organizer</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.organizer || '—'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Status</td><td style={{ padding:'6px 10px' }}>{statusBadge(detailMeeting.status)}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Participants</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.participants.length ? detailMeeting.participants.join(', ') : '—'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Attendance</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.attendance.length ? detailMeeting.attendance.map(a => typeof a === 'string' ? a : `${a.name} (${a.status})`).join(', ') : '—'} ({detailMeeting.attendance.length}/{detailMeeting.participants.length})</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Department</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.department || 'Administration'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Reminder</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.reminderSent ? 'Sent' : 'Not sent'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Recurrence</td><td style={{ padding:'6px 10px', fontSize:13 }}>{detailMeeting.recurrence || 'None'}</td></tr>
                </tbody>
              </table>
              {detailMeeting.agenda && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight:700, fontSize:12, marginBottom:4 }}>Agenda</div>
                  <div style={{ fontSize:12, color:'var(--text-sub)', whiteSpace:'pre-line', lineHeight:1.5, padding:'8px 10px', background:'var(--row-hover)', borderRadius:6 }}>{detailMeeting.agenda}</div>
                </div>
              )}
              {detailMeeting.notes && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight:700, fontSize:12, marginBottom:4 }}>Notes</div>
                  <div style={{ fontSize:12, color:'var(--text-sub)', whiteSpace:'pre-line', lineHeight:1.5, padding:'8px 10px', background:'var(--row-hover)', borderRadius:6 }}>{detailMeeting.notes}</div>
                </div>
              )}
              {['Completed','Minutes Pending','Submitted','Closed'].includes(detailMeeting.status) && (detailMeeting.minutes || detailMeeting.attachments.length > 0) && (
                <div style={{ marginTop: 12, padding: 10, background: '#F8FAFB', borderRadius: 8, border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight:700, fontSize:12, marginBottom:6, color: '#005172' }}> Meeting Minutes</div>
                  {detailMeeting.attachments.length > 0 && (
                    <div style={{ marginBottom: detailMeeting.minutes ? 8 : 0 }}>
                      <div style={{ fontWeight:600, fontSize:11, marginBottom:4, color:'var(--text-sub)' }}>Attachments ({detailMeeting.attachments.length})</div>
                      <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                        {detailMeeting.attachments.map((a, i) => (
                          <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'6px 10px', background:'var(--card)', borderRadius:6, border:'1px solid var(--border)' }}>
                            <span style={{ fontSize:12 }}>{a.name}</span>
                            <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn-sm" style={{ textDecoration:'none', fontSize:10, padding:'4px 10px', background:'#005172', color:'#fff', borderRadius:4 }}>Open</a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {detailMeeting.minutes && (
                    <div>
                      <div style={{ fontWeight:600, fontSize:11, marginBottom:4, color:'var(--text-sub)' }}>Minutes Text</div>
                      <div style={{ fontSize:12, color:'var(--text-main)', whiteSpace:'pre-line', lineHeight:1.5, padding:'8px 10px', background:'var(--card)', borderRadius:6, maxHeight:180, overflow:'auto' }}>{detailMeeting.minutes}</div>
                    </div>
                  )}
                </div>
              )}
              <div className="form-actions" style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" className="btn-submit" style={{ fontSize: 11 }} onClick={() => {
                  setMinutesEdit(detailMeeting);
                  setMinutesText(detailMeeting.minutes || detailMeeting.notes || '');
                  setFiles([]);
                }}>📝 Meeting Minutes</button>
                {isAdmin && (statusFlow[detailMeeting.status] || []).map(nextStatus => (
                  <button key={nextStatus} type="button" className="btn-sm" style={{
                    fontSize: 10, borderColor: nextStatus === 'Cancelled' ? '#B83030' : '#005172',
                    color: nextStatus === 'Cancelled' ? '#B83030' : '#005172',
                  }} onClick={() => { onStatusChange(detailMeeting.id, nextStatus); setDetailMeeting(null); }}>
                    → {nextStatus}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {minutesEdit && (
        <div className="modal-overlay" onClick={() => setMinutesEdit(null)}>
          <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
            <div className="form-head">
              <div className="form-title"> Meeting Minutes — {minutesEdit.title}</div>
              <button className="form-close" onClick={() => setMinutesEdit(null)}></button>
            </div>
            <div className="form-body">
              <table style={{ width:'100%', borderCollapse:'collapse' }}>
                <tbody>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)', width:130 }}>Title</td><td style={{ padding:'6px 10px', fontSize:13 }}>{minutesEdit.title}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Date</td><td style={{ padding:'6px 10px', fontSize:13 }}>{minutesEdit.date}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Time</td><td style={{ padding:'6px 10px', fontSize:13 }}>{minutesEdit.time || '—'}</td></tr>
                </tbody>
              </table>

              {minutesEdit.attachments.length > 0 && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontWeight:700, fontSize:12, marginBottom:4 }}>Attachments ({minutesEdit.attachments.length})</div>
                  <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                    {minutesEdit.attachments.map((a, i) => (
                      <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'6px 10px', background:'var(--row-hover)', borderRadius:6 }}>
                        <span style={{ fontSize:12 }}>{a.name}</span>
                        <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn-sm" style={{ textDecoration:'none', fontSize:10, padding:'4px 10px', background:'#005172', color:'#fff', borderRadius:4 }}>Open</a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="form-group" style={{ marginTop: 10 }}>
                <label className="form-label">Minutes</label>
                <textarea className="form-input" value={minutesText} onChange={e => setMinutesText(e.target.value)} rows={8} placeholder="Write meeting minutes here..." style={{ minHeight: 150 }} />
              </div>

              <FileUpload files={files} setFiles={setFiles} />

              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setMinutesEdit(null)}>Cancel</button>
                <button type="button" className="btn-submit" onClick={() => {
                  if (minutesEdit) {
                    const newAttachments = files.map(f => ({ name: f.name, type: f.type, size: f.size, url: '' }));
                    onSaveMinutes(minutesEdit.id, minutesText, newAttachments);
                    setMinutesEdit(null);
                    setFiles([]);
                  }
                }}>Save Minutes</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ── Meeting History ── */
function MeetingHistory({ meetings }: { meetings: AdminMeeting[] }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [viewDetail, setViewDetail] = useState<AdminMeeting | null>(null);

  const filtered = meetings.filter(m => {
    if (search && !m.title.toLowerCase().includes(search.toLowerCase()) && !m.date.includes(search)) return false;
    if (statusFilter && m.status !== statusFilter) return false;
    if (deptFilter && (m.department || 'Administration') !== deptFilter) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));

  const statusOptions = ['Scheduled', 'Confirmed', 'In Progress', 'Completed', 'Minutes Pending', 'Submitted', 'Closed', 'Cancelled'];

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <input className="form-input" style={{ width: 200, padding: '5px 10px', fontSize: 11 }} placeholder="Search title or date..." value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" style={{ width: 140, padding: '5px 10px', fontSize: 11 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="form-select" style={{ width: 160, padding: '5px 10px', fontSize: 11 }} value={deptFilter} onChange={e => setDeptFilter(e.target.value)}>
          <option value="">All Departments</option>
          {ORG_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <span style={{ fontSize: 11, color: 'var(--text-sub)' }}>{filtered.length} meetings</span>
      </div>

      {filtered.length === 0 ? (
        <div className="placeholder"><div className="ph-title">No meetings found</div></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map(m => (
            <div key={m.id} className="card-sm" style={{ cursor: 'pointer', borderLeft: `3px solid ${({ Scheduled: '#005172', Confirmed: '#0D9488', 'In Progress': '#EA580C', Completed: '#1A6B4A', 'Minutes Pending': '#D4A017', Submitted: '#7C3AED', Closed: '#6B7280', Cancelled: '#B83030' }[m.status] || '#888')}` }}
              onClick={() => setViewDetail(m)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{m.title}</div>
                  <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>{m.date} · {m.time.slice(0,5)} · {m.organizer || '—'} · {m.department || 'Administration'}</div>
                </div>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {statusBadge(m.status)}
                  <span className="badge" style={{ background: priorityColor(m.priority || 'Medium'), color: '#fff', fontSize: 8 }}>{m.priority || 'Medium'}</span>
                </div>
              </div>
              {m.history && m.history.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 10, color: 'var(--muted)' }}>
                  Last: {m.history[m.history.length - 1].action} — {m.history[m.history.length - 1].date}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {viewDetail && (
        <div className="modal-overlay" onClick={() => setViewDetail(null)}>
          <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">{viewDetail.title}</div><button className="form-close" onClick={() => setViewDetail(null)}></button></div>
            <div className="form-body">
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 11, color: 'var(--text-sub)', width: 120 }}>Date</td><td style={{ padding: '4px 8px', fontSize: 12 }}>{viewDetail.date}</td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 11, color: 'var(--text-sub)' }}>Time</td><td style={{ padding: '4px 8px', fontSize: 12 }}>{viewDetail.time || '—'}</td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 11, color: 'var(--text-sub)' }}>Status</td><td style={{ padding: '4px 8px' }}>{statusBadge(viewDetail.status)}</td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 11, color: 'var(--text-sub)' }}>Priority</td><td style={{ padding: '4px 8px' }}><span className="badge" style={{ background: priorityColor(viewDetail.priority || 'Medium'), color: '#fff', fontSize: 9 }}>{viewDetail.priority || 'Medium'}</span></td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 11, color: 'var(--text-sub)' }}>Organizer</td><td style={{ padding: '4px 8px', fontSize: 12 }}>{viewDetail.organizer || '—'}</td></tr>
                </tbody>
              </table>
              {viewDetail.history && viewDetail.history.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>History</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflow: 'auto' }}>
                    {viewDetail.history.map((h, i) => (
                      <div key={i} style={{ fontSize: 11, color: 'var(--text-sub)', padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 4 }}>
                        <span style={{ fontWeight: 600 }}>{h.action}</span> — {h.user} <span style={{ color: 'var(--muted)', fontSize: 10 }}>{h.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="form-actions">
                <button className="btn-cancel" onClick={() => setViewDetail(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Action Items View ── */
function ActionItemsView({ actionItems, setActionItems, meetings, isAdmin }: {
  actionItems: AdminActionItem[]; setActionItems: React.Dispatch<React.SetStateAction<AdminActionItem[]>>;
  meetings: AdminMeeting[]; isAdmin: boolean;
}) {
  const [filter, setFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [desc, setDesc] = useState('');
  const [assignee, setAssignee] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');
  const [meetingId, setMeetingId] = useState('');
  const [notes, setNotes] = useState('');

  const filteredItems = actionItems
    .filter(a => !filter || a.status === filter)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const openNew = () => {
    setEditId(null); setDesc(''); setAssignee(''); setDueDate(''); setPriority('Medium');
    setMeetingId(''); setNotes(''); setShowForm(true);
  };

  const openEdit = (a: AdminActionItem) => {
    setEditId(a.id); setDesc(a.description); setAssignee(a.assignee); setDueDate(a.dueDate);
    setPriority(a.priority); setMeetingId(a.meetingId); setNotes(a.notes || ''); setShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc || !assignee || !dueDate) return;
    if (editId) {
      setActionItems(prev => prev.map(a => a.id === editId ? { ...a, description: desc, assignee, dueDate, priority, meetingId, notes } : a));
    } else {
      setActionItems(prev => [{
        id: `AI-${String(prev.length + 1).padStart(3, '0')}`,
        meetingId, description: desc, assignee, dueDate, priority, status: 'Pending', notes,
      }, ...prev]);
    }
    setShowForm(false); setEditId(null);
  };

  const markComplete = (id: string) => {
    const now = new Date().toISOString().slice(0, 10);
    setActionItems(prev => prev.map(a => a.id === id ? {
      ...a, status: 'Completed' as const, completedAt: now,
    } : a));
  };

  const markInProgress = (id: string) => {
    setActionItems(prev => prev.map(a => a.id === id ? { ...a, status: 'In Progress' as const } : a));
  };

  const overdueItems = filteredItems.filter(a => a.dueDate < today() && a.status !== 'Completed');
  const pendingItems = filteredItems.filter(a => a.status === 'Pending');
  const inProgressItems = filteredItems.filter(a => a.status === 'In Progress');
  const completedItems = filteredItems.filter(a => a.status === 'Completed');

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div className="section-label" style={{ margin: 0 }}>Action Items ({actionItems.length})</div>
          {overdueItems.length > 0 && <span style={{ fontSize: 11, color: '#B83030', fontWeight: 600 }}> {overdueItems.length} overdue</span>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select className="form-select" style={{ width: 120, padding: '5px 10px', fontSize: 11 }} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All</option><option value="Pending">Pending</option><option value="In Progress">In Progress</option>
            <option value="Completed">Completed</option><option value="Overdue">Overdue</option>
          </select>
          {isAdmin && <button className="btn-primary" onClick={openNew}>+ New Item</button>}
        </div>
      </div>

      {/* Stats cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 16 }}>
        <div className="stat-tile" style={{ borderTop: '3px solid #D4A017' }}>
          <div className="stat-val" style={{ color: '#D4A017' }}>{pendingItems.length}</div>
          <div className="stat-lbl">Pending</div>
        </div>
        <div className="stat-tile" style={{ borderTop: '3px solid #005172' }}>
          <div className="stat-val" style={{ color: '#005172' }}>{inProgressItems.length}</div>
          <div className="stat-lbl">In Progress</div>
        </div>
        <div className="stat-tile" style={{ borderTop: '3px solid #1A6B4A' }}>
          <div className="stat-val" style={{ color: '#1A6B4A' }}>{completedItems.length}</div>
          <div className="stat-lbl">Completed</div>
        </div>
        <div className="stat-tile" style={{ borderTop: '3px solid #B83030' }}>
          <div className="stat-val" style={{ color: '#B83030' }}>{overdueItems.length}</div>
          <div className="stat-lbl">Overdue</div>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="placeholder"><div className="ph-title">No action items</div></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filteredItems.map(a => {
            const meeting = meetings.find(m => m.id === a.meetingId);
            const isOverdue = a.dueDate < today() && a.status !== 'Completed';
            return (
              <div key={a.id} className="card-sm" style={{
                borderLeft: `3px solid ${isOverdue ? '#B83030' : ({ Low: '#6B7280', Medium: '#D4A017', High: '#EA580C', Urgent: '#B83030' }[a.priority] || '#888')}`,
                opacity: a.status === 'Completed' ? 0.6 : 1,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{a.description}</div>
                    <div style={{ fontSize: 10, color: 'var(--text-sub)' }}>
                      Assigned to: {a.assignee} · Due: {a.dueDate}
                      {isOverdue && <span style={{ color: '#B83030', fontWeight: 600 }}> (OVERDUE)</span>}
                    </div>
                    {meeting && <div style={{ fontSize: 10, color: 'var(--muted)' }}>From: {meeting.title}</div>}
                    {a.notes && <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{a.notes}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0, marginLeft: 8 }}>
                    <span className="badge" style={{ background: priorityColor(a.priority), color: '#fff', fontSize: 8 }}>{a.priority}</span>
                    {statusBadge(a.status)}
                    {isAdmin && a.status !== 'Completed' && (
                      <>
                        <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px' }} onClick={() => openEdit(a)}></button>
                        {a.status === 'Pending' && <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', borderColor: '#005172', color: '#005172' }} onClick={() => markInProgress(a.id)}>Start</button>}
                        <button className="btn-sm" style={{ fontSize: 9, padding: '2px 6px', borderColor: '#1A6B4A', color: '#1A6B4A' }} onClick={() => markComplete(a.id)}>Done</button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showForm && (
        <div className="modal-overlay" onClick={() => setShowForm(false)}>
          <div className="form-window" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">{editId ? 'Edit Action Item' : 'New Action Item'}</div><button className="form-close" onClick={() => setShowForm(false)}></button></div>
            <form className="form-body" onSubmit={handleSave}>
              <div className="form-group"><label className="form-label">Description *</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} required rows={2} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Assignee *</label><input className="form-input" value={assignee} onChange={e => setAssignee(e.target.value)} required placeholder="Person name" /></div>
                <div className="form-group"><label className="form-label">Due Date *</label><input className="form-input" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} required /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Priority</label>
                  <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as any)}>
                    <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Urgent">Urgent</option>
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Related Meeting</label>
                  <select className="form-select" value={meetingId} onChange={e => setMeetingId(e.target.value)}>
                    <option value="">None</option>
                    {meetings.map(m => <option key={m.id} value={m.id}>{m.title} ({m.date})</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" value={notes} onChange={e => setNotes(e.target.value)} rows={2} /></div>
              <div className="form-actions"><button type="button" className="btn-cancel" onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="btn-submit">{editId ? 'Update' : 'Create'} Item</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
