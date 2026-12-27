import { hasOrganizationAccess } from '@/lib/access-policy';
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { alertSettings } from '@/lib/workspace-records';
import { alertMuted } from '@/lib/workspace-rules';
import { addNotification, listNotifications, markNotificationsRead } from '@/lib/notification-store';

/* Notifications are stored in the database (they used to live in server memory
   and vanished on restart). Same request and response shapes as before. */

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const rows = await listNotifications(auth.username, hasOrganizationAccess(auth.user));
  // A source the person muted stays on Announcements & Alerts but does not ring the bell.
  const { muted } = alertSettings(await getDb(), auth.username);
  return NextResponse.json(muted.length ? rows.map(row => row.user === auth.username && alertMuted(row, muted) ? { ...row, muted: true } : row) : rows);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }
    const result = await addNotification(body, auth.username);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}

/** Mark the caller's own notifications read: { ids: string[] } or { all: true }. */
export async function PATCH(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const target = body?.all === true ? 'all' : Array.isArray(body?.ids) ? body.ids : null;
    if (!target) return NextResponse.json({ ok: false, error: 'Send ids or all' }, { status: 400 });
    const changed = await markNotificationsRead(auth.username, target);
    return NextResponse.json({ ok: true, changed });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
