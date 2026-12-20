/** Strategy & Innovation navigation — mirrors the SMS Advanced workspace:
    a few standalone screens, then grouped sections (analysis, execution,
    measurement, review, evaluation, help). */

export type StrategyNavView =
  | 'my-day' | 'dashboard' | 'organization'
  | 'strategic' | 'goals' | 'unit-goals' | 'linkage'
  | 'initiatives' | 'processes' | 'services'
  | 'kpis' | 'kpis-annual-plan' | 'kpis-strategic' | 'kpis-operational'
  | 'kpis-struggling' | 'kpis-no-readings' | 'kpis-enter-readings' | 'kpis-catalogue'
  | 'risks' | 'corrective-actions'
  | 'requests' | 'reports'
  | 'evaluation' | 'templates';

/** Screens no longer shown in the menu but still reachable by direct URL. */
export type StrategyLegacyView =
  | 'operations' | 'improvement' | 'excellence' | 'digital' | 'innovation'
  | 'maturity' | 'compliance' | 'evidence' | 'calendar' | 'my-budget';

export type StrategyView = StrategyNavView | StrategyLegacyView;

export interface StrategyNavItem {
  id: StrategyNavView;
  label: string;
  children?: StrategyNavItem[];
}

export interface StrategyNavGroup {
  id: string;
  label: string;
  /** Key into the sidebar's Lucide icon map. */
  icon: 'overview' | 'operations' | 'service' | 'people' | 'management';
  items: StrategyNavItem[];
}

/** Default screen when the department is opened. */
export const STRATEGY_DEFAULT_VIEW: StrategyView = 'dashboard';

/** Screens that sit directly under the department, above the sections. */
export const STRATEGY_HOME_ITEMS: StrategyNavItem[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'my-day', label: 'My Day' },
  { id: 'organization', label: 'My Organization' },
];

/** The section headings of the department. */
export const STRATEGY_NAV_GROUPS: StrategyNavGroup[] = [
  {
    id: 'analysis-planning',
    label: 'Strategic analysis and planning',
    icon: 'overview',
    items: [
      { id: 'strategic', label: 'Strategic analysis' },
      { id: 'goals', label: 'Strategic Goals' },
      { id: 'unit-goals', label: 'Unit Goals' },
      { id: 'linkage', label: 'Linkage dashboard' },
    ],
  },
  {
    id: 'execution',
    label: 'Execution',
    icon: 'operations',
    items: [
      { id: 'initiatives', label: 'Initiatives' },
      { id: 'processes', label: 'Processes' },
      { id: 'services', label: 'Services' },
    ],
  },
  {
    id: 'measurement',
    label: 'Measurement and follow-up',
    icon: 'service',
    items: [
      {
        id: 'kpis',
        label: 'KPIs',
        children: [
          { id: 'kpis-annual-plan', label: 'Annual plan view' },
          { id: 'kpis-strategic', label: 'Strategic KPIs' },
          { id: 'kpis-operational', label: 'Operational KPIs' },
          { id: 'kpis-struggling', label: 'Struggling KPIs' },
          { id: 'kpis-no-readings', label: 'KPIs without readings' },
          { id: 'kpis-enter-readings', label: 'Enter readings' },
          { id: 'kpis-catalogue', label: 'KPI catalogue' },
        ],
      },
      { id: 'risks', label: 'Risks' },
      { id: 'corrective-actions', label: 'Corrective actions' },
    ],
  },
  {
    id: 'review-reports',
    label: 'Review, approval and reports',
    icon: 'people',
    items: [
      { id: 'requests', label: 'My Requests' },
      { id: 'reports', label: 'Reports' },
    ],
  },
  {
    id: 'evaluation',
    label: 'Evaluation',
    icon: 'people',
    items: [{ id: 'evaluation', label: 'Individual performance evaluation' }],
  },
  {
    id: 'help',
    label: 'Help and support',
    icon: 'management',
    items: [{ id: 'templates', label: 'Approved templates' }],
  },
];

const flatten = (items: StrategyNavItem[]): StrategyNavItem[] =>
  items.flatMap(item => [item, ...flatten(item.children ?? [])]);

const LEGACY_VIEWS: StrategyLegacyView[] = [
  'operations', 'improvement', 'excellence', 'digital', 'innovation',
  'maturity', 'compliance', 'evidence', 'calendar', 'my-budget',
];

/** Flat list of every screen — used for routing and view validation. */
export const STRATEGY_VIEWS: { id: StrategyView; label: string }[] = [
  ...flatten([...STRATEGY_HOME_ITEMS, ...STRATEGY_NAV_GROUPS.flatMap(group => group.items)])
    .map(item => ({ id: item.id as StrategyView, label: item.label })),
  ...LEGACY_VIEWS.map(id => ({ id: id as StrategyView, label: id })),
];

export const strategyViewHref = (view: StrategyView) => '/strategy/' + view;

export const strategyViewLabel = (view: StrategyView) =>
  STRATEGY_VIEWS.find(item => item.id === view)?.label ?? '';
