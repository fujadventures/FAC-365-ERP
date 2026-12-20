'use client';

import DepartmentKpiDeck from '@/components/ui/DepartmentKpiDeck';
import EnterpriseDashboard, { type DashboardAction, type PendingItem } from '@/components/ui/EnterpriseDashboard';
import { Plus, ClipboardList, FileText, Users, ChartNoAxesColumn } from 'lucide-react';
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

type Tab = 'dashboard' | 'requests' | 'team' | 'archive' | 'reports' | 'calendar';

const VIEWS: { id: Tab; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' }, { id: 'requests', label: 'Requests' },
  { id: 'team', label: 'Team' }, { id: 'archive', label: 'Archive' },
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
const STATUS_C = (s: string) => ({ Pending: '#5F5B50', Assigned: '#005172', 'In Progress': '#A85622', 'Under Review': '#7A3B13', Approved: '#1F6E43', Rejected: '#C4332A', Completed: '#126B93' }[s] || '#4B471A');
const PRIORITY_C = (p: string) => ({ Low: '#1F6E43', Medium: '#A85622', High: '#C46A34', Urgent: '#C4332A' }[p] || '#5F5B50');

function StatCard({ label, value, color, onClick }: { label: string; value: string | number; color: string; onClick?: () => void }) {
  return (
    <DashboardMetric className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}` }}>
      <div className="stat-icon"></div>
      <div data-metric-value className="stat-val" style={{ color }}>{value}</div>
      <div data-metric-label className="stat-lbl">{label}</div>
    </DashboardMetric>
  );
}

export default function Designers() {
  const { currentUser } = useERP();
  const [tab, setTab] = useState<Tab>('dashboard');
  const [requests, setRequests] = useState<DesignRequest[]>(() => loadData('design_reqs_full', []));
  const [team, setTeam] = useState<DesignerTeam[]>(() => loadData('design_team', []));
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [teamQuery, setTeamQuery] = useState('');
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
    return items;
  }, [requests, filter]);

  /* The bar's search drives the rows on screen and its download; each tab owns the download only while it is active. */
  const shown = filterByQuery(filteredRequests, search);
  const teamShown = filterByQuery(team, teamQuery);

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
  const navView: Tab = VIEW_PARENT[tab] ?? tab;
  const groupTabs = SUB_TABS[navView] ?? [];

  useFinanceReport(() => financeReport('Design Requests', shown, [
    ['ID', 'id'], ['Title', 'title'], ['Type', 'designType'], ['Priority', 'priority'],
    ['Department', 'department'], ['Status', 'status'], ['Due', 'requiredDate'],
    ['Assigned To', 'assignedTo'], ['Completed', 'completedDate'],
  ]), tab === 'requests');

  useFinanceReport(() => financeReport('Design Team', teamShown, [
    ['Name', 'name'], ['Role', 'role'], ['Speciality', 'speciality'], ['Status', 'status'],
    ['Tasks Completed', 'tasksCompleted'], ['Rating', 'rating'],
  ]), tab === 'team');

  const designPending: PendingItem[] = [
    ...overdueReqs.slice(0, 3).map(r => ({
      id: `overdue-${r.id}`,
      title: r.title,
      refNo: r.id,
      owner: r.assignedTo || r.department,
      submitted: r.date,
      due: r.requiredDate,
      priority: r.priority,
      status: r.status,
      onClick: () => { setFilter('all'); setTab('requests'); },
    })),
    ...pendingReqs.slice(0, 2).map(r => ({
      id: `pending-${r.id}`,
      title: r.title,
      refNo: r.id,
      owner: r.department,
      submitted: r.date,
      due: r.requiredDate,
      priority: r.priority,
      status: r.status,
      onClick: () => { setFilter('pending'); setTab('requests'); },
    })),
  ].slice(0, 5);

  const designActions: DashboardAction[] = [
    { label: 'New Request', icon: <Plus size={16} />, primary: true, tone: 'teal', onClick: () => { setReqEdit(null); setReqForm({ title: '', department: 'Marketing', designType: 'Social Media Post', description: '', priority: 'Medium', requiredDate: '', files: [] }); setReqModal(true); } },
    { label: 'All Requests', icon: <ClipboardList size={16} />, tone: 'orange', onClick: () => { setFilter('all'); setTab('requests'); } },
    { label: 'Awaiting Assignment', icon: <FileText size={16} />, tone: 'red', onClick: () => { setFilter('pending'); setTab('requests'); } },
    { label: 'Design Team', icon: <Users size={16} />, tone: 'green', onClick: () => setTab('team') },
    { label: 'Archive', icon: <FileText size={16} />, tone: 'teal', onClick: () => setTab('archive') },
    { label: 'Reports', icon: <ChartNoAxesColumn size={16} />, tone: 'ghost', onClick: () => setTab('reports') },
  ];

  return (
    <div>
      <ModuleHeader moduleId="designers" />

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
              </svg>
              <span>{v.label}</span>
            </div>
          ))}
        </nav>

        <div style={{ flex: 1, minWidth: 0 }}>
          
          {tab === 'dashboard' && (
            <DashboardSurface><div>
              <EnterpriseDashboard
                department="Design"
                sources={{requests}}
                scope="Current module records"
                description="Handle incoming design requests from every department, track their status and workload, and open overdue or unassigned work straight from the dashboard."
                pending={designPending}
                quickActions={designActions}
              />

              {(overdueReqs.length > 0 || pendingReqs.length > 0 || team.length > 0) && <MoreAnalysis>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))', gap: 12 }}>
                  {overdueReqs.length > 0 && <div className="card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Overdue requests ({overdueReqs.length})</div>
                    {overdueReqs.slice(0, 6).map(r => (
                      <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                        <span>{r.title}<span style={{ color: 'var(--muted)', marginLeft: 6 }}>{r.department}</span></span>
                        <span style={{ color: 'var(--fac-danger)', fontWeight: 600, whiteSpace: 'nowrap' }}>{r.requiredDate}</span>
                      </div>
                    ))}
                  </div>}
                  {pendingReqs.length > 0 && <div className="card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Awaiting assignment ({pendingReqs.length})</div>
                    {pendingReqs.slice(0, 6).map(r => (
                      <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                        <span>{r.title}<span style={{ color: 'var(--muted)', marginLeft: 6 }}>{r.designType}</span></span>
                        <span style={{ color: PRIORITY_C(r.priority), fontWeight: 600 }}>{r.priority}</span>
                      </div>
                    ))}
                  </div>}
                  {team.length > 0 && <div className="card" style={{ padding: 14 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>Design team ({team.filter(t => t.status === 'Active').length} active)</div>
                    {team.slice(0, 6).map(t => (
                      <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--border)', fontSize: 12 }}>
                        <span><span style={{ fontWeight: 600 }}>{t.name}</span><span style={{ color: 'var(--muted)', marginLeft: 6 }}>{t.role}</span></span>
                        <span>{t.tasksCompleted} tasks</span>
                      </div>
                    ))}
                  </div>}
                </div>
              </MoreAnalysis>}
            </div></DashboardSurface>
          )}

          {tab === 'requests' && (
            <div>
              <PageActionBar>
                <ActionSearch value={search} onChange={setSearch} placeholder="Search requests…" />
                <select className="form-select pa-filter" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter requests by status">
                  <option value="all">All</option><option value="pending">Pending</option><option value="active">Active</option><option value="completed">Completed</option>
                </select>
                <Button variant="primary" size="sm" onClick={() => { setReqEdit(null); setReqForm({ title: '', department: 'Marketing', designType: 'Social Media Post', description: '', priority: 'Medium', requiredDate: '', files: [] }); setReqModal(true); }}>+ New Request</Button>
              </PageActionBar>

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
                    {shown.length === 0 ? (
                      <tr><td colSpan={9} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No requests</td></tr>
                    ) : shown.map(r => (
                      <tr key={r.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 10px', fontSize: 12, color: 'var(--muted)' }}>{r.id.slice(-8)}</td>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>{r.title}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{r.designType}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <span className="badge" style={{ background: PRIORITY_C(r.priority) + '18', color: PRIORITY_C(r.priority), border: `1px solid ${PRIORITY_C(r.priority)}30`, fontWeight: 600, fontSize: 12 }}>{r.priority}</span>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{r.department}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <select value={r.status} onChange={e => updateStatus(r.id, e.target.value)}
                            style={{ padding: '4px 6px', borderRadius: 6, border: `1px solid ${STATUS_C(r.status)}30`, background: STATUS_C(r.status) + '10', color: STATUS_C(r.status), fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                            {STATUSES.map(s => <option key={s}>{s}</option>)}
                          </select>
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12, color: r.requiredDate && r.requiredDate < today() && r.status !== 'Completed' ? '#C4332A' : 'inherit' }}>{r.requiredDate || '—'}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          {r.files && r.files.length > 0 ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, color: 'var(--fac-primary)', cursor: 'pointer' }}
                              title={r.files.map(f => `${f.name} (${fmtSize(f.size)})`).join('\n')}>
                              <span style={{ fontSize: 12 }}>&#x1F4CE;</span>{r.files.length}
                            </span>
                          ) : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>}
                        </td>
                        <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                          <Button size="sm" style={{ fontSize: 12, padding: '4px 8px' }} onClick={() => { setReqEdit(r.id); setReqForm(r); setReqModal(true); }}>Edit</Button>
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
                <Button variant="primary" size="sm" onClick={() => { setTeamEdit(null); setTeamForm({ name: '', role: 'Graphic Designer', speciality: '', status: 'Active', tasksCompleted: 0, rating: 0 }); setTeamModal(true); }}>+ Add Member</Button>
              </PageActionBar>
              {teamShown.length === 0 ? (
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
                      {teamShown.map(t => (
                        <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '8px 10px', fontWeight: 500 }}>{t.name}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{t.role}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{t.speciality}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <span className="badge" style={{ background: (t.status === 'Active' ? '#1F6E43' : '#5F5B50') + '18', color: t.status === 'Active' ? '#005172' : '#A85622', border: `1px solid ${t.status === 'Active' ? '#4B471A' : '#C6BC89'}30`, fontWeight: 600, fontSize: 12 }}>{t.status}</span>
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{t.tasksCompleted}</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 12 }}>{'★'.repeat(Math.round(t.rating))} ({t.rating})</td>
                          <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                            <Button size="sm" style={{ fontSize: 12, padding: '4px 8px' }} onClick={() => { setTeamEdit(t.id); setTeamForm(t); setTeamModal(true); }}>Edit</Button>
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
                    <div key={r.id} className="card" style={{ borderLeft: '3px solid #1F6E43' }}>
                      <div className="card-title" style={{ marginBottom: 2 }}>{r.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>{r.designType} · {r.department} · v{r.version}</div>
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Completed: {r.completedDate}</div>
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
                { type: 'Review', color: '#0A3E56', icon: '' },
                { type: 'Meeting', color: '#005172', icon: '' },
                { type: 'Deadline', color: '#C4332A', icon: '' },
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
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}>
                        <span>{t.name}</span><span>{t.tasksCompleted} tasks</span>
                      </div>
                      <ProgressBar label="" value={Math.min(100, t.tasksCompleted > 0 ? (t.tasksCompleted / Math.max(...team.map(x => x.tasksCompleted), 1)) * 100 : 0)} color="#0A3E56" />
                    </div>
                  ))}
                  {team.length === 0 && <span style={{ fontSize: 12, color: 'var(--muted)' }}>No data</span>}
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
                          <div style={{ width: '100%', background: 'linear-gradient(180deg,#0A3E56,#0A3E56cc)', borderRadius: '4px 4px 0 0', height: count > 0 ? Math.max(20, (count / max) * 100) : 8, minHeight: 8 }} />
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
                  <div><div style={{ fontWeight: 700, color: '#0A3E56', marginBottom: 4 }}>Requests</div><div>Total: {requests.length}</div><div>Pending: {pendingReqs.length}</div><div>Completed: {completedReqs.length}</div><div>Overdue: {overdueReqs.length}</div></div>
                  <div><div style={{ fontWeight: 700, color: 'var(--fac-primary)', marginBottom: 4 }}>Team</div><div>Members: {totalTeam}</div><div>Active: {activeTeam}</div><div>Total Tasks: {totalTasks}</div><div>Avg Rating: {teamRating}</div></div>
                  <div><div style={{ fontWeight: 700, color: 'var(--fac-accent)', marginBottom: 4 }}>Workload</div><div>Design Types: {new Set(requests.map(r => r.designType)).size}</div><div>Departments: {new Set(requests.map(r => r.department)).size}</div><div>Avg Turnaround: {completedReqs.length > 0 ? Math.round(completedReqs.reduce((s, r) => { const d1 = new Date(r.date); const d2 = new Date(r.completedDate); return s + Math.max(0, (d2.getTime() - d1.getTime()) / 86400000); }, 0) / completedReqs.length) : 0} days</div></div>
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
                <input type="file" multiple className="form-input" style={{ padding: '4px 8px', fontSize: 12 }} onChange={e => {
                  const picked = Array.from(e.target.files || []).map(f => ({ name: f.name, size: f.size, type: f.type }));
                  setReqForm(f => ({ ...f, files: [...f.files, ...picked] }));
                }} />
                {reqForm.files.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                    {reqForm.files.map((file, i) => (
                      <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#00517210', border: '1px solid var(--fac-primary)30', borderRadius: 6, padding: '2px 8px', fontSize: 12, color: 'var(--fac-primary)' }}>
                        <span>{file.name}</span>
                        <span style={{ color: 'var(--muted)' }}>({fmtSize(file.size)})</span>
                        <button type="button" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--fac-danger)', fontSize: 12, padding: 0, lineHeight: 1 }} onClick={() => setReqForm(f => ({ ...f, files: f.files.filter((_, j) => j !== i) }))}>&times;</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="form-actions">
                <Button type="button" variant="secondary" onClick={() => setReqModal(false)}>Cancel</Button>
                <Button type="submit" variant="primary">{reqEdit ? 'Save' : 'Submit'}</Button>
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
