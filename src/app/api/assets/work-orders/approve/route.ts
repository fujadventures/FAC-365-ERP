import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { approveWorkOrder } from '@/lib/asset-ops';

/**
 * POST /api/assets/work-orders/approve — approve a repair work order.
 * The warranty is checked first; when covered the response is
 * "Covered — claim, do not pay" and a claim is filed instead of paying.
 */
export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Work order id is required.' }, { status: 400 });
    const db = await getDb();
    const result = approveWorkOrder(db, id, actor);
    saveDb();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return assetError(error);
  }
}
