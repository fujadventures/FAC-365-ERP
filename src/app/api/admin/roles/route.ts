import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { listRoles, upsertRole, deleteRole, PERM_ACTIONS } from '@/lib/role-store';
import { writeAudit } from '@/lib/audit-store';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = ['Super Admin'];

export async function GET(req: NextRequest) {
  const auth = await authenticate(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, roles: await listRoles(), actions: [...PERM_ACTIONS] });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const result = await upsertRole({
      id: body?.id,
      name: body?.name,
      description: body?.description,
      permissions: body?.permissions,
    });
    if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
    await writeAudit({
      action: 'role.save', actor: auth.username, module: 'admin.roles',
      target: result.role?.id || String(body?.name || ''),
      details: `role "${result.role?.name}" saved`,
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, role: result.role });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ ok: false, error: 'id is required' }, { status: 400 });
  const result = await deleteRole(id);
  if (!result.ok) return NextResponse.json({ ok: false, error: result.error }, { status: 400 });
  await writeAudit({
    action: 'role.delete', actor: auth.username, module: 'admin.roles', target: id,
    details: 'role deleted', ip: req.headers.get('x-forwarded-for') || '',
  });
  return NextResponse.json({ ok: true });
}