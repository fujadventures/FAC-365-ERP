import { advanceStageName, eventStageName, formatMoney } from './shared';

/*
 * The financial reports the procedure names. They read the same Finance
 * snapshot the desk works from - never a second calculation - so a number in a
 * report is the number Finance is acting on.
 */
export interface FinanceEvent {
  id: string; title: string; coordinator: string; date: string; status: string;
  approvalStatus?: string; approvalStage?: string; operationalStatus?: string;
  allocationStatus?: string; closed?: boolean;
  totals: { budget: number; actual: number; committed: number; reserved: number; available: number };
  settlement?: { utilisation: number; variance: number; paymentsMade: number; outstandingLiability: number;
    blockers: string[]; closed: boolean; overdueAdvances: number };
  reports?: {
    lpos: { event: string; number: string; supplier: string; amount: number; status: string; payment: string;
      invoiced: number; outstanding: number; voided: boolean }[];
    advances: { event: string; ref: string; purpose: string; requester: string; amount: number; approved: number;
      returned: number; outstanding: number; due: string; status: string; overdue: boolean }[];
    bills: { event: string; link: string; ref: string; invoiceNo: string; supplier: string; date: string;
      amount: number; vat: number; status: string; by: string; verifiedBy: string }[];
  };
}

export const FIN_REPORTS = [
  { id: 'pending', label: 'Pending event approvals' },
  { id: 'budget', label: 'Event budget' },
  { id: 'lpo', label: 'Event LPO' },
  { id: 'advance', label: 'Event cash advance' },
  { id: 'outstanding', label: 'Outstanding cash advances' },
  { id: 'invoice', label: 'Event invoice' },
  { id: 'reconciliation', label: 'Event financial reconciliation' },
  { id: 'closure', label: 'Events awaiting closure' },
  { id: 'supplier', label: 'Supplier payments by event' },
  { id: 'executive', label: 'GM executive summary' },
] as const;

const flat = (events: FinanceEvent[], pick: (event: FinanceEvent) => string[][]) =>
  events.flatMap(pick);

export function financeReport(id: string, events: FinanceEvent[]): { columns: string[]; rows: string[][]; note: string } {
  const money = formatMoney;
  const stage = (event: FinanceEvent) => eventStageName(event, { allocationStatus: event.allocationStatus, closed: event.closed });
  const tables = {
    pending: {
      columns: ['Event', 'Reference', 'Stage', 'Coordinator', 'Date'],
      rows: events.filter(event => event.approvalStatus === 'Pending Review')
        .map(event => [event.title, event.id, stage(event), event.coordinator || '—', event.date || '—']),
      note: 'No event is awaiting an approval decision.',
    },
    budget: {
      columns: ['Event', 'Stage', 'Approved budget', 'Committed', 'Actual', 'Reserved', 'Available', 'Utilisation', 'Variance'],
      rows: events.filter(event => !!event.allocationStatus)
        .map(event => [event.title, stage(event), money(event.totals.budget), money(event.totals.committed),
          money(event.totals.actual), money(event.totals.reserved), money(event.totals.available),
          `${(event.settlement?.utilisation || 0).toFixed(1)}%`, money(event.settlement?.variance || 0)]),
      note: 'No event has a budget prepared yet.',
    },
    lpo: {
      columns: ['Event', 'LPO', 'Supplier', 'Amount', 'Status', 'Payment', 'Invoiced', 'Outstanding'],
      rows: flat(events, event => (event.reports?.lpos || []).map(lpo => [event.title, lpo.number, lpo.supplier,
        money(lpo.amount), lpo.status, lpo.payment, money(lpo.invoiced), money(lpo.outstanding)])),
      note: 'No LPO is linked to an event.',
    },
    advance: {
      columns: ['Event', 'Reference', 'Purpose', 'Requester', 'Advance', 'Approved bills', 'Returned', 'Outstanding', 'Settle by', 'Status'],
      rows: flat(events, event => (event.reports?.advances || []).map(advance => [event.title, advance.ref,
        advance.purpose, advance.requester, money(advance.amount), money(advance.approved), money(advance.returned),
        money(advance.outstanding), advance.due || '—', advanceStageName(advance)])),
      note: 'No cash advance has been requested.',
    },
    outstanding: {
      columns: ['Event', 'Reference', 'Requester', 'Outstanding', 'Settle by', 'Status'],
      rows: flat(events, event => (event.reports?.advances || []).filter(advance => advance.outstanding > 0)
        .map(advance => [event.title, advance.ref, advance.requester, money(advance.outstanding),
          advance.due || '—', advanceStageName(advance)])),
      note: 'Every cash advance is settled.',
    },
    invoice: {
      columns: ['Event', 'Invoice', 'Against', 'Supplier', 'Date', 'Total', 'VAT', 'Status', 'Filed by', 'Verified by'],
      rows: flat(events, event => (event.reports?.bills || []).map(bill => [event.title, bill.invoiceNo || '—',
        bill.link, bill.supplier || '—', bill.date || '—', money(bill.amount), money(bill.vat), bill.status,
        bill.by || '—', bill.verifiedBy || '—'])),
      note: 'No supplier invoice has been filed.',
    },
    reconciliation: {
      columns: ['Event', 'Budget', 'Actual', 'Payments made', 'Still owed', 'Outstanding'],
      rows: events.filter(event => !!event.settlement && !event.settlement.closed)
        .map(event => [event.title, money(event.totals.budget), money(event.totals.actual),
          money(event.settlement?.paymentsMade || 0), money(event.settlement?.outstandingLiability || 0),
          (event.settlement?.blockers || []).join('; ') || 'clear']),
      note: 'Nothing is awaiting reconciliation.',
    },
    closure: {
      columns: ['Event', 'Stage', 'Operations', 'Outstanding before closure'],
      rows: events.filter(event => !event.closed && !!event.allocationStatus)
        .map(event => [event.title, stage(event), event.operationalStatus === 'Completed' ? 'complete' : 'still running',
          (event.settlement?.blockers || []).join('; ') || 'nothing - Finance can close it']),
      note: 'No event is waiting to be closed.',
    },
    supplier: {
      columns: ['Supplier', 'Event', 'LPO', 'Amount', 'Invoiced', 'Outstanding', 'Payment'],
      rows: flat(events, event => (event.reports?.lpos || []).filter(lpo => !lpo.voided)
        .map(lpo => [lpo.supplier, event.title, lpo.number, money(lpo.amount), money(lpo.invoiced),
          money(lpo.outstanding), lpo.payment])),
      note: 'No supplier is owed anything by an event.',
    },
    executive: {
      columns: ['Event', 'Date', 'Stage', 'Budget', 'Actual', 'Utilisation', 'Still owed', 'Open blockers'],
      rows: events.map(event => [event.title, event.date || '—', stage(event), money(event.totals.budget),
        money(event.totals.actual), `${(event.settlement?.utilisation || 0).toFixed(1)}%`,
        money(event.settlement?.outstandingLiability || 0), String((event.settlement?.blockers || []).length)]),
      note: 'There are no events to report on.',
    },
  };
  return tables[id as keyof typeof tables] || tables.executive;
}
