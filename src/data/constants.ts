import type { NavItem } from '@/types';

const S = {
  dash: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="3" width="8" height="3" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="9" width="8" height="12" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="14" width="8" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8 8h8M8 12h8M8 16h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  strategy: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 20V10M11 20V4M18 20v-7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  finance: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="18" height="13" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h18" stroke="currentColor" stroke-width="1.8"/></svg>',
  hr: '<svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="7.5" r="3.2" stroke="currentColor" stroke-width="1.8"/><path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" stroke-width="1.8"/><path d="M16 5.5c1.7.4 3 2 3 3.9s-1.3 3.5-3 3.9M18.5 14.5c2 .6 3.5 2.5 3.5 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  assets: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="7" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="4" width="6" height="7" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="4" y="14" width="7" height="6" rx="1.5" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="14" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.8"/></svg>',
  mkt: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21c4.5-3 8-6.5 8-11a8 8 0 10-16 0c0 4.5 3.5 8 8 11z" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 11l1.8 1.8L15 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  it: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3.5 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  dest: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="1.6"/></svg>',
  explore: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  training: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 7h8M8 11h8M8 15h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  projects: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="4" width="16" height="16" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8 12h8M8 8h8M8 16h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  requests: '<svg viewBox="0 0 24 24" fill="none"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 2v6h6" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  services: '<svg viewBox="0 0 24 24" fill="none"><rect x="4" y="6" width="16" height="14" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" stroke="currentColor" stroke-width="1.8"/></svg>',
  emp: '<svg viewBox="0 0 24 24" fill="none"><circle cx="9" cy="8" r="3.2" stroke="currentColor" stroke-width="1.8"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" stroke-width="1.8"/></svg>',
  design: '<svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="3.2" stroke="currentColor" stroke-width="1.7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  photo: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="11" r="3.5" stroke="currentColor" stroke-width="1.8"/><path d="M9 3h6v2H9z" stroke="currentColor" stroke-width="1.8"/></svg>',
  kpi: '<svg viewBox="0 0 24 24" fill="none"><polygon points="12 2 15.5 8.5 22 9.5 17 14.5 18.5 21 12 17.5 5.5 21 7 14.5 2 9.5 8.5 8.5" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none"><path d="M12 21s-7-5.2-7-11a7 7 0 0114 0c0 5.8-7 11-7 11z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="1.6"/></svg>',
  planner: '<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M3 9h18M8 2v3M16 2v3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  adv: '<svg viewBox="0 0 24 24" fill="none"><path d="M4 21V4h10l1.5 4H20v9H10l-1.5-4H4" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
};

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Manager Dashboard', labelAr: 'لوحة التحكم', icon: S.dash, color: '#005172', group: 'main' },
  { id: 'administration', label: 'Administration', labelAr: 'الإدارة', icon: S.admin, color: '#5A5640', group: 'main' },
  { id: 'strategy', label: 'Strategy & Innovation', labelAr: 'الاستراتيجية', icon: S.strategy, color: '#6366F1', group: 'main' },
  { id: 'finance', label: 'Finance & Accounts', labelAr: 'المالية والحسابات', icon: S.finance, color: '#A85622', group: 'main' },
  { id: 'hr', label: 'Human Resources', labelAr: 'الموارد البشرية', icon: S.hr, color: '#2E8B57', group: 'main' },
  { id: 'assets', label: 'Asset Management', labelAr: 'إدارة الأصول', icon: S.assets, color: '#7A3B15', group: 'main', children: [
    { id: 'adventure', label: 'Adventure Equipment', labelAr: 'معدات المغامرات', icon: S.adv },
  ] },
  { id: 'marketing', label: 'Marketing & Events', labelAr: 'التسويق والفعاليات', icon: S.mkt, color: '#6E6A28', group: 'main' },
  { id: 'it', label: 'IT & System Admin', labelAr: 'تقنية المعلومات', icon: S.it, color: '#4B471A', group: 'main' },
  { id: 'destination', label: 'Destination Admin', labelAr: 'إدارة الوجهات', icon: S.dest, color: '#2B6CB0', group: 'main' },
  { id: 'exploration', label: 'Exploration Office', labelAr: 'مكتب الاستكشاف', icon: S.explore, color: '#C46A35', group: 'main' },
  { id: 'training', label: 'Training Management', labelAr: 'إدارة التدريب', icon: S.training, color: '#0D9488', group: 'main' },
  { id: 'projects', label: 'Project Management', labelAr: 'إدارة المشاريع', icon: S.projects, color: '#006B97', group: 'main' },
  { id: 'services', label: 'Services Portal', labelAr: 'بوابة الخدمات', icon: S.services, color: '#0D9488', group: 'main' },
  { id: 'requests', label: 'Request Management', labelAr: 'إدارة الطلبات', icon: S.requests, color: '#0D9488', group: 'system' },
  { id: 'admin', label: 'Admin Panel', labelAr: 'لوحة الإدارة', icon: S.admin, color: '#B83030', group: 'system' },
  { id: 'employee-strategy', label: 'My Strategy', labelAr: 'استراتيجيتي', icon: S.emp, color: '#6366F1', group: 'system' },
  { id: 'designers', label: 'Design Studio', labelAr: 'استوديو التصميم', icon: S.design, color: '#6366F1', group: 'system' },
  { id: 'photographers', label: 'Photography Unit', labelAr: 'وحدة التصوير', icon: S.photo, color: '#0D9488', group: 'system' },
  { id: 'kpi', label: 'KPI Management', labelAr: 'إدارة المؤشرات', icon: S.kpi, color: '#6B46C1', group: 'system' },
  { id: 'work-report', label: 'Work Reports', labelAr: 'تقارير العمل', icon: S.report, color: '#0D9488', group: 'system' },
  { id: 'planner', label: 'My To-Do & Planner', labelAr: 'مخططي', icon: S.planner, color: '#005172', group: 'system' },
  { id: 'procurement', label: 'Procurement', labelAr: 'المشتريات', icon: S.finance, color: '#A85622', group: 'system' },
  { id: 'accounting', label: 'Accounting', labelAr: 'المحاسبة', icon: S.finance, color: '#1A6B4A', group: 'system' },
  { id: 'lpo-system', label: 'LPO System', labelAr: 'نظام أمر الشراء', icon: S.finance, color: '#A85622', group: 'system' },
];

export const DEPT_COLORS: Record<string, string> = {
  Management: '#A85622',
  Finance: '#1A6B4A',
  Marketing: '#6E6A28',
  Rangers: '#4B471A',
  Training: '#005172',
  Permits: '#EA580C',
  IT: '#4B471A',
  Projects: '#DC2626',
  Strategy: '#6366F1',
  Assets: '#0D9488',
  Support: '#64748B',
  Administration: '#5A5640',
  Exploration: '#C46A35',
  Designers: '#8B5CF6',
  Photographers: '#F59E0B',
  Services: '#14B8A6',
  Destination: '#2B6CB0',
  HR: '#2E8B57',
};

export const ACCESS_LVLS: Record<string, string> = {
  admin: 'Full Access',
  edit: 'Edit',
  view: 'View Only',
  none: 'No Access',
};

export const MODULE_ICONS: Record<string, string> = {
  dashboard: S.dash, finance: S.finance, hr: S.hr, marketing: S.mkt,
  training: S.training, assets: S.assets, projects: S.projects,
  destination: S.dest, strategy: S.strategy, it: S.it,
  requests: S.requests, services: S.services, adventure: S.adv,
  admin: S.admin, 'employee-strategy': S.emp,
};

export const DEPT_TO_MODULE: Record<string, string> = {
  Administration: 'administration',
  Strategy: 'strategy',
  Finance: 'finance',
  Marketing: 'marketing',
  IT: 'it',
  Projects: 'projects',
  Training: 'training',
  Assets: 'assets',
  'Asset Management': 'assets',
  Destination: 'destination',
  Exploration: 'exploration',
  Services: 'services',
  Support: 'support',
  'Adventure Equipment': 'adventure',
  Permits: 'services',
  Rangers: 'destination',
  Management: 'admin',
  HR: 'hr',
  'Human Resources': 'hr',
  Designers: 'designers',
  Photographers: 'photographers',
  KPI: 'kpi',
};

export function getAllowedModules(dept: string, role: string): string[] {
  const allIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.map(c => c.id) ?? [])]);
  if (role === 'Super Admin' || role === 'admin' || role === 'Manager') return allIds;
  const modules = ['dashboard', 'requests', 'employee-strategy', 'kpi', 'work-report', 'planner', 'reports', 'procurement', 'accounting', 'lpo-system'];
  const deptModule = DEPT_TO_MODULE[dept];
  if (deptModule) modules.push(deptModule);
  return modules;
}

export function findNavItem(id: string): NavItem {
  for (const item of NAV_ITEMS) {
    if (item.id === id) return item;
    if (item.children) {
      const child = item.children.find(c => c.id === id);
      if (child) return { ...item, ...child, color: item.color, group: item.group };
    }
  }
  return { id: id as any, label: id, labelAr: id, icon: '', color: '#005172', group: '' };
}

export const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  finance: 'Finance',
  hr: 'HR',
  marketing: 'Marketing',
  training: 'Training',
  assets: 'Assets',
  projects: 'Projects',
  destination: 'Destination',
  strategy: 'Strategy',
  it: 'IT',
  requests: 'Requests',
  services: 'Services Portal',
  adventure: 'Adventure Equipment',
  admin: 'Admin',
  'employee-strategy': 'My Strategy',
  kpi: 'KPI Management',
  planner: 'My To-Do & Planner',
  'work-report': 'Work Reports',
  reports: 'Reports',
  procurement: 'Procurement',
  accounting: 'Accounting',
  'lpo-system': 'LPO System',
};

export const ASSET_CATS = [
  'IT Equipment', 'Vehicles', 'Hiking & Climbing', 'Safety & Medical',
  'Office Furniture', 'Outdoor & Camping', 'Tools & Machinery',
  'Furniture & Fixtures', 'Sporting Goods', 'Other',
];

export const ASSET_SUBCATS: Record<string, string[]> = {
  'IT Equipment': ['Servers', 'Workstations', 'Networking', 'Peripherals', 'Software'],
  Vehicles: ['4x4', 'ATV', 'Utility', 'Boat'],
  'Hiking & Climbing': ['Ropes', 'Harnesses', 'Carabiners', 'Helmets', 'Trekking Poles'],
  'Safety & Medical': ['First Aid', 'Fire Safety', 'PPE', 'AED'],
  'Office Furniture': ['Desks', 'Chairs', 'Cabinets', 'Lighting'],
  'Outdoor & Camping': ['Tents', 'Sleeping Bags', 'Camp Stoves', 'Coolers'],
  'Tools & Machinery': ['Power Tools', 'Hand Tools', 'Generators', 'Pumps'],
  'Furniture & Fixtures': ['Sofas', 'Tables', 'Shelving', 'Decor'],
  'Sporting Goods': ['Bikes', 'Kayaks', 'Paddle Boards', 'Fitness'],
  Other: ['General'],
};

export const ASSET_LOCS = [
  'Store Room A', 'Store Room B', 'IT Lab', 'Ranger Base', 'Admin Office',
  'Marketing Office', 'Training Centre', 'Vehicle Bay', 'Camping Store',
  'Water Sports Shed', 'Climbing Gear Room', 'First Aid Station',
];

export const PROJECT_STATUSES = ['Planning', 'In Progress', 'On Hold', 'Completed', 'Cancelled'];
export const PROJECT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
