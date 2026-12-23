import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryAll } from '@/lib/db';
import { authenticateRequest, closedWrite } from '@/lib/asset-api';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({
    counts: queryAll(db, 'asset_stock_counts'),
    lines: queryAll(db, 'asset_stock_count_lines'),
  });
}

export const POST = closedWrite;

export const PATCH = closedWrite;
