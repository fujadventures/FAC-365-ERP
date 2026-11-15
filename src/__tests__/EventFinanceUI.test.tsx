import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import EventFinance, { EventFinanceDetail, EventOverviewFinanceCards } from '@/components/modules/EventFinance';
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
    approved: true, coordinatorAccess: true, lpos: [], lpoRequests: [], budgets: [], ledgers: [], eventAdvances: [],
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
    approved: true, coordinatorAccess: false, lpos: [], lpoRequests: [], budgets: [], availableLpos: [], ledgers: [],
    eventAdvances: [], settlement: { closed: false, closedBy: '', closedDate: '', actualLpo: 0, actualCash: 0,
      totalActual: 0, outstandingCash: 0, openAdvances: 0, pendingBills: 0, unpaidLpos: 0, unpostedLpos: 0,
      supplierPayments: 0, cashDisbursed: 0, paymentsMade: 0, utilisation: 0, variance: 20000, overdueAdvances: 0, blockers: [] },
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
    lpos: [], lpoRequests: [], budgets: [], availableLpos: [], ledgers: [], eventAdvances: [], history: [],
    allocation: { eventId: 'evt', budgetId: 'annual', amount: 2000000, lpoAllocation: 1500000,
      advanceAllocation: 500000, status: 'Approved', remarks: '', reviewedBy: 'omar', reviewDate: '',
      settlementStatus: 'Open', closedBy: '', closedDate: '' },
    /* The server always answers these; the fixtures state them explicitly so
       a missing field is a real defect, not a silent default. */
    settlement: { supplierPayments: 0, cashDisbursed: 0, paymentsMade: 0, utilisation: 10, variance: 18000,
      overdueAdvances: 0, ...settlement },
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
    approved: true, coordinatorAccess: false, lpos: [], lpoRequests: [], budgets: [], availableLpos: [], ledgers: [], history: [],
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
      lpos: [], lpoRequests: [], budgets: [], availableLpos: [], ledgers: [], eventAdvances: [],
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


/* The event team works inside the event, not in Finance. Both halves of a
   purchase - asking for the LPO and filing its supplier invoice - have to be
   clickable there, and the panel used to be hidden whenever the screen was
   opened from the event itself. */
const purchaseDetail = (extra: Record<string, unknown> = {}) => {
  const totals = { budget: 25000, actual: 0, committed: 10000, available: 15000, reserved: 0, split: true,
    lpo: { allocated: 15000, consumed: 10000, available: 5000 },
    advance: { allocated: 10000, consumed: 0, available: 10000 } };
  const bill = { id: 'bill-1', invoiceNo: 'STG-101', description: 'Stage invoice', amount: 600000,
    status: 'Submitted', fileName: 'stage.pdf', uploadedBy: 'coordinator', lpoKey: 'lpo-1',
    supplier: 'Stage Ltd', supplierTrn: '123456789012345', invoiceDate: '2026-11-10', vat: 500 };
  const order = { key: 'lpo-1', number: 'LPO-1', supplier: 'Stage Ltd', amount: 10000, committed: 10000,
    actual: 0, status: 'Issued', paymentStatus: 'Pending', bills: [bill] };
  const request = { id: 'pr-1', prNo: 'FAC-EPR-2026-00001', description: 'Sound and lighting package',
    category: 'Production', estimatedCost: 4000, requestedBy: 'coordinator', requestedDate: '2026-11-14', status: 'Submitted' };
  return {
    id: 'evt', title: 'Desert Safari Gala', coordinator: 'coordinator', date: '2026-12-01', status: 'Planning', totals,
    finance: true, budgetOfficer: true, financeManager: true, mainManager: false, approved: true, coordinatorAccess: true,
    allocation: { eventId: 'evt', budgetId: 'annual', amount: 2500000, lpoAllocation: 1500000, advanceAllocation: 1000000,
      status: 'Approved', remarks: '', reviewedBy: 'omar', reviewDate: '2026-11-10' },
    lpos: [order], lpoRequests: [request], eventAdvances: [], budgets: [], ledgers: [], lpoThreshold: 1000,
    availableLpos: [{ key: 'lpo-2', number: 'LPO-2', supplier: 'Catering Ltd', amount: 3500, committed: 3500,
      actual: 0, status: 'Issued', paymentStatus: 'Pending', bills: [] }],
    settlement: { closed: false, closedBy: '', closedDate: '', actualLpo: 6000, actualCash: 0, totalActual: 6000,
      outstandingCash: 0, openAdvances: 0, pendingBills: 1, unpaidLpos: 1, unpostedLpos: 1,
      supplierPayments: 0, cashDisbursed: 0, paymentsMade: 0, utilisation: 53.3, variance: 15000, overdueAdvances: 0, blockers: [] },
    history: [], ...extra,
  };
};

