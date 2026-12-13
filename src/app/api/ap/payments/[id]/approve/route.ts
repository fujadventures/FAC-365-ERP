import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { getDb, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { rows, str, nowIso, type SupplierPaymentRow } from '@/lib/finance-store';

/**
 * POST — a second Finance manager authorizes a supplier payment before any
 * GL money movement. The preparer may never approve their own payment
 * (segregation of duties), and allocation requires an approved payment.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const actor = { ...auth.user, username: auth.username };
  if (!canProcessPurchase(actor)) {
    return NextResponse.json({ error: 'Only a Finance manager can approve supplier payments.' }, { status: 403 });
  }

  try {
    const { id } = await params;
    const db = await getDb();
    const payment = rows<SupplierPaymentRow>(db, 'supplier_payments').find(p => str(p.id) === id);
    if (!payment) return NextResponse.json({ error: 'Payment not found' }, { status: 404 });
    if (str(payment.approvedBy)) {
      return NextResponse.json({ error: 'This payment was already approved by ' + str(payment.approvedBy) + '.' }, { status: 409 });
    }
    if (str(payment.createdBy).toLowerCase() === auth.username.toLowerCase()) {
      return NextResponse.json({ error: 'Segregation of duties: the payment preparer cannot approve their own payment. Ask another Finance manager.' }, { status: 403 });
    }

    const approvedAt = nowIso();
    db.run('UPDATE supplier_payments SET approvedBy = ?, approvedAt = ?, status = ? WHERE id = ?', [
      auth.username, approvedAt, payment.status === 'Unallocated' ? 'Pending Allocation' : payment.status, id,
    ]);
    saveDb();
    bumpDataStamp('supplier_payments');
    return NextResponse.json({ success: true, approvedBy: auth.username, approvedAt });
  } catch {
    return NextResponse.json({ error: 'Payment approval failed' }, { status: 400 });
  }
}
