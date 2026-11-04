import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { listModules, updateModule } from '@/lib/module-registry';
import { writeAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = ['Super Admin'];

export async function GET(req: NextRequest) {
  const auth = await authenticate(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, modules: await listModules() });
}

export async function PATCH(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const { id, ...patch } = (body || {}) as { id?: string } & Record<string, unknown>;
    if (!id) return NextResponse.json({ ok: false, error: 'id is required' }, { status: 400 });
    const result = await updateModule(String(id), patch);
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    await writeAudit({
      action: 'module.update', actor: auth.username, module: 'admin.modules',
      target: String(id), details: JSON.stringify(patch).slice(0, 500),
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, module: result.module });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }
}