import type {
  ChartOfAccount,
  JournalEntry,
  JournalLine,
  TrialBalanceRow,
  FinancialStatement,
  AccountType,
} from '@/types';

const toCents = (n: number): number => Math.round(Number(n) * 100);
const fromCents = (c: number): number => Math.round(c) / 100;
export const round2 = (n: number): number => fromCents(toCents(n));
export const isPayablesJournal = (id: string) => /^JE-AP(P)?-/.test(id);

/* ════════════════════════════════════════════════════════════════════════════════
   VALIDATION
══════════════════════════════════════════════════════════════════════════════════ */

/** A journal entry is balanced when total debits equal total credits. */
export function isBalanced(entry: JournalEntry): boolean {
  const debitCents = entry.lines.reduce((sum, l) => sum + toCents(l.debit), 0);
  const creditCents = entry.lines.reduce((sum, l) => sum + toCents(l.credit), 0);
  return debitCents === creditCents;
}

/** Returns balance errors if the entry is not balanced. */
export function validateEntry(entry: JournalEntry): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!entry.lines || entry.lines.length < 2) {
    errors.push('A journal entry needs at least two lines.');
  }
  if (!isBalanced(entry)) {
    const d = round2(entry.lines.reduce((s, l) => s + l.debit, 0));
    const c = round2(entry.lines.reduce((s, l) => s + l.credit, 0));
    errors.push(`Not balanced: debits ${d} !== credits ${c}. Difference ${round2(d - c)}.`);
  }
  for (const line of entry.lines) {
    if (!line.accountId && !line.accountCode) {
      errors.push('Each line needs an account.');
    }
    if (line.debit > 0 && line.credit > 0) {
      errors.push(`Line ${line.accountId || line.accountCode}: cannot have both debit and credit.`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/* ════════════════════════════════════════════════════════════════════════════════
   BALANCES
══════════════════════════════════════════════════════════════════════════════════ */

export interface AccountBalance {
  accountId: string;
  accountCode: string;
  accountName: string;
  type: AccountType;
  debit: number;
  credit: number;
  balance: number; // normal-balance sign: debit-positive for Asset/Expense, credit-positive for others
  openingBalance: number;
}

/** Compute per-account balances from posted journal entries. Debit-positive for Assets/Expenses. */
export function computeAccountBalances(
  accounts: ChartOfAccount[],
  entries: JournalEntry[],
): AccountBalance[] {
  const byId = new Map<string, ChartOfAccount>(accounts.map(a => [a.id, a]));
  const totals = new Map<string, { debit: number; credit: number }>();

  for (const e of entries) {
    if (e.status !== 'Posted') continue;
    for (const line of e.lines) {
      const cur = totals.get(line.accountId) || { debit: 0, credit: 0 };
      cur.debit += line.debit || 0;
      cur.credit += line.credit || 0;
      totals.set(line.accountId, cur);
    }
  }

  const out: AccountBalance[] = [];
  for (const [id, t] of totals) {
    const acct = byId.get(id);
    if (!acct) continue;
    const isDebitNormal = acct.type === 'Asset' || acct.type === 'Expense';
    const balance = (Number(acct.openingBalance || 0) + t.debit - t.credit) * (isDebitNormal ? 1 : -1);
    out.push({
      accountId: id,
      accountCode: acct.code,
      accountName: acct.name,
      type: acct.type,
      debit: round2(t.debit),
      credit: round2(t.credit),
      balance: round2(balance),
      openingBalance: round2(acct.openingBalance),
    });
  }
  // Include accounts with opening balances but no postings
  for (const acct of accounts) {
    if (totals.has(acct.id)) continue;
    const isDebitNormal = acct.type === 'Asset' || acct.type === 'Expense';
    out.push({
      accountId: acct.id,
      accountCode: acct.code,
      accountName: acct.name,
      type: acct.type,
      debit: 0,
      credit: 0,
      balance: round2(Number(acct.openingBalance || 0) * (isDebitNormal ? 1 : -1)),
      openingBalance: round2(acct.openingBalance),
    });
  }
  return out.sort((a, b) => a.accountCode.localeCompare(b.accountCode));
}

/* ════════════════════════════════════════════════════════════════════════════════
   TRIAL BALANCE
══════════════════════════════════════════════════════════════════════════════════ */

/** Trial balance rows: debits and credits as positive numbers. Balanced if totals match. */
export function computeTrialBalance(
  accounts: ChartOfAccount[],
  entries: JournalEntry[],
): { rows: TrialBalanceRow[]; totalDebit: number; totalCredit: number; balanced: boolean } {
  const balances = computeAccountBalances(accounts, entries);
  const rows: TrialBalanceRow[] = balances.map(b => ({
    accountId: b.accountId,
    accountCode: b.accountCode,
    accountName: b.accountName,
    type: b.type,
    debit: b.type === 'Asset' || b.type === 'Expense' ? Math.max(b.balance, 0) : Math.max(-b.balance, 0),
    credit: b.type === 'Asset' || b.type === 'Expense' ? Math.max(-b.balance, 0) : Math.max(b.balance, 0),
    balance: Math.abs(b.balance),
  }));
  const totalDebit = round2(rows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = round2(rows.reduce((s, r) => s + r.credit, 0));
  return { rows, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
}

/* ════════════════════════════════════════════════════════════════════════════════
   PROFIT & LOSS
══════════════════════════════════════════════════════════════════════════════════ */

export interface PnLRow {
  accountCode: string;
  accountName: string;
  type: 'Revenue' | 'Expense';
  amount: number;
}

export interface PnLStatement {
  periodStart: string;
  periodEnd: string;
  revenue: PnLRow[];
  expenses: PnLRow[];
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
  currency: string;
}

/** Build a P&L for a period. Revenue - Expenses = Net Profit.
 *  Closing entries (reference `CLOSE-*`) are excluded: they are bookkeeping
 *  moves of income to retained earnings, not operating activity, and would
 *  zero / corrupt the income statement for any period that includes them.
 *  When periodStart and periodEnd are supplied, only entries dated within
 *  the period are included income statement is scoped to that period. */
export function computePnL(
  accounts: ChartOfAccount[],
  allEntries: JournalEntry[],
  periodStart: string,
  periodEnd: string,
  currency = 'AED',
): PnLStatement {
  const inPeriod = allEntries.filter(e => {
    if (e.status !== 'Posted') return false;
    if ((e.reference || '').toUpperCase().startsWith('CLOSE-')) return false;
    if (periodStart && periodEnd) {
      const d = (e.date || '').slice(0, 10);
      if (d && (d < periodStart || d > periodEnd)) return false;
    }
    return true;
  });
  const balances = computeAccountBalances(accounts, inPeriod);
  const revenue: PnLRow[] = [];
  const expenses: PnLRow[] = [];
  for (const b of balances) {
    if (b.type === 'Revenue') {
      revenue.push({ accountCode: b.accountCode, accountName: b.accountName, type: 'Revenue', amount: Math.max(b.balance, 0) });
    }
    if (b.type === 'Expense') {
      expenses.push({ accountCode: b.accountCode, accountName: b.accountName, type: 'Expense', amount: Math.max(b.balance, 0) });
    }
  }
  const totalRevenue = round2(revenue.reduce((s, r) => s + r.amount, 0));
  const totalExpenses = round2(expenses.reduce((s, r) => s + r.amount, 0));
  return {
    periodStart, periodEnd, currency,
    revenue, expenses,
    totalRevenue, totalExpenses,
    netProfit: round2(totalRevenue - totalExpenses),
  };
}

/* ════════════════════════════════════════════════════════════════════════════════
   BALANCE SHEET
══════════════════════════════════════════════════════════════════════════════════ */

export interface BalanceSheetSection {
  title: string;
  rows: { accountCode: string; accountName: string; amount: number }[];
  total: number;
}

export interface BalanceSheet {
  asOf: string;
  currency: string;
  assets: BalanceSheetSection;
  liabilities: BalanceSheetSection;
  equity: BalanceSheetSection;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  balanced: boolean;
}

/** Build a balance sheet as of a date. Assets = Liabilities + Equity. */
export function computeBalanceSheet(
  accounts: ChartOfAccount[],
  entries: JournalEntry[],
  asOf: string,
  currency = 'AED',
): BalanceSheet {
  const balances = computeAccountBalances(accounts, entries.filter(entry => !asOf || entry.date <= asOf));

  const assetRows: BalanceSheetSection['rows'] = [];
  const liabilityRows: BalanceSheetSection['rows'] = [];
  const equityRows: BalanceSheetSection['rows'] = [];

  for (const b of balances) {
    // Signed amounts (normal-balance sign): contra accounts such as accumulated
    // depreciation show as negative instead of being inflated by Math.abs.
    const row = { accountCode: b.accountCode, accountName: b.accountName, amount: b.balance };
    if (b.type === 'Asset') assetRows.push(row);
    else if (b.type === 'Liability') liabilityRows.push(row);
    else if (b.type === 'Equity') equityRows.push(row);
  }

  // While the books are open, revenue − expenses has not been closed to retained
  // earnings. Include it as "Current Period Earnings" so that the accounting
  // equation (Assets = Liabilities + Equity) holds on the statement.
  const earnings = round2(
    balances.filter(b => b.type === 'Revenue').reduce((s, b) => s + b.balance, 0) -
    balances.filter(b => b.type === 'Expense').reduce((s, b) => s + b.balance, 0),
  );
  if (earnings !== 0) {
    equityRows.push({ accountCode: '3900', accountName: 'Current Period Earnings', amount: earnings });
  }

  const totalAssets = round2(assetRows.reduce((s, r) => s + r.amount, 0));
  const totalLiabilities = round2(liabilityRows.reduce((s, r) => s + r.amount, 0));
  const totalEquity = round2(equityRows.reduce((s, r) => s + r.amount, 0));

  return {
    asOf, currency,
    assets: { title: 'Assets', rows: assetRows, total: totalAssets },
    liabilities: { title: 'Liabilities', rows: liabilityRows, total: totalLiabilities },
    equity: { title: 'Equity', rows: equityRows, total: totalEquity },
    totalAssets, totalLiabilities, totalEquity,
    balanced: round2(totalAssets) === round2(totalLiabilities + totalEquity),
  };
}

/* ════════════════════════════════════════════════════════════════════════════════
   FINANCIAL STATEMENT HELPER
══════════════════════════════════════════════════════════════════════════════════ */

export function buildFinancialStatement(
  accounts: ChartOfAccount[],
  entries: JournalEntry[],
  periodStart: string,
  periodEnd: string,
  currency = 'AED',
): FinancialStatement {
  const tb = computeTrialBalance(accounts, entries);
  return {
    periodStart, periodEnd, currency,
    accounts,
    debits: tb.totalDebit,
    credits: tb.totalCredit,
    net: round2(tb.totalDebit - tb.totalCredit),
  };
}
