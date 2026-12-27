import type { Database as SqlJsDatabase } from 'sql.js';
import { GL_DEFAULTS, num, postingLedgers, rows, str } from '@/lib/finance-store';

/*
 * Cash as Finance's ledger has it: the opening balance of each cash and bank
 * ledger, and every posted entry up to the day. The balance typed on a bank
 * account record is its opening figure and never moves, so it is not used.
 */
type Raw = Record<string, unknown>;
const holdsLedger = (bank: Raw, ledger: { id: string; code: string }) => !!str(bank.glAccountId) && [ledger.id, ledger.code].includes(str(bank.glAccountId));

export function cashLedgerIds(db: SqlJsDatabase): Set<string> {
  const banks = rows<Raw>(db, 'bank_accounts');
  return new Set(postingLedgers(db).filter(ledger => ledger.type === 'Asset' && (ledger.code === GL_DEFAULTS.cash || banks.some(bank => holdsLedger(bank, ledger)))).map(ledger => ledger.id));
}
export function cashBalance(db: SqlJsDatabase, day: string): number {
  const ids = cashLedgerIds(db);
  let cash = postingLedgers(db).filter(ledger => ids.has(ledger.id)).reduce((sum, ledger) => sum + num(ledger.openingBalance), 0);
  for (const entry of rows<Raw>(db, 'journal_entries')) {
    if (entry.status !== 'Posted' || str(entry.date) > day) continue;
    let lines: Raw[] = [];
    try { lines = JSON.parse(str(entry.lines)); } catch { continue; }
    for (const line of lines) if (ids.has(str(line.accountId))) cash += num(line.debit) - num(line.credit);
  }
  return Math.round(cash * 100) / 100;
}

export interface CashPosition { /** null when no bank account is recorded. */ cash: number | null; banks: number; /** Bank accounts whose money is not in the ledger yet. */ unlinked: number }
export function cashPosition(db: SqlJsDatabase, day: string): CashPosition {
  const banks = rows<Raw>(db, 'bank_accounts').filter(bank => bank.isActive === null || bank.isActive === undefined || num(bank.isActive));
  const assets = postingLedgers(db).filter(ledger => ledger.type === 'Asset');
  return { cash: banks.length ? cashBalance(db, day) : null, banks: banks.length, unlinked: banks.filter(bank => !assets.some(ledger => holdsLedger(bank, ledger))).length };
}
