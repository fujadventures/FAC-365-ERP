import {saveInvoiceVATMeta,readVATMeta,assertVATUnlocked,invoiceVATMeta} from '@/lib/vat-metadata';
import {invoiceVATCode} from '@/lib/vat-codes';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso,
  type SqlJsDatabase, type InvoiceRow, type InvoiceLineRow,
} from '@/lib/finance-store';

type InvoiceWithLines = InvoiceRow & { lines: InvoiceLineRow[] };

function generateInvoiceNo(db: SqlJsDatabase): string {
  const year = new Date().getFullYear();
  const stmt = db.prepare(
    `SELECT MAX(CAST(SUBSTR(invoiceNo, 6) AS INTEGER)) FROM customer_invoices WHERE invoiceNo LIKE ?`,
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
    lines: (linesByInvoice.get(str(inv.id)) || []).map(line=>invoiceVATMeta(db,'customer_invoices',line as unknown as Record<string,unknown>)) as unknown as InvoiceLineRow[],
  }));

  return NextResponse.json(result);
}

interface LineInput {
  taxCode?: unknown;
  recoverablePercent?: unknown;
  emirate?: unknown;
  taxDate?: unknown;
  evidenceReference?: unknown;
  description?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  vatRate?: unknown;
  accountId?: unknown;
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  let transaction = false;
  try {
    const body = await req.json();

    const id = newId('INV');
    const now = nowIso();

    const lines: LineInput[] = Array.isArray(body.lines) ? body.lines : [];
    if (!String(body.customerId || '').trim() || !rows<{ id: string }>(db, 'customers').some(customer => customer.id === body.customerId)) return NextResponse.json({ error: 'Select an existing customer.' }, { status: 400 });
    if (!lines.length || lines.some(l => !String(l.description || '').trim() || !Number.isFinite(Number(l.quantity)) || Number(l.quantity) <= 0 || !Number.isFinite(Number(l.unitPrice)) || Number(l.unitPrice) <= 0 || (l.vatRate != null && (!Number.isFinite(Number(l.vatRate)) || Number(l.vatRate) < 0 || Number(l.vatRate) > 100)))) return NextResponse.json({ error: 'Each line needs a description, positive quantity and price, and a valid VAT rate.' }, { status: 400 });
    lines.forEach(l=>invoiceVATCode(l.taxCode,l.vatRate??5));
    const subtotal = lines.reduce((s, l) => s + Math.round(num(l.quantity) * num(l.unitPrice) * 100) / 100, 0);
    const vatAmount = lines.reduce(
      (s, l) => s + Math.round(Math.round(num(l.quantity) * num(l.unitPrice) * 100) / 100 * (l.vatRate == null ? 5 : Number(l.vatRate))) / 100, 0);

    const invoice = {
      id,
      invoiceNo: 'DRAFT-' + id,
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

    db.run('BEGIN'); transaction = true;
    if (!upsert(db, 'customer_invoices', invoice)) throw new Error('Invoice could not be saved.');

    for (const line of lines) {
      const qty = num(line.quantity);
      const price = num(line.unitPrice);
      const vatRate = line.vatRate == null ? 5 : Number(line.vatRate);
      const lineId=newId('LIN');
      if (!upsert(db, 'invoice_lines', {
        id: lineId,
        invoiceId: invoice.id,
        description: String(line.description || ''),
        quantity: qty,
        unitPrice: price,
        vatRate,
        lineTotal: Math.round(qty * price * 100) / 100 + Math.round(Math.round(qty * price * 100) / 100 * vatRate) / 100,
        accountId: String(line.accountId || ''),
      })) throw new Error('Invoice line could not be saved.');
      saveInvoiceVATMeta(db,'customer_invoices',lineId,line as Record<string,unknown>,auth.username);
    }

    db.run('COMMIT'); transaction = false;
    saveDb();
    return NextResponse.json({ success: true, invoice }, { status: 201 });
  } catch (e) {
    if (transaction) db.run('ROLLBACK');
    console.error(e);
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
