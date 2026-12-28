'use client';

import DeptHome, { isLegacyView } from '@/components/ui/DeptHome';
import { ADMINISTRATION_VIEWS as VIEWS, type AdministrationView as View } from '@/data/administration-navigation';
import { ADMINISTRATION_VIEWS as VIEW_MAP_OBJ } from '@/data/administration-navigation';
const VIEW_MAP: Record<string, View> = Object.fromEntries(VIEW_MAP_OBJ.map(v => [v.id, v.id]));
import { useModuleView } from '@/lib/use-module-view';
import { navigateTo } from '@/lib/erp-routes';

import { useState, useEffect, useMemo, Fragment } from 'react';
import { useERP } from '@/context/ERPContext';
import PageActionBar from '@/components/ui/PageActionBar';
import ModuleHeader from '@/components/ui/ModuleHeader';
import DeptEmployees from '@/components/ui/DeptEmployees';
import { Button, IconButton, ExportButton } from '@/components/ui/FAC360Buttons';

import BudgetSummaryCard from '@/components/ui/BudgetSummaryCard';
import EnterpriseBudgetModule from '@/components/modules/EnterpriseBudgetModule';
import {
  INITIAL_MEETINGS, INITIAL_DOCUMENTS,
  INITIAL_ADMIN_TASKS, INITIAL_ADMIN_NOTIFS,
  ADMIN_STAFF, ORG_DEPARTMENTS as STATIC_ORG_DEPARTMENTS, generateLetterNo,
} from '@/data/administration';
import { useServerDataset } from '@/lib/use-server-dataset';
import { useCoveringFor } from '@/hooks/useCoveringFor';
import { decidesLetter, letterErrorText, mayReadLetter } from '@/lib/letter-rules';
import {
  ADMIN_TABLES, ADMIN_LS,
  adminLetterCodec, adminMeetingCodec, adminDocumentCodec,
  adminActionItemCodec, adminRecordClassCodec,
  seedAdvancedLetters, toAdvancedLetter,
} from '@/lib/admin-datasets';
import FilterToolbar from './letters/FilterToolbar';
import {
  type LetterFilters, type SortState, type SortKey,
  EMPTY_FILTERS, DEFAULT_SORT,
  applyLetterFilters, sortLetters, paginate, pageWindow,
  isFilterActive, isOverdue, canViewConfidential,
} from '@/lib/letter-filters';
import type {
  AdminLetter, AdminMeeting, AdminDocument, AdminTask,
  AdminAttachment, AdminComment, AdminNotification, AdminActionItem,
  AdminRecordClass, AdvancedLetter,
} from '@/types';
import CalendarView from '@/components/ui/CalendarView';
import FileUpload, { Attachment } from '@/components/ui/FileUpload';
import { useAdminDeptNames } from '@/hooks/useAdminDepts';
import FACOfficialLetters from './FACOfficialLetters';
import OfficialLetters from './OfficialLetters';
import LetterShell from './letters/LetterShell';
import MinutesOfMeeting from './meetings/MinutesOfMeeting';
import { sanitizeRichHtml } from '@/lib/crypto';
import { printContent } from '@/lib/print';
import { isActionOverdue, momMeetingStatus } from '@/lib/mom';
import { DashboardPanel, DashboardSurface } from "@/components/ui/DashboardPrimitives";
import Modal from '@/components/ui/Modal';
import FacKpiCards from '@/components/ui/FacKpiCards';
import AdminOverview from './administration/AdminOverview';
import AdminDashboardV2 from './administration/AdminDashboardV2';
import AdminMyBudgetV2 from './administration/AdminMyBudgetV2';
import AdminOutgoingV2 from './administration/AdminOutgoingV2';
import AdminIncomingV2 from './administration/AdminIncomingV2';
import AdminFacLettersV2 from './administration/AdminFacLettersV2';
import AdminApprovalsV2 from './administration/AdminApprovalsV2';
import AdminMeetingsV2 from './administration/AdminMeetingsV2';
import AdminDocumentsV2 from './administration/AdminDocumentsV2';
import AdminSearchV2 from './administration/AdminSearchV2';
import AdminCalendarV2 from './administration/AdminCalendarV2';
import AdminRecordsV2 from './administration/AdminRecordsV2';
import { AdminProvider, type AdminData } from './administration/desk/shared';
import { OfficeProvider } from './administration/desk/useOffice';
import { ApprovalsTab, DashboardTab, TodayTab } from './administration/desk/Desk';
import { AllLetters, IncomingLetters, OfficialFacLetters, OutgoingLetters } from './administration/desk/Letters';
import { LetterPage } from './administration/desk/LetterPage';
import { CodesAutomation, TemplatesContacts } from './administration/desk/LetterSetup';
import { ActionsTab, CommitteesTab, MeetingRecord, MeetingsTab, RoomsTab } from './administration/desk/Meetings';
import { ByDepartment, FollowUp, MyDirectives, PapersTab } from './administration/desk/Directives';
import { CalendarTab, TravelTab, VisitorsTab } from './administration/desk/Calendar';
import { ContractsTab, LibraryTab, RecordsTab, SearchTab } from './administration/desk/Documents';
import { BudgetOverview, BudgetPlanTab, BudgetRequests, BudgetTransfers } from './administration/desk/Budget';

/** The tabs of the seven pages. The page before this one is still there under ?legacy=1. */
const DESK: Record<View, () => React.ReactNode> = {
  desk: () => <TodayTab />, approvals: () => <ApprovalsTab />, 'my-directives': () => <MyDirectives />, dashboard: () => <DashboardTab />,
  letters: () => <AllLetters />, incoming: () => <IncomingLetters />, 'outgoing-letters': () => <OutgoingLetters />, 'fac-official': () => <OfficialFacLetters />, write: () => <LetterPage />, templates: () => <TemplatesContacts />, codes: () => <CodesAutomation />,
  meetings: () => <MeetingsTab />, 'meeting-record': () => <MeetingRecord />, actions: () => <ActionsTab />, committees: () => <CommitteesTab />, rooms: () => <RoomsTab view="rooms" />,
  directives: () => <FollowUp />, decisions: () => <PapersTab kind="decisions" />, circulars: () => <PapersTab kind="circulars" />, 'by-department': () => <ByDepartment />,
  calendar: () => <CalendarTab />, visitors: () => <VisitorsTab />, 'room-plan': () => <RoomsTab view="room-plan" />, travel: () => <TravelTab />,
  documents: () => <LibraryTab />, contracts: () => <ContractsTab />, records: () => <RecordsTab />, reports: () => <SearchTab />,
  'my-budget': () => <BudgetOverview />, 'budget-requests': () => <BudgetRequests />, transfers: () => <BudgetTransfers />, 'budget-plan': () => <BudgetPlanTab />,
  outgoing: () => <OutgoingLetters />, official: () => <OfficialFacLetters />, facfiles: () => <OfficialFacLetters />,
};


/* Views grouped under one sidebar entry become tabs above the content. */
const VIEW_TABS: Partial<Record<View, { id: View; label: string }[]>> = {
  dashboard: [
    { id: 'dashboard', label: 'Overview' },
    { id: 'calendar', label: 'Calendar' },
  ],

};

const ROUTABLE_VIEWS: { id: View }[] = [...VIEWS, { id: 'official' }, { id: 'facfiles' }];

const VIEW_PARENT: Partial<Record<View, View>> = {
  calendar: 'dashboard',
  incoming: 'outgoing-letters',
  'fac-official': 'outgoing-letters',
  outgoing: 'outgoing-letters',
  official: 'outgoing-letters',
  letters: 'outgoing-letters',
  facfiles: 'outgoing-letters',
};

const loadPersisted = <T,>(key: string, fallback: T): T => {
  if (typeof window === 'undefined') return fallback;
  try { const s = localStorage.getItem(key); return s ? JSON.parse(s) as T : fallback; } catch { return fallback; }
};
const savePersisted = (key: string, data: unknown) => {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(key, JSON.stringify(data)); } catch {}
};

const LS = { LETTERS: 'admin_letters', MEETINGS: 'admin_meetings', DOCS: 'admin_docs', TASKS: 'admin_tasks', NOTIFS: 'admin_notifs', ACTIONS: 'admin_action_items' };

/* The old screens for the rebuilt views stay in this file, unreachable, until
   the owner says they can go. The rebuilt page renders above each one. */
const LEGACY_VIEWS = false;

const priorityColor = (p: string) => ({ Low: '#767266', Medium: '#7A3B13', High: '#C46A34', Urgent: '#A32A22' }[p] || '#888');
const statusColor = (s: string) => ({
  Draft: '#767266', 'Pending Manager Approval': '#005172', Approved: '#1F6E43',
  Sent: '#126B93', Archived: '#7A3B13', Rejected: '#A32A22',
  'Returned for Correction': '#C46A34', Resubmitted: '#126B93',
}[s] || '#888');

/* ── Bilingual register badge helpers (same visual language as the letters register) ── */
const corrStatusLabel = (s: string, isAr = false) => {
  if (!isAr) return s || '—';
  return ({
    Draft: 'مسودة', 'Pending Manager Approval': 'قيد الاعتماد', Approved: 'معتمد',
    Rejected: 'مرفوض', Sent: 'مُرسل', Received: 'مُستلم', Completed: 'مكتمل',
    'Returned for Correction': 'معاد للتصحيح', Resubmitted: 'أُعيد تقديمه',
    New: 'جديد', Archived: 'مؤرشف',
  }[s] || s || '—');
};
const corrStatusClass = (s: string) => ({
  Approved: 'corr-st-approved', Completed: 'corr-st-approved',
  'Pending Manager Approval': 'corr-st-pending', 'Returned for Correction': 'corr-st-pending', Draft: 'corr-st-draft',
  Rejected: 'corr-st-rejected',
  Sent: 'corr-st-sent', Received: 'corr-st-sent', New: 'corr-st-sent', Resubmitted: 'corr-st-sent',
  Archived: 'corr-st-archived',
}[s] || 'corr-st-draft');
const corrPriorityLabel = (p: string, isAr = false) => {
  if (!isAr) return p || '—';
  return ({ Low: 'منخفضة', Medium: 'متوسطة', High: 'عالية', Urgent: 'عاجلة' }[p] || p || '—');
};
const corrPriorityClass = (p: string) => ({
  Low: 'corr-pri-low', Medium: 'corr-pri-medium', High: 'corr-pri-high', Urgent: 'corr-pri-urgent',
}[p] || 'corr-pri-medium');

const statusBadge = (s: string) => {
  const m: Record<string, string> = {
    Draft: 'badge-gray', 'Pending Manager Approval': 'badge-gold', Approved: 'badge-green',
    Sent: 'badge-blue', Archived: 'badge-gray', Rejected: 'badge-red',
    'Returned for Correction': 'badge-burnt', Resubmitted: 'badge-teal',
    Scheduled: 'badge-blue', Confirmed: 'badge-teal', 'In Progress': 'badge-burnt',
    Completed: 'badge-green', 'Minutes Pending': 'badge-gold', Submitted: 'badge-purple',
    Closed: 'badge-gray', Cancelled: 'badge-gray',
  };
  return <span className={`badge ${m[s] || 'badge-gray'}`} style={{ fontSize: 12 }}>{s}</span>;
};

const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const today = () => new Date().toISOString().slice(0, 10);

export default function Administration() {
  const { currentUser, focusRequestId, setFocusRequestId, lang } = useERP();
  const isArMain = lang === 'ar';
  const [view, setView, viewHref] = useModuleView<View>('administration', 'dashboard', ROUTABLE_VIEWS, { view: 'outgoing-letters', slug: 'outgoing' }, undefined, VIEW_MAP);


  useEffect(() => {
    if (focusRequestId && (focusRequestId.startsWith('ADV-') || focusRequestId.startsWith('INC-'))) {
      if (focusRequestId.startsWith('INC-')) navigateTo('/administration/incoming?open=' + encodeURIComponent(focusRequestId));
      else navigateTo('/administration/write?letter=' + encodeURIComponent(focusRequestId));
      setFocusRequestId('');
    }
  }, [focusRequestId]);
  const letterSeed = useMemo(() => seedAdvancedLetters(), []);
  const [outgoingEditor, setOutgoingEditor] = useState<string | null>(null);
  const [facEditor, setFacEditor] = useState<string | null>(null);
  /* The letter editor keeps its own copy: this list waits while it is open, and is read again when it closes. */
  const { rows: allLetters, setRows: setLetters, syncError: letterError, clearSyncError: clearLetterError } = useServerDataset<AdvancedLetter>(
    ADMIN_TABLES.LETTERS, ADMIN_LS.LETTERS, letterSeed, adminLetterCodec, { live: view !== 'write' && outgoingEditor === null && facEditor === null });
  const covering = useCoveringFor(currentUser?.username);
  /* The server already leaves out confidential letters; this also covers a copy this browser still holds. */
  const letters = useMemo(() => allLetters.filter(letter => mayReadLetter(letter, currentUser) || decidesLetter(letter, currentUser, covering)), [allLetters, currentUser, covering]);
  const { rows: meetings, setRows: setMeetings, syncError: meetingError, clearSyncError: clearMeetingError } = useServerDataset<AdminMeeting>(
    ADMIN_TABLES.MEETINGS, ADMIN_LS.MEETINGS, INITIAL_MEETINGS, adminMeetingCodec);
  const { rows: docs, setRows: setDocs, syncError: documentSyncError, clearSyncError: clearDocumentError } = useServerDataset<AdminDocument>(
    ADMIN_TABLES.DOCUMENTS, ADMIN_LS.DOCUMENTS, INITIAL_DOCUMENTS, adminDocumentCodec);
  const [documentError, setDocumentError] = useState('');
  const [reportError, setReportError] = useState('');
  const [exportingReport, setExportingReport] = useState(false);
  const [tasks, setTasks] = useState<AdminTask[]>(() => loadPersisted(LS.TASKS, INITIAL_ADMIN_TASKS));
  const [notifs, setNotifs] = useState<AdminNotification[]>(() => loadPersisted(LS.NOTIFS, INITIAL_ADMIN_NOTIFS));
  /* Action items used to live only in this browser. The hook seeds from that
     browser copy, then reads and writes the server table, so nothing is lost. */
  const { rows: actionItems, setRows: setActionItems } = useServerDataset<AdminActionItem>(
    ADMIN_TABLES.ACTION_ITEMS, ADMIN_LS.ACTION_ITEMS, loadPersisted<AdminActionItem[]>(LS.ACTIONS, []), adminActionItemCodec);
  const { rows: recordClasses, setRows: setRecordClasses } = useServerDataset<AdminRecordClass>(
    ADMIN_TABLES.RECORD_CLASSES, ADMIN_LS.RECORD_CLASSES, [], adminRecordClassCodec);
  const [showForm, setShowForm] = useState<'letter' | 'incoming' | 'meeting' | 'document' | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');
  const [meetingSubView, setMeetingSubView] = useState<'calendar' | 'history' | 'actions'>('calendar');
  const [minutesId, setMinutesId] = useState<string | null>(null);

  useEffect(() => { savePersisted(LS.TASKS, tasks); }, [tasks]);
  useEffect(() => { savePersisted(LS.NOTIFS, notifs); }, [notifs]);
  useEffect(() => { if (documentSyncError) setDocumentError(documentSyncError); }, [documentSyncError]);

  const isManager = canViewConfidential(currentUser?.role);
  const isAdmin = currentUser?.dept === 'Administration' || currentUser?.role === 'Super Admin';

  const visibleLetters = letters;
  const pendingApprovals = visibleLetters.filter(letter =>
    (letter.status === 'Pending Manager Approval' || letter.status === 'Resubmitted') && decidesLetter(letter, currentUser, covering)
  );
  const myLetters = isAdmin ? visibleLetters : visibleLetters.filter(l => l.createdBy === currentUser?.username);
  const upcomMeetings = meetings.filter(m => m.status === 'Scheduled' || m.status === 'Confirmed' || m.status === 'In Progress');
  const unreadNotifs = notifs.filter(n => !n.read).length;

  const dashboardLetters = (view === 'dashboard' || view === 'reports')
    ? new Map<string, AdvancedLetter>(visibleLetters.map(letter => [letter.id, letter]))
    : null;
  const correspondence = Array.from(dashboardLetters?.values() ?? [])
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const activeLetters = correspondence.filter(letter =>
    !letter.archivedAt && !['Archived', 'Sent', 'Completed', 'Rejected'].includes(letter.status)
  );
  const letterSummary = [
    { label: 'Active letters', count: activeLetters.length, color: 'var(--ocean-blue)' },
    { label: 'Approved', count: correspondence.filter(letter => letter.status === 'Approved' && !letter.archivedAt).length, color: 'var(--mountain-green)' },
    { label: 'Overdue', count: activeLetters.filter(letter => isOverdue(letter)).length, color: 'var(--desert-sunset)' },
    { label: 'Pending', count: activeLetters.filter(letter => letter.status === 'Pending Manager Approval' || letter.status === 'Resubmitted').length, color: 'var(--ocean-mid)' },
  ];

  /* FAC KPI workflow cards (fac-kpi-cards.html) — counts derived from the module's live data. */
  const facKpi = {
    lettersAwaitingApproval: correspondence.filter(l =>
      ['Pending Manager Approval', 'Resubmitted', 'Submitted'].includes(l.status) && !l.archivedAt
    ).length,
    urgentCorrespondence: correspondence.filter(l =>
      ['Urgent', 'High'].includes(l.priority) && !['Archived', 'Sent', 'Completed', 'Rejected'].includes(l.status)
    ).length,
    returnedCorrespondence: correspondence.filter(l =>
      ['Returned', 'Returned for Correction'].includes(l.status) && !l.archivedAt
    ).length,
    openActionItems: actionItems.filter(a =>
      ['Pending', 'In Progress', 'Open'].includes(a.status)
    ).length,
    overdueActionItems: actionItems.filter(a => isActionOverdue(a)).length,
    meetingsNeedingMinutes: meetings.filter(m =>
      ['Minutes Pending', 'Minutes Draft'].includes(m.status)
    ).length,
    meetingsAwaitingApproval: meetings.filter(m =>
      ['Pending Approval', 'Submitted'].includes(m.status)
    ).length,
  };
  const facKpiOnClick = (key: string) => {
    switch (key) {
      case 'lettersAwaitingApproval': setView('approvals'); break;
      case 'urgentCorrespondence': case 'returnedCorrespondence': setView('outgoing-letters'); break;
      case 'openActionItems': case 'overdueActionItems': setView('meetings'); break;
      case 'meetingsNeedingMinutes': case 'meetingsAwaitingApproval': setView('meetings'); break;
    }
  };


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
      // Merge over the stored record so the rich body/signatures/audit trail
      // written by the letter editor are not dropped by this lighter form.
      setLetters(prev => prev.map(l => l.id !== editingId ? l : l.direction === 'Incoming'
        // The incoming form knows only these fields; the date received, stage, comments and scans stay as they are.
        ? { ...l, subject: letter.subject, senderName: letter.senderName, referenceNo: letter.referenceNo, assignTo: letter.assignTo, priority: letter.priority, description: letter.description, attachments: [...l.attachments, ...letter.attachments] }
        : { ...l, ...letter }));
      addAuditNotif('letter', `Letter "${letter.subject}" updated`);
    } else {
      setLetters(prev => [{ ...toAdvancedLetter(letter), id: (letter.direction === 'Incoming' ? 'INC-' : 'ADV-') + crypto.randomUUID(), letterNo: '' }, ...prev]);
      addAuditNotif('letter', `New letter "${letter.subject}" created`);
    }
    setShowForm(null); setEditingId(null);
  };

  const handleApprove = (id: string) => {
    if (!isManager || !pendingApprovals.some(letter => letter.id === id)) return;
    setLetters(prev => prev.map(l => l.id === id ? {
      ...l, status: 'Approved', approvedBy: currentUser?.name,
      approvalDate: today(), comments: [...l.comments, { id: `C-${Date.now()}`, user: currentUser?.username || '', userName: currentUser?.name || '', text: 'Approved ', date: now() }],
    } : l));
    addAuditNotif('approved', `Letter approved by ${currentUser?.name}`);
  };

  const handleReject = (id: string) => {
    if (!isManager || !pendingApprovals.some(letter => letter.id === id)) return;
    const reason = prompt('Reason for rejection:');
    if (!reason) return;
    setLetters(prev => prev.map(l => l.id === id ? {
      ...l, status: 'Rejected', comments: [...l.comments, { id: `C-${Date.now()}`, user: currentUser?.username || '', userName: currentUser?.name || '', text: `Rejected: ${reason}`, date: now() }],
    } : l));
    addAuditNotif('rejected', `Letter rejected by ${currentUser?.name}: ${reason}`);
  };

  const handleReturnForCorrection = (id: string) => {
    if (!isManager || !pendingApprovals.some(letter => letter.id === id)) return;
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

  /**
   * Full Minutes-of-Meeting save: writes the meeting record (with the
   * structured minutes document, attendance, agenda and workflow state) and
   * syncs the action items belonging to this meeting with the existing
   * action-items store — rows are replaced for this meeting only.
   */
  const handleSaveMoM = (meeting: AdminMeeting, actionsForThisMeeting: AdminActionItem[]) => {
    const ts = new Date().toISOString().replace('T', ' ').slice(0, 16);
    const savedMinutes = meeting.minutes || meeting.mom?.summary || '';
    setMeetings(prev => prev.map(m => {
      if (m.id !== meeting.id) return m;
      const merged: AdminMeeting = {
        ...meeting,
        // keep legacy inline minutes/notes readable from the old views
        minutes: savedMinutes,
        notes: savedMinutes || m.notes,
        history: [...(meeting.history || []), { action: `Minutes ${meeting.mom?.status === 'None' ? '' : `(${meeting.mom?.status}) `}Saved`, user: currentUser?.name || '', date: ts }],
      };
      // translate the MoM workflow state to the legacy calendar status
      const mapped = meeting.mom ? momMeetingStatus(meeting.mom.status, m.status) : m.status;
      if (mapped) merged.status = mapped;
      return merged;
    }));
    // Action-item sync: replace the rows for this meeting, keep every other meeting's rows.
    setActionItems(prev => [
      ...actionsForThisMeeting.map(a => ({ ...a, meetingId: meeting.id })),
      ...prev.filter(a => a.meetingId !== meeting.id),
    ]);
    addAuditNotif('meeting', `Minutes of Meeting ${meeting.refNo || ''} for "${meeting.title}" — ${meeting.mom?.status || 'saved'}`);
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

  const handleSaveDocument = (doc: AdminDocument) => {
    const nextDoc = { ...doc, id: editingId || 'D-' + crypto.randomUUID(), uploadedBy: currentUser?.name || '' };
    const next = editingId ? docs.map(existing => existing.id === editingId ? nextDoc : existing) : [nextDoc, ...docs];
    setDocs(next);
    setDocumentError('');
    setShowForm(null);
    setEditingId(null);
  };

  const reportSheets: Record<string, () => (string | number)[][]> = {
    'Correspondence Log': () => [
      ['Reference', 'Subject', 'Direction', 'Date', 'Sender', 'Recipient', 'Priority', 'Status'],
      ...correspondence.map(l => [l.letterNo, l.subject, l.direction, l.date, l.senderName || l.createdByName, l.recipient, l.priority, l.status]),
    ],
    'Approval Summary Report': () => [
      ['Status', 'Count'],
      ...Array.from(new Set(correspondence.map(l => l.status))).map(status =>
        [status, correspondence.filter(l => l.status === status).length]),
    ],
    'Meetings Overview': () => [
      ['Title', 'Date', 'Time', 'Status', 'Organizer', 'Attended', 'Invited'],
      ...meetings.map(m => [m.title, m.date, m.time, m.status, m.organizer, m.attendance?.length ?? 0, m.participants?.length ?? 0]),
    ],
    'Document Inventory': () => [
      ['Name', 'Type', 'Category', 'Size (bytes)', 'Uploaded by', 'Date', 'Status'],
      ...docs.map(d => [d.name, d.type, d.category, d.size, d.uploadedBy, d.uploadDate, d.status]),
    ],
    'Department Performance': () => [
      ['Indicator', 'Count'], ['Active letters', activeLetters.length],
      ['Letters overdue', activeLetters.filter(l => isOverdue(l)).length],
      ['Tasks', tasks.length], ['Tasks completed', tasks.filter(t => t.status === 'Completed').length],
      ['Action items', actionItems.length], ['Action items completed', actionItems.filter(a => a.status === 'Completed').length],
    ],
  };

  const exportReport = async (title: string) => {
    setReportError('');
    setExportingReport(true);
    try {
      const XLSX = await import('xlsx');
      const workbook = XLSX.utils.book_new();
      for (const name of title === 'Export All Reports' ? Object.keys(reportSheets) : [title]) {
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(reportSheets[name]()), name);
      }
      XLSX.writeFile(workbook, 'administration-' + title.toLowerCase().replaceAll(' ', '-') + '-' + today() + '.xlsx');
    } catch {
      setReportError('The Excel report could not be created. Please try again.');
    } finally {
      setExportingReport(false);
    }
  };

  const groupTabs = VIEW_TABS[view] ?? VIEW_TABS[VIEW_PARENT[view] ?? 'dashboard'] ?? [];
  const navView: View = VIEW_PARENT[view] ?? view;

  /* The existing editor of the minutes, kept as it was. */
  const minutesEditor = minutesId ? (() => {
        const meeting = meetings.find(m => m.id === minutesId);
        if (!meeting) return null;
        return (
          <MinutesOfMeeting
            meeting={meeting}
            allMeetings={meetings}
            allActionItems={actionItems}
            onSave={(next, actionsForThisMeeting) => {
              handleSaveMoM(next, actionsForThisMeeting);
              setMinutesId(null);
            }}
            onClose={() => setMinutesId(null)}
          />
        );
      })() : null;

  if (!isLegacyView()) {
    const data: AdminData = {
      letters, setLetters, letterError, meetings, setMeetings, actions: actionItems, setActions: setActionItems, documents: docs, setDocuments: setDocs, classes: recordClasses, setClasses: setRecordClasses,
      currentUser, isManager, isAdmin, covering, onMinutes: setMinutesId, onReport: title => void exportReport(title),
    };
    const refused = letterError ? letterErrorText(letterError, isArMain) : meetingError || documentError || reportError;
    return (
      <OfficeProvider><AdminProvider value={data}>
        {refused ? (
          <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', marginBottom: 12, borderRadius: 14, border: '1px solid var(--fac-danger)', background: 'var(--card)', color: 'var(--text-main)' }}>
            <span><strong>{isArMain ? 'لم يُحفظ التغيير: ' : 'Not saved: '}</strong>{refused}</span>
            <Button variant="secondary" size="sm" onClick={() => { clearLetterError(); clearMeetingError(); clearDocumentError(); setDocumentError(''); setReportError(''); }}>{isArMain ? 'إغلاق' : 'Close'}</Button>
          </div>
        ) : null}
        {/* A key for each tab: filters and open windows of one page never stay on the next. */}
        <Fragment key={view}>{DESK[view]()}</Fragment>
        {minutesEditor}
      </AdminProvider></OfficeProvider>
    );
  }

  return (
    <div>
      {!(['dashboard', 'outgoing-letters', 'incoming', 'fac-official', 'approvals', 'meetings', 'documents', 'records', 'reports', 'calendar'] as View[]).includes(view) && (
        <ModuleHeader moduleId="administration" title={VIEWS.find(v => v.id === view)?.label || (view === 'letters' ? 'Letters' : view === 'official' ? 'Official Letters' : undefined)} />
      )}

      <div style={{ display: 'flex', gap: 20 }}>
        {/* The sidebar lists every Administration page; no second menu here (audit A1, Dec 2026). */}

        {/* Main */}
        <div style={{ flex: 1, minWidth: 0 }}>
          
          {letterError && ['outgoing-letters', 'incoming', 'fac-official', 'approvals'].includes(view) && (
            <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', marginBottom: 12, borderRadius: 8, border: '1px solid var(--fac-danger)', background: 'var(--card)', color: 'var(--text-main)', fontSize: 13 }}>
              <span><strong>{isArMain ? 'لم يُحفظ التغيير: ' : 'Not saved: '}</strong>{letterErrorText(letterError, isArMain)}</span>
              <Button variant="secondary" size="sm" onClick={clearLetterError}>{isArMain ? 'إغلاق' : 'Close'}</Button>
            </div>
          )}
          {/* DASHBOARD — the approved design (15-Administration.html), filled
              with real letters, users, audit rows, deadlines and budget. */}
          {view === 'dashboard' && !isLegacyView() && <DeptHome id="administration" />}
          {view === 'dashboard' && isLegacyView() && (
            <AdminDashboardV2
              letters={letters}
              meetings={meetings}
              documents={docs}
              tasks={tasks}
            />
          )}

          {/* OUTGOING LETTERS — shared Administration layout (Phase 2) */}
          {view === 'outgoing-letters' && (
            outgoingEditor === null ? (
              <AdminOutgoingV2
                letters={letters}
                setLetters={setLetters}
                currentUser={currentUser}
                isManager={isManager}
                isAdmin={isAdmin}
                covering={covering}
                onNew={() => {
                  setEditingId(null);
                  try { localStorage.setItem('adv_tab', 'compose'); } catch {}
                  setOutgoingEditor('');
                }}
                onEdit={(id) => {
                  setFocusRequestId(id);
                  try { localStorage.setItem('adv_tab', 'outgoing'); } catch {}
                  setOutgoingEditor(id);
                }}
                onNotify={addAuditNotif}
              />
            ) : (
              <div>
                <Button variant="secondary" size="sm" onClick={() => setOutgoingEditor(null)} style={{ marginBottom: 12 }}>
                  ← Back to letters
                </Button>
                <OfficialLetters key={outgoingEditor || 'new'} embedded />
              </div>
            )
          )}

          {/* FAC OFFICIAL LETTERS — approved layout; the editor stays for New and Open */}
          {view === 'fac-official' && (
            facEditor === null ? (
              <AdminFacLettersV2
                letters={letters}
                setLetters={setLetters}
                currentUser={currentUser}
                isManager={isManager}
                isAdmin={isAdmin}
                covering={covering}
                onNew={() => {
                  /* New goes straight to the letter creating page (Compose), as the old ERP did. */
                  try { localStorage.setItem('adv_tab', 'compose'); } catch {}
                  setFacEditor('');
                }}
                onEdit={(id) => {
                  /* Open the letter on the letterhead so the text can be written at once. */
                  try { localStorage.setItem('adv_tab', 'compose'); } catch {}
                  setFacEditor(id);
                }}
              />
            ) : (
              <div>
                <Button variant="secondary" size="sm" onClick={() => setFacEditor(null)} style={{ marginBottom: 12 }}>
                  ← Back to official letters
                </Button>
                <OfficialLetters key={`fac-${facEditor}`} mode="fac" embedded openLetterId={facEditor || undefined} newLetter={facEditor === '' ? 'fac' : undefined} />
              </div>
            )
          )}
          {LEGACY_VIEWS && view === 'fac-official' && <FACOfficialLetters key="fac-old" embedded />}

          {view === 'letters' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Outgoing Letters ({letters.filter(l => l.direction === 'Outgoing').length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 12 }}>
                    <option value="">All Status</option>
                    <option value="Draft">Draft</option>
                    <option value="Pending Manager Approval">Pending Approval</option>
                    <option value="Approved">Approved</option>
                    <option value="Sent">Sent</option>
                    <option value="Archived">Archived</option>
                    <option value="Rejected">Rejected</option>
                  </select>
                  <Button size="sm" onClick={() => {
                    const out = letters.filter(l => l.direction === 'Outgoing');
                    if (!out.length) return;
                    printContent('Outgoing Letters', `
                      <table><thead><tr><th>Letter No</th><th>Subject</th><th>Recipient</th><th>Date</th><th>Priority</th><th>Status</th></tr></thead>
                      <tbody>${out.map(l => `<tr><td>${l.letterNo}</td><td>${l.subject}</td><td>${l.recipient}</td><td>${l.date}</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td><td><span class="badge badge-${l.status === 'Sent' ? 'green' : l.status === 'Rejected' ? 'red' : l.status === 'Pending Manager Approval' ? 'gold' : 'gray'}">${l.status}</span></td></tr>`).join('')}</tbody></table>
                      <div class="section"><h3>Summary</h3><p style="font-size:14px">Total outgoing: ${out.length} · Sent: ${out.filter(l => l.status === 'Sent').length} · Pending: ${out.filter(l => l.status === 'Pending Manager Approval').length} · Draft: ${out.filter(l => l.status === 'Draft').length}</p></div>
                    `);
                  }}>Print</Button>
                  <Button variant="primary" onClick={() => setView('official')}>+ New Letter</Button>
                </div>
              </div>
              <LetterList letters={filteredLetters.filter(l => l.direction === 'Outgoing')} isManager={isManager} onApprove={handleApprove} onReject={handleReject} onReturn={handleReturnForCorrection} onMarkSent={handleMarkSent} onEdit={(id) => setView('official')} />
            </>
          )}

          {/* INCOMING LETTERS — approved layout on the real register */}
          {view === 'incoming' && (
            <AdminIncomingV2
              letters={letters}
              setLetters={setLetters}
              currentUser={currentUser}
              isManager={isManager}
              isAdmin={isAdmin}
              onNew={() => { setEditingId(null); setShowForm('incoming'); }}
              onEdit={(id) => { setEditingId(id); setShowForm('incoming'); }}
            />
          )}
          {LEGACY_VIEWS && view === 'incoming' && (
            <LetterShell
              title={isArMain ? 'الخطابات الواردة' : 'Incoming Letters'}
              tabs={groupTabs}
              activeTab={view}
              onTab={id => setView(id as View)}
              subtitle={`${isArMain ? 'الخطابات الواردة' : 'Incoming register'} · ${visibleLetters.filter(l => l.direction === 'Incoming').length}`}
              actions={<>
                  <button className="oc-btn-pri" onClick={() => { setEditingId(null); setShowForm('incoming'); }}>+ {isArMain ? 'تسجيل خطاب وارد' : 'Receive Letter'}</button>
              </>}
            >
              <IncomingRegister
                onPrint={() => {
                }}
                items={filteredLetters.filter(l => l.direction === 'Incoming')}
                isManager={isManager}
                onApprove={handleApprove}
                onReject={handleReject}
                onReturn={handleReturnForCorrection}
                onMarkSent={handleMarkSent}
                onEdit={(id) => { setEditingId(id); setShowForm('incoming'); }}
              />
            </LetterShell>
          )}

          {/* APPROVALS — approved layout on letters and documents */}
          {view === 'approvals' && (
            <AdminApprovalsV2
              letters={letters}
              setLetters={setLetters}
              documents={docs}
              setDocuments={setDocs}
              currentUser={currentUser}
              isManager={isManager}
              isAdmin={isAdmin}
              covering={covering}
              onOpenLetter={(id) => { setOutgoingEditor(id); setView('outgoing-letters'); }}
              onOpenDocument={(id) => { setEditingId(id); setShowForm('document'); }}
            />
          )}
          {LEGACY_VIEWS && view === 'approvals' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Incoming and legacy letter approvals ({pendingApprovals.length})</div>
                <Button size="sm" onClick={() => {
                  if (pendingApprovals.length === 0) return;
                  printContent('Pending Approvals', `
                    <table><thead><tr><th>Letter No</th><th>Subject</th><th>From</th><th>Date</th><th>Priority</th><th>Status</th></tr></thead>
                    <tbody>${pendingApprovals.map(l => `<tr><td>${l.letterNo}</td><td>${l.subject}</td><td>${l.direction === 'Outgoing' ? l.createdByName : l.senderName}</td><td>${l.date}</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td><td><span class="badge badge-gold">${l.status}</span></td></tr>`).join('')}</tbody></table>
                    <div class="section"><h3>Summary</h3><p style="font-size:14px">Total pending: ${pendingApprovals.length}</p></div>
                  `);
                }}> Print All</Button>
              </div>
              {pendingApprovals.length === 0 ? (
                <div className="placeholder"><div className="ph-icon"></div><div className="ph-title">No pending approvals</div><div className="ph-desc">No visible incoming or legacy letters are waiting for review.</div></div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {pendingApprovals.map(l => (
                    <div key={l.id} className="card" style={{ borderLeft: `4px solid ${priorityColor(l.priority)}` }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{l.subject}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{l.letterNo} · {l.date} · {l.type} · {l.direction}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>From: {l.direction === 'Outgoing' ? l.createdByName : l.senderName} → To: {l.recipient}</div>
                          {l.description && <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 8, lineHeight: 1.5 }}>{l.description.slice(0, 200)}{l.description.length > 200 ? '...' : ''}</div>}
                          {l.attachments.length > 0 && (
                            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
                              {l.attachments.map((a, i) => (
                                <span key={i} className="badge badge-blue" style={{ fontSize: 12 }}> {a.name}</span>
                              ))}
                            </div>
                          )}
                          {l.comments.length > 0 && (
                            <div style={{ marginTop: 8 }}>
                              {l.comments.map(c => (
                                <div key={c.id} style={{ fontSize: 12, color: 'var(--text-sub)', padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6, marginBottom: 4 }}>
                                  <strong>{c.userName}</strong>: {c.text} <span style={{ fontSize: 12, color: 'var(--muted)' }}>{c.date}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginLeft: 12 }}>
                          {statusBadge(l.status)}
                          <span className="badge" style={{ background: priorityColor(l.priority), color: '#fff', fontSize: 12 }}>{l.priority}</span>
                          <Button size="sm" style={{ fontSize: 12, padding: '2px 6px' }}
                            onClick={() => printContent(`Approval: ${l.subject}`, `
                              <div class="section"><h3>Letter for Approval</h3>
                              <table><tr><td style="width:140px;font-weight:600">Letter No</td><td>${l.letterNo}</td></tr>
                              <tr><td style="font-weight:600">Subject</td><td>${l.subject}</td></tr>
                              <tr><td style="font-weight:600">Date</td><td>${l.date}</td></tr>
                              <tr><td style="font-weight:600">Type</td><td>${l.type} · ${l.direction}</td></tr>
                              <tr><td style="font-weight:600">Priority</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td></tr>
                              <tr><td style="font-weight:600">From</td><td>${l.direction === 'Outgoing' ? l.createdByName : l.senderName}</td></tr>
                              <tr><td style="font-weight:600">To</td><td>${l.recipient}</td></tr></table></div>
                              ${l.description ? `<div class="section"><h3>Description</h3><p style="font-size:14px;white-space:pre-line">${l.description}</p></div>` : ''}
                              ${l.attachments.length ? `<div class="section"><h3>Attachments</h3><p style="font-size:12px">${l.attachments.map(a => ' ' + a.name).join('<br>')}</p></div>` : ''}
                            `)}>Print</Button>
                        </div>
                      </div>
                      {isManager && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                          <Button variant="primary" size="sm" onClick={() => handleApprove(l.id)}> Approve</Button>
                          <Button variant="danger" size="sm" onClick={() => handleReject(l.id)}> Reject</Button>
                          <Button variant="secondary" size="sm" onClick={() => handleReturnForCorrection(l.id)}> Return for Correction</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {isManager && <section aria-label="Official letter approvals" style={{ marginTop: 18 }}>
                <div className="section-label">Outgoing and FAC letter approvals</div>
                <OfficialLetters embedded reviewOnly />
              </section>}
            </>
          )}

          {/* MEETINGS — approved layout; minutes stay in the existing MoM editor */}
          {view === 'meetings' && (
            <AdminMeetingsV2
              meetings={meetings}
              setMeetings={setMeetings}
              actionItems={actionItems}
              setActionItems={setActionItems}
              currentUser={currentUser}
              isManager={isManager}
              isAdmin={isAdmin}
              onNew={() => { setEditingId(null); setShowForm('meeting'); }}
              onEdit={(id) => { setEditingId(id); setShowForm('meeting'); }}
              onMinutes={(id) => setMinutesId(id)}
            />
          )}
          {LEGACY_VIEWS && view === 'meetings' && (
            <>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
                <Button variant={meetingSubView === 'calendar' ? 'primary' : 'secondary'} size="sm" onClick={() => setMeetingSubView('calendar')} style={{ fontSize: 12 }}>📅 Calendar</Button>
                <Button variant={meetingSubView === 'history' ? 'primary' : 'secondary'} size="sm" onClick={() => setMeetingSubView('history')} style={{ fontSize: 12 }}> History</Button>
                <Button variant={meetingSubView === 'actions' ? 'primary' : 'secondary'} size="sm" onClick={() => setMeetingSubView('actions')} style={{ fontSize: 12 }}> Action Items</Button>
                <Button size="sm" style={{ fontSize: 12, borderColor: '#1F6E43', color: '#1F6E43' }} onClick={() => {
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
                }}>📊 Report</Button>
              </div>
              {meetingSubView === 'calendar' ? (
                <MiniMeetings meetings={meetings} isAdmin={isAdmin} statusFlow={statusFlow} onStatusChange={handleStatusChange} onSaveMoM={handleSaveMoM} allActionItems={actionItems} privileged={isManager} onEdit={(id) => { setEditingId(id); setShowForm('meeting'); }} onAdd={() => { setEditingId(null); setShowForm('meeting'); }} />
              ) : meetingSubView === 'history' ? (
                <MeetingHistory meetings={meetings} onSaveMoM={handleSaveMoM} allActionItems={actionItems} privileged={isManager} />
              ) : (
                <ActionItemsView actionItems={actionItems} setActionItems={setActionItems} meetings={meetings} isAdmin={isAdmin} onNotify={addAuditNotif} />
              )}
            </>
          )}

          {/* DOCUMENTS — approved layout on the real document library */}
          {view === 'documents' && (
            <AdminDocumentsV2
              documents={docs}
              setDocuments={setDocs}
              currentUser={currentUser}
              isManager={isManager}
              isAdmin={isAdmin}
              onNew={() => { setEditingId(null); setShowForm('document'); }}
            />
          )}
          {LEGACY_VIEWS && view === 'documents' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div className="section-label" style={{ margin: 0 }}>Documents ({docs.length})</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button size="sm" onClick={() => {
                    if (!docs.length) return;
                    printContent('Document Inventory', `
                      <table><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Category</th><th>Uploaded By</th><th>Date</th><th>Status</th></tr></thead>
                      <tbody>${docs.map(d => `<tr><td>${d.name}</td><td>${d.type}</td><td>${(d.size / 1024).toFixed(0)} KB</td><td>${d.category}</td><td>${d.uploadedBy}</td><td>${d.uploadDate}</td><td><span class="badge badge-${d.status === 'Approved' ? 'green' : 'gray'}">${d.status}</span></td></tr>`).join('')}</tbody></table>
                    `);
                  }}>Print</Button>
                  <Button variant="primary" onClick={() => { setEditingId(null); setShowForm('document'); }}>+ Upload</Button>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                {docs.map(d => (
                  <div key={d.id} className="card-sm" style={{ cursor: 'pointer' }}>
                    <div style={{ fontSize: 28, marginBottom: 6 }}>
                      {d.type === 'PDF' ? '' : d.type === 'DOCX' ? '' : d.type === 'XLSX' ? '' : ''}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-main)', marginBottom: 2 }}>{d.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)', marginBottom: 4 }}>{d.type} · {(d.size / 1024).toFixed(0)} KB · {d.category}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 6 }}>By {d.uploadedBy} · {d.uploadDate}</div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {d.tags.map(t => <span key={t} className="badge badge-gray" style={{ fontSize: 12, padding: '1px 6px' }}>{t}</span>)}
                    </div>
                    <div style={{ marginTop: 6, display: 'flex', gap: 4, alignItems: 'center' }}>
                      {statusBadge(d.status)}
                      {d.attachments?.filter(file => file.url?.startsWith('data:')).map((file, index) =>
                        <a key={index} className="btn-sm" href={file.url} download={file.name}>Download {file.name}</a>
                      )}
                      <Button size="sm" style={{ fontSize: 12, padding: '2px 6px', marginLeft: 'auto' }}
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
                          ${d.description ? `<div class="section"><h3>Description</h3><p style="font-size:14px;white-space:pre-line">${d.description}</p></div>` : ''}
                        `)}>🖨</Button>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* SEARCH & REPORTS — approved layout over all three registers */}
          {view === 'reports' && (
            <AdminSearchV2
              letters={letters}
              meetings={meetings}
              documents={docs}
              onOpenLetter={(id) => { setOutgoingEditor(id); setView('outgoing-letters'); }}
              onOpenMeeting={() => setView('meetings')}
              onOpenDocument={(id) => { setEditingId(id); setShowForm('document'); }}
              onReport={(title) => void exportReport(title)}
            />
          )}
          {LEGACY_VIEWS && view === 'reports' && (
            <>
              {reportError && <p role="alert">{reportError}</p>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
              {[
                { icon: '', title: 'Correspondence Log', desc: 'Complete log of all outgoing and incoming letters with status and dates.', color: '#005172' },
                { icon: '', title: 'Approval Summary Report', desc: 'Summary of all approvals, rejections, and pending actions.', color: '#C46A34' },
                { icon: '', title: 'Meetings Overview', desc: 'All scheduled, completed, and cancelled meetings with attendance.', color: '#1F6E43' },
                { icon: '', title: 'Document Inventory', desc: 'Full document inventory with categories, tags, and status.', color: '#7A3B13' },
                { icon: '', title: 'Department Performance', desc: 'Administration department KPIs and task completion rates.', color: '#282313' },
                { icon: '', title: 'Export All Reports', desc: 'Download all Administration reports in one Excel workbook.', color: '#A85622' },
              ].map(r => (
                <button type="button" key={r.title} className="card-sm" disabled={exportingReport}
                  style={{ cursor: 'pointer', textAlign: 'center', padding: 20, borderTop: '3px solid ' + r.color }}
                  onClick={() => void exportReport(r.title)}>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{r.title}</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--text-sub)' }}>{r.desc}</span>
                  <span style={{ display: 'block', marginTop: 8 }}>Download Excel</span>
                </button>
              ))}
            </div>
            </>
          )}

          {/* CALENDAR — approved month grid from real meetings and reply dates */}
          {view === 'calendar' && (
            <AdminCalendarV2
              meetings={meetings}
              letters={letters}
              documents={docs}
              onNewMeeting={() => { setEditingId(null); setShowForm('meeting'); }}
              onOpenMeeting={() => setView('meetings')}
            />
          )}
          {LEGACY_VIEWS && view === 'calendar' && (
            <CalendarView moduleName="Administration" lsKey="admin_calendar"
              ignoreStoredEvent={event => event.type === 'Meeting' && /^(?:ADM-MTG-|M-)/.test(event.id)}
              extraEvents={meetings.filter(m => m.status !== 'Cancelled').map(m => ({
              id: m.id, date: m.date, title: m.title, type: 'Meeting',
              description: `${m.time} · ${m.location} · ${m.organizer}`,
            }))} eventTypes={[
              { type: 'Meeting', color: '#005172', icon: '' },
              { type: 'Approval', color: '#C46A34', icon: '' },
              { type: 'Letter', color: '#1F6E43', icon: '' },
              { type: 'Document', color: '#7A3B13', icon: '' },
              { type: 'Task', color: '#A85622', icon: '' },
            ]} />
          )}
          {/* RECORDS & RETENTION — new page, file plan on the server */}
          {view === 'records' && (
            <AdminRecordsV2
              classes={recordClasses}
              setClasses={setRecordClasses}
              otherRecords={{
                total: letters.length + docs.length,
                classified: [...letters, ...docs].filter(r => (r.tags ?? []).some(t => t.startsWith('class:'))).length,
                scanned: [...letters, ...docs].filter(r => (r.attachments ?? []).length > 0).length,
              }}
              currentUser={currentUser}
              isManager={isManager}
              isAdmin={isAdmin}
            />
          )}
          {view === 'my-budget' && (
            typeof window !== 'undefined' && window.location.search.includes('legacy')
              ? <EnterpriseBudgetModule noHeader department="Administration" />
              : <AdminMyBudgetV2 />
          )}
        </div>
      </div>

      {minutesEditor}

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
        <DocumentForm editDoc={editingId ? docs.find(d => d.id === editingId) : null}
          error={documentError} onSave={handleSaveDocument}
          onClose={() => { setShowForm(null); setEditingId(null); setDocumentError(''); }} />
      )}
    </div>
  );
}

/* ── Letter List (Table RTL) ── */
/* ── Incoming Letters Register ──
 * Same 13-facet filter engine, bilingual toolbar, sortable register table and
 * filtered Excel/PDF exports as the Outgoing Letters view — running over the
 * real stored incoming records, with the review actions preserved.
 */
function IncomingRegister({ items, isManager, onApprove, onReject, onReturn, onMarkSent, onEdit, onPrint }: {
  items: AdminLetter[]; isManager: boolean; onApprove: (id: string) => void; onReject: (id: string) => void;
  onReturn: (id: string) => void; onMarkSent: (id: string) => void; onEdit: (id: string) => void;
  onPrint?: () => void;
}) {
  const { currentUser, lang } = useERP();
  const isAr = lang === 'ar';
  const [advFilters, setAdvFilters] = useState<LetterFilters>(() => ({ ...EMPTY_FILTERS }));
  const [sort, setSort] = useState<SortState>(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);

  const toggleSort = (key: SortKey) => {
    setSort(prev => prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'date' ? 'desc' : 'asc' });
    setPage(1);
  };
  const onFiltersChange = (next: LetterFilters) => { setAdvFilters(next); setPage(1); };

  // Dropdown options derived from the real records, not hardcoded lists.
  const deptOptions = useMemo(() => {
    const s = new Set<string>();
    items.forEach(l => { if (l.senderDept) s.add(l.senderDept); });
    return Array.from(s).sort();
  }, [items]);
  const empOptions = useMemo(() => {
    const s = new Set<string>();
    items.forEach(l => { if (l.assignTo) s.add(l.assignTo); });
    return Array.from(s).sort();
  }, [items]);
  const authorOptions = useMemo(() => {
    const m = new Map<string, string>();
    items.forEach(l => { if (l.createdBy) m.set(l.createdBy, l.createdByName || l.createdBy); });
    return Array.from(m, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [items]);

  // Apply the shared advanced filters against the real stored records
  // (incl. the confidential RBAC gate inside the engine).
  const filtered = useMemo(
    () => applyLetterFilters(items as unknown as AdvancedLetter[], advFilters, { role: currentUser?.role }),
    [items, advFilters, currentUser?.role],
  );
  const sorted = useMemo(() => sortLetters(filtered, sort), [filtered, sort]);
  const { rows, total, pageCount } = useMemo(() => paginate(sorted, page, pageSize), [sorted, page, pageSize]);
  const safePage = Math.min(page, pageCount);

  // KPI tiles, computed over the whole filtered set.
  const stats = useMemo(() => ({
    total: filtered.length,
    approved: filtered.filter(l => l.status === 'Approved').length,
    pending: filtered.filter(l => l.status === 'Pending Manager Approval').length,
    high: filtered.filter(l => l.priority === 'High' || l.priority === 'Urgent').length,
  }), [filtered]);

  // ── Filtered exports (same filter set as the table) ──
  const exportExcel = async () => {
    setExportError('');
    const data = sorted;
    if (!data.length) { setExportError(isAr ? 'لا يوجد ما يمكن تصديره — لا توجد خطابات مطابقة للفلاتر الحالية.' : 'Nothing to export — no letters match the current filters.'); return; }
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const aoa = [
        isAr
          ? ['#', 'رقم المرجع', 'الموضوع', 'الجهة', 'المرسل', 'التاريخ', 'الأولوية', 'الحالة', 'مرفقات']
          : ['#', 'Reference No.', 'Subject', 'Party', 'Sender', 'Date', 'Priority', 'Status', 'Attachments'],
        ...data.map((l, i) => [
          i + 1, l.letterNo || l.referenceNo || '', l.subject, l.senderDept || '', l.senderName || '',
          l.date, l.priority, l.status, l.attachments.length,
        ]),
      ];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [{ wch: 4 }, { wch: 14 }, { wch: 44 }, { wch: 18 }, { wch: 20 }, { wch: 12 }, { wch: 10 }, { wch: 22 }, { wch: 10 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, isAr ? 'الخطابات الواردة' : 'Incoming Letters');
      XLSX.writeFile(wb, `incoming-letters-filtered-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch { setExportError(isAr ? 'تعذّر إنشاء ملف Excel.' : 'Failed to create Excel file.'); }
    finally { setBusy(false); }
  };

  const exportPdf = async () => {
    setExportError('');
    const data = sorted;
    if (!data.length) { setExportError(isAr ? 'لا يوجد ما يمكن تصديره — لا توجد خطابات مطابقة للفلاتر الحالية.' : 'Nothing to export — no letters match the current filters.'); return; }
    setBusy(true);
    try {
      const { exportToPdf } = await import('@/lib/pdf-export');
      await exportToPdf({
        title: isAr ? 'الخطابات الواردة' : 'Incoming' + ' Letters',
        subtitle: isFilterActive(advFilters) ? (isAr ? 'النتائج المفلترة' : 'Filtered results') : undefined,
        section: 'Administration',
        language: isAr ? 'ar' : 'en',
        multilingual: true,
        timeZone: 'Asia/Dubai',
        filename: 'incoming' + '-letters-filtered-' + new Date().toISOString().slice(0, 10) + '.pdf',
        columns: [
          { header: '#', key: 'index', width: 3 },
          { header: isAr ? 'المرجع' : 'Reference', key: 'reference', width: 11 },
          { header: isAr ? 'الموضوع' : 'Subject', key: 'subject', width: 28 },
          { header: isAr ? 'الجهة' : 'Party', key: 'party', width: 13 },
          { header: isAr ? 'المرسل' : 'Sender', key: 'contact', width: 13 },
          { header: isAr ? 'التاريخ' : 'Date', key: 'date', width: 10 },
          { header: isAr ? 'الحالة' : 'Status', key: 'status', width: 15 },
          { header: isAr ? 'الأولوية' : 'Priority', key: 'priority', width: 8 },
        ],
        rows: data.map((l, index) => ({
          index: index + 1, reference: l.letterNo || l.referenceNo, subject: l.subject,
          party: l.senderDept, contact: l.senderName, date: l.date, status: l.status, priority: l.priority,
        })),
      });
    } catch { setExportError(isAr ? 'تعذّر إنشاء ملف PDF.' : 'Failed to create PDF file.'); }
    finally { setBusy(false); }
  };

  const printLetter = (l: AdminLetter) => {
    printContent(`${isAr ? 'خطاب وارد' : 'Incoming'}: ${l.subject}`, `
      <div class="section"><h3>${isAr ? 'تفاصيل الخطاب' : 'Letter Details'}</h3>
      <table><tr><td style="width:140px;font-weight:600">${isAr ? 'رقم الخطاب' : 'Letter No'}</td><td>${l.letterNo}</td></tr>
      <tr><td style="font-weight:600">${isAr ? 'التاريخ' : 'Date'}</td><td>${l.date}</td></tr>
      <tr><td style="font-weight:600">${isAr ? 'النوع' : 'Type'}</td><td>${l.type} · ${l.direction}</td></tr>
      <tr><td style="font-weight:600">${isAr ? 'رقم المرجع' : 'Reference'}</td><td>${l.referenceNo || '—'}</td></tr>
      <tr><td style="font-weight:600">${isAr ? 'الأولوية' : 'Priority'}</td><td><span class="badge badge-${l.priority === 'Urgent' ? 'red' : l.priority === 'High' ? 'gold' : 'blue'}">${l.priority}</span></td></tr>
      <tr><td style="font-weight:600">${isAr ? 'الحالة' : 'Status'}</td><td><span class="badge badge-${l.status === 'Approved' || l.status === 'Sent' ? 'green' : l.status === 'Rejected' ? 'red' : l.status === 'Pending Manager Approval' ? 'gold' : 'gray'}">${l.status}</span></td></tr>
      <tr><td style="font-weight:600">${isAr ? 'من' : 'From'}</td><td>${l.senderName || l.createdByName || ''}</td></tr>
      <tr><td style="font-weight:600">${isAr ? 'الجهة' : 'Party'}</td><td>${l.senderDept || ''}</td></tr>
      <tr><td style="font-weight:600">${isAr ? 'إلى' : 'To'}</td><td>${l.recipient}</td></tr>
      ${l.assignTo ? `<tr><td style="font-weight:600">${isAr ? 'مسند إلى' : 'Assigned'}</td><td>${l.assignTo}</td></tr>` : ''}
      ${l.approvedBy ? `<tr><td style="font-weight:600">${isAr ? 'اعتمد من' : 'Approved By'}</td><td>${l.approvedBy} ${isAr ? 'بتاريخ' : 'on'} ${l.approvalDate}</td></tr>` : ''}
      ${l.sentDate ? `<tr><td style="font-weight:600">${isAr ? 'تاريخ الإرسال' : 'Sent Date'}</td><td>${l.sentDate}</td></tr>` : ''}
      </table></div>
      ${l.description ? `<div class="section"><h3>${isAr ? 'الوصف' : 'Description'}</h3><p style="font-size:14px;white-space:pre-line">${l.description}</p></div>` : ''}
      ${l.attachments.length ? `<div class="section"><h3>${isAr ? `المرفقات (${l.attachments.length})` : `Attachments (${l.attachments.length})`}</h3><p style="font-size:12px">${l.attachments.map(a => ' ' + a.name).join('<br>')}</p></div>` : ''}
      ${l.comments.length ? `<div class="section"><h3>${isAr ? `التعليقات (${l.comments.length})` : `Comments (${l.comments.length})`}</h3>${l.comments.map(c => `<p style="font-size:12px;margin-bottom:4px"><strong>${c.userName}</strong>: ${c.text} <span style="color:#888">${c.date}</span></p>`).join('')}</div>` : ''}
    `);
  };

  const openLetter = rows.find(l => l.id === openId) || null;

  return <div>
    {/* Advanced filter toolbar — same component as the Outgoing view */}
    <FilterToolbar
      filters={advFilters}
      onChange={onFiltersChange}
      departments={deptOptions}
      employees={empOptions}
      authors={authorOptions}
      showDirection={false}
      isAr={isAr}
      rightSlot={<div className="oc-expgrp">
        {onPrint && <button className="oc-exp" onClick={onPrint}>⎙ {isAr ? 'طباعة القائمة' : 'Print List'}</button>}
        <button className="oc-exp xls" disabled={busy} onClick={exportExcel}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
          Excel
        </button>
        <button className="oc-exp pdf" disabled={busy} onClick={exportPdf}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
          PDF
        </button>
      </div>}
    />

    {exportError && <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 6, background: '#A32A2215', color: 'var(--fac-danger)', fontSize: 12 }}>{exportError}</div>}
    {busy && <div style={{ marginBottom: 10, fontSize: 12, color: 'var(--text-sub)' }}>{isAr ? 'جارٍ تحضير الملف…' : 'Preparing file…'}</div>}

    {total === 0 ? (
      <div className="placeholder">
        <div className="ph-title">{isFilterActive(advFilters) ? (isAr ? 'لا توجد نتائج مطابقة للفلاتر' : 'No letters match your filters') : (isAr ? 'لا توجد خطابات واردة' : 'No incoming letters')}</div>
        {isFilterActive(advFilters) && <div className="ph-sub">{isAr ? 'جرّب تعديل الفلاتر أو إعادة تعيينها.' : 'Try adjusting or resetting the filters.'}</div>}
      </div>
    ) : (
      <div className={isAr ? 'corr rtl' : 'corr ltr'}>
        {/* KPI tiles */}
        <div className="oc-stats">
          {[
            { label: isAr ? 'الإجمالي' : 'Total', value: stats.total, rail: 'var(--oc-ocean)' },
            { label: isAr ? 'معتمدة' : 'Approved', value: stats.approved, rail: 'var(--oc-green)' },
            { label: isAr ? 'قيد الاعتماد' : 'Pending review', value: stats.pending, rail: 'var(--oc-sunset)' },
            { label: isAr ? 'أولوية عالية' : 'High priority', value: stats.high, rail: 'var(--oc-ink)' },
          ].map(k => (
            <div key={k.label} className="oc-stat" style={{ ['--oc-rail' as any]: k.rail }}>
              <div className="lab">{k.label}</div>
              <div className="val">{k.value}</div>
            </div>
          ))}
        </div>

        <div className="oc-tblwrap">
          <div className="corr-scroll">
            <table className="corr-table">
              <thead>
                <tr>
                  <th style={{ width: 36, textAlign: 'center' }}>#</th>
                  <SortableTh label={isAr ? 'الموضوع' : 'Subject'} k="subject" sort={sort} onSort={toggleSort} style={{ width: 'auto' }} />
                  <th style={{ width: 46, textAlign: 'center' }}>{isAr ? 'مرفق' : 'Attach.'}</th>
                  <SortableTh label={isAr ? 'المرسل' : 'Sender'} k="sender" sort={sort} onSort={toggleSort} style={{ width: 110 }} />
                  <SortableTh label={isAr ? 'رقم المرجع' : 'Reference No.'} k="letterNo" sort={sort} onSort={toggleSort} style={{ width: 100, textAlign: 'center' }} />
                  <SortableTh label={isAr ? 'التاريخ' : 'Date'} k="date" sort={sort} onSort={toggleSort} style={{ width: 86, textAlign: 'center' }} />
                  <SortableTh label={isAr ? 'الأولوية' : 'Priority'} k="priority" sort={sort} onSort={toggleSort} style={{ width: 76, textAlign: 'center' }} />
                  <SortableTh label={isAr ? 'الحالة' : 'Status'} k="status" sort={sort} onSort={toggleSort} style={{ width: 110, textAlign: 'center' }} />
                  <th style={{ width: 130, textAlign: 'center' }}>{isAr ? 'الإجراءات' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l, idx) => {
                  const late = isOverdue(l as unknown as Parameters<typeof isOverdue>[0]);
                  return (
                    <Fragment key={l.id}>
                      <tr
                        className={openId === l.id ? 'corr-open' : undefined}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setOpenId(openId === l.id ? null : l.id)}
                      >
                        <td className="corr-n" style={{ textAlign: 'center' }}>{(safePage - 1) * pageSize + idx + 1}</td>

                        <td className="corr-subj">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {(l as unknown as AdvancedLetter).isConfidential && <span title={isAr ? 'سري' : 'Confidential'}>🔒</span>}
                            <span>{l.subject || (isAr ? 'بدون موضوع' : 'Untitled')}</span>
                          </div>
                        </td>

                        <td style={{ textAlign: 'center' }}>
                          {l.attachments.length > 0
                            ? <button type="button" className="corr-clip" title={`${l.attachments.length} ${isAr ? 'مرفق' : 'attachment(s)'}`} onClick={e => { e.stopPropagation(); setOpenId(l.id); }}>📎</button>
                            : <span className="corr-muted">—</span>}
                        </td>

                        <td className="corr-org">{l.senderName || l.createdByName || '—'}</td>

                        <td style={{ textAlign: 'center' }}>
                          <span className="corr-ref" title={l.letterNo}>{l.letterNo || l.referenceNo || '—'}</span>
                        </td>

                        <td style={{ textAlign: 'center' }}>
                          <span className="corr-date">{l.date || '—'}</span>
                          {l.dueDate && (
                            <div className={late ? 'corr-due-late' : 'corr-muted'} style={{ fontSize: 12, marginTop: 2 }}>
                              {late ? '⚠ ' : ''}{isAr ? 'استحقاق' : 'Due'} {l.dueDate}
                            </div>
                          )}
                        </td>

                        <td style={{ textAlign: 'center' }}><span className={`corr-badge ${corrPriorityClass(l.priority)}`}>{corrPriorityLabel(l.priority, isAr)}</span></td>
                        <td style={{ textAlign: 'center' }}><span className={`corr-badge ${corrStatusClass(l.status)}`}>{corrStatusLabel(l.status, isAr)}</span></td>

                        <td style={{ textAlign: 'center' }}>
                          <div className="corr-acts">
                            <button type="button" className="corr-ic" title={isAr ? 'عرض' : 'View'} onClick={e => { e.stopPropagation(); setOpenId(openId === l.id ? null : l.id); }}>👁</button>
                            <button type="button" className="corr-ic" title={isAr ? 'طباعة' : 'Print'} onClick={e => { e.stopPropagation(); printLetter(l); }}>🖨</button>
                            <button type="button" className="corr-ic" title={isAr ? 'تعديل' : 'Edit'} onClick={e => { e.stopPropagation(); onEdit(l.id); }}>✎</button>
                            {isManager && l.status === 'Pending Manager Approval' && (
                              <button type="button" className="corr-ic" style={{ color: '#1F6E43' }} title={isAr ? 'اعتماد' : 'Approve'} onClick={e => { e.stopPropagation(); onApprove(l.id); }}>✓</button>
                            )}
                            {isManager && l.status === 'Pending Manager Approval' && (
                              <button type="button" className="corr-ic corr-danger" title={isAr ? 'رفض' : 'Reject'} onClick={e => { e.stopPropagation(); onReject(l.id); }}>✕</button>
                            )}
                            {isManager && l.status === 'Pending Manager Approval' && (
                              <button type="button" className="corr-ic" style={{ color: '#C46A34' }} title={isAr ? 'إعادة للتصحيح' : 'Return'} onClick={e => { e.stopPropagation(); onReturn(l.id); }}>↩</button>
                            )}
                            {l.status === 'Approved' && !l.sentDate && (
                              <button type="button" className="corr-ic" style={{ color: 'var(--fac-primary)' }} title={isAr ? 'تعيين مرسل' : 'Mark sent'} onClick={e => { e.stopPropagation(); onMarkSent(l.id); }}>➤</button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {openId === l.id && (
                        <tr>
                          <td colSpan={9} style={{ padding: 0, background: 'var(--bg2, #fafafa)', borderBottom: '1px solid var(--border)' }}>
                            <div style={{ padding: '12px 14px' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10, marginBottom: 10 }}>
                                {[
                                  { k: isAr ? 'رقم الخطاب' : 'Letter No', v: l.letterNo },
                                  { k: isAr ? 'التاريخ' : 'Date', v: l.date },
                                  { k: isAr ? 'النوع' : 'Type', v: `${l.type} · ${l.direction}` },
                                  { k: isAr ? 'رقم المرجع' : 'Reference', v: l.referenceNo || '—' },
                                  { k: isAr ? 'الجهة' : 'Party', v: l.senderDept || '—' },
                                  { k: isAr ? 'إلى' : 'To', v: l.recipient },
                                  ...(l.assignTo ? [{ k: isAr ? 'مسند إلى' : 'Assigned', v: l.assignTo }] : []),
                                  ...(l.approvedBy ? [{ k: isAr ? 'اعتمد من' : 'Approved by', v: `${l.approvedBy}${l.approvalDate ? ` · ${l.approvalDate}` : ''}` }] : []),
                                  ...(l.sentDate ? [{ k: isAr ? 'تاريخ الإرسال' : 'Sent date', v: l.sentDate }] : []),
                                ].map((m, i) => (
                                  <div key={i} style={{ fontSize: 12 }}>
                                    <span style={{ fontWeight: 600, color: 'var(--text-sub)', display: 'block' }}>{m.k}</span>
                                    <span style={{ fontSize: 12 }}>{m.v}</span>
                                  </div>
                                ))}
                              </div>

                              {l.description && (
                                <div style={{ marginBottom: 10 }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{isAr ? 'الوصف' : 'Description'}</div>
                                  <div style={{ fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap', padding: 8, background: 'var(--input-bg)', borderRadius: 6, maxHeight: 150, overflow: 'auto' }}>{l.description}</div>
                                </div>
                              )}

                              {l.attachments.length > 0 && <div style={{ marginBottom: 10 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{isAr ? 'المرفقات' : 'Attachments'}</div>
                                {l.attachments.map((a, i) => <div key={i} style={{ fontSize: 12, padding: '2px 0', display: 'flex', alignItems: 'center', gap: 6 }}>📎 {a.name}
                                  {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--fac-primary)', fontSize: 12, fontWeight: 600, textDecoration: 'underline' }}>{isAr ? 'فتح' : 'Open'}</a>}
                                </div>)}
                              </div>}

                              {l.comments.length > 0 && <div style={{ marginBottom: 10 }}>
                                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>{isAr ? 'التعليقات' : 'Comments'}</div>
                                <div style={{ maxHeight: 120, overflow: 'auto', fontSize: 12 }}>
                                  {l.comments.map((c, ci) => <div key={c.id || ci} style={{ padding: '2px 0', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8 }}>
                                    <span style={{ color: 'var(--fac-primary)', fontWeight: 600 }}>{c.userName}</span>
                                    <span style={{ color: 'var(--text-sub)' }}>{c.text}</span>
                                    <span style={{ color: 'var(--muted)' }}>{c.date}</span>
                                  </div>)}
                                </div>
                              </div>}

                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <Button size="sm" variant="primary" onClick={e => { e.stopPropagation(); printLetter(l); }}>🖨 {isAr ? 'طباعة PDF' : 'Print PDF'}</Button>
                                {isManager && l.status === 'Pending Manager Approval' && <Button size="sm" variant="success" onClick={e => { e.stopPropagation(); onApprove(l.id); }}>✓ {isAr ? 'اعتماد' : 'Approve'}</Button>}
                                {isManager && l.status === 'Pending Manager Approval' && <Button size="sm" variant="danger" onClick={e => { e.stopPropagation(); onReject(l.id); }}>✕ {isAr ? 'رفض' : 'Reject'}</Button>}
                                {isManager && l.status === 'Pending Manager Approval' && <Button size="sm" variant="accent" onClick={e => { e.stopPropagation(); onReturn(l.id); }}>↩ {isAr ? 'إعادة للتصحيح' : 'Return'}</Button>}
                                {l.status === 'Approved' && !l.sentDate && <Button size="sm" variant="primary" onClick={e => { e.stopPropagation(); onMarkSent(l.id); }}>➤ {isAr ? 'تعيين مرسل' : 'Mark sent'}</Button>}
                                <Button size="sm" onClick={e => { e.stopPropagation(); onEdit(l.id); }}>✎ {isAr ? 'تعديل' : 'Edit'}</Button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Footer: count + rows per page + numbered pagination */}
          <div className="corr-foot">
            <span>{isAr ? 'عرض' : 'Showing'} <strong style={{ color: 'var(--text-main)' }}>{rows.length}</strong> {isAr ? 'من' : 'of'} <strong style={{ color: 'var(--text-main)' }}>{total}</strong> {isAr ? 'خطاب' : 'letters'}{total !== items.length ? ` (${isAr ? 'من إجمالي' : 'of'} ${items.length})` : ''}</span>
            <span className="oc-rows">
              {isAr ? 'صفوف' : 'Rows'}
              <select value={pageSize} aria-label="Page size" onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
                {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </span>
            {pageCount > 1 && (
              <div className="corr-pg">
                <button disabled={safePage <= 1} onClick={() => setPage(1)} aria-label="First page">«</button>
                <button disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} aria-label="Previous">‹</button>
                {pageWindow(safePage, pageCount).map((p, i) => (
                  p === -1
                    ? <span key={`gap${i}`} style={{ alignSelf: 'center', color: 'var(--text-sub)', padding: '0 2px' }}>…</span>
                    : <button key={p} className={p === safePage ? 'on' : undefined} onClick={() => setPage(p)} aria-label={`Page ${p}`}>{p}</button>
                ))}
                <button disabled={safePage >= pageCount} onClick={() => setPage(p => Math.min(pageCount, p + 1))} aria-label="Next">›</button>
                <button disabled={safePage >= pageCount} onClick={() => setPage(pageCount)} aria-label="Last page">»</button>
              </div>
            )}
          </div>
        </div>
      </div>
    )}
  </div>;
}

/** Sortable bilingual header cell for the incoming register table. */
function SortableTh({ label, k, sort, onSort, style }: { label: string; k: SortKey; sort: SortState; onSort: (k: SortKey) => void; style?: React.CSSProperties }) {
  const active = sort.key === k;
  return (
    <th
      className={`sortable${active ? ' on' : ''}`}
      onClick={() => onSort(k)}
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      title={label}
      style={style}
    >
      {label}
      <span className="corr-arrow">{active ? (sort.dir === 'asc' ? '▲' : '▼') : '▲'}</span>
    </th>
  );
}

function LetterList({ letters, isManager, onApprove, onReject, onReturn, onMarkSent, onEdit }: {
  letters: AdminLetter[]; isManager: boolean; onApprove: (id: string) => void; onReject: (id: string) => void;
  onReturn: (id: string) => void; onMarkSent: (id: string) => void; onEdit: (id: string) => void;
}) {
  const [detailLetter, setDetailLetter] = useState<AdminLetter | null>(null);
  if (letters.length === 0) return <div className="placeholder"><div className="ph-title">No letters found</div></div>;
  const th: React.CSSProperties = { padding: '8px 10px', textAlign: 'right', fontWeight: 600, fontSize: 12 };
  const tc: React.CSSProperties = { padding: '8px 10px', textAlign: 'right', verticalAlign: 'top' };
  return (
    <>
      <div dir="rtl">
        <div style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid var(--border)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
          <thead>
            <tr style={{ background: 'var(--fac-primary)', color: '#fff' }}>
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
                <td style={{ ...tc, color: 'var(--muted)', fontSize: 12 }}>{idx + 1}</td>
                <td style={{ ...tc, fontWeight: 600, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.subject}</td>
                <td style={{ ...tc, textAlign: 'center' }}>
                  {l.attachments.length > 0 ? <span style={{ fontSize: 14, cursor: 'default' }} title={l.attachments.map(a => a.name).join(', ')}>📎</span> : '—'}
                </td>
                <td style={tc}>{l.direction === 'Outgoing' ? l.createdByName : (l.senderName || '—')}</td>
                <td style={{ ...tc, color: 'var(--text-sub)', fontSize: 12 }}>{l.referenceNo || '—'}</td>
                <td style={{ ...tc, color: 'var(--text-sub)', fontSize: 12, whiteSpace: 'nowrap' }}>{l.date}</td>
                <td style={{ ...tc, textAlign: 'center' }}>
                  <span className="badge" style={{ background: priorityColor(l.priority), color: '#fff', fontSize: 12 }}>{l.priority}</span>
                </td>
                <td style={{ ...tc, textAlign: 'center' }}>{statusBadge(l.status)}</td>
                <td style={{ ...tc, textAlign: 'center' }} onClick={e => e.stopPropagation()}>
                  <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
                    <Button size="sm" style={{ fontSize: 12, padding: '3px 7px' }} onClick={() => onEdit(l.id)} title="تعديل">✎</Button>
                    <Button size="sm" style={{ fontSize: 12, padding: '3px 7px' }} onClick={() => printContent(`Letter: ${l.subject}`, `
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
                      ${l.description ? `<div class="section"><h3>Description</h3><p style="font-size:14px;white-space:pre-line">${l.description}</p></div>` : ''}
                      ${l.attachments.length ? `<div class="section"><h3>Attachments (${l.attachments.length})</h3><p style="font-size:12px">${l.attachments.map(a => ' ' + a.name).join('<br>')}</p></div>` : ''}
                      ${l.comments.length ? `<div class="section"><h3>Comments (${l.comments.length})</h3>${l.comments.map(c => `<p style="font-size:12px;margin-bottom:4px"><strong>${c.userName}</strong>: ${c.text} <span style="color:#888">${c.date}</span></p>`).join('')}</div>` : ''}
                    `)} title="طباعة">🖨</Button>
                    {l.status === 'Approved' && !l.sentDate && (
                      <Button size="sm" variant="success" style={{ fontSize: 12, padding: '3px 7px' }} onClick={() => onMarkSent(l.id)} title="تعيين مرسل">➤</Button>
                    )}
                    {isManager && l.status === 'Pending Manager Approval' && (
                      <>
                        <Button size="sm" variant="success" style={{ fontSize: 12, padding: '3px 7px' }} onClick={() => onApprove(l.id)} title="اعتماد">✓</Button>
                        <Button size="sm" variant="danger" style={{ fontSize: 12, padding: '3px 7px' }} onClick={() => onReject(l.id)} title="رفض">✕</Button>
                        <Button size="sm" variant="accent" style={{ fontSize: 12, padding: '3px 7px' }} onClick={() => onReturn(l.id)} title="إعادة">↩</Button>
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

      <Modal open={!!detailLetter} onClose={() => setDetailLetter(null)} title={`تفاصيل الخطاب — ${detailLetter?.letterNo ?? ''}`} size="lg" ariaLabel="Letter details">
        {detailLetter && (<>
          <div dir="rtl">
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>رقم الخطاب</span><span style={{ fontSize: 14 }}>{detailLetter.letterNo}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>التاريخ</span><span style={{ fontSize: 14 }}>{detailLetter.date}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>النوع</span><span style={{ fontSize: 14 }}>{detailLetter.type} · {detailLetter.direction}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>رقم المرجع</span><span style={{ fontSize: 14 }}>{detailLetter.referenceNo || '—'}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>الأولوية</span><span>{statusBadge(detailLetter.priority)}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>الحالة</span><span>{statusBadge(detailLetter.status)}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>من</span><span style={{ fontSize: 14 }}>{detailLetter.direction === 'Outgoing' ? detailLetter.createdByName : (detailLetter.senderName || '—')}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>الجهة</span><span style={{ fontSize: 14 }}>{detailLetter.senderDept || '—'}</span></div>
                <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>إلى</span><span style={{ fontSize: 14 }}>{detailLetter.recipient}</span></div>
                {detailLetter.assignTo && <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>مسند إلى</span><span style={{ fontSize: 14 }}>{detailLetter.assignTo}</span></div>}
                {detailLetter.approvedBy && <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>اعتمد من</span><span style={{ fontSize: 14 }}>{detailLetter.approvedBy} في {detailLetter.approvalDate}</span></div>}
                {detailLetter.sentDate && <div><span style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-sub)', display: 'block' }}>تاريخ الإرسال</span><span style={{ fontSize: 14 }}>{detailLetter.sentDate}</span></div>}

              <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 12, paddingBottom: 8, borderBottom: '2px solid var(--fac-primary)', color: 'var(--fac-primary)' }}>{detailLetter.subject}</div>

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
                          <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn-sm" style={{ textDecoration: 'none', fontSize: 12, padding: '4px 10px', background: 'var(--fac-primary)', color: '#fff', borderRadius: 6 }}>فتح</a>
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
                      <div key={c.id} style={{ fontSize: 12, color: 'var(--text-sub)', padding: '6px 10px', background: 'var(--row-hover)', borderRadius: 6 }}>
                        <strong>{c.userName}</strong>: {c.text} <span style={{ color: 'var(--muted)', fontSize: 12 }}>{c.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
        </>)}
      </Modal>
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
        <div className="form-head"><div className="form-title">{editLetter ? ' Edit Letter' : ' New Outgoing Letter'}</div><button className="form-close" onClick={onClose}>✕</button></div>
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
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="button" size="sm" style={{ borderColor: '#767266' }} onClick={(e) => handleSubmit(e, true)}> Save as Draft</Button>
            <Button type="submit" variant="primary">Submit for Approval</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ── Incoming Letter Form ── */
function IncomingLetterForm({ editLetter, onSave, onClose }: { editLetter?: AdminLetter | null; onSave: (l: AdminLetter) => void; onClose: () => void }) {
  const ORG_DEPARTMENTS = useAdminDeptNames(STATIC_ORG_DEPARTMENTS);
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
      description: desc, priority, status: 'New',
      createdBy: '', createdByName: '', attachments: [...files, ...filesB, ...filesC], comments: [],
      direction: 'Incoming', senderName, assignTo, referenceNo: refNo,
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 520 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title">{editLetter ? ' Edit' : ' Receive Incoming Letter'}</div><button className="form-close" onClick={onClose}>✕</button></div>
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
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">Receive Letter</Button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Meeting Form (Enhanced) ── */
function MeetingForm({ editMeeting, onSave, onClose }: { editMeeting?: AdminMeeting | null; onSave: (m: AdminMeeting) => void; onClose: () => void }) {
  const ORG_DEPARTMENTS = useAdminDeptNames(STATIC_ORG_DEPARTMENTS);
  const [title, setTitle] = useState(editMeeting?.title || '');
  const [date, setDate] = useState(editMeeting?.date || today());
  const [time, setTime] = useState(editMeeting?.time || '10:00');
  const [endTime, setEndTime] = useState(editMeeting?.endTime || '');
  const [chairperson, setChairperson] = useState(editMeeting?.chairperson || '');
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
      // Preserve minutes/agenda/workflow data already on the record
      ...editMeeting,
      id: editMeeting?.id || '',
      title, date, time, endTime, chairperson, location, onlineLink, meetingType, priority, department,
      organizer: editMeeting?.organizer || '',
      participants: participants.split(',').map(p => p.trim()).filter(Boolean),
      agenda,
      notes: description,
      attachments: editMeeting?.attachments?.length || [...files, ...filesB, ...filesC].length
        ? [...(editMeeting?.attachments || []), ...files, ...filesB, ...filesC]
        : [],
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
        <div className="form-head"><div className="form-title">{editMeeting ? ' Edit Meeting' : ' Schedule Meeting'}</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">Title *</label><input className="form-input" value={title} onChange={e => setTitle(e.target.value)} required /></div>
          <div className="form-row">
            <div className="form-group"><label className="form-label">Date *</label><input className="form-input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
            <div className="form-group" style={{ display: 'flex', gap: 8 }}>
              <div style={{ flex: 1 }}><label className="form-label">Start Time *</label><input className="form-input" type="time" value={time} onChange={e => setTime(e.target.value)} required /></div>
              <div style={{ flex: 1 }}><label className="form-label">End Time</label><input className="form-input" type="time" value={endTime} onChange={e => setEndTime(e.target.value)} /></div>
            </div>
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
          <div className="form-group"><label className="form-label">Chairperson</label><input className="form-input" value={chairperson} onChange={e => setChairperson(e.target.value)} placeholder="Person chairing the meeting" /></div>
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
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary">{editMeeting ? 'Update' : 'Schedule'} Meeting</Button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Document Form ── */
function DocumentForm({ editDoc, error, onSave, onClose }: { editDoc?: AdminDocument | null; error?: string; onSave: (d: AdminDocument) => void; onClose: () => void }) {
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
    if (!allFiles.length) return;
    const f = allFiles[0];
    onSave({
      id: editDoc?.id || '', name: f?.name || name, type: f?.type || name.split('.').pop()?.toUpperCase() || 'PDF',
      category, uploadedBy: '', uploadDate: today(), size: f?.size || 0,
      status: 'Draft', description: desc, tags: [], attachments: allFiles.map(({ data, ...file }) => ({ ...file, url: data })),
    });
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="form-window" style={{ width: 440 }} onClick={e => e.stopPropagation()}>
        <div className="form-head"><div className="form-title"> Upload Document</div><button className="form-close" onClick={onClose}>✕</button></div>
        <form className="form-body" onSubmit={handleSubmit}>
          <div className="form-group"><label className="form-label">File Name *</label><input className="form-input" value={name} onChange={e => setName(e.target.value)} required placeholder="e.g. Report_2026.pdf" /></div>
          <div className="form-group"><label className="form-label">Category</label><select className="form-select" value={category} onChange={e => setCategory(e.target.value)}><option value="Policies">Policies</option><option value="Quality">Quality</option><option value="Finance">Finance</option><option value="Legal">Legal</option><option value="Templates">Templates</option><option value="Administration">Administration</option></select></div>
          <div className="form-group"><label className="form-label">Description</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} rows={2} /></div>
          <FileUpload files={files} setFiles={(fn) => setFiles(typeof fn === 'function' ? fn(files) : fn)} color="#A85622"/>
          <FileUpload files={filesB} setFiles={(fn) => setFilesB(typeof fn === 'function' ? fn(filesB) : fn)} color="#A85622"/>
          <FileUpload files={filesC} setFiles={(fn) => setFilesC(typeof fn === 'function' ? fn(filesC) : fn)} color="#A85622"/>
          {error && <p role="alert">{error}</p>}
          <div className="form-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" variant="primary" disabled={files.length + filesB.length + filesC.length === 0}>Upload</Button></div>
        </form>
      </div>
    </div>
  );
}

/* ── Mini Meetings ── */
function MiniMeetings({ meetings, isAdmin, statusFlow, onStatusChange, onSaveMoM, allActionItems, privileged, onEdit, onAdd }: {
  meetings: AdminMeeting[]; isAdmin: boolean; statusFlow: Record<string, string[]>;
  onStatusChange: (id: string, s: string) => void;
  onSaveMoM: (meeting: AdminMeeting, actionsForThisMeeting: AdminActionItem[]) => void;
  allActionItems: AdminActionItem[];
  /** Confidential meetings are only visible to privileged (manager+) users. */
  privileged: boolean;
  onEdit: (id: string) => void; onAdd: () => void;
}) {
  const today = new Date();
  const [calMonth, setCalMonth] = useState(today.getMonth());
  const [calYear, setCalYear] = useState(today.getFullYear());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState('');
  const [detailMeeting, setDetailMeeting] = useState<AdminMeeting | null>(null);
  const [minutesEdit, setMinutesEdit] = useState<AdminMeeting | null>(null);

  // Confidentiality gate: hide restricted meetings from non-privileged roles.
  const visible = useMemo(() => meetings.filter(m => !m.confidential || privileged), [meetings, privileged]);

  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const dayLabels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const getStatusColor = (s: string) => ({ Scheduled: '#005172', Confirmed: '#126B93', 'In Progress': '#C46A34', Completed: '#1F6E43', 'Minutes Pending': '#D59D4F', Submitted: '#A85622', Closed: '#767266', Cancelled: '#A32A22' }[s] || '#888');

  const meetingDates = useMemo(() => {
    const map = new Map<string, AdminMeeting[]>();
    visible.filter(m => {
      const d = new Date(m.date);
      return d.getMonth() === calMonth && d.getFullYear() === calYear;
    }).forEach(m => {
      if (!map.has(m.date)) map.set(m.date, []);
      map.get(m.date)!.push(m);
    });
    return map;
  }, [visible, calMonth, calYear]);

  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const firstDay = new Date(calYear, calMonth, 1).getDay();

  const selectedMeetings = visible
    .filter(m => selectedDate ? m.date === selectedDate : (new Date(m.date).getMonth() === calMonth && new Date(m.date).getFullYear() === calYear))
    .filter(m => !filterStatus || m.status === filterStatus)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));

  // If the current month has no meetings (and no specific date is picked),
  // fall back to listing ALL meetings so details and minutes stay reachable.
  const fallbackAll = !selectedDate && selectedMeetings.length === 0;
  const displayMeetings = fallbackAll
    ? visible.filter(m => !filterStatus || m.status === filterStatus).sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
    : selectedMeetings;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div className="section-label" style={{ margin: 0 }}>
           {selectedDate || `${monthNames[calMonth]} ${calYear}`}
          {selectedDate && <span style={{ fontWeight: 400, color: 'var(--text-sub)', marginLeft: 4 }}>({selectedMeetings.length})</span>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)} style={{ width: 140, padding: '5px 10px', fontSize: 12 }}>
            <option value="">All</option><option value="Scheduled">Scheduled</option><option value="Confirmed">Confirmed</option>
            <option value="In Progress">In Progress</option><option value="Completed">Completed</option>
            <option value="Minutes Pending">Minutes Pending</option><option value="Submitted">Submitted</option>
            <option value="Closed">Closed</option><option value="Cancelled">Cancelled</option>
          </select>
          <Button size="sm" onClick={() => { const d = new Date(); setCalMonth(d.getMonth()); setCalYear(d.getFullYear()); setSelectedDate(null); }}>Today</Button>
          <Button size="sm" onClick={() => printContent('Meetings Calendar', `
            <table><thead><tr><th>Title</th><th>Date</th><th>Time</th><th>Location</th><th>Organizer</th><th>Participants</th><th>Status</th></tr></thead>
            <tbody>${visible.map(m => `<tr><td>${m.title}</td><td>${m.date}</td><td>${m.time}</td><td>${m.location}</td><td>${m.organizer}</td><td>${m.participants.length}</td><td><span class="badge badge-${m.status === 'Completed' ? 'green' : m.status === 'Cancelled' ? 'red' : m.status === 'In Progress' ? 'gold' : 'blue'}">${m.status}</span></td></tr>`).join('')}</tbody></table>
            <div class="section"><h3>Summary</h3><p style="font-size:14px">Total: ${visible.length} · Upcoming: ${visible.filter(m => m.status === 'Scheduled' || m.status === 'In Progress').length} · Completed: ${visible.filter(m => m.status === 'Completed').length} · Cancelled: ${visible.filter(m => m.status === 'Cancelled').length}</p></div>
          `)}>Print</Button>
          <Button variant="primary" onClick={onAdd}>+ Schedule</Button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 20 }}>
        {/* Mini Calendar Grid */}
        <div style={{ flex: '0 0 340px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <Button size="sm" icon="chev" style={{ transform: 'rotate(90deg)' }} aria-label="Previous month" onClick={() => { if (calMonth === 0) { setCalMonth(11); setCalYear(calYear - 1); } else setCalMonth(calMonth - 1); }}>‹</Button>
            <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-main)' }}>{monthNames[calMonth]} {calYear}</span>
            <Button size="sm" aria-label="Next month" onClick={() => { if (calMonth === 11) { setCalMonth(0); setCalYear(calYear + 1); } else setCalMonth(calMonth + 1); }}>›</Button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 2, marginBottom: 2 }}>
            {dayLabels.map(d => <div key={d} style={{ textAlign:'center', fontSize:12, fontWeight:700, color:'var(--text-sub)', padding:'4px 0', textTransform:'uppercase' }}>{d}</div>)}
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
                  textAlign:'center', padding:'6px 0', cursor:'pointer', borderRadius:10,
                  fontSize: 12, fontWeight: isToday ? 800 : 500,
                  background: isSel ? '#005172' : isToday ? '#F1EDD8' : 'transparent',
                  color: isSel ? '#fff' : 'var(--text-main)',
                  transition: 'all .1s', position: 'relative',
                }}>
                  <div>{day}</div>
                  {ms.length > 0 && (
                    <div style={{ display:'flex', justifyContent:'center', gap: 1, marginTop: 2 }}>
                      {ms.slice(0,3).map(x => <div key={x.id} style={{ width:5, height:5, borderRadius:'50%', background:getStatusColor(x.status), display:'inline-block' }} />)}
                      {ms.length > 3 && <span style={{ fontSize:12, color:'var(--text-sub)' }}>+</span>}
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
              {selectedDate ? ` ${selectedDate}` : fallbackAll ? 'All Meetings' : ` ${monthNames[calMonth]}`}
            </div>
            {fallbackAll && (
              <div style={{ padding:'8px 12px 2px', fontSize:12, color:'var(--muted)' }}>
                No meetings in {monthNames[calMonth]} — showing all {displayMeetings.length}, most recent first
              </div>
            )}
            {displayMeetings.length === 0 ? (
              <div style={{ textAlign:'center', padding:24, fontSize:12, color:'var(--muted)' }}>
                {selectedDate ? 'No meetings on this date' : 'No meetings this month'}
              </div>
            ) : displayMeetings.map(m => (
              <div key={m.id} onClick={() => setDetailMeeting(m)} style={{ cursor:'pointer', padding:10, borderRadius:10, marginBottom:8, background:'var(--row-hover)', border:'1px solid var(--border)', borderLeft:`3px solid ${getStatusColor(m.status)}` }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:4 }}>
                  <div><span style={{ fontSize:12, fontWeight:700, color:'var(--text-main)' }}>{m.title}</span></div>
                  <div style={{ display:'flex', gap:4, alignItems:'center' }}>
                    {statusBadge(m.status)}
                    {isAdmin && <Button size="sm" style={{ fontSize:12, padding:'2px 6px' }} title="Edit" onClick={(e) => { e.stopPropagation(); onEdit(m.id); }}>✎</Button>}
                    <Button size="sm" style={{ fontSize:12, padding:'2px 6px' }}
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
                        ${m.agenda ? `<div class="section"><h3>Agenda</h3><p style="font-size:14px;white-space:pre-line">${m.agenda}</p></div>` : ''}
                        ${m.attendance.length ? `<div class="section"><h3>Attendance</h3><p style="font-size:14px">${m.attendance.map(a => typeof a === 'string' ? a : `${a.name} (${a.status})`).join(', ')}</p></div>` : ''}
                      `); }}>🖨</Button>
                  </div>
                </div>
                <div style={{ fontSize:12, color:'var(--text-sub)', marginBottom:2 }}> {m.date} ·  {m.time.slice(0,5)} ·  {m.meetingType === 'Online' ? (m.onlineLink || m.location) : m.location}</div>
                <div style={{ fontSize:12, color:'var(--text-sub)', marginBottom:2 }}> {m.organizer} ·  {m.participants.length} participants ·  <span className="badge" style={{ background: priorityColor(m.priority || 'Medium'), color: '#fff', fontSize: 12, padding: '1px 6px' }}>{m.priority || 'Medium'}</span></div>
                {m.agenda && <div style={{ fontSize:12, color:'var(--text-sub)', marginTop:4, lineHeight:1.4, whiteSpace:'pre-line' }}> {m.agenda.split('\n').slice(0,3).join(' · ')}</div>}
                <div style={{ fontSize:12, color:'var(--muted)', marginTop:4 }}> {m.attendance.length}/{m.participants.length} attended{m.reminderSent && ' ·  Reminder sent'}{m.recurrence && m.recurrence !== 'None' ? ` ·  Repeats: ${m.recurrence}` : ''}</div>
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
              <button className="form-close" onClick={() => setDetailMeeting(null)}>✕</button>
            </div>
            <div className="form-body">
              <table style={{ width:'100%', borderCollapse:'collapse' }}>
                <tbody>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)', width:130 }}>Title</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.title}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Date</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.date}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Time</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.time || '—'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Type</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.meetingType || 'Internal'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Location</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.meetingType === 'Online' ? (detailMeeting.onlineLink || '—') : (detailMeeting.location || '—')}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Priority</td><td style={{ padding:'6px 10px', fontSize:14 }}><span className="badge" style={{ background: priorityColor(detailMeeting.priority || 'Medium'), color: '#fff', fontSize: 12 }}>{detailMeeting.priority || 'Medium'}</span></td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Organizer</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.organizer || '—'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Status</td><td style={{ padding:'6px 10px' }}>{statusBadge(detailMeeting.status)}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Participants</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.participants.length ? detailMeeting.participants.join(', ') : '—'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Attendance</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.attendance.length ? detailMeeting.attendance.map(a => typeof a === 'string' ? a : `${a.name} (${a.status})`).join(', ') : '—'} ({detailMeeting.attendance.length}/{detailMeeting.participants.length})</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Department</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.department || 'Administration'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Reminder</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.reminderSent ? 'Sent' : 'Not sent'}</td></tr>
                  <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Recurrence</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.recurrence || 'None'}</td></tr>
                  {detailMeeting.refNo && <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>MoM Ref</td><td style={{ padding:'6px 10px', fontSize:14 }}>{detailMeeting.refNo}{detailMeeting.chairperson ? <> · Chair: {detailMeeting.chairperson}</> : null}{detailMeeting.endTime ? <> · Ends {detailMeeting.endTime}</> : null}{detailMeeting.confidential ? <> · <span className="badge badge-red" style={{ fontSize: 12 }}>Confidential</span></> : null}</td></tr>}
                  {detailMeeting.mom && <tr><td style={{ fontWeight:600, padding:'6px 10px', fontSize:12, color:'var(--text-sub)' }}>Minutes Status</td><td style={{ padding:'6px 10px' }}><span className={`badge ${detailMeeting.mom.status === 'Approved' || detailMeeting.mom.status === 'Finalized' ? 'badge-green' : detailMeeting.mom.status === 'Submitted for Approval' ? 'badge-gold' : 'badge-gray'}`} style={{ fontSize: 12 }}>{detailMeeting.mom.status}</span></td></tr>}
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
                <div style={{ marginTop: 12, padding: 10, background: '#FBFAF5', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight:700, fontSize:12, marginBottom:6, color: 'var(--fac-primary)' }}> Meeting Minutes</div>
                  {detailMeeting.attachments.length > 0 && (
                    <div style={{ marginBottom: detailMeeting.minutes ? 8 : 0 }}>
                      <div style={{ fontWeight:600, fontSize:12, marginBottom:4, color:'var(--text-sub)' }}>Attachments ({detailMeeting.attachments.length})</div>
                      <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                        {detailMeeting.attachments.map((a, i) => (
                          <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'6px 10px', background:'var(--card)', borderRadius:6, border:'1px solid var(--border)' }}>
                            <span style={{ fontSize:12 }}>{a.name}</span>
                            <a href={a.url} target="_blank" rel="noopener noreferrer" className="btn-sm" style={{ textDecoration:'none', fontSize:12, padding:'4px 10px', background: 'var(--fac-primary)', color:'#fff', borderRadius:6 }}>Open</a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {detailMeeting.minutes && (
                    <div>
                      <div style={{ fontWeight:600, fontSize:12, marginBottom:4, color:'var(--text-sub)' }}>Minutes Text</div>
                      <div style={{ fontSize:12, color:'var(--text-main)', whiteSpace:'pre-line', lineHeight:1.5, padding:'8px 10px', background:'var(--card)', borderRadius:6, maxHeight:180, overflow:'auto' }}>{detailMeeting.minutes}</div>
                    </div>
                  )}
                </div>
              )}
              <div className="form-actions" style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Button type="button" variant="primary" style={{ fontSize: 12 }} onClick={() => {
                  setMinutesEdit(detailMeeting);
                }}>📝 Minutes of Meeting</Button>
                {isAdmin && (statusFlow[detailMeeting.status] || []).map(nextStatus => (
                  <Button key={nextStatus} type="button" size="sm" variant={nextStatus === 'Cancelled' ? 'danger' : 'primary'} style={{
                    fontSize: 12,
                  }} onClick={() => { onStatusChange(detailMeeting.id, nextStatus); setDetailMeeting(null); }}>
                    → {nextStatus}
                  </Button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {minutesEdit && (
        <MinutesOfMeeting
          meeting={minutesEdit}
          allMeetings={visible}
          allActionItems={allActionItems}
          onSave={onSaveMoM}
          onClose={() => setMinutesEdit(null)}
        />
      )}
    </>
  );
}

/* ── Meeting History ── */
function MeetingHistory({ meetings, onSaveMoM, allActionItems, privileged }: {
  meetings: AdminMeeting[];
  onSaveMoM?: (meeting: AdminMeeting, actionsForThisMeeting: AdminActionItem[]) => void;
  allActionItems: AdminActionItem[];
  privileged: boolean;
}) {
  const ORG_DEPARTMENTS = useAdminDeptNames(STATIC_ORG_DEPARTMENTS);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [viewDetail, setViewDetail] = useState<AdminMeeting | null>(null);
  const [minutesEdit, setMinutesEdit] = useState<AdminMeeting | null>(null);

  // Confidentiality gate: hide restricted meetings from non-privileged roles.
  const visible = useMemo(() => meetings.filter(m => !m.confidential || privileged), [meetings, privileged]);

  const filtered = visible.filter(m => {
    if (search && !m.title.toLowerCase().includes(search.toLowerCase()) && !m.date.includes(search)) return false;
    if (statusFilter && m.status !== statusFilter) return false;
    if (deptFilter && (m.department || 'Administration') !== deptFilter) return false;
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));

  const statusOptions = ['Scheduled', 'Confirmed', 'In Progress', 'Completed', 'Minutes Pending', 'Submitted', 'Closed', 'Cancelled'];

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <input className="form-input" style={{ width: 200, padding: '5px 10px', fontSize: 12 }} placeholder="Search title or date..." value={search} onChange={e => setSearch(e.target.value)} />
        <select className="form-select" style={{ width: 140, padding: '5px 10px', fontSize: 12 }} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="form-select" style={{ width: 160, padding: '5px 10px', fontSize: 12 }} value={deptFilter} onChange={e => setDeptFilter(e.target.value)}>
          <option value="">All Departments</option>
          {ORG_DEPARTMENTS.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{filtered.length} meetings</span>
      </div>

      {filtered.length === 0 ? (
        <div className="placeholder"><div className="ph-title">No meetings found</div></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filtered.map(m => (
            <div key={m.id} className="card-sm" style={{ cursor: 'pointer', borderLeft: `3px solid ${({ Scheduled: '#005172', Confirmed: '#126B93', 'In Progress': '#C46A34', Completed: '#1F6E43', 'Minutes Pending': '#D59D4F', Submitted: '#A85622', Closed: '#767266', Cancelled: '#A32A22' }[m.status] || '#888')}` }}
              onClick={() => setViewDetail(m)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{m.title}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>{m.date} · {m.time.slice(0,5)} · {m.organizer || '—'} · {m.department || 'Administration'}</div>
                </div>
                <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  {statusBadge(m.status)}
                  <span className="badge" style={{ background: priorityColor(m.priority || 'Medium'), color: '#fff', fontSize: 12 }}>{m.priority || 'Medium'}</span>
                </div>
              </div>
              {m.history && m.history.length > 0 && (
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>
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
            <div className="form-head"><div className="form-title">{viewDetail.title}</div><button className="form-close" onClick={() => setViewDetail(null)}>✕</button></div>
            <div className="form-body">
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <tbody>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 12, color: 'var(--text-sub)', width: 120 }}>Date</td><td style={{ padding: '4px 8px', fontSize: 12 }}>{viewDetail.date}</td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 12, color: 'var(--text-sub)' }}>Time</td><td style={{ padding: '4px 8px', fontSize: 12 }}>{viewDetail.time || '—'}</td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 12, color: 'var(--text-sub)' }}>Status</td><td style={{ padding: '4px 8px' }}>{statusBadge(viewDetail.status)}</td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 12, color: 'var(--text-sub)' }}>Priority</td><td style={{ padding: '4px 8px' }}><span className="badge" style={{ background: priorityColor(viewDetail.priority || 'Medium'), color: '#fff', fontSize: 12 }}>{viewDetail.priority || 'Medium'}</span></td></tr>
                  <tr><td style={{ fontWeight: 600, padding: '4px 8px', fontSize: 12, color: 'var(--text-sub)' }}>Organizer</td><td style={{ padding: '4px 8px', fontSize: 12 }}>{viewDetail.organizer || '—'}</td></tr>
                </tbody>
              </table>
              {viewDetail.history && viewDetail.history.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>History</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflow: 'auto' }}>
                    {viewDetail.history.map((h, i) => (
                      <div key={i} style={{ fontSize: 12, color: 'var(--text-sub)', padding: '4px 8px', background: 'var(--row-hover)', borderRadius: 6 }}>
                        <span style={{ fontWeight: 600 }}>{h.action}</span> — {h.user} <span style={{ color: 'var(--muted)', fontSize: 12 }}>{h.date}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {viewDetail.minutes && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 6 }}>Meeting Minutes</div>
                  <div style={{ fontSize: 12, color: 'var(--text-main)', whiteSpace: 'pre-wrap', lineHeight: 1.55, padding: '8px 10px', background: 'var(--row-hover)', borderRadius: 6, maxHeight: 260, overflow: 'auto' }}>{viewDetail.minutes}</div>
                </div>
              )}
              <div className="form-actions" style={{ marginTop: 12, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <Button variant="secondary" onClick={() => setViewDetail(null)}>Close</Button>
                {onSaveMoM && (
                  <Button type="button" variant="primary" style={{ fontSize: 12 }} onClick={() => {
                    setMinutesEdit(viewDetail);
                    setViewDetail(null);
                  }}>📝 Minutes of Meeting</Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {minutesEdit && onSaveMoM && (
        <MinutesOfMeeting
          meeting={minutesEdit}
          allMeetings={visible}
          allActionItems={allActionItems}
          onSave={onSaveMoM}
          onClose={() => setMinutesEdit(null)}
        />
      )}
    </div>
  );
}

/* ── Action Items View (upgraded: filters, progress tracking, overdue) ── */
function ActionItemsView({ actionItems, setActionItems, meetings, isAdmin, onNotify }: {
  actionItems: AdminActionItem[]; setActionItems: React.Dispatch<React.SetStateAction<AdminActionItem[]>>;
  meetings: AdminMeeting[]; isAdmin: boolean;
  /** Reuses the module's audit notification stream. */
  onNotify?: (type: string, message: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [meetingFilter, setMeetingFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [desc, setDesc] = useState('');
  const [assignee, setAssignee] = useState('');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<AdminActionItem['priority']>('Medium');
  const [status, setStatus] = useState<AdminActionItem['status']>('Pending');
  const [progress, setProgress] = useState('');
  const [remarks, setRemarks] = useState('');
  const [meetingId, setMeetingId] = useState('');
  const [notes, setNotes] = useState('');

  /* Optional status driving: an item is visually overdue without being re-label-led */
  const overdueOf = (a: AdminActionItem) => isActionOverdue(a);

  const assigneeOptions = useMemo(() => Array.from(new Set(actionItems.map(a => a.assignee).filter(Boolean))).sort(), [actionItems]);

  const filteredItems = actionItems
    .filter(a => !filter || a.status === filter || (filter === 'Overdue' && overdueOf(a) && a.status !== 'Overdue'))
    .filter(a => !assigneeFilter || a.assignee === assigneeFilter)
    .filter(a => !meetingFilter || a.meetingId === meetingFilter)
    .filter(a => !search || a.description.toLowerCase().includes(search.toLowerCase()) || (a.remarks || '').toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const openNew = () => {
    setEditId(null); setDesc(''); setAssignee(''); setStartDate(''); setDueDate(''); setPriority('Medium');
    setStatus('Pending'); setProgress(''); setRemarks(''); setMeetingId(''); setNotes(''); setShowForm(true);
  };

  const openEdit = (a: AdminActionItem) => {
    setEditId(a.id); setDesc(a.description); setAssignee(a.assignee); setStartDate(a.startDate || ''); setDueDate(a.dueDate);
    setPriority(a.priority); setStatus(a.status); setProgress(a.progress != null ? String(a.progress) : '');
    setRemarks(a.remarks || ''); setMeetingId(a.meetingId); setNotes(a.notes || ''); setShowForm(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!desc || !assignee || !dueDate) return;
    const now = new Date().toISOString().slice(0, 10);
    if (editId) {
      setActionItems(prev => prev.map(a => a.id === editId ? {
        ...a, description: desc, assignee, startDate: startDate || undefined, dueDate, priority,
        status, notes,
        progress: progress === '' ? undefined : Math.max(0, Math.min(100, Number(progress))),
        remarks: remarks || undefined,
        completedAt: status === 'Completed' ? (a.completedAt || now) : undefined,
      } : a));
    } else {
      setActionItems(prev => [{
        id: `AI-{String(prev.reduce((mx, a) => { const m = /^AI-0*(\d+)$/.exec(a.id); return m ? Math.max(mx, +m[1]) : mx; }, 0) + 1).padStart(3, '0')}`,
        meetingId, description: desc, assignee,
        startDate: startDate || undefined, dueDate, priority, status,
        progress: progress === '' ? undefined : Math.max(0, Math.min(100, Number(progress))),
        remarks: remarks || undefined,
        completedAt: status === 'Completed' ? now : undefined,
        notes,
        ...(status === 'Completed' ? {} : {}),
      } as AdminActionItem, ...prev]);
    }
    setShowForm(false); setEditId(null);
  };

  /* Completion records its date and keeps the history (completedAt). */
  const markComplete = (id: string) => {
    const now = new Date().toISOString().slice(0, 10);
    setActionItems(prev => prev.map(a => a.id === id ? {
      ...a, status: 'Completed' as const, completedAt: a.completedAt || now,
      progress: a.progress ?? 100,
    } : a));
  };

  const markInProgress = (id: string) => {
    setActionItems(prev => prev.map(a => a.id === id ? { ...a, status: 'In Progress' as const } : a));
  };

  /* Due-date reminder through the existing notification mechanism. */
  const remindDue = (a: AdminActionItem) => {
    onNotify?.('meeting', `Reminder: "${a.description}" assigned to ${a.assignee}, due ${a.dueDate}`);
  };

  const pendingItems = filteredItems.filter(a => a.status === 'Pending');
  const inProgressItems = filteredItems.filter(a => a.status === 'In Progress');
  const completedItems = filteredItems.filter(a => a.status === 'Completed');
  const overdueItems = filteredItems.filter(a => overdueOf(a) && a.status !== 'Completed');

  const statusBadgeCl = (s: string) => ({
    Pending: 'badge-gold', 'In Progress': 'badge-blue', Completed: 'badge-green',
    'On Hold': 'badge-gray', Cancelled: 'badge-gray', Overdue: 'badge-red',
  }[s] || 'badge-gray');

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div className="section-label" style={{ margin: 0 }}>Action Items ({actionItems.length})</div>
          {overdueItems.length > 0 && <span style={{ fontSize: 12, color: 'var(--fac-danger)', fontWeight: 600 }}> ⏰ {overdueItems.length} overdue</span>}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <input className="form-input" style={{ width: 150, padding: '5px 10px', fontSize: 12 }} placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} />
          <select className="form-select" style={{ width: 120, padding: '5px 10px', fontSize: 12 }} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="">All Status</option>
            {['Pending', 'In Progress', 'On Hold', 'Completed', 'Cancelled', 'Overdue'].map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select className="form-select" style={{ width: 140, padding: '5px 10px', fontSize: 12 }} value={assigneeFilter} onChange={e => setAssigneeFilter(e.target.value)}>
            <option value="">All Assignees</option>
            {assigneeOptions.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
          <select className="form-select" style={{ width: 160, padding: '5px 10px', fontSize: 12 }} value={meetingFilter} onChange={e => setMeetingFilter(e.target.value)}>
            <option value="">All Meetings</option>
            {meetings.map(m => <option key={m.id} value={m.id}>{m.refNo ? `{m.refNo} · ` : ''}{m.title}</option>)}
          </select>
          {isAdmin && <Button variant="primary" onClick={openNew}>+ New Item</Button>}
        </div>
      </div>

      {/* Stats cards */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 24 }}>
        <div className="kp" style={{ borderTopColor: 'var(--fac-primary)', borderTopStyle: 'solid', borderTopWidth: '4px', flex: '1 1 150px' }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--fac-primary)', letterSpacing: '0', marginTop: 2 }}>{pendingItems.length}</div>
          <div style={{ fontSize: 12, color: 'var(--fac-text)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Pending</div>
        </div>
        <div className="kp" style={{ borderTopColor: '#4B471A', borderTopStyle: 'solid', borderTopWidth: '4px', flex: '1 1 150px' }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: '#4B471A', letterSpacing: '0', marginTop: 2 }}>{inProgressItems.length}</div>
          <div style={{ fontSize: 12, color: 'var(--fac-text)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>In Progress</div>
        </div>
        <div className="kp" style={{ borderTopColor: 'var(--fac-accent)', borderTopStyle: 'solid', borderTopWidth: '4px', flex: '1 1 150px' }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--fac-accent)', letterSpacing: '0', marginTop: 2 }}>{completedItems.length}</div>
          <div style={{ fontSize: 12, color: 'var(--fac-text)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Completed</div>
        </div>
        <div className="kp" style={{ borderTopColor: 'var(--fac-accent)', borderTopStyle: 'solid', borderTopWidth: '4px', flex: '1 1 150px' }}>
          <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--fac-accent)', letterSpacing: '0', marginTop: 2 }}>{overdueItems.length}</div>
          <div style={{ fontSize: 12, color: 'var(--fac-text)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Overdue</div>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="placeholder"><div className="ph-title">No action items</div></div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {filteredItems.map(a => {
            const meeting = meetings.find(m => m.id === a.meetingId);
            const isOverdue = overdueOf(a);
            return (
              <div key={a.id} className="card-sm" style={{
                borderLeft: `3px solid {isOverdue && a.status !== 'Completed' ? '#A32A22' : ({ Low: '#767266', Medium: '#D59D4F', High: '#C46A34', Urgent: '#005172', Critical: '#A85622' }[a.priority] || '#888')}`,
                opacity: a.status === 'Completed' || a.status === 'Cancelled' ? 0.6 : 1,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2 }}>{a.description}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-sub)' }}>
                      {a.id} · Assigned to: {a.assignee}
                      {a.startDate && <> · Start: {a.startDate}</>} · Due: {a.dueDate}
                      {isOverdue && a.status !== 'Completed' && <span style={{ color: 'var(--fac-danger)', fontWeight: 600 }}> (OVERDUE)</span>}
                    </div>
                    {meeting && <div style={{ fontSize: 12, color: 'var(--muted)' }}>From: {meeting.refNo ? `{meeting.refNo} — ` : ''}{meeting.title}</div>}
                    {a.progress != null && (
                      <div style={{ marginTop: 4, maxWidth: 220 }}>
                        <div style={{ height: 4, background: 'var(--border)', borderRadius: 2 }}>
                          <div style={{ height: 4, width: `{a.progress}%`, background: a.progress >= 100 ? '#1F6E43' : '#005172', borderRadius: 2 }} />
                        </div>
                      </div>
                    )}
                    {(a.remarks || a.notes) && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{a.remarks || a.notes}</div>}
                    {a.completedAt && <div style={{ fontSize: 12, color: '#1F6E43', marginTop: 2 }}>✓ Completed on {a.completedAt}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center', flexShrink: 0, marginLeft: 8 }}>
                    <span className="badge" style={{ background: priorityColor(a.priority), color: '#fff', fontSize: 12 }}>{a.priority}</span>
                    <span className={`badge {statusBadgeCl(a.status)}`} style={{ fontSize: 12 }}>{a.status}</span>
                    {isAdmin && a.status !== 'Completed' && (
                      <>
                        <Button size="sm" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => openEdit(a)} title="Edit">✎</Button>
                        <Button size="sm" variant="accent" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => remindDue(a)} title="Send reminder">🔔</Button>
                        {a.status === 'Pending' && <Button size="sm" variant="primary" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => markInProgress(a.id)}>Start</Button>}
                        <Button size="sm" variant="success" style={{ fontSize: 12, padding: '2px 6px' }} onClick={() => markComplete(a.id)}>Done</Button>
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
          <div className="form-window" style={{ width: 500 }} onClick={e => e.stopPropagation()}>
            <div className="form-head"><div className="form-title">{editId ? 'Edit Action Item' : 'New Action Item'}</div><button className="form-close" onClick={() => setShowForm(false)}>✕</button></div>
            <form className="form-body" onSubmit={handleSave}>
              <div className="form-group"><label className="form-label">Description *</label><textarea className="form-input" value={desc} onChange={e => setDesc(e.target.value)} required rows={2} /></div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Assignee *</label><input className="form-input" value={assignee} onChange={e => setAssignee(e.target.value)} required placeholder="Person name" /></div>
                <div className="form-group"><label className="form-label">Priority</label>
                  <select className="form-select" value={priority} onChange={e => setPriority(e.target.value as AdminActionItem['priority'])}>
                    <option value="Low">Low</option><option value="Medium">Medium</option><option value="High">High</option><option value="Critical">Critical</option><option value="Urgent">Urgent (legacy)</option>
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Start Date</label><input className="form-input" type="date" value={startDate} onChange={e => setStartDate(e.target.value)} /></div>
                <div className="form-group"><label className="form-label">Due Date *</label><input className="form-input" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} required /></div>
              </div>
              <div className="form-row">
                <div className="form-group"><label className="form-label">Status</label>
                  <select className="form-select" value={status} onChange={e => setStatus(e.target.value as AdminActionItem['status'])}>
                    {['Pending', 'In Progress', 'On Hold', 'Completed', 'Cancelled'].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="form-group"><label className="form-label">Progress %</label><input className="form-input" type="number" min={0} max={100} value={progress} onChange={e => setProgress(e.target.value)} placeholder="0-100" /></div>
              </div>
              <div className="form-group"><label className="form-label">Related Meeting</label>
                <select className="form-select" value={meetingId} onChange={e => setMeetingId(e.target.value)}>
                  <option value="">None</option>
                  {meetings.map(m => <option key={m.id} value={m.id}>{m.refNo ? `{m.refNo} · ` : ''}{m.title} ({m.date})</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Remarks</label><textarea className="form-input" value={remarks} onChange={e => setRemarks(e.target.value)} rows={2} /></div>
              <div className="form-group"><label className="form-label">Notes</label><textarea className="form-input" value={notes} onChange={e => setNotes(e.target.value)} rows={2} /></div>
              <div className="form-actions"><Button type="button" variant="secondary" onClick={() => setShowForm(false)}>Cancel</Button><Button type="submit" variant="primary">{editId ? 'Update' : 'Create'} Item</Button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
