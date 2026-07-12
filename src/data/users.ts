import type { SystemUser } from '@/types';

export const USERS: SystemUser[] = [
  { id: 'U001', username: 'admin', password: 'admin123', name: 'Super Admin', role: 'Super Admin', dept: 'Management', email: 'admin@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA' },
  { id: 'U002', username: 'omar.zain', password: '123456', name: 'Amar Zain Al-Din', role: 'Manager', dept: 'Management', email: 'omar.zain@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AZ', managerUsername: 'admin' },
  { id: 'U003', username: 'mozoun.ak', password: '123456', name: 'Mozoun Mohammed Al-Kaabi', role: 'Employee', dept: 'Administration', email: 'mozoun.ak@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MM', managerUsername: 'omar.zain' },
  { id: 'U004', username: 'shorouq', password: '123456', name: 'Shorouq Al Zeyoudi', role: 'Employee', dept: 'Strategy', email: 'Shorouq@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA', managerUsername: 'omar.zain' },
  { id: 'U005', username: 'bainah', password: '123456', name: 'Bainah Humaid Khameis Al Yammahi', role: 'Employee', dept: 'Strategy', email: 'bainah@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'BH', managerUsername: 'omar.zain' },
  { id: 'U006', username: 'ghayah', password: '123456', name: 'Ghayah Mohammed Ahmed Al Bulghouni', role: 'Employee', dept: 'Marketing', email: 'Ghayah@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'GM', managerUsername: 'omar.zain' },
{ id: 'U007', username: 'halima', password: '123456', name: 'Halima Khameis Al-Kaabi', role: 'Employee', dept: 'HR', email: 'halima@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HK', managerUsername: 'omar.zain' },
  { id: 'U009', username: 'ramy', password: '123456', name: 'Ramy Osama Mohammed', role: 'Employee', dept: 'Marketing', email: 'ramy@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'RO', managerUsername: 'omar.zain' },
  { id: 'U010', username: 'h.alkendi', password: '123456', name: 'Halima Al-Kindi', role: 'Employee', dept: 'Finance', email: 'h.alkendi@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HA', managerUsername: 'omar.zain' },
  { id: 'U011', username: 'm.amjad', password: '123456', name: 'Amjad Mohammed Mohammed Qayoom', role: 'Employee', dept: 'Finance', email: 'm.amjad@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AM', managerUsername: 'omar.zain' },
  { id: 'U012', username: 'asma', password: '123456', name: 'Asma Ali Al Kaabi', role: 'Employee', dept: 'Finance', email: 'asma@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'omar.zain' },
  { id: 'U013', username: 'arshed', password: '123456', name: 'Mohammed Arshed', role: 'Employee', dept: 'IT', email: 'arshed@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
  { id: 'U014', username: 'a.alkeilani', password: '123456', name: 'Abdulbaset Mohammed Keilani', role: 'Employee', dept: 'Support', email: 'a.alkeilani@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AM', managerUsername: 'omar.zain' },
  { id: 'U015', username: 'diaa', password: '123456', name: 'Mohammed Ahmed Diaa', role: 'Employee', dept: 'Designers', email: 'diaa@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
  { id: 'U016', username: 'omar.az', password: '123456', name: 'Omar Abdulaziz Farouq', role: 'Employee', dept: 'Photographers', email: 'omar.az@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'OA', managerUsername: 'omar.zain' },
  { id: 'U017', username: 'm.abubaker', password: '123456', name: 'Mohammed Abu Bakr Mohammed', role: 'Employee', dept: 'Services', email: 'm.abubaker@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
  { id: 'U018', username: 'm.bakhsh', password: '123456', name: 'Mustafa Ahmed Bakhsh', role: 'Employee', dept: 'Destination', email: 'm.bakhsh@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
  { id: 'U019', username: 'hitham', password: '123456', name: 'Haitham Abdulkarim', role: 'Employee', dept: 'Training', email: 'hitham@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HA', managerUsername: 'omar.zain' },
  { id: 'U020', username: 'abdelrahman', password: '123456', name: 'Abdulrahman Al Awdah', role: 'Employee', dept: 'Projects', email: 'abdelrahman@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'omar.zain' },
  { id: 'U021', username: 's.alhefeti', password: '123456', name: 'Saif Ahmed Al-Hefeiti', role: 'Employee', dept: 'Exploration', email: 's.alhefeti@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA', managerUsername: 'omar.zain' },
  { id: 'U022', username: 'mateen.a', password: '123456', name: 'Mateen Ahmed Mohammed', role: 'Employee', dept: 'Rangers', email: 'mateen.a@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
  { id: 'U023', username: 'salimaldhanhani', password: '123456', name: 'Salem Hassan Abdullah Al Dhanhani', role: 'Employee', dept: 'Rangers', email: 'salimaldhanhani@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA', managerUsername: 'omar.zain' },
  { id: 'U024', username: 'aliabdulla', password: '123456', name: 'Ali Abdullah Al Dhanhani', role: 'Employee', dept: 'Exploration', email: 'aliabdulla@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'omar.zain' },
  { id: 'U025', username: 'm.alsereidi', password: '123456', name: 'Manei Rabie Al Sereidi', role: 'Employee', dept: 'Exploration', email: 'm.alsereidi@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
];

export const DEPARTMENTS = [
  { id: 'administration', label: 'Administration', labelAr: 'الإدارة', icon: '🏛️', color: '#4B471A' },
  { id: 'strategy', label: 'Strategy', labelAr: 'الاستراتيجية', icon: '🎯', color: '#005172' },
  { id: 'finance', label: 'Finance', labelAr: 'المالية', icon: '💰', color: '#1A6B4A' },
  { id: 'hr', label: 'HR', labelAr: 'الموارد البشرية', icon: '👥', color: '#005172' },
  { id: 'assets', label: 'Assets', labelAr: 'الأصول', icon: '📦', color: '#7A3B15' },
  { id: 'marketing', label: 'Marketing', labelAr: 'التسويق', icon: '📢', color: '#6E6A28' },
  { id: 'it', label: 'IT', labelAr: 'تقنية المعلومات', icon: '💻', color: '#4B471A' },
  { id: 'support', label: 'Support', labelAr: 'الدعم', icon: '🔧', color: '#64748B' },
  { id: 'designers', label: 'Designers', labelAr: 'المصممين', icon: '🎨', color: '#8B5CF6' },
  { id: 'photographers', label: 'Photographers', labelAr: 'المصورين', icon: '📷', color: '#F59E0B' },
  { id: 'services', label: 'Services', labelAr: 'الخدمات', icon: '🔧', color: '#14B8A6' },
  { id: 'destination', label: 'Destination', labelAr: 'الوجهة', icon: '📍', color: '#0D9488' },
  { id: 'training', label: 'Training', labelAr: 'التدريب', icon: '🎓', color: '#A85622' },
  { id: 'projects', label: 'Projects', labelAr: 'المشاريع', icon: '📋', color: '#DC2626' },
  { id: 'exploration', label: 'Exploration', labelAr: 'الاستكشاف', icon: '🔍', color: '#C46A35' },
  { id: 'rangers', label: 'Rangers', labelAr: 'الحراس', icon: '🏔️', color: '#005172' },
  { id: 'management', label: 'Management', labelAr: 'الإدارة العليا', icon: '⭐', color: '#4B471A' },
];

export const REQ_CATEGORIES: Record<string, string[]> = {
  administration: ['Incoming File Registration', 'Outgoing File Request', 'Meeting Request', 'Vehicle Request', 'Office Support', 'Document Processing', 'Letter Approval'],
  hr: ['Leave Request', 'Salary Certificate', 'Employment Letter', 'Employee Update', 'Overtime Request', 'Training Request', 'Other HR Requests'],
  finance: ['LPO Request', 'Purchase Requisition', 'Supplier Invoice', 'Petty Cash Request', 'Payment Request', 'Vendor Registration', 'Budget Transfer', 'Budget Approval', 'Advance Payment Request', 'Expense Reimbursement', 'Asset Purchase Request', 'Service Purchase Request', 'Financial Approval'],
  it: ['New User Account', 'Password Reset', 'System Access Request', 'Software Request', 'Hardware Request', 'Technical Support'],
  marketing: ['Campaign Request', 'Event Request', 'Promotional Material', 'Social Media Post', 'Market Research', 'Brand Approval'],
  rangers: ['Patrol Schedule', 'Equipment Request', 'Incident Report', 'Trail Maintenance', 'Volunteer Request'],
  training: ['Course Enrollment', 'Trainer Request', 'Training Material', 'Certification Request', 'Workshop Booking'],
  assets: ['Asset Assignment', 'Asset Return', 'Asset Maintenance', 'Asset Transfer'],
  projects: ['Project Approval', 'Resource Request', 'Project Update'],
  strategy: ['KPI Update', 'Performance Report', 'Initiative Proposal', 'Research Request'],
  destination: ['Activity Update', 'Trail Update', 'Visitor Report', 'Partner Request'],
  exploration: ['Expedition Request', 'Survey Request', 'Route Development', 'Equipment Request'],
  support: ['Issue Report', 'Maintenance Request', 'Supply Request', 'Other'],
  designers: ['Design Request', 'Brand Asset Request', 'Printing Request'],
  photographers: ['Photo Shoot Request', 'Editing Request', 'Archive Request'],
  services: ['Service Request', 'Permit Support', 'Customer Support'],
  management: ['General Request', 'Report Request', 'Approval Request', 'Other'],
};

export const DEPT_MAP: Record<string, string> = {
  'Administration': 'administration',
  'Strategy': 'strategy',
  'Finance': 'finance',
  'HR': 'hr',
  'Assets': 'assets',
  'Marketing': 'marketing',
  'IT': 'it',
  'Support': 'support',
  'Designers': 'designers',
  'Photographers': 'photographers',
  'Services': 'services',
  'Destination': 'destination',
  'Training': 'training',
  'Projects': 'projects',
  'Exploration': 'exploration',
  'Rangers': 'rangers',
  'Management': 'management',
};

export function getManager(user: SystemUser): SystemUser | undefined {
  if (!user.managerUsername) return undefined;
  return USERS.find(u => u.username === user.managerUsername);
}

export function getDeptHead(deptId: string): SystemUser | undefined {
  const deptObj = DEPARTMENTS.find(d => d.id === deptId);
  if (!deptObj) return undefined;
  return USERS.find(u => u.dept.toLowerCase() === deptObj.label.toLowerCase() && u.role === 'Manager');
}
