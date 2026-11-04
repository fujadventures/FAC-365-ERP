import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, remove, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type InvoiceRow, type InvoiceLineRow, type ReceiptAllocationRow,
} from '@/lib/finance-store';

function findInvoice(db: SqlJsDatabase, id: string): InvoiceRow | null {
  return rows<InvoiceRow>(db, 'customer_invoices').find(i => str(i.id) === id) || null;
}

function paidFor(db: SqlJsDatabase, invoiceId: string): number {
  return rows<ReceiptAllocationRow>(db, 'receipt_allocations')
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

  const lines = rows<InvoiceLineRow>(db, 'invoice_lines').filter(l => str(l.invoiceId) === id);
  const allocations = rows<ReceiptAllocationRow>(db, 'receipt_allocations')
    .filter(a => str(a.invoiceId) === id);
  const paidAmount = allocations.reduce((s, a) => s + num(a.amount), 0);

  return NextResponse.json({
    ...invoice,
    lines,
    allocations,
    paidAmount,
    balance: Math.round((num(invoice.totalAmount) - paidAmount) * 100) / 100,
  });
}

interface LineInput {
  description?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  vatRate?: unknown;
  accountId?: unknown;
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();

  try {
    const body = await req.json();

    const invoice = findInvoice(db, id);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    if (str(invoice.status) !== 'Draft') {
      return NextResponse.json({ error: 'Only Draft invoices can be edited' }, { status: 409 });
    }

    const updateData: Record<string, string | number> = { updatedAt: nowIso() };
    const allowedFields = ['customerId', 'date', 'dueDate', 'currency', 'reference', 'notes', 'status'];
    for (const f of allowedFields) {
      if (f in body) updateData[f] = body[f] === undefined || body[f] === null ? '' : String(body[f]);
    }

    const lines: LineInput[] = Array.isArray(body.lines) ? body.lines : [];
    if (lines.length) {
      const subtotal = lines.reduce((s, l) => s + num(l.quantity) * num(l.unitPrice), 0);
      const vatAmount = lines.reduce(
        (s, l) => s + num(l.quantity) * num(l.unitPrice) * (num(l.vatRate) || 5) / 100, 0);
      updateData.subtotal = Math.round(subtotal * 100) / 100;
      updateData.vatAmount = Math.round(vatAmount * 100) / 100;
      updateData.totalAmount = Math.round((subtotal + vatAmount) * 100) / 100;
    }

    const setClause = Object.keys(updateData).map(k => `"${k}" = ?`).join(', ');
    db.run(
      `UPDATE customer_invoices SET ${setClause} WHERE id = ?`,
      [...Object.values(updateData), id],
    );

    if (lines.length) {
      db.run(`DELETE FROM invoice_lines WHERE invoiceId = ?`, [id]);
      for (const line of lines) {
        const qty = num(line.quantity);
        const price = num(line.unitPrice);
        const vatRate = num(line.vatRate) || 5;
        db.run(
          `INSERT INTO invoice_lines (id, invoiceId, description, quantity, unitPrice, vatRate, lineTotal, accountId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            newId('LIN'), id, String(line.description || ''), qty, price, vatRate,
            Math.round(qty * price * (1 + vatRate / 100) * 100) / 100, String(line.accountId || ''),
          ],
        );
      }
    }

    saveDb();
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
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

  const status = str(invoice.status);
  if (status !== 'Draft' && status !== 'Cancelled') {
    return NextResponse.json(
      { error: 'Only Draft or Cancelled invoices can be deleted' }, { status: 409 },
    );
  }

  db.run(`DELETE FROM invoice_lines WHERE invoiceId = ?`, [id]);
  db.run(`DELETE FROM receipt_allocations WHERE invoiceId = ?`, [id]);
  remove(db, 'customer_invoices', id);
  saveDb();

  return NextResponse.json({ success: true });
}

const VALID_TRANSITIONS: Record<string, string[]> = {
  send: ['Draft'],
  pay: ['Sent', 'Partial', 'Overdue'],
  cancel: ['Draft', 'Sent', 'Partial', 'Overdue'],
  writeOff: ['Overdue'],
};

/** POST /api/ar/invoices/[id] — workflow actions (send / pay / cancel / writeOff). */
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
    const comment = String(body.comment || '');

    const invoice = findInvoice(db, id);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

    const status = str(invoice.status);
    if (!VALID_TRANSITIONS[action]?.includes(status)) {
      return NextResponse.json(
        { error: `Cannot ${action} invoice in ${status} status` }, { status: 409 },
      );
    }

    let newStatus = status;
    const updates: Record<string, string | number> = { updatedAt: nowIso() };

    switch (action) {
      case 'send': {
        // GL: Dr AR control, Cr revenue per line, Cr VAT output.
        const arAcct = findAccountByCode(db, GL_DEFAULTS.ar);
        const vatAcct = findAccountByCode(db, GL_DEFAULTS.vatOutput);
        const lines = rows<InvoiceLineRow>(db, 'invoice_lines').filter(l => str(l.invoiceId) === id);
        if (arAcct && lines.length) {
          const jeLines: { accountId: string; debit: number; credit: number; description: string }[] = [];
          let netTotal = 0;
          for (const l of lines) {
            const net = Math.round(num(l.quantity) * num(l.unitPrice) * 100) / 100;
            const vat = Math.round(net * (num(l.vatRate) || 5) / 100 * 100) / 100;
            netTotal = Math.round((netTotal + net) * 100) / 100;
            const revAcct = str(l.accountId) || GL_DEFAULTS.salesRevenue;
            jeLines.push({ accountId: revAcct, debit: 0, credit: net, description: str(l.description) });
            if (vat > 0 && vatAcct) {
              jeLines.push({ accountId: str(vatAcct.id), debit: 0, credit: vat, description: 'Output VAT' });
            }
          }
          jeLines.push({
            accountId: str(arAcct.id), debit: num(invoice.totalAmount), credit: 0,
            description: `AR for invoice ${str(invoice.invoiceNo)}`,
          });
          postJournalEntry(db, {
            date: str(invoice.date) || today(),
            reference: `AR-${str(invoice.invoiceNo)}`,
            description: `Customer invoice ${str(invoice.invoiceNo)}`,
            lines: jeLines,
            createdBy: auth.user.username,
            prefix: 'JE-AR',
          });
        }
        newStatus = 'Sent';
        break;
      }

      case 'pay': {
        const amount = Math.round((Number(body.amount) || 0) * 100) / 100;
        const total = num(invoice.totalAmount);
        const paid = paidFor(db, id);
        if (!amount || amount <= 0 || amount > total - paid) {
          return NextResponse.json({ error: 'Invalid payment amount' }, { status: 400 });
        }

        const receiptId = newId('RCT');
        upsert(db, 'receipts', {
          id: receiptId,
          receiptNo: receiptId,
          customerId: str(invoice.customerId),
          date: today(),
          amount,
          currency: str(invoice.currency) || 'AED',
          paymentMethod: String(body.paymentMethod || 'Bank Transfer'),
          reference: String(body.reference || ''),
          allocatedAmount: amount,
          status: 'Allocated',
          createdBy: auth.user.username,
          createdAt: nowIso(),
        });

        upsert(db, 'receipt_allocations', {
          id: newId('ALLOC'),
          receiptId,
          invoiceId: id,
          amount,
        });

        // GL: Dr cash/bank, Cr AR control.
        const cashAcct = findAccountByCode(db, GL_DEFAULTS.cash);
        const arAcct2 = findAccountByCode(db, GL_DEFAULTS.ar);
        if (cashAcct && arAcct2) {
          postJournalEntry(db, {
            date: today(),
            reference: `RCPT-${receiptId}`,
            description: `Receipt for invoice ${str(invoice.invoiceNo)}`,
            lines: [
              { accountId: str(cashAcct.id), debit: amount, credit: 0, description: 'Cash/bank inflow' },
              { accountId: str(arAcct2.id), debit: 0, credit: amount, description: 'AR settlement' },
            ],
            createdBy: auth.user.username,
            prefix: 'JE-RCPT',
          });
        }

        newStatus = paid + amount >= total ? 'Paid' : 'Partial';
        break;
      }

      case 'cancel':
        newStatus = 'Cancelled';
        break;

      case 'writeOff':
        newStatus = 'Cancelled';
        updates.notes = `${str(invoice.notes)}\nWritten off: ${comment || 'No reason provided'}`;
        break;
    }

    updates.status = newStatus;
    const setClause = Object.keys(updates).map(k => `"${k}" = ?`).join(', ');
    db.run(
      `UPDATE customer_invoices SET ${setClause} WHERE id = ?`,
      [...Object.values(updates), id],
    );
    saveDb();

    return NextResponse.json({ success: true, status: newStatus });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
