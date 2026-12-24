import {saveInvoiceVATMeta,readVATMeta,assertVATUnlocked,invoiceVATMeta} from '@/lib/vat-metadata';
import {invoiceVATCode} from '@/lib/vat-codes';
import { createDraftInvoice, type DraftLine } from '@/lib/ar-draft';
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

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  let transaction = false;
  try {
    const body = await req.json();

    const lines: DraftLine[] = Array.isArray(body.lines) ? body.lines : [];
    if (!String(body.customerId || '').trim() || !rows<{ id: string }>(db, 'customers').some(customer => customer.id === body.customerId)) return NextResponse.json({ error: 'Select an existing customer.' }, { status: 400 });
    if (!lines.length || lines.some(l => !String(l.description || '').trim() || !Number.isFinite(Number(l.quantity)) || Number(l.quantity) <= 0 || !Number.isFinite(Number(l.unitPrice)) || Number(l.unitPrice) <= 0 || (l.vatRate != null && (!Number.isFinite(Number(l.vatRate)) || Number(l.vatRate) < 0 || Number(l.vatRate) > 100)))) return NextResponse.json({ error: 'Each line needs a description, positive quantity and price, and a valid VAT rate.' }, { status: 400 });
    lines.forEach(l=>invoiceVATCode(l.taxCode,l.vatRate??5));

    db.run('BEGIN'); transaction = true;
    const invoice = createDraftInvoice(db, { customerId: body.customerId, date: body.date, dueDate: body.dueDate, currency: body.currency, reference: body.reference, notes: body.notes, lines }, auth.user.username);
    db.run('COMMIT'); transaction = false;
    saveDb();
    return NextResponse.json({ success: true, invoice }, { status: 201 });
  } catch (e) {
    if (transaction) db.run('ROLLBACK');
    console.error(e);
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
