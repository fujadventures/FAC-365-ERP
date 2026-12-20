import { NextRequest, NextResponse } from 'next/server';
import { getDb, saveDb } from '@/lib/db';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import type { JobUser } from '@/lib/my-job';
import { isQuarter, quarterOf, reviewScore, scoreNotices, scorecardView, setScoreTarget, submitScore } from '@/lib/kpi-scorecard';
import { addNotification } from '@/lib/notification-store';

/**
 * GET /api/hr/my-kpis?period=2026-Q4 - my KPI scorecard for the quarter, and
 * the scorecards I review (my direct reports; everyone for HR and Strategy).
 */
export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const requested = new URL(req.url).searchParams.get('period') || '';
  const period = isQuarter(requested) ? requested : quarterOf();
  const db = await getDb();
  return NextResponse.json(scorecardView(db, auth.user as JobUser, period));
}

/**
 * POST /api/hr/my-kpis
 * submit { period, index, actual, note } - the employee records an actual
 * target { empId, period, index, target, direction } - manager / HR / Strategy
 * review { empId, period, index, decision: approve | return, note }
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const user = { ...(auth.user as JobUser), username: auth.username };
  try {
    const body = await req.json() as Record<string, unknown>;
    const db = await getDb();
    const period = String(body.period || '');
    const index = Number(body.index);
    const action = String(body.action || '');
    let row;
    if (action === 'submit') {
      row = submitScore(db, { period, index, actual: Number(body.actual), note: String(body.note || '') }, user);
    } else if (action === 'target') {
      row = setScoreTarget(db, { empId: String(body.empId || ''), period, index, target: Number(body.target), direction: String(body.direction || '') }, user);
    } else if (action === 'review') {
      row = reviewScore(db, { empId: String(body.empId || ''), period, index, decision: String(body.decision || ''), note: String(body.note || '') }, user);
    } else {
      return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
    saveDb();
    if (action !== 'target') {
      for (const notice of scoreNotices(db, row, user)) {
        await addNotification({ ...notice, read: false, date: new Date().toISOString() }, auth.username).catch(() => undefined);
      }
    }
    return NextResponse.json({ success: true, row });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The request failed.';
    const status = /not found/i.test(message) ? 404 : /^only /i.test(message) ? 403 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
