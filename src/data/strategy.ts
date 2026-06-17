import type { StrategyGoal, StrategyInitiative, StrategyKPI, StrategyNotification, AuditLogEntry } from '@/types';

export const STRATEGY_GOALS: StrategyGoal[] = [
  {
    id: 'SG-001', title: 'Digital Transformation of All Core Operations',
    description: 'Digitize permits, bookings, finance, HR, and asset management into a unified ERP platform to improve efficiency by 60%.',
    owner: 'Omar Zain Al-Din', ownerDept: 'Management', departmentId: 'strategy',
    startDate: '2025-01-01', endDate: '2026-06-30', status: 'In Progress', progress: 45, priority: 'Critical',
    createdAt: '2025-01-01', updatedAt: '2026-06-15', alignment: 'UAE Digital Government Strategy',
  },
  {
    id: 'SG-002', title: 'Achieve ISO 9001:2025 Quality Certification',
    description: 'Implement a full Quality Management System (QMS) across all departments to achieve ISO 9001:2025 certification.',
    owner: 'Shorouq Al Zeyoudi', ownerDept: 'Strategy', departmentId: 'strategy',
    startDate: '2025-03-01', endDate: '2025-09-30', status: 'In Progress', progress: 60, priority: 'High',
    createdAt: '2025-02-15', updatedAt: '2026-06-14', alignment: 'Quality Excellence Program',
  },
  {
    id: 'SG-003', title: 'Enhance Visitor Experience & Satisfaction',
    description: 'Achieve 95% visitor satisfaction through improved facilities, digital guides, multilingual support, and staff training.',
    owner: 'Ghayah Mohammed Al Bulghouni', ownerDept: 'Marketing', departmentId: 'marketing',
    startDate: '2025-01-01', endDate: '2025-12-31', status: 'In Progress', progress: 72, priority: 'High',
    createdAt: '2025-01-01', updatedAt: '2026-06-10', alignment: 'Tourism Vision 2030',
  },
  {
    id: 'SG-004', title: 'Expand Adventure Trail Network',
    description: 'Develop and maintain 100 km of hiking, biking, and safari trails across Fujairah by 2028.',
    owner: 'Abdulrahman Al Awdah', ownerDept: 'Projects', departmentId: 'projects',
    startDate: '2025-06-01', endDate: '2028-12-31', status: 'In Progress', progress: 25, priority: 'High',
    createdAt: '2025-05-01', updatedAt: '2026-06-12', alignment: 'Sustainable Tourism Development',
  },
  {
    id: 'SG-005', title: 'Implement Sustainability & Carbon Neutral Program',
    description: 'Reduce carbon footprint by 50% by 2028 and achieve full carbon neutrality by 2030 through solar energy and green practices.',
    owner: 'Haitham Abdulkarim', ownerDept: 'Strategy', departmentId: 'strategy',
    startDate: '2025-01-01', endDate: '2030-12-31', status: 'In Progress', progress: 18, priority: 'Medium',
    createdAt: '2025-01-01', updatedAt: '2026-06-01', alignment: 'UAE Net Zero 2050',
  },
  {
    id: 'SG-006', title: 'Develop Employee Capability & Leadership',
    description: 'Implement a comprehensive training and development program to upskill all employees and build future leaders.',
    owner: 'Shorouq Al Zeyoudi', ownerDept: 'Strategy', departmentId: 'strategy',
    startDate: '2025-04-01', endDate: '2026-03-31', status: 'Completed', progress: 100, priority: 'High',
    createdAt: '2025-03-01', updatedAt: '2026-03-31', alignment: 'UAE National Strategy for Talent',
  },
  {
    id: 'SG-007', title: 'Integrated Oracle ERP Financial Sync',
    description: 'Achieve full synchronization of financial data between the centre\'s ERP and government Oracle ERP system.',
    owner: 'Mohammed Arshed', ownerDept: 'IT', departmentId: 'it',
    startDate: '2025-02-01', endDate: '2025-08-31', status: 'Completed', progress: 100, priority: 'Critical',
    createdAt: '2025-01-15', updatedAt: '2025-08-31', alignment: 'Government Financial Compliance',
  },
  {
    id: 'SG-008', title: 'Revenue Growth & Diversification',
    description: 'Increase total revenue by 25% year-over-year through new adventure products, events, and strategic partnerships.',
    owner: 'Bainah Al Yammahi', ownerDept: 'Management', departmentId: 'administration',
    startDate: '2025-01-01', endDate: '2025-12-31', status: 'On Hold', progress: 35, priority: 'High',
    createdAt: '2025-01-01', updatedAt: '2026-05-20', alignment: 'Economic Diversification Plan',
  },
];

