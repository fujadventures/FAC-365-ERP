import type { NavItem } from '@/types';

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Manager Dashboard', labelAr: 'لوحة التحكم', icon: '', color: '#2A2510', group: 'main' },
  { id: 'administration', label: 'Administration', labelAr: 'الإدارة', icon: '', color: '#5A5640', group: 'main' },
  { id: 'strategy', label: 'Strategy & Innovation', labelAr: 'الاستراتيجية', icon: '', color: '#005172', group: 'main' },
  { id: 'finance', label: 'Finance & Accounts', labelAr: 'المالية والحسابات', icon: '', color: '#A85622', group: 'main' },
  { id: 'hr', label: 'Human Resources', labelAr: 'الموارد البشرية', icon: '', color: '#005172', group: 'main' },
  { id: 'assets', label: 'Asset Management', labelAr: 'إدارة الأصول', icon: '', color: '#7A3B15', group: 'main', children: [
    { id: 'adventure', label: 'Adventure Equipment', labelAr: 'معدات المغامرات', icon: '' },
  ] },
  { id: 'marketing', label: 'Marketing & Events', labelAr: 'التسويق والفعاليات', icon: '', color: '#6E6A28', group: 'main' },
  { id: 'it', label: 'IT & System Admin', labelAr: 'تقنية المعلومات', icon: '', color: '#4B471A', group: 'main' },
  { id: 'destination', label: 'Destination Admin', labelAr: 'إدارة الوجهات', icon: '', color: '#4B471A', group: 'main' },
  { id: 'exploration', label: 'Exploration Office', labelAr: 'مكتب الاستكشاف', icon: '', color: '#C46A35', group: 'main' },
  { id: 'training', label: 'Training Management', labelAr: 'إدارة التدريب', icon: '', color: '#005172', group: 'main' },
  { id: 'projects', label: 'Project Management', labelAr: 'إدارة المشاريع', icon: '', color: '#006B97', group: 'main' },
  { id: 'documents', label: 'Document Management', labelAr: 'إدارة الوثائق', icon: '', color: '#4B471A', group: 'main' },
  { id: 'oracle', label: 'Oracle ERP Sync', labelAr: 'مزامنة أوراكل', icon: '', color: '#003A52', group: 'main' },
  { id: 'requests', label: 'Request Management', labelAr: 'إدارة الطلبات', icon: '', color: '#0D9488', group: 'main' },
  { id: 'services', label: 'Services Portal', labelAr: 'بوابة الخدمات', icon: '', color: '#0D9488', group: 'main' },
  { id: 'admin', label: 'Admin Panel', labelAr: 'لوحة الإدارة', icon: '', color: '#B83030', group: 'main' },
  { id: 'employee-strategy', label: 'My Strategy', labelAr: 'استراتيجيتي', icon: '', color: '#6366F1', group: 'main' },
  { id: 'designers', label: 'Design Studio', labelAr: 'استوديو التصميم', icon: '', color: '#6366F1', group: 'main' },
  { id: 'photographers', label: 'Photography Unit', labelAr: 'وحدة التصوير', icon: '', color: '#0D9488', group: 'main' },
  { id: 'kpi', label: 'KPI Management', labelAr: 'إدارة المؤشرات', icon: '', color: '#6366F1', group: 'main' },
  { id: 'work-report', label: 'Work Reports', labelAr: 'تقارير العمل', icon: '', color: '#0D9488', group: 'main' },
  { id: 'planner', label: 'My To-Do & Planner', labelAr: 'مخططي', icon: '', color: '#005172', group: 'main' },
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
};

export const ACCESS_LVLS: Record<string, string> = {
  admin: 'Full Access',
  edit: 'Edit',
  view: 'View Only',
  none: 'No Access',
};

export const MODULE_ICONS: Record<string, string> = {
  dashboard: '',
  finance: '',
  hr: '',
  marketing: '',
  training: '',
  assets: '',
  projects: '',
  destination: '',
  strategy: '',
  it: '',
  oracle: '',
  requests: '',
  services: '',
  adventure: '',
  admin: '',
  'employee-strategy': '',
};

// Maps a user's dept field to their primary module ID
export const DEPT_TO_MODULE: Record<string, string> = {
  Administration: 'administration',
  Strategy: 'strategy',
  Finance: 'finance',
  Marketing: 'marketing',
  IT: 'it',
  Projects: 'projects',
  Training: 'training',
  Assets: 'assets',
  Destination: 'destination',
  Exploration: 'exploration',
  Documents: 'documents',
  Oracle: 'oracle',
  Services: 'services',
  Support: 'support',
  'Adventure Equipment': 'adventure',
  Management: 'admin',
  HR: 'hr',
  KPI: 'kpi',
};

// Returns module IDs accessible by a user based on their dept and role
export function getAllowedModules(dept: string, role: string): string[] {
  const allIds = NAV_ITEMS.flatMap(n => [n.id, ...(n.children?.map(c => c.id) ?? [])]);
  if (role === 'Super Admin' || role === 'admin' || role === 'manager') return allIds;
  const modules = ['dashboard', 'requests', 'projects', 'employee-strategy', 'work-report', 'assets', 'planner'];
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
  oracle: 'Oracle ERP',
  requests: 'Requests',
  services: 'Services Portal',
  adventure: 'Adventure Equipment',
  admin: 'Admin',
  'employee-strategy': 'My Strategy',
  kpi: 'KPI Management',
  planner: 'My To-Do & Planner',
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
