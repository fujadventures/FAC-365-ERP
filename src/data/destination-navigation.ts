import { iconSvg } from '@/components/proto-v2/icons';

/** The pages of the approved design's Destinations menu, in its order. */
export const DESTINATION_SIDEBAR_VIEWS = [
  { id: 'sites', label: 'Sites', icon: iconSvg('pin') },
  { id: 'rangers', label: 'Rangers', icon: iconSvg('users') },
  { id: 'incidents', label: 'Incidents', icon: iconSvg('alert') },
  { id: 'fines', label: 'Fines', icon: iconSvg('flag') },
  { id: 'inspections', label: 'Inspections', icon: iconSvg('check') },
  { id: 'maintenance', label: 'Maintenance', icon: iconSvg('tool') },
  { id: 'facilities', label: 'Facilities & Stock', icon: iconSvg('layers') },
  { id: 'budget', label: 'Budget', icon: iconSvg('wallet') },
  { id: 'approvals', label: 'Approvals', icon: iconSvg('checks') },
  { id: 'reports', label: 'Reports', icon: iconSvg('chart') },
  { id: 'settings', label: 'Settings', icon: iconSvg('settings') },
] as const;

export type DestinationPage = typeof DESTINATION_SIDEBAR_VIEWS[number]['id'];

/** Older addresses and the page that now holds what they showed. */
export const DESTINATION_OLD_VIEWS: Record<string, DestinationPage> = {
  destinations: 'sites', warnings: 'sites', documents: 'sites', calendar: 'inspections', modifications: 'maintenance', contractors: 'maintenance',
  assets: 'facilities', inventory: 'facilities', finance: 'budget', notifications: 'approvals',
};

export function destinationSidebarSection(view: string): 'dashboard' | DestinationPage {
  const page = DESTINATION_OLD_VIEWS[view] || view;
  return DESTINATION_SIDEBAR_VIEWS.find(item => item.id === page)?.id ?? 'dashboard';
}
