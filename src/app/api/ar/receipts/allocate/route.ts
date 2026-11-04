import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase,
} from '@/lib/finance-store';

function receiptAllocated(db: SqlJsDatabase, receiptId: string): number {
  return rows<{ amount: number }>(db, 'receipt_allocations')
    .filter(a => str((a as { receiptId?: unknown }).receiptId) === receiptId)
    .reduce((s, a) => s + num(a.amount), 0);
}

function invoicePaid(db: SqlJsDatabase, invoiceId: string): number {
  return rows<{ invoiceId: string; amount: number }>(db, 'receipt_allocations')
    .filter(a => str(a.invoiceId) === invoiceId)
    .reduce((s, a) => s + num(a.amount), 0);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const receiptId = String(body.receiptId || '');
    const invoiceId = String(body.invoiceId || '');
    const amount = Math.round((Number(body.amount) || 0) * 100) / 100;

    if (!receiptId || !invoiceId || amount <= 0) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const db = await getDb();

    const receipt = rows<{ id: string; amount: number }>(db, 'receipts')
      .find(r => str(r.id) === receiptId);
    if (!receipt) return NextResponse.json({ error: 'Receipt not found' }, { status: 404 });

    const invoice = rows<{ id: string; totalAmount: number; status: string }>(db, 'customer_invoices')
      .find(i => str(i.id) === invoiceId);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const alreadyAllocated = receiptAllocated(db, receiptId);
    const remaining = num(receipt.amount) - alreadyAllocated;
    if (amount > remaining + 0.001) {
      return NextResponse.json(
        { error: `Amount exceeds unallocated balance (${Math.round(remaining * 100) / 100})` },
        { status: 400 },
      );
    }

    const totalPaid = invoicePaid(db, invoiceId);
    const invoiceTotal = num(invoice.totalAmount);
    if (totalPaid + amount > invoiceTotal + 0.001) {
      return NextResponse.json(
        { error: 'Allocation exceeds invoice balance' }, { status: 400 },
      );
    }

    upsert(db, 'receipt_allocations', { id: newId('ALLOC'), receiptId, invoiceId, amount });

    // GL: Dr cash/bank, Cr AR control.
    const cashAcct = findAccountByCode(db, GL_DEFAULTS.cash);
    const arAcct = findAccountByCode(db, GL_DEFAULTS.ar);
    if (cashAcct && arAcct) {
      postJournalEntry(db, {
        date: today(),
        reference: `RCPT-${receiptId}`,
        description: `Receipt allocated to invoice`,
        lines: [
          { accountId: str(cashAcct.id), debit: amount, credit: 0, description: 'Cash/bank inflow' },
          { accountId: str(arAcct.id), debit: 0, credit: amount, description: 'AR settlement' },
        ],
        createdBy: auth.user.username,
        prefix: 'JE-RCPT',
      });
    }

    // Refresh receipt allocation totals.
    const newAllocated = alreadyAllocated + amount;
    db.run(`UPDATE receipts SET allocatedAmount = ?, status = ? WHERE id = ?`, [
      newAllocated,
      newAllocated >= num(receipt.amount) - 0.001 ? 'Allocated' : 'Partially Allocated',
      receiptId,
    ]);

    // Refresh invoice status from total allocated.
    const newPaid = totalPaid + amount;
    let newStatus = 'Sent';
    if (newPaid >= invoiceTotal - 0.001) newStatus = 'Paid';
    else if (newPaid > 0) newStatus = 'Partial';
    db.run(`UPDATE customer_invoices SET status = ?, updatedAt = ? WHERE id = ?`, [
      newStatus, new Date().toISOString(), invoiceId,
    ]);

    saveDb();
    return NextResponse.json({ success: true, invoiceStatus: newStatus });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
