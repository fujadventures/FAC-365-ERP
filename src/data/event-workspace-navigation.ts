export const EVENT_SIDEBAR_VIEWS = ['dashboard', 'all', 'requests', 'approvals', 'reports', 'settings'] as const;

export const EVENT_WORKSPACE_GROUPS = [
  { label: 'Planning & Tasks', views: ['planning', 'tasks'] },
  { label: 'Attendees', views: ['attendees'] },
  { label: 'Logistics', views: ['venues', 'vendors', 'resources', 'logistics'] },
  { label: 'Finance', views: ['budget', 'expenses', 'procurement', 'sponsorships'] },
  { label: 'Safety & Permits', views: ['risk', 'safety', 'permits'] },
  { label: 'Documents', views: ['documents'] },
  { label: 'Feedback', views: ['feedback'] },
] as const;

export function eventSidebarSection(view: string): typeof EVENT_SIDEBAR_VIEWS[number] {
  if (view === 'notifications') return 'approvals';
  if (view === 'feedback' || view === 'reports') return 'reports';
  if (view === 'department-budget' || view === 'all' || view === 'proposals' || view === 'calendar' ||
      EVENT_WORKSPACE_GROUPS.some(group => group.views.some(item => item === view))) return 'all';
  if (view === 'requests' || view === 'approvals' || view === 'settings') return view;
  return 'dashboard';
}
