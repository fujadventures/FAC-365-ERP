import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import EventFinance, { EventOverviewFinanceCards } from '@/components/modules/EventFinance';
import { apiJson } from '@/lib/api-client';

vi.mock('@/lib/api-client', () => ({ apiJson: vi.fn(), apiFetch: vi.fn() }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('shows a pending budget to the Main Manager and blocks spending until it is released', async () => {
  const totals = { budget: 25000, actual: 0, committed: 0, available: 25000, reserved: 0, split: true,
    lpo: { allocated: 15000, consumed: 0, available: 15000 },
    advance: { allocated: 10000, consumed: 0, available: 10000 } };
  const event = { id: 'evt', title: 'Desert Safari Gala', coordinator: 'coordinator', date: '2026-12-01', status: 'Planning', totals };
  const detail = {
    ...event, finance: true, budgetOfficer: true, financeManager: true, mainManager: true,
    approved: true, coordinatorAccess: true, lpos: [], budgets: [], ledgers: [], eventAdvances: [],
    availableLpos: [{ key: 'lpo-1', number: 'LPO-1', supplier: 'Stage Ltd', amount: 4000, status: 'Issued', paymentStatus: 'Pending' }],
    allocation: { eventId: 'evt', budgetId: 'annual', amount: 2500000, lpoAllocation: 1500000,
      advanceAllocation: 1000000, status: 'Pending', remarks: 'Season peak', reviewedBy: '', reviewDate: '' },
  };
  const posts: Record<string, unknown>[] = [];
  vi.mocked(apiJson).mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true }; }
    if (url.includes('eventId=')) return detail;
    return { events: [event] };
  });
  render(<EventFinance />);
  const table = await screen.findByRole('table', { name: 'All events' });
  fireEvent.click(within(table).getByRole('button', { name: 'View details' }));
  expect(await screen.findByText(/awaiting Main Manager approval/)).toBeInTheDocument();
  expect(screen.getByText(/Finance remarks: Season peak/)).toBeInTheDocument();
  const link = screen.getByRole('button', { name: 'Link existing LPO' });
  expect(link).toBeDisabled();
  expect(link).toHaveAttribute('title', expect.stringContaining('release the event budget'));
  fireEvent.click(screen.getByRole('button', { name: 'Release budget' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Release event budget' }));
  await waitFor(() => expect(posts[posts.length - 1]).toMatchObject({ action: 'releaseAllocation', eventId: 'evt' }));
});

it('keeps the released budget in force and quotes why a revision was returned', async () => {
  const totals = { budget: 20000, actual: 0, committed: 0, available: 20000, reserved: 0, split: false,
    lpo: { allocated: 0, consumed: 0, available: 0 }, advance: { allocated: 0, consumed: 0, available: 0 } };
  const event = { id: 'evt', title: 'Fujairah Heritage Day', coordinator: 'coordinator', date: '2026-12-01', status: 'Planning', totals };
  const version = (revisionNo: number, status: string, extra: Record<string, unknown>) => ({
    id: 'v' + revisionNo, eventId: 'evt', revisionNo, budgetId: 'annual', amount: 2000000,
    lpoAllocation: 0, advanceAllocation: 0, status, remarks: '', reason: '', createdBy: 'asma',
    createdDate: '2026-11-01', reviewedBy: '', reviewDate: '', ...extra,
  });
  const detail = {
    ...event, finance: true, financeManager: true, mainManager: true, budgetOfficer: true,
    approved: true, coordinatorAccess: false, lpos: [], budgets: [], availableLpos: [], ledgers: [],
    eventAdvances: [], settlement: { closed: false, closedBy: '', closedDate: '', actualLpo: 0, actualCash: 0,
      totalActual: 0, outstandingCash: 0, openAdvances: 0, pendingBills: 0, unpaidLpos: 0, unpostedLpos: 0, blockers: [] },
    allocation: { eventId: 'evt', budgetId: 'annual', amount: 2000000, lpoAllocation: 0, advanceAllocation: 0,
      status: 'Approved', remarks: '', reviewedBy: 'omar', reviewDate: '', settlementStatus: 'Open', closedBy: '', closedDate: '' },
    history: [
      version(1, 'Approved', { reviewedBy: 'omar' }),
      version(2, 'Returned', { amount: 1800000, lpoAllocation: 800000, advanceAllocation: 1000000,
        remarks: 'Split the signage line', reason: 'Keep the total at AED 20,000', reviewedBy: 'omar' }),
    ],
  };
  vi.mocked(apiJson).mockImplementation(async (url: string) => {
    if (url.includes('eventId=')) return detail;
    return { events: [event] };
  });
  render(<EventFinance />);
  fireEvent.click(within(await screen.findByRole('table', { name: 'All events' }))
    .getByRole('button', { name: 'View details' }));
  expect(await screen.findByText(/released by the Main Manager \(omar\)\./)).toBeInTheDocument();
  expect(screen.getByText(/Revision 2 of AED 18,000\.00 \(LPO AED 8,000\.00 \/ advance AED 10,000\.00\) was returned: Keep the total at AED 20,000/)).toBeInTheDocument();
  expect(screen.getByRole('table', { name: 'Budget version history' })).toBeInTheDocument();
  expect(screen.queryByText(/Release budget/)).not.toBeInTheDocument();
});

const settlementEvent = (settlement: Record<string, unknown>, operationalStatus = 'Completed') => {
  const totals = { budget: 20000, actual: 2000, committed: 0, available: 18000, reserved: 0, split: true,
    lpo: { allocated: 15000, consumed: 0, available: 15000 },
    advance: { allocated: 5000, consumed: 2000, available: 3000 } };
  const event = { id: 'evt', title: 'Wadi Run', coordinator: 'coordinator', date: '2026-12-01', status: 'Planning', totals };
  const detail = {
    ...event, finance: true, financeManager: true, approved: true, coordinatorAccess: false,
    operationalStatus,
    lpos: [], budgets: [], availableLpos: [], ledgers: [], eventAdvances: [], history: [],
    allocation: { eventId: 'evt', budgetId: 'annual', amount: 2000000, lpoAllocation: 1500000,
      advanceAllocation: 500000, status: 'Approved', remarks: '', reviewedBy: 'omar', reviewDate: '',
      settlementStatus: 'Open', closedBy: '', closedDate: '' },
    settlement,
  };
  return { event, detail };
};

it('forces a reason for a rejection and shows it to everyone afterwards', async () => {
  const totals = { budget: 25000, actual: 0, committed: 0, available: 23000, reserved: 2000, split: true,
    lpo: { allocated: 15000, consumed: 0, available: 15000 },
    advance: { allocated: 10000, consumed: 2000, available: 8000 } };
  const event = { id: 'evt', title: 'Wadi Trail Day', coordinator: 'coordinator', date: '2026-12-01', status: 'Planning', totals };
  const row = (status: string, extra: Record<string, unknown> = {}) => ({
    id: 'adv-' + status, eventId: 'evt', requester: 'coordinator', purpose: 'Site water', amount: 200000,
    status, returned: 0, reason: '', decisionBy: '', decisionDate: '', approved: 0, outstanding: 0, receipts: [], mine: false, ...extra,
  });
  const detail = {
    ...event, finance: true, financeManager: true, mainManager: true, budgetOfficer: true,
    approved: true, coordinatorAccess: false, lpos: [], budgets: [], availableLpos: [], ledgers: [], history: [],
    allocation: { eventId: 'evt', budgetId: 'annual', amount: 2500000, lpoAllocation: 1500000, advanceAllocation: 1000000,
      status: 'Approved', remarks: '', reviewedBy: 'omar', reviewDate: '', settlementStatus: 'Open', closedBy: '', closedDate: '' },
    eventAdvances: [row('Verified'), row('Rejected', { reason: 'The receipt is illegible', decisionBy: 'asma' })],
  };
  const posts: Record<string, unknown>[] = [];
  vi.mocked(apiJson).mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true }; }
    if (url.includes('eventId=')) return detail;
    return { events: [event] };
  });
  render(<EventFinance />);
  fireEvent.click(within(await screen.findByRole('table', { name: 'All events' }))
    .getByRole('button', { name: 'View details' }));
  expect(await screen.findByText(/Reason: The receipt is illegible — asma/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reject' }));
  const reason = await screen.findByLabelText('Reason (shown to the requester)');
  expect(reason).toBeRequired();
  fireEvent.click(screen.getByRole('button', { name: 'Reject advance' }));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(posts).toHaveLength(0);
  fireEvent.change(reason, { target: { value: 'No valid quotation attached' } });
  fireEvent.click(screen.getByRole('button', { name: 'Reject advance' }));
  await waitFor(() => expect(posts[0]).toMatchObject({
    action: 'rejectAdvance', advanceId: 'adv-Verified', reason: 'No valid quotation attached',
  }));
});

