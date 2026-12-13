import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, num, str, newId, nowIso, type SupplierRow } from '@/lib/finance-store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  let list = rows<SupplierRow>(db, 'suppliers');
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  if (status) list = list.filter(s => str(s.status) === status);
  const q = searchParams.get('search');
  if (q) {
    const l = q.toLowerCase();
    list = list.filter(s =>
      str(s.name).toLowerCase().includes(l) ||
      str(s.code).toLowerCase().includes(l) ||
      str(s.trn).toLowerCase().includes(l));
  }
  return NextResponse.json(list);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    if (!body.name) return NextResponse.json({ error: 'name is required' }, { status: 400 });

    const db = await getDb();
    const code = String(body.code || '');
    if (code && rows<SupplierRow>(db, 'suppliers').some(s => str(s.code) === code)) {
      return NextResponse.json({ error: 'Supplier code already exists' }, { status: 409 });
    }
    const now = nowIso();
    const seq = rows<SupplierRow>(db, 'suppliers').length + 1;
    const supplier = {
      id: newId('SUP'),
      code: code || `SUP-${String(seq).padStart(4, '0')}`,
      name: String(body.name),
      nameAr: String(body.nameAr || ''),
      email: String(body.email || ''),
      phone: String(body.phone || ''),
      address: String(body.address || ''),
      trn: String(body.trn || ''),
      iban: String(body.iban || ''),
      bankName: String(body.bankName || ''),
      paymentTerms: String(body.paymentTerms || 'Net 30'),
      currency: String(body.currency || 'AED'),
      glAccountId: String(body.glAccountId || ''),
      category: String(body.category || ''),
      documents: String(body.documents || ''),
      eInvoiceId: String(body.eInvoiceId || ''),
      comments: String(body.comments || ''),
      status: 'Active',
      createdAt: now,
      updatedAt: now,
    };
    upsert(db, 'suppliers', supplier);
    saveDb();
    return NextResponse.json({ success: true, supplier }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

/**
 * PATCH — update a supplier's contact and payment details.
 *
 * The email here is what "Send LPO to supplier" delivers to, so a vendor added
 * without one used to block the order from ever going out - and there was no
 * way to fix it except deleting the supplier, which breaks the invoices already
 * raised against it.
 */
export async function PATCH(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Supplier id is required.' }, { status: 400 });

    const db = await getDb();
    const existing = rows<SupplierRow>(db, 'suppliers').find(s => str(s.id) === id);
    if (!existing) return NextResponse.json({ error: 'Supplier not found.' }, { status: 404 });

    const email = String(body.email ?? existing.email ?? '').trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      return NextResponse.json({ error: 'That supplier email address is not valid.' }, { status: 400 });
    }
    const code = String(body.code ?? existing.code ?? '');
    if (code && rows<SupplierRow>(db, 'suppliers').some(s => str(s.code) === code && str(s.id) !== id)) {
      return NextResponse.json({ error: 'Supplier code already exists' }, { status: 409 });
    }

    const updated: SupplierRow = {
      ...existing,
      name: String(body.name ?? existing.name).trim() || String(existing.name),
      nameAr: String(body.nameAr ?? existing.nameAr ?? ''),
      code,
      email,
      phone: String(body.phone ?? existing.phone ?? ''),
      address: String(body.address ?? existing.address ?? ''),
      trn: String(body.trn ?? existing.trn ?? ''),
      iban: String(body.iban ?? existing.iban ?? ''),
      bankName: String(body.bankName ?? existing.bankName ?? ''),
      paymentTerms: String(body.paymentTerms ?? existing.paymentTerms ?? 'Net 30'),
      currency: String(body.currency ?? existing.currency ?? 'AED'),
      category: String(body.category ?? existing.category ?? ''),
      documents: String(body.documents ?? existing.documents ?? ''),
      eInvoiceId: String(body.eInvoiceId ?? existing.eInvoiceId ?? ''),
      comments: String(body.comments ?? existing.comments ?? ''),
      status: String(body.status ?? existing.status ?? 'Active'),
      updatedAt: nowIso(),
    };
    upsert(db, 'suppliers', { ...updated });
    saveDb();
    return NextResponse.json({ success: true, supplier: updated });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 });

  const db = await getDb();
  const hasInvoices = rows<{ supplierId: string }>(db, 'supplier_invoices')
    .some(i => str(i.supplierId) === id);
  if (hasInvoices) {
    return NextResponse.json({ error: 'Cannot delete supplier with invoices' }, { status: 409 });
  }
  db.run(`DELETE FROM suppliers WHERE id = ?`, [id]);
  saveDb();
  return NextResponse.json({ success: true });
}
