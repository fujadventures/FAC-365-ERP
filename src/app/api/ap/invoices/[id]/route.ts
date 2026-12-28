import {saveInvoiceVATMeta,readVATMeta,assertVATUnlocked,invoiceVATMeta} from '@/lib/vat-metadata';
import { pickApprover } from '@/lib/approval-engine';
import {invoiceVATCode} from '@/lib/vat-codes';
import { cents, eventBudgetHold } from '@/lib/event-finance';
import { issueDocumentNumber } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, queryById, upsert, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { budgetCodec } from '@/lib/finance-datasets';
import { billKey, billKeyOf, canProcessPurchase } from '@/lib/finance-purchase-posting';
import { openPartBills, partsPosted } from '@/lib/goods-receipt';
import type { BudgetHistoryEntry, FinanceBudget } from '@/types';
import { round2 } from '@/lib/accounting';
import { dubaiDate } from '@/lib/department-kpis';
import {
  rows, num, str, newId, today, nowIso, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type SupplierInvoiceRow, type SupplierInvoiceLineRow,
  type SupplierPaymentAllocationRow,
  type ChartOfAccountRow, type JournalEntryRow,
} from '@/lib/finance-store';

function findInvoice(db: SqlJsDatabase, id: string): SupplierInvoiceRow | null {
  return rows<SupplierInvoiceRow>(db, 'supplier_invoices').find(i => str(i.id) === id) || null;
}

function paidFor(db: SqlJsDatabase, invoiceId: string): number {
  return rows<SupplierPaymentAllocationRow>(db, 'supplier_payment_allocations')
    .filter(a => str(a.invoiceId) === invoiceId)
    .reduce((s, a) => s + num(a.amount), 0);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();
  const invoice = findInvoice(db, id);
  if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

  const lines = rows<SupplierInvoiceLineRow>(db, 'supplier_invoice_lines')
    .filter(l => str(l.invoiceId) === id);
  const paidAmount = paidFor(db, id);
  return NextResponse.json({
    ...invoice,
    lines: lines.map(line=>invoiceVATMeta(db,'supplier_invoices',line as unknown as Record<string,unknown>)),
    paidAmount,
    balance: Math.round((num(invoice.totalAmount) - paidAmount) * 100) / 100,
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();
  const invoice = findInvoice(db, id);
  if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
  if (!['Draft', 'Cancelled'].includes(str(invoice.status))) {
    return NextResponse.json(
      { error: 'Only Draft or Cancelled invoices can be deleted' }, { status: 409 });
  }
  db.run(`DELETE FROM supplier_invoice_lines WHERE invoiceId = ?`, [id]);
  db.run(`DELETE FROM supplier_payment_allocations WHERE invoiceId = ?`, [id]);
  db.run(`DELETE FROM supplier_invoices WHERE id = ?`, [id]);
  saveDb();
  return NextResponse.json({ success: true });
}

/**
 * PATCH — the invoice's comment thread. Additive: the design's Payables drawer
 * has a Comments tab, and comments belong to the invoice record.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  try {
    const body = await req.json();
    const db = await getDb();
    const invoice = findInvoice(db, id);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    db.run('UPDATE supplier_invoices SET comments = ? WHERE id = ?', [String(body.comments ?? ''), id]);
    saveDb();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

const VALID_TRANSITIONS: Record<string, string[]> = {  submit: ['Draft'],
  approve: ['Submitted'],
  cancel: ['Draft', 'Submitted', 'Approved', 'Partial', 'Overdue'],
};

/**
 * POST — workflow actions:
 *   submit  : Draft → Submitted
 *   approve : Submitted → Approved + post GL journal (Dr expense / Cr VAT input / Cr AP)
 *   cancel  : → Cancelled
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();

  let transactionOpen = false;
  try {
    const body = await req.json();
    const action = String(body.action || '');
    // Out of office (B4b): posting may use the authority of the Finance manager
    // being covered for. Resolved before the invoice is read (no await after).
    const poster = action === 'approve'
      ? await pickApprover({ ...auth.user, username: auth.username }, p => canProcessPurchase(p), [], { module: 'Finance', id })
      : null;
    const invoice = findInvoice(db, id);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const status = str(invoice.status);
    if (!VALID_TRANSITIONS[action]?.includes(status)) {
      return NextResponse.json(
        { error: `Cannot ${action} invoice in ${status} status` }, { status: 409 });
    }

    if(action==='approve')assertVATUnlocked(db,str(invoice.date));
    if (action === 'approve' && isFinancePostingLocked(db, str(invoice.date) || today())) {
      return NextResponse.json({ error: 'Posting date is in a locked fiscal period.' }, { status: 409 });
    }
    // A bill for a part of an order settles only that part of the reserved money.
    const requestId = billKeyOf(invoice.reference);
    const { purchaseId, part } = billKey(requestId);
    let budget: FinanceBudget | undefined;
    let commitment: BudgetHistoryEntry | undefined;
    let settled: BudgetHistoryEntry | undefined;
    if (requestId && (action === 'approve' || action === 'cancel')) {
      const posting = queryById(db, 'finance_purchase_postings', 'purchase:' + purchaseId);
      if (action === 'cancel' && queryById(db, 'finance_purchase_postings', 'purchase:' + requestId)?.actualInvoiceId === id) {
        return NextResponse.json({ error: 'This invoice posted a budget expense. Reverse the posting before cancelling the invoice.' }, { status: 409 });
      }
      if (action === 'approve') {
        if (!poster) {
          return NextResponse.json({ error: 'Only a Finance manager or administrator can post this linked invoice.' }, { status: 403 });
        }
        const purchase = queryById(db, 'purchase_requests', purchaseId);
        if (!purchase || purchase.isDeleted || !(purchase.status === 'Received' || (part && purchase.status === 'Ordered')) || posting?.action !== 'Commitment' || posting.actualInvoiceId) {
          return NextResponse.json({ error: 'The linked purchase must be received and have an open budget commitment.' }, { status: 409 });
        }
        const waiting = part ? '' : openPartBills(db, purchaseId);
        if (waiting) return NextResponse.json({ error: waiting }, { status: 409 });
        const rawBudget = queryById(db, 'finance_budgets', String(posting.budgetId));
        if (!rawBudget || rawBudget.isDeleted || invoice.currency !== 'AED') {
          return NextResponse.json({ error: 'The linked budget must exist and the supplier invoice must be in AED.' }, { status: 409 });
        }
        budget = budgetCodec.fromRow(rawBudget);
        commitment = posting as unknown as BudgetHistoryEntry;
      }
    }

    const now = nowIso();
    const updates: Record<string, string | number> = { updatedAt: now };
    let newStatus = status;

    if (action === 'submit') {
      newStatus = 'Submitted';
    }

    if (action === 'approve') {
      if (!poster) {
        return NextResponse.json({ error: 'Only a Finance manager or administrator can post supplier bills.' }, { status: 403 });
      }
      if (poster.onBehalfOf && [poster.onBehalfOf, poster.profile.name].map(v => String(v || '').toLowerCase()).includes(str(invoice.createdBy).toLowerCase())) {
        return NextResponse.json({ error: 'This bill was entered by the person you are covering for. Another Finance manager must post it.' }, { status: 403 });
      }
      const apAccount = findAccountByCode(db, GL_DEFAULTS.ap);
      const vatAccount = findAccountByCode(db, GL_DEFAULTS.vatInput);
      if (!apAccount) {
        return NextResponse.json(
          { error: `AP control account ${GL_DEFAULTS.ap} not found in Chart of Accounts` },
          { status: 400 });
      }

      const lines = rows<SupplierInvoiceLineRow>(db, 'supplier_invoice_lines')
        .filter(l => str(l.invoiceId) === id);
      if (!lines.length) {
        return NextResponse.json({ error: 'Invoice has no lines' }, { status: 400 });
      }

      const expenseAccounts = rows<ChartOfAccountRow>(db, 'chart_of_accounts')
        .filter(account => account.type === 'Expense' && Number(account.isActive) !== 0);
      const fallbackExpense = expenseAccounts.find(account => account.code === '5100') ?? expenseAccounts[0];
      const jeLines: { accountId: string; debit: number; credit: number; description: string }[] = [];
      let expenseTotal = 0;
      let recoverableTax=0,sourceTax=0;
      for (const l of lines) {
        const net = round2(num(l.quantity) * num(l.unitPrice));
        expenseTotal = round2(expenseTotal + net);
        const acct = str(l.accountId) || fallbackExpense?.id;
        if (!acct || net <= 0 || (!requestId && !expenseAccounts.some(account => account.id === acct))) {
          return NextResponse.json({ error: 'Bill lines require positive amounts and active expense accounts.' }, { status: 409 });
        }
        const meta=readVATMeta(db,'SOURCE:supplier_invoices:'+l.id);
        const rate=Number(l.vatRate??5);invoiceVATCode(meta.taxCode,rate);assertVATUnlocked(db,String(meta.taxDate||invoice.date));
        const tax=round2(net*rate/100),recover=round2(tax*Number(meta.recoverablePercent??100)/100);
        sourceTax=round2(sourceTax+tax);recoverableTax=round2(recoverableTax+recover);
        jeLines.push({ accountId: acct, debit: round2(net+tax-recover), credit: 0, description: str(l.description) });
      }
      const vatTotal = round2(num(invoice.vatAmount));
      if(Math.abs(vatTotal-sourceTax)>0.01)return NextResponse.json({error:'Bill VAT does not match its line tax codes.'},{status:409});
      const payable = round2(num(invoice.totalAmount) || expenseTotal + vatTotal);
      const rounding = round2(payable - vatTotal - expenseTotal);
      // Older bills rounded the invoice total after adding unrounded lines.
      const lastExpense = jeLines[jeLines.length - 1];
      if (Math.abs(rounding) > 0.01 * lines.length || round2(lastExpense.debit + rounding) <= 0) {
        return NextResponse.json({ error: 'Bill totals do not agree with its lines. Review the draft amounts before posting.' }, { status: 409 });
      }
      lastExpense.debit = round2(lastExpense.debit + rounding);
      expenseTotal = round2(expenseTotal + rounding);
      expenseTotal=round2(expenseTotal+vatTotal-recoverableTax);
      if (recoverableTax > 0) {
        if (!vatAccount) return NextResponse.json({ error: 'The input VAT ledger account is missing.' }, { status: 409 });
        jeLines.push({ accountId: vatAccount.id, debit: recoverableTax, credit: 0, description: 'Input VAT' });
      }
      jeLines.push({
        accountId: str(apAccount.id),
        debit: 0,
        credit: payable,
        description: `Supplier invoice ${str(invoice.invoiceNo)}`,
      });

      if (budget && commitment) {
        const share = part ? Math.min(expenseTotal, commitment.amount) : commitment.amount;
        const rest = round2(commitment.amount - share);
        const reserved = Math.round(((budget.pendingAmount || 0) - share) * 100) / 100;
        const spent = Math.round((budget.usedAmount + expenseTotal) * 100) / 100;
        const available = Math.round((budget.totalAllocated - spent - reserved) * 100) / 100;
        const eventHold = eventBudgetHold(db, budget.id, { requestId: commitment.requestId, amount: cents(partsPosted(db, purchaseId) + expenseTotal + rest) });
        if (reserved < 0 || available < eventHold || !Number.isFinite(expenseTotal) || expenseTotal <= 0) {
          return NextResponse.json({ error: 'The invoice exceeds available funds or the commitment needs reconciliation.' }, { status: 409 });
        }
        budget.pendingAmount = reserved;
        budget.usedAmount = spent;
        budget.remainingAmount = available;
        budget.purchasePostingVersion = (budget.purchasePostingVersion || 0) + 1;
        // The part gets its own line in the ledger; the commitment keeps the rest.
        settled = part ? { ...commitment, id: 'purchase:' + requestId, requestId, amount: share, description: `${commitment.description} (part ${part})` } : commitment;
        if (part) commitment.amount = rest;
        settled.actualInvoiceId = id;
        settled.actualInvoiceNo = str(invoice.invoiceNo);
        settled.actualAmount = expenseTotal;
        settled.actualDate = str(invoice.date) || today();
        settled.actualBy = auth.user.name || auth.username;
      }

      db.run('BEGIN');
      transactionOpen = true;
      if (str(invoice.invoiceNo).startsWith('DRAFT-')) {
        const official = issueDocumentNumber(db, 'PI', invoice.date, 'purchase-invoice:' + id);
        invoice.invoiceNo = official;
        updates.invoiceNo = official;
        if (settled) settled.actualInvoiceNo = official;
      }
      const jeId = postJournalEntry(db, {
        date: str(invoice.date) || today(),
        reference: `AP-${str(invoice.invoiceNo)}`,
        description: `Supplier invoice ${str(invoice.invoiceNo)}`,
        lines: jeLines,
        createdBy: auth.user.username,
        prefix: 'JE-AP',
      });
      if (!jeId) {
        if (transactionOpen) { db.run('ROLLBACK'); transactionOpen = false; }
        return NextResponse.json({ error: 'Failed to post GL journal (unbalanced?)' }, { status: 500 });
      }
      if (budget && commitment && (
        !upsert(db, 'finance_budgets', budgetCodec.toRow(budget)) ||
        !upsert(db, 'finance_purchase_postings', { ...commitment }) ||
        (settled && settled !== commitment && !upsert(db, 'finance_purchase_postings', { ...settled }))
      )) throw new Error('Could not settle the purchase commitment');
      newStatus = 'Approved';
    }

    if (action === 'cancel') {
      if (!requestId && ['Approved', 'Partial', 'Overdue'].includes(status)) {
        if (!canProcessPurchase(auth.user) || num(invoice.paidAmount) > 0 || paidFor(db, id) > 0) {
          return NextResponse.json({ error: 'Only Finance managers or administrators can cancel a posted bill, and only while it has no payments.' }, { status: 409 });
        }
        const journals = rows<JournalEntryRow>(db, 'journal_entries');
        const original = journals.filter(entry => entry.reference === `AP-${invoice.invoiceNo}` && entry.status === 'Posted');
        if (original.length !== 1) {
          return NextResponse.json({ error: 'The bill needs exactly one original posted journal before cancellation.' }, { status: 409 });
        }
        if (!journals.some(entry => entry.reversalOf === original[0].id && entry.status === 'Posted')) {
          const date = dubaiDate();
          assertVATUnlocked(db,date);
          if (isFinancePostingLocked(db, date)) {
            return NextResponse.json({ error: 'The reversal date is in a locked fiscal period.' }, { status: 409 });
          }
          const lines = JSON.parse(original[0].lines) as Pick<import('@/types').JournalLine, 'accountId' | 'debit' | 'credit' | 'description'>[];
          db.run('BEGIN');
          transactionOpen = true;
          const reversalId = postJournalEntry(db, {
            date,
            reference: 'REV-' + original[0].reference,
            description: 'Cancellation of supplier bill ' + invoice.invoiceNo,
            lines: lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })),
            createdBy: auth.user.username,
            prefix: 'JE-REV',
          });
          if (!reversalId) throw new Error('Could not post supplier bill reversal');
          db.run('UPDATE journal_entries SET reversalOf = ? WHERE id = ?', [original[0].id, reversalId]);
        }
      }
      newStatus = 'Cancelled';
    }

    updates.status = newStatus;
    const setClause = Object.keys(updates).map(k => `"${k}" = ?`).join(', ');
    db.run(
      `UPDATE supplier_invoices SET ${setClause} WHERE id = ?`,
      [...Object.values(updates), id],
    );
    if (transactionOpen) { db.run('COMMIT'); transactionOpen = false; }
    saveDb();
    if (budget && commitment) bumpDataStamp('finance_budgets', 'finance_purchase_postings', 'journal_entries');
    else if (action === 'approve' || action === 'cancel') bumpDataStamp('journal_entries');
    return NextResponse.json({ success: true, status: newStatus, budget, commitment });
  } catch (e) {
    if (transactionOpen) db.run('ROLLBACK');
    console.error(e);
    return NextResponse.json({ error: 'The supplier invoice change could not be saved.' }, { status: 500 });
  }
}