it('keeps the close button disabled while settlement is outstanding', async () => {
  const { event, detail } = settlementEvent({ closed: false, closedBy: '', closedDate: '', actualLpo: 0,
    actualCash: 2000, totalActual: 2000, outstandingCash: 500, openAdvances: 1, pendingBills: 0,
    unpaidLpos: 0, unpostedLpos: 0, blockers: ['1 cash advance(s) are not settled'] });
  vi.mocked(apiJson).mockImplementation(async (url: string) => {
    if (url.includes('eventId=')) return detail;
    return { events: [event] };
  });
  render(<EventFinance />);
  fireEvent.click(within(await screen.findByRole('table', { name: 'All events' }))
    .getByRole('button', { name: 'View details' }));
  const table = await screen.findByRole('table', { name: 'Settlement verification' });
  expect(within(table).getAllByText(/2,000\.00/)).toHaveLength(2);
  expect(within(table).getByText(/500\.00/)).toBeInTheDocument();
  expect(screen.getByText(/Outstanding: 1 cash advance\(s\) are not settled/)).toBeInTheDocument();
  const close = screen.getByRole('button', { name: 'Close financially' });
  expect(close).toBeDisabled();
  expect(close).toHaveAttribute('title', '1 cash advance(s) are not settled');
});

it('will not close the money while the event is still being run', async () => {
  const { event, detail } = settlementEvent({ closed: false, closedBy: '', closedDate: '', actualLpo: 10000,
    actualCash: 2000, totalActual: 12000, outstandingCash: 0, openAdvances: 0, pendingBills: 0,
    unpaidLpos: 0, unpostedLpos: 0, blockers: [] }, '');
  vi.mocked(apiJson).mockImplementation(async (url: string) => {
    if (url.includes('eventId=')) return detail;
    return { events: [event] };
  });
  render(<EventFinance />);
  fireEvent.click(within(await screen.findByRole('table', { name: 'All events' }))
    .getByRole('button', { name: 'View details' }));
  const close = await screen.findByRole('button', { name: 'Close financially' });
  expect(close).toBeDisabled();
  expect(close).toHaveAttribute('title', 'Mark the event operationally complete first.');
});