it('asks for an LPO and files its invoice from inside the event', async () => {
  const detail = purchaseDetail();
  const posts: Record<string, unknown>[] = [];
  vi.mocked(apiJson).mockImplementation(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return { ok: true }; }
    if (url.includes('eventId=')) return detail;
    return { events: [detail] };
  });
  render(<EventFinance />);
  fireEvent.click(within(await screen.findByRole('table', { name: 'All events' }))
    .getByRole('button', { name: 'View details' }));

  const purchase = await screen.findByRole('button', { name: 'Request LPO' });
  expect(purchase).toBeEnabled();
  fireEvent.click(purchase);
  fireEvent.change(await screen.findByLabelText(/What is being purchased/), { target: { value: 'extra rigging' } });
  fireEvent.change(screen.getByLabelText(/^Supplier$/), { target: { value: 'Fujairah Stage Trading' } });
  fireEvent.change(screen.getByLabelText('Total (AED, including VAT)'), { target: { value: '4000' } });
  fireEvent.change(screen.getByLabelText('of which VAT (AED)'), { target: { value: '500' } });
  fireEvent.change(screen.getByLabelText('Expense category'), { target: { value: 'Production' } });
  // The panel trigger and the dialog submit share their label; the dialog is
  // the one that posts.
  fireEvent.click(screen.getAllByRole('button', { name: 'Request LPO' }).at(-1)!);
  // The total is the gross figure and the VAT is a part of it.
  await waitFor(() => expect(posts[posts.length - 1]).toMatchObject({ action: 'requestLpo', amount: '4000', vat: '500' }));

  expect(await screen.findByRole('table', { name: 'Purchase requests awaiting an LPO' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Attach LPO' }));
  fireEvent.change(await screen.findByLabelText(/^LPO$/), { target: { value: 'lpo-2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Attach the LPO raised for this request' }));
  await waitFor(() => expect(posts[posts.length - 1]).toMatchObject({ action: 'attachLpo', prId: 'pr-1', lpoKey: 'lpo-2' }));

  fireEvent.click(screen.getByRole('button', { name: 'Upload invoice' }));
  /* One invoice form for both buckets: the supplier paper is the same
     document whether it proves a purchase or cash. */
  for (const label of ['Supplier invoice number', 'Supplier TRN (15 digits)', 'Invoice date',
    'of which VAT (AED)', 'Expense category']) {
    expect(await screen.findByText(label)).toBeInTheDocument();
  }
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  const invoices = await screen.findByRole('table', { name: 'Invoices for LPO-1' });
  expect(within(invoices).getByText('STG-101')).toBeInTheDocument();
  expect(within(invoices).getByRole('button', { name: 'Verify invoice' })).toBeInTheDocument();
});

it('keeps the purchase panels on the event\u2019s own Finance tab', async () => {
  const detail = purchaseDetail();
  vi.mocked(apiJson).mockImplementation(async (url: string) => (url.includes('eventId=') ? detail : { events: [detail] }));
  render(<EventFinanceDetail eventId="evt" embedded />);
  expect(await screen.findByRole('table', { name: 'Event LPOs' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Request LPO' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Upload invoice' })).toBeInTheDocument();
});

/* Finance works a queue, not a scroll: what is waiting for a budget, what is
   waiting for the General Manager, what is waiting to be closed. */
it('files the events into the queues Finance works', async () => {
  const totals = { budget: 0, actual: 0, committed: 0, available: 0, reserved: 0, split: false,
    lpo: { allocated: 0, consumed: 0, available: 0 }, advance: { allocated: 0, consumed: 0, available: 0 } };
  const events = [
    { id: 'a', title: 'Needs a budget', coordinator: 'coordinator', date: '2026-12-01', status: 'Submitted for Approval',
      totals, approvalStage: 'Finance Review', approvalStatus: 'Pending Review', allocationStatus: '', closed: false },
    { id: 'b', title: 'Needs release', coordinator: 'coordinator', date: '2026-12-02', status: 'Planning',
      totals, allocationStatus: 'Pending', closed: false },
    { id: 'c', title: 'Running', coordinator: 'coordinator', date: '2026-12-03', status: 'Planning',
      totals, allocationStatus: 'Approved', closed: false },
    { id: 'd', title: 'Done, not closed', coordinator: 'coordinator', date: '2026-12-04', status: 'Post-Event Review',
      totals, allocationStatus: 'Approved', operationalStatus: 'Completed', closed: false },
    { id: 'e', title: 'Shut', coordinator: 'coordinator', date: '2026-12-05', status: 'Completed',
      totals, allocationStatus: 'Approved', operationalStatus: 'Completed', closed: true },
  ];
  vi.mocked(apiJson).mockImplementation(async (url: string) => ({ events } as never));
  render(<EventFinance />);
  const group = await screen.findByRole('group', { name: 'Event finance queues' });
  expect(within(group).getByText('Awaiting Finance review (1)')).toBeInTheDocument();
  expect(within(group).getByText('Awaiting budget release (1)')).toBeInTheDocument();
  expect(within(group).getByText('Approved budgets (2)')).toBeInTheDocument();
  expect(within(group).getByText('Awaiting financial closure (1)')).toBeInTheDocument();
  expect(within(group).getByText('Closed (1)')).toBeInTheDocument();

  fireEvent.click(within(group).getByRole('button', { name: 'Awaiting financial closure (1)' }));
  expect(await screen.findByText('Done, not closed')).toBeInTheDocument();
  expect(screen.queryByText('Shut')).toBeNull();
  expect(within(screen.getByRole('table', { name: 'All events' })).getAllByRole('row')).toHaveLength(2);
});
