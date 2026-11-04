import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, num, str, newId, today, nowIso, type SupplierPaymentRow } from '@/lib/finance-store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  let payments = rows<SupplierPaymentRow>(db, 'supplier_payments');

  const supplierId = searchParams.get('supplierId');
  if (supplierId) payments = payments.filter(p => str(p.supplierId) === supplierId);
  const from = searchParams.get('from');
  if (from) payments = payments.filter(p => str(p.date) >= from);
  const to = searchParams.get('to');
  if (to) payments = payments.filter(p => str(p.date) <= to);

  payments.sort((a, b) => str(b.date).localeCompare(str(a.date)));
  return NextResponse.json(payments);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    if (!body.supplierId || !Number(body.amount)) {
      return NextResponse.json({ error: 'supplierId and amount required' }, { status: 400 });
    }

    const db = await getDb();
    const now = nowIso();
    const seq = rows<SupplierPaymentRow>(db, 'supplier_payments').length + 1;
    const payment = {
      id: newId('APPAY'),
      paymentNo: `APP-${String(seq).padStart(4, '0')}`,
      supplierId: String(body.supplierId),
      date: String(body.date || today()),
      amount: Math.round((Number(body.amount) || 0) * 100) / 100,
      currency: String(body.currency || 'AED'),
      paymentMethod: String(body.paymentMethod || 'Bank Transfer'),
      bankAccountId: String(body.bankAccountId || ''),
      reference: String(body.reference || ''),
      allocatedAmount: 0,
      status: 'Unallocated',
      createdBy: auth.user.username,
      createdAt: now,
    };
    upsert(db, 'supplier_payments', payment);
    saveDb();
    return NextResponse.json({ success: true, payment }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
