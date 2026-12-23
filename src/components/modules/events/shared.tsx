/* What Event Finance (one event's LPOs, cash advances and bills) and its reports share. */
'use client';

import type React from 'react';
import { DashboardPanel } from '@/components/ui/DashboardPrimitives';

export { formatMoney } from '@/data/events';

/**
 * The procedure's names for the life of a cash advance. The stored status is
 * untouched - reports, history and the settlement rules read it - this only
 * tells a person where the money is right now.
 */
export function advanceStageName(advance: { status: string; outstanding?: number; approved?: number; overdue?: boolean }): string {
  if (advance.overdue) return 'Overdue';
  if (advance.status === 'Requested') return 'Pending Finance Review';
  if (advance.status === 'Verified') return 'Pending Additional Approval';
  if (advance.status === 'Approved') return 'Ready for Collection';
  if (advance.status === 'Issued') {
    if (!advance.approved) return 'Disbursed';
    return advance.outstanding ? 'Partially settled' : 'Pending settlement verification';
  }
  return advance.status;
}

/**
 * The name the company's own workflow uses for where an event stands. Nothing
 * is renamed in the database - status, approvalStatus and approvalStage keep
 * their stored values, because reports, filters and history read them - this
 * only says the same thing the way the procedure says it.
 */
export function eventStageName(event: { status?: string; approvalStatus?: string; approvalStage?: string; operationalStatus?: string },
  money: { allocationStatus?: string; closed?: boolean } = {}): string {
  if (money.closed) return 'Closed';
  if (event.approvalStatus === 'Rejected') return 'Rejected';
  if (event.approvalStatus === 'Returned for Revision') return 'Returned to Events Department';
  if (money.allocationStatus === 'Pending') return 'Pending GM Approval';
  if (event.approvalStage === 'Finance Review') return 'Pending Finance Review';
  if (event.approvalStatus === 'Pending Review') return 'Pending Marketing Approval';
  if (event.operationalStatus === 'Completed' && money.allocationStatus === 'Approved') {
    return 'Event completed - pending financial reconciliation';
  }
  if (event.approvalStatus === 'Approved') return 'Approved';
  return event.status || 'Draft';
}

const BADGE_MAP: Record<string, string> = {
  Approved: 'badge-green', Completed: 'badge-green', Confirmed: 'badge-green', Active: 'badge-green',
  Paid: 'badge-green', 'Objectives Met': 'badge-green', Available: 'badge-green', 'On Track': 'badge-green',
  Registered: 'badge-blue', Planning: 'badge-blue', 'In Progress': 'badge-blue', 'Registration Open': 'badge-blue',
  'Ready for Execution': 'badge-blue', 'In Use': 'badge-blue', Allocated: 'badge-blue', Issued: 'badge-blue',
  Verified: 'badge-blue',
  Pending: 'badge-gold', 'Pending Review': 'badge-gold', Submitted: 'badge-gold', Requested: 'badge-gold',
  'Pending Approval': 'badge-gold', Warning: 'badge-gold', 'Proposal in Preparation': 'badge-gold',
  Draft: 'badge-gray', Closed: 'badge-gray', Cancelled: 'badge-gray', Inactive: 'badge-gray',
  Prospect: 'badge-gray', Waitlisted: 'badge-gray', 'No Show': 'badge-gray', Expired: 'badge-gray',
  Rejected: 'badge-red', Critical: 'badge-red', Overdue: 'badge-red', Blacklisted: 'badge-red',
  Breached: 'badge-red', High: 'badge-gold', Medium: 'badge-blue', Low: 'badge-green',
  Mitigated: 'badge-green', Open: 'badge-gold', Renewed: 'badge-green', Negotiation: 'badge-gold',
  Agreement: 'badge-green', Delivery: 'badge-blue', 'Returned for Revision': 'badge-gold',
};

export function EvBadge({ s, color }: { s: string; color?: string }) {
  return <span className={`badge ${color || BADGE_MAP[s] || 'badge-gray'}`} style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{s}</span>;
}

export const thStyle: React.CSSProperties = {
  padding: '8px 10px', fontWeight: 600, fontSize: 12, textAlign: 'left',
  color: 'var(--text-sub)', textTransform: 'uppercase', letterSpacing: '0.04em', whiteSpace: 'nowrap',
};
export const tdStyle: React.CSSProperties = { padding: '8px 10px', fontSize: 12 };

export function Modal({ title, onClose, children, footer, width = 620 }: {
  title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; width?: number;
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: width, width: '94vw', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
          <button className="btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
        {footer && <div className="form-actions" style={{ marginTop: 14 }}>{footer}</div>}
      </div>
    </div>
  );
}

export function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <DashboardPanel className="card" style={{ padding: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
        <strong style={{ fontSize: 12 }}>{title}</strong>
        {typeof action === 'string' ? <span style={{ fontSize: 12, color: 'var(--text-sub)' }}>{action}</span> : action}
      </div>
      {children}
    </DashboardPanel>
  );
}

export function EmptyRow({ colSpan, msg = 'No records yet.' }: { colSpan: number; msg?: string }) {
  return <tr><td colSpan={colSpan} style={{ padding: 18, textAlign: 'center', fontSize: 12, color: 'var(--text-sub)' }}>{msg}</td></tr>;
}
