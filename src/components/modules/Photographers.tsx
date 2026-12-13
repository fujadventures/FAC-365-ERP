'use client';

import EnterpriseDashboard from '@/components/ui/EnterpriseDashboard';
import { CalendarDays, FileText } from 'lucide-react';
import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import { ProgressBar } from '@/components/ui/Progress';
import { loadData, saveData, uid, today, num } from '@/data/marketing-data';
import CalendarView from '@/components/ui/CalendarView';
import type { CalEventType } from '@/components/ui/CalendarView';
import { DashboardMetric, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";
import PageActionBar, { ActionSearch } from '@/components/ui/PageActionBar';
import { financeReport, useFinanceReport } from '@/components/reports/FinanceReportDownloads';
import { filterByQuery } from '@/lib/search-filter';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';

const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const fmtSize = (b: number) => b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

type Tab = 'dashboard' | 'assignments' | 'team' | 'media' | 'reports' | 'calendar';

const VIEWS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' }, { id: 'assignments', label: 'Assignments' },
  { id: 'team', label: 'Team' }, { id: 'media', label: 'Media' },
  { id: 'reports', label: 'Reports' },
  { id: 'calendar', label: 'Calendar' },
];

/* Views grouped under one sidebar entry become tabs above the content. */
const SUB_TABS: Partial<Record<Tab, { id: Tab; label: string }[]>> = {
  reports: [
    { id: 'reports', label: 'Reports' },
    { id: 'calendar', label: 'Calendar' },
  ],
};
const VIEW_PARENT: Partial<Record<Tab, Tab>> = { calendar: 'reports' };

interface Attachment { name: string; size: number; type: string; }

interface Assignment {
  id: string; eventName: string; location: string; dateTime: string;
  coverageType: 'Photography' | 'Videography' | 'Drone Coverage' | 'Live Streaming';
  description: string; staffRequired: number; specialInstructions: string;
  status: 'Scheduled' | 'On Site' | 'Editing' | 'Review' | 'Published' | 'Completed';
  assignedTo: string; photos: number; videos: number; droneFootage: number;
  editedFiles: number; tags: string;
  files: Attachment[];
}

interface PhotoTeam {
  id: string; name: string; role: string; speciality: string; status: string;
  assignmentsCompleted: number; rating: number;
}

const COVERAGE_TYPES = ['Photography', 'Videography', 'Drone Coverage', 'Live Streaming'];
const ASSIGN_STATUSES = ['Scheduled', 'On Site', 'Editing', 'Review', 'Published', 'Completed'];
const STATUS_C = (s: string) => ({ Scheduled: '#005172', 'On Site': '#A85622', Editing: '#7A3B15', Review: '#0A3E56', Published: '#2E6B4F', Completed: '#006B97' }[s] || '#4D5F64');
const ROLES = ['Photographer', 'Videographer', 'Drone Operator', 'Editor', 'Media Coordinator'];

