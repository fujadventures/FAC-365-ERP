import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { listBudgetTransfers, requestBudgetTransfer, decideBudgetTransfer, canSeeTransfer, transferTargets } from '@/lib/budget-transfers';

/** GET — the transfers this person may see. POST — ask for, approve, reject or withdraw a transfer. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  // ?budgets=1: the Active budgets a transfer can move between. Other departments' rows show only their name.
  if (new URL(req.url).searchParams.get('budgets')) return NextResponse.json(transferTargets(db, auth.user));
  return NextResponse.json(listBudgetTransfers(db).filter(t => canSeeTransfer(auth.user, t)));
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request body' }, { status: 400 }); }
  const db = await getDb();
  const action = String(body.action || 'request');
  let transaction = false;
  try {
    db.run('BEGIN'); transaction = true;
    const transfer = action === 'request'
      ? requestBudgetTransfer(db, auth.user, { fromBudgetId: String(body.fromBudgetId || ''), toBudgetId: String(body.toBudgetId || ''), amount: Number(body.amount), reason: String(body.reason || '') })
      : ['approve', 'reject', 'cancel'].includes(action)
        ? decideBudgetTransfer(db, auth.user, String(body.id || ''), action as 'approve' | 'reject' | 'cancel', String(body.note || ''))
        : null;
    if (!transfer) throw new Error('Unknown action.');
    db.run('COMMIT'); transaction = false; saveDb();
    bumpDataStamp('finance_budgets');
    const { budgets, ...saved } = transfer as typeof transfer & { budgets?: unknown[] };
    return NextResponse.json({ success: true, transfer: saved, budgets: budgets || [] }, { status: action === 'request' ? 201 : 200 });
  } catch (e) {
    if (transaction) db.run('ROLLBACK');
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Budget transfer failed' }, { status: 409 });
  }
}
