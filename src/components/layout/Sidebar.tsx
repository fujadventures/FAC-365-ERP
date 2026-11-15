'use client';
import './SidebarRail.css';
import {hasOrganizationAccess} from '@/lib/access-policy';

import { useEffect, useMemo, useState, useRef, useSyncExternalStore } from 'react';
import { useERP } from '@/context/ERPContext';
import { NAV_ITEMS, getAllowedModules } from '@/data/constants';
import type { ModuleId, NavItemChild } from '@/types';
import { modulePath, navigateTo, subscribeToNavigation } from '@/lib/erp-routes';
import { FINANCE_VIEWS, FINANCE_VIEW_GROUPS, financeViewHref, type FinanceView } from '@/data/finance-navigation';
import { HR_VIEWS, HR_VIEW_GROUPS, hrViewHref, type HrView } from '@/data/hr-navigation';
import { SERVICE_VIEWS, serviceViewHref } from '@/data/services-navigation';
import { PROJECT_SIDEBAR_VIEWS, projectSidebarSection } from '@/data/project-navigation';
import { EXPLORATION_VIEWS } from '@/data/exploration-navigation';
import { STRATEGY_HOME_ITEMS, STRATEGY_NAV_GROUPS, strategyViewHref, type StrategyNavItem } from '@/data/strategy-navigation';
import { EVENT_SIDEBAR_VIEWS, eventSidebarSection } from '@/data/event-workspace-navigation';
import { VIEWS as EVENT_VIEWS } from '@/components/modules/events/shared';
import { VIEWS as DESTINATION_VIEWS } from '@/components/modules/destination/shared';
import { VIEWS as IT_VIEWS, IT_WORKSPACE_GROUPS } from '@/components/modules/it/shared';
import { VIEWS as TRAINING_VIEWS } from '@/components/modules/training/shared';
import { ASSET_VIEWS, assetViewHref } from '@/data/asset-navigation';
import { ADMINISTRATION_VIEWS } from '@/data/administration-navigation';
import { Home, Grid2X2, Search, PanelsTopLeft, ListTodo, Target, ChevronLeft, Banknote, Building2, Calculator, Clock3, Inbox, Landmark, LayoutDashboard, Receipt, ScrollText, Settings2, ShoppingCart, TrendingUp, Users, Wallet } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';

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

const hrefMatches = (href: string, pathname: string): boolean => {
  if (!href) return false;
  const [path, query] = href.split('?');
  if (path !== pathname && !pathname.startsWith(path + '/')) return false;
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
  hrefMatches(link.href, pathname)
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
  const current = hrefMatches(link.href, pathname) || (pathname === '/' && activeModule === link.moduleId);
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
  return { id: 'finance-' + view, label: meta.label, icon: meta.icon, href: financeViewHref(view), children: [] };
};

const hrScreen = (view: HrView): SidebarLink => {
  const meta = HR_VIEWS.find(item => item.id === view)!;
  return { id: 'hr-' + view, label: meta.label, icon: meta.icon, href: hrViewHref(view), children: [] };
};

/** Strategy screens can nest (KPIs → its sub-screens), so the builder recurses. */
const strategyScreen = (item: StrategyNavItem): SidebarLink => ({
  id: 'strategy-' + item.id,
  label: item.label,
  icon: '',
  href: strategyViewHref(item.id),
  children: (item.children ?? []).map(strategyScreen),
});

