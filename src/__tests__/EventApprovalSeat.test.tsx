import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AllEventsView from '@/components/modules/events/AllEventsView';
import { EventsContext } from '@/components/modules/events/shared';
import type { EventsCtx } from '@/components/modules/events/shared';

/*
 * Who may decide on an event. The Events department runs events; the Marketing
 * Manager signs them off. The screen must not offer a decision it cannot make,
 * and must never offer it to the person who submitted the event - the server
 * refuses both, so showing the button was only ever a promise it would break.
 */

vi.mock('@/lib/api-client', () => ({
  apiFetch: vi.fn(async () => ({ ok: true, json: async () => ({}) })),
  apiJson: vi.fn(async () => ({})),
}));

const SUBMITTER = 'Abdulbaset Mohammed Keilani';
const event = {
  id: 'EV1', eventNo: 'FAC-EVT-2026-00009', title: 'final test', type: 'Conference', category: 'Public',
  status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Marketing Review',
  startDate: '2026-11-28', endDate: '2026-11-28', venue: 'al hamri', budget: 0, dept: 'Events',
  eventManager: SUBMITTER, createdBy: SUBMITTER, owner: SUBMITTER, priority: 'Medium',
  expectedCapacity: 0, maxCapacity: 0, format: 'Physical', description: '', objectives: '',
  equipment: [], requiredPermits: [], softDeleted: 0,
};

const dataset = (rows: unknown[] = []) => ({ hydrated: true, rows, setRows: vi.fn(), pushRow: vi.fn(), mutateField: vi.fn() });

function contextFor(user: { username: string; name: string; role: string; dept: string }, canApproveEvent: boolean) {
  const isEventsAdmin = /events?/i.test(user.dept) || ['Super Admin', 'Manager'].includes(user.role);
  return {
    currentUser: user,
    isEventsAdmin,
    canApprove: isEventsAdmin,
    canApproveEvent,
    canDecideEvent: (submittedBy: string | undefined) =>
      canApproveEvent && submittedBy !== user.name && submittedBy !== user.username,
    canDecide: (submittedBy: string | undefined) =>
      isEventsAdmin && submittedBy !== user.name && submittedBy !== user.username,
    staff: [SUBMITTER],
    eventOptions: [{ id: event.id, title: event.title, status: event.status, startDate: event.startDate }],
    datasets: {
      events: dataset([event]), tasks: dataset(), milestones: dataset(), budgets: dataset(),
      expenses: dataset(), approvals: dataset(), requests: dataset(),
    },
    notifications: [],
    audit: vi.fn(), notify: vi.fn(), toast: vi.fn(), exportCsv: vi.fn(), goto: vi.fn(),
    openEvent: undefined, selectedEventId: undefined, gotoEvent: vi.fn(),
  } as unknown as EventsCtx;
}

function openEventPopup(ctx: EventsCtx) {
  render(<EventsContext.Provider value={ctx}><AllEventsView /></EventsContext.Provider>);
  fireEvent.click(screen.getByText('final test'));
}

afterEach(cleanup);

describe('the event approval seat', () => {
  it('offers no decision to the Events employee who created the event', () => {
    openEventPopup(contextFor({ username: 'a.alkeilani', name: SUBMITTER, role: 'Employee', dept: 'Events' }, false));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Return for revision' })).toBeNull();
    expect(screen.getByText(/Awaiting the Marketing Manager/)).toBeInTheDocument();
  });

  it('offers no decision to an Events manager either - membership is not the seat', () => {
    openEventPopup(contextFor({ username: 'm.events', name: 'Events Manager', role: 'Manager', dept: 'Events' }, false));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText(/Awaiting the Marketing Manager/)).toBeInTheDocument();
  });

  it('gives the decision to the Marketing Manager who did not submit it', () => {
    openEventPopup(contextFor({ username: 'ramy', name: 'Ramy Osama Mohammed', role: 'Manager', dept: 'Marketing' }, true));
    expect(screen.getByRole('button', { name: 'Approve' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Return for revision' })).toBeInTheDocument();
    expect(screen.queryByText(/Awaiting the Marketing Manager/)).toBeNull();
  });

  it('will not let an administrator approve the event they raised themselves', () => {
    openEventPopup(contextFor({ username: 'admin', name: SUBMITTER, role: 'Super Admin', dept: 'Management' }, true));
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.getByText(/You submitted this event/)).toBeInTheDocument();
  });

  it('does not offer Planning while the approval is still outstanding', () => {
    openEventPopup(contextFor({ username: 'a.alkeilani', name: SUBMITTER, role: 'Employee', dept: 'Events' }, false));
    expect(screen.queryByRole('button', { name: '→ Planning' })).toBeNull();
    expect(screen.getByRole('button', { name: '→ Cancelled' })).toBeInTheDocument();
  });
});
