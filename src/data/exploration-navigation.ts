import { iconSvg } from '@/components/proto-v2/icons';

/** The pages of the approved design's Exploration menu, in its order. */
export const EXPLORATION_SIDEBAR_VIEWS = [
  { id: 'missions', label: 'Missions', icon: iconSvg('compass') },
  { id: 'tracking', label: 'Check-ins & Tracking', icon: iconSvg('pin') },
  { id: 'sites', label: 'Sites & Trails', icon: iconSvg('route') },
  { id: 'petroglyphs', label: 'Heritage Finds', icon: iconSvg('image') },
  { id: 'reports', label: 'Field Reports & Media', icon: iconSvg('camera') },
  { id: 'incidents', label: 'Incidents & Fines', icon: iconSvg('alert') },
  { id: 'warnings', label: 'Route Conditions', icon: iconSvg('sun') },
  { id: 'team', label: 'Team & Guides', icon: iconSvg('users') },
  { id: 'kit', label: 'Kit & Devices', icon: iconSvg('box') },
  { id: 'approvals', label: 'Approvals', icon: iconSvg('checks') },
  { id: 'analytics', label: 'Analytics', icon: iconSvg('chart') },
  { id: 'my-budget', label: 'My Budget', icon: iconSvg('wallet') },
] as const;

export type ExplorationPage = typeof EXPLORATION_SIDEBAR_VIEWS[number]['id'];

/** Older addresses and the page that now holds what they showed. */
export const EXPLORATION_OLD_VIEWS: Record<string, ExplorationPage> = { calendar: 'missions', media: 'reports', fines: 'incidents', budget: 'my-budget' };

export function explorationSidebarSection(view: string): 'dashboard' | ExplorationPage {
  const page = EXPLORATION_OLD_VIEWS[view] || view;
  return EXPLORATION_SIDEBAR_VIEWS.find(item => item.id === page)?.id ?? 'dashboard';
}
