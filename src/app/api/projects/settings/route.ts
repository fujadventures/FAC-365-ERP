import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getSettings, setSettings } from '@/lib/settings-store';
import { writeAudit } from '@/lib/audit-store';
import { DEFAULT_WORKFLOW, normalizeConfig } from '@/lib/project-workflow';

/*
 * Projects settings (06-Projects--settings.html): who approves stages 1 to 3,
 * the amount above which Finance reviews, and the two health rules. Everyone in
 * Projects reads them; only a system administrator changes them, as before.
 */

export const dynamic = 'force-dynamic';

const STAGES = { stage1: 'dept-manager', stage2: 'finance', stage3: 'final' } as const;
const STAGE_KEYS = ['stage1', 'stage2', 'stage3'] as const;
const ROLES = ['dept-manager', 'finance-reviewer', 'strategic-reviewer', 'final-approver'];
const bounded = (value: unknown, max: number) => {
  const n = value === '' || value === null || value === undefined ? NaN : Number(value);
  return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
};

async function read() {
  const settings = await getSettings();
  let raw: unknown = null;
  try { raw = JSON.parse(settings.projectWorkflowConfig || 'null'); } catch { /* the default applies */ }
  const config = normalizeConfig(raw || DEFAULT_WORKFLOW);
  const roleOf = (id: string) => config.stages.find(stage => stage.id === id)?.approverRole || '';
  return { config, values: {
    stage1: roleOf(STAGES.stage1), stage2: roleOf(STAGES.stage2), stage3: roleOf(STAGES.stage3),
    financeAbove: Number(settings.projectApprovalThreshold) || 0,
    atRiskPct: Number(settings.projectAtRiskPct) || 0,
    escalateDays: Number(settings.projectEscalateDays) || 0,
  } };
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json((await read()).values);
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
  const financeAbove = bounded(body.financeAbove, 1e10);
  const atRiskPct = bounded(body.atRiskPct, 100);
  const escalateDays = bounded(body.escalateDays, 365);
  if (financeAbove === null || atRiskPct === null || escalateDays === null) {
    return NextResponse.json({ error: 'Enter an amount, a percent up to 100 and days up to 365.' }, { status: 400 });
  }
  const { config, values } = await read();
  // The default config shares its stage objects, so change copies only.
  const stages = config.stages.map(stage => ({ ...stage }));
  for (const key of STAGE_KEYS) {
    if (!ROLES.includes(String(body[key]))) return NextResponse.json({ error: 'Choose an approver for every stage.' }, { status: 400 });
    const stage = stages.find(item => item.id === STAGES[key]);
    if (stage) stage.approverRole = body[key] as typeof stage.approverRole;
  }
  const next = { stage1: body.stage1, stage2: body.stage2, stage3: body.stage3, financeAbove, atRiskPct, escalateDays };
  const saved = await setSettings({
    projectWorkflowConfig: JSON.stringify({ ...config, stages, updatedAt: new Date().toISOString(), updatedBy: auth.username }),
    projectApprovalThreshold: String(financeAbove), projectAtRiskPct: String(atRiskPct), projectEscalateDays: String(escalateDays),
  }, auth.username);
  if (!saved) return NextResponse.json({ error: 'The settings were not saved.' }, { status: 500 });
  const changed = Object.entries(next).filter(([key, value]) => values[key as keyof typeof values] !== value).map(([key, value]) => `${key}: ${value}`);
  await writeAudit({ action: 'settings', actor: auth.user.name || auth.username, module: 'projects-settings', target: 'projects', details: changed.join(', ') || 'No change' });
  return NextResponse.json({ ok: true, ...next });
}
