import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useERP } from '@/context/ERPContext';
import { apiJson } from '@/lib/api-client';
import ApprovalsV2 from '@/components/modules/events/ApprovalsV2';
import { createMockERPContext } from './mocks/ERPContextMock';

/*
 * Who may decide on an event. The Events department runs events; the Marketing
 * Manager signs them off. The screen must not offer a decision it cannot make,
 * and must never offer it to the person who submitted the event - the server
 * refuses both, so showing the button was only ever a promise it would break.
 */

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));
vi.mock('@/hooks/useCoveringFor', () => ({ useCoveringFor: () => [] }));
vi.mock('@/components/proto-v2/ProtoV2', () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock('@/lib/api-client', () => ({ apiFetch: vi.fn(async () => ({ ok: true, json: async () => ({}) })), apiJson: vi.fn() }));

const SUBMITTER = 'Abdulbaset Mohammed Keilani';
const event = {
  id: 'EV1', eventNo: 'FAC-EVT-2026-00009', title: 'final test', type: 'Conference', status: 'Submitted for Approval', approvalStatus: 'Pending Review', approvalStage: 'Marketing Review',
  startDate: '2026-11-28', endDate: '2026-11-28', venue: 'al hamri', budget: 0, eventManager: SUBMITTER, createdBy: SUBMITTER, owner: SUBMITTER, softDeleted: 0,
};
const advance = { id: 'A1', eventId: 'EV1', ref: 'FAC-ECA-1', purpose: 'Petty cash', requester: 'a.alkeilani', amount: 500, status: 'Requested', date: '2026-11-01' };

async function open(user: { username: string; name: string; role: string; dept: string }, snapshot: Record<string, unknown>, title: string) {
  vi.mocked(useERP).mockReturnValue(createMockERPContext({ currentUser: user as never }));
  vi.mocked(apiJson).mockResolvedValue({ today: '2026-11-01', ...snapshot } as never);
  render(<ApprovalsV2 />);
  const others = await screen.findByRole('button', { name: /With others/ }).catch(() => null); // Shown only when another seat decides.
  if (others && !screen.queryByText(title)) fireEvent.click(others);
  fireEvent.click(await screen.findByText(title));
}
const events = { username: 'a.alkeilani', name: SUBMITTER, role: 'Employee', dept: 'Events' };
const ramy = { username: 'ramy', name: 'Ramy Osama Mohammed', role: 'Manager', dept: 'Marketing' };
const decision = (name: string) => screen.queryAllByRole('button', { name });

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('the event approval seat', () => {
  it.each([
    ['the Events employee who created the event', events],
    ['an Events manager either - membership is not the seat', { username: 'm.events', name: 'Events Manager', role: 'Manager', dept: 'Events' }],
    ['an administrator who raised the event themselves', { username: 'admin', name: SUBMITTER, role: 'Super Admin', dept: 'Management' }],
  ])('offers no decision to %s', async (_, user) => {
    await open(user, { events: [event] }, 'final test event');
    expect(decision('Approve')).toHaveLength(0);
    expect(decision('Reject')).toHaveLength(0);
    expect(screen.getAllByText(/Marketing Manager \(waiting\)/).length).toBeGreaterThan(0);
  });

  it('gives the decision to the Marketing Manager who did not submit it', async () => {
    await open(ramy, { events: [event] }, 'final test event');
    for (const name of ['Approve', 'Return', 'Reject']) expect(decision(name).length).toBeGreaterThan(0);
  });

  it('leaves the first check of a cash advance to a Finance Manager, not an administrator', async () => {
    const snapshot = { events: [{ ...event, approvalStatus: 'Approved', approvalStage: 'Approved', status: 'Planning' }], advances: [advance] };
    await open({ username: 'admin', name: 'Super Admin', role: 'Super Admin', dept: 'Management' }, snapshot, 'Cash advance · final test');
    expect(decision('Verify')).toHaveLength(0);
    cleanup();
    await open({ username: 'asma', name: 'Asma', role: 'Manager', dept: 'Finance' }, snapshot, 'Cash advance · final test');
    expect(decision('Verify').length).toBeGreaterThan(0);
  });
});
