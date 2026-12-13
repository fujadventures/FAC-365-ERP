import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, saveDb } from '@/lib/db';
import {
  rows, num, str, postingLedgers, type SqlJsDatabase,
  type BankAccountRow, type BankStatementRow,
  type JournalEntryRow, type StatementLineRow,
} from '@/lib/finance-store';

const DATE_TOLERANCE_DAYS = 3;
const cents = (amount: number) => Math.round(amount * 100);
const statementMovement = (line: StatementLineRow) => cents(num(line.credit) - num(line.debit));

function reconciliationEntries(db: SqlJsDatabase, statement: BankStatementRow) {
  const bankAccounts = rows<BankAccountRow>(db, 'bank_accounts');
  const chart = postingLedgers(db);
  const accountId = (ref: string) => chart.find(a => a.type === 'Asset' && (a.id === ref || a.code === ref))?.id;
  const bank = bankAccounts.find(a => a.id === statement.bankAccountId);
  const glId = accountId(str(bank?.glAccountId));
  if (!glId) return { glId, entries: [] };

  const sameBankIds = new Set(bankAccounts.filter(a => accountId(str(a.glAccountId)) === glId).map(a => a.id));
  const statementIds = new Set(rows<BankStatementRow>(db, 'bank_statements')
    .filter(s => sameBankIds.has(s.bankAccountId)).map(s => s.id));
  const used = new Set(rows<StatementLineRow>(db, 'statement_lines')
    .filter(l => statementIds.has(l.statementId) && num(l.reconciled) > 0).map(l => l.matchedEntryId));

  const entries = rows<JournalEntryRow>(db, 'journal_entries').flatMap(entry => {
    if (entry.status !== 'Posted') return [];
    try {
      const lines = JSON.parse(entry.lines) as { accountId: string; debit: number; credit: number }[];
      const movement = lines.filter(l => l.accountId === glId)
        .reduce((sum, l) => sum + cents(num(l.debit)) - cents(num(l.credit)), 0);
      if (!movement) return [];
      const { id, entryNo, date, description } = entry;
      return [{ id, entryNo, date, description, movement, alreadyMatched: used.has(id) }];
    } catch {
      return [];
    }
  });
  return { glId, entries };
}

/** Mark the statement Reconciled once every line is matched. */
function syncStatementStatus(db: SqlJsDatabase, statementId: string): void {
  const counts = db.prepare(
    `SELECT COUNT(*), COALESCE(SUM(reconciled), 0) FROM statement_lines WHERE statementId = ?`,
  );
  counts.bind([statementId]);
  let total = 0;
  let done = 0;
  if (counts.step()) {
    const vals = counts.get();
    total = num(vals[0]);
    done = num(vals[1]);
  }
  counts.free();

  const status = total > 0 && done >= total ? 'Reconciled' : 'Imported';
  db.run(`UPDATE bank_statements SET status = ? WHERE id = ?`, [status, statementId]);
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const statementId = req.nextUrl.searchParams.get('statementId');
  if (!statementId) {
    return NextResponse.json({ error: 'Statement ID required' }, { status: 400 });
  }

  const statement = rows<BankStatementRow>(db, 'bank_statements')
    .find(s => str(s.id) === statementId);
  if (!statement) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });

  const lines = rows<StatementLineRow>(db, 'statement_lines')
    .filter(l => str(l.statementId) === statementId)
    // Statements reconcile chronologically (queryAll returns newest-first).
    .sort((a, b) => str(a.date).localeCompare(str(b.date)));

  const { glId, entries } = reconciliationEntries(db, statement);

  return NextResponse.json({
    statement,
    lines,
    availableEntries: entries,
    needsLedgerAccount: !glId,
    summary: {
      totalLines: lines.length,
      reconciledLines: lines.filter(l => num(l.reconciled) > 0).length,
      openAmount: lines.filter(l => !num(l.reconciled)).reduce((s, l) => s + Math.abs(statementMovement(l)), 0) / 100,
    },
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const statementId = String(body.statementId || '');
    const db = await getDb();

    const statement = rows<BankStatementRow>(db, 'bank_statements').find(s => s.id === statementId);
    if (!statement) return NextResponse.json({ error: 'Statement not found' }, { status: 404 });
    const lines = rows<StatementLineRow>(db, 'statement_lines').filter(l => l.statementId === statementId);

    if (action === 'match') {
      const lineId = String(body.lineId || '');
      const entryId = String(body.entryId || '');
      if (!lineId || !entryId) {
        return NextResponse.json({ error: 'lineId and entryId required' }, { status: 400 });
      }

      const line = lines.find(l => l.id === lineId);
      if (!line) return NextResponse.json({ error: 'Statement line not found' }, { status: 404 });
      if (num(line.reconciled) && line.matchedEntryId === entryId) return NextResponse.json({ success: true });
      const { entries } = reconciliationEntries(db, statement);
      if (num(line.reconciled) || !entries.some(e => e.id === entryId && !e.alreadyMatched && e.movement === statementMovement(line))) {
        return NextResponse.json({ error: 'Choose an unused posted journal with the same movement in this bank account.' }, { status: 409 });
      }

      db.run(`UPDATE statement_lines SET reconciled = 1, matchedEntryId = ? WHERE id = ?`, [entryId, lineId]);
      syncStatementStatus(db, statementId);
      saveDb();
      return NextResponse.json({ success: true });
    }

    if (action === 'unmatch') {
      const lineId = String(body.lineId || '');
      if (!lineId) {
        return NextResponse.json({ error: 'lineId required' }, { status: 400 });
      }
      if (!lines.some(l => l.id === lineId)) return NextResponse.json({ error: 'Statement line not found' }, { status: 404 });

      db.run(`UPDATE statement_lines SET reconciled = 0, matchedEntryId = NULL WHERE id = ?`, [lineId]);
      syncStatementStatus(db, statementId);
      saveDb();
      return NextResponse.json({ success: true });
    }

    if (action === 'auto_match') {
      const openLines = lines.filter(l => !num(l.reconciled));
      const { glId, entries } = reconciliationEntries(db, statement);
      if (!glId) return NextResponse.json({ error: 'Link this bank account to a ledger account first.' }, { status: 409 });
      const nearby = (entryDate: string, lineDate: string) =>
        Math.abs(Date.parse(entryDate) - Date.parse(lineDate)) <= DATE_TOLERANCE_DAYS * 86400000;
      const candidates = (line: StatementLineRow) => entries.filter(e =>
        !e.alreadyMatched && e.movement === statementMovement(line) && nearby(e.date, line.date));

      let matched = 0;
      for (const line of openLines) {
        const eligible = candidates(line);
        if (eligible.length !== 1) continue;
        const [entry] = eligible;
        if (openLines.filter(l => entry.movement === statementMovement(l) && nearby(entry.date, l.date)).length !== 1) continue;
        db.run(`UPDATE statement_lines SET reconciled = 1, matchedEntryId = ? WHERE id = ?`, [entry.id, line.id]);
        entry.alreadyMatched = true;
        matched++;
      }

      syncStatementStatus(db, statementId);
      saveDb();
      return NextResponse.json({ success: true, matched, considered: openLines.length });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
