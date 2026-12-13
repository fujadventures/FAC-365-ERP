import {NextRequest,NextResponse} from 'next/server';
import {authenticateFinance,authenticateFinanceCsrf} from '@/lib/finance-access';
import {getDb,saveDb,upsert} from '@/lib/db';
import {rows,findAccountByCode,postingLedgers,postJournalEntry} from '@/lib/finance-store';
import {isFinancePostingLocked} from '@/lib/finance-close';
import {budgetCodec,pettyCodec} from '@/lib/finance-datasets';
import {canProcessPurchase,selectFinanceBudget} from '@/lib/finance-purchase-posting';
import {bumpDataStamp} from '@/app/api/sync/store';
import {findPettyDuplicate,pettyLimitFor,pettyMonthOf,type PettyStatus} from '@/lib/petty-cash-policy';
import {readPettyCashLedger} from '@/lib/petty-cash-ledger';
import {PETTY_CASH_CODE} from '@/lib/finance-codes';
import type {PettyCashEntry} from '@/types';
import type {SqlJsDatabase} from '@/lib/finance-store';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const nowIso = () => new Date().toISOString().slice(0, 16).replace('T', ' ');
const entryStatus = (e: PettyCashEntry): PettyStatus => e.status ?? 'Approved';

function loadEntry(db: SqlJsDatabase, id: string): PettyCashEntry | null {
  const raw = rows<Record<string, unknown>>(db, 'finance_petty_cash').find(r => r.id === id && !r.isDeleted);
  return raw ? pettyCodec.fromRow(raw) : null;
}

/** Validate the ledger side and post the double-entry + budget commitment. */
function postEntry(db: SqlJsDatabase, username: string, entry: PettyCashEntry): string {
  const petty = findAccountByCode(db, PETTY_CASH_CODE);
  const account = postingLedgers(db)
    .find(a => (a.id === entry.ledgerAccountId || a.code === entry.ledgerAccountId) && Number(a.isActive) === 1);
  if (!petty) {
    throw new Error(`The petty-cash ledger account (${PETTY_CASH_CODE}) is not configured. Add it in Accounting → Chart of Accounts.`);
  }
  if (!account || account.id === petty.id) {
    throw new Error('Select a funding account that is different from the petty-cash account. Add a bank account in Accounting → Chart of Accounts if the list is empty.');
  }
  if (entry.type === 'expense' && account.type !== 'Expense') throw new Error('Select an expense ledger account.');
  if (entry.type === 'topup' && !['Asset', 'Equity'].includes(String(account.type))) {
    throw new Error('Select a funding bank/asset account, or an equity account for an opening balance.');
  }
  const amount = Math.round(Number(entry.amount) * 100) / 100;
  const budgets = rows<Record<string, unknown>>(db, 'finance_budgets')
    .filter(r => !r.isDeleted).map(budgetCodec.fromRow);
  const budget = entry.type === 'expense'
    ? selectFinanceBudget(budgets, String(entry.department || ''), entry.date)
    : null;
  if (budget && budget.remainingAmount < amount) throw new Error('The department budget has insufficient funds.');
  const journal = postJournalEntry(db, {
    date: entry.date,
    reference: 'PETTY:' + entry.id,
    description: entry.description,
    createdBy: username,
    lines: entry.type === 'expense'
      ? [{ accountId: String(account.id), debit: amount, credit: 0 }, { accountId: petty.id, debit: 0, credit: amount }]
      : [{ accountId: petty.id, debit: amount, credit: 0 }, { accountId: String(account.id), debit: 0, credit: amount }],
  });
  if (!journal) throw new Error('Petty-cash journal could not be posted.');
  const row = pettyCodec.toRow({ ...entry, amount });
  if (!upsert(db, 'finance_petty_cash', row)) throw new Error('Petty-cash entry could not be saved.');
  if (budget) {
    const updated = {
      ...budget,
      usedAmount: budget.usedAmount + amount,
      remainingAmount: budget.remainingAmount - amount,
      purchasePostingVersion: (budget.purchasePostingVersion || 0) + 1,
    };
    if (!upsert(db, 'finance_budgets', budgetCodec.toRow(updated))) throw new Error('Budget update failed.');
  }
  return row.id as string;
}

export async function GET(req: NextRequest) {
  const auth = await authenticateFinance(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const ledger = readPettyCashLedger(db);
  const records = rows<Record<string, unknown>>(db, 'finance_petty_cash').filter(row => !row.isDeleted).map(pettyCodec.fromRow);
  const byId = new Map(records.map(record => [record.id, record]));
  const matched = new Set<string>();
  const posted = ledger.movements.flatMap(({ entry, debit, credit }) => {
    const record = !entry.reversalOf && entry.reference?.startsWith('PETTY:') ? byId.get(entry.reference.slice(6)) : undefined;
    return ([['topup', debit], ['expense', credit]] as const).flatMap(([type, amount]) => {
      if (!amount) return [];
      const original = record?.type === type && record.id && !matched.has(record.id) ? record : undefined;
      if (original?.id) matched.add(original.id);
      const row: PettyCashEntry = {
        ...(original || { receiptNo: '', category: entry.reversalOf ? 'Reversal' : 'Voucher' }),
        id: original?.id || `${entry.id}:${type}`, date: entry.date, type, amount, description: entry.description,
        status: 'Approved', ledgerPosted: true, fromVoucher: !original, voucherReference: entry.reference || entry.entryNo || entry.id,
      };
      return [row];
    });
  });
  const unposted = records.filter(record => !record.id || !matched.has(record.id)).map(record => ({ ...record, ledgerPosted: false }));
  return NextResponse.json({ entries: [...posted, ...unposted], openingBalance: ledger.openingBalance, balance: ledger.balance });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateFinanceCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => null);
  const db = await getDb();
  let transaction = false;
  const actor = auth.user.name || auth.username;
  try {
    const action = String(body?.action || 'create');

    /* ── Approve a pending expense ─────────────────────────────────────── */
    if (action === 'approve') {
      if (!canProcessPurchase(auth.user)) {
        return NextResponse.json({ error: 'Only a Finance manager or administrator can approve petty cash.' }, { status: 403 });
      }
      const entry = loadEntry(db, String(body?.id || ''));
      if (!entry) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 });
      if (entryStatus(entry) !== 'Pending Approval') {
        return NextResponse.json({ error: 'Only pending entries can be approved.' }, { status: 409 });
      }
      if (isFinancePostingLocked(db, entry.date)) {
        return NextResponse.json({ error: 'The posting period is locked.' }, { status: 409 });
      }
      const availableCash = readPettyCashLedger(db).balance;
      if (entry.type === 'expense' && entry.amount > availableCash + 0.001) {
        return NextResponse.json({error:'Insufficient recorded petty cash to approve this expense.'},{status:409});
      }
      const approved: PettyCashEntry = {
        ...entry,
        status: 'Approved',
        approvedBy: actor,
        approvedDate: nowIso(),
      };
      db.run('BEGIN'); transaction = true;
      const id = postEntry(db, auth.username, approved);
      db.run('COMMIT'); transaction = false;
      saveDb(); bumpDataStamp('finance_budgets', 'finance_petty_cash', 'journal_entries');
      return NextResponse.json({ success: true, row: pettyCodec.toRow(approved), id });
    }

    /* ── Reject a pending expense ──────────────────────────────────────── */
    if (action === 'reject') {
      if (!canProcessPurchase(auth.user)) {
        return NextResponse.json({ error: 'Only a Finance manager or administrator can reject petty cash.' }, { status: 403 });
      }
      const entry = loadEntry(db, String(body?.id || ''));
      if (!entry) return NextResponse.json({ error: 'Entry not found.' }, { status: 404 });
      if (entryStatus(entry) !== 'Pending Approval') {
        return NextResponse.json({ error: 'Only pending entries can be rejected.' }, { status: 409 });
      }
      const rejected: PettyCashEntry = {
        ...entry,
        status: 'Rejected',
        rejectionReason: String(body?.reason || '').slice(0, 500),
        approvedBy: actor,
        approvedDate: nowIso(),
      };
      if (!upsert(db, 'finance_petty_cash', pettyCodec.toRow(rejected))) {
        return NextResponse.json({ error: 'Entry could not be rejected.' }, { status: 500 });
      }
      saveDb(); bumpDataStamp('finance_petty_cash');
      return NextResponse.json({ success: true, row: pettyCodec.toRow(rejected), id: rejected.id });
    }

    /* ── Create / submit ───────────────────────────────────────────────── */
    if (!body?.id || !['topup', 'expense'].includes(body.type)
      || !Number.isFinite(Number(body.amount)) || Number(body.amount) <= 0
      || !String(body.description || '').trim()) {
      return NextResponse.json({ error: 'Record ID, description and positive amount are required.' }, { status: 400 });
    }
    const existing = loadEntry(db, String(body.id));
    if (existing) {
      if (existing.type !== body.type || Math.abs(Number(existing.amount) - Number(body.amount)) > 0.001) {
        return NextResponse.json({error:'This entry ID already belongs to a different transaction.'},{status:409});
      }
      return NextResponse.json({success:true,row:pettyCodec.toRow(existing)});
    }
    const date = String(body.date || new Date().toISOString().slice(0, 10));
    if (!DATE_RE.test(date)) return NextResponse.json({ error: 'Date must be YYYY-MM-DD.' }, { status: 400 });
    if (date > new Date().toISOString().slice(0, 10)) {
      return NextResponse.json({ error: 'The date cannot be in the future.' }, { status: 400 });
    }
    if (body.type === 'topup' && !String(body.custodian || '').trim()) {
      return NextResponse.json({ error: 'Name the custodian holding the float.' }, { status: 400 });
    }
    if (body.type === 'topup' && !canProcessPurchase(auth.user)) {
      return NextResponse.json({ error: 'Only a Finance manager or administrator can replenish petty cash.' }, { status: 403 });
    }
    if (!String(body.ledgerAccountId || '').trim()) {
      return NextResponse.json({ error: 'Select the ledger account for this entry.' }, { status: 400 });
    }

    // A signed-off month is frozen until its reconciliation is reopened.
    const reconciliation = rows<Record<string, unknown>>(db, 'finance_petty_reconciliations')
      .find(r => !r.isDeleted && r.month === pettyMonthOf(date) && String(r.signedOffBy || '').trim());
    if (reconciliation) {
      return NextResponse.json({ error: 'This month is reconciled and signed off. Reopen it before recording new entries.' }, { status: 409 });
    }
    if (isFinancePostingLocked(db, date)) {
      return NextResponse.json({ error: 'The posting period is locked.' }, { status: 409 });
    }

    const amount = Math.round(Number(body.amount) * 100) / 100;
    const ledger = rows<Record<string, unknown>>(db, 'finance_petty_cash')
      .filter(r => !r.isDeleted).map(pettyCodec.fromRow);

    if (body.type === 'expense') {
      const limit = pettyLimitFor(String(body.category || ''));
      if (amount > limit) {
        return NextResponse.json({
          error: `The ${body.category || 'selected category'} limit is AED ${limit.toLocaleString()} per transaction.`,
        }, { status: 409 });
      }
      const duplicate = findPettyDuplicate(ledger, {
        id: body.id, type: body.type, receiptNo: String(body.receiptNo || ''),
        amount, receiptHash: String(body.receiptHash || ''),
      });
      if (duplicate) {
        return NextResponse.json({
          error: `This receipt is already recorded on ${duplicate.date} as "${duplicate.description}".`,
        }, { status: 409 });
      }
    }

    const balance = readPettyCashLedger(db).balance;
    if (body.type === 'expense' && amount > balance + 0.001) {
      return NextResponse.json({
        error: 'Insufficient recorded petty cash. Reconcile the opening balance using a documented top-up first.',
      }, { status: 409 });
    }

    // Employees submit for approval; a Finance manager/admin posts immediately.
    const needsApproval = body.type === 'expense' && !canProcessPurchase(auth.user);
    const entry: PettyCashEntry = {
      ...body,
      amount,
      date,
      status: needsApproval ? 'Pending Approval' : 'Approved',
      submittedBy: String(body.submittedBy || actor),
      ...(needsApproval ? {} : { approvedBy: actor, approvedDate: nowIso() }),
    };

    if (needsApproval) {
      if (!upsert(db, 'finance_petty_cash', pettyCodec.toRow(entry))) {
        return NextResponse.json({ error: 'Petty-cash request could not be saved.' }, { status: 500 });
      }
      saveDb(); bumpDataStamp('finance_petty_cash');
      return NextResponse.json({ success: true, row: pettyCodec.toRow(entry) });
    }

    db.run('BEGIN'); transaction = true;
    postEntry(db, auth.username, entry);
    db.run('COMMIT'); transaction = false;
    saveDb(); bumpDataStamp('finance_budgets', 'finance_petty_cash', 'journal_entries');
    return NextResponse.json({ success: true, row: pettyCodec.toRow(entry) });
  } catch (e) {
    if (transaction) db.run('ROLLBACK');
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Petty-cash save failed.' }, { status: 409 });
  }
}
