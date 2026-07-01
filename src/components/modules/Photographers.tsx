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

type Tab = 'dashboard' | 'assignments' | 'team' | 'media' | 'reports' | 'calendar';

const VIEWS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' }, { id: 'assignments', label: 'Assignments' },
  { id: 'team', label: 'Team' }, { id: 'media', label: 'Media' },
  { id: 'reports', label: 'Reports' },
  { id: 'calendar', label: 'Calendar' },
];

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
const STATUS_C = (s: string) => ({ Scheduled: '#005172', 'On Site': '#A85622', Editing: '#6E6A28', Review: '#6366F1', Published: '#1A6B4A', Completed: '#0D9488' }[s] || '#64748B');
const ROLES = ['Photographer', 'Videographer', 'Drone Operator', 'Editor', 'Media Coordinator'];

function StatCard({ label, value, color, onClick }: { label: string; value: string | number; color: string; onClick?: () => void }) {
  return (
    <div className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}` }}>
      <div className="stat-icon"></div>
      <div className="stat-val" style={{ color }}>{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  );
}

export default function Photographers() {
  const { currentUser } = useERP();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [assignments, setAssignments] = useState<Assignment[]>(() => loadData('photo_assignments', []));
  const [team, setTeam] = useState<PhotoTeam[]>(() => loadData('photo_team', []));
  const [filter, setFilter] = useState('all');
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

  return (
    <div>
      <ModuleHeader moduleId="photographers">
        {active.length > 0 && <span className="badge badge-blue">{active.length} Active</span>}
        {scheduled.length > 0 && <span className="badge badge-gold">{scheduled.length} Scheduled</span>}
      </ModuleHeader>

      <div style={{ display: 'flex', gap: 20 }}>
        <div style={{ width: 160, flexShrink: 0 }}>
          <div style={{ background: 'var(--card)', border: '1px solid var(--card-border)', borderRadius: 12, overflow: 'hidden' }}>
            {VIEWS.map(v => (
              <button key={v.id} onClick={() => setTab(v.id)} style={{
                display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 14px',
                background: tab === v.id ? 'var(--burnt-lt)' : 'transparent',
                color: tab === v.id ? 'var(--burnt)' : 'var(--text-sub)',
                fontWeight: tab === v.id ? 700 : 500, fontSize: 11, border: 'none', cursor: 'pointer',
                borderBottom: '1px solid var(--card-border)', textAlign: 'left',
              }}>
                <span></span><span>{v.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          {tab === 'dashboard' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
                <StatCard label="Total Assignments" value={assignments.length} color="#0D9488" onClick={() => setTab('assignments')} />
                <StatCard label="Scheduled" value={scheduled.length} color="#005172" />
                <StatCard label="Active" value={active.length} color="#A85622" />
                <StatCard label="Completed" value={completed.length} color="#1A6B4A" />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 24 }}>
                <StatCard label="Team Members" value={totalTeam} color="#6366F1" onClick={() => setTab('team')} />
                <StatCard label="Media Files" value={num(totalMedia)} color="#4B471A" />
                <StatCard label="Avg Rating" value={team.length > 0 ? (team.reduce((s, t) => s + t.rating, 0) / team.length).toFixed(1) : '0'} color="#EA580C" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Coverage Type Breakdown</div>
                  {COVERAGE_TYPES.map(ct => {
                    const count = assignments.filter(a => a.coverageType === ct).length;
                    return (
                      <div key={ct} style={{ marginBottom: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}><span>{ct}</span><span>{count}</span></div>
                        <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                          <div style={{ width: assignments.length > 0 ? (count / assignments.length) * 100 + '%' : '0%', height: '100%', background: '#0D9488', borderRadius: 4 }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="card">
                  <div className="card-title">Upcoming Assignments</div>
                  {assignments.filter(a => a.status === 'Scheduled').slice(0, 5).map(a => (
                    <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 11 }}>
                      <div><span style={{ fontWeight: 600 }}>{a.eventName}</span><span style={{ color: 'var(--muted)', marginLeft: 6 }}>{a.coverageType}</span></div>
                      <span style={{ color: 'var(--muted)' }}>{a.dateTime.slice(0, 10)}</span>
                    </div>
                  ))}
                  {assignments.filter(a => a.status === 'Scheduled').length === 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>No upcoming</span>}
                </div>
              </div>
            </div>
          )}

          {tab === 'assignments' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div className="section-label">Assignments ({assignments.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filter} onChange={e => setFilter(e.target.value)} style={{ width: 130, padding: '6px 10px', fontSize: 11 }}>
                    <option value="all">All</option>
                    {ASSIGN_STATUSES.map(s => <option key={s}>{s}</option>)}
                    {COVERAGE_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                  <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setAssignEdit(null); setAssignForm({ eventName: '', location: '', dateTime: '', coverageType: 'Photography', description: '', staffRequired: 1, specialInstructions: '', files: [] }); setAssignModal(true); }}>+ New Assignment</button>
                </div>
              </div>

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
                    {filtered.length === 0 ? (
                      <tr><td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No assignments</td></tr>
                    ) : filtered.map(a => (
                      <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 10px', fontSize: 10, color: 'var(--muted)' }}>{a.id.slice(-8)}</td>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>{a.eventName}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{a.coverageType}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{a.location}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{a.dateTime.slice(0, 10)}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <select value={a.status} onChange={e => updateStatus(a.id, e.target.value)}
                            style={{ padding: '4px 6px', borderRadius: 4, border: `1px solid ${STATUS_C(a.status)}30`, background: STATUS_C(a.status) + '10', color: STATUS_C(a.status), fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>
                            {ASSIGN_STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{a.photos + a.videos + a.droneFootage + a.editedFiles}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          {a.files && a.files.length > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 10, color: '#0D9488', cursor: 'pointer' }}
                              title={a.files.map(f => `${f.name} (${fmtSize(f.size)})`).join('\n')}>
                              <span style={{ fontSize: 12 }}>&#x1F4CE;</span>{a.files.length}
                            </span>
                          ) : <span style={{ color: 'var(--muted)', fontSize: 10 }}>—</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={() => { setAssignEdit(a.id); setAssignForm(a); setAssignModal(true); }}>Edit</button>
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
                <div className="section-label">Media Team ({totalTeam})</div>
                <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setTeamEdit(null); setTeamForm({ name: '', role: 'Photographer', speciality: '', status: 'Active', assignmentsCompleted: 0, rating: 0 }); setTeamModal(true); }}>+ Add Member</button>
              </div>
              {team.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>No team members</div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
                  {team.map(t => (
                    <div key={t.id} className="card" style={{ borderLeft: `4px solid ${t.status === 'Active' ? '#0D9488' : '#64748B'}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                        <div><div className="card-title" style={{ marginBottom: 2 }}>{t.name}</div><div style={{ fontSize: 11, color: 'var(--muted)' }}>{t.role} · {t.speciality}</div></div>
                        <span className="badge" style={{ background: (t.status === 'Active' ? '#0D9488' : '#64748B') + '18', color: t.status === 'Active' ? '#0D9488' : '#64748B', border: `1px solid ${t.status === 'Active' ? '#0D9488' : '#64748B'}30`, fontWeight: 600, fontSize: 10 }}>{t.status}</span>
                      </div>
                      <div style={{ fontSize: 11, marginBottom: 2 }}>Assignments: <strong>{t.assignmentsCompleted}</strong></div>
                      <div style={{ fontSize: 11 }}>Rating: {'★'.repeat(Math.round(t.rating))} ({t.rating})</div>
                      <button className="btn-sm" style={{ marginTop: 8, fontSize: 10 }} onClick={() => { setTeamEdit(t.id); setTeamForm(t); setTeamModal(true); }}>Edit</button>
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
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 8 }}>{a.coverageType} · {a.dateTime.slice(0, 10)}</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, fontSize: 11 }}>
                        <span>Photos: {a.photos}</span><span>Videos: {a.videos}</span>
                        <span>Drone: {a.droneFootage}</span><span>Edited: {a.editedFiles}</span>
                      </div>
                      <ProgressBar label="Total" value={Math.min(100, (a.photos + a.videos + a.droneFootage + a.editedFiles) / 5 * 100)} color="#0D9488" />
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
                { type: 'Assignment', color: '#0D9488', icon: '' },
                { type: 'Edit Due', color: '#A85622', icon: '' },
                { type: 'Event', color: '#005172', icon: '' },
                { type: 'Review', color: '#6366F1', icon: '' },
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 2 }}><span>{t.name}</span><span>{t.assignmentsCompleted} assignments</span></div>
                      <ProgressBar label="" value={Math.min(100, t.assignmentsCompleted > 0 ? (t.assignmentsCompleted / Math.max(...team.map(x => x.assignmentsCompleted), 1)) * 100 : 0)} color="#0D9488" />
                    </div>
                  ))}
                  {team.length === 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>No data</span>}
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
                          <div style={{ width: '100%', background: 'linear-gradient(180deg,#0D9488,#0D9488cc)', borderRadius: '4px 4px 0 0', height: count > 0 ? Math.max(20, (count / max) * 100) : 8, minHeight: 8 }} />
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
                  <div><div style={{ fontWeight: 700, color: '#0D9488', marginBottom: 4 }}>Assignments</div><div>Total: {assignments.length}</div><div>Scheduled: {scheduled.length}</div><div>Active: {active.length}</div><div>Completed: {completed.length}</div></div>
                  <div><div style={{ fontWeight: 700, color: '#005172', marginBottom: 4 }}>Team</div><div>Members: {totalTeam}</div><div>Active: {team.filter(t => t.status === 'Active').length}</div><div>Total Assignments: {team.reduce((s, t) => s + t.assignmentsCompleted, 0)}</div><div>Avg Rating: {team.length > 0 ? (team.reduce((s, t) => s + t.rating, 0) / team.length).toFixed(1) : 0}</div></div>
                  <div><div style={{ fontWeight: 700, color: '#A85622', marginBottom: 4 }}>Media</div><div>Total Files: {num(totalMedia)}</div><div>Photos: {assignments.reduce((s, a) => s + a.photos, 0)}</div><div>Videos: {assignments.reduce((s, a) => s + a.videos, 0)}</div><div>Drone: {assignments.reduce((s, a) => s + a.droneFootage, 0)}</div></div>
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
              <button className="form-close" onClick={() => setAssignModal(false)}></button>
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
                <input type="file" multiple className="form-input" style={{ padding: '4px 8px', fontSize: 11 }} onChange={e => {
                  const picked = Array.from(e.target.files || []).map(f => ({ name: f.name, size: f.size, type: f.type }));
                  setAssignForm(f => ({ ...f, files: [...f.files, ...picked] }));
                }} />
                {assignForm.files.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                    {assignForm.files.map((file, i) => (
                      <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#0D948810', border: '1px solid #0D948830', borderRadius: 4, padding: '2px 8px', fontSize: 10, color: '#0D9488' }}>
                        <span>{file.name}</span>
                        <span style={{ color: 'var(--muted)' }}>({fmtSize(file.size)})</span>
                        <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#C53030', fontSize: 12, padding: 0, lineHeight: 1 }} onClick={() => setAssignForm(f => ({ ...f, files: f.files.filter((_, j) => j !== i) }))}>&times;</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setAssignModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{assignEdit ? 'Save' : 'Create'}</button>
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
              <button className="form-close" onClick={() => setTeamModal(false)}></button>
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
