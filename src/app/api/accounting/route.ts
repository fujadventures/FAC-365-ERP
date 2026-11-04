import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf, authenticate } from '@/lib/auth';
import { getAll, createOrUpdate, deleteById, bumpDataStamp, getDataStamp } from '@/app/api/sync/store';
import {
  isBalanced, validateEntry, computeAccountBalances, computeTrialBalance,
  computePnL, computeBalanceSheet, buildFinancialStatement, round2,
} from '@/lib/accounting';
import type { ChartOfAccount, JournalEntry } from '@/types';

const ACCOUNTING_TABLES = ['chart_of_accounts', 'journal_entries'];

/* ════════════════════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════════════════════ */

async function requireAuth(req: NextRequest, roles?: string[]) {
  const auth = await authenticateCsrf(req, roles);
  if (auth instanceof NextResponse) return auth;
  return null;
}

/** journal_entries.lines is stored as a JSON string — parse it into arrays
 *  for the compute functions. Tolerates already-parsed arrays and malformed
 *  values (which become empty line lists). */
function parseEntries(raw: unknown): JournalEntry[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[]).map(e => {
    let lines: unknown = e.lines;
    if (typeof lines === 'string') {
      try { lines = JSON.parse(lines); } catch { lines = []; }
    }
    if (!Array.isArray(lines)) lines = [];
    return { ...e, lines } as unknown as JournalEntry;
  });
}

/* ════════════════════════════════════════════════════════════════════════════════
   GET — list or compute
══════════════════════════════════════════════════════════════════════════════════ */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const action = searchParams.get('action') || 'list';
  const table = searchParams.get('table');

  // List a table (generic CRUD)
  if (action === 'list' && table && ACCOUNTING_TABLES.includes(table)) {
    const data = await getAll(table);
    return NextResponse.json(data);
  }

  // Trial balance
  if (action === 'trial-balance') {
    const accounts = (await getAll('chart_of_accounts')) as unknown as ChartOfAccount[];
    const entries = parseEntries(await getAll('journal_entries'));
    const tb = computeTrialBalance(accounts, entries);
    return NextResponse.json(tb);
  }

  // Profit & Loss
  if (action === 'pnl') {
    const periodStart = searchParams.get('from') || '';
    const periodEnd = searchParams.get('to') || '';
    const accounts = (await getAll('chart_of_accounts')) as unknown as ChartOfAccount[];
    const entries = parseEntries(await getAll('journal_entries'));
    const pnl = computePnL(accounts, entries, periodStart, periodEnd);
    return NextResponse.json(pnl);
  }

  // Balance sheet
  if (action === 'balance-sheet') {
    const asOf = searchParams.get('asOf') || new Date().toISOString().slice(0, 10);
    const accounts = (await getAll('chart_of_accounts')) as unknown as ChartOfAccount[];
    const entries = parseEntries(await getAll('journal_entries'));
    const bs = computeBalanceSheet(accounts, entries, asOf);
    return NextResponse.json(bs);
  }

  // Data revision stamp (for frontend sync)
  if (action === 'stamp') {
    return NextResponse.json(getDataStamp());
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

/* ════════════════════════════════════════════════════════════════════════════════
   POST — create / post journal entry
══════════════════════════════════════════════════════════════════════════════════ */

export async function POST(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin', 'Manager', 'admin']);
  if (err) return err;
  try {
    const body = await req.json();
    const { action, table, data } = body;

    // Generic create for chart_of_accounts
    if (action === 'create' && table === 'chart_of_accounts' && data) {
      const acct = data as unknown as ChartOfAccount;
      if (!acct.code || !acct.name || !acct.type) {
        return NextResponse.json({ error: 'code, name and type are required' }, { status: 400 });
      }
      if (!acct.id) acct.id = `ACCT-${Date.now().toString(36).toUpperCase()}`;
      if (acct.openingBalance == null) acct.openingBalance = 0;
      acct.createdAt = acct.createdAt || new Date().toISOString();
      acct.updatedAt = new Date().toISOString();
      acct.isActive = acct.isActive !== false;
      const ok = await createOrUpdate(table, acct as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save account' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: acct.id });
    }

    // Post a journal entry (with double-entry validation)
    if (action === 'post-entry' && table === 'journal_entries' && data) {
      const entry = data as unknown as JournalEntry;
      if (!entry.id) entry.id = `JE-${Date.now().toString(36).toUpperCase()}`;
      if (!entry.entryNo) entry.entryNo = entry.id;
      entry.createdAt = entry.createdAt || new Date().toISOString();
      entry.status = 'Draft';

      const validation = validateEntry(entry);
      if (!validation.ok) {
        return NextResponse.json({ error: validation.errors.join(' ') }, { status: 400 });
      }

      // If explicitly posted, verify balance and mark posted
      if (data.postNow) {
        if (!isBalanced(entry)) {
          return NextResponse.json({ error: 'Cannot post unbalanced journal entry' }, { status: 400 });
        }
        entry.status = 'Posted';
        entry.postedAt = new Date().toISOString();
        entry.totalDebit = round2(entry.lines.reduce((s, l) => s + l.debit, 0));
        entry.totalCredit = round2(entry.lines.reduce((s, l) => s + l.credit, 0));
      } else {
        entry.totalDebit = round2(entry.lines.reduce((s, l) => s + l.debit, 0));
        entry.totalCredit = round2(entry.lines.reduce((s, l) => s + l.credit, 0));
      }

      entry.updatedAt = new Date().toISOString();
      const ok = await createOrUpdate(table, entry as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save journal entry' }, { status: 500 });
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id: entry.id, status: entry.status });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

/* ════════════════════════════════════════════════════════════════════════════════
   DELETE
══════════════════════════════════════════════════════════════════════════════════ */

export async function DELETE(req: NextRequest) {
  const err = await requireAuth(req, ['Super Admin']);
  if (err) return err;
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  const id = searchParams.get('id');
  if (!table || !ACCOUNTING_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const result = await deleteById(table, id);
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
