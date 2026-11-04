import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso,
  type SqlJsDatabase, type InvoiceRow, type InvoiceLineRow,
} from '@/lib/finance-store';

type InvoiceWithLines = InvoiceRow & { lines: InvoiceLineRow[] };

function generateInvoiceNo(db: SqlJsDatabase): string {
  const year = new Date().getFullYear();
  const stmt = db.prepare(
    `SELECT MAX(CAST(SUBSTR(invoiceNo, 7) AS INTEGER)) FROM customer_invoices WHERE invoiceNo LIKE ?`,
  );
  stmt.bind([`${year}-%`]);
  let max = 0;
  if (stmt.step()) max = num(stmt.get()[0]);
  stmt.free();
  return `${year}-${String(max + 1).padStart(4, '0')}`;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  let invoices = rows<InvoiceRow>(db, 'customer_invoices');

  const customerId = searchParams.get('customerId');
  if (customerId) invoices = invoices.filter(i => str(i.customerId) === customerId);
  const status = searchParams.get('status');
  if (status) invoices = invoices.filter(i => str(i.status) === status);
  const from = searchParams.get('from');
  if (from) invoices = invoices.filter(i => str(i.date) >= from);
  const to = searchParams.get('to');
  if (to) invoices = invoices.filter(i => str(i.date) <= to);
  const search = searchParams.get('search');
  if (search) {
    const q = search.toLowerCase();
    invoices = invoices.filter(i =>
      str(i.invoiceNo).toLowerCase().includes(q) ||
      str(i.reference).toLowerCase().includes(q) ||
      str(i.notes).toLowerCase().includes(q),
    );
  }

  invoices.sort((a, b) => str(b.date).localeCompare(str(a.date)));

  // Group all lines in one pass instead of one query per invoice.
  const linesByInvoice = new Map<string, InvoiceLineRow[]>();
  for (const line of rows<InvoiceLineRow>(db, 'invoice_lines')) {
    const key = str(line.invoiceId);
    if (!linesByInvoice.has(key)) linesByInvoice.set(key, []);
    linesByInvoice.get(key)!.push(line);
  }

  const result: InvoiceWithLines[] = invoices.map(inv => ({
    ...inv,
    lines: linesByInvoice.get(str(inv.id)) || [],
  }));

  return NextResponse.json(result);
}

interface LineInput {
  description?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  vatRate?: unknown;
  accountId?: unknown;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const db = await getDb();

    const invoiceNo = generateInvoiceNo(db);
    const now = nowIso();

    const lines: LineInput[] = Array.isArray(body.lines) ? body.lines : [];
    const subtotal = lines.reduce((s, l) => s + num(l.quantity) * num(l.unitPrice), 0);
    const vatAmount = lines.reduce(
      (s, l) => s + num(l.quantity) * num(l.unitPrice) * (num(l.vatRate) || 5) / 100, 0);

    const invoice = {
      id: newId('INV'),
      invoiceNo,
      customerId: String(body.customerId || ''),
      date: String(body.date || today()),
      dueDate: String(body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
      currency: String(body.currency || 'AED'),
      subtotal: Math.round(subtotal * 100) / 100,
      vatAmount: Math.round(vatAmount * 100) / 100,
      totalAmount: Math.round((subtotal + vatAmount) * 100) / 100,
      status: 'Draft',
      reference: String(body.reference || ''),
      notes: String(body.notes || ''),
      createdBy: auth.user.username,
      createdAt: now,
      updatedAt: now,
    };

    upsert(db, 'customer_invoices', invoice);

    for (const line of lines) {
      const qty = num(line.quantity);
      const price = num(line.unitPrice);
      const vatRate = num(line.vatRate) || 5;
      upsert(db, 'invoice_lines', {
        id: newId('LIN'),
        invoiceId: invoice.id,
        description: String(line.description || ''),
        quantity: qty,
        unitPrice: price,
        vatRate,
        lineTotal: Math.round(qty * price * (1 + vatRate / 100) * 100) / 100,
        accountId: String(line.accountId || ''),
      });
    }

    saveDb();
    return NextResponse.json({ success: true, invoice }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
