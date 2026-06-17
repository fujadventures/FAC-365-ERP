import type { Ticket, Integration } from '@/types';

export const TICKETS: Ticket[] = [
  { id: 'TKT-001', title: 'ERP login issues for Rangers module', category: 'Access', priority: 'High', status: 'Open', assignee: 'Mohammed Arshed', created: '2025-06-10', updated: '2025-06-11' },
  { id: 'TKT-002', title: 'Printer offline in Admin Office', category: 'Hardware', priority: 'Medium', status: 'In Progress', assignee: 'Mohammed Arshed', created: '2025-06-09', updated: '2025-06-10' },
  { id: 'TKT-003', title: 'Email signature update request', category: 'Software', priority: 'Low', status: 'Resolved', assignee: 'Mohammed Arshed', created: '2025-06-05', updated: '2025-06-06' },
  { id: 'TKT-004', title: 'VPN connection drops for remote staff', category: 'Network', priority: 'High', status: 'Open', assignee: 'Mohammed Arshed', created: '2025-06-12', updated: '2025-06-12' },
  { id: 'TKT-005', title: 'New user account setup — HR request', category: 'Access', priority: 'Medium', status: 'In Progress', assignee: 'Mohammed Arshed', created: '2025-06-11', updated: '2025-06-12' },
  { id: 'TKT-006', title: 'Backup verification for server room', category: 'Infrastructure', priority: 'High', status: 'Open', assignee: 'Mohammed Arshed', created: '2025-06-08', updated: '2025-06-08' },
  { id: 'TKT-007', title: 'Monitor replacement in Marketing dept', category: 'Hardware', priority: 'Low', status: 'Open', assignee: 'Mohammed Arshed', created: '2025-06-13', updated: '2025-06-13' },
];

export const INTEGRATIONS: Integration[] = [
  { module: 'Finance & GL', status: 'Synced', lastSync: 'Today 09:14 AM', records: 4820, icon: '💰' },
  { module: 'HR & Payroll', status: 'Synced', lastSync: 'Today 09:14 AM', records: 248, icon: '👥' },
  { module: 'Assets & Inventory', status: 'Warning', lastSync: 'Yesterday 11:30 PM', records: 1340, icon: '🏷️' },
  { module: 'Projects & Tasks', status: 'Synced', lastSync: 'Today 09:14 AM', records: 628, icon: '🏗️' },
  { module: 'Permits & Revenue', status: 'Synced', lastSync: 'Today 09:14 AM', records: 312, icon: '🪪' },
  { module: 'Training & Courses', status: 'Synced', lastSync: 'Today 08:45 AM', records: 186, icon: '🎓' },
];
