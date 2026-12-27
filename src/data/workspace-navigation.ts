import type { ModuleId } from '@/types';
import { iconSvg } from '@/components/proto-v2/icons';

/* My workspace: the dashboard and the seven approved pages, in the design's order. Every employee has all of them. */
export const WORKSPACE_SIDEBAR_VIEWS: readonly { id: string; label: string; href: string; icon: string; moduleId?: ModuleId }[] = [
  { id: 'my-work', label: 'My Work', href: '/my-work', icon: iconSvg('home') },
  { id: 'planner', label: 'My Tasks', href: '/planner', icon: iconSvg('check'), moduleId: 'planner' },
  { id: 'journeys', label: 'My Journeys', href: '/journeys', icon: iconSvg('route'), moduleId: 'journeys' },
  { id: 'my-requests', label: 'My Requests', href: '/requests?mine=1', icon: iconSvg('send') },
  { id: 'hr-self-service', label: 'My HR & Pay', href: '/hr/self-service', icon: iconSvg('wallet'), moduleId: 'hr-self-service' },
  { id: 'my-work-reports', label: 'My Work Reports', href: '/my-work-reports', icon: iconSvg('file'), moduleId: 'my-work-reports' },
  { id: 'calendar', label: 'My Calendar', href: '/calendar', icon: iconSvg('cal'), moduleId: 'calendar' },
  { id: 'notifications', label: 'Announcements & Alerts', href: '/notifications', icon: iconSvg('bell'), moduleId: 'notifications' },
];
/** What a person must be allowed to open to see the page in a menu. */
export const workspaceModule = (view: { id: string; moduleId?: ModuleId }): ModuleId => view.moduleId ?? (view.id === 'my-requests' ? 'requests' : 'dashboard');

export const MY_WORK = '/my-work';
/** Older addresses, and the short names of the design files. */
export const WORKSPACE_OLD_PATHS: Record<string, string> = {
  '/work-report': '/my-work-reports?legacy=1', '/work-reports': '/my-work-reports', '/my-tasks': '/planner', '/my-requests': '/requests?mine=1', '/my-hr': '/hr/self-service', '/my-calendar': '/calendar', '/updates': '/notifications',
};
