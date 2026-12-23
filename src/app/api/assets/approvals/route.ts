import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryAll } from '@/lib/db';
import { str } from '@/lib/finance-store';
import { authenticateRequest, closedWrite } from '@/lib/asset-api';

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

export const POST = closedWrite;
