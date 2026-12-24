import { iconSvg } from '@/components/proto-v2/icons';

/** The pages of the approved design's Strategy menu, in its order. */
export const STRATEGY_SIDEBAR_VIEWS = [
  { id: 'goals', label: 'Goals & Alignment', icon: iconSvg('target') },
  { id: 'initiatives', label: 'Initiatives', icon: iconSvg('flag') },
  { id: 'kpis-strategic', label: 'KPIs & Scorecard', icon: iconSvg('chart') },
  { id: 'kpis-enter-readings', label: 'Updates & Readings', icon: iconSvg('edit') },
  { id: 'risks', label: 'Risks & Actions', icon: iconSvg('alert') },
  { id: 'excellence', label: 'Excellence (GEM)', icon: iconSvg('award') },
  { id: 'processes', label: 'Processes & Services', icon: iconSvg('route') },
  { id: 'reviews', label: 'Strategy Reviews', icon: iconSvg('cal') },
  { id: 'reports', label: 'Reports', icon: iconSvg('bars') },
] as const;

export type StrategyPage = typeof STRATEGY_SIDEBAR_VIEWS[number]['id'];

/** Older addresses and the page that now holds what they showed. */
export const STRATEGY_OLD_VIEWS: Record<string, StrategyPage> = {
  strategic: 'goals', 'unit-goals': 'goals', linkage: 'goals',
  digital: 'initiatives', innovation: 'initiatives',
  kpis: 'kpis-strategic', 'kpis-annual-plan': 'kpis-strategic', 'kpis-operational': 'kpis-strategic', 'kpis-struggling': 'kpis-strategic', 'kpis-no-readings': 'kpis-strategic', 'kpis-catalogue': 'kpis-strategic',
  evidence: 'kpis-enter-readings',
  'corrective-actions': 'risks', improvement: 'risks',
  maturity: 'excellence', compliance: 'excellence',
  services: 'processes', operations: 'processes',
  calendar: 'reviews', templates: 'reports',
};

/** Older addresses whose content has its own page elsewhere in the ERP. */
export const STRATEGY_MOVED: Record<string, string> = { 'my-day': '/planner', requests: '/requests', 'my-budget': '/my-budget', organization: '/strategy' };

export function strategySidebarSection(view: string): 'dashboard' | StrategyPage {
  const page = STRATEGY_OLD_VIEWS[view] || view;
  return STRATEGY_SIDEBAR_VIEWS.find(item => item.id === page)?.id ?? 'dashboard';
}
