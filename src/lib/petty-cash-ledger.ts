import { round2 } from '@/lib/accounting';
import { PETTY_CASH_CODE } from '@/lib/finance-codes';
import { findAccountByCode, num, rows, type JournalEntryRow, type SqlJsDatabase } from '@/lib/finance-store';
import type { JournalLine } from '@/types';

/** Read all posted movements of the operational petty-cash ledger. */
export function readPettyCashLedger(db: SqlJsDatabase) {
  const account = findAccountByCode(db, PETTY_CASH_CODE);
  const openingBalance = round2(num(account?.openingBalance));
  const accountIds = new Set([account?.id, account?.code, account && 'chartOfAccountId' in account ? account.chartOfAccountId : undefined].filter(Boolean));
  const movements = rows<JournalEntryRow>(db, 'journal_entries').filter(entry => entry.status === 'Posted').flatMap(entry => {
    let lines: JournalLine[];
    try { lines = JSON.parse(entry.lines); } catch { return []; }
    if (!Array.isArray(lines)) return [];
    const matching = lines.filter(line => line && (line.accountId ? accountIds.has(line.accountId) : accountIds.has(line.accountCode)));
    const debit = round2(matching.reduce((sum, line) => sum + num(line.debit), 0));
    const credit = round2(matching.reduce((sum, line) => sum + num(line.credit), 0));
    return debit || credit ? [{ entry, debit, credit }] : [];
  });
  const balance = round2(openingBalance + movements.reduce((sum, movement) => sum + movement.debit - movement.credit, 0));
  return { openingBalance, balance, movements };
}
