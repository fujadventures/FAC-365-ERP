export type AdministrationView = 'dashboard' | 'outgoing' | 'incoming' | 'meetings' | 'documents' | 'records' | 'facfiles' | 'approvals' | 'reports' | 'calendar' | 'fac-official' | 'outgoing-letters' | 'official' | 'letters' | 'my-budget';

export const ADMINISTRATION_VIEWS: { id: AdministrationView; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>' },
  { id: 'outgoing-letters', label: 'Outgoing Letters', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 17l14-7L3 3l3 7-3 7z"/><path d="M6 10h8"/></svg>' },
  { id: 'incoming', label: 'Incoming Letters', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 13h4l1 2h4l1-2h4"/><path d="M3 13V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v9"/><path d="M10 3v7M7 7l3 3 3-3"/></svg>' },
  { id: 'fac-official', label: 'FAC Official Letter', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M3 7h5l1-2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7z"/></svg>' },
  { id: 'approvals', label: 'Pending Approvals', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><circle cx="10" cy="10" r="7"/><path d="M6 10l3 3 5-5"/></svg>' },
  { id: 'meetings', label: 'Meetings', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/></svg>' },

  { id: 'documents', label: 'Documents', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M5 3h6l5 5v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M11 3v5h5M7 9h6M7 12h4"/></svg>' },
  { id: 'records', label: 'Records & Retention', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><ellipse cx="10" cy="5" rx="6" ry="2.5"/><path d="M4 5v10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V5"/><path d="M4 10c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5"/></svg>' },
  { id: 'reports', label: 'Search & Reports', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><path d="M4 16V8M9 16V4M14 16v-5M19 16H2"/></svg>' },
  { id: 'calendar', label: 'Calendar', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="3" y="4" width="14" height="13" rx="2"/><path d="M3 8h14M7 2v3M13 2v3"/></svg>' },
  { id: 'my-budget', label: 'My Budget', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" width="16" height="16"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>' },
];
