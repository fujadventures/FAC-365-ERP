import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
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

  try {
    const body = await req.json();
    const paymentId = String(body.paymentId || '');
    const invoiceId = String(body.invoiceId || '');
    const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
    if (!paymentId || !invoiceId || amount <= 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const db = await getDb();
    const payment = rows<SupplierPaymentRow>(db, 'supplier_payments')
      .find(p => str(p.id) === paymentId);
    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });

    const invoice = rows<SupplierInvoiceRow>(db, 'supplier_invoices')
      .find(i => str(i.id) === invoiceId);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    if (['Draft', 'Cancelled'].includes(str(invoice.status))) {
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
      return NextResponse.json({ error: 'Failed to post payment journal' }, { status: 500 });
    }

    db.run(
      `INSERT INTO supplier_payment_allocations (id, paymentId, invoiceId, amount) VALUES (?, ?, ?, ?)`,
      [newId('APALLOC'), paymentId, invoiceId, amount],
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

    saveDb();
    return NextResponse.json({ success: true, invoiceStatus: newInvStatus });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}

function nowIsoSafe(): string {
  return new Date().toISOString();
}
