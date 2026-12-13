/**
 * My Work Reports — reporting configuration (deadlines, requirements).
 *
 * GET  /api/work-reports/config   any authenticated user
 * PUT  /api/work-reports/config   Super Admin only (server-validated)
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { getWrConfig, saveWrConfig } from '@/lib/work-report-store';

const NUM = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Number(v);
  return isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
};

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  return NextResponse.json(await getWrConfig());
}

export async function PUT(req: NextRequest) {
  const auth = await authenticateCsrf(req, ['Super Admin']);
  if (auth instanceof NextResponse) return auth;
  try {
    const body = await req.json();
    const current = await getWrConfig();
    const next = await saveWrConfig({
      weeklyDeadlineDay: NUM(body.weeklyDeadlineDay, 1, 7, current.weeklyDeadlineDay),
      monthlyDeadlineDay: NUM(body.monthlyDeadlineDay, 1, 28, current.monthlyDeadlineDay),
      quarterlyDeadlineDay: NUM(body.quarterlyDeadlineDay, 1, 28, current.quarterlyDeadlineDay ?? 10),
      yearlyDeadlineDay: NUM(body.yearlyDeadlineDay, 1, 28, current.yearlyDeadlineDay ?? 20),
      deadlineHour: NUM(body.deadlineHour, 0, 23, current.deadlineHour),
      timezone: typeof body.timezone === 'string' && body.timezone.trim() ? body.timezone.trim() : current.timezone,
      requireAttachments: !!body.requireAttachments,
      requirePlanned: !!body.requirePlanned,
      remindersEnabled: !!body.remindersEnabled,
      remindDaysBefore: NUM(body.remindDaysBefore, 0, 10, current.remindDaysBefore),
      maxAttachments: NUM(body.maxAttachments, 1, 10, current.maxAttachments),
    }, auth.user.username);
    return NextResponse.json({ success: true, config: next });
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}
