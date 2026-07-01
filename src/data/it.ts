import type { Ticket, Integration } from '@/types';

export const TICKETS: Ticket[] = [];

export const INTEGRATIONS: Integration[] = [
  { module: 'Finance & GL', status: 'Synced', lastSync: 'Today 09:14 AM', records: 4820, icon: '💰' },
  { module: 'HR & Payroll', status: 'Synced', lastSync: 'Today 09:14 AM', records: 248, icon: '👥' },
  { module: 'Assets & Inventory', status: 'Warning', lastSync: 'Yesterday 11:30 PM', records: 1340, icon: '🏷️' },
  { module: 'Projects & Tasks', status: 'Synced', lastSync: 'Today 09:14 AM', records: 628, icon: '🏗️' },
  { module: 'Permits & Revenue', status: 'Synced', lastSync: 'Today 09:14 AM', records: 312, icon: '🪪' },
  { module: 'Training & Courses', status: 'Synced', lastSync: 'Today 08:45 AM', records: 186, icon: '🎓' },
];