function StatCard({ label, value, color, onClick }: { label: string; value: string | number; color: string; onClick?: () => void }) {
  return (
    <DashboardMetric className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}` }}>
      <div className="stat-icon"></div>
      <div data-metric-value className="stat-val" style={{ color }}>{value}</div>
      <div data-metric-label className="stat-lbl">{label}</div>
    </DashboardMetric>
  );
}

export default function Photographers() {
  const { currentUser } = useERP();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [assignments, setAssignments] = useState<Assignment[]>(() => loadData('photo_assignments', []));
  const [team, setTeam] = useState<PhotoTeam[]>(() => loadData('photo_team', []));
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [teamQuery, setTeamQuery] = useState('');
  const [assignModal, setAssignModal] = useState(false);
  const [assignEdit, setAssignEdit] = useState<string | null>(null);
  const [assignForm, setAssignForm] = useState({ eventName: '', location: '', dateTime: '', coverageType: 'Photography' as Assignment['coverageType'], description: '', staffRequired: 1, specialInstructions: '', files: [] as Attachment[] });
  const [teamModal, setTeamModal] = useState(false);
  const [teamEdit, setTeamEdit] = useState<string | null>(null);
  const [teamForm, setTeamForm] = useState({ name: '', role: 'Photographer', speciality: '', status: 'Active', assignmentsCompleted: 0, rating: 0 });

  useEffect(() => { saveData('photo_assignments', assignments); }, [assignments]);
  useEffect(() => { saveData('photo_team', team); }, [team]);

  const scheduled = assignments.filter(a => a.status === 'Scheduled');
  const active = assignments.filter(a => ['On Site', 'Editing', 'Review'].includes(a.status));
  const completed = assignments.filter(a => a.status === 'Completed');
  const totalMedia = assignments.reduce((s, a) => s + a.photos + a.videos + a.droneFootage + a.editedFiles, 0);
  const totalTeam = team.length;

  const filtered = useMemo(() => {
    if (filter === 'all') return assignments;
    return assignments.filter(a => a.status === filter || a.coverageType === filter);
  }, [assignments, filter]);

  /* The bar's search drives the rows on screen and its download; each tab owns the download only while it is active. */
  const shown = filterByQuery(filtered, query);
  const teamShown = filterByQuery(team, teamQuery);

  const submitAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (assignEdit) { setAssignments(prev => prev.map(a => a.id === assignEdit ? { ...a, ...assignForm } : a)); }
    else { setAssignments(prev => [{ id: uid(), status: 'Scheduled', assignedTo: '', photos: 0, videos: 0, droneFootage: 0, editedFiles: 0, tags: '', ...assignForm, files: assignForm.files }, ...prev]); }
    setAssignModal(false);
  };
  const updateStatus = (id: string, status: string) => {
    setAssignments(prev => prev.map(a => a.id === id ? { ...a, status: status as Assignment['status'] } : a));
  };
  const submitTeam = (e: React.FormEvent) => {
    e.preventDefault();
    if (teamEdit) { setTeam(prev => prev.map(t => t.id === teamEdit ? { ...t, ...teamForm } : t)); }
    else { setTeam(prev => [...prev, { id: uid(), ...teamForm }]); }
    setTeamModal(false);
  };

  const navView: Tab = VIEW_PARENT[tab] ?? tab;
  const groupTabs = SUB_TABS[navView] ?? [];

  useFinanceReport(() => financeReport('Photography Assignments', shown, [
    ['ID', 'id'], ['Event', 'eventName'], ['Coverage', 'coverageType'], ['Location', 'location'],
    ['Date', 'dateTime'], ['Status', 'status'], ['Photos', 'photos'], ['Videos', 'videos'],
    ['Drone', 'droneFootage'], ['Edited', 'editedFiles'],
  ]), tab === 'assignments');

  useFinanceReport(() => financeReport('Media Team', teamShown, [
    ['Name', 'name'], ['Role', 'role'], ['Speciality', 'speciality'], ['Status', 'status'],
    ['Assignments Completed', 'assignmentsCompleted'], ['Rating', 'rating'],
  ]), tab === 'team');

  return (
    <div>
      <ModuleHeader moduleId="photographers" />

      <div style={{ display: 'flex', gap: 20 }}>
        <nav className="module-nav">
          <div className="mn-label">Photographers</div>
          {VIEWS.map(v => (
            <div key={v.id} className={`mn-item${tab === v.id ? ' active' : ''}`} onClick={() => setTab(v.id)}>
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5">
                {v.id === 'dashboard' && <><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></>}
                {v.id === 'assignments' && <><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" /><path d="M11 3v5h5M7 11l2 2 4-4" /></>}
                {v.id === 'team' && <><circle cx="10" cy="7" r="3" /><path d="M5 17c0-3 2-6 5-6s5 3 5 6" /></>}
                {v.id === 'media' && <><rect x="3" y="3" width="14" height="14" rx="2" /><circle cx="8" cy="8" r="2" /><path d="M3 15l4-4 3 3 3-4 4 5" /></>}
                {v.id === 'reports' && <><path d="M4 16V8M9 16V4M14 16v-5M19 16H2" /></>}
              </svg>
              <span>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>
          
          {tab === 'dashboard' && (
            <DashboardSurface><div>
              <EnterpriseDashboard
                department="Photography"
                description="Photo and video assignments, coverage scheduling and delivery tracking for the photography unit."
                sources={{assignments,multiStaffAssignments:assignments.filter(r=>r.staffRequired>1&&!['Completed','Published'].includes(r.status)),scheduledAssignments:assignments.filter(r=>r.status==='Scheduled')}}
                quickActions={[
                  { label: 'All assignments', icon: <CalendarDays size={16} />, onClick: () => setTab('assignments') },
                  { label: 'Calendar', icon: <CalendarDays size={16} />, onClick: () => setTab('calendar') },
                  { label: 'Reports', icon: <FileText size={16} />, onClick: () => setTab('reports') },
                ]}
              />

              {(scheduled.length > 0 || active.length > 0) && <MoreAnalysis>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))', gap: 12 }}>
                  {scheduled.length > 0 && <div className="card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Upcoming assignments ({scheduled.length})</div>
                    {scheduled.slice(0, 6).map(a => (
                      <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                        <span>{a.eventName}<span style={{ color: 'var(--muted)', marginLeft: 6 }}>{a.coverageType}</span></span>
                        <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{a.dateTime.slice(0, 10)}</span>
                      </div>
                    ))}
                  </div>}
                  {active.length > 0 && <div className="card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>In production ({active.length})</div>
                    {active.slice(0, 6).map(a => (
                      <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                        <span>{a.eventName}<span style={{ color: 'var(--muted)', marginLeft: 6 }}>{a.coverageType}</span></span>
                        <span style={{ color: STATUS_C(a.status), fontWeight: 600 }}>{a.status}</span>
                      </div>
                    ))}
                  </div>}
                </div>
              </MoreAnalysis>}
            </div></DashboardSurface>
          )}

          {tab === 'assignments' && (
            <div>
              <PageActionBar>
                <ActionSearch value={query} onChange={setQuery} placeholder="Search assignments…" />
                <select className="form-select pa-filter" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter assignments by status or coverage">
                  <option value="all">All</option>
                  {ASSIGN_STATUSES.map(s => <option key={s}>{s}</option>)}
                  {COVERAGE_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
                <Button variant="primary" size="sm" onClick={() => { setAssignEdit(null); setAssignForm({ eventName: '', location: '', dateTime: '', coverageType: 'Photography', description: '', staffRequired: 1, specialInstructions: '', files: [] }); setAssignModal(true); }}>+ New Assignment</Button>
              </PageActionBar>

              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr className="table-header">
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>ID</th>
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>Event</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Coverage</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Location</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Date</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Status</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Media</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Files</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.length === 0 ? (
                      <tr><td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No assignments</td></tr>
                    ) : shown.map(a => (
                      <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 10px', fontSize: 12, color: 'var(--muted)' }}>{a.id.slice(-8)}</td>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>{a.eventName}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{a.coverageType}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{a.location}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{a.dateTime.slice(0, 10)}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <select value={a.status} onChange={e => updateStatus(a.id, e.target.value)}
                            style={{ padding: '4px 6px', borderRadius: 6, border: `1px solid ${STATUS_C(a.status)}30`, background: STATUS_C(a.status) + '10', color: STATUS_C(a.status), fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                            {ASSIGN_STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{a.photos + a.videos + a.droneFootage + a.editedFiles}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          {a.files && a.files.length > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, color: '#006B97', cursor: 'pointer' }}
                              title={a.files.map(f => `${f.name} (${fmtSize(f.size)})`).join('\n')}>
                              <span style={{ fontSize: 12 }}>&#x1F4CE;</span>{a.files.length}
                            </span>
                          ) : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <Button size="sm" style={{ fontSize: 12, padding: '4px 8px' }} onClick={() => { setAssignEdit(a.id); setAssignForm(a); setAssignModal(true); }}>Edit</Button>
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
              <PageActionBar>
                <ActionSearch value={teamQuery} onChange={setTeamQuery} placeholder="Search team…" />
                <Button variant="primary" size="sm" onClick={() => { setTeamEdit(null); setTeamForm({ name: '', role: 'Photographer', speciality: '', status: 'Active', assignmentsCompleted: 0, rating: 0 }); setTeamModal(true); }}>+ Add Member</Button>
              </PageActionBar>
              {teamShown.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No team members</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                  {teamShown.map(t => (
                    <div key={t.id} className="card" style={{ borderLeft: `4px solid ${t.status === 'Active' ? '#006B97' : '#4D5F64'}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <div><div className="card-title" style={{ marginBottom: 2 }}>{t.name}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{t.role} · {t.speciality}</div></div>
                        <span className="badge" style={{ background: (t.status === 'Active' ? '#006B97' : '#4D5F64') + '18', color: t.status === 'Active' ? '#006B97' : '#4D5F64', border: `1px solid ${t.status === 'Active' ? '#006B97' : '#4D5F64'}30`, fontWeight: 600, fontSize: 12 }}>{t.status}</span>
                      </div>
                      <div style={{ fontSize: 12, marginBottom: 2 }}>Assignments: <strong>{t.assignmentsCompleted}</strong></div>
                      <div style={{ fontSize: 12 }}>Rating: {'★'.repeat(Math.round(t.rating))} ({t.rating})</div>
                      <Button size="sm" style={{ marginTop: 8, fontSize: 12 }} onClick={() => { setTeamEdit(t.id); setTeamForm(t); setTeamModal(true); }}>Edit</Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'media' && (
            <div>
              <div className="section-label" style={{ marginBottom: 12 }}>Media Library</div>
              {assignments.filter(a => a.photos + a.videos + a.droneFootage + a.editedFiles > 0).length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No media uploaded yet</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                  {assignments.filter(a => a.photos + a.videos + a.droneFootage + a.editedFiles > 0).map(a => (
                    <div key={a.id} className="card" style={{ padding: 14 }}>
                      <div className="card-title" style={{ fontSize: 13, marginBottom: 6 }}>{a.eventName}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{a.coverageType} · {a.dateTime.slice(0, 10)}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 12 }}>
                        <span>Photos: {a.photos}</span><span>Videos: {a.videos}</span>
                        <span>Drone: {a.droneFootage}</span><span>Edited: {a.editedFiles}</span>
                      </div>
                      <ProgressBar label="Total" value={Math.min(100, (a.photos + a.videos + a.droneFootage + a.editedFiles) / 5 * 100)} color="#006B97" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'calendar' && (
            <CalendarView
              moduleName="Photographers"
              lsKey="photo_calendar"
              eventTypes={[
                { type: 'Assignment', color: '#006B97', icon: '' },
                { type: 'Edit Due', color: '#A85622', icon: '' },
                { type: 'Event', color: '#005172', icon: '' },
                { type: 'Review', color: '#0A3E56', icon: '' },
              ]}
            />
          )}

          {tab === 'reports' && (
            <div>
              <div className="section-label" style={{ marginBottom: 14 }}>Photography Reports</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Team Performance</div>
                  {team.map(t => (
                    <div key={t.id} style={{ marginBottom: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}><span>{t.name}</span><span>{t.assignmentsCompleted} assignments</span></div>
                      <ProgressBar label="" value={Math.min(100, t.assignmentsCompleted > 0 ? (t.assignmentsCompleted / Math.max(...team.map(x => x.assignmentsCompleted), 1)) * 100 : 0)} color="#006B97" />
                    </div>
                  ))}
                  {team.length === 0 && <span style={{ fontSize: 12, color: 'var(--muted)' }}>No data</span>}
                </div>
                <div className="card">
                  <div className="card-title">Monthly Activity</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120, padding: '10px 0' }}>
                    {MONTHS.map((m, i) => {
                      const count = assignments.filter(a => new Date(a.dateTime).getMonth() === i && new Date(a.dateTime).getFullYear() === new Date().getFullYear()).length;
                      const monthCounts = assignments.filter(a => new Date(a.dateTime).getFullYear() === new Date().getFullYear()).reduce((acc, a) => { const mo = new Date(a.dateTime).getMonth(); acc[mo] = (acc[mo] || 0) + 1; return acc; }, {} as Record<number, number>);
                      const max = Math.max(1, ...Object.values(monthCounts));
                      return (
                        <div key={m} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <div style={{ width: '100%', background: 'linear-gradient(180deg,#006B97,#006B97cc)', borderRadius: '4px 4px 0 0', height: count > 0 ? Math.max(20, (count / max) * 100) : 8, minHeight: 8 }} />
                          <div style={{ fontSize: 12, color: 'var(--muted)', transform: 'rotate(-45deg)', whiteSpace: 'nowrap' }}>{m}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
              <div className="card">
                <div className="card-title">Quick Summary</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, fontSize: 12 }}>
                  <div><div style={{ fontWeight: 700, color: '#006B97', marginBottom: 4 }}>Assignments</div><div>Total: {assignments.length}</div><div>Scheduled: {scheduled.length}</div><div>Active: {active.length}</div><div>Completed: {completed.length}</div></div>
                  <div><div style={{ fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 4 }}>Team</div><div>Members: {totalTeam}</div><div>Active: {team.filter(t => t.status === 'Active').length}</div><div>Total Assignments: {team.reduce((s, t) => s + t.assignmentsCompleted, 0)}</div><div>Avg Rating: {team.length > 0 ? (team.reduce((s, t) => s + t.rating, 0) / team.length).toFixed(1) : 0}</div></div>
                  <div><div style={{ fontWeight: 700, color: 'var(--fac-accent)', marginBottom: 4 }}>Media</div><div>Total Files: {num(totalMedia)}</div><div>Photos: {assignments.reduce((s, a) => s + a.photos, 0)}</div><div>Videos: {assignments.reduce((s, a) => s + a.videos, 0)}</div><div>Drone: {assignments.reduce((s, a) => s + a.droneFootage, 0)}</div></div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Assignment Modal */}
      {assignModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{assignEdit ? 'Edit Assignment' : '+ New Assignment'}</span>
              <button className="form-close" onClick={() => setAssignModal(false)}>✕</button>
            </div>
            <form className="form-body" onSubmit={submitAssign}>
              <div className="form-group">
                <label className="form-label">Event Name</label>
                <input className="form-input" value={assignForm.eventName} onChange={e => setAssignForm(f => ({ ...f, eventName: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <input className="form-input" value={assignForm.location} onChange={e => setAssignForm(f => ({ ...f, location: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Date &amp; Time</label>
                  <input type="datetime-local" className="form-input" value={assignForm.dateTime} onChange={e => setAssignForm(f => ({ ...f, dateTime: e.target.value }))} required />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Coverage Type</label>
                  <select className="form-select" value={assignForm.coverageType} onChange={e => setAssignForm(f => ({ ...f, coverageType: e.target.value as Assignment['coverageType'] }))}>
                    {COVERAGE_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Staff Required</label>
                  <input type="number" min={1} className="form-input" value={assignForm.staffRequired} onChange={e => setAssignForm(f => ({ ...f, staffRequired: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={3} value={assignForm.description} onChange={e => setAssignForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Special Instructions</label>
                <textarea className="form-input" rows={2} value={assignForm.specialInstructions} onChange={e => setAssignForm(f => ({ ...f, specialInstructions: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Attachments</label>
                <input type="file" multiple className="form-input" style={{ padding: '4px 8px', fontSize: 12 }} onChange={e => {
                  const picked = Array.from(e.target.files || []).map(f => ({ name: f.name, size: f.size, type: f.type }));
                  setAssignForm(f => ({ ...f, files: [...f.files, ...picked] }));
                }} />
                {assignForm.files.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                    {assignForm.files.map((file, i) => (
                      <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#006B9710', border: '1px solid #006B9730', borderRadius: 6, padding: '2px 8px', fontSize: 12, color: '#006B97' }}>
                        <span>{file.name}</span>
                        <span style={{ color: 'var(--muted)' }}>({fmtSize(file.size)})</span>
                        <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontSize: 12, padding: 0, lineHeight: 1 }} onClick={() => setAssignForm(f => ({ ...f, files: f.files.filter((_, j) => j !== i) }))}>&times;</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="form-actions">
                <Button type="button" variant="secondary" onClick={() => setAssignModal(false)}>Cancel</Button>
                <Button type="submit" variant="primary">{assignEdit ? 'Save' : 'Create'}</Button>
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
                    {ROLES.map(r => <option key={r}>{r}</option>)}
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
                  <label className="form-label">Assignments Completed</label>
                  <input type="number" className="form-input" value={teamForm.assignmentsCompleted} onChange={e => setTeamForm(f => ({ ...f, assignmentsCompleted: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Rating (0-5)</label>
                  <input type="number" className="form-input" min={0} max={5} step={0.1} value={teamForm.rating} onChange={e => setTeamForm(f => ({ ...f, rating: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-actions">
                <Button type="button" variant="secondary" onClick={() => setTeamModal(false)}>Cancel</Button>
                <Button type="submit" variant="primary">{teamEdit ? 'Save' : 'Add'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
