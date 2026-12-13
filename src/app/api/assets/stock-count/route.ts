import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb, queryAll } from '@/lib/db';
import { authenticateRequest, assetActor, assetError } from '@/lib/asset-api';
import { startStockCount, recordStockLine } from '@/lib/asset-ops';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({
    counts: queryAll(db, 'asset_stock_counts'),
    lines: queryAll(db, 'asset_stock_count_lines'),
  });
}

export async function POST(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const count = startStockCount(db, body, actor);
    saveDb();
    return NextResponse.json({ success: true, count }, { status: 201 });
  } catch (error) {
    return assetError(error);
  }
}

/** PATCH /api/assets/stock-count — record a count line. */
export async function PATCH(req: NextRequest) {
  const guard = await authenticateRequest(req, true);
  if (guard.error) return guard.error;
  const actor = assetActor(guard.auth);
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const line = recordStockLine(db, body, actor);
    saveDb();
    return NextResponse.json({ success: true, line });
  } catch (error) {
    return assetError(error);
  }
}
