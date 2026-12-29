'use client';
import './SidebarRail.css';
import './SidebarPearl.css';
import { useCoveringState } from '@/hooks/useCoveringFor';
import {hasOrganizationAccess} from '@/lib/access-policy';
import { readHiddenModules } from '@/lib/hidden-modules';

import { useEffect, useMemo, useState, useRef, useSyncExternalStore } from 'react';
import { useERP } from '@/context/ERPContext';
import { NAV_ITEMS, getAllowedModules } from '@/data/constants';
import type { ModuleId, NavItemChild } from '@/types';
import { modulePath, navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { FINANCE_VIEWS, FINANCE_VIEW_GROUPS, FINANCE_LEGACY_PATHS, financeViewHref, type FinanceView, PURCHASING_PATHS } from '@/data/finance-navigation';
import { HR_VIEWS, HR_VIEW_GROUPS, hrViewHref, type HrView } from '@/data/hr-navigation';
import { SERVICE_SIDEBAR_VIEWS, serviceSidebarSection } from '@/data/services-navigation';
import { PROJECT_SIDEBAR_VIEWS, projectSidebarSection } from '@/data/project-navigation';
import { EXPLORATION_SIDEBAR_VIEWS, explorationSidebarSection } from '@/data/exploration-navigation';
import { STRATEGY_SIDEBAR_VIEWS, strategySidebarSection } from '@/data/strategy-navigation';
import { EVENT_SIDEBAR_VIEWS, eventSidebarSection } from '@/data/event-workspace-navigation';
import { DESTINATION_SIDEBAR_VIEWS, destinationSidebarSection } from '@/data/destination-navigation';
import { IT_SIDEBAR_VIEWS } from '@/components/modules/it/shared';
import { isItStaff } from '@/lib/it-workflow';
import { TRAINING_SIDEBAR_VIEWS, trainingSidebarSection } from '@/data/training-navigation';
import { ASSET_VIEWS, assetViewHref } from '@/data/asset-navigation';
import { ADMINISTRATION_PAGES, administrationHref, pageOfView, type AdministrationView } from '@/data/administration-navigation';
import { WORKSPACE_SIDEBAR_VIEWS, workspaceModule } from '@/data/workspace-navigation';
import { ORGANIZATION_SIDEBAR_VIEWS } from '@/data/organization-navigation';
import { Home, Search, Send, Mail, PanelsTopLeft, ListTodo, Target, ChevronLeft, ChevronRight, Sparkles, Banknote, Building2, Calculator, Clock3, Inbox, Landmark, LayoutDashboard, Receipt, ScrollText, Settings2, ShoppingCart, TrendingUp, UserRound, Users, Wallet } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { DeptSwitcher } from './sidebar/DeptSwitcher';
import { QuickBar, SegmentSwitch, pageSegment, type PageSegment, type QuickItem } from './sidebar/QuickBar';
import { useSidebarCounts } from './sidebar/useSidebarCounts';
import { DepartmentArea } from './sidebar/DepartmentArea';
import { departmentForModule } from '@/data/department-strategy';
import { TV_DEPTS, TV_PATH } from '@/lib/dept-dash/tv-list';

const OFFICIAL_KPI_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="17" height="17"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4"/></svg>';

const GROUP_ICONS = {
  financial: Wallet,
  purchasing: ShoppingCart,
  accounting: Calculator,
  banking: Landmark,
  assets: Building2,
  operations: ScrollText,
  transactions: Receipt,
  overview: LayoutDashboard,
  people: Users,
  time: Clock3,
  talent: TrendingUp,
  service: Inbox,
  payroll: Banknote,
  management: Settings2,
} as const;

interface SidebarLink {
  id: string;
  label: string;
  icon: string;
  href: string;
  moduleId?: ModuleId;
  /** Set on a heading row: it groups links instead of opening a page. */
  groupIcon?: keyof typeof GROUP_ICONS;
  children: SidebarLink[];
  /** Other addresses of the same page. */
  also?: string[];
}

const getLocation = () => (window.location.pathname.replace(/\/$/, '') || '/') + window.location.search;

/** Query-aware match so `/finance/accounting?tx=receipts` highlights only its own row. */
const searchMatches = (wanted: string): boolean => {
  if (!wanted) return true;
  if (typeof window === 'undefined') return false;
  try {
    const current = new URLSearchParams(window.location.search);
    for (const [key, value] of new URLSearchParams(wanted)) {
      if (current.get(key) !== value) return false;
    }
    return true;
  } catch { return true; }
};

/* An old URL and its new URL name the same screen, so the menu highlights
   either one. */
const aliasPath = (path: string) => FINANCE_LEGACY_PATHS[path] ?? path;

const hrefMatches = (href: string, pathname: string): boolean => {
  if (!href) return false;
  const [rawPath, query] = href.split('?');
  const path = aliasPath(rawPath);
  const current = aliasPath(pathname);
  if (path !== current && !current.startsWith(path + '/')) return false;
  if (!query) {
    // A voucher link owns /finance/accounting?tx=…; the plain Accounting link
    // stays inactive while one of them is open.
    if (typeof window !== 'undefined'
      && path === '/finance/accounting'
      && new URLSearchParams(window.location.search).has('tx')) return false;
    return true;
  }
  return searchMatches(query);
};

/** Does this link, or anything below it, own the current URL? */
const routeMatches = (link: SidebarLink, pathname: string): boolean =>
  [link.href, ...(link.also ?? [])].some(href => hrefMatches(href, pathname))
  || link.children.some(child => routeMatches(child, pathname));

/** Modules hidden from the module registry drop out of the tree, and a heading
    left without any screen goes with them. */
const withoutHidden = (links: SidebarLink[], hiddenIds: string[]): SidebarLink[] =>
  links
    .map(link => link.children.length ? { ...link, children: withoutHidden(link.children, hiddenIds) } : link)
    .filter(link => !hiddenIds.includes(link.id) && (!link.groupIcon || link.children.length > 0));

function Chevron() {
  return <svg className="sidebar-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true">
    <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

interface NodeProps {
  link: SidebarLink;
  pathname: string;
  activeModule: ModuleId;
  compact: boolean;
  onNavigate: (link: SidebarLink) => void;
}

function ModuleLink({ link, pathname, activeModule, compact, onNavigate }: NodeProps) {
  const current = [link.href, ...(link.also ?? [])].some(href => hrefMatches(href, pathname)) || (pathname === '/' && activeModule === link.moduleId);
  const childActive = link.children.some(child => routeMatches(child, pathname));
  const [expanded, setExpanded] = useState<boolean>();
  const hasChildren = !compact && link.children.length > 0;
  const open = expanded ?? (childActive || current);
  const groupId = 'sidebar-children-' + link.id;
  return (
    <div>
      <div className="sidebar-module-row">
        <a href={link.href} className={'nav-item' + (current || childActive ? ' active' : '')}
          aria-current={current ? 'page' : undefined} aria-label={link.label} title={link.label}
          onClick={e => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
            e.preventDefault();
            onNavigate(link);
          }}>
          <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: link.icon }} />
          <span className="nav-label">{link.label}</span>
        </a>
        {hasChildren && <button type="button" className="sidebar-disclosure" aria-expanded={open} aria-controls={groupId}
          aria-label={(open ? 'Collapse ' : 'Expand ') + link.label} onClick={() => setExpanded(!open)}>
          <Chevron />
        </button>}
      </div>
      {hasChildren && <div id={groupId} className="sidebar-module-children" hidden={!open}>
        {open && link.children.map(child => <NavNode key={child.id} link={child} pathname={pathname}
          activeModule={activeModule} compact={false} onNavigate={onNavigate} />)}
      </div>}
    </div>
  );
}

function SidebarGroup({ link, pathname, activeModule, onNavigate }: NodeProps) {
  const [expanded, setExpanded] = useState<boolean>();
  const active = routeMatches(link, pathname);
  /* Headings stay open so no screen can go missing; the group holding the
     current route is forced open even after the user collapsed it. */
  const open = active || (expanded ?? true);
  const groupId = 'sidebar-children-' + link.id;
  const Icon = GROUP_ICONS[link.groupIcon!];
  return (
    <div>
      <button type="button" className={'sidebar-group-title' + (active ? ' has-active' : '')}
        aria-expanded={open} aria-controls={groupId}
        aria-label={(open ? 'Collapse ' : 'Expand ') + link.label} onClick={() => setExpanded(!open)}>
        <Icon size={15} aria-hidden="true" />
        <span className="nav-label">{link.label}</span>
        <Chevron />
      </button>
      <div id={groupId} className="sidebar-module-children sidebar-module-children--nested" hidden={!open}>
        {open && link.children.map(child => <NavNode key={child.id} link={child} pathname={pathname}
          activeModule={activeModule} compact={false} onNavigate={onNavigate} />)}
      </div>
    </div>
  );
}

function NavNode(props: NodeProps) {
  return props.link.groupIcon
    ? <SidebarGroup {...props} />
    : <ModuleLink {...props} />;
}

const sections = [
  { id: 'main', label: 'Departments' },
  { id: 'system', label: 'Tools & Services' },
];
const financeScreen = (view: FinanceView): SidebarLink => {
  const meta = FINANCE_VIEWS.find(item => item.id === view)!;
  return { id: 'finance-' + view, label: meta.label, icon: meta.icon, href: financeViewHref(view), children: [], ...(view === 'finreq' ? { also: PURCHASING_PATHS } : {}) };
};

const hrScreen = (view: HrView): SidebarLink => {
  const meta = HR_VIEWS.find(item => item.id === view)!;
  return { id: 'hr-' + view, label: meta.label, icon: meta.icon, href: hrViewHref(view), children: [] };
};

/** The Finance order under the dashboard. Purchasing holds the requests, quotations, LPOs and goods. */
const financeMenuOrder = new Map<string, number>([
  'approvals', 'finreq', 'payables', 'suppliers', 'receivables', 'banking',
  'budget', 'event-finance', 'accounting', 'vat', 'fixedassets', 'statements', 'settings',
].map((id, index) => ['finance-' + id, index]));

function departmentPages(module: string, views: readonly {id:string; label:string; icon?:string}[]): SidebarLink[] {
  return views.filter(view => view.id !== 'dashboard').map(view => ({
    id: module + '-' + view.id,
    label: view.label,
    icon: view.icon ?? '',
    href: '/' + module + '/' + view.id,
    children: [],
  }));
}

/** Marketing runs the events, so Event Management is a section of its door. */
const eventManagementGroup: SidebarLink = {
  id: 'events',
  label: 'Events Dashboard',
  icon: '',
  href: '/events',
  groupIcon: 'operations',
  children: departmentPages('events', EVENT_SIDEBAR_VIEWS),
};

