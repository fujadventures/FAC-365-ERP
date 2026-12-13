import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { printTags } from '@/lib/asset-ops';

/** POST /api/assets/tags/print — mark tags printed and return the label data. */
export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const ids = Array.isArray(body.assetIds) ? (body.assetIds as unknown[]).map(String) : [];
    const db = await getDb();
    const labels = printTags(db, ids, actor);
    saveDb();
    return NextResponse.json({ success: true, labels });
  } catch (error) {
    return assetError(error);
  }
}