/** Vouchers are recorded from the global sidebar, above the Finance groups. */
const financeTransactionsGroup: SidebarLink = {
  id: 'finance-group-transactions',
  label: 'Transactions',
  icon: '',
  href: '',
  groupIcon: 'transactions',
  children: [
    { id: 'finance-tx-receipts', label: 'Receipts', icon: '', href: '/finance/accounting?tx=receipts', children: [] },
    { id: 'finance-tx-payments', label: 'Payments', icon: '', href: '/finance/accounting?tx=payments', children: [] },
    { id: 'finance-tx-purchase-invoice', label: 'Purchase Invoice', icon: '', href: '/finance/accounting?tx=purchase-invoice', children: [] },
    { id: 'finance-tx-sales-invoice', label: 'Sales Invoice', icon: '', href: '/finance/accounting?tx=sales-invoice', children: [] },
    { id: 'finance-tx-journal', label: 'Journal Entries', icon: '', href: '/finance/accounting?tx=journal', children: [] },
    { id: 'finance-tx-contra', label: 'Contra Entries', icon: '', href: '/finance/accounting?tx=contra', children: [] },
  ],
};

const financeMenuOrder = new Map<string, number>([
  'budget', 'tx-receipts', 'tx-payments', 'tx-purchase-invoice', 'lpo-mgmt', 'lpos',
  'accounting', 'event-finance', 'project-budgets', 'finreq', 'pettycash', 'purchases', 'tx-contra',
  'tx-sales-invoice', 'tx-journal', 'procurement', 'receivables', 'payables',
  'vat', 'banking', 'statements', 'fixedassets', 'calendar', 'activity',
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
  children: departmentPages('events', EVENT_VIEWS.filter(view => EVENT_SIDEBAR_VIEWS.some(id => id === view.id))),
};

const marketingPages: SidebarLink[] = (NAV_ITEMS.find(item => item.id === 'marketing')?.children ?? []).map(child => ({
  id: child.id,
  label: child.label,
  icon: child.icon ?? '',
  href: modulePath(child.id),
  children: [],
}));

const departmentViews: Partial<Record<ModuleId, SidebarLink[]>> = {
  marketing: [...marketingPages, eventManagementGroup],
  finance: [
    financeTransactionsGroup,
    ...FINANCE_VIEW_GROUPS.map(group => ({
      id: 'finance-group-' + group.id,
      label: group.label,
      icon: '',
      href: '',
      groupIcon: group.icon,
      children: group.views.map(financeScreen),
    })),
  ],
  hr: HR_VIEW_GROUPS.map(group => ({
    id: 'hr-group-' + group.id,
    label: group.label,
    icon: '',
    href: '',
    groupIcon: group.icon,
    children: group.views.map(hrScreen),
  })),
  events: departmentPages('events', EVENT_VIEWS.filter(view => EVENT_SIDEBAR_VIEWS.some(id => id === view.id))),
  destination: departmentPages('destination', DESTINATION_VIEWS),
  strategy: [
    ...STRATEGY_HOME_ITEMS.map(strategyScreen),
    ...STRATEGY_NAV_GROUPS.map(group => ({
      id: 'strategy-group-' + group.id,
      label: group.label,
      icon: '',
      href: '',
      groupIcon: group.icon,
      children: group.items.map(strategyScreen),
    })),
  ],
  exploration: departmentPages('exploration', EXPLORATION_VIEWS),
  projects: departmentPages('projects', PROJECT_SIDEBAR_VIEWS),
  training: departmentPages('training', TRAINING_VIEWS),
  it: departmentPages('it', IT_WORKSPACE_GROUPS.map(group => ({ ...group, icon: IT_VIEWS.find(view => view.id === group.id)?.icon }))),
  adventure: ASSET_VIEWS.filter(view => view.id !== 'adv-equip').map(view => ({
    ...view,
    id: 'adventure-' + view.id,
    href: view.id === 'dashboard' ? '/adventure/dashboard' : assetViewHref(view.id).replace(/^\/assets/, '/adventure'),
    children: [],
  })),
  services: SERVICE_VIEWS.filter(view => view.id !== 'dashboard').map(view => ({
    ...view,
    id: 'services-' + view.id,
    href: serviceViewHref(view.id),
    children: [],
  })),
  assets: ASSET_VIEWS.filter(view => view.id !== 'dashboard').map(view => ({
    ...view,
    id: 'assets-' + view.id,
    href: assetViewHref(view.id),
    children: [],
  })),
  administration: ADMINISTRATION_VIEWS.filter(view => view.id !== 'dashboard').map(view => ({
    ...view,
    id: 'administration-' + view.id,
    href: '/administration/' + view.id,
    children: [],
  })),
};

/** Tools & Services is grouped exactly like Finance: one collapsible heading
    per screen family, so the whole sidebar reads as the same control. */
const TOOL_GROUPS: { id: string; label: string; icon: keyof typeof GROUP_ICONS; ids: string[] }[] = [
  { id: 'requests-workflow', label: 'Requests & Workflow', icon: 'operations', ids: ['requests', 'projects-approvals', 'projects-mytasks', 'employee-grievances', 'hr-announcements', 'work-report', 'my-work-reports', 'planner'] },
  { id: 'planning-performance', label: 'Planning & Performance', icon: 'accounting', ids: ['employee-strategy', 'kpi', 'reports', 'my-budget', 'budget-management'] },
  { id: 'creative-customer', label: 'Creative & Customer', icon: 'assets', ids: ['designers', 'photographers', 'client-experience'] },
  { id: 'systems-admin', label: 'Systems & Administration', icon: 'banking', ids: ['employee-management', 'device-management', 'help-desk', 'notifications-center', 'admin-panel', 'document-management', 'official-letters'] },
  { id: 'finance-tools', label: 'Finance Tools', icon: 'financial', ids: ['procurement', 'accounting', 'lpo-system', 'vat', 'payroll', 'crm', 'projects-budget'] },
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
  'budget-management',
  'official-letters',
  'document-management',
]);

