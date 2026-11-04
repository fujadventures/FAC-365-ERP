import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { DEFAULT_SETTINGS, getSettings, setSettings } from '@/lib/settings-store';
import { writeAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = ['Super Admin'];
const ALLOWED_KEYS = new Set(Object.keys(DEFAULT_SETTINGS));

export async function GET(req: NextRequest) {
  const auth = await authenticate(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, settings: await getSettings(), allowedKeys: [...ALLOWED_KEYS] });
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ ok: false, error: 'Invalid body' }, { status: 400 });
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
      if (!ALLOWED_KEYS.has(k)) continue;
      clean[k] = String(v == null ? '' : v).slice(0, 2000);
    }
    if (!Object.keys(clean).length) {
      return NextResponse.json({ ok: false, error: 'No recognized settings provided' }, { status: 400 });
    }
    const ok = await setSettings(clean, auth.username);
    if (!ok) return NextResponse.json({ ok: false, error: 'Save failed' }, { status: 500 });
    await writeAudit({
      action: 'settings.update', actor: auth.username, module: 'admin.settings',
      target: Object.keys(clean).join(','), details: `updated ${Object.keys(clean).length} key(s)`,
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, settings: await getSettings() });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }
}