import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getAll } from '@/app/api/sync/store';
import { getLastSyncResult, runAttendanceSync, getLastZkRun } from '@/lib/biocloud-sync';
import { isHrAdmin } from '@/lib/hr-roles';
import { writeAudit } from '@/lib/audit-store';

// Manual trigger for the attendance pipelines. Two paths converge on the same
// table: (1) BioCloud cloud API pull, (2) direct ZK device read over TCP 4370
// (pyzk helper script). The same pair also runs automatically every 15 minutes
// inside the server (src/instrumentation.ts). Open to HR administration, as on
// the screen, and to the roles of the biometric ingest endpoint.

const ROLES = ['Super Admin', 'HR', 'Manager'];

async function allowed(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse || isHrAdmin(auth.user) || ROLES.includes(String(auth.user.role))) return auth;
  return NextResponse.json({ error: 'HR administration access required.' }, { status: 403 });
}

async function totals() {
  const rows = await getAll('attendance');
  return { records: rows.length, biometric: rows.filter((r: Record<string, unknown>) => String(r.id || '').startsWith('ATT-')).length };
}

export async function POST(req: NextRequest) {
  const auth = await allowed(req);
  if (auth instanceof NextResponse) return auth;

  await runAttendanceSync();
  const cloud = getLastSyncResult(), device = getLastZkRun();
  const ok = Boolean(cloud?.ok || device?.ok);
  await writeAudit({
    action: 'attendance.sync', actor: auth.username, module: 'hr.attendance', target: 'device + cloud',
    details: `device=${device?.ok ? `ok new=${device.inserted} updated=${device.updated}` : `failed: ${device?.failed || 'no answer'}`}; cloud=${cloud?.ok ? `ok new=${cloud.inserted} updated=${cloud.updated}` : `failed: ${cloud?.error || 'no answer'}`}`,
    ip: req.headers.get('x-forwarded-for') || '',
  });
  return NextResponse.json({ ok, cloud, last: cloud, device, totals: await totals() }, { status: ok ? 200 : 502 });
}

export async function GET(req: NextRequest) {
  const auth = await allowed(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json({ last: getLastSyncResult(), device: getLastZkRun(), totals: await totals() });
}
