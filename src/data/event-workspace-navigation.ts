import { iconSvg } from '@/components/proto-v2/icons';

/** The pages of the approved design's Events menu, in its order. */
export const EVENT_SIDEBAR_VIEWS = [
  { id: 'all', label: 'All Events', icon: iconSvg('cal') },
  { id: 'workspace', label: 'Event Workspace', icon: iconSvg('grid') },
  { id: 'requests', label: 'Requests', icon: iconSvg('inbox') },
  { id: 'registrations', label: 'Registrations', icon: iconSvg('ticket') },
  { id: 'venues', label: 'Venues', icon: iconSvg('pin') },
  { id: 'vendors', label: 'Vendors & Purchasing', icon: iconSvg('cart') },
  { id: 'budget', label: 'Budget', icon: iconSvg('wallet') },
  { id: 'safety', label: 'Safety & Permits', icon: iconSvg('shield') },
  { id: 'approvals', label: 'Approvals', icon: iconSvg('checks') },
  { id: 'reports', label: 'Reports', icon: iconSvg('chart') },
  { id: 'settings', label: 'Settings', icon: iconSvg('settings') },
] as const;

export type EventPage = typeof EVENT_SIDEBAR_VIEWS[number]['id'];

/** Older addresses and the page that now holds what they showed. */
export const EVENT_OLD_VIEWS: Record<string, EventPage> = {
  proposals: 'requests', calendar: 'all', planning: 'workspace', tasks: 'workspace', logistics: 'workspace', resources: 'workspace', documents: 'workspace',
  attendees: 'registrations', procurement: 'vendors', expenses: 'budget', 'department-budget': 'budget', sponsorships: 'budget', risk: 'safety', permits: 'safety',
  feedback: 'reports', notifications: 'approvals',
};

export function eventSidebarSection(view: string): 'dashboard' | EventPage {
  const page = EVENT_OLD_VIEWS[view] || view;
  return EVENT_SIDEBAR_VIEWS.find(item => item.id === page)?.id ?? 'dashboard';
}
