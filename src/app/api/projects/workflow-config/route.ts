import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getSettings, setSettings } from '@/lib/settings-store';
import { writeAudit } from '@/lib/audit-store';
import { DEFAULT_WORKFLOW, normalizeConfig } from '@/lib/project-workflow';

export const dynamic = 'force-dynamic';

const ADMIN_ROLES = ['Super Admin'];

async function readConfig() {
  const settings = await getSettings();
  let raw: unknown = null;
  try { raw = settings.projectWorkflowConfig ? JSON.parse(settings.projectWorkflowConfig) : null; } catch { raw = null; }
  return normalizeConfig(raw || DEFAULT_WORKFLOW);
}

/** Any authenticated user may read the active workflow (to render stages). */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ ok: true, config: await readConfig() });
}

/** Only administrators may change the required approval stages. */
export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req, ADMIN_ROLES);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const incoming = normalizeConfig(body?.config ?? body);
    if (!incoming.stages.length) {
      return NextResponse.json({ ok: false, error: 'At least one approval stage is required' }, { status: 400 });
    }
    incoming.updatedAt = new Date().toISOString();
    incoming.updatedBy = auth.username;
    const ok = await setSettings({ projectWorkflowConfig: JSON.stringify(incoming) }, auth.username);
    if (!ok) return NextResponse.json({ ok: false, error: 'Save failed' }, { status: 500 });
    await writeAudit({
      action: 'project.workflow_config.update', actor: auth.username, module: 'projects',
      target: incoming.id, details: `${incoming.stages.length} stage(s)`,
      ip: req.headers.get('x-forwarded-for') || '',
    });
    return NextResponse.json({ ok: true, config: incoming });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body' }, { status: 400 });
  }
}
