'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useERP } from '@/context/ERPContext';
import { ProgressBar } from '@/components/ui/Progress';
import ModuleHeader from '@/components/ui/ModuleHeader';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import CalendarView from '@/components/ui/CalendarView';
import DeptEmployees from '@/components/ui/DeptEmployees';
import type { CalEventType } from '@/components/ui/CalendarView';
import {
  SOCIAL_MEDIA,
  EventItem, EventTask, EventChecklist, EventVendor,
  EVENT_CATEGORIES, EVENT_STATUSES, GalleryItem,
  loadData, saveData, uid, today, num,
} from '@/data/marketing-data';
import type { Campaign, SocialPost } from '@/data/marketing-data';

/* ─── Constants ─── */
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const LS = 'mkt_';
type Tab = 'overview' | 'dashboard' | 'social' | 'events' | 'gallery' | 'calendar';

const VIEWS: { id: Tab; label: string; icon: string }[] = [
  { id: 'overview', label: 'Overview', icon: '' },
  { id: 'dashboard', label: 'Dashboard', icon: '' },
  { id: 'social', label: 'Social Media', icon: '' },
  { id: 'events', label: 'Events', icon: '' },
  { id: 'gallery', label: 'Gallery', icon: '' },
  { id: 'calendar', label: 'Calendar', icon: '' },
];

const CAMPAIGN_TYPES = ['Event','Digital','Social Media','Print','Outdoor','Partnership'];
const DESIGN_STATUS_COLORS: Record<string, string> = {
  Pending: '#64748B', Assigned: '#005172', 'In Progress': '#A85622',
  'Under Review': '#6E6A28', Approved: '#1A6B4A', Rejected: '#C53030', Completed: '#0D9488',
};
const PHOTO_STATUS_COLORS: Record<string, string> = {
  Scheduled: '#005172', 'On Site': '#A85622', Editing: '#6E6A28',
  Review: '#6366F1', Published: '#1A6B4A', Completed: '#0D9488',
};
const EVENT_STATUS_COLORS: Record<string, string> = {
  Draft: '#64748B', Submitted: '#005172', 'Under Review': '#A85622',
  Approved: '#1A6B4A', Rejected: '#C53030', Completed: '#0D9488',
};

/* ─── Helpers ─── */
const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DEPARTMENTS = ['Administration','Finance','HR','IT','Marketing','Projects','Destination','Exploration','Training','Adventure','Services'];

/* ─── Form State Types ─── */
interface EventForm { name: string; category: string; description: string; date: string; startTime: string; endTime: string; location: string; organizer: string; coordinator: string; expectedParticipants: number; budgetAllocation: number; objectives: string; files?: Attachment[]; filesB?: Attachment[]; filesC?: Attachment[]; }
const EMPTY_EVENT_FORM: EventForm = { name: '', category: 'Adventure Event', description: '', date: '', startTime: '', endTime: '', location: '', organizer: '', coordinator: '', expectedParticipants: 0, budgetAllocation: 0, objectives: '', files: [], filesB: [], filesC: [] };

/* ─── Stats Card ─── */
function StatCard({ label, value, color, icon, onClick }: { label: string; value: string | number; color: string; icon?: string; onClick?: () => void }) {
  return (
    <div className="stat-tile" onClick={onClick} style={{ cursor: onClick ? 'pointer' : 'default', borderTop: `3px solid ${color}` }}>
      <div className="stat-icon">{icon || ''}</div>
      <div className="stat-val" style={{ color }}>{value}</div>
      <div className="stat-lbl">{label}</div>
    </div>
  );
}

/* ─── Status Badge ─── */
function StatusBadge({ status, colorMap }: { status: string; colorMap: Record<string, string> }) {
  const bg = colorMap[status] || '#64748B';
  return <span className="badge" style={{ background: bg + '18', color: bg, border: `1px solid ${bg}30`, fontWeight: 600, fontSize: 10 }}>{status}</span>;
}

/* ─── Priority Badge ─── */
function PriorityBadge({ p }: { p: string }) {
  const m: Record<string, string> = { Low: '#1A6B4A', Medium: '#A85622', High: '#EA580C', Urgent: '#C53030' };
  return <span className="badge" style={{ background: (m[p] || '#64748B') + '18', color: m[p] || '#64748B', border: `1px solid ${(m[p] || '#64748B')}30`, fontWeight: 600, fontSize: 10 }}>{p}</span>;
}

