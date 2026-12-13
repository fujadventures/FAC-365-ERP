import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll, upsert } from '@/lib/db';
import { nowIso, str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { createRequest, approveRequest, rejectRequest, issueAsset, returnAsset, hasBookingClash, writeAssetAudit } from '@/lib/asset-ops';

const requestAssets = (request: Record<string, unknown> | undefined): string[] => {
  if (!request) return [];
  let items: Array<Record<string, unknown>> = [];
  try { items = JSON.parse(String(request.items || '[]')); } catch { items = []; }
  const ids = items.map(i => str(i.assetId)).filter(Boolean);
  if (str(request.assetId)) ids.push(str(request.assetId));
  return [...new Set(ids)];
};

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({ items: queryAll(db, 'asset_requests') });
}

export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const row = createRequest(db, body, actor);
    saveDb();
    return NextResponse.json({ success: true, request: row }, { status: 201 });
  } catch (error) {
    return assetError(error);
  }
}

/**
 * PATCH /api/assets/requests — the Assets-only request workflow.
 * approve {stage:'supervisor'|'manager'}, reject, issue (QR+signature), return.
 */
export async function PATCH(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const id = String(body.id || '');
    const action = String(body.action || '');
    if (!id) return NextResponse.json({ error: 'Request id is required.' }, { status: 400 });
    const row = queryAll(db, 'asset_requests').find(r => str(r.id) === id);
    if (!row) return NextResponse.json({ error: 'Request not found.' }, { status: 404 });

    if (action === 'approve' || action === 'ready') {
      const stage = body.stage === 'manager' || action === 'ready' ? 'manager' : 'supervisor';
      const next = approveRequest(db, id, stage, actor);
      saveDb();
      return NextResponse.json({ success: true, request: next });
    }
    if (action === 'reject') {
      const next = rejectRequest(db, id, String(body.reason || 'Rejected'), actor);
      saveDb();
      return NextResponse.json({ success: true, request: next });
    }
    if (action === 'edit') {
      if (['Issued', 'Returned'].includes(str(row.status))) {
        return NextResponse.json({ error: 'An issued or returned request can no longer be edited.' }, { status: 400 });
      }
      const from = body.requiredDate ? String(body.requiredDate) : str(row.requiredDate);
      const to = body.returnDate ? String(body.returnDate) : str(row.returnDate);
      const clash = hasBookingClash(db, requestAssets(row), from, to, id);
      const next = {
        ...row,
        tripName: body.tripName !== undefined ? String(body.tripName) : str(row.tripName),
        purpose: body.notes !== undefined ? String(body.notes) : str(row.purpose),
        requiredDate: from,
        returnDate: to,
        people: body.people !== undefined ? Number(body.people) || 1 : row.people,
        kitId: body.kitId !== undefined ? String(body.kitId) : str(row.kitId),
        assetCat: body.assetCat !== undefined ? String(body.assetCat) : str(row.assetCat),
        clashStatus: clash ? 'clash' : 'ok',
        clashNote: clash ? `Overlaps booking ${str(clash.id)}` : 'OK',
        updatedAt: nowIso(),
      };
      upsert(db, 'asset_requests', next);
      writeAssetAudit(db, { entity: 'asset_request', entityId: id, action: 'Edited', actor });
      saveDb();
      return NextResponse.json({ success: true, request: next });
    }
    if (action === 'issue') {
      const assetId = String(body.assetId || requestAssets(row)[0] || '');
      if (!assetId) return NextResponse.json({ error: 'Choose an asset to issue.' }, { status: 400 });
      const next = issueAsset(db, {
        requestId: id, assetId,
        signature: body.signature ? String(body.signature) : undefined,
        conditionOut: body.condition ? String(body.condition) : undefined,
        photos: Array.isArray(body.photos) ? body.photos : [],
      }, actor);
      saveDb();
      return NextResponse.json({ success: true, ...next });
    }
    if (action === 'return') {
      const next = returnAsset(db, {
        requestId: id,
        condition: String(body.condition || 'Good'),
        photos: Array.isArray(body.photos) ? body.photos : [],
        notes: body.notes ? String(body.notes) : undefined,
      }, actor);
      saveDb();
      return NextResponse.json({ success: true, ...next });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    return assetError(error);
  }
}
