import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { queryAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req, ['Super Admin', 'Manager']);
  if (auth instanceof NextResponse) return auth;
  const sp = req.nextUrl.searchParams;
  const num = (v: string | null, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);
  const result = await queryAudit({
    q: sp.get('q') || undefined,
    module: sp.get('module') || undefined,
    actor: sp.get('actor') || undefined,
    from: sp.get('from') || undefined,
    to: sp.get('to') || undefined,
    limit: num(sp.get('limit'), 100),
    offset: num(sp.get('offset'), 0),
  });
  return NextResponse.json({ ok: true, ...result });
}