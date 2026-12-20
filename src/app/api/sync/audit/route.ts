import { hasOrganizationAccess, inDepartment } from '@/lib/access-policy';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { addActivity, listActivity } from '@/lib/notification-store';

/* The activity feed is stored in the database (it used to live in server memory
   and vanished on restart). Same request and response shapes as before. */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const rows = await listActivity();
  return NextResponse.json(hasOrganizationAccess(auth.user)
    ? rows
    : rows.filter(row => row.user === auth.username || row.actor === auth.username || inDepartment(auth.user, String(row.dept || row.department || ''))));
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }
    /* Never trust a browser-supplied actor or IP: stamp both on the server. */
    const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim()
      || req.headers.get('x-real-ip')
      || 'unknown';
    await addActivity(body, auth.username, ip);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
