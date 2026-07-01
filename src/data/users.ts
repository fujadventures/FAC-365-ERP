import type { SystemUser } from '@/types';

export const USERS: SystemUser[] = [
  { id: 'U001', username: 'admin', password: 'admin123', name: 'Super Admin', role: 'Super Admin', dept: 'Management', email: 'admin@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA' },
  { id: 'U002', username: 'omar.zain', password: '123456', name: 'Omar Zain Al-Din', role: 'Super Admin', dept: 'Management', email: 'omar.zain@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'OZ', managerUsername: 'admin' },
  { id: 'U003', username: 'mozoun.ak', password: '123456', name: 'Mozoun Mohammed Al-Kaabi', role: 'Employee', dept: 'Administration', email: 'mozoun.ak@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MK', managerUsername: 'omar.zain' },
  { id: 'U004', username: 'shorouq', password: '123456', name: 'Shorouq Al Zeyoudi', role: 'Manager', dept: 'Strategy', email: 'Shorouq@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SZ', managerUsername: 'omar.zain' },
  { id: 'U005', username: 'bainah', password: '123456', name: 'Bainah Humaid Khameis Al Yammahi', role: 'Manager', dept: 'Management', email: 'bainah@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'BH', managerUsername: 'admin' },
  { id: 'U006', username: 'ghayah', password: '123456', name: 'Ghayah Mohammed Ahmed Al Bulghouni', role: 'Manager', dept: 'Marketing', email: 'Ghayah@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'GM', managerUsername: 'omar.zain' },
  { id: 'U007', username: 'halima', password: '123456', name: 'Halima Khameis Al-Kaabi', role: 'Employee', dept: 'Marketing', email: 'halima@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HK', managerUsername: 'ghayah' },
  { id: 'U008', username: 'aishah.ak', password: '123456', name: 'Aishah Al-Kindi', role: 'Employee', dept: 'Marketing', email: 'aishah.ak@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'ghayah' },
  { id: 'U009', username: 'ramy', password: '123456', name: 'Ramy Osama Mohammed', role: 'Employee', dept: 'Marketing', email: 'ramy@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'RO', managerUsername: 'ghayah' },
  { id: 'U010', username: 'h.alkendi', password: '123456', name: 'Halima Al-Kindi', role: 'Manager', dept: 'Finance', email: 'h.alkendi@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HA', managerUsername: 'bainah' },
  { id: 'U011', username: 'm.amjad', password: '123456', name: 'Amjad Mohammed Mohammed Qayoom', role: 'Employee', dept: 'Finance', email: 'm.amjad@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AM', managerUsername: 'h.alkendi' },
  { id: 'U012', username: 'asma', password: '123456', name: 'Asma Ali Al Kaabi', role: 'Employee', dept: 'Finance', email: 'asma@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'h.alkendi' },
  { id: 'U013', username: 'arshed', password: '123456', name: 'Mohammed Arshed Udayaburath Majid', role: 'Manager', dept: 'IT', email: 'arshed@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'omar.zain' },
  { id: 'U014', username: 'a.alkeilani', password: '123456', name: 'Abdulbaset Mohammed Keilani', role: 'Employee', dept: 'Support', email: 'a.alkeilani@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AM', managerUsername: 'omar.zain' },
  { id: 'U015', username: 'diaa', password: '123456', name: 'Mohammed Ahmed Diaa', role: 'Employee', dept: 'Marketing', email: 'diaa@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MD', managerUsername: 'ghayah' },
  { id: 'U016', username: 'omar.az', password: '123456', name: 'Omar Abdulaziz Farouq', role: 'Employee', dept: 'Marketing', email: 'omar.az@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'OF', managerUsername: 'ghayah' },
  { id: 'U017', username: 'm.abubaker', password: '123456', name: 'Mohammed Abu Bakr Mohammed', role: 'Employee', dept: 'Permits', email: 'm.abubaker@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MB', managerUsername: 'omar.zain' },
  { id: 'U018', username: 'm.bakhsh', password: '123456', name: 'Mustafa Ahmed Bakhsh', role: 'Employee', dept: 'Permits', email: 'm.bakhsh@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MB', managerUsername: 'omar.zain' },
  { id: 'U019', username: 'hitham', password: '123456', name: 'Haitham Abdulkarim', role: 'Employee', dept: 'Strategy', email: 'hitham@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HA', managerUsername: 'shorouq' },
  { id: 'U020', username: 'abdelrahman', password: '123456', name: 'Abdulrahman Al Awdah', role: 'Manager', dept: 'Projects', email: 'abdelrahman@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'omar.zain' },
  { id: 'U021', username: 's.alhefeti', password: '123456', name: 'Saif Ahmed Al-Hefeiti', role: 'Employee', dept: 'Rangers', email: 's.alhefeti@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA', managerUsername: 'bainah' },
  { id: 'U022', username: 'mateen.a', password: '123456', name: 'Mateen Ahmed Mohammed', role: 'Employee', dept: 'Rangers', email: 'mateen.a@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MM', managerUsername: 'bainah' },
  { id: 'U023', username: 'salimaldhanhani', password: '123456', name: 'Salem Hassan Abdullah Al Dhanhani', role: 'Employee', dept: 'Rangers', email: 'salimaldhanhani@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'SA', managerUsername: 'bainah' },
  { id: 'U024', username: 'aliabdulla', password: '123456', name: 'Ali Abdullah Al Dhanhani', role: 'Employee', dept: 'Rangers', email: 'aliabdulla@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AA', managerUsername: 'bainah' },
  { id: 'U025', username: 'm.alsereidi', password: '123456', name: 'Manei Rabie Al Sereidi', role: 'Employee', dept: 'Rangers', email: 'm.alsereidi@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'MA', managerUsername: 'bainah' },
  { id: 'U026', username: 'hr.manager', password: '123456', name: 'HR Department', role: 'Employee', dept: 'Human Resources', email: 'hr@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'HR', managerUsername: 'bainah' },
  { id: 'U027', username: 'training.officer', password: '123456', name: 'Training Department', role: 'Employee', dept: 'Training', email: 'training@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'TR', managerUsername: 'bainah' },
  { id: 'U028', username: 'assets.officer', password: '123456', name: 'Asset Management', role: 'Employee', dept: 'Asset Management', email: 'assets@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'AM', managerUsername: 'bainah' },
  { id: 'U029', username: 'destination.officer', password: '123456', name: 'Destination Admin', role: 'Employee', dept: 'Destination', email: 'destination@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'DA', managerUsername: 'bainah' },
  { id: 'U030', username: 'exploration.officer', password: '123456', name: 'Exploration Office', role: 'Employee', dept: 'Exploration', email: 'exploration@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'EO', managerUsername: 'bainah' },
  { id: 'U031', username: 'documents.officer', password: '123456', name: 'Document Management', role: 'Employee', dept: 'Documents', email: 'documents@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'DM', managerUsername: 'bainah' },
  { id: 'U032', username: 'oracle.officer', password: '123456', name: 'Oracle ERP', role: 'Employee', dept: 'Oracle', email: 'oracle@adventures.fujairah.ae', status: 'Active', lastLogin: null, avatar: 'OE', managerUsername: 'bainah' },
];

export const DEPARTMENTS = [
  { id: 'administration', label: 'Administration', labelAr: 'الإدارة', icon: '🏛️', color: '#4B471A' },
  { id: 'strategy', label: 'Strategy & Innovation', labelAr: 'الاستراتيجية', icon: '🎯', color: '#005172' },
  { id: 'finance', label: 'Finance & Accounts', labelAr: 'المالية', icon: '💰', color: '#1A6B4A' },
  { id: 'hr', label: 'Human Resources', labelAr: 'الموارد البشرية', icon: '👥', color: '#005172' },
  { id: 'assets', label: 'Asset Management', labelAr: 'الأصول', icon: '📦', color: '#7A3B15' },
  { id: 'permits', label: 'Permit Management', labelAr: 'التصاريح', icon: '📋', color: '#EA580C' },
  { id: 'marketing', label: 'Marketing & Events', labelAr: 'التسويق', icon: '📢', color: '#6E6A28' },
  { id: 'it', label: 'IT & System Admin', labelAr: 'تقنية المعلومات', icon: '💻', color: '#4B471A' },
  { id: 'destination', label: 'Destination Admin', labelAr: 'الوجهة', icon: '📍', color: '#0D9488' },
  { id: 'rangers', label: 'Ranger Operations', labelAr: 'الحراس', icon: '🏔️', color: '#005172' },
  { id: 'exploration', label: 'Exploration Office', labelAr: 'الاستكشاف', icon: '🔍', color: '#C46A35' },
  { id: 'training', label: 'Training Management', labelAr: 'التدريب', icon: '🎓', color: '#A85622' },
  { id: 'projects', label: 'Project Management', labelAr: 'المشاريع', icon: '📋', color: '#DC2626' },
  { id: 'documents', label: 'Document Management', labelAr: 'المستندات', icon: '📄', color: '#2A2510' },
  { id: 'oracle', label: 'Oracle', labelAr: 'أوراكل', icon: '🔮', color: '#005172' },
  { id: 'support', label: 'Support', labelAr: 'الدعم', icon: '🔧', color: '#64748B' },
];

export const REQ_CATEGORIES: Record<string, string[]> = {
  administration: ['Incoming File Registration', 'Outgoing File Request', 'Meeting Request', 'Vehicle Request', 'Office Support', 'Document Processing'],
  hr: ['Leave Request', 'Salary Certificate', 'Employment Letter', 'Employee Update', 'Overtime Request', 'Training Request', 'Other HR Requests'],
  finance: ['Purchase Request', 'Budget Request', 'Payment Request', 'Reimbursement Request', 'Invoice Submission', 'Financial Approval'],
  it: ['New User Account', 'Password Reset', 'System Access Request', 'Software Request', 'Hardware Request', 'Technical Support'],
  marketing: ['Campaign Request', 'Event Request', 'Promotional Material', 'Social Media Post', 'Market Research', 'Brand Approval'],
  rangers: ['Patrol Schedule', 'Equipment Request', 'Incident Report', 'Trail Maintenance', 'Volunteer Request'],
  training: ['Course Enrollment', 'Trainer Request', 'Training Material', 'Certification Request', 'Workshop Booking'],
  permits: ['New Permit', 'Permit Renewal', 'Permit Amendment', 'Inspection Request', 'Compliance Check'],
  assets: ['Asset Assignment', 'Asset Return', 'Asset Maintenance', 'Asset Transfer'],
  projects: ['Project Approval', 'Resource Request', 'Project Update'],
  documents: ['Document Creation', 'Document Review', 'Document Approval', 'Archive Request'],
  strategy: ['KPI Update', 'Performance Report', 'Initiative Proposal', 'Research Request'],
  destination: ['Activity Update', 'Trail Update', 'Visitor Report', 'Partner Request'],
  oracle: ['Data Sync Request', 'Report Extraction', 'Integration Setup', 'System Access'],
  exploration: ['Expedition Request', 'Survey Request', 'Route Development', 'Equipment Request'],
  support: ['Issue Report', 'Maintenance Request', 'Supply Request', 'Other'],
  management: ['General Request', 'Report Request', 'Approval Request', 'Other'],
};

export const DEPT_MAP: Record<string, string> = {
  'Administration': 'administration',
  'Strategy': 'strategy',
  'Finance': 'finance',
  'Human Resources': 'hr',
  'Asset Management': 'assets',
  'Marketing': 'marketing',
  'Rangers': 'rangers',
  'Training': 'training',
  'Permits': 'permits',
  'IT': 'it',
  'Support': 'support',
  'Projects': 'projects',
  'Destination': 'destination',
  'Exploration': 'exploration',
  'Documents': 'documents',
  'Oracle': 'oracle',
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
