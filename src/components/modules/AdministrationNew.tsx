'use client';

import { useState, useEffect, useMemo } from 'react';
import { useERP } from '@/context/ERPContext';
import ModuleHeader from '@/components/ui/ModuleHeader';
import './AdministrationNew.css';
import { DashboardMetric, DashboardMetricGrid, DashboardPanel, DashboardSurface, MoreAnalysis } from "@/components/ui/DashboardPrimitives";

type View = 'dashboard' | 'outgoing' | 'incoming' | 'meetings' | 'documents' | 'approvals' | 'reports' | 'calendar' | 'fac-official' | 'my-budget' | 'work-reports' | 'settings';

const VIEWS: { id: View; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'outgoing', label: 'Outgoing Letters', icon: 'send' },
  { id: 'incoming', label: 'Incoming Letters', icon: 'inbox' },
  { id: 'fac-official', label: 'FAC Official Letter', icon: 'file' },
  { id: 'approvals', label: 'Pending Approvals', icon: 'check' },
  { id: 'meetings', label: 'Meetings', icon: 'calendar' },
  { id: 'work-reports', label: 'Work Reports', icon: 'report' },
  { id: 'documents', label: 'Documents', icon: 'doc' },
  { id: 'reports', label: 'Search & Reports', icon: 'chart' },
  { id: 'calendar', label: 'Calendar', icon: 'calendar' },
  { id: 'my-budget', label: 'My Budget', icon: 'budget' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const STATUS_LABELS: Record<string, string> = {
  Draft: 'Draft',
  'Pending Manager Approval': 'Pending Approval',
  Approved: 'Approved',
  Sent: 'Sent',
  Received: 'Received',
  Archived: 'Archived',
  Rejected: 'Rejected',
  'Returned for Correction': 'Returned',
  New: 'New',
};

const PRIORITY_LABELS: Record<string, string> = {
  Low: 'Low',
  Medium: 'Medium',
  High: 'High',
  Urgent: 'Urgent',
};

const STATUS_STYLES: Record<string, string> = {
  Draft: 'p-dr',
  'Pending Manager Approval': 'p-pd',
  Approved: 'p-ok',
  Sent: 'p-sn',
  Received: 'p-sn',
  Archived: 'p-lo',
  Rejected: 'p-hi',
  'Returned for Correction': 'p-pd',
  New: 'p-sn',
};

const PRIORITY_STYLES: Record<string, string> = {
  Low: 'p-lo',
  Medium: 'p-sn',
  High: 'p-hi',
  Urgent: 'p-hi',
};

export default function AdministrationNew() {
  const { currentUser } = useERP();
  const [view, setView] = useState<View>('outgoing');
  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(1);

  // Placeholder stats — will wire to real data on integration
  const stats = {
    total: 30,
    approved: 24,
    pending: 4,
    highPriority: 2,
  };

  const tabs = [
    { id: 'compose', label: 'Compose' },
    { id: 'fac-official', label: 'FAC Official Letter' },
    { id: 'approvals', label: 'Approved' },
    { id: 'outgoing', label: 'Outgoing Letters', active: true },
    { id: 'incoming', label: 'Incoming', count: 16 },
    { id: 'manager', label: 'Manager' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'register', label: 'Register' },
    { id: 'history', label: 'History' },
    { id: 'templates', label: 'Templates' },
    { id: 'archive', label: 'Archive' },
    { id: 'search', label: 'Search' },
  ];

  const sampleLetters: any[] = [
    { id: '1', subject: 'طلب اجتماع لمناقشة مشروع تطوير مناطق التخييم في امارة الفجيرة', description: 'Follow-up meeting requested by the authority', party: 'هيئة الفجيرة للسياحة', ref: 'OUT/009/2026', date: '2026-02-16', priority: 'Medium', status: 'Approved', hasAttachment: true },
    { id: '2', subject: 'طلب تصريح فعالية — سباق الجري الجبلي', description: 'Event permit · Jabal Al Hamri trail run', party: 'بلدية الفجيرة', ref: 'OUT/014/2026', date: '2026-02-20', priority: 'High', status: 'Pending Manager Approval', hasAttachment: true },
    { id: '3', subject: 'موافقة على خطة السلامة — برنامج التسلق الصيفي', description: 'Safety plan approval · climbing programme', party: 'وزارة الاقتصاد والسياحة', ref: 'OUT/021/2026', date: '2026-02-25', priority: 'Medium', status: 'Approved', hasAttachment: false },
    { id: '4', subject: 'دعوة للمشاركة في معرض الفجيرة للسياحة الدولي', description: 'Invitation · international tourism exhibition', party: 'غرفة تجارة وصناعة الفجيرة', ref: 'OUT/027/2026', date: '2026-03-02', priority: 'Low', status: 'Draft', hasAttachment: true },
    { id: '5', subject: 'تعميم بشأن تحديث دليل الإرشاد السياحي المعتمد', description: 'Circular · updated guiding handbook', party: 'مراكز التدريب المعتمدة', ref: 'OUT/033/2026', date: '2026-03-09', priority: 'Medium', status: 'Approved', hasAttachment: true },
  ];

  const filteredLetters = useMemo(() => {
    let out = sampleLetters;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      out = out.filter(l => (l.subject + l.ref + l.party).toLowerCase().includes(q));
    }
    if (statusFilter !== 'All') {
      out = out.filter(l => l.status === statusFilter);
    }
    return out;
  }, [searchQuery, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredLetters.length / 5));
  const pageLetters = filteredLetters.slice((page - 1) * 5, page * 5);

  return (
    <div className="adm-lt-root">
      <ModuleHeader
        moduleId="administration"
        title="Administration"
        subtitle="Central coordination for letters, meetings, budgets, and work reports"
      >
        <div className="adm-lt-hd__tot">
          <span className="t"><b className="num">{stats.total}</b> total</span>
          <span className="t"><b className="num">{stats.approved}</b> approved</span>
          <span className="t"><b className="num">{stats.pending}</b> pending / draft</span>
          <span className="t"><b className="num">{stats.highPriority}</b> high priority</span>
        </div>
      </ModuleHeader>
      <div className="adm-lt-hd">
        <div className="adm-lt-tabs">
          {tabs.map(t => (
            <div key={t.id} className={`adm-lt-tab ${t.active ? 'on' : ''}`} onClick={() => setView((t.id as any))}>
              {t.label}{t.count && <span className="cnt num">{t.count}</span>}
            </div>
          ))}
        </div>
      </div>

      <div className="adm-lt-body">
        {/* Toolbar */}
        <div className="adm-lt-bar">
          <div className="adm-lt-seg">
            <div>Outgoing <span className="num">(0)</span></div>
            <div className="on">All <span className="num">(30)</span></div>
          </div>
          <span style={{ fontSize: '12.5px', fontWeight: 600, color: '#6E6850' }}>Showing <b style={{ color: 'var(--fac-text)' }}>{pageLetters.length}</b> of <b style={{ color: 'var(--fac-text)' }}>{filteredLetters.length}</b> letters</span>
          <button className="adm-lt-btn-pri">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Create Official Letter
          </button>
        </div>

        {/* Search / Filters */}
        <div className="adm-lt-search-card">
          <div className="adm-lt-srow">
            <div className="fld">
              <label>Search</label>
              <div className="inp">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input type="text" placeholder="Letter no, subject, sender, recipient, keywords…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
              </div>
            </div>
            <div className="fld">
              <label>Type</label>
              <div className="inp"><b>All types</b><svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8574" strokeWidth="2.4"><polyline points="6 9 12 15 18 9"/></svg></div>
            </div>
            <div className="fld">
              <label>Status</label>
              <div className="inp"><b>{statusFilter === 'All' ? 'All statuses' : statusFilter}</b><svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8574" strokeWidth="2.4"><polyline points="6 9 12 15 18 9"/></svg></div>
            </div>
            <div className="fld">
              <label>Date</label>
              <div className="inp"><b>{periodFilter === 'All' ? 'Any date' : periodFilter}</b><svg className="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8A8574" strokeWidth="2.4"><polyline points="6 9 12 15 18 9"/></svg></div>
            </div>
            <button className="more">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46"/></svg>
              More filters
            </button>
          </div>
          <div className="adm-lt-meta">
            <span className="show">Showing <b className="num">{pageLetters.length}</b> of <b className="num">{filteredLetters.length}</b> letters</span>
            <span className="rows">Rows <span className="sel num">25<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><polyline points="6 9 12 15 18 9"/></svg></span></span>
            <span className="exp xls"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>Excel</span>
            <span className="exp pdf"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>PDF</span>
          </div>
        </div>

        {/* Stats */}
        <div className="adm-lt-stats">
          <div className="stat c-ocean"><div className="lab">Total</div><div className="val num">{stats.total}</div></div>
          <div className="stat c-green"><div className="lab">Approved</div><div className="val num">{stats.approved}</div></div>
          <div className="stat c-sunset"><div className="lab">Pending / Draft</div><div className="val num">{stats.pending}</div></div>
          <div className="stat c-ink"><div className="lab">High Priority</div><div className="val num">{stats.highPriority}</div></div>
        </div>

        {/* Table */}
        <div className="adm-lt-table-wrap" data-column-resize="off">
          <table className="letters">
            <thead><tr>
              <th style={{ width: 36 }}>#</th>
              <th>Subject</th>
              <th style={{ width: 56 }}>Attach.</th>
              <th>Party</th>
              <th>Reference No.</th>
              <th>Date</th>
              <th>Priority</th>
              <th>Status</th>
              <th style={{ width: 130 }}>Actions</th>
            </tr></thead>
            <tbody>
              {pageLetters.map((l, i) => (
                <tr key={l.id}>
                  <td className="num">{page * 5 - 5 + i + 1}</td>
                  <td>
                    <div className="subj ar" dir="rtl" style={{ textAlign: 'left' }}>{l.subject}<small>{l.description}</small></div>
                  </td>
                  <td>{l.hasAttachment ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8A8574" strokeWidth="2"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 1 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> : '—'}</td>
                  <td className="ar" dir="rtl" style={{ textAlign: 'left' }}>{l.party}</td>
                  <td className="ref num">{l.ref}</td>
                  <td className="num">{l.date}</td>
                  <td><span className={`pill ${PRIORITY_STYLES[l.priority]}`}><span className="dot"></span>{PRIORITY_LABELS[l.priority]}</span></td>
                  <td><span className={`pill ${STATUS_STYLES[l.status]}`}><span className="dot"></span>{STATUS_LABELS[l.status]}</span></td>
                  <td><div className="acts">
                    <span className="icobtn" title="View"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg></span>
                    <span className="icobtn" title="Print"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg></span>
                    <span className="icobtn" title="Delete"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></span>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="adm-lt-pgr">
            <span className="pg"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><polyline points="15 18 9 12 15 6"/></svg></span>
            {Array.from({ length: pageCount }, (_, i) => i + 1).map(p => (
              <span key={p} className={`pg ${page === p ? 'on' : ''} num`}>{p}</span>
            ))}
            <span className="pg"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><polyline points="9 18 15 12 9 6"/></svg></span>
          </div>
        </div>
      </div>
    </div>
  );
}
