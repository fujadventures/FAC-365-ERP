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
export interface CashMoves { opening: number; /** One row an entry. Money moved between two own accounts is neither in nor out. */ moves: { date: string; in: number; out: number }[] }
export function cashMoves(db: SqlJsDatabase): CashMoves {
  const ids = cashLedgerIds(db);
  const moves: CashMoves['moves'] = [];
  for (const entry of rows<Raw>(db, 'journal_entries')) {
    if (entry.status !== 'Posted') continue;
    let lines: Raw[] = [];
    try { lines = JSON.parse(str(entry.lines)); } catch { continue; }
    const net = lines.reduce((sum, line) => (ids.has(str(line.accountId)) ? sum + num(line.debit) - num(line.credit) : sum), 0);
    if (net) moves.push({ date: str(entry.date), in: Math.max(0, net), out: Math.max(0, -net) });
  }
  return { opening: postingLedgers(db).filter(ledger => ids.has(ledger.id)).reduce((sum, ledger) => sum + num(ledger.openingBalance), 0), moves };
}
export function cashBalance(db: SqlJsDatabase, day: string): number {
  const { opening, moves } = cashMoves(db);
  return Math.round(moves.filter(move => move.date <= day).reduce((cash, move) => cash + move.in - move.out, opening) * 100) / 100;
}

export interface CashPosition { /** null when no bank account is recorded. */ cash: number | null; banks: number; /** Bank accounts whose money is not in the ledger yet. */ unlinked: number }
export function cashPosition(db: SqlJsDatabase, day: string): CashPosition {
  const banks = rows<Raw>(db, 'bank_accounts').filter(bank => bank.isActive === null || bank.isActive === undefined || num(bank.isActive));
  const assets = postingLedgers(db).filter(ledger => ledger.type === 'Asset');
  return { cash: banks.length ? cashBalance(db, day) : null, banks: banks.length, unlinked: banks.filter(bank => !assets.some(ledger => holdsLedger(bank, ledger))).length };
}
