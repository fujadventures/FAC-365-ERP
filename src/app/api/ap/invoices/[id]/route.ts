import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type SupplierInvoiceRow, type SupplierInvoiceLineRow,
  type SupplierPaymentAllocationRow,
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
    lines,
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

const VALID_TRANSITIONS: Record<string, string[]> = {
  submit: ['Draft'],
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

  try {
    const body = await req.json();
    const action = String(body.action || '');
    const invoice = findInvoice(db, id);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const status = str(invoice.status);
    if (!VALID_TRANSITIONS[action]?.includes(status)) {
      return NextResponse.json(
        { error: `Cannot ${action} invoice in ${status} status` }, { status: 409 });
    }

    const now = nowIso();
    const updates: Record<string, string | number> = { updatedAt: now };
    let newStatus = status;

    if (action === 'submit') {
      newStatus = 'Submitted';
    }

    if (action === 'approve') {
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

      // Dr expense per line (fall back to line accountId or 5000-type default), Dr VAT input, Cr AP.
      const jeLines: { accountId: string; debit: number; credit: number; description: string }[] = [];
      let expenseTotal = 0;
      for (const l of lines) {
        const net = Math.round(num(l.quantity) * num(l.unitPrice) * 100) / 100;
        const vat = Math.round(net * (num(l.vatRate) || 5) / 100 * 100) / 100;
        expenseTotal = Math.round((expenseTotal + net) * 100) / 100;
        const acct = str(l.accountId) || GL_DEFAULTS.cash; // last-resort: cash (rare)
        jeLines.push({ accountId: acct, debit: net, credit: 0, description: str(l.description) });
        if (vat > 0 && vatAccount) {
          jeLines.push({ accountId: str(vatAccount.id), debit: vat, credit: 0, description: 'Input VAT' });
        }
      }
      const vatTotal = Math.round(num(invoice.vatAmount) * 100) / 100;
      jeLines.push({
        accountId: str(apAccount.id),
        debit: 0,
        credit: Math.round((expenseTotal + vatTotal) * 100) / 100,
        description: `Supplier invoice ${str(invoice.invoiceNo)}`,
      });

      const jeId = postJournalEntry(db, {
        date: str(invoice.date) || today(),
        reference: `AP-${str(invoice.invoiceNo)}`,
        description: `Supplier invoice ${str(invoice.invoiceNo)}`,
        lines: jeLines,
        createdBy: auth.user.username,
        prefix: 'JE-AP',
      });
      if (!jeId) {
        return NextResponse.json({ error: 'Failed to post GL journal (unbalanced?)' }, { status: 500 });
      }
      newStatus = 'Approved';
    }

    if (action === 'cancel') {
      newStatus = 'Cancelled';
    }

    updates.status = newStatus;
    const setClause = Object.keys(updates).map(k => `"${k}" = ?`).join(', ');
    db.run(
      `UPDATE supplier_invoices SET ${setClause} WHERE id = ?`,
      [...Object.values(updates), id],
    );
    saveDb();
    return NextResponse.json({ success: true, status: newStatus });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
