/*
 * My Work — personal IT workload for the signed-in user.
 * Shows tickets assigned to / raised by the user, pending approvals,
 * upcoming deadlines and overdue items. All data is real; empty states
 * are shown honestly when there is nothing assigned.
 */
'use client';
import React, { useMemo, useState } from 'react';
import { useIt, ITBadge as B, ITStatCard, ITSectionHeader, ITCard, ITDataTable, ITStatusPill, ITAlert } from './shared';
import { requestActions } from '@/lib/it-workflow';
import type { ITTicket, ITRequest } from './shared';

export default function MyWorkView(): React.ReactElement {
  const it = useIt();
  const tickets = it.datasets.tickets.rows as ITTicket[];
  const requests = it.datasets.requests.rows as ITRequest[];
  const changes = it.datasets.changes.rows;
  const me = it.currentUser?.name || '';
  const myUsername = it.currentUser?.username || '';

  const assignedTickets = useMemo(() => tickets.filter(t => !!me && t.assignee === me), [tickets, me]);
  const raisedTickets = useMemo(() => tickets.filter(t => t.requester === me || t.createdBy === myUsername), [tickets, me, myUsername]);
  const openTickets = useMemo(() => assignedTickets.filter(t => !['Closed', 'Cancelled', 'Resolved'].includes(t.status)), [assignedTickets]);
  const overdueTickets = useMemo(() => openTickets.filter(t => t.dueDate && new Date(t.dueDate).getTime() < Date.now()), [openTickets]);
  const myRequests = useMemo(() => requests.filter(r => r.requester === me || r.createdBy === myUsername), [requests, me, myUsername]);
  const pendingMyRequests = useMemo(() => myRequests.filter(r => ['Submitted', 'Under Review', 'Pending Approval'].includes(r.status)), [myRequests]);
  const actor = it.currentUser;
  const pendingApprovals = actor ? requests.filter(r => requestActions(actor, { ...r }).some(action => action.endsWith('approval'))) : [];
  const openChanges = useMemo(() => changes.filter((c: any) => c.owner === me && !['Completed', 'Closed', 'Cancelled'].includes(c.status)), [changes, me]);

  const stats = [
    { label: 'Tickets assigned to you', value: assignedTickets.length, trend: openTickets.length + ' open', color: '#005172' },
    { label: 'Tickets raised by you', value: raisedTickets.length, trend: openTickets.length + ' open', color: '#2563EB' },
    { label: 'Overdue tickets', value: overdueTickets.length, trend: overdueTickets.length ? 'action needed' : 'up to date', color: overdueTickets.length ? '#A32A22' : '#1F6E43' },
    { label: 'Your requests pending', value: pendingMyRequests.length, trend: pendingApprovals.length + ' awaiting your approval', color: pendingMyRequests.length ? '#7E5200' : '#1F6E43' },
    { label: 'Open change requests', value: openChanges.length, trend: openChanges.length ? 'in flight' : 'none', color: '#0A3E56' },
  ];

  return (
    <div>
      <ITSectionHeader title="My Work" subtitle="Your tickets, requests, approvals and upcoming deadlines." />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 10, marginBottom: 14 }}>
        {stats.map((s, i) => <ITStatCard key={i} label={s.label} value={s.value} trend={s.trend} color={s.color} />)}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
        <ITCard title="Assigned tickets" action={<ITStatusPill status={openTickets.length ? 'Open' : 'None'} />}>
          {openTickets.length === 0 ? (
            <ITAlert type="success" message="No tickets currently assigned to you." />
          ) : (
            <ITDataTable
              columns={[
                { key: 'id', label: 'Ticket', width: '90', render: value => <a href={'/it/tickets?record=' + encodeURIComponent(String(value))}>{String(value)}</a> },
                { key: 'title', label: 'Title' },
                { key: 'status', label: 'Status', render: (v: any) => <ITStatusPill status={v} /> },
                { key: 'priority', label: 'Priority', render: (v: any) => <ITStatusPill status={v} colorOverride={v === 'Critical' ? '#A32A22' : v === 'High' ? '#C46A35' : '#005172'} /> },
                { key: 'dueDate', label: 'Due' },
              ]}
              rows={openTickets.slice(0, 8).map(t => ({ ...t, dueDate: t.dueDate || '—' }))}
            />
          )}
        </ITCard>

        <ITCard title="Your requests" action={<ITStatusPill status={pendingMyRequests.length ? 'Pending' : 'None'} />}>
          {pendingMyRequests.length === 0 ? (
            <ITAlert type="info" message="No requests awaiting a decision." />
          ) : (
            <ITDataTable
              columns={[
                { key: 'requestNo', label: 'Request', width: '100', render: (value, row) => <a href={'/it/requests?record=' + encodeURIComponent(String(row.id))}>{String(value)}</a> },
                { key: 'requiredItem', label: 'Item / Type' },
                { key: 'status', label: 'Status', render: (v: any) => <ITStatusPill status={v} /> },
                { key: 'requiredDate', label: 'Required' },
              ]}
              rows={pendingMyRequests.slice(0, 8).map(r => ({ ...r, requiredDate: r.requiredDate || '—' }))}
            />
          )}
        </ITCard>
      </div>

      {pendingApprovals.length > 0 && (
        <ITCard title="Approvals awaiting your decision">
          <ITAlert type="warning" message={`You have ${pendingApprovals.length} request(s) pending your approval.`} />
          <ITDataTable
            columns={[
              { key: 'requestNo', label: 'Request', width: '100', render: (value, row) => <a href={'/it/requests?record=' + encodeURIComponent(String(row.id))}>{String(value)}</a> },
              { key: 'requester', label: 'Requester' },
              { key: 'requiredItem', label: 'Item' },
              { key: 'status', label: 'Status', render: (v: any) => <ITStatusPill status={v} /> },
            ]}
            rows={pendingApprovals.slice(0, 8) as unknown as Record<string, unknown>[]}
          />
        </ITCard>
      )}

      <div style={{ marginTop: 12 }}>
        <ITSectionHeader title="Quick actions" subtitle="Common tasks from your workspace." />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn-primary btn-sm" style={{ fontSize: 12, padding: '7px 14px' }} onClick={() => it.goto('tickets')}>View Service Desk</button>
          <a className="btn-secondary btn-sm" style={{ fontSize: 12, padding: '7px 14px' }} href="/it/requests?tab=queue">View Request Queue</a>
          <button className="btn-outline btn-sm" style={{ fontSize: 12, padding: '7px 14px' }} onClick={() => it.goto('calendar')}>View IT Calendar</button>
        </div>
      </div>
    </div>
  );
}