export const STRATEGY_INITIATIVES: StrategyInitiative[] = [
  {
    id: 'SI-001', goalId: 'SG-001', name: 'ERP Implementation Phase 1',
    description: 'Deploy core ERP modules: Finance, HR, Permits, and Asset Management.',
    lead: 'Mohammed Arshed', department: 'IT', budget: 450000, spent: 310000,
    startDate: '2025-01-15', endDate: '2025-09-30', status: 'Completed', progress: 100, priority: 'Critical',
  },
  {
    id: 'SI-002', goalId: 'SG-001', name: 'ERP Implementation Phase 2',
    description: 'Deploy remaining modules: Marketing, Projects, Training, and Destination Management.',
    lead: 'Mohammed Arshed', department: 'IT', budget: 350000, spent: 180000,
    startDate: '2025-10-01', endDate: '2026-06-30', status: 'In Progress', progress: 55, priority: 'Critical',
  },
  {
    id: 'SI-003', goalId: 'SG-001', name: 'Digital Booking & Payment Portal',
    description: 'Build an online booking system with integrated payment gateway for all adventure activities.',
    lead: 'Omar Zain Al-Din', department: 'IT', budget: 280000, spent: 95000,
    startDate: '2026-01-01', endDate: '2026-09-30', status: 'In Progress', progress: 30, priority: 'High',
  },
  {
    id: 'SI-004', goalId: 'SG-002', name: 'QMS Documentation & Training',
    description: 'Create ISO 9001-compliant process documentation and train all department heads.',
    lead: 'Shorouq Al Zeyoudi', department: 'Strategy', budget: 180000, spent: 120000,
    startDate: '2025-03-01', endDate: '2025-08-31', status: 'Completed', progress: 100, priority: 'High',
  },
  {
    id: 'SI-005', goalId: 'SG-002', name: 'Internal Audit & Certification',
    description: 'Conduct internal audits, address gaps, and engage certification body for ISO 9001:2025.',
    lead: 'Shorouq Al Zeyoudi', department: 'Strategy', budget: 120000, spent: 45000,
    startDate: '2025-09-01', endDate: '2026-03-31', status: 'In Progress', progress: 65, priority: 'High',
  },
  {
    id: 'SI-006', goalId: 'SG-003', name: 'Visitor Satisfaction Digital Kiosks',
    description: 'Install real-time feedback kiosks at visitor centres and key trail points.',
    lead: 'Ghayah Mohammed Al Bulghouni', department: 'Marketing', budget: 95000, spent: 78000,
    startDate: '2025-04-01', endDate: '2025-07-31', status: 'Completed', progress: 100, priority: 'Medium',
  },
  {
    id: 'SI-007', goalId: 'SG-003', name: 'Multilingual Digital Guide App',
    description: 'Develop a mobile app with self-guided tours in Arabic, English, Russian, and Hindi.',
    lead: 'Omar Zain Al-Din', department: 'Marketing', budget: 220000, spent: 120000,
    startDate: '2025-08-01', endDate: '2026-04-30', status: 'In Progress', progress: 60, priority: 'High',
  },
  {
    id: 'SI-008', goalId: 'SG-004', name: 'East Coast Hiking Trail Development',
    description: 'Develop 25 km of coastal hiking trails with viewing platforms, rest areas, and signage.',
    lead: 'Abdulrahman Al Awdah', department: 'Projects', budget: 1200000, spent: 420000,
    startDate: '2025-06-01', endDate: '2027-06-30', status: 'In Progress', progress: 35, priority: 'High',
  },
  {
    id: 'SI-009', goalId: 'SG-004', name: 'Mountain Biking Trail Network',
    description: 'Create 40 km of mountain biking trails with difficulty levels for beginners to experts.',
    lead: 'Abdulrahman Al Awdah', department: 'Projects', budget: 850000, spent: 120000,
    startDate: '2026-01-01', endDate: '2027-12-31', status: 'Not Started', progress: 0, priority: 'Medium',
  },
  {
    id: 'SI-010', goalId: 'SG-005', name: 'Solar Panel Installation',
    description: 'Install solar panels at visitor centre, admin building, and ranger stations to reduce grid dependency.',
    lead: 'Haitham Abdulkarim', department: 'Projects', budget: 850000, spent: 65000,
    startDate: '2025-09-01', endDate: '2027-03-31', status: 'In Progress', progress: 15, priority: 'Medium',
  },
  {
    id: 'SI-011', goalId: 'SG-005', name: 'Waste Management & Recycling Program',
    description: 'Implement a comprehensive recycling and waste reduction program across all facilities.',
    lead: 'Haitham Abdulkarim', department: 'Strategy', budget: 95000, spent: 35000,
    startDate: '2025-06-01', endDate: '2026-06-30', status: 'In Progress', progress: 40, priority: 'Medium',
  },
  {
    id: 'SI-012', goalId: 'SG-006', name: 'Employee Skills Assessment & Training Plan',
    description: 'Conduct skills gap analysis and develop individualized training plans for all staff.',
    lead: 'Shorouq Al Zeyoudi', department: 'Training', budget: 120000, spent: 120000,
    startDate: '2025-04-01', endDate: '2025-08-31', status: 'Completed', progress: 100, priority: 'High',
  },
  {
    id: 'SI-013', goalId: 'SG-006', name: 'Leadership Development Program',
    description: 'Identify and train 10 high-potential employees for future leadership roles.',
    lead: 'Shorouq Al Zeyoudi', department: 'Training', budget: 195000, spent: 195000,
    startDate: '2025-09-01', endDate: '2026-03-31', status: 'Completed', progress: 100, priority: 'High',
  },
  {
    id: 'SI-014', goalId: 'SG-007', name: 'Oracle ERP Integration',
    description: 'Sync financial data between Fujairah ERP and Government Oracle ERP system.',
    lead: 'Mohammed Arshed', department: 'IT', budget: 320000, spent: 320000,
    startDate: '2025-02-01', endDate: '2025-08-31', status: 'Completed', progress: 100, priority: 'Critical',
  },
  {
    id: 'SI-015', goalId: 'SG-008', name: 'Adventure Tourism Packages',
    description: 'Develop and market new adventure tourism packages targeting international visitors.',
    lead: 'Ghayah Mohammed Al Bulghouni', department: 'Marketing', budget: 150000, spent: 45000,
    startDate: '2025-03-01', endDate: '2025-12-31', status: 'On Hold', progress: 30, priority: 'High',
  },
];

export const STRATEGY_KPIS: StrategyKPI[] = [
  {
    id: 'SK-001', name: 'Digital Adoption Rate', goalId: 'SG-001',
    targetValue: 80, currentValue: 45, unit: '%', owner: 'Mohammed Arshed', ownerDept: 'IT',
    frequency: 'Monthly', trend: 'up', achievementPct: 56,
    monthlyValues: [15, 22, 28, 32, 35, 38, 40, 42, 43, 44, 45, 45],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-002', name: 'QMS Compliance Score', goalId: 'SG-002',
    targetValue: 100, currentValue: 72, unit: '%', owner: 'Shorouq Al Zeyoudi', ownerDept: 'Strategy',
    frequency: 'Monthly', trend: 'up', achievementPct: 72,
    monthlyValues: [30, 35, 42, 48, 52, 55, 58, 62, 65, 68, 70, 72],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-003', name: 'Visitor Satisfaction Score', goalId: 'SG-003',
    targetValue: 95, currentValue: 87, unit: '%', owner: 'Ghayah Mohammed Al Bulghouni', ownerDept: 'Marketing',
    frequency: 'Monthly', trend: 'up', achievementPct: 92,
    monthlyValues: [72, 74, 76, 78, 80, 81, 83, 84, 85, 86, 86, 87],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-004', name: 'Trail Network Coverage', goalId: 'SG-004',
    targetValue: 100, currentValue: 38, unit: 'km', owner: 'Abdulrahman Al Awdah', ownerDept: 'Projects',
    frequency: 'Quarterly', trend: 'up', achievementPct: 38,
    monthlyValues: [20, 22, 24, 26, 28, 30, 32, 34, 35, 36, 37, 38],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-005', name: 'Carbon Footprint Reduction', goalId: 'SG-005',
    targetValue: 50, currentValue: 12, unit: '%', owner: 'Haitham Abdulkarim', ownerDept: 'Strategy',
    frequency: 'Quarterly', trend: 'up', achievementPct: 24,
    monthlyValues: [3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 12],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-006', name: 'Employee Training Completion', goalId: 'SG-006',
    targetValue: 100, currentValue: 100, unit: '%', owner: 'Shorouq Al Zeyoudi', ownerDept: 'Strategy',
    frequency: 'Monthly', trend: 'stable', achievementPct: 100,
    monthlyValues: [85, 88, 90, 92, 94, 95, 96, 97, 98, 99, 100, 100],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-007', name: 'Revenue Growth YOY', goalId: 'SG-008',
    targetValue: 25, currentValue: 12, unit: '%', owner: 'Bainah Al Yammahi', ownerDept: 'Management',
    frequency: 'Monthly', trend: 'down', achievementPct: 48,
    monthlyValues: [15, 16, 15, 14, 14, 13, 13, 12, 12, 11, 11, 12],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
  {
    id: 'SK-008', name: 'Oracle ERP Sync Accuracy', goalId: 'SG-007',
    targetValue: 100, currentValue: 98, unit: '%', owner: 'Mohammed Arshed', ownerDept: 'IT',
    frequency: 'Monthly', trend: 'stable', achievementPct: 98,
    monthlyValues: [92, 94, 95, 96, 96, 97, 97, 98, 98, 98, 98, 98],
    months: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
    year: 2026,
  },
];

export const STRATEGY_NOTIFICATIONS: StrategyNotification[] = [
  { id: 'SN-001', type: 'deadline', message: 'Goal "Achieve ISO 9001:2025" deadline approaching (Sep 30, 2025)', date: '2026-06-15', read: false, goalId: 'SG-002' },
  { id: 'SN-002', type: 'kpi', message: 'KPI "Digital Adoption Rate" is below target (45% vs 80%)', date: '2026-06-14', read: false, kpiId: 'SK-001' },
  { id: 'SN-003', type: 'approval', message: 'New initiative "Mountain Biking Trail Network" requires approval', date: '2026-06-13', read: false, goalId: 'SG-004' },
  { id: 'SN-004', type: 'deadline', message: 'Goal "Revenue Growth & Diversification" is on hold — review required', date: '2026-06-12', read: true, goalId: 'SG-008' },
  { id: 'SN-005', type: 'kpi', message: 'KPI "Revenue Growth YOY" declining for 3 consecutive months', date: '2026-06-10', read: true, kpiId: 'SK-007' },
  { id: 'SN-006', type: 'update', message: 'Goal "Digital Transformation" progress updated to 45%', date: '2026-06-15', read: false, goalId: 'SG-001' },
];

export const STRATEGY_AUDIT_LOGS: AuditLogEntry[] = [
  { id: 'AL-001', action: 'Goal Created', user: 'Shorouq Al Zeyoudi', date: '2026-06-15 09:30', details: 'Created goal: Develop Employee Capability & Leadership', module: 'Strategy' },
  { id: 'AL-002', action: 'KPI Updated', user: 'Shorouq Al Zeyoudi', date: '2026-06-14 14:15', details: 'Updated QMS Compliance Score from 68% to 72%', module: 'Strategy' },
  { id: 'AL-003', action: 'Initiative Created', user: 'Haitham Abdulkarim', date: '2026-06-13 11:00', details: 'Created initiative: Waste Management & Recycling Program', module: 'Strategy' },
  { id: 'AL-004', action: 'Goal Status Changed', user: 'Omar Zain Al-Din', date: '2026-06-12 16:45', details: 'Changed Revenue Growth goal status to On Hold', module: 'Strategy' },
  { id: 'AL-005', action: 'Goal Completed', user: 'Shorouq Al Zeyoudi', date: '2026-03-31 10:00', details: 'Marked Employee Training goal as Completed', module: 'Strategy' },
];

export const STRATEGY_DEPARTMENTS = [
  { id: 'strategy', name: 'Strategy & Innovation', head: 'Shorouq Al Zeyoudi', members: 3, color: '#005172' },
  { id: 'management', name: 'Management', head: 'Omar Zain Al-Din', members: 3, color: '#A85622' },
  { id: 'it', name: 'IT & System Admin', head: 'Mohammed Arshed', members: 2, color: '#4B471A' },
  { id: 'marketing', name: 'Marketing & Events', head: 'Ghayah Al Bulghouni', members: 6, color: '#6E6A28' },
  { id: 'projects', name: 'Project Management', head: 'Abdulrahman Al Awdah', members: 3, color: '#DC2626' },
  { id: 'finance', name: 'Finance & Accounts', head: 'Halima Al-Kindi', members: 3, color: '#1A6B4A' },
  { id: 'hr', name: 'Human Resources', head: 'Bainah Al Yammahi', members: 2, color: '#005172' },
  { id: 'training', name: 'Training Management', head: 'Shorouq Al Zeyoudi', members: 2, color: '#A85622' },
  { id: 'rangers', name: 'Ranger Operations', head: 'Bainah Al Yammahi', members: 5, color: '#4B471A' },
  { id: 'permits', name: 'Permit Management', head: 'Omar Zain Al-Din', members: 2, color: '#EA580C' },
  { id: 'assets', name: 'Asset Management', head: 'Omar Zain Al-Din', members: 2, color: '#0D9488' },
];

export const STRATEGY_USERS = [
  { id: 'SU-001', name: 'Shorouq Al Zeyoudi', role: 'Manager', dept: 'Strategy & Innovation', email: 'Shorouq@adventures.fujairah.ae', avatar: 'SZ', color: '#005172' },
  { id: 'SU-002', name: 'Haitham Abdulkarim', role: 'Analyst', dept: 'Strategy & Innovation', email: 'hitham@adventures.fujairah.ae', avatar: 'HA', color: '#006B97' },
  { id: 'SU-003', name: 'Omar Zain Al-Din', role: 'Executive Director', dept: 'Management', email: 'omar.zain@adventures.fujairah.ae', avatar: 'OZ', color: '#A85622' },
  { id: 'SU-004', name: 'Bainah Al Yammahi', role: 'Deputy Director', dept: 'Management', email: 'bainah@adventures.fujairah.ae', avatar: 'BH', color: '#7A3B15' },
  { id: 'SU-005', name: 'Mohammed Arshed', role: 'IT Manager', dept: 'IT & System Admin', email: 'arshed@adventures.fujairah.ae', avatar: 'MA', color: '#4B471A' },
  { id: 'SU-006', name: 'Abdulrahman Al Awdah', role: 'Projects Manager', dept: 'Project Management', email: 'abdelrahman@adventures.fujairah.ae', avatar: 'AA', color: '#DC2626' },
  { id: 'SU-007', name: 'Ghayah Al Bulghouni', role: 'Marketing Manager', dept: 'Marketing & Events', email: 'Ghayah@adventures.fujairah.ae', avatar: 'GM', color: '#6E6A28' },
  { id: 'SU-008', name: 'Halima Al-Kindi', role: 'Finance Manager', dept: 'Finance & Accounts', email: 'h.alkendi@adventures.fujairah.ae', avatar: 'HA', color: '#1A6B4A' },
];

export function calculateGoalProgress(goalId: string): number {
  const initiatives = STRATEGY_INITIATIVES.filter(i => i.goalId === goalId);
  if (initiatives.length === 0) return 0;
  return Math.round(initiatives.reduce((sum, i) => sum + i.progress, 0) / initiatives.length);
}
