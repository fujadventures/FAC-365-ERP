import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll } from '@/lib/db';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { completeInspection, markInspectionMissed } from '@/lib/asset-ops';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({ items: queryAll(db, 'asset_inspections') });
}

/**
 * POST /api/assets/inspections — record an inspection.
 * A failed inspection creates a work order; life-safety gear is quarantined.
 */
export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const result = completeInspection(db, body, actor);
    saveDb();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return assetError(error);
  }
}

/** PATCH /api/assets/inspections — mark an inspection as missed. */
export async function PATCH(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const result = markInspectionMissed(db, String(body.assetId || ''), actor, body.date ? String(body.date) : undefined);
    saveDb();
    return NextResponse.json({ success: true, inspection: result });
  } catch (error) {
    return assetError(error);
  }
}
