import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll, queryById, upsert } from '@/lib/db';
import { nowIso, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { approveWorkOrder, decideDisposal, writeAssetAudit } from '@/lib/asset-ops';

/**
 * GET /api/assets/approvals — everything in Assets waiting for a decision.
 * Chain stays inside Assets: supervisor, then Assets manager. No Finance/Auditor.
 */
export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  const disposals = queryAll(db, 'asset_disposals')
    .filter(d => str(d.status) === 'Requested')
    .map(d => ({ type: 'disposal', id: str(d.id), title: `Disposal · ${str(d.assetId)}`, value: Number(d.saleValue) || 0, stage: str(d.stage), requestedBy: str(d.requestedBy) }));
  const workOrders = queryAll(db, 'work_orders')
    .filter(w => ['Fault reported', 'Open'].includes(str(w.status)))
    .map(w => ({ type: 'work-order', id: str(w.id), title: str(w.title), value: Number(w.estimatedCost) || 0, stage: 'supervisor', requestedBy: str(w.requestedBy) }));
  const claims = queryAll(db, 'warranty_claims')
    .filter(c => str(c.status) === 'Filed')
    .map(c => ({ type: 'claim', id: str(c.id), title: `Warranty claim · ${str(c.assetId)}`, value: Number(c.amount) || 0, stage: 'assets-manager', requestedBy: str(c.createdBy) }));
  return NextResponse.json({ items: [...disposals, ...workOrders, ...claims] });
}

/** POST /api/assets/approvals — approve/reject/return/record an item. */
export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const type = String(body.type || '');
    const id = String(body.id || '');
    const action = String(body.action || 'approve');
    if (!id) return NextResponse.json({ error: 'Item id is required.' }, { status: 400 });

    if (type === 'disposal') {
      if (action === 'record') {
        const { recordDisposal } = await import('@/lib/asset-ops');
        const row = recordDisposal(db, id, actor);
        saveDb();
        return NextResponse.json({ success: true, disposal: row });
      }
      const row = decideDisposal(db, id, action === 'approve' ? 'approve' : 'reject', actor, body.reason ? String(body.reason) : undefined);
      saveDb();
      return NextResponse.json({ success: true, disposal: row });
    }
    if (type === 'work-order') {
      if (action === 'approve') {
        const result = approveWorkOrder(db, id, actor);
        saveDb();
        return NextResponse.json({ success: true, ...result });
      }
      const wo = queryById(db, 'work_orders', id);
      if (!wo) return NextResponse.json({ error: 'Work order not found.' }, { status: 404 });
      const next = { ...wo, status: action === 'return' ? 'Open' : 'Cancelled', updatedAt: nowIso() };
      upsert(db, 'work_orders', next);
      writeAssetAudit(db, { entity: 'work_order', entityId: id, action: action === 'return' ? 'Returned' : 'Rejected', actor, reason: body.reason ? String(body.reason) : undefined });
      saveDb();
      return NextResponse.json({ success: true, workOrder: next });
    }
    if (type === 'claim') {
      const claim = queryById(db, 'warranty_claims', id);
      if (!claim) return NextResponse.json({ error: 'Claim not found.' }, { status: 404 });
      const next = { ...claim, status: action === 'approve' ? 'Approved' : action === 'reject' ? 'Rejected' : 'Filed', decidedAt: nowIso() };
      upsert(db, 'warranty_claims', next);
      writeAssetAudit(db, { entity: 'warranty_claim', entityId: id, action: `Claim ${next.status}`, actor });
      saveDb();
      return NextResponse.json({ success: true, claim: next });
    }
    return NextResponse.json({ error: 'Unknown approval type.' }, { status: 400 });
  } catch (error) {
    return assetError(error);
  }
}
