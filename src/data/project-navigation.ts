import { iconSvg } from '@/components/proto-v2/icons';

export const PROJECT_VIEWS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'projects', label: 'Projects' },
  { id: 'requests', label: 'Project Requests' },
  { id: 'workspace', label: 'Workspace' },
  { id: 'myprojects', label: 'My Projects' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'mytasks', label: 'My Tasks' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'risks', label: 'Risks & Issues' },
  { id: 'board', label: 'Kanban' },
  { id: 'reports', label: 'Reports' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'gantt', label: 'Schedule' },
  { id: 'site', label: 'Site & Quality' },
  { id: 'changes', label: 'Change Requests' },
  { id: 'settings', label: 'Settings' },
  { id: 'audit', label: 'Activity & Audit' },
  { id: 'documents', label: 'Documents' },
  { id: 'budget', label: 'Budget' },
  { id: 'planning', label: 'Resources' },
  { id: 'workflow', label: 'Workflow Config' },
] as const;

/** The pages of the approved design's Projects menu, in its order. */
export const PROJECT_SIDEBAR_VIEWS = [
  { id: 'projects', label: 'Projects', icon: iconSvg('layers') },
  { id: 'requests', label: 'Project Requests', icon: iconSvg('inbox') },
  { id: 'workspace', label: 'Workspace', icon: iconSvg('folder') },
  { id: 'tasks', label: 'Tasks', icon: iconSvg('check') },
  { id: 'gantt', label: 'Schedule', icon: iconSvg('kanban') },
  { id: 'planning', label: 'Resources', icon: iconSvg('users') },
  { id: 'budget', label: 'Budget', icon: iconSvg('wallet') },
  { id: 'site', label: 'Site & Quality', icon: iconSvg('tool') },
  { id: 'changes', label: 'Change Requests', icon: iconSvg('refresh') },
  { id: 'risks', label: 'Risks', icon: iconSvg('alert') },
  { id: 'approvals', label: 'Approvals', icon: iconSvg('checks') },
  { id: 'reports', label: 'Reports', icon: iconSvg('chart') },
  { id: 'settings', label: 'Settings', icon: iconSvg('settings') },
] as const;

/** Views that are part of another page: the menu lights that page. */
const PARENT_VIEW: Record<string, string> = {
  myprojects: 'projects', mytasks: 'tasks', board: 'tasks', calendar: 'gantt', documents: 'workspace', audit: 'reports', workflow: 'settings',
};

export function projectSidebarSection(view: string) {
  if (!view) return 'dashboard';
  const section = PARENT_VIEW[view] || view;
  return section === 'dashboard' || PROJECT_SIDEBAR_VIEWS.some(item => item.id === section) ? section : 'projects';
}
