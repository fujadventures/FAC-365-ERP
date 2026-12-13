import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, num, str, newId, today, nowIso, type BankAccountRow, type BankStatementRow, type StatementLineRow, type SqlJsDatabase } from '@/lib/finance-store';
import { round2 } from '@/lib/accounting';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let statements = rows<BankStatementRow>(db, 'bank_statements');

  const bankAccountId = searchParams.get('bankAccountId');
  if (bankAccountId) statements = statements.filter(s => str(s.bankAccountId) === bankAccountId);

  statements.sort((a, b) => str(b.statementDate).localeCompare(str(a.statementDate)));

  // Attach line counts so the UI can show progress per statement.
  const lines = rows<StatementLineRow>(db, 'statement_lines');
  const result = statements.map(s => {
    const id = str(s.id);
    const own = lines.filter(l => str(l.statementId) === id);
    return {
      ...s,
      lineCount: own.length,
      reconciledCount: own.filter(l => num(l.reconciled) > 0).length,
    };
  });

  return NextResponse.json(result);
}

interface StatementLineInput {
  date?: unknown;
  description?: unknown;
  debit?: unknown;
  credit?: unknown;
  balance?: unknown;
  reference?: unknown;
}

/** Parse a raw bank CSV (header: date, description, debit, credit, balance, reference). */
function parseStatementCsv(csv: string): StatementLineInput[] | { error: string } {
  const rowsIn = csv.trim().split(/\r?\n/).filter(Boolean);
  if (rowsIn.length < 2) return { error: 'CSV needs a header row plus at least one data row' };
  const header = rowsIn[0].split(',').map(h => h.trim().toLowerCase().replace(/"/g, ''));
  const find = (names: string[]): number => names.reduce((found, n) => (found >= 0 ? found : header.indexOf(n)), -1);
  const iDate = find(['date', 'transactiondate', 'value date']);
  const iDesc = find(['description', 'details', 'narrative', 'particulars']);
  const iDebit = find(['debit', 'withdrawal', 'dr']);
  const iCredit = find(['credit', 'deposit', 'cr']);
  const iAmount = find(['amount']);
  const iBal = find(['balance', 'runningbalance']);
  const iRef = find(['reference', 'ref', 'chequeno']);
  if (iDate === -1) return { error: 'No "date" column found in CSV header' };

  const numAt = (cells: string[], i: number): number => {
    if (i === -1) return 0;
    const v = Number(String(cells[i] || '').replace(/[,\s]/g, ''));
    return Number.isFinite(v) ? v : 0;
  };

  const lines: StatementLineInput[] = [];
  for (const row of rowsIn.slice(1)) {
    const cells = row.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    const date = (cells[iDate] || '').slice(0, 10);
    if (!date) continue;
    let debit = numAt(cells, iDebit);
    let credit = numAt(cells, iCredit);
    if (!debit && !credit && iAmount >= 0) {
      const amt = numAt(cells, iAmount);
      if (amt > 0) credit = amt; else debit = Math.abs(amt);
    }
    lines.push({
      date,
      description: iDesc >= 0 ? cells[iDesc] : row,
      debit,
      credit,
      balance: numAt(cells, iBal),
      reference: iRef >= 0 ? cells[iRef] : '',
    });
  }
  if (!lines.length) return { error: 'No valid rows parsed (date column empty?)' };
  return lines;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let transaction: SqlJsDatabase | undefined;
  try {
    const body = await req.json();
    if (!body.bankAccountId) {
      return NextResponse.json({ error: 'bankAccountId is required' }, { status: 400 });
    }

    const db = await getDb();
    if (!rows<BankAccountRow>(db, 'bank_accounts').some(account => account.id === body.bankAccountId)) {
      return NextResponse.json({ error: 'Bank account not found.' }, { status: 404 });
    }
    const now = nowIso();

    // Parse before writing anything so a bad CSV never leaves a partial import.
    let inputLines: StatementLineInput[];
    if (Array.isArray(body.lines)) {
      inputLines = body.lines;
    } else if (typeof body.csv === 'string' && body.csv.trim()) {
      const parsed = parseStatementCsv(body.csv);
      if (!Array.isArray(parsed)) return NextResponse.json({ error: parsed.error }, { status: 400 });
      inputLines = parsed;
    } else {
      inputLines = [];
    }

    const statement = {
      id: newId('BSTM'),
      bankAccountId: String(body.bankAccountId),
      statementDate: String(body.statementDate || today()),
      openingBalance: num(body.openingBalance),
      closingBalance: num(body.closingBalance),
      fileReference: String(body.fileReference || ''),
      uploadedBy: auth.user.username,
      uploadedAt: now,
      status: 'Imported',
    };

    const lines = inputLines.map(line => ({
        id: newId('STML'),
        statementId: statement.id,
        date: String(line.date || statement.statementDate),
        description: String(line.description || ''),
        debit: round2(Number(line.debit || 0)),
        credit: round2(Number(line.credit || 0)),
        balance: num(line.balance),
        reference: String(line.reference || ''),
        reconciled: 0,
        matchedEntryId: '',
    }));
    if (!lines.length || lines.some(line => !Number.isFinite(Date.parse(line.date)) ||
      !Number.isFinite(line.debit) || !Number.isFinite(line.credit) || line.debit < 0 || line.credit < 0 ||
      (line.debit > 0) === (line.credit > 0))) {
      return NextResponse.json({ error: 'Each statement line needs a date and one positive withdrawal or deposit.' }, { status: 400 });
    }
    const supplied = (balance: unknown) => balance != null && balance !== '';
    if (supplied(body.openingBalance) && supplied(body.closingBalance)) {
      const movement = lines.reduce((sum, line) => sum + line.credit - line.debit, 0);
      if (round2(Number(body.openingBalance) + movement) !== round2(Number(body.closingBalance))) {
        return NextResponse.json({ error: 'Statement opening balance plus deposits less withdrawals must equal the closing balance.' }, { status: 400 });
      }
    }
    db.run('BEGIN');
    transaction = db;
    if (!upsert(db, 'bank_statements', statement)) throw new Error('Could not save the statement');
    for (const line of lines) {
      if (!upsert(db, 'statement_lines', line)) throw new Error('Could not save a statement line');
    }

    db.run('COMMIT');
    transaction = undefined;
    saveDb();
    return NextResponse.json({ success: true, statement }, { status: 201 });
  } catch {
    transaction?.run('ROLLBACK');
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