// Hidden only when the user can open the department that contains them, so
// roles without that department keep their own entry point.
const DEPARTMENT_DUPLICATES: Record<string, string> = {
  kpi: 'strategy',
  'work-report': 'administration',
  'my-work-reports': 'administration',
  'my-budget': 'administration',
  procurement: 'finance',
  accounting: 'finance',
  vat: 'finance',
  'employee-grievances': 'hr',
  'hr-announcements': 'hr',
};

export function Sidebar() {
  const { activeModule, sidebarOpen, currentUser, setActiveModule, toggleSidebar } = useERP();
  const menuRef=useRef<HTMLElement|null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [panelOverride,setPanelOverride]=useState<string|null>(null);
  const [menuQuery,setMenuQuery]=useState('');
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

  const hiddenIds = useMemo(() => {
    try { 
      const v = localStorage.getItem('erp_hidden_modules'); 
      const hidden = v ? (JSON.parse(v) as string[]) : []; 
      return hidden;
    } catch { return []; }
  }, [currentUser]);

  const allowedIds = useMemo(() => {
    if (!currentUser) return [];
    const base = getAllowedModules(currentUser.dept, currentUser.role);
    // Finance managers are department-scoped (Finance only); the organisation
    // manager, Super Admin and admin keep company-wide navigation.
    const fullAccess = hasOrganizationAccess(currentUser);
    if (fullAccess) {
      const allIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.flatMap(c => [c.id, ...(c.children?.map(gc => gc.id) ?? [])]) ?? [])]);
      return [...new Set([...base, ...allIds])];
    }
    return base;
  }, [currentUser]);

  const visible = (id: ModuleId) => allowedIds.includes(id) && !hiddenIds.includes(id);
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
  const toolLinks = navItems.filter(item => item.group === 'system').map(toLink);
  if (visible('projects-approvals') && !departmentLinks.some(link => link.id === 'projects')) {
    toolLinks.push({ id: 'projects-approvals', label: 'Project Approvals', href: '/projects/approvals', icon: '', moduleId: 'projects-approvals', children: [] });
  }
  if (!departmentLinks.some(link => link.id === 'projects')) {
    if (visible('projects-mytasks')) toolLinks.push({ id: 'projects-mytasks', label: 'My Project Work', href: '/projects/mytasks', icon: '', moduleId: 'projects-mytasks', children: [] });
    if (visible('projects-budget')) toolLinks.push({ id: 'projects-budget', label: 'Project Budget', href: '/projects/budget', icon: '', moduleId: 'projects-budget', children: [] });
  }
  const toolGroups = buildToolGroups(toolLinks);
  const flatten=(links:SidebarLink[]):SidebarLink[]=>links.flatMap(link=>[...(link.href?[{...link,children:[]}]:[]),...flatten(link.children)]);
  const unique=(links:SidebarLink[])=>links.filter((link,i)=>links.findIndex(other=>other.href===link.href)===i);
  const departmentOwner=departments.find(link=>routeMatches(link,pathname));
  const toolOwner=toolGroups.find(link=>routeMatches(link,pathname));
  const selected=panelOverride||departmentOwner?.id||toolOwner?.id||'home';
  useEffect(()=>{setPanelOverride(null);setMenuQuery('');},[locationKey,currentUser?.username,currentUser?.dept,currentUser?.role]);
  const currentDepartment=departments.find(d=>d.id===selected);
  const fixedDepartments=['hr','finance','assets'].flatMap(id=>departments.filter(d=>d.id===id));
  const railDepartments=currentDepartment&&!fixedDepartments.some(d=>d.id===currentDepartment.id)?[...fixedDepartments,currentDepartment]:fixedDepartments;
  const quickTools=toolGroups.filter(g=>['tools-group-requests-workflow','tools-group-planning-performance'].includes(g.id));
  const otherTools=toolGroups.filter(g=>!quickTools.includes(g));
  const chosenTool=toolGroups.find(g=>g.id===selected);
  const heading=currentDepartment?.label||chosenTool?.label||(selected==='departments'?'Departments':selected==='tools'?'Tools & Services':'Home');
  const departmentDashboardLabel = currentDepartment?.id === 'hr' ? 'Human Resources'
    : currentDepartment?.id === 'services' ? 'Dashboard'
    : currentDepartment?.id === 'events' ? 'Events Dashboard'
    : currentDepartment?.id === 'adventure' ? 'Adventure Equipment'
    : currentDepartment?.id === 'strategy' ? 'Manager Dashboard'
    : currentDepartment ? currentDepartment.label + ' Dashboard' : '';
  const departmentLinksInPanel = currentDepartment ? flatten(currentDepartment.children)
    .filter(link => link.id !== currentDepartment.id + '-dashboard' || currentDepartment.id === 'adventure') : [];
  if (currentDepartment?.id === 'finance') {
    departmentLinksInPanel.sort((a, b) =>
      (financeMenuOrder.get(a.id) ?? financeMenuOrder.size) - (financeMenuOrder.get(b.id) ?? financeMenuOrder.size));
  }
  const panelLinks=unique(currentDepartment
    ? [...(currentDepartment.id==='strategy'?[]:[{...currentDepartment,label:departmentDashboardLabel,children:[]}]),...departmentLinksInPanel]
    : chosenTool?flatten(chosenTool.children):selected==='departments'?departments.map(d=>({...d,children:[]})):selected==='tools'?flatten(otherTools):[...(home?[toLink(home)]:[]),...departments.map(d=>({...d,children:[]}))]);
  /** Strategy is read as sections (analysis → execution → measurement → review), like SMS Advanced. */
  const strategyPanelSections = currentDepartment?.id === 'strategy' && !menuQuery.trim()
    ? [
        { title: '', links: currentDepartment.children.filter(link => !link.groupIcon) },
        ...currentDepartment.children.filter(link => link.groupIcon).map(group => ({
          title: group.label,
          links: flatten(group.children),
        })),
      ]
    : null;
  const shown = panelLinks.filter(link =>
    (link.id !== 'projects-workflow' || currentUser?.role === 'Super Admin') &&
    link.label.toLowerCase().includes(menuQuery.toLowerCase()));

  /* Inside Marketing, the event screens stay together under their own heading
     rather than mixing into the campaign list. */
  const marketingEventLinks = currentDepartment?.id === 'marketing'
    ? shown.filter(link => hrefMatches('/events', link.href))
    : [];
  const marketingPageLinks = marketingEventLinks.length
    ? shown.filter(link => !marketingEventLinks.includes(link))
    : shown;

  const eventRoute = pathname === '/events' || pathname.startsWith('/events/');
  const eventSection = eventRoute ? eventSidebarSection(pathname.split('/')[2] || 'dashboard') : null;
  const eventActive = eventSection === 'dashboard' ? 'events' : 'events-' + eventSection;
  const itView = pathname.split('/')[1] === 'it' ? pathname.split('/')[2] || 'dashboard' : null;
  const itSection = IT_WORKSPACE_GROUPS.find(group => group.views.some(view => view === itView))?.id;
  const itActive = itSection === 'dashboard' ? 'it' : 'it-' + itSection;
  const projectSection = pathname.split('/')[1] === 'projects' ? projectSidebarSection(pathname.split('/')[2]) : null;
  const projectActive = projectSection === 'dashboard' ? 'projects' : 'projects-' + projectSection;
  const active = projectSection && panelLinks.some(link => link.id === projectActive) ? projectActive : itSection && panelLinks.some(link => link.id === itActive) ? itActive : eventSection && panelLinks.some(link => link.id === eventActive) ? eventActive : panelLinks.filter(link=>hrefMatches(link.href,pathname)).sort((a,b)=>(b.href.length+(b.href.includes('?')?1000:0))-(a.href.length+(a.href.includes('?')?1000:0)))[0]?.id;
  const expanded=sidebarOpen||mobileOpen;
  useEffect(()=>{menuRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView?.({block:'nearest'});},[selected,pathname,expanded]);
  const choose=(id:string,link?:SidebarLink)=>{setPanelOverride(id);setMenuQuery('');if(!expanded)toggleSidebar();if(link?.moduleId)setActiveModule(link.moduleId);else if(link?.href)navigateTo(link.href);};
  const drawLink=(link:SidebarLink)=><a key={link.id+link.href} href={link.href} className={'rail-page-link'+(active===link.id?' active':'')} aria-label={link.label} title={link.label} aria-current={active===link.id?'page':undefined} onClick={e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();onNavigate(link)}}><span className="rail-page-icon" aria-hidden="true">{link.icon?<span dangerouslySetInnerHTML={{__html:link.icon}}/>:<Receipt size={17}/>}</span><span>{link.label}</span></a>;

  return (
    <>
      <button type="button" className="sidebar-mobile-trigger" aria-label="Open modules" aria-expanded={mobileOpen}
        aria-controls="sidebar" onClick={() => setMobileOpen(!mobileOpen)}>☰</button>
      {mobileOpen && <button type="button" className="sidebar-overlay" aria-label="Close modules" onClick={() => setMobileOpen(false)} />}
      <aside className={'sidebar department-shell'+(expanded?'':' collapsed')+(mobileOpen?' mobile-open':'')} id="sidebar" aria-label="ERP workspace navigation">
        <div className="department-rail" role="navigation" aria-label="Department rail">
          <div className="rail-mark" title="FAC 360">FAC<span>360</span></div>
          <button type="button" className={'rail-destination'+(selected==='home'?' active':'')} onClick={()=>choose('home',home?toLink(home):undefined)} aria-label="Home workspace" title="Home"><Home size={23}/><span>Home</span></button>
          {railDepartments.map(d=><button key={d.id} type="button" className={'rail-destination'+(selected===d.id?' active':'')} aria-label={d.label+' workspace'} title={d.label} onClick={()=>choose(d.id,d)}><span className="rail-destination-icon" aria-hidden="true" dangerouslySetInnerHTML={{__html:d.icon}}/><span>{d.id==='hr'?'HR':d.id==='finance'?'Finance':d.id==='assets'?'Assets':({administration:'Admin',strategy:'Strategy',marketing:'Marketing',events:'Events',it:'IT',destination:'Destinations',exploration:'Explore',training:'Training',projects:'Projects',services:'Services',adventure:'Equipment'} as Record<string,string>)[d.id]||d.label}</span></button>)}
          {departments.length>railDepartments.length&&<button type="button" className={'rail-destination'+(selected==='departments'?' active':'')} aria-label="All departments" title="All departments" onClick={()=>choose('departments')}><Grid2X2 size={23}/><span>More depts</span></button>}
          {!!toolGroups.length&&<div className="rail-divider"/>}
          {!!toolGroups.length&&<button type="button" className={'rail-destination'+(selected==='tools'?' active':'')} aria-label="Tools & Services" title="Tools & Services" onClick={()=>choose('tools')}><PanelsTopLeft size={23}/><span>Tools &amp; Services</span></button>}
          {quickTools.map(g=>{const Icon=g.id.endsWith('requests-workflow')?ListTodo:Target;return <button key={g.id} type="button" className={'rail-destination'+(selected===g.id?' active':'')} aria-label={g.label} title={g.label} onClick={()=>choose(g.id)}><Icon size={23}/><span>{g.label}</span></button>})}
          <div className="rail-spacer"/><button type="button" className="rail-collapse" onClick={toggleSidebar} aria-label={sidebarOpen?'Collapse sidebar':'Expand sidebar'} title={sidebarOpen?'Collapse sidebar':'Expand sidebar'} aria-expanded={sidebarOpen}><ChevronLeft size={18} style={{transform:sidebarOpen?'none':'rotate(180deg)'}}/></button>
        </div>
        {expanded&&<div className="rail-context"><header className="rail-context-heading"><div><small>FAC 360 WORKSPACE</small><h2>{heading}</h2></div><button type="button" className="sidebar-mobile-close rail-close" aria-label="Close sidebar" onClick={()=>setMobileOpen(false)}>×</button></header><label className="rail-search"><Search size={16} aria-hidden="true"/><input type="search" aria-label="Search workspace menu" placeholder="Find a page…" value={menuQuery} onChange={e=>setMenuQuery(e.target.value)}/></label><nav ref={menuRef} className="rail-context-pages sidebar-module-children" aria-label={heading+' menu'}>{strategyPanelSections
          ? strategyPanelSections.map(section => (
            <div key={section.title || 'strategy-home'}>
              {section.title && <div className="rail-context-section">{section.title}</div>}
              {section.links.map(drawLink)}
            </div>
          ))
          : <>{marketingPageLinks.map(drawLink)}{marketingEventLinks.length > 0 && (
          <details className="rail-event-group" open={hrefMatches('/events', pathname) || Boolean(menuQuery.trim())}>
            <summary className="rail-context-section">Event Management</summary>
            {marketingEventLinks.map(drawLink)}
          </details>
        )}</>}{!shown.length&&<p className="rail-empty">{panelLinks.length?'No matching pages.':'No modules available'}</p>}{(selected==='home'||selected==='tools'&&!otherTools.length)&&!menuQuery&&toolGroups.length>0&&<><div className="rail-context-section">Tools &amp; Services</div>{toolGroups.map(g=><button key={g.id} className="rail-page-link" onClick={()=>choose(g.id)}><Grid2X2 size={17}/><span>{g.label}</span></button>)}</>}</nav><footer className="rail-account"><span className="rail-avatar">{(currentUser?.name||'U').slice(0,1)}</span><div><strong>{currentUser?.name}</strong><small>{currentUser?.dept}</small></div></footer></div>}
      </aside>
    </>
  );
}