it('lets Finance close an event once every settlement requirement is resolved', async () => {
  const { event, detail } = settlementEvent({ closed: false, closedBy: '', closedDate: '', actualLpo: 10000,
    actualCash: 2000, totalActual: 12000, outstandingCash: 0, openAdvances: 0, pendingBills: 0,
    unpaidLpos: 0, unpostedLpos: 0, blockers: [] });
  const posts: Record<string, unknown>[] = [];
  vi.mocked(apiJson).mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true }; }
    if (url.includes('eventId=')) return detail;
    return { events: [event] };
  });
  render(<EventFinance />);
  fireEvent.click(within(await screen.findByRole('table', { name: 'All events' }))
    .getByRole('button', { name: 'View details' }));
  const close = await screen.findByRole('button', { name: 'Close financially' });
  expect(close).toBeEnabled();
  expect(screen.getByText(/All settlement requirements are resolved/)).toBeInTheDocument();
  fireEvent.click(close);
  fireEvent.click(await screen.findByRole('button', { name: 'Close event financially' }));
  await waitFor(() => expect(posts[posts.length - 1]).toMatchObject({ action: 'closeEvent', eventId: 'evt' }));
});

it('shows the four shared totals in Finance and the organizing request', async () => {
  const totals = { budget: 25000, actual: 1600, committed: 13500, available: 9900, reserved: 0, split: true,
    lpo: { allocated: 15000, consumed: 13500, available: 1500 },
    advance: { allocated: 10000, consumed: 1600, available: 8400 } };
  const event = { id: 'evt', title: 'Adventure Connect', coordinator: 'Coordinator', date: '2026-12-01', status: 'Planning', totals };
  vi.mocked(apiJson).mockImplementation(async url => {
    if (url.includes('requestId=')) return { totals, converted: true };
    if (url.includes('eventId=')) return {
      ...event, finance: true, approved: true, coordinatorAccess: false,
      lpos: [], budgets: [], availableLpos: [], ledgers: [], eventAdvances: [],
    };
    return { events: [event] };
  });
  render(<><EventFinance /><section aria-label="Organizing request"><EventOverviewFinanceCards requestId="request-1" /></section></>);
  const table = await screen.findByRole('table', { name: 'All events' });
  expect(within(table).getByText('Adventure Connect')).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: 'View details' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Adventure Connect' })).toBeInTheDocument();
  for (const label of ['Total Budget', 'Actual Spent', 'LPO Committed', 'Available Balance']) {
    expect(screen.getAllByText(label)).toHaveLength(2);
  }
  expect(within(screen.getByRole('region', { name: 'Organizing request' })).getByText(/9,900\.00/)).toBeInTheDocument();
  const buckets = within(screen.getByRole('region', { name: 'Organizing request' })).getByRole('group', { name: 'Category allocations' });
  expect(within(buckets).getByText(/1,500\.00 available/)).toBeInTheDocument();
  expect(within(buckets).getByText(/8,400\.00 available/)).toBeInTheDocument();
});

