import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getAll } from '@/app/api/sync/store';
import { runBioCloudSync, getLastSyncResult, runZkDirectSync, getLastZkRun } from '@/lib/biocloud-sync';

// Manual trigger for the attendance pipelines. Two paths converge on the same
// table: (1) BioCloud cloud API pull, (2) direct ZK device read over TCP 4370
// (pyzk helper script). The same pair also runs automatically every 15 minutes
// inside the server (src/instrumentation.ts). Restricted to
// Super Admin / HR / Manager like the biometric ingest endpoint.

export async function POST(req: NextRequest) {
  const user = await authenticateCsrf(req, ['Super Admin', 'HR', 'Manager']);
  if (user instanceof NextResponse) return user;

  // Deal with auth on both legs before doing any work so errors are clean.
  const cloud = await runBioCloudSync();
  await runZkDirectSync();

  const rows = await getAll('attendance');
  const biometricCount = rows.filter((r: Record<string, unknown>) => String(r.id || '').startsWith('ATT-')).length;

  const result = {
    ok: Boolean(cloud.ok || (getLastZkRun()?.ok ?? false)),
    cloud,
    device: getLastZkRun(),
    totals: { records: rows.length, biometric: biometricCount },
  };
  const anyOk = cloud.ok || Boolean(getLastZkRun()?.ok);
  return NextResponse.json(result, { status: anyOk ? 200 : 502 });
}

export async function GET(req: NextRequest) {
  const user = await authenticateCsrf(req, ['Super Admin', 'HR', 'Manager']);
  if (user instanceof NextResponse) return user;
  const rows = await getAll('attendance');
  const biometricCount = rows.filter((r: Record<string, unknown>) => String(r.id || '').startsWith('ATT-')).length;
  return NextResponse.json({
    last: getLastSyncResult(),
    device: getLastZkRun(),
    totals: { records: rows.length, biometric: biometricCount },
  });
}
