import type { StrategyGoal, StrategyInitiative, StrategyKPI, StrategyNotification, AuditLogEntry } from '@/types';

export const STRATEGY_GOALS: StrategyGoal[] = [];

export const STRATEGY_INITIATIVES: StrategyInitiative[] = [];

export const STRATEGY_KPIS: StrategyKPI[] = [];

export const STRATEGY_NOTIFICATIONS: StrategyNotification[] = [];

export const STRATEGY_AUDIT_LOGS: AuditLogEntry[] = [];

export const STRATEGY_DEPARTMENTS = [
  { id: 'strategy', name: 'Strategy & Innovation', head: 'Shorouq Al Zeyoudi', members: 3, color: '#005172' },
  { id: 'management', name: 'Management', head: 'Amr Zein', members: 3, color: '#A85622' },
  { id: 'it', name: 'IT & System Admin', head: 'Mohammed Arshed', members: 2, color: '#4B471A' },
  { id: 'marketing', name: 'Marketing & Events', head: 'Ramy Osama Mohammed', members: 6, color: '#6E6934' },
  { id: 'projects', name: 'Project Management', head: 'Abdulrahman Al Awdah', members: 3, color: '#CF3F34' },
  { id: 'finance', name: 'Finance & Accounts', head: 'Halima Al-Kindi', members: 3, color: '#1F6E43' },
  { id: 'hr', name: 'Human Resources', head: 'Bainah Al Yammahi', members: 2, color: '#005172' },
  { id: 'training', name: 'Training Management', head: 'Shorouq Al Zeyoudi', members: 2, color: '#A85622' },
  { id: 'rangers', name: 'Ranger Operations', head: 'Bainah Al Yammahi', members: 5, color: '#4B471A' },
  { id: 'permits', name: 'Permit Management', head: 'Amr Zein', members: 2, color: '#D27033' },
  { id: 'assets', name: 'Asset Management', head: 'Amr Zein', members: 2, color: '#3A89B3' },
];

export const STRATEGY_USERS = [
  { id: 'SU-001', name: 'Shorouq Al Zeyoudi', role: 'Manager', dept: 'Strategy & Innovation', email: 'Shorouq@adventures.fujairah.ae', avatar: 'SZ', color: '#005172' },
  { id: 'SU-002', name: 'Haitham Abdulkarim', role: 'Analyst', dept: 'Strategy & Innovation', email: 'hitham@adventures.fujairah.ae', avatar: 'HA', color: '#126B93' },
  { id: 'SU-003', name: 'Amr Zein', role: 'Executive Director', dept: 'Management', email: 'omar.zain@adventures.fujairah.ae', avatar: 'AZ', color: '#A85622' },
  { id: 'SU-004', name: 'Bainah Al Yammahi', role: 'Deputy Director', dept: 'Management', email: 'bainah@adventures.fujairah.ae', avatar: 'BH', color: '#7A3B13' },
  { id: 'SU-005', name: 'Mohammed Arshed', role: 'IT Manager', dept: 'IT & System Admin', email: 'arshed@adventures.fujairah.ae', avatar: 'MA', color: '#4B471A' },
  { id: 'SU-006', name: 'Abdulrahman Al Awdah', role: 'Projects Manager', dept: 'Project Management', email: 'abdelrahman@adventures.fujairah.ae', avatar: 'AA', color: '#CF3F34' },
  { id: 'SU-007', name: 'Ramy Osama Mohammed', role: 'Marketing Manager', dept: 'Marketing & Events', email: 'ramy@adventures.fujairah.ae', avatar: 'RO', color: '#6E6934' },
  { id: 'SU-008', name: 'Halima Al-Kindi', role: 'Finance Manager', dept: 'Finance & Accounts', email: 'h.alkendi@adventures.fujairah.ae', avatar: 'HA', color: '#1F6E43' },
];

export function calculateGoalProgress(goalId: string): number {
  const initiatives = STRATEGY_INITIATIVES.filter(i => i.goalId === goalId);
  if (initiatives.length === 0) return 0;
  return Math.round(initiatives.reduce((sum, i) => sum + i.progress, 0) / initiatives.length);
}