const marketingPages: SidebarLink[] = (NAV_ITEMS.find(item => item.id === 'marketing')?.children ?? []).map(child => ({
  id: child.id,
  label: child.label,
  icon: child.icon ?? '',
  href: modulePath(child.id),
  children: [],
}));

export const departmentViews: Partial<Record<ModuleId, SidebarLink[]>> = {
  marketing: [...marketingPages, eventManagementGroup],
  finance: FINANCE_VIEW_GROUPS.map(group => ({
    id: 'finance-group-' + group.id,
    label: group.label,
    icon: '',
    href: '',
    groupIcon: group.icon,
    children: group.views.map(financeScreen),
  })),
  hr: HR_VIEW_GROUPS.map(group => ({
    id: 'hr-group-' + group.id,
    label: group.label,
    icon: '',
    href: '',
    groupIcon: group.icon,
    children: group.views.map(hrScreen),
  })),
  events: departmentPages('events', EVENT_SIDEBAR_VIEWS),
  destination: departmentPages('destination', DESTINATION_SIDEBAR_VIEWS),
  strategy: departmentPages('strategy', STRATEGY_SIDEBAR_VIEWS),
  exploration: departmentPages('exploration', EXPLORATION_SIDEBAR_VIEWS),
  projects: departmentPages('projects', PROJECT_SIDEBAR_VIEWS),
  training: departmentPages('training', TRAINING_SIDEBAR_VIEWS),
  it: departmentPages('it', IT_SIDEBAR_VIEWS),
  services: departmentPages('services', SERVICE_SIDEBAR_VIEWS),
  assets: ASSET_VIEWS.filter(view => view.id !== 'dashboard').map(view => ({
    ...view,
    id: 'assets-' + view.id,
    href: assetViewHref(view.id),
    children: [],
  })),
  /* Seven pages; the tabs inside each page are addresses of their own and light the same row. */
  administration: ADMINISTRATION_PAGES.map(page => ({
    id: 'administration-' + page.id, label: page.label, icon: page.icon, href: administrationHref(page.id), children: [],
    also: page.tabs.map(tab => administrationHref(tab.id)),
  })),
};

/** Tools & Services is grouped exactly like Finance: one collapsible heading
    per screen family, so the whole sidebar reads as the same control. */
const WORKSPACE_IDS = WORKSPACE_SIDEBAR_VIEWS.map(view => view.id);
const TOOL_GROUPS: { id: string; label: string; icon: keyof typeof GROUP_ICONS; ids: string[] }[] = [
  { id: 'my-workspace', label: 'My workspace', icon: 'people', ids: WORKSPACE_IDS },
  { id: 'requests-workflow', label: 'Requests & Workflow', icon: 'operations', ids: ['approvals-inbox', 'delegations', 'services-catalogue', 'requests', 'events-requests', 'projects-approvals', 'projects-mytasks', 'employee-grievances', 'hr-announcements', 'work-report', 'my-training', 'assets-fault'] },
  { id: 'planning-performance', label: 'Planning & Performance', icon: 'accounting', ids: ['employee-strategy', ...STRATEGY_SIDEBAR_VIEWS.map(page => 'strategy-' + page.id), 'department-status', 'reports', 'my-budget', 'budget-management'] },
  { id: 'creative-customer', label: 'Creative & Customer', icon: 'assets', ids: ['designers', 'photographers', 'client-experience'] },
  { id: 'systems-admin', label: 'Systems & Administration', icon: 'banking', ids: ['employee-management', 'device-management', 'help-desk', 'admin-panel', 'document-management', 'official-letters'] },
  { id: 'finance-tools', label: 'Finance Tools', icon: 'financial', ids: ['procurement', 'accounting', 'lpo-system', 'vat', 'payroll', 'crm', 'projects-budget', 'marketing-approvals', 'events-approvals', 'destination-approvals', 'training-budget', 'exploration-approvals', 'services-my-budget', 'assets-approvals'] },
];

const buildToolGroups = (items: SidebarLink[]): SidebarLink[] => {
  const used = new Set<string>();
  const groups: SidebarLink[] = [];
  for (const group of TOOL_GROUPS) {
    const children = items.filter(item => group.ids.includes(item.id));
    if (!children.length) continue;
    children.forEach(child => used.add(child.id));
    groups.push({ id: 'tools-group-' + group.id, label: group.label, icon: '', href: '', groupIcon: group.icon, children });
  }
  const rest = items.filter(item => !used.has(item.id));
  if (rest.length) {
    groups.push({ id: 'tools-group-other', label: 'More Tools', icon: '', href: '', groupIcon: 'operations', children: rest });
  }
  return groups;
};

// Shortcut doors for features that also have a full home inside a department.
// Only the duplicate door is hidden here; every feature stays reachable inside
// Finance or Administration, and deep links keep working.
const DUPLICATE_MODULE_IDS = new Set([
  'lpo-system',
  'kpi',
  'official-letters',
  'document-management',
  'hr-announcements', // Everybody reads them in Announcements & Alerts; HR writes them in its own department.
]);

// Hidden only when the user can open the department that contains them, so
// roles without that department keep their own entry point.
const DEPARTMENT_DUPLICATES: Record<string, string> = {
  'work-report': 'administration',
  'my-budget': 'administration',
  procurement: 'finance',
  accounting: 'finance',
  vat: 'finance',
  'employee-grievances': 'hr',
};

