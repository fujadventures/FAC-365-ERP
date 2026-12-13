import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll } from '@/lib/db';
import { str } from '@/lib/finance-store';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { requestDisposal, decideDisposal, recordDisposal } from '@/lib/asset-ops';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({ items: queryAll(db, 'asset_disposals') });
}

export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const row = requestDisposal(db, body, actor);
    saveDb();
    return NextResponse.json({ success: true, disposal: row }, { status: 201 });
  } catch (error) {
    return assetError(error);
  }
}

/**
 * PATCH /api/assets/disposal — approve/reject/record.
 * Chain stays inside Assets: supervisor → Assets manager → disposed.
 */
export async function PATCH(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const id = String(body.id || '');
    if (!id) return NextResponse.json({ error: 'Disposal id is required.' }, { status: 400 });
    const action = String(body.action || '');
    if (action === 'approve' || action === 'reject') {
      const row = decideDisposal(db, id, action, actor, body.reason ? String(body.reason) : undefined);
      saveDb();
      return NextResponse.json({ success: true, disposal: row });
    }
    if (action === 'record') {
      const row = recordDisposal(db, id, actor);
      saveDb();
      return NextResponse.json({ success: true, disposal: row });
    }
    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    return assetError(error);
  }
}