/* ══════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ══════════════════════════════════════════════════════════════ */
export default function Marketing() {
  const { campaigns, socialPosts, addCampaign, updateCampaign, addSocialPost } = useERP();
  const [tab, setTab] = useState<Tab>('overview');
  const [modalOpen, setModalOpen] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [form, setForm] = useState({ name: '', type: 'Event', date: '', budget: '', leads: '0', design: 'Not Started', desc: '', files: [] as Attachment[], filesB: [] as Attachment[], filesC: [] as Attachment[] });
  const [filterMonth, setFilterMonth] = useState(new Date().getMonth() + 1);
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());

  /* ─── Social Media State ─── */
  const [postModal, setPostModal] = useState(false);
  const [postForm, setPostForm] = useState({ country: '', platform: 'Instagram', count: 1, engagement: 0, month: new Date().getMonth() + 1, year: new Date().getFullYear(), description: '', files: [] as Attachment[], filesB: [] as Attachment[], filesC: [] as Attachment[] });

  /* ─── Event State ─── */
  const [events, setEvents] = useState<EventItem[]>(() => loadData('events', []));
  const [eventForm, setEventForm] = useState<EventForm>(EMPTY_EVENT_FORM);
  const [eventModal, setEventModal] = useState(false);
  const [eventEditId, setEventEditId] = useState<string | null>(null);
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [eventDetail, setEventDetail] = useState<string | null>(null);
  const [taskInput, setTaskInput] = useState('');
  const [checklistInput, setChecklistInput] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorService, setVendorService] = useState('');
  const [vendorAmount, setVendorAmount] = useState('');
  const [vendorPaid, setVendorPaid] = useState(false);

  /* ─── Gallery State ─── */
  const [gallery, setGallery] = useState<GalleryItem[]>(() => loadData('gallery', []));
  const [galleryFilter, setGalleryFilter] = useState<string>('all');
  const [gallerySearch, setGallerySearch] = useState('');
  const [galleryType, setGalleryType] = useState<string>('all');

  /* ─── Persist Effects ─── */
  useEffect(() => { saveData('events', events); }, [events]);
  useEffect(() => { saveData('gallery', gallery); }, [gallery]);

  /* ─── Derived Data ─── */
  const totalLeads = campaigns.reduce((s, c) => s + c.leads, 0);
  const totalBudget = campaigns.reduce((s, c) => s + c.budget, 0);
  const totalFollowers = SOCIAL_MEDIA.reduce((s, p) => s + p.followers, 0);
  const designDone = campaigns.length ? Math.round((campaigns.filter(c => c.design === 'Completed').length / campaigns.length) * 100) : 0;
  const filteredPosts = socialPosts.filter(p => p.month === filterMonth && p.year === filterYear);
  const postCountries = [...new Set(filteredPosts.map(p => p.country))];
  const postPlatforms = [...new Set(filteredPosts.map(p => p.platform))];

  const totalEvents = events.length;
  const approvedEvents = events.filter(e => e.status === 'Approved' || e.status === 'Completed').length;
  const totalRevenue = events.reduce((s, e) => s + e.revenue, 0);
  const totalExpenses = events.reduce((s, e) => s + e.budgetSpent, 0);
  const totalParticipants = events.reduce((s, e) => s + e.actualParticipants, 0);
  const eventSuccessRate = totalEvents > 0 ? Math.round((approvedEvents / totalEvents) * 100) : 0;

  const designBadgeColor = (d: string) => d === 'Completed' ? '#1A6B4A' : d === 'In Progress' ? '#A85622' : '#64748B';

  /* ─── Campaign Handlers ─── */
  const openAdd = () => { setEditIdx(null); setForm({ name: '', type: 'Event', date: '', budget: '', leads: '0', design: 'Not Started', desc: '', files: [], filesB: [], filesC: [] }); setModalOpen(true); };
  const openEdit = (idx: number) => {
    const c = campaigns[idx];
    setEditIdx(idx);
    setForm({ name: c.name, type: c.type, date: c.date, budget: String(c.budget), desc: c.desc, design: c.design, leads: String(c.leads), files: (c as any).files || [], filesB: (c as any).filesB || [], filesC: (c as any).filesC || [] });
    setModalOpen(true);
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = { name: form.name, type: form.type, date: form.date, budget: Number(form.budget), spent: 0, leads: Number(form.leads), status: 'Active', design: form.design, desc: form.desc };
    editIdx !== null ? updateCampaign(editIdx, payload) : addCampaign(payload as Campaign);
    setModalOpen(false);
  };

  /* ─── Social Media Handler ─── */
  const submitPost = (e: React.FormEvent) => {
    e.preventDefault();
    addSocialPost({ ...postForm } as SocialPost);
    setPostModal(false);
  };

  /* ─── Event Handlers ─── */
  const openEventModal = (id?: string) => {
    if (id) {
      const e = events.find(x => x.id === id);
      if (e) setEventForm({ name: e.name, category: e.category, description: e.description, date: e.date, startTime: e.startTime, endTime: e.endTime, location: e.location, organizer: e.organizer, coordinator: e.coordinator, expectedParticipants: e.expectedParticipants, budgetAllocation: e.budgetAllocation, objectives: e.objectives, files: (e as any).files || [] });
    } else setEventForm(EMPTY_EVENT_FORM);
    setEventEditId(id || null);
    setEventModal(true);
  };
  const submitEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (eventEditId) {
      setEvents(prev => prev.map(ev => ev.id === eventEditId ? { ...ev, ...eventForm } : ev));
    } else {
      const ev: EventItem = {
        id: uid(), status: 'Draft', budgetSpent: 0, revenue: 0, actualParticipants: 0,
        tasks: [], checklist: [], assignedTeam: [], assignedEquipment: [], assignedVehicles: [],
        vendors: [], googleMap: '', riskAssessment: '',
        ...eventForm,
      };
      setEvents(prev => [ev, ...prev]);
    }
    setEventModal(false);
  };
  const updateEventStatus = (id: string, status: EventItem['status']) => {
    setEvents(prev => prev.map(e => e.id === id ? { ...e, status } : e));
  };
  const addTask = (eventId: string) => {
    if (!taskInput.trim()) return;
    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, tasks: [...e.tasks, { id: uid(), name: taskInput, assignee: '', dueDate: '', status: 'Pending' as const }] } : e));
    setTaskInput('');
  };
  const toggleTask = (eventId: string, taskId: string) => {
    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, tasks: e.tasks.map(t => t.id === taskId ? { ...t, status: t.status === 'Completed' ? 'Pending' as const : 'Completed' as const } : t) } : e));
  };
  const addChecklist = (eventId: string) => {
    if (!checklistInput.trim()) return;
    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, checklist: [...e.checklist, { id: uid(), item: checklistInput, completed: false }] } : e));
    setChecklistInput('');
  };
  const toggleChecklist = (eventId: string, itemId: string) => {
    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, checklist: e.checklist.map(c => c.id === itemId ? { ...c, completed: !c.completed } : c) } : e));
  };
  const addVendor = (eventId: string) => {
    if (!vendorName.trim() || !vendorAmount) return;
    setEvents(prev => prev.map(e => e.id === eventId ? { ...e, vendors: [...e.vendors, { name: vendorName, service: vendorService, amount: Number(vendorAmount), paid: vendorPaid }] } : e));
    setVendorName(''); setVendorService(''); setVendorAmount(''); setVendorPaid(false);
  };

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return events;
    return events.filter(e => e.status === eventFilter);
  }, [events, eventFilter]);

  /* ─── Gallery ─── */
  const addToGallery = (item: GalleryItem) => {
    setGallery(prev => [item, ...prev]);
  };
  const filteredGallery = useMemo(() => {
    let items = gallery;
    if (galleryType !== 'all') items = items.filter(g => g.type === galleryType);
    if (gallerySearch) items = items.filter(g => g.title.toLowerCase().includes(gallerySearch.toLowerCase()) || g.tags.some(t => t.toLowerCase().includes(gallerySearch.toLowerCase())));
    return items;
  }, [gallery, galleryType, gallerySearch]);

  /* ══════════════════════════════════════════════════════════════
     RENDER
     ══════════════════════════════════════════════════════════════ */
  return (
    <div>
      <ModuleHeader moduleId="marketing">
        {campaigns.length > 0 && <span className="badge badge-green">{campaigns.length} Events</span>}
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
                borderBottom: '1px solid var(--card-border)', textAlign: 'left', transition: 'all .15s',
              }}>
                <span>{v.icon}</span><span>{v.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>

          {/* ═══ OVERVIEW TAB ═══ */}
          {tab === 'overview' && (
            <>
              <div className="stat-grid-4" style={{ gap: 12, marginBottom: 20 }}>
                <StatCard label="Events" value={campaigns.length} color="#6E6A28" />
                <StatCard label="Total Leads" value={num(totalLeads)} color="#A85622" />
                <StatCard label="Total Budget" value={'AED ' + num(totalBudget)} color="#4B471A" />
                <StatCard label="Design Completed" value={designDone + '%'} color="#1A6B4A" />
                <StatCard label="Social Followers" value={num(totalFollowers)} color="#005172" />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div className="section-label">Campaigns &amp; Events</div>
                <button className="btn-primary" onClick={openAdd}>+ Add Event</button>
              </div>

              {campaigns.length === 0 && (
                <div className="card" style={{ textAlign: 'center', padding: '32px', color: '#888' }}>
                  No campaigns yet. Add your first event.
                </div>
              )}

              <div className="charts-row-3">
                {campaigns.map((c, idx) => (
                  <div className="card" key={idx}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                      <div>
                        <div className="card-title" style={{ marginBottom: 2 }}>{c.name}</div>
                        <div style={{ fontSize: 12, color: '#888' }}>{c.date} · {c.type}</div>
                      </div>
                      <span className="badge" style={{ background: designBadgeColor(c.design) + '18', color: designBadgeColor(c.design), border: `1px solid ${designBadgeColor(c.design)}30`, fontSize: 11 }}>{c.design}</span>
                    </div>
                    <div style={{ marginBottom: 8 }}>
                      <ProgressBar label={'Budget: AED ' + num(c.budget)} value={c.budget > 0 ? Math.min(100, Math.round((c.spent / c.budget) * 100)) : 0} color="#6E6A28" />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                      <span className="badge" style={{ background: '#A8562218', color: '#A85622', border: '1px solid #A8562230' }}> {c.leads} Leads</span>
                      <button className="btn-sm" onClick={() => openEdit(idx)}>Edit</button>
                    </div>
                    {c.desc && <div style={{ fontSize: 12, color: '#888', marginTop: 8 }}>{c.desc}</div>}
                  </div>
                ))}
              </div>

              <div className="section-label" style={{ marginTop: 28, marginBottom: 12 }}>Social Media Channels</div>
              <div className="charts-row" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
                {SOCIAL_MEDIA.map((sm) => (
                  <div className="card" key={sm.platform} style={{ borderTop: `3px solid ${sm.color}` }}>
                    <div className="card-title">{sm.platform}</div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: sm.color, margin: '6px 0' }}>{num(sm.followers)}</div>
                    <div style={{ fontSize: 12, color: '#888' }}>Followers</div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 10, fontSize: 12 }}>
                      <span>Engagement: <strong>{sm.engagement}%</strong></span>
                      <span>Posts: <strong>{sm.posts}</strong></span>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 28, marginBottom: 12 }}>
                <div className="section-label">Social Posts by Country &amp; Platform</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filterMonth} onChange={e => setFilterMonth(Number(e.target.value))} style={{ width: 100 }}>
                    {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                  </select>
                  <select className="form-select" value={filterYear} onChange={e => setFilterYear(Number(e.target.value))} style={{ width: 90 }}>
                    {[2024, 2025, 2026].map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                </div>
              </div>

              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr className="table-header">
                      <th style={{ textAlign: 'left', padding: '8px 12px' }}>Country</th>
                      {postPlatforms.map(p => <th key={p} style={{ textAlign: 'center', padding: '8px 12px' }}>{p}</th>)}
                      <th style={{ textAlign: 'center', padding: '8px 12px' }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {postCountries.length === 0 ? (
                      <tr><td colSpan={postPlatforms.length + 2} style={{ textAlign: 'center', padding: 24, color: '#888' }}>No posts for this period</td></tr>
                    ) : postCountries.map(country => {
                      const rowPosts = filteredPosts.filter(p => p.country === country);
                      const total = rowPosts.reduce((s, p) => s + p.count, 0);
                      return (
                        <tr key={country} style={{ borderBottom: '1px solid var(--border)' }}>
                          <td style={{ padding: '8px 12px', fontWeight: 500 }}>{country}</td>
                          {postPlatforms.map(platform => {
                            const post = rowPosts.find(p => p.platform === platform);
                            return <td key={platform} style={{ textAlign: 'center', padding: '8px 12px' }}>{post ? post.count : '—'}</td>;
                          })}
                          <td style={{ textAlign: 'center', padding: '8px 12px', fontWeight: 700 }}>{total}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* ═══ DASHBOARD TAB ═══ */}
          {tab === 'dashboard' && (
            <div>
              <DeptEmployees dept="Marketing" />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 20 }}>
                <StatCard label="Total Events" value={totalEvents} color="#005172" onClick={() => setTab('events')} />
                <StatCard label="Total Participants" value={num(totalParticipants)} color="#1A6B4A" />
                <StatCard label="Total Revenue" value={'AED ' + num(totalRevenue)} color="#A85622" />
                <StatCard label="Success Rate" value={eventSuccessRate + '%'} color="#4B471A" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                <div className="card">
                  <div className="card-title">Monthly Events</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 120, padding: '10px 0' }}>
                    {MONTHS.slice(0, 12).map((m, i) => {
                      const count = events.filter(e => new Date(e.date).getMonth() === i && new Date(e.date).getFullYear() === new Date().getFullYear()).length;
                      const monthCounts = events.filter(e => new Date(e.date).getFullYear() === new Date().getFullYear()).reduce((acc, e) => { const mo = new Date(e.date).getMonth(); acc[mo] = (acc[mo] || 0) + 1; return acc; }, {} as Record<number, number>);
                      const max = Math.max(1, ...Object.values(monthCounts));
                      const h = count > 0 ? Math.max(20, (count / max) * 100) : 8;
                      return (
                        <div key={m} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                          <div style={{ width: '100%', background: 'linear-gradient(180deg,#A85622,#A85622cc)', borderRadius: '4px 4px 0 0', height: h, transition: 'height 0.3s', minHeight: 8 }} />
                          <div style={{ fontSize: 8, color: 'var(--muted)', transform: 'rotate(-45deg)', whiteSpace: 'nowrap' }}>{m}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="card">
                  <div className="card-title">Revenue vs Expenses</div>
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center', justifyContent: 'center', height: 120 }}>
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 28, fontWeight: 800, color: '#1A6B4A' }}>AED {num(totalRevenue)}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Total Revenue</div>
                    </div>
                    <div style={{ width: 1, height: 60, background: 'var(--border)' }} />
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 28, fontWeight: 800, color: '#C53030' }}>AED {num(totalExpenses)}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Total Expenses</div>
                    </div>
                    <div style={{ width: 1, height: 60, background: 'var(--border)' }} />
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 28, fontWeight: 800, color: totalRevenue - totalExpenses >= 0 ? '#1A6B4A' : '#C53030' }}>AED {num(totalRevenue - totalExpenses)}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>Profit/Loss</div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="card">
                <div className="card-title">Platform Engagement</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {SOCIAL_MEDIA.map(sm => (
                    <div key={sm.platform}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, color: sm.color }}>{sm.platform}</span>
                        <span>{sm.followers.toLocaleString()} followers · {sm.engagement}%</span>
                      </div>
                      <div style={{ height: 6, background: 'var(--input-bg)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ width: sm.engagement + '%', height: '100%', background: sm.color, borderRadius: 4, transition: 'width 0.5s' }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ═══ SOCIAL MEDIA TAB ═══ */}
          {tab === 'social' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
                {SOCIAL_MEDIA.map(sm => (
                  <StatCard key={sm.platform} label={sm.platform} value={num(sm.followers)} color={sm.color} />
                ))}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div className="section-label">Post Information</div>
                <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => { setPostForm({ country: '', platform: 'Instagram', count: 1, engagement: 0, month: new Date().getMonth() + 1, year: new Date().getFullYear(), description: '', files: [], filesB: [], filesC: [] }); setPostModal(true); }}>+ New Post</button>
              </div>

              <div className="table-wrap">
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr className="table-header">
                      <th style={{ padding: '8px 10px', textAlign: 'left' }}>Country</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Platform</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Posts</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Engagement</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Month</th>
                      <th style={{ padding: '8px 10px', textAlign: 'center' }}>Year</th>
                    </tr>
                  </thead>
                  <tbody>
                    {socialPosts.length === 0 ? (
                      <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No posts yet</td></tr>
                    ) : socialPosts.map((p, i) => (
                      <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 500 }}>{p.country}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.platform}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.count}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.engagement}%</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{MONTHS[p.month - 1]}</td>
                        <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{p.year}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ═══ EVENTS TAB ═══ */}
          {tab === 'events' && (
            <div>
              {eventDetail ? (
                /* ── Event Detail View ── */
                (() => {
                  const ev = events.find(e => e.id === eventDetail);
                  if (!ev) return <div className="card" style={{ textAlign: 'center', padding: 32, color: 'var(--muted)' }}>Event not found</div>;
                  return (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
                        <div>
                          <button className="btn-sm" style={{ marginRight: 8 }} onClick={() => setEventDetail(null)}>← Back</button>
                          <span className="section-label" style={{ margin: 0 }}>{ev.name}</span>
                        </div>
                        <select value={ev.status} onChange={e => updateEventStatus(ev.id, e.target.value as EventItem['status'])}
                          style={{ padding: '6px 12px', borderRadius: 6, border: `1px solid ${EVENT_STATUS_COLORS[ev.status]}30`, background: EVENT_STATUS_COLORS[ev.status] + '10', color: EVENT_STATUS_COLORS[ev.status], fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                          {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                        <div className="card">
                          <div className="card-title">Event Details</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                            <div><strong>Date:</strong> {ev.date} ({ev.startTime} - {ev.endTime})</div>
                            <div><strong>Location:</strong> {ev.location}</div>
                            <div><strong>Category:</strong> {ev.category}</div>
                            <div><strong>Organizer:</strong> {ev.organizer}</div>
                            <div><strong>Coordinator:</strong> {ev.coordinator}</div>
                            <div><strong>Participants:</strong> {ev.actualParticipants} / {ev.expectedParticipants} expected</div>
                            <div><strong>Objectives:</strong> {ev.objectives || '—'}</div>
                          </div>
                        </div>
                        <div className="card">
                          <div className="card-title">Budget &amp; Revenue</div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Allocated:</span><strong>AED {num(ev.budgetAllocation)}</strong></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Spent:</span><strong style={{ color: '#C53030' }}>AED {num(ev.budgetSpent)}</strong></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Revenue:</span><strong style={{ color: '#1A6B4A' }}>AED {num(ev.revenue)}</strong></div>
                            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Profit:</span><strong style={{ color: ev.revenue - ev.budgetSpent >= 0 ? '#1A6B4A' : '#C53030' }}>AED {num(ev.revenue - ev.budgetSpent)}</strong></div>
                          </div>
                          <ProgressBar label="Budget Used" value={ev.budgetAllocation > 0 ? Math.round((ev.budgetSpent / ev.budgetAllocation) * 100) : 0} color="#A85622" />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 20 }}>
                        <div className="card">
                          <div className="card-title">Tasks ({ev.tasks.length})</div>
                          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                            <input className="form-input" style={{ flex: 1, fontSize: 11, padding: '6px 10px' }} placeholder="Add task..." value={taskInput} onChange={e => setTaskInput(e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && addTask(ev.id)} />
                            <button className="btn-sm" onClick={() => addTask(ev.id)}>+</button>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {ev.tasks.map(t => (
                              <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', background: 'var(--row-hover)', borderRadius: 6, fontSize: 11 }}>
                                <input type="checkbox" checked={t.status === 'Completed'} onChange={() => toggleTask(ev.id, t.id)} style={{ cursor: 'pointer' }} />
                                <span style={{ flex: 1, textDecoration: t.status === 'Completed' ? 'line-through' : 'none', color: t.status === 'Completed' ? 'var(--muted)' : 'var(--text-main)' }}>{t.name}</span>
                              </div>
                            ))}
                            {ev.tasks.length === 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>No tasks yet</span>}
                          </div>
                        </div>
                        <div className="card">
                          <div className="card-title">Checklist ({ev.checklist.filter(c => c.completed).length}/{ev.checklist.length})</div>
                          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
                            <input className="form-input" style={{ flex: 1, fontSize: 11, padding: '6px 10px' }} placeholder="Add item..." value={checklistInput} onChange={e => setChecklistInput(e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && addChecklist(ev.id)} />
                            <button className="btn-sm" onClick={() => addChecklist(ev.id)}>+</button>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {ev.checklist.map(c => (
                              <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', background: 'var(--row-hover)', borderRadius: 6, fontSize: 11 }}>
                                <input type="checkbox" checked={c.completed} onChange={() => toggleChecklist(ev.id, c.id)} style={{ cursor: 'pointer' }} />
                                <span style={{ flex: 1, textDecoration: c.completed ? 'line-through' : 'none', color: c.completed ? 'var(--muted)' : 'var(--text-main)' }}>{c.item}</span>
                              </div>
                            ))}
                            {ev.checklist.length === 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>No checklist items</span>}
                          </div>
                        </div>
                      </div>

                      <div className="card" style={{ marginBottom: 20 }}>
                        <div className="card-title">Vendors ({ev.vendors.length})</div>
                        <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                          <input className="form-input" style={{ flex: 1, minWidth: 120, fontSize: 11, padding: '6px 10px' }} placeholder="Vendor name" value={vendorName} onChange={e => setVendorName(e.target.value)} />
                          <input className="form-input" style={{ flex: 1, minWidth: 100, fontSize: 11, padding: '6px 10px' }} placeholder="Service" value={vendorService} onChange={e => setVendorService(e.target.value)} />
                          <input className="form-input" style={{ width: 100, fontSize: 11, padding: '6px 10px' }} placeholder="Amount" type="number" value={vendorAmount} onChange={e => setVendorAmount(e.target.value)} />
                          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                            <input type="checkbox" checked={vendorPaid} onChange={e => setVendorPaid(e.target.checked)} /> Paid
                          </label>
                          <button className="btn-sm" onClick={() => addVendor(ev.id)}>+ Add</button>
                        </div>
                        {ev.vendors.length > 0 && (
                          <div className="table-wrap">
                            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                              <thead>
                                <tr className="table-header">
                                  <th style={{ padding: '6px 10px', textAlign: 'left', fontSize: 10 }}>Vendor</th>
                                  <th style={{ padding: '6px 10px', textAlign: 'left', fontSize: 10 }}>Service</th>
                                  <th style={{ padding: '6px 10px', textAlign: 'right', fontSize: 10 }}>Amount</th>
                                  <th style={{ padding: '6px 10px', textAlign: 'center', fontSize: 10 }}>Paid</th>
                                </tr>
                              </thead>
                              <tbody>
                                {ev.vendors.map((v, i) => (
                                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                                    <td style={{ padding: '6px 10px', fontSize: 11 }}>{v.name}</td>
                                    <td style={{ padding: '6px 10px', fontSize: 11 }}>{v.service}</td>
                                    <td style={{ padding: '6px 10px', textAlign: 'right', fontSize: 11 }}>AED {num(v.amount)}</td>
                                    <td style={{ padding: '6px 10px', textAlign: 'center', fontSize: 11 }}>{v.paid ? '✅' : '❌'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* ── Event List View ── */
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
                    <StatCard label="Total Events" value={totalEvents} color="#005172" />
                    <StatCard label="Approved" value={approvedEvents} color="#1A6B4A" />
                    <StatCard label="Revenue" value={'AED ' + num(totalRevenue)} color="#A85622" />
                    <StatCard label="Participants" value={num(totalParticipants)} color="#4B471A" />
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                    <div className="section-label">All Events</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <select className="form-select" value={eventFilter} onChange={e => setEventFilter(e.target.value)} style={{ width: 130, padding: '6px 10px', fontSize: 11 }}>
                        <option value="all">All</option>
                        {EVENT_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <button className="btn-primary" style={{ fontSize: 11, padding: '6px 14px' }} onClick={() => openEventModal()}>+ New Event</button>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr className="table-header">
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>ID</th>
                          <th style={{ padding: '8px 10px', textAlign: 'left' }}>Event Name</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Category</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Date</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Status</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Budget</th>
                          <th style={{ padding: '8px 10px', textAlign: 'right' }}>Revenue</th>
                          <th style={{ padding: '8px 10px', textAlign: 'center' }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredEvents.length === 0 ? (
                          <tr><td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--muted)' }}>No events</td></tr>
                        ) : filteredEvents.map(ev => (
                          <tr key={ev.id} style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }} onClick={() => setEventDetail(ev.id)}>
                            <td style={{ padding: '8px 10px', fontSize: 10, color: 'var(--muted)' }}>{ev.id.slice(-8)}</td>
                            <td style={{ padding: '8px 10px', fontWeight: 500 }}>{ev.name}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{ev.category}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: 11 }}>{ev.date}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}><StatusBadge status={ev.status} colorMap={EVENT_STATUS_COLORS} /></td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontSize: 11 }}>AED {num(ev.budgetAllocation)}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontSize: 11, color: '#1A6B4A' }}>AED {num(ev.revenue)}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                              <button className="btn-sm" style={{ fontSize: 10, padding: '4px 8px' }} onClick={e => { e.stopPropagation(); openEventModal(ev.id); }}>Edit</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ═══ GALLERY TAB ═══ */}
          {tab === 'gallery' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 18 }}>
                <StatCard label="Total Media" value={gallery.length} color="#005172" />
                <StatCard label="Photos" value={gallery.filter(g => g.type === 'Photo').length} color="#0D9488" />
                <StatCard label="Videos" value={gallery.filter(g => g.type === 'Video').length} color="#EA580C" />
                <StatCard label="Documents" value={gallery.filter(g => ['Certificate','Press Release','Promotional'].includes(g.type)).length} color="#4B471A" />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
                <div className="section-label">Media Gallery</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="form-input" placeholder="Search..." value={gallerySearch} onChange={e => setGallerySearch(e.target.value)} style={{ width: 160, padding: '6px 10px', fontSize: 11 }} />
                  <select className="form-select" value={galleryType} onChange={e => setGalleryType(e.target.value)} style={{ width: 120, padding: '6px 10px', fontSize: 11 }}>
                    <option value="all">All Types</option>
                    <option value="Photo">Photos</option>
                    <option value="Video">Videos</option>
                    <option value="Promotional">Promotional</option>
                    <option value="Certificate">Certificates</option>
                    <option value="Press Release">Press Releases</option>
                  </select>
                </div>
              </div>

              {filteredGallery.length === 0 ? (
                <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
                  <div style={{ fontSize: 14, marginBottom: 8 }}>No media in the gallery yet</div>
                  <div style={{ fontSize: 12 }}>Media will appear here once events have photos, videos, or documents uploaded.</div>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
                  {filteredGallery.map(g => (
                    <div key={g.id} className="card" style={{ padding: 12, overflow: 'hidden' }}>
                      <div style={{ height: 120, background: 'linear-gradient(135deg,#00517220,#A8562220)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 8, fontSize: 28 }}>
                        {g.type === 'Photo' ? '' : g.type === 'Video' ? '' : g.type === 'Certificate' ? '' : ''}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: 11, marginBottom: 2 }}>{g.title}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)' }}>{g.type} · {g.date}</div>
                      <div style={{ display: 'flex', gap: 4, marginTop: 6, flexWrap: 'wrap' }}>
                        {g.tags.slice(0, 3).map(t => <span key={t} className="badge" style={{ background: '#00517210', color: '#005172', fontSize: 8, padding: '2px 6px' }}>{t}</span>)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═══ CALENDAR ═══ */}
          {tab === 'calendar' && (
            <CalendarView
              moduleName="Marketing"
              lsKey="mkt_calendar"
              eventTypes={[
                { type: 'Campaign', color: '#6E6A28', icon: '' },
                { type: 'Event', color: '#A85622', icon: '' },
                { type: 'Post', color: '#005172', icon: '' },
                { type: 'Meeting', color: '#4B471A', icon: '' },
              ]}
            />
          )}
        </div>
      </div>

      {/* ═══ Add/Edit Campaign Modal ═══ */}
      {modalOpen && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{editIdx !== null ? 'Edit Event' : '+ Add Event'}</span>
              <button className="form-close" onClick={() => setModalOpen(false)}></button>
            </div>
            <form className="form-body" onSubmit={handleSubmit}>
              <div className="form-group">
                <label className="form-label">Event Name</label>
                <input className="form-input" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Type</label>
                  <select className="form-select" value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                    {CAMPAIGN_TYPES.map(t => <option key={t}>{t}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Budget (AED)</label>
                  <input type="number" className="form-input" value={form.budget} onChange={e => setForm(f => ({ ...f, budget: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Leads</label>
                  <input type="number" className="form-input" value={form.leads} onChange={e => setForm(f => ({ ...f, leads: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Design Status</label>
                <select className="form-select" value={form.design} onChange={e => setForm(f => ({ ...f, design: e.target.value }))}>
                  {['Not Started','In Progress','Completed'].map(d => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <input className="form-input" value={form.desc} onChange={e => setForm(f => ({ ...f, desc: e.target.value }))} />
              </div>
              <FileUpload files={form.files} setFiles={(fn) => setForm(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files) : fn }))} color="#6E6A28" />
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{editIdx !== null ? 'Save Changes' : 'Add Event'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ New Post Modal ═══ */}
      {postModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">+ New Post</span>
              <button className="form-close" onClick={() => setPostModal(false)}></button>
            </div>
            <form className="form-body" onSubmit={submitPost}>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Country</label>
                  <input className="form-input" value={postForm.country} onChange={e => setPostForm(f => ({ ...f, country: e.target.value }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Platform</label>
                  <select className="form-select" value={postForm.platform} onChange={e => setPostForm(f => ({ ...f, platform: e.target.value }))}>
                    {SOCIAL_MEDIA.map(sm => <option key={sm.platform}>{sm.platform}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Post Count</label>
                  <input type="number" min={1} className="form-input" value={postForm.count} onChange={e => setPostForm(f => ({ ...f, count: Number(e.target.value) }))} required />
                </div>
                <div className="form-group">
                  <label className="form-label">Engagement (%)</label>
                  <input type="number" min={0} max={100} step={0.1} className="form-input" value={postForm.engagement} onChange={e => setPostForm(f => ({ ...f, engagement: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Month</label>
                  <select className="form-select" value={postForm.month} onChange={e => setPostForm(f => ({ ...f, month: Number(e.target.value) }))}>
                    {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Year</label>
                  <select className="form-select" value={postForm.year} onChange={e => setPostForm(f => ({ ...f, year: Number(e.target.value) }))}>
                    {[2024, 2025, 2026].map(y => <option key={y}>{y}</option>)}
                  </select>
                </div>
              </div>
              <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" rows={2} value={postForm.description} onChange={e => setPostForm(f => ({...f, description: e.target.value}))} placeholder="Describe in detail" /></div>
              <FileUpload files={postForm.files} setFiles={(fn) => setPostForm(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files) : fn }))} color="#6E6A28" />
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setPostModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">Add Post</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══ Event Modal ═══ */}
      {eventModal && (
        <div className="modal-overlay">
          <div className="form-window">
            <div className="form-head">
              <span className="form-title">{eventEditId ? 'Edit Event' : '+ New Event'}</span>
              <button className="form-close" onClick={() => setEventModal(false)}></button>
            </div>
            <form className="form-body" onSubmit={submitEvent}>
              <div className="form-group">
                <label className="form-label">Event Name</label>
                <input className="form-input" value={eventForm.name} onChange={e => setEventForm(f => ({ ...f, name: e.target.value }))} required />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Category</label>
                  <select className="form-select" value={eventForm.category} onChange={e => setEventForm(f => ({ ...f, category: e.target.value }))}>
                    {EVENT_CATEGORIES.map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Date</label>
                  <input type="date" className="form-input" value={eventForm.date} onChange={e => setEventForm(f => ({ ...f, date: e.target.value }))} required />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Start Time</label>
                  <input type="time" className="form-input" value={eventForm.startTime} onChange={e => setEventForm(f => ({ ...f, startTime: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">End Time</label>
                  <input type="time" className="form-input" value={eventForm.endTime} onChange={e => setEventForm(f => ({ ...f, endTime: e.target.value }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Location</label>
                <input className="form-input" value={eventForm.location} onChange={e => setEventForm(f => ({ ...f, location: e.target.value }))} />
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Organizer</label>
                  <input className="form-input" value={eventForm.organizer} onChange={e => setEventForm(f => ({ ...f, organizer: e.target.value }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Coordinator</label>
                  <input className="form-input" value={eventForm.coordinator} onChange={e => setEventForm(f => ({ ...f, coordinator: e.target.value }))} />
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Expected Participants</label>
                  <input type="number" className="form-input" value={eventForm.expectedParticipants} onChange={e => setEventForm(f => ({ ...f, expectedParticipants: Number(e.target.value) }))} />
                </div>
                <div className="form-group">
                  <label className="form-label">Budget Allocation (AED)</label>
                  <input type="number" className="form-input" value={eventForm.budgetAllocation} onChange={e => setEventForm(f => ({ ...f, budgetAllocation: Number(e.target.value) }))} />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea className="form-input" rows={3} value={eventForm.description} onChange={e => setEventForm(f => ({ ...f, description: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Objectives</label>
                <textarea className="form-input" rows={2} value={eventForm.objectives} onChange={e => setEventForm(f => ({ ...f, objectives: e.target.value }))} />
              </div>
              <FileUpload files={eventForm.files || []} setFiles={(fn) => setEventForm(p => ({ ...p, files: typeof fn === 'function' ? fn(p.files || []) : fn }))} color="#6E6A28" />
              <div className="form-actions">
                <button type="button" className="btn-cancel" onClick={() => setEventModal(false)}>Cancel</button>
                <button type="submit" className="btn-submit">{eventEditId ? 'Save Changes' : 'Create Event'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
