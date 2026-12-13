/**
 * Finance → Accounting figures. Pure, no fetching.
 *
 * The register merges two real sources (owner decision C):
 *   - posted accounting entries (receipts, payments, invoices, journals)
 *   - the purchase register (purchase requests + procurement rows)
 * "This month" is the calendar month of `today`. Nothing here invents a
 * figure: a missing source simply contributes nothing.
 */

export type Entry = {
  /** ISO date, 'YYYY-MM-DD'. */
  date: string;
  amount: number;
  status?: string;
  /** 'posted' | 'purchase' — used only for labels. */
  kind?: string;
  currency?: string;
};

export type AccountingSummary = {
  thisMonth: number;
  pending: number;
  records: number;
  overdue: number;
  average: number;
  thisYear: number;
};

const monthOf = (iso: string) => (iso || '').slice(0, 7);
const yearOf = (iso: string) => (iso || '').slice(0, 4);
const num = (value: number) => (Number.isFinite(value) ? value : 0);

export const isPending = (status?: string) => /pending|awaiting|draft|submitted|resubmitted/i.test(status || '');
export const isOverdue = (status?: string) => /overdue/i.test(status || '');

/** Merge both sources; the caller passes the same record only once. */
export function mergeEntries(posted: Entry[], purchases: Entry[]): Entry[] {
  return [...posted, ...purchases];
}

/** Newest first; ties keep their input order so the merge is stable. */
export function sortLatestFirst(entries: Entry[]): Entry[] {
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => (b.entry.date || '').localeCompare(a.entry.date || '') || a.index - b.index)
    .map(({ entry }) => entry);
}

export function accountingSummary(entries: Entry[], today: string): AccountingSummary {
  const month = monthOf(today);
  const year = yearOf(today);
  const inMonth = entries.filter(entry => monthOf(entry.date) === month);
  const inYear = entries.filter(entry => yearOf(entry.date) === year);

  const thisMonth = inMonth.reduce((sum, entry) => sum + num(entry.amount), 0);
  const pending = entries.filter(entry => isPending(entry.status)).reduce((sum, entry) => sum + num(entry.amount), 0);
  const overdue = entries.filter(entry => isOverdue(entry.status)).length;

  return {
    thisMonth,
    pending,
    records: entries.length,
    overdue,
    average: inMonth.length ? Math.round(thisMonth / inMonth.length) : 0,
    thisYear: inYear.reduce((sum, entry) => sum + num(entry.amount), 0),
  };
}

/** Type-to-filter across reference, party and status. */
export function filterEntries(entries: Entry[], query: string): Entry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter(entry =>
    [entry.kind, entry.status, (entry as Entry & { reference?: string }).reference, (entry as Entry & { party?: string }).party]
      .some(value => (value || '').toLowerCase().includes(needle)),
  );
}

/** Row shape the accounting screen renders. */
export type AccountingRow = Entry & { id: string; reference: string; party: string };

type VoucherLike = {
  id: string;
  date?: string;
  voucherNo?: string;
  reference?: string;
  party?: string;
  partyName?: string;
  narration?: string;
  status?: string;
  totalDebit?: number;
  totalCredit?: number;
};

/**
 * Adapter: an accounting voucher → a register row. Amount is the debit total
 * (or the credit total when a voucher only credits). Nothing is invented; a
 * missing field renders as '—'.
 */
export function mapVoucher(voucher: VoucherLike, kindLabel: string): AccountingRow {
  return {
    id: voucher.id,
    date: voucher.date || '',
    reference: voucher.voucherNo || voucher.reference || voucher.id,
    party: voucher.party || voucher.partyName || voucher.narration || '',
    kind: kindLabel,
    status: voucher.status || '',
    amount: voucher.totalDebit ?? voucher.totalCredit ?? 0,
  };
}

export function mapVouchers(vouchers: VoucherLike[], kindLabel: string): AccountingRow[] {
  return vouchers.map(voucher => mapVoucher(voucher, kindLabel));
}
