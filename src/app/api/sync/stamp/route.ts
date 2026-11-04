import { NextRequest, NextResponse } from 'next/server';
import { getDataStamp, bumpDataStamp } from '@/app/api/sync/store';
import { authenticate, authenticateCsrf } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, ...getDataStamp() });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const { tables } = await req.json().catch(() => ({}));
  const stamp = bumpDataStamp(...(Array.isArray(tables) ? tables.map(String) : []));
  return NextResponse.json({ ok: true, stamp });
}