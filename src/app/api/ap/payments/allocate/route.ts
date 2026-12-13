import { NextRequest, NextResponse } from 'next/server';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { hasOrganizationAccess } from '@/lib/access-policy';
import { getDb, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type SupplierPaymentRow, type SupplierInvoiceRow,
  type SupplierPaymentAllocationRow,
} from '@/lib/finance-store';

function paymentAllocated(db: SqlJsDatabase, paymentId: string): number {
  return rows<SupplierPaymentAllocationRow>(db, 'supplier_payment_allocations')
    .filter(a => str(a.paymentId) === paymentId)
    .reduce((s, a) => s + num(a.amount), 0);
}

function invoicePaid(db: SqlJsDatabase, invoiceId: string): number {
  return rows<SupplierPaymentAllocationRow>(db, 'supplier_payment_allocations')
    .filter(a => str(a.invoiceId) === invoiceId)
    .reduce((s, a) => s + num(a.amount), 0);
}

/** POST — allocate a supplier payment to an invoice (Dr AP / Cr Cash). */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  let transactionOpen = false;

  try {
    const body = await req.json();
    const paymentId = String(body.paymentId || '');
    const invoiceId = String(body.invoiceId || '');
    const allocationId = typeof body.allocationId === 'string' && /^[a-f0-9]{36}$/i.test(body.allocationId)
      ? `APALLOC-${body.allocationId}` : '';
    const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
    if (!paymentId || !invoiceId || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const payment = rows<SupplierPaymentRow>(db, 'supplier_payments')
      .find(p => str(p.id) === paymentId);
    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    /* Two-person rule: a second Finance manager must approve the payment
       before the GL money movement, and the approver may not execute it.
       Organisation authority (Super Admin / Management) is the trusted
       cut-through of last resort, as elsewhere in the policy layer. */
    const orgAuthority = hasOrganizationAccess({ role: auth.user.role, dept: auth.user.dept });
    if (!orgAuthority) {
      if (!str(payment.approvedBy)) {
        return NextResponse.json({ error: 'This payment still needs approval from a second Finance manager before allocation.' }, { status: 409 });
      }
      if (str(payment.approvedBy).toLowerCase() === auth.username.toLowerCase()) {
        return NextResponse.json({ error: 'Segregation of duties: the approving manager cannot process the payment allocation.' }, { status: 403 });
      }
    }

    const invoice = rows<SupplierInvoiceRow>(db, 'supplier_invoices')
      .find(i => str(i.id) === invoiceId);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    if (str(payment.supplierId) !== str(invoice.supplierId)) {
      return NextResponse.json({ error: 'Payment and invoice must belong to the same supplier.' }, { status: 409 });
    }
    const prior = allocationId && rows<SupplierPaymentAllocationRow>(db, 'supplier_payment_allocations').find(a => a.id === allocationId);
    if (prior) {
      if (prior.paymentId !== paymentId || prior.invoiceId !== invoiceId || num(prior.amount) !== amount) {
        return NextResponse.json({ error: 'This allocation was already recorded with different details. Reopen the form to start a new allocation.' }, { status: 409 });
      }
      return NextResponse.json({ success: true, invoiceStatus: invoice.status });
    }
    if (!['Approved', 'Partial', 'Overdue'].includes(str(invoice.status))) {
      return NextResponse.json(
        { error: `Cannot allocate to a ${str(invoice.status)} invoice` }, { status: 409 });
    }

    const already = paymentAllocated(db, paymentId);
    const remaining = num(payment.amount) - already;
    if (amount > remaining + 0.001) {
      return NextResponse.json(
        { error: `Amount exceeds unallocated balance (${Math.round(remaining * 100) / 100})` },
        { status: 400 });
    }

    const totalPaid = invoicePaid(db, invoiceId);
    const invoiceTotal = num(invoice.totalAmount);
    if (totalPaid + amount > invoiceTotal + 0.001) {
      return NextResponse.json({ error: 'Allocation exceeds invoice balance' }, { status: 400 });
    }

    // GL posting: Dr AP control, Cr bank/cash account.
    const apAccount = findAccountByCode(db, GL_DEFAULTS.ap);
    let cashAccountId = '';
    const bankAcctId = str(payment.bankAccountId);
    if (bankAcctId) {
      const bankAcct = rows<{ id: string; glAccountId: string }>(db, 'bank_accounts')
        .find(b => str(b.id) === bankAcctId);
      const glRef = bankAcct ? str(bankAcct.glAccountId) : '';
      if (glRef) {
        const glAcct = rows<{ id: string; code: string }>(db, 'chart_of_accounts')
          .find(a => str(a.id) === glRef || str(a.code) === glRef);
        cashAccountId = glAcct ? str(glAcct.id) : '';
      }
      if (!cashAccountId) return NextResponse.json({ error: 'Link the payment bank account to its ledger account before allocating.' }, { status: 409 });
    }
    if (!cashAccountId) {
      const cashAcct = findAccountByCode(db, GL_DEFAULTS.cash);
      cashAccountId = cashAcct ? str(cashAcct.id) : '';
    }
    if (!apAccount || !cashAccountId) {
      return NextResponse.json(
        { error: 'Missing AP or cash GL account — check Chart of Accounts (2000/1000)' },
        { status: 400 });
    }

    if (isFinancePostingLocked(db, str(payment.date) || today())) {
      return NextResponse.json({ error: 'Posting date is in a locked fiscal period.' }, { status: 409 });
    }
    db.run('BEGIN');
    transactionOpen = true;
    const jeId = postJournalEntry(db, {
      date: str(payment.date) || today(),
      reference: `APP-${str(payment.paymentNo)}`,
      description: `Payment to supplier for invoice ${str(invoice.invoiceNo)}`,
      lines: [
        { accountId: str(apAccount.id), debit: amount, credit: 0, description: 'AP settlement' },
        { accountId: cashAccountId, debit: 0, credit: amount, description: 'Cash/bank outflow' },
      ],
      createdBy: auth.user.username,
      prefix: 'JE-APP',
    });
    if (!jeId) {
      db.run('ROLLBACK');
      transactionOpen = false;
      return NextResponse.json({ error: 'Failed to post payment journal' }, { status: 500 });
    }

    db.run(
      `INSERT INTO supplier_payment_allocations (id, paymentId, invoiceId, amount) VALUES (?, ?, ?, ?)`,
      [allocationId || newId('APALLOC'), paymentId, invoiceId, amount],
    );

    // Refresh payment totals.
    const newAllocated = already + amount;
    db.run(`UPDATE supplier_payments SET allocatedAmount = ?, status = ? WHERE id = ?`, [
      newAllocated,
      newAllocated >= num(payment.amount) - 0.001 ? 'Allocated' : 'Partially Allocated',
      paymentId,
    ]);

    // Refresh invoice totals + status.
    const newPaid = totalPaid + amount;
    const newInvStatus = newPaid >= invoiceTotal - 0.001 ? 'Paid'
      : newPaid > 0 ? 'Partial' : str(invoice.status);
    db.run(`UPDATE supplier_invoices SET paidAmount = ?, status = ?, updatedAt = ? WHERE id = ?`, [
      newPaid, newInvStatus, nowIsoSafe(), invoiceId,
    ]);

    db.run('COMMIT');
    transactionOpen = false;
    saveDb();
    return NextResponse.json({ success: true, invoiceStatus: newInvStatus });
  } catch (e) {
    if (transactionOpen) db.run('ROLLBACK');
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}

function nowIsoSafe(): string {
  return new Date().toISOString();
}
