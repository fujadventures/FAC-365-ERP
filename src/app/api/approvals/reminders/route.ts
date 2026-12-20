import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { isSystemAdministrator } from '@/lib/access-policy';
import { runSlaSweep } from '@/lib/approval-engine';
import { collectWaitingItems } from '@/lib/approval-waiting';

export const dynamic = 'force-dynamic';

/** Run the reminder and escalation check now (it also runs every 30 minutes on its own). */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!isSystemAdministrator(auth.user)) return NextResponse.json({ error: 'Only an ERP administrator can run the reminder check.' }, { status: 403 });
  return NextResponse.json(await runSlaSweep(await collectWaitingItems()));
}
