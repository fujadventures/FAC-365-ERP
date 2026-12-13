import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll, queryById, upsert } from '@/lib/db';
import { nowIso, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { fileWarrantyClaim, writeAssetAudit } from '@/lib/asset-ops';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({ items: queryAll(db, 'warranty_claims') });
}

export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const claim = fileWarrantyClaim(db, {
      warrantyId: body.warrantyId ? String(body.warrantyId) : undefined,
      assetId: String(body.assetId || ''),
      workOrderId: body.workOrderId ? String(body.workOrderId) : undefined,
      amount: Number(body.amount) || 0,
      savedAmount: Number(body.savedAmount) || Number(body.amount) || 0,
      notes: body.notes ? String(body.notes) : undefined,
    }, actor);
    saveDb();
    return NextResponse.json({ success: true, claim }, { status: 201 });
  } catch (error) {
    return assetError(error);
  }
}

/** PATCH /api/assets/claims — approve or reject a claim. */
export async function PATCH(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const id = String(body.id || '');
    const decision = String(body.action || '');
    if (!id) return NextResponse.json({ error: 'Claim id is required.' }, { status: 400 });
    const db = await getDb();
    const claim = queryById(db, 'warranty_claims', id);
    if (!claim) return NextResponse.json({ error: 'Claim not found.' }, { status: 404 });
    const status = decision === 'reject' ? 'Rejected' : decision === 'approve' ? 'Approved' : 'Filed';
    const next = { ...claim, status, decidedAt: nowIso() };
    upsert(db, 'warranty_claims', next);
    writeAssetAudit(db, { entity: 'warranty_claim', entityId: id, action: `Claim ${status}`, actor, reason: body.reason ? String(body.reason) : undefined });
    saveDb();
    return NextResponse.json({ success: true, claim: next });
  } catch (error) {
    return assetError(error);
  }
}
