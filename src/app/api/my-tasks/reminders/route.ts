/**
 * My Tasks & Daily Work — automatic reminders.
 *
 * GET /api/my-tasks/reminders
 *
 * Builds the reminders that are due today for the signed-in person: a task
 * that is nearly due, a task that is overdue, and a missing daily report.
 * The notification log makes sure the same reminder is never sent twice on the
 * same day. It also returns the count so the page can show a badge.
 */
import { NextRequest, NextResponse } from 'next/server';
import { authenticate } from '@/lib/auth';
import { getAllTasks, sentKeysFor, listInAppNotifications } from '@/lib/my-task-store';
import { alertReminder } from '@/lib/my-task-notify';
import { actorOf, canSeeTask, missingDailyReportReminder, taskReminders, todayInDubai } from '@/lib/my-tasks';
import { listNotifications } from '@/lib/notification-store';
import { getAllReports } from '@/lib/work-report-store';
import type { TaskReminder } from '@/types/my-tasks';

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;
  const actor = actorOf(auth.user);
  const today = todayInDubai();

  const tasks = (await getAllTasks()).filter(t => canSeeTask(t, actor));
  const candidates: TaskReminder[] = taskReminders(tasks, actor.username, today);

  /* Daily report: submitted, in review or approved for today? */
  const reports = await getAllReports();
  const hasDaily = reports.some(r =>
    r.empId === actor.username && r.periodType === 'daily' && r.periodKey === today && r.status !== 'Draft');
  const missing = missingDailyReportReminder(hasDaily, actor.username, today);
  if (missing) candidates.push(missing);

  const already = await sentKeysFor(actor.username, today);
  const fresh = candidates.filter(r => !already.has(r.key));

  for (const r of fresh) {
    const title = r.taskId ? tasks.find(t => t.id === r.taskId)?.title || r.title : r.title;
    await alertReminder(r, actor.username, title, today);
  }

  /* Alerts that came from other people (a new task, a comment, a report
     decision) are shown in the same inbox. */
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const seen = new Set(fresh.map(r => r.key));
  // The page puts each alert in the bell as `alert:<key>`: one that is there already is not sent again.
  const inBell = new Set((await listNotifications(actor.username, false)).map(n => n.requestId));
  const alerts = (await listInAppNotifications(actor.username, since))
    .filter(n => !inBell.has(`alert:${n.eventKey}`) && !seen.has(n.eventKey) && !['task-due', 'task-overdue', 'report-missing'].includes(n.kind))
    .slice(0, 20)
    .map(n => {
      let message = '';
      try { message = String(JSON.parse(n.data || '{}').message || ''); } catch { /* empty */ }
      return { key: n.eventKey, kind: n.kind, message, createdAt: n.createdAt, taskId: n.taskId, reportId: n.reportId };
    });

  return NextResponse.json({
    today,
    reminders: fresh,
    alerts,
    openReminders: candidates.length,
  });
}
