import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { isFinanceStaff } from '@/lib/finance-access';
import { getDb, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { runEventAlertSweep } from '@/lib/event-alerts';

export const dynamic = 'force-dynamic';

/**
 * Time-driven event alerts - advances past their settlement date and buckets
 * nearly gone. Finance may run it by hand; the daily sweep also happens on the
 * first Finance read of Event Finance, so nothing needs a clock.
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!isFinanceStaff(auth.user)) {
    return NextResponse.json({ error: 'Finance access is required.' }, { status: 403 });
  }
  const db = await getDb();
  const result = runEventAlertSweep(db, auth.username);
  if (result.overdueAlerts || result.budgetAlerts) {
    saveDb();
    bumpDataStamp('event_notifications');
  }
  return NextResponse.json({ ok: true, ...result });
}
