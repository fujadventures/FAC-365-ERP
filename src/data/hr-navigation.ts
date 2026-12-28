export type HrView = 'dashboard' | 'hr-dashboard' | 'employees' | 'documents' | 'attendance' | 'leave' | 'requests' | 'hr-requests'
  | 'approvals' | 'recruitment' | 'onboarding' | 'performance' | 'self-service' | 'payroll' | 'wps' | 'calendar'
  | 'exec-dashboard' | 'my-budget' | 'users' | 'settings' | 'grievances' | 'announcements' | 'job-descriptions' | 'my-job' | 'workforce';

export const HR_VIEWS: { id: HrView; label: string; icon: string }[] = [
  { id: 'dashboard',   label: 'HR Dashboard',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="6" height="6" rx="1"/><rect x="11" y="3" width="6" height="6" rx="1"/><rect x="3" y="11" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/></svg>' },
  { id: 'hr-dashboard', label: 'HR Analytics',       icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 18 8 8l4 4 6-8"/><path d="M16 4h4v4"/></svg>' },
  { id: 'employees',   label: 'Employees',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="7.5" cy="6.5" r="2.5"/><path d="M2 17c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><circle cx="13" cy="6.5" r="2"/><path d="M11 17c0-2.5 2-4 4.5-4S20 14.5 20 17"/></svg>' },
  { id: 'grievances', label: 'Employee Grievances', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 3h12v10H8l-4 4z"/><path d="M7 6h6M7 9h4"/></svg>' },
  { id: 'announcements', label: 'HR Announcements', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 7h4l9-4v14l-9-4H3zM5 13v4h3l-1-4"/></svg>' },
  { id: 'users',       label: 'Users & Departments',  icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="8" r="3"/><path d="M5 17c0-3 2-5 5-5s5 2 5 5"/><rect x="2" y="3" width="16" height="14" rx="2"/></svg>' },
  { id: 'documents',   label: 'Documents',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><path d="M8 10h6M8 13h6"/></svg>' },
  { id: 'job-descriptions', label: 'Job Descriptions', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="2" width="14" height="16" rx="2"/><path d="M7 2v3h6V2"/><path d="M7 9h6M7 12h6M7 15h4"/></svg>' },
  { id: 'workforce', label: 'Workforce & Pay Planning', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="7" y="2" width="6" height="4" rx="1"/><rect x="2" y="13" width="6" height="4" rx="1"/><rect x="12" y="13" width="6" height="4" rx="1"/><path d="M10 6v4M5 13v-3h10v3"/></svg>' },
  { id: 'my-job', label: 'My Job', icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="6" width="16" height="11" rx="2"/><path d="M7 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M2 11h16"/></svg>' },
  { id: 'attendance',  label: 'Attendance',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/><path d="m7 13 2 2 4-4"/></svg>' },
  { id: 'leave',       label: 'Leave Management',     icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/><path d="m8 11 4 4"/><path d="m12 11-4 4"/></svg>' },
  { id: 'calendar',    label: 'Calendar',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="3" width="16" height="15" rx="2"/><path d="M2 7h16"/><path d="M6 1v4"/><path d="M14 1v4"/></svg>' },
  { id: 'recruitment', label: 'Recruitment',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M10 6v8"/><path d="M6 10h8"/></svg>' },
  { id: 'onboarding',  label: 'Onboarding',           icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 17V9l7-5 7 5v8"/><path d="M8 17v-5h4v5"/></svg>' },
  { id: 'performance', label: 'Performance',          icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M2 18 8 8l4 4 6-8"/><path d="M16 4h4v4"/></svg>' },
  { id: 'requests',    label: 'Service Requests',     icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 2h8l4 4v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M12 2v4h4"/><path d="M6 9h8"/><path d="M6 12h6"/><path d="M6 15h4"/></svg>' },
  { id: 'hr-requests', label: 'Doc Requests',         icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="14" height="14" rx="2"/><circle cx="10" cy="10" r="3"/><path d="M10 7v6M7 10h6"/></svg>' },
  { id: 'approvals',   label: 'Approvals',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M6.5 10.5l2.3 2.3 4.7-5"/></svg>' },
  { id: 'self-service', label: 'Self-Service',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="7" r="3"/><path d="M4 17c0-3 2.7-5 6-5s6 2 6 5"/></svg>' },
  { id: 'payroll',     label: 'Payroll',              icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="1" y="4" width="18" height="12" rx="2"/><path d="M1 8h18"/><rect x="12" y="10" width="6" height="3" rx="1"/></svg>' },
  { id: 'wps',         label: 'Payroll & WPS',        icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="16" height="10" rx="2"/><path d="M2 9h16"/><circle cx="12" cy="12" r="1.5"/></svg>' },
  { id: 'exec-dashboard', label: 'Executive View',    icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="8"/><path d="M10 2v16M2 10h16"/><circle cx="10" cy="10" r="2"/></svg>' },
  { id: 'my-budget',   label: 'My Budget',            icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="16" height="11" rx="2"/><path d="M2 9h16"/></svg>' },
  { id: 'settings',    label: 'Settings',             icon: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="10" cy="10" r="2.5"/><path d="M10 3v3M10 14v3M3 10h3M14 10h3M5 5l2 2M13 13l2 2M15 5l-2 2M7 13l-2 2"/></svg>' },
];

export interface HrViewGroup {
  id: string;
  label: string;
  /** Key into the sidebar's Lucide icon map. */
  icon: 'overview' | 'people' | 'time' | 'talent' | 'service' | 'payroll' | 'management';
  views: HrView[];
}

/** The sidebar's section headings in employee-lifecycle order. The dashboard
    stays on the "Human Resources" module row itself (as in Finance), so no
    screen appears twice. */
export const HR_VIEW_GROUPS: HrViewGroup[] = [
  { id: 'people-organization', label: 'People & Organization', icon: 'people', views: ['employees', 'users', 'documents', 'job-descriptions', 'workforce'] },
  { id: 'time-attendance', label: 'Time & Attendance', icon: 'time', views: ['attendance', 'leave', 'calendar'] },
  { id: 'talent', label: 'Talent', icon: 'talent', views: ['recruitment', 'onboarding', 'performance'] },
  { id: 'requests-self-service', label: 'Requests & Self-Service', icon: 'service', views: ['requests', 'hr-requests', 'grievances', 'approvals', 'self-service', 'my-job'] },
  { id: 'payroll', label: 'Payroll', icon: 'payroll', views: ['payroll', 'wps'] },
  { id: 'management', label: 'Management', icon: 'management', views: ['announcements', 'exec-dashboard', 'my-budget', 'settings'] },
];

const HR_VIEW_SLUGS: Record<HrView, string> = {
  dashboard: '',
  'hr-dashboard': 'dashboard',
  employees: 'employees',
  users: 'users',
  documents: 'documents',
  attendance: 'attendance',
  leave: 'leave',
  calendar: 'calendar',
  recruitment: 'recruitment',
  onboarding: 'onboarding',
  performance: 'performance',
  requests: 'service-requests',
  'hr-requests': 'requests',
  approvals: 'approvals',
  'self-service': 'self-service',
  payroll: 'payroll',
  wps: 'wps',
  'exec-dashboard': 'executive',
  'my-budget': 'budget',
  settings: 'settings',
  grievances: 'grievances',
  announcements: 'announcements',
  'job-descriptions': 'job-descriptions',
  'my-job': 'my-job',
  workforce: 'workforce',
};

export const hrViewHref = (view: HrView) => '/hr' + (HR_VIEW_SLUGS[view] ? '/' + HR_VIEW_SLUGS[view] : '');
