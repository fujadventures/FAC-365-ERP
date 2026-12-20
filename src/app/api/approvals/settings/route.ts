import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { isSystemAdministrator } from '@/lib/access-policy';
import { getSettings, lastSlaRun, saveSettings } from '@/lib/approval-engine';

export const dynamic = 'force-dynamic';

/** Reminder, escalation and amount-limit rules. Everyone may read them; administrators change them. */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ settings: await getSettings(), lastRun: await lastSlaRun(), canEdit: isSystemAdministrator(auth.user) });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!isSystemAdministrator(auth.user)) return NextResponse.json({ error: 'Only an ERP administrator can change approval rules.' }, { status: 403 });
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request.' }, { status: 400 }); }
  return NextResponse.json({ ok: true, settings: await saveSettings(body, auth.username) });
}
