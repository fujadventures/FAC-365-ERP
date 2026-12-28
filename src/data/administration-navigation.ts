import type { IconName } from '@/components/proto-v2/icons';

export type AdministrationView = 'dashboard' | 'desk' | 'approvals' | 'my-directives'
  | 'letters' | 'incoming' | 'outgoing-letters' | 'fac-official' | 'write' | 'templates' | 'codes'
  | 'meetings' | 'meeting-record' | 'actions' | 'committees' | 'rooms'
  | 'directives' | 'decisions' | 'circulars' | 'by-department'
  | 'calendar' | 'visitors' | 'room-plan' | 'travel'
  | 'documents' | 'contracts' | 'records' | 'reports'
  | 'my-budget' | 'budget-requests' | 'transfers' | 'budget-plan'
  /* Older addresses, kept so that saved links still open. */
  | 'outgoing' | 'official' | 'facfiles';

export interface AdministrationTab { id: AdministrationView; label: string; icon: IconName }
export interface AdministrationPage { id: AdministrationView; label: string; icon: string; tabs: AdministrationTab[] }

/** The seven pages of the menu. The tabs are addresses of their own; the Dashboard is the front page of the department. */
export const ADMINISTRATION_PAGES: AdministrationPage[] = [
  { id: 'desk', label: 'Manager\'s desk', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2.5" y="6" width="15" height="10.5" rx="2"/><path d="M7 6V4.5A1.5 1.5 0 0 1 8.5 3h3A1.5 1.5 0 0 1 13 4.5V6M2.5 11h15"/></svg>', tabs: [
    { id: 'desk', label: 'Today', icon: 'sun' }, { id: 'approvals', label: 'Approvals', icon: 'checks' }, { id: 'my-directives', label: 'My directives', icon: 'flag' }, { id: 'dashboard', label: 'Dashboard', icon: 'chart' },
  ] },
  { id: 'letters', label: 'Letters', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 13h4l1 2h4l1-2h4"/><path d="M3 13V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v9"/><path d="M10 3v7M7 7l3 3 3-3"/></svg>', tabs: [
    { id: 'letters', label: 'All letters', icon: 'layers' }, { id: 'incoming', label: 'Incoming', icon: 'inbox' }, { id: 'outgoing-letters', label: 'Outgoing', icon: 'send' }, { id: 'fac-official', label: 'FAC official', icon: 'award' },
    { id: 'write', label: 'Write a letter', icon: 'edit' }, { id: 'templates', label: 'Templates and contacts', icon: 'file' }, { id: 'codes', label: 'Codes and automation', icon: 'qr' },
  ] },
  { id: 'meetings', label: 'Meetings & committees', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/></svg>', tabs: [
    { id: 'meetings', label: 'Meetings', icon: 'cal' }, { id: 'meeting-record', label: 'Meeting record', icon: 'file' }, { id: 'actions', label: 'Actions', icon: 'checks' }, { id: 'committees', label: 'Committees', icon: 'users' }, { id: 'rooms', label: 'Rooms', icon: 'grid' },
  ] },
  { id: 'directives', label: 'Directives & decisions', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="7"/><path d="M6 10l3 3 5-5"/></svg>', tabs: [
    { id: 'directives', label: 'Follow-up', icon: 'target' }, { id: 'decisions', label: 'Decisions', icon: 'shield' }, { id: 'circulars', label: 'Circulars', icon: 'mega' }, { id: 'by-department', label: 'By department', icon: 'bars' },
  ] },
  { id: 'calendar', label: 'Calendar & visitors', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/></svg>', tabs: [
    { id: 'calendar', label: 'Calendar', icon: 'cal' }, { id: 'visitors', label: 'Appointments and visitors', icon: 'users' }, { id: 'room-plan', label: 'Rooms', icon: 'grid' }, { id: 'travel', label: 'Travel and invitations', icon: 'globe' },
  ] },
  { id: 'documents', label: 'Documents & records', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 3v5h5M7 9h6M7 12h4"/></svg>', tabs: [
    { id: 'documents', label: 'Library', icon: 'folder' }, { id: 'contracts', label: 'Contracts and licences', icon: 'brief' }, { id: 'records', label: 'Records and retention', icon: 'db' }, { id: 'reports', label: 'Search and reports', icon: 'search' },
  ] },
  { id: 'my-budget', label: 'Budget', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>', tabs: [
    { id: 'my-budget', label: 'Overview', icon: 'wallet' }, { id: 'budget-requests', label: 'Requests', icon: 'inbox' }, { id: 'transfers', label: 'Transfers', icon: 'refresh' }, { id: 'budget-plan', label: 'Next year', icon: 'chart' },
  ] },
];
/** Every address of the department. */
export const ADMINISTRATION_VIEWS: AdministrationTab[] = ADMINISTRATION_PAGES.flatMap(page => page.tabs);
export const administrationHref = (view: AdministrationView) => '/administration' + (view === 'dashboard' ? '' : '/' + (view === 'outgoing-letters' ? 'outgoing' : view));
export const pageOfView = (view: AdministrationView) => ADMINISTRATION_PAGES.find(page => page.tabs.some(tab => tab.id === view));
