import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, saveDb } from '@/lib/db';
import {
  rows, num, str, type SqlJsDatabase,
  type BankStatementRow, type StatementLineRow,
} from '@/lib/finance-store';

/** Journal entry rows as stored in the accounting schema. */
interface JournalEntryRow {
  id: string;
  entryNo: string;
  date: string;
  reference: string;
  description: string;
  status: string;
  totalDebit: number;
  totalCredit: number;
}

const DATE_TOLERANCE_DAYS = 3;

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

  const availableEntries = rows<JournalEntryRow>(db, 'journal_entries')
    .filter(e => str(e.status) === 'Posted');

  const matchedEntryIds = new Set(
    lines.map(l => str(l.matchedEntryId)).filter(Boolean),
  );

  return NextResponse.json({
    statement,
    lines,
    availableEntries: availableEntries.map(e => ({
      ...e,
      alreadyMatched: matchedEntryIds.has(str(e.id)),
    })),
    summary: {
      totalLines: lines.length,
      reconciledLines: lines.filter(l => num(l.reconciled) > 0).length,
      openAmount: lines.reduce((s, l) => s + Math.abs(num(l.debit) - num(l.credit)), 0),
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

    if (!statementId) {
      return NextResponse.json({ error: 'statementId required' }, { status: 400 });
    }

    if (action === 'match') {
      const lineId = String(body.lineId || '');
      const entryId = String(body.entryId || '');
      if (!lineId || !entryId) {
        return NextResponse.json({ error: 'lineId and entryId required' }, { status: 400 });
      }

      const line = rows<StatementLineRow>(db, 'statement_lines').find(l => str(l.id) === lineId);
      if (!line) return NextResponse.json({ error: 'Statement line not found' }, { status: 404 });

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

      db.run(`UPDATE statement_lines SET reconciled = 0, matchedEntryId = NULL WHERE id = ?`, [lineId]);
      syncStatementStatus(db, statementId);
      saveDb();
      return NextResponse.json({ success: true });
    }

    if (action === 'auto_match') {
      const lines = rows<StatementLineRow>(db, 'statement_lines')
        .filter(l => str(l.statementId) === statementId && num(l.reconciled) === 0);
      const entries = rows<JournalEntryRow>(db, 'journal_entries')
        .filter(e => str(e.status) === 'Posted');

      const usedEntryIds = new Set(
        rows<StatementLineRow>(db, 'statement_lines')
          .map(l => str(l.matchedEntryId))
          .filter(Boolean),
      );

      let matched = 0;
      const skipped = lines.length;
      for (const line of lines) {
        // Bank debit = money in, credit = money out; both can hit a journal total.
        const lineAmount = num(line.debit) !== 0 ? num(line.debit) : num(line.credit);
        if (lineAmount === 0) continue;
        const lineDate = new Date(str(line.date));

        for (const entry of entries) {
          const entryId = str(entry.id);
          if (usedEntryIds.has(entryId)) continue;

          const entryAmount = num(entry.totalDebit);
          if (Math.abs(lineAmount - entryAmount) >= 0.01) continue;

          const entryDate = new Date(str(entry.date));
          if (Number.isNaN(lineDate.getTime()) || Number.isNaN(entryDate.getTime())) continue;
          const diffDays = Math.abs(lineDate.getTime() - entryDate.getTime()) / 86400000;
          if (diffDays > DATE_TOLERANCE_DAYS) continue;

          db.run(
            `UPDATE statement_lines SET reconciled = 1, matchedEntryId = ? WHERE id = ?`,
            [entryId, str(line.id)],
          );
          usedEntryIds.add(entryId);
          matched++;
          break;
        }
      }

      syncStatementStatus(db, statementId);
      saveDb();
      return NextResponse.json({ success: true, matched, considered: skipped });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
