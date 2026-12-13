import {saveInvoiceVATMeta,readVATMeta,assertVATUnlocked,invoiceVATMeta} from '@/lib/vat-metadata';
import {invoiceVATCode} from '@/lib/vat-codes';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, queryById, upsert, saveDb } from '@/lib/db';
import { financePurchaseInvoicePrefix } from '@/lib/finance-purchase-posting';
import { round2 } from '@/lib/accounting';
import {
  rows, str, newId, today, nowIso, postingLedgers,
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
    lines: (linesByInvoice.get(str(inv.id)) || []).map(line=>invoiceVATMeta(db,'supplier_invoices',line as unknown as Record<string,unknown>)),
  })));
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

  let transaction: SqlJsDatabase | undefined;
  try {
    const body = await req.json();
    if (!body.supplierId) {
      return NextResponse.json({ error: 'supplierId is required' }, { status: 400 });
    }

    const db = await getDb();
    const supplier = rows<{ id: string; name: string }>(db, 'suppliers')
      .find(s => str(s.id) === String(body.supplierId));
    if (!supplier) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });

    const reference = String(body.reference || '').trim();
    const purchaseId = (typeof body.purchaseRequestId === 'string' ? body.purchaseRequestId.trim() : '') ||
      (reference.startsWith(financePurchaseInvoicePrefix) ? reference.slice(financePurchaseInvoicePrefix.length).trim() : '');
    if (purchaseId) {
      const purchase = queryById(db, 'purchase_requests', purchaseId);
      const commitment = queryById(db, 'finance_purchase_postings', 'purchase:' + purchaseId);
      const reference = financePurchaseInvoicePrefix + purchaseId;
      const existingInvoice = rows<SupplierInvoiceRow>(db, 'supplier_invoices')
        .some(invoice => invoice.reference === reference && invoice.status !== 'Cancelled');
      if (!purchase || purchase.isDeleted || purchase.status !== 'Received' ||
        commitment?.action !== 'Commitment' || commitment.actualInvoiceId || existingInvoice) {
        return NextResponse.json({ error: 'Select a received purchase with an open commitment and no supplier invoice.' }, { status: 409 });
      }
    } else if (reference && rows<SupplierInvoiceRow>(db, 'supplier_invoices').some(invoice =>
      invoice.supplierId === supplier.id && invoice.status !== 'Cancelled' &&
      str(invoice.reference).trim().toLowerCase() === reference.toLowerCase())) {
      return NextResponse.json({ error: 'This supplier bill reference already exists.' }, { status: 409 });
    }
    const supplierInvoiceNo = String(body.supplierInvoiceNo || (!purchaseId ? reference : '')).trim().slice(0, 180);
    if (supplierInvoiceNo && rows<SupplierInvoiceRow>(db, 'supplier_invoices').some(invoice =>
      invoice.supplierId === supplier.id && invoice.status !== 'Cancelled' &&
      str(invoice.supplierInvoiceNo || invoice.reference).trim().toLowerCase() === supplierInvoiceNo.toLowerCase())) {
      return NextResponse.json({ error: 'This supplier invoice number already exists for the supplier.' }, { status: 409 });
    }
    const date = String(body.date || today());
    const dueDate = String(body.dueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    const validDate = (value: string) => {
      const parsed = new Date(value + 'T00:00:00Z');
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };
    if (!validDate(date) || !validDate(dueDate) || dueDate < date) {
      return NextResponse.json({ error: 'Enter a valid bill date and a due date on or after it.' }, { status: 400 });
    }
    const id = newId('APINV');
    const now = nowIso();
    const input: LineInput[] = Array.isArray(body.lines) ? body.lines : [];
    const expenseAccounts = postingLedgers(db)
      .filter(account => account.type === 'Expense' && Number(account.isActive) !== 0);
    const lines = input.map(line => {
      const quantity = Number(line.quantity);
      const unitPrice = Number(line.unitPrice);
      const vatRate = Number(line.vatRate ?? 5);
      invoiceVATCode(line.taxCode,vatRate);
      const net = round2(quantity * unitPrice);
      const vat = round2(net * vatRate / 100);
      return { taxCode:line.taxCode,recoverablePercent:line.recoverablePercent,emirate:line.emirate,taxDate:line.taxDate,evidenceReference:line.evidenceReference,description: String(line.description || '').trim(), quantity, unitPrice, vatRate, net, vat, accountId: String(line.accountId || '') };
    });
    if (!lines.length || lines.some(line => !line.description || !Number.isFinite(line.net) ||
      !Number.isFinite(line.vat) || line.quantity <= 0 || line.unitPrice <= 0 || line.net <= 0 ||
      line.vatRate < 0 || line.vatRate > 100 ||
      (!purchaseId && line.accountId && !expenseAccounts.some(account => account.id === line.accountId)))) {
      return NextResponse.json({ error: 'Each bill line needs a description, a positive quantity and price, and a valid VAT rate and expense account.' }, { status: 400 });
    }
    const subtotal = round2(lines.reduce((sum, line) => sum + line.net, 0));
    const vatAmount = round2(lines.reduce((sum, line) => sum + line.vat, 0));

    const invoice = {
      id,
      invoiceNo: 'DRAFT-' + id,
      supplierInvoiceNo,
      supplierId: String(body.supplierId),
      date,
      dueDate,
      currency: String(body.currency || 'AED'),
      subtotal,
      vatAmount,
      totalAmount: round2(subtotal + vatAmount),
      paidAmount: 0,
      status: 'Draft',
      reference: purchaseId ? financePurchaseInvoicePrefix + purchaseId : reference,
      notes: String(body.notes || ''),
      createdBy: auth.user.username,
      createdAt: now,
      updatedAt: now,
    };

    db.run('BEGIN');
    transaction = db;
    if (!upsert(db, 'supplier_invoices', invoice)) throw new Error('Could not save supplier bill');
    for (const line of lines) {
      const lineId=newId('APLIN');
      if (!upsert(db, 'supplier_invoice_lines', {
        id: lineId,
        invoiceId: invoice.id,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        vatRate: line.vatRate,
        lineTotal: round2(line.net + line.vat),
        accountId: line.accountId,
      })) throw new Error('Could not save supplier bill line');
      saveInvoiceVATMeta(db,'supplier_invoices',lineId,line as Record<string,unknown>,auth.username);
    }

    db.run('COMMIT');
    transaction = undefined;
    saveDb();
    return NextResponse.json({ success: true, invoice }, { status: 201 });
  } catch {
    transaction?.run('ROLLBACK');
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
