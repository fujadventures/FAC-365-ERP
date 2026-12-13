import { issueDocumentNumber } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, saveDb } from '@/lib/db';
import { rows, str, newId, today, nowIso, type BankAccountRow, type SupplierPaymentRow, type SupplierRow } from '@/lib/finance-store';
import { round2 } from '@/lib/accounting';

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
    const amount = round2(Number(body.amount));
    const date = String(body.date || today());
    const parsedDate = new Date(date + 'T00:00:00Z');
    if (!body.supplierId || !Number.isFinite(amount) || amount <= 0 ||
      !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
      return NextResponse.json({ error: 'Select a supplier and enter a valid date and positive payment amount.' }, { status: 400 });
    }

    const db = await getDb();
    if (!rows<SupplierRow>(db, 'suppliers').some(supplier => supplier.id === body.supplierId)) {
      return NextResponse.json({ error: 'Supplier not found.' }, { status: 404 });
    }
    if (body.bankAccountId && !rows<BankAccountRow>(db, 'bank_accounts').some(bank =>
      bank.id === body.bankAccountId && !!bank.glAccountId && Number(bank.isActive) === 1)) {
      return NextResponse.json({ error: 'Select an active bank account linked to the ledger.' }, { status: 400 });
    }
    const method=String(body.paymentMethod||'Cash');
    if(method!=='Cash'&&!body.bankAccountId)return NextResponse.json({error:'Select the payment bank account.'},{status:400});
    if(body.paymentId){
      const existing=rows<SupplierPaymentRow>(db,'supplier_payments').find(p=>p.id===body.paymentId);
      if(existing){
        if(existing.supplierId!==body.supplierId||Number(existing.amount)!==amount)return NextResponse.json({error:'Payment reference already used with different details.'},{status:409});
        return NextResponse.json({success:true,payment:existing});
      }
    }
    const now = nowIso();
    const id = String(body.paymentId || newId('APPAY'));
    const payment = {
      id,
      paymentNo: issueDocumentNumber(db, 'PV', date, 'supplier-payment:' + id),
      supplierId: String(body.supplierId),
      date,
      amount,
      currency: String(body.currency || 'AED'),
      paymentMethod: String(body.paymentMethod || 'Bank Transfer'),
      bankAccountId: String(body.bankAccountId || ''),
      reference: String(body.reference || ''),
      allocatedAmount: 0,
      status: 'Unallocated',
      createdBy: auth.user.username,
      createdAt: now,
    };
    if (!upsert(db, 'supplier_payments', payment)) return NextResponse.json({ error: 'Payment could not be saved.' }, { status: 500 });
    saveDb();
    return NextResponse.json({ success: true, payment }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