export function Sidebar() {
  const { activeModule, sidebarOpen, currentUser, setActiveModule, toggleSidebar, openAIModal, lang } = useERP();
  const menuRef=useRef<HTMLElement|null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [panelOverride,setPanelOverride]=useState<string|null>(null);
  const [menuQuery,setMenuQuery]=useState('');
  const [segmentPick, setSegmentPick] = useState<{ key: string; seg: PageSegment } | null>(null);
  const locationKey = useSyncExternalStore(subscribeToNavigation, getLocation, () => '/');
  const pathname = locationKey.split('?')[0].replace(/\/$/, '') || '/';
  const [registryIds, setRegistryIds] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const load = () => {
      apiFetch('/api/modules')
        .then(r => {
          if (r.status === 401 && attempts < 3) {
            attempts += 1;
            if (!cancelled) setTimeout(load, 1200);
            return null;
          }
          return r.ok ? r.json() : null;
        })
        .then(d => { if (!cancelled && d && d.ok && Array.isArray(d.modules)) setRegistryIds(d.modules.map((m: { id: string }) => m.id)); })
        .catch(() => {});
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const hiddenIds = useMemo(() => readHiddenModules(), [currentUser]);
  const { list: coveringFor, doors: titleDoors } = useCoveringState(currentUser?.username);

  const allowedIds = useMemo(() => {
    if (!currentUser) return [];
    // Out of office (B4b): add the departments of the people being covered for.
    const base = [...new Set([getAllowedModules(currentUser.dept, currentUser.role), ...coveringFor.map(u => getAllowedModules(u.dept, u.role)), titleDoors.filter(id => id === 'assets' || id.startsWith('exploration')) as ModuleId[]].flat())];
    // Finance managers are department-scoped (Finance only); the organisation
    // manager, Super Admin and admin keep company-wide navigation.
    const fullAccess = hasOrganizationAccess(currentUser);
    if (fullAccess) {
      const allIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.flatMap(c => [c.id, ...(c.children?.map(gc => gc.id) ?? [])]) ?? [])]);
      return [...new Set([...base, ...allIds])];
    }
    return base;
  }, [currentUser, coveringFor, titleDoors]);

  const visible = (id: ModuleId) => allowedIds.includes(id) && !hiddenIds.includes(id);
  // Everybody may open the approvals page; the button is for the people who decide.
  const canApprove = visible('approvals-inbox') && (currentUser?.role === 'Manager' || hasOrganizationAccess(currentUser) || coveringFor.length > 0);
  const counts = useSidebarCounts({ approvals: canApprove });
  const visibleModules = NAV_ITEMS.filter(item => visible(item.id) && (!registryIds || registryIds.includes(item.id)));
  const navItems = visibleModules.filter(item => {
    if (DUPLICATE_MODULE_IDS.has(item.id)) return false;
    const containerId = DEPARTMENT_DUPLICATES[item.id];
    return !containerId || !visibleModules.some(module => module.id === containerId);
  });

  const toLink = (item: NavItemChild): SidebarLink => ({
    ...item,
    moduleId: item.id,
    href: modulePath(item.id),
    // Registered departments own these routes. Their internal screens share
    // the department registry entry and still respect the user's allow-list.
    children: departmentViews[item.id]
      ? withoutHidden(departmentViews[item.id]!, hiddenIds)
        .filter(link => link.id !== 'events' || visible('events'))
      : (item.children ?? []).filter(child => visible(child.id)).map(toLink),
  });

  const onNavigate = (link: SidebarLink) => {
    if (link.moduleId) setActiveModule(link.moduleId);
    else navigateTo(link.href);
    setMobileOpen(false);
  };

  const departmentLinks = navItems.filter(item => item.group === 'main' && item.id !== 'dashboard').map(toLink);
  /* Event Management is a section of Marketing for anyone who opens Marketing.
     The event team, who have no Marketing door, get it as a door of its own. */
  const departments = departmentLinks.some(link => link.id === 'marketing')
    ? departmentLinks.filter(link => link.id !== 'events')
    : departmentLinks;
  const home=navItems.find(item=>item.id==='dashboard');
  // The organization's own pages are under Home for the people who run it; everybody else finds theirs in the tools.
  const orgPages: SidebarLink[] = hasOrganizationAccess(currentUser) ? ORGANIZATION_SIDEBAR_VIEWS.filter(page => visible(page.id)).map(page => ({ ...page, moduleId: page.id, href: modulePath(page.id), children: [] })) : [];
  const toolLinks = navItems.filter(item => item.group === 'system' && !orgPages.some(page => page.id === item.id) && !WORKSPACE_IDS.includes(item.id)).map(item => ({ ...toLink(item), ...ORGANIZATION_SIDEBAR_VIEWS.find(page => page.id === item.id) }));
  if (visible('projects-approvals') && !departmentLinks.some(link => link.id === 'projects')) {
    toolLinks.push({ id: 'projects-approvals', label: 'Project Approvals', href: '/projects/approvals', icon: '', moduleId: 'projects-approvals', children: [] });
  }
  if (!departmentLinks.some(link => link.id === 'projects')) {
    if (visible('projects-mytasks')) toolLinks.push({ id: 'projects-mytasks', label: 'My Project Work', href: '/projects/mytasks', icon: '', moduleId: 'projects-mytasks', children: [] });
    if (visible('projects-budget')) toolLinks.push({ id: 'projects-budget', label: 'Project Budget', href: '/projects/budget', icon: '', moduleId: 'projects-budget', children: [] });
  }
  if (visible('marketing-approvals') && !departmentLinks.some(link => link.id === 'marketing')) {
    toolLinks.push({ id: 'marketing-approvals', label: 'Marketing Approvals', href: '/marketing/approvals', icon: '', moduleId: 'marketing-approvals', children: [] });
  }
  if (!visible('assets')) toolLinks.push({ id: 'assets-fault', label: 'My Assets and Faults', href: '/assets/report-fault', icon: '', children: [] });
  if (!visible('it') && titleDoors.includes('it-plan-reports')) toolLinks.push({ id: 'it-plan-reports', label: 'IT plan reports', href: '/it/reports', icon: '', children: [] });
  if (!visible('assets') && titleDoors.includes('assets-approvals')) toolLinks.push({ id: 'assets-approvals', label: 'Asset Approvals', href: '/assets/approvals', icon: '', children: [] });
  if (!departmentLinks.some(link => link.id === 'destination') && !visible('destination') && visible('destination-approvals')) toolLinks.push({ id: 'destination-approvals', label: 'Destinations Approvals', href: '/destination/approvals', icon: '', moduleId: 'destination-approvals', children: [] });
  if (!visible('exploration') && visible('exploration-approvals')) toolLinks.push({ id: 'exploration-approvals', label: 'Exploration Approvals', href: '/exploration/approvals', icon: '', moduleId: 'exploration-approvals', children: [] });
  // A KPI, goal, initiative, risk or process owner opens just the Strategy pages that hold theirs.
  if (!visible('strategy')) for (const page of STRATEGY_SIDEBAR_VIEWS) if (titleDoors.includes('strategy-' + page.id)) toolLinks.push({ id: 'strategy-' + page.id, label: page.label, href: '/strategy/' + page.id, icon: page.icon, children: [] });
  if (!visible('services') && visible('services-my-budget')) toolLinks.push({ id: 'services-my-budget', label: 'Services Budget', href: '/services/my-budget', icon: '', moduleId: 'services-my-budget', children: [] });
  if (!visible('training') && visible('training-budget')) toolLinks.push({ id: 'training-budget', label: 'Training Budget', href: '/training/budget', icon: '', moduleId: 'training-budget', children: [] });
  // My workspace is one group for everybody, whatever department they are in.
  toolLinks.unshift(...WORKSPACE_SIDEBAR_VIEWS.filter(view => view.id === 'my-work' || visible(workspaceModule(view))).map(view => ({ ...view, children: [] })));
  if (!departmentLinks.some(link => link.id === 'events')) {
    if (visible('events-requests')) toolLinks.push({ id: 'events-requests', label: 'Event Requests', href: '/events/requests', icon: '', moduleId: 'events-requests', children: [] });
    if (visible('events-approvals')) toolLinks.push({ id: 'events-approvals', label: 'Event Approvals', href: '/events/approvals', icon: '', moduleId: 'events-approvals', children: [] });
  }
  // A screen for the wall. The page itself chooses the department when no name follows the address.
  if (TV_DEPTS.some(id => departmentLinks.some(link => link.id === id))) toolLinks.push({ id: 'tv-screen', label: 'TV screen', href: TV_PATH, icon: '', children: [] });
  const toolGroups = buildToolGroups(toolLinks);
  const flatten=(links:SidebarLink[]):SidebarLink[]=>links.flatMap(link=>[...(link.href?[{...link,children:[]}]:[]),...flatten(link.children)]);
  const unique=(links:SidebarLink[])=>links.filter((link,i)=>links.findIndex(other=>other.href===link.href)===i);
  const departmentOwner=departments.find(link=>routeMatches(link,pathname));
  const toolOwner=toolGroups.find(link=>routeMatches(link,pathname));
  const selected=panelOverride||departmentOwner?.id||(toolOwner?.id!=='tools-group-my-workspace'&&orgPages.some(page=>page.href===pathname)?'home':toolOwner?.id)||'home';
  useEffect(()=>{setPanelOverride(null);setMenuQuery('');},[locationKey,currentUser?.username,currentUser?.dept,currentUser?.role]);
  /* Staff have one department: on Home they see its pages straight away
     (with Home on top), instead of a list they must click through first. */
  const isOrgUser = currentUser ? hasOrganizationAccess(currentUser) : false;
  const staffHomeDepartment = !isOrgUser && selected === 'home' ? departments[0] : undefined;
  const currentDepartment=departments.find(d=>d.id===selected) || staffHomeDepartment;
  const quickTools=toolGroups.filter(g=>['tools-group-my-workspace','tools-group-requests-workflow','tools-group-planning-performance'].includes(g.id));
  const otherTools=toolGroups.filter(g=>!quickTools.includes(g));
  const chosenTool=toolGroups.find(g=>g.id===selected);
  const heading=currentDepartment?.label||chosenTool?.label||(selected==='departments'?'Departments':selected==='tools'?'Tools & Services':'Home');
  const departmentDashboardLabel = currentDepartment?.id === 'hr' ? 'Human Resources'
    : currentDepartment?.id === 'services' ? 'Dashboard'
    : currentDepartment?.id === 'events' ? 'Events Dashboard'
    : currentDepartment?.id === 'strategy' ? 'Dashboard'
    : currentDepartment ? currentDepartment.label + ' Dashboard' : '';
  const departmentLinksInPanel = currentDepartment ? flatten(currentDepartment.children)
    .filter(link => link.id !== currentDepartment.id + '-dashboard') : [];
  if (currentDepartment?.id === 'finance') {
    departmentLinksInPanel.sort((a, b) =>
      (financeMenuOrder.get(a.id) ?? financeMenuOrder.size) - (financeMenuOrder.get(b.id) ?? financeMenuOrder.size));
  }
  const panelLinks=unique(currentDepartment
    ? [...(staffHomeDepartment&&home?[{...toLink(home),label:lang==='ar'?'الرئيسية':'Home'}]:[]),{...currentDepartment,label:departmentDashboardLabel,children:[]},...departmentLinksInPanel].filter(link=>currentDepartment.id!=='administration'||link.id!=='administration')
    : chosenTool?flatten(chosenTool.children):selected==='departments'?departments.map(d=>({...d,children:[]})):selected==='tools'?flatten(otherTools):[...(home?[toLink(home)]:[]),...orgPages,...departments.map(d=>({...d,children:[]}))]);
  /* Each department's official KPIs (from the approved role cards) are a page
     of its menu; the Director's are under Home for organisation users. */
  const officialKpiLink=(moduleId:string,href:string):SidebarLink=>({id:moduleId+'-official-kpis',label:'Official KPIs',href,icon:OFFICIAL_KPI_ICON,children:[]});
  /* Administration has seven pages: its dashboard and official KPIs open from the Manager's desk. */
  if(currentDepartment&&currentDepartment.id!=='administration'&&departmentForModule(currentDepartment.id))panelLinks.push(officialKpiLink(currentDepartment.id,modulePath(currentDepartment.id as ModuleId)+'/official-kpis'));
  else if(selected==='home'&&currentUser&&hasOrganizationAccess(currentUser))panelLinks.push(officialKpiLink('dashboard','/official-kpis'));
  const shown = panelLinks.filter(link =>
    (link.id !== 'projects-workflow' || currentUser?.role === 'Super Admin') &&
    (!IT_SIDEBAR_VIEWS.some(v => v.staffOnly && link.id === 'it-' + v.id) || isItStaff(currentUser)) &&
    link.label.toLowerCase().includes(menuQuery.toLowerCase()));

  /* Daily work / Requests / Manage switch: the department's pages are split in
     three so the list never needs scrolling. The dashboard and Home stay on top. */
  const pinnedLink = (link: SidebarLink) => link.id === currentDepartment?.id || (!!home && link.id === home.id);
  const segmentOn = Boolean(currentDepartment) && currentDepartment?.id !== 'administration' && !menuQuery.trim();
  const segmentCounts: Partial<Record<PageSegment, number>> = {};
  if (segmentOn) for (const link of shown) if (!pinnedLink(link)) { const sg = pageSegment(link.label, link.href); segmentCounts[sg] = (segmentCounts[sg] ?? 0) + 1; }
  const segments = (['work', 'requests', 'manage'] as PageSegment[]).filter(sg => (segmentCounts[sg] ?? 0) > 0);
  const switchOn = segmentOn && segments.length > 1;

  /* Inside Marketing, the event screens stay together under their own heading
     rather than mixing into the campaign list. */
  const marketingEventLinks = currentDepartment?.id === 'marketing'
    ? shown.filter(link => hrefMatches('/events', link.href))
    : [];
  /* On Home the organization's own pages come first; the departments stay together under their own heading. */
  const homeDepartmentLinks = orgPages.length && selected === 'home' ? shown.filter(link => departments.some(d => d.id === link.id)) : [];
  const marketingPageLinks = shown.filter(link => !marketingEventLinks.includes(link) && !homeDepartmentLinks.includes(link));

  const eventRoute = pathname === '/events' || pathname.startsWith('/events/');
  const eventSection = eventRoute ? eventSidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const eventActive = eventSection === 'dashboard' ? 'events' : 'events-' + eventSection;
  const itView = pathname.split('/')[1] === 'it' ? pathname.split('/')[2] || 'dashboard' : null;
  const itSection = itView;
  const itActive = itSection === 'dashboard' ? 'it' : 'it-' + itSection;
  const projectSection = pathname.split('/')[1] === 'projects' ? projectSidebarSection(pathname.split('/')[2]) : null;
  const projectActive = projectSection === 'dashboard' ? 'projects' : 'projects-' + projectSection;
  const destinationSection = pathname.split('/')[1] === 'destination' ? destinationSidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const destinationActive = destinationSection === 'dashboard' ? 'destination' : 'destination-' + destinationSection;
  const trainingSection = pathname.split('/')[1] === 'training' ? trainingSidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const trainingActive = trainingSection === 'dashboard' ? 'training' : 'training-' + trainingSection;
  const strategySection = pathname.split('/')[1] === 'strategy' ? strategySidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const strategyActive = strategySection === 'dashboard' ? 'strategy' : 'strategy-' + strategySection;
  const explorationSection = pathname.split('/')[1] === 'exploration' ? explorationSidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const explorationActive = explorationSection === 'dashboard' ? 'exploration' : 'exploration-' + explorationSection;
  const serviceSection = pathname.split('/')[1] === 'services' ? serviceSidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const serviceActive = serviceSection === 'dashboard' ? 'services' : 'services-' + serviceSection;
  /* A tab lights the page it belongs to; the dashboard and the official KPIs belong to the Manager's desk. */
  const administrationTab = pathname.split('/')[1] === 'administration' ? pathname.split('?')[0].split('/')[2] || 'dashboard' : null;
  const administrationActive = administrationTab ? 'administration-' + (pageOfView((administrationTab === 'outgoing' ? 'outgoing-letters' : ['official', 'facfiles'].includes(administrationTab) ? 'letters' : administrationTab) as AdministrationView)?.id ?? 'desk') : '';
  const active = administrationActive && panelLinks.some(link => link.id === administrationActive) ? administrationActive : serviceSection && panelLinks.some(link => link.id === serviceActive) ? serviceActive : strategySection && panelLinks.some(link => link.id === strategyActive) ? strategyActive : explorationSection && panelLinks.some(link => link.id === explorationActive) ? explorationActive : trainingSection && panelLinks.some(link => link.id === trainingActive) ? trainingActive : destinationSection && panelLinks.some(link => link.id === destinationActive) ? destinationActive : projectSection && panelLinks.some(link => link.id === projectActive) ? projectActive : itSection && panelLinks.some(link => link.id === itActive) ? itActive : eventSection && panelLinks.some(link => link.id === eventActive) ? eventActive : panelLinks.find(link => link.id === 'finance-finreq' && link.also?.some(href => hrefMatches(href, pathname)))?.id ?? panelLinks.filter(link=>hrefMatches(link.href,pathname)).sort((a,b)=>(b.href.length+(b.href.includes('?')?1000:0))-(a.href.length+(a.href.includes('?')?1000:0)))[0]?.id;
  const activeLink = panelLinks.find(link => link.id === active);
  const autoSegment: PageSegment = activeLink && !pinnedLink(activeLink) ? pageSegment(activeLink.label, activeLink.href) : 'work';
  const segmentKey = selected + '|' + pathname;
  const segment: PageSegment = segmentPick?.key === segmentKey ? segmentPick.seg : (segments.includes(autoSegment) ? autoSegment : segments[0] ?? 'work');
  const inView = (link: SidebarLink) => !switchOn || pinnedLink(link) || pageSegment(link.label, link.href) === segment;
  const expanded=sidebarOpen||mobileOpen;
  useEffect(()=>{menuRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({block:'nearest'});},[selected,pathname,expanded]);
  const choose=(id:string,link?:SidebarLink)=>{setPanelOverride(id);setMenuQuery('');if(!expanded)toggleSidebar();if(link?.moduleId)setActiveModule(link.moduleId);else if(link?.href)navigateTo(link.href);};
  const drawLink=(link:SidebarLink)=><a key={link.id+link.href} href={link.href} className={'rail-page-link'+(active===link.id?' active':'')} aria-label={link.label} title={link.label} aria-current={active===link.id?'page':undefined} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(link)}}><span className="rail-page-icon" aria-hidden="true">{link.icon?<span dangerouslySetInnerHTML={{__html:link.icon}}/>:<Receipt size={17}/>}</span><span>{link.label}</span></a>;

  const org = currentUser ? hasOrganizationAccess(currentUser) : false;
  const orgTag = !org ? (lang === 'ar' ? 'تغطية' : 'Covering') : /admin/i.test(currentUser?.role || '') ? (lang === 'ar' ? 'مسؤول النظام' : 'Admin') : (lang === 'ar' ? 'مدير' : 'Manager');
  const doors = departments.map(d => ({ id: d.id, label: d.label, icon: d.icon }));
  const chooseDoor = (id: string) => choose(id, departments.find(d => d.id === id));
  const chooseHome = () => choose('home', home ? toLink(home) : undefined);
  const collapseButton = <button type="button" className="rail-collapse" onClick={toggleSidebar} aria-label={sidebarOpen?'Collapse sidebar':'Expand sidebar'} title={sidebarOpen?'Collapse sidebar':'Expand sidebar'} aria-expanded={sidebarOpen}><ChevronLeft size={18} style={{transform:sidebarOpen?'none':'rotate(180deg)'}}/></button>;
  const quickToolButton = (g: SidebarLink, withText: boolean) => {
    const Icon = g.id.endsWith('my-workspace') ? UserRound : g.id.endsWith('requests-workflow') ? ListTodo : Target;
    return <button key={g.id} type="button" className={(withText?'sand-mini':'rail-destination')+(selected===g.id?' active':'')} aria-label={g.label} title={g.label} onClick={()=>choose(g.id)}><Icon size={withText?16:20} aria-hidden="true"/>{withText&&<span>{g.label}</span>}</button>;
  };
  const openModule = (id: ModuleId) => { setActiveModule(id); setMobileOpen(false); };
  const quickItems: QuickItem[] = [
    { id: 'ai', label: 'Ask AI', icon: <Sparkles size={17} aria-hidden="true"/>, onClick: openAIModal },
    canApprove
      ? { id: 'approvals-inbox', label: 'Approvals', icon: <Inbox size={17} aria-hidden="true"/>, onClick: () => openModule('approvals-inbox'), badge: counts.approvals, active: activeModule === 'approvals-inbox', ariaLabel: counts.approvals ? `Approvals, ${counts.approvals} waiting` : 'Approvals' }
      : null,
    visible('projects-mytasks') || visible('planner')
      ? { id: 'tasks', label: 'Tasks', ariaLabel: 'My tasks', icon: <ListTodo size={17} aria-hidden="true"/>, onClick: () => openModule(visible('planner') ? 'planner' : 'projects-mytasks'), active: activeModule === 'projects-mytasks' || activeModule === 'planner' }
      : null,
    visible('requests') ? { id: 'requests', label: 'Requests', ariaLabel: 'My requests', icon: <Send size={17} aria-hidden="true"/>, onClick: () => { openModule('requests'); navigateTo('/requests?mine=1', true); }, active: activeModule === 'requests' } : null,
    visible('official-letters') ? { id: 'letters', label: 'Letters', icon: <Mail size={17} aria-hidden="true"/>, onClick: () => openModule('official-letters'), active: activeModule === 'official-letters' } : null,
    toolGroups.length ? { id: 'tools', label: 'Tools', icon: <PanelsTopLeft size={17} aria-hidden="true"/>, onClick: () => choose('tools'), active: selected === 'tools', ariaLabel: 'Tools & Services' } : null,
  ].filter(Boolean).slice(0, 6) as QuickItem[];
  const toolsButton = (withText: boolean) => <button type="button" className={(withText?'sand-all-tools':'rail-destination')+(selected==='tools'?' active':'')} aria-label="Tools & Services" title="Tools & Services" onClick={()=>choose('tools')}><PanelsTopLeft size={withText?16:20} aria-hidden="true"/>{withText&&<><span>All tools</span><ChevronRight size={15} aria-hidden="true"/></>}</button>;

  return (
    <>
      <button type="button" className="sidebar-mobile-trigger" aria-label="Open modules" aria-expanded={mobileOpen}
        aria-controls="sidebar" onClick={() => setMobileOpen(!mobileOpen)}>☰</button>
      {mobileOpen && <button type="button" className="sidebar-overlay" aria-label="Close modules" onClick={() => setMobileOpen(false)} />}
      <aside className={'sidebar department-shell sand-shell'+(expanded?'':' collapsed')+(mobileOpen?' mobile-open':'')} id="sidebar" aria-label="ERP workspace navigation">
        {!expanded && <div className="sand-rail">
          <div className="rail-mark rail-logo" title="Fujairah Adventures Centre"><img src="/brand/fac-logo-arabic.png" alt="Fujairah Adventures Centre" className="logo-day"/><img src="/brand/fac-logo-arabic-light.png" alt="" aria-hidden="true" className="logo-night"/></div>
          <DepartmentArea compact departments={doors} selected={selected} org={org} tag={orgTag} ownDept={currentUser?.dept || ''} onChoose={chooseDoor} onHome={chooseHome}/>
          {!!toolGroups.length && <div className="rail-divider"/>}
          {!!toolGroups.length && toolsButton(false)}
          {quickTools.map(g => quickToolButton(g, false))}
          <div className="rail-spacer"/>
          {collapseButton}
        </div>}
        {expanded && <div className="sand-panel">
          <section className="g-band" aria-label="Workspace">
            <header className="sand-brand g-brand">
              <span className="g-logo"><img src="/brand/fac-logo.png" alt="Fujairah Adventures"/></span>
              {collapseButton}
              <button type="button" className="sidebar-mobile-close rail-close" aria-label="Close sidebar" onClick={()=>setMobileOpen(false)}>×</button>
            </header>
            {org&&currentDepartment
              ? <DeptSwitcher departmentId={currentDepartment.id} label={currentDepartment.label} grid={<DepartmentArea compact={false} departments={doors} selected={selected} org={org} tag={orgTag} ownDept={currentUser?.dept || ''} onChoose={chooseDoor} onHome={chooseHome}/>}/>
              : <DepartmentArea compact={false} departments={doors} selected={selected} org={org} tag={orgTag} ownDept={currentUser?.dept || ''} onChoose={chooseDoor} onHome={chooseHome}/>}
            <QuickBar items={quickItems}/>
          </section>
          <section className="sand-card sand-pages-card">
            {switchOn && <SegmentSwitch segments={segments} value={segment} counts={segmentCounts} onChange={seg=>setSegmentPick({key:segmentKey,seg})}/>}
            <label className="rail-search sand-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Search workspace menu" placeholder="Find a page…" value={menuQuery} onChange={e=>setMenuQuery(e.target.value)}/><small className="pearl-count">{shown.length} {shown.length===1?'page':'pages'}</small></label>
            <nav ref={menuRef} className="rail-context-pages sidebar-module-children sand-pages" aria-label={heading+' menu'} data-all-hrefs={panelLinks.map(l=>l.href).join('\n')}>{(selected==='tools'||chosenTool)&&!menuQuery.trim()&&toolGroups.length>0&&<div className="sand-tool-groups">{toolGroups.map(g=><button key={g.id} type="button" className={'sand-tool-group'+(selected===g.id?' active':'')} aria-label={g.label} onClick={()=>choose(g.id)}>{g.label}</button>)}</div>}{marketingPageLinks.filter(inView).map(drawLink)}{marketingEventLinks.some(inView) && (
          <details className="rail-event-group" open={hrefMatches('/events', pathname) || Boolean(menuQuery.trim())}>
            <summary className="rail-context-section">Event Management</summary>
            {marketingEventLinks.filter(inView).map(drawLink)}
          </details>
        )}{homeDepartmentLinks.length > 0 && (
          <details className="rail-event-group" open={pathname === '/' || pathname === '/dashboard' || Boolean(menuQuery.trim())}>
            <summary className="rail-context-section">Departments</summary>
            {homeDepartmentLinks.map(drawLink)}
          </details>
        )}{!shown.length&&<p className="rail-empty">{panelLinks.length?'No matching pages.':'No modules available'}</p>}</nav>
          </section>
        </div>}
      </aside>
    </>
  );
}

