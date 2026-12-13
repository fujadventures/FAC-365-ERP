'use client';
import { Bell, Check, Inbox, Send } from 'lucide-react';
import type { ModuleId } from '@/types';

interface Props {
  canApprove: boolean;
  canMyTasks: boolean;
  approvals: number | null;
  unread: number;
  onOpen: (id: ModuleId) => void;
  onAlerts: () => void;
}

function Badge({ n }: { n: number | null }) {
  return n && n > 0 ? <span className="sand-badge" aria-hidden="true">{n > 99 ? '99+' : n}</span> : null;
}

/** Approvals / Tasks / Alerts. A tile only ever opens a module the user may open. */
export function SidebarTiles({ canApprove, canMyTasks, approvals, unread, onOpen, onAlerts }: Props) {
  const approvalsLabel = canApprove
    ? (approvals && approvals > 0 ? `Approvals, ${approvals} waiting` : 'Approvals')
    : 'Requests';
  return (
    <div className="sand-tiles">
      <button type="button" className="sand-tile" aria-label={approvalsLabel} title={canApprove ? 'Approvals' : 'Requests'}
        onClick={() => onOpen(canApprove ? 'approvals-inbox' : 'requests')}>
        {canApprove ? <Inbox size={18} aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
        <span>{canApprove ? 'Approvals' : 'Requests'}</span>
        {canApprove && <Badge n={approvals} />}
      </button>
      <button type="button" className="sand-tile" aria-label="Tasks" title="Tasks"
        onClick={() => onOpen(canMyTasks ? 'projects-mytasks' : 'planner')}>
        <Check size={18} aria-hidden="true" />
        <span>Tasks</span>
      </button>
      <button type="button" className="sand-tile" aria-label={unread > 0 ? `Alerts, ${unread} unread` : 'Alerts'} title="Alerts"
        onClick={onAlerts}>
        <Bell size={18} aria-hidden="true" />
        <span>Alerts</span>
        <Badge n={unread} />
      </button>
    </div>
  );
}
