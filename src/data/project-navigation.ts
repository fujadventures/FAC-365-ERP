export const PROJECT_VIEWS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'projects', label: 'Projects & Portfolio' },
  { id: 'requests', label: 'Project Requests' },
  { id: 'risks', label: 'Risks & Issues' },
  { id: 'myprojects', label: 'My Projects' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'mytasks', label: 'My Tasks' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'board', label: 'Kanban' },
  { id: 'reports', label: 'Reports' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'gantt', label: 'Gantt' },
  { id: 'audit', label: 'Activity & Audit' },
  { id: 'documents', label: 'Documents' },
  { id: 'budget', label: 'Budget' },
  { id: 'planning', label: 'Risks & Capacity' },
  { id: 'workflow', label: 'Workflow Config' },
] as const;


export const PROJECT_SIDEBAR_VIEWS = [
  { id: 'projects', label: 'Projects' },
  { id: 'mytasks', label: 'My Work' },
  { id: 'approvals', label: 'Approvals' },
  { id: 'reports', label: 'Reports' },
] as const;

export function projectSidebarSection(view: string) {
  if (view === 'myprojects' || view === 'mytasks') return 'mytasks';
  if (view === 'approvals' || view === 'workflow') return 'approvals';
  if (view === 'reports') return 'reports';
  if (view === 'dashboard' || !view) return 'dashboard';
  return 'projects';
}
