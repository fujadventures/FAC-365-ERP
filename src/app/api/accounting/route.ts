import {assertVATJournalUnlocked} from '@/lib/vat-metadata';
import { issueDocumentNumber, VOUCHER_CODES, voucherKindFromReference, type FacVoucherKind } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinanceCsrf as authenticateCsrf,authenticateFinance as authenticate} from '@/lib/finance-access';
import { getAll, createOrUpdate, deleteById, bumpDataStamp, getDataStamp } from '@/app/api/sync/store';
import {
  isBalanced, validateEntry, computeAccountBalances, computeTrialBalance,
  computePnL, computeBalanceSheet, buildFinancialStatement, round2, isPayablesJournal,
} from '@/lib/accounting';
import { getDb, queryById, saveDb, upsert, remove } from '@/lib/db';
import { rows, newId, type LedgerRow } from '@/lib/finance-store';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { validateAccountCandidate, isPostableAccount } from '@/lib/account-validation';
import { writeAudit } from '@/lib/audit-store';
import { dubaiDate } from '@/lib/department-kpis';
import type { ChartOfAccount, JournalEntry } from '@/types';

const ACCOUNTING_TABLES = ['chart_of_accounts', 'ledgers', 'journal_entries'];

/* ════════════════════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════════════════════ */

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

/**
 * Posting accounts are ledgers, never chart-of-accounts rows. Older databases
 * fall back to the chart so historical installs keep reporting until the
 * ledger back-fill has run.
 */
function postingAccounts(coa: Record<string, unknown>[], ledgers: Record<string, unknown>[]): ChartOfAccount[] {
  if (!ledgers.length) return coa as unknown as ChartOfAccount[];
  return ledgers.map(ledger => ({
    id: String(ledger.id || ''),
    code: String(ledger.code || ''),
    name: String(ledger.name || ''),
    nameAr: String(ledger.nameAr || ''),
    type: String(ledger.type || 'Asset') as ChartOfAccount['type'],
    parentId: '',
    usageType: 'Posting',
    currency: String(ledger.currency || 'AED'),
    description: String(ledger.description || ''),
    openingBalance: Number(ledger.openingBalance) || 0,
    isActive: Number(ledger.isActive ?? 1) !== 0,
    createdBy: String(ledger.createdBy || ''),
    createdAt: String(ledger.createdAt || ''),
    updatedAt: String(ledger.updatedAt || ''),
  }));
}

async function loadPostingAccounts(): Promise<ChartOfAccount[]> {
  const [coa, ledgers] = await Promise.all([
    getAll('chart_of_accounts') as Promise<Record<string, unknown>[]>,
    getAll('ledgers') as Promise<Record<string, unknown>[]>,
  ]);
  return postingAccounts(coa || [], ledgers || []);
}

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

  // Trial balance — built from operational ledgers only.
  if (action === 'trial-balance') {
    const accounts = await loadPostingAccounts();
    const entries = parseEntries(await getAll('journal_entries'));
    const tb = computeTrialBalance(accounts, entries);
    return NextResponse.json(tb);
  }

  // Profit & Loss — built from operational ledgers only.
  if (action === 'pnl') {
    const periodStart = searchParams.get('from') || '';
    const periodEnd = searchParams.get('to') || '';
    const accounts = await loadPostingAccounts();
    const entries = parseEntries(await getAll('journal_entries'));
    const pnl = computePnL(accounts, entries, periodStart, periodEnd);
    return NextResponse.json(pnl);
  }

  // Balance sheet — built from operational ledgers only.
  if (action === 'balance-sheet') {
    const asOf = searchParams.get('asOf') || new Date().toISOString().slice(0, 10);
    const accounts = await loadPostingAccounts();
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
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const canPost = canProcessPurchase(auth.user);
  if (!canPost && auth.user.dept !== 'Finance') {
    return NextResponse.json({ error: 'Finance access is required.' }, { status: 403 });
  }
  try {
    const body = await req.json();
    const { action, table, data } = body;

    // Generic create/update for chart_of_accounts
    if (action === 'create' && table === 'chart_of_accounts' && data) {
      // authenticateFinanceCsrf already limits this route to Finance staff and
      // administrators; account setup is a Finance responsibility.
      const acct = data as unknown as ChartOfAccount;
      const db = await getDb();
      const accounts = rows<ChartOfAccount>(db, 'chart_of_accounts');
      if (!acct.id) acct.id = `ACCT-${Date.now().toString(36).toUpperCase()}`;
      const existing = queryById(db, table, acct.id);
      const validation = validateAccountCandidate({
        id: acct.id, code: acct.code, name: acct.name, type: acct.type,
        parentId: acct.parentId, usageType: acct.usageType,
      }, accounts);
      if (!validation.ok) {
        return NextResponse.json({ error: validation.errors.join(' ') }, { status: 400 });
      }
      acct.code = String(acct.code).trim();
      acct.name = String(acct.name).trim();
      acct.nameAr = String(acct.nameAr ?? existing?.nameAr ?? '');
      acct.parentId = acct.parentId || '';
      acct.usageType = (acct.usageType || 'Posting') as ChartOfAccount['usageType'];
      acct.currency = acct.currency || 'AED';
      acct.description = String(acct.description ?? existing?.description ?? '');
      acct.openingBalance = acct.openingBalance == null
        ? Number(existing?.openingBalance ?? 0)
        : Number(acct.openingBalance) || 0;
      acct.createdBy = String(existing?.createdBy || (existing ? '' : auth.username) || '');
      acct.createdAt = String(existing?.createdAt || acct.createdAt || new Date().toISOString());
      acct.updatedAt = new Date().toISOString();
      acct.isActive = acct.isActive !== false;
      const ok = await createOrUpdate(table, acct as unknown as Record<string, unknown>);
      if (!ok) return NextResponse.json({ error: 'Failed to save account' }, { status: 500 });
      bumpDataStamp(table);
      await writeAudit({
        action: existing ? 'Chart Account Updated' : 'Chart Account Created',
        actor: auth.username,
        module: 'Accounting',
        target: `${acct.code} — ${acct.name}`,
        details: `${acct.type} · ${acct.usageType} · ${acct.isActive ? 'Active' : 'Inactive'}${existing ? ' · updated' : ' · created'}`,
      });
      return NextResponse.json({ success: true, id: acct.id });
    }

    if (action === 'create' && table === 'ledgers' && data) {
      const db = await getDb();
      const ledgers = rows<LedgerRow>(db, 'ledgers');
      const coa = rows<ChartOfAccount>(db, 'chart_of_accounts');
      if (!data.id) data.id = `LDG-${Date.now().toString(36).toUpperCase()}`;
      const existing = queryById(db, 'ledgers', String(data.id));
      const code = String(data.code || '').trim();
      const name = String(data.name || '').trim();
      const chartRef = String(data.chartOfAccountId || '').trim();
      const chart = coa.find(account => account.id === chartRef || account.code === chartRef);
      const errors: string[] = [];
      if (!code) errors.push('Ledger code is required.');
      if (!name) errors.push('Ledger name is required.');
      if (!chart) errors.push('Select the related chart of accounts.');
      if (chart && !existing && Number(chart.isActive ?? 1) === 0) errors.push('The selected chart of accounts is inactive.');
      if (code && ledgers.some(ledger => ledger.id !== String(data.id) && String(ledger.code).trim().toLowerCase() === code.toLowerCase())) {
        errors.push(`Ledger code ${code} is already used by “${ledgers.find(ledger => String(ledger.code).trim().toLowerCase() === code.toLowerCase())?.name}”.`);
      }
      if (errors.length) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });

      const now = new Date().toISOString();
      const ledger = {
        id: String(data.id),
        code,
        name,
        nameAr: String(data.nameAr ?? existing?.nameAr ?? ''),
        type: String(chart!.type),
        chartOfAccountId: String(chart!.id),
        currency: String(data.currency || existing?.currency || 'AED'),
        description: String(data.description ?? existing?.description ?? ''),
        openingBalance: data.openingBalance == null
          ? Number(existing?.openingBalance ?? 0)
          : Number(data.openingBalance) || 0,
        isActive: data.isActive === false ? 0 : 1,
        createdBy: String(existing?.createdBy || (existing ? '' : auth.username) || ''),
        createdAt: String(existing?.createdAt || now),
        updatedAt: now,
      };
      const ok = await createOrUpdate('ledgers', ledger);
      if (!ok) return NextResponse.json({ error: 'Failed to save ledger' }, { status: 500 });
      bumpDataStamp('ledgers');
      await writeAudit({
        action: existing ? 'Ledger Updated' : 'Ledger Created',
        actor: auth.username,
        module: 'Accounting',
        target: `${ledger.code} — ${ledger.name}`,
        details: `${ledger.type} · linked to ${chart!.code} ${chart!.name} · ${ledger.isActive ? 'Active' : 'Inactive'}${existing ? ' · updated' : ' · created'}`,
      });
      return NextResponse.json({ success: true, id: ledger.id });
    }

    if (table === 'journal_entries' && data && ['post-entry', 'reverse-entry'].includes(action)) {
      const db = await getDb();
      const existing = data.id ? queryById(db, table, String(data.id)) : null;
      const reversal = action === 'reverse-entry';
      const posting = reversal || data.postNow === true;
      if (posting && !canPost) return NextResponse.json({ error: 'Only a Finance manager or administrator can post journals.' }, { status: 403 });

      if (reversal && (existing?.status !== 'Posted' || existing.reversalOf)) {
        return NextResponse.json({ error: 'Only a posted journal can be reversed.' }, { status: 409 });
      }
      if (reversal && isPayablesJournal(String(existing?.id))) {
        return NextResponse.json({ error: 'Supplier bill reversals must be recorded from Payables to keep the supplier balance in sync.' }, { status: 409 });
      }
      if (reversal && db.exec('SELECT 1 FROM journal_entries WHERE reversalOf = ? LIMIT 1', [String(data.id)]).length) {
        return NextResponse.json({ error: 'This journal already has a reversal.' }, { status: 409 });
      }
      if (!reversal && existing?.status === 'Posted' && posting) {
        return NextResponse.json({ success: true, id: existing.id, status: existing.status });
      }
      if (!reversal && existing && existing.status !== 'Draft') {
        return NextResponse.json({ error: 'Only drafts can be edited.' }, { status: 409 });
      }
      if (!canPost && existing && existing.createdBy !== auth.username) {
        return NextResponse.json({ error: 'Only the journal creator can edit this draft.' }, { status: 403 });
      }

      const source = reversal || (existing && posting) ? parseEntries([existing])[0] : data as JournalEntry;
      const entryDate = source && new Date(source.date + 'T00:00:00Z');
      if (!source || !Array.isArray(source.lines) || !entryDate || !Number.isFinite(entryDate.getTime()) ||
        entryDate.toISOString().slice(0, 10) !== source.date) {
        return NextResponse.json({ error: 'A valid journal date and lines are required.' }, { status: 400 });
      }
      const date = reversal ? dubaiDate() : source.date;
      if (posting && isFinancePostingLocked(db, date)) {
        return NextResponse.json({ error: 'This journal date is in a locked fiscal period.' }, { status: 409 });
      }
      // Journal lines post to operational ledgers. Chart-of-accounts rows are
      // classification only; legacy lines are still resolvable because the
      // ledger back-fill reuses the original account ids.
      const ledgerRows = rows<LedgerRow>(db, 'ledgers');
      const accounts = rows<ChartOfAccount>(db, 'chart_of_accounts');
      const mappedLines: JournalEntry['lines'] = [];
      for (const line of source.lines) {
        const ledger = ledgerRows.find(item => item.id === line.accountId || item.code === line.accountId);
        const account = ledger || accounts.find(item => item.id === line.accountId || item.code === line.accountId);
        if (!account || !Number.isFinite(line.debit) ||
          !Number.isFinite(line.credit) || line.debit < 0 || line.credit < 0) {
          return NextResponse.json({ error: 'Each line needs an available ledger and valid debit or credit.' }, { status: 400 });
        }
        // New postings must target an active ledger. Reversals are allowed to
        // reference the original account state.
        if (!reversal) {
          if (ledger) {
            if (Number(ledger.isActive ?? 1) === 0) {
              return NextResponse.json({ error: `Ledger ${ledger.code} — ${ledger.name} is inactive and cannot receive journal postings.` }, { status: 400 });
            }
          } else if (!isPostableAccount(account as ChartOfAccount, accounts)) {
            const reason = Number((account as ChartOfAccount).isActive) === 0 ? 'inactive' : 'a group account';
            return NextResponse.json({
              error: `Account ${account.code} — ${account.name} is ${reason} and cannot receive journal postings.`,
            }, { status: 400 });
          }
        }
        mappedLines.push({
          accountId: String(account.id), accountCode: String(account.code), accountName: String(account.name),
          debit: round2(reversal ? line.credit : line.debit), credit: round2(reversal ? line.debit : line.credit),
          description: line.description,
        });
      }
      const id = reversal ? newId('JE-REV') : String(source.id || newId('JE'));
      const timestamp = new Date().toISOString();
      if(posting)assertVATJournalUnlocked(db,date,mappedLines);
      const candidate = String(existing?.voucherKind || source.voucherKind || '');
      const voucherKind = Object.hasOwn(VOUCHER_CODES, candidate) ? candidate as FacVoucherKind
        : voucherKindFromReference(source.reference) || 'journal';
      const entry: JournalEntry = {
        id, voucherKind, entryNo: reversal ? id : String(existing?.entryNo || id), date, lines: mappedLines,
        reference: reversal ? 'REV-' + (source.reference || source.id) : source.reference,
        description: reversal ? 'Reversal of ' + (source.description || source.id) : source.description,
        status: posting ? 'Posted' : 'Draft',
        createdBy: !reversal && existing ? String(existing.createdBy || auth.username) : auth.username,
        createdAt: !reversal && existing ? String(existing.createdAt || timestamp) : timestamp,
        postedAt: posting ? timestamp : undefined,
        totalDebit: round2(mappedLines.reduce((sum, line) => sum + line.debit, 0)),
        totalCredit: round2(mappedLines.reduce((sum, line) => sum + line.credit, 0)),
      };
      const validation = validateEntry(entry);
      if (!validation.ok || !entry.totalDebit || !isBalanced(entry)) {
        return NextResponse.json({ error: validation.errors.join(' ') || 'Enter a positive balanced amount.' }, { status: 400 });
      }
      if (posting) entry.entryNo = issueDocumentNumber(db, reversal ? 'JV' : VOUCHER_CODES[voucherKind], date, 'journal:' + id);
      if (!upsert(db, table, { ...entry, reversalOf: reversal ? source.id : '',
        postedBy: posting ? auth.username : '', attachments: !reversal && !posting && Array.isArray(data.attachments) ? data.attachments : existing && !reversal ? existing.attachments : '[]',
      })) return NextResponse.json({ error: 'Failed to save journal entry.' }, { status: 500 });
      saveDb();
      bumpDataStamp(table);
      return NextResponse.json({ success: true, id, status: entry.status, entryNo: entry.entryNo });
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
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { searchParams } = new URL(req.url);
  const table = searchParams.get('table');
  const id = searchParams.get('id');
  if (!table || !ACCOUNTING_TABLES.includes(table) || !id) {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const db = await getDb();
  if (table === 'journal_entries') {
    if (queryById(db, table, id)?.status !== 'Draft') {
      return NextResponse.json({ error: 'Only draft journals can be deleted.' }, { status: 409 });
    }
    const success = remove(db, table, id);
    if (success) { saveDb(); bumpDataStamp(table); }
    return NextResponse.json({ success });
  }
  if (table === 'ledgers') {
    const ledger = queryById(db, 'ledgers', id);
    if (!ledger) return NextResponse.json({ error: 'Ledger not found' }, { status: 404 });
    const code = String(ledger.code || '');
    const SYSTEM = new Set([
      '1000', '1010', '1050', '1100', '1200', '1300', '1310', '1500', '1590',
      '2000', '2100', '2210', '3000', '3100', '4000', '4100', '4200',
      '5000', '5100', '5200', '5300', '5400', '5450', '5600',
    ]);
    if (SYSTEM.has(code)) {
      return NextResponse.json({ error: 'This is a system ledger. Deactivate it instead of deleting.' }, { status: 409 });
    }
    const used = rows<Record<string, unknown>>(db, 'journal_entries').some(entry => {
      try {
        const lines = JSON.parse(String(entry.lines || '[]'));
        return Array.isArray(lines) && lines.some((line: { accountId?: string }) => line.accountId === id);
      } catch { return false; }
    });
    if (used) {
      return NextResponse.json({ error: 'This ledger already has transactions. Deactivate it instead.' }, { status: 409 });
    }
    let bankLinked = false;
    try {
      bankLinked = rows<Record<string, unknown>>(db, 'bank_accounts').some(bank => bank.glAccountId === id);
    } catch { bankLinked = false; }
    if (bankLinked) {
      return NextResponse.json({ error: 'This ledger is linked to a bank account. Unlink it before deleting.' }, { status: 409 });
    }
    const success = remove(db, 'ledgers', id);
    if (success) {
      saveDb();
      bumpDataStamp(table);
      await writeAudit({
        action: 'Ledger Deleted',
        actor: auth.username,
        module: 'Accounting',
        target: `${code} — ${String(ledger.name || '')}`,
      });
    }
    return NextResponse.json({ success });
  }
  if (table === 'chart_of_accounts') {
    const account = queryById(db, 'chart_of_accounts', id);
    if (!account) return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    const code = String(account.code || '');
    const SYSTEM = new Set([
      '1000', '1010', '1050', '1100', '1200', '1300', '1310', '1500', '1590',
      '2000', '2100', '2210', '3000', '3100', '4000', '4100', '4200',
      '5000', '5100', '5200', '5300', '5400', '5450', '5600',
    ]);
    if (SYSTEM.has(code)) {
      return NextResponse.json({ error: 'This is a system account. Deactivate it instead of deleting.' }, { status: 409 });
    }
    const linkedLedger = rows<Record<string, unknown>>(db, 'ledgers')
      .find(ledger => String(ledger.chartOfAccountId || '') === id);
    if (linkedLedger) {
      return NextResponse.json({ error: `This chart account is linked to ledger ${String(linkedLedger.code)} — ${String(linkedLedger.name)}. Remove or relink the ledger first.` }, { status: 409 });
    }
    const used = rows<Record<string, unknown>>(db, 'journal_entries').some(entry => {
      try {
        const lines = JSON.parse(String(entry.lines || '[]'));
        return Array.isArray(lines) && lines.some((line: { accountId?: string }) => line.accountId === id);
      } catch { return false; }
    });
    if (used) {
      return NextResponse.json({ error: 'This account already has ledger transactions. Archive it instead.' }, { status: 409 });
    }
    let bankLinked = false;
    try {
      bankLinked = rows<Record<string, unknown>>(db, 'bank_accounts').some(bank => bank.glAccountId === id);
    } catch { bankLinked = false; }
    if (bankLinked) {
      return NextResponse.json({ error: 'This account is linked to a bank account. Unlink it before deleting.' }, { status: 409 });
    }
    const children = rows<Record<string, unknown>>(db, 'chart_of_accounts')
      .filter(item => String(item.parentId || '') === id);
    if (children.length) {
      return NextResponse.json({ error: 'This account has sub-accounts. Move or delete them before deleting the parent.' }, { status: 409 });
    }
    const success = remove(db, 'chart_of_accounts', id);
    if (success) {
      saveDb();
      bumpDataStamp(table);
      await writeAudit({
        action: 'Chart Account Deleted',
        actor: auth.username,
        module: 'Accounting',
        target: `${code} — ${String(account.name || '')}`,
      });
    }
    return NextResponse.json({ success });
  }
  const result = await deleteById(table, id);
  bumpDataStamp(table);
  return NextResponse.json({ success: result });
}
