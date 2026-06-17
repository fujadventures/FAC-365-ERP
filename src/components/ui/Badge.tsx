'use client';

const STATUS_MAP: Record<string, string> = {
  Active: 'badge-green',
  Completed: 'badge-blue',
  Pending: 'badge-gold',
  'Pending Approval': 'badge-gold',
  Draft: 'badge-gray',
  Approved: 'badge-green',
  'On Hold': 'badge-red',
  'In Progress': 'badge-blue',
  Planning: 'badge-purple',
  Expiring: 'badge-red',
  Overdue: 'badge-red',
  Synced: 'badge-green',
  'On Leave': 'badge-gold',
  Connected: 'badge-green',
  Warning: 'badge-gold',
  Resolved: 'badge-teal',
  Open: 'badge-red',
  'On Duty': 'badge-green',
  Seasonal: 'badge-gold',
  Citizen: 'badge-blue',
  Residence: 'badge-burnt',
  Cancelled: 'badge-gray',
  'Not Started': 'badge-gray',
  'Manager Approval': 'badge-gold',
};

export function Badge({ status }: { status: string }) {
  const cls = STATUS_MAP[status] || 'badge-gray';
  return <span className={`badge ${cls}`}>{status}</span>;
}

export function ConditionBadge({ condition }: { condition: string }) {
  const map: Record<string, string> = {
    Excellent: 'badge-green',
    Good: 'badge-blue',
    Fair: 'badge-gold',
    Poor: 'badge-red',
    Damaged: 'badge-red',
  };
  return <span className={`badge ${map[condition] || 'badge-gray'}`}>{condition || '—'}</span>;
}
