import { NextRequest, NextResponse } from 'next/server';
import { getDb, queryAll } from '@/lib/db';
import { authenticateRequest, closedWrite } from '@/lib/asset-api';

export async function GET(req: NextRequest) {
  const guard = await authenticateRequest(req);
  if (guard.error) return guard.error;
  const db = await getDb();
  return NextResponse.json({
    items: queryAll(db, 'maintenance_plans'),
    links: queryAll(db, 'maintenance_plan_assets'),
  });
}

export const POST = closedWrite;

export const PATCH = closedWrite;
