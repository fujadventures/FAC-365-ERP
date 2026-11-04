import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type SupplierInvoiceRow, type SupplierInvoiceLineRow,
} from '@/lib/finance-store';

function generateInvoiceNo(db: SqlJsDatabase): string {
  const year = new Date().getFullYear();
  const list = rows<SupplierInvoiceRow>(db, 'supplier_invoices')
    .filter(i => str(i.invoiceNo).startsWith(`${year}-`));
  let max = 0;
  for (const i of list) {
    const n = parseInt(str(i.invoiceNo).slice(5), 10);
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${year}-${String(max + 1).padStart(4, '0')}`;
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  let invoices = rows<SupplierInvoiceRow>(db, 'supplier_invoices');

  const supplierId = searchParams.get('supplierId');
  if (supplierId) invoices = invoices.filter(i => str(i.supplierId) === supplierId);
  const status = searchParams.get('status');
  if (status) invoices = invoices.filter(i => str(i.status) === status);
  const from = searchParams.get('from');
  if (from) invoices = invoices.filter(i => str(i.date) >= from);
  const to = searchParams.get('to');
  if (to) invoices = invoices.filter(i => str(i.date) <= to);

  invoices.sort((a, b) => str(b.date).localeCompare(str(a.date)));

  const linesByInvoice = new Map<string, SupplierInvoiceLineRow[]>();
  for (const line of rows<SupplierInvoiceLineRow>(db, 'supplier_invoice_lines')) {
    const key = str(line.invoiceId);
    if (!linesByInvoice.has(key)) linesByInvoice.set(key, []);
    linesByInvoice.get(key)!.push(line);
  }

  return NextResponse.json(invoices.map(inv => ({
    ...inv,
    lines: linesByInvoice.get(str(inv.id)) || [],
  })));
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
    if (!body.supplierId) {
      return NextResponse.json({ error: 'supplierId is required' }, { status: 400 });
    }

    const db = await getDb();
    const supplier = rows<{ id: string; name: string }>(db, 'suppliers')
      .find(s => str(s.id) === String(body.supplierId));
    if (!supplier) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });

    const invoiceNo = generateInvoiceNo(db);
    const now = nowIso();
    const lines: LineInput[] = Array.isArray(body.lines) ? body.lines : [];
    const subtotal = lines.reduce((s, l) => s + num(l.quantity) * num(l.unitPrice), 0);
    const vatAmount = lines.reduce(
      (s, l) => s + num(l.quantity) * num(l.unitPrice) * (num(l.vatRate) || 5) / 100, 0);

    const invoice = {
      id: newId('APINV'),
      invoiceNo,
      supplierId: String(body.supplierId),
      date: String(body.date || today()),
      dueDate: String(body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)),
      currency: String(body.currency || 'AED'),
      subtotal: Math.round(subtotal * 100) / 100,
      vatAmount: Math.round(vatAmount * 100) / 100,
      totalAmount: Math.round((subtotal + vatAmount) * 100) / 100,
      paidAmount: 0,
      status: 'Draft',
      reference: String(body.reference || ''),
      notes: String(body.notes || ''),
      createdBy: auth.user.username,
      createdAt: now,
      updatedAt: now,
    };

    upsert(db, 'supplier_invoices', invoice);
    for (const line of lines) {
      const qty = num(line.quantity);
      const price = num(line.unitPrice);
      const vatRate = num(line.vatRate) || 5;
      upsert(db, 'supplier_invoice_lines', {
        id: newId('APLIN'),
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
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
