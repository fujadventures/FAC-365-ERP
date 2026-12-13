import {hasOrganizationAccess,inDepartment} from '@/lib/access-policy';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { auditLogs as store } from '../store';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(hasOrganizationAccess(auth.user)?store:store.filter(row=>row.user===auth.username||row.actor===auth.username||inDepartment(auth.user,String(row.dept||row.department||''))));
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }
    /* Never trust a browser-supplied actor or IP: stamp both on the server. */
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
      || req.headers.get('x-real-ip')
      || 'unknown';
    store.push({ ...body, user: auth.username, ip, time: new Date().toISOString() });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
