import type { Database as SqlJsDatabase } from 'sql.js';
import { hasOrganizationAccess, inDepartment, isOrganizationManager, normalizeAccess } from '@/lib/access-policy';
import type { Account } from '@/lib/asset-server';
import { addDaysISO, isWorkingDay, policyFromSettings } from '@/lib/attendance';
import { getDb, queryAll, saveDb } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { approvedLeave } from '@/lib/leave-days';
import { dubaiToday } from '@/lib/marketing-server';
import { getAllTasks } from '@/lib/my-task-store';
import { addNotification } from '@/lib/notification-store';
import { day, text } from '@/lib/org-rules';
import { same } from '@/lib/org-records';
import { getSettings } from '@/lib/settings-store';
import { calendarItems } from '@/lib/workspace-calendar';
import { alertSettings, saveWorkspaceRecord, workspaceRecords } from '@/lib/workspace-records';
import { alertSource, fromMyTask, weekStart, workStage } from '@/lib/workspace-rules';
import { workFeed, type FeedItem, type Me } from '@/lib/workspace-server';
import { firstWorkday, lateTaskText, morningText, weeklyText, type Said } from '@/lib/workspace-summary-rules';

/*
 * What the ERP tells people by itself, as an alert in the bell: the own day each
 * morning, the team each week, and a task that stays late. Counted from the same
 * lists as My Tasks, so an alert and the page cannot differ.
 */
const LATE_DAYS = 3;
const daysTo = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
const employeeOf = (db: SqlJsDatabase, person: Account) => person.email ? queryAll(db, 'employees').find(row => same(row.email, person.email)) : undefined;
const isManager = (person: Account) => /^(manager|super admin)$/i.test(text(person.role));
export const wants = (db: SqlJsDatabase, username: string, type: string) => !alertSettings(db, username).muted.includes(alertSource({ type }));
export const workPolicy = async () => policyFromSettings(await getSettings() as unknown as Record<string, string>);

/** One alert with its Arabic words. The key keeps it to one, also after the server starts again. */
export async function tell(user: string, type: string, title: Said, said: Said, link: string, key?: string): Promise<boolean> {
  const saved = await addNotification({ user, type, title: title.en, message: `${title.en}: ${said.en}`.slice(0, 600), messageAr: `${title.ar}: ${said.ar}`.slice(0, 600), link, ...(key ? { dedupeKey: `${key}:${user}` } : {}) }, 'system');
  return !saved.duplicate;
}
/** Runs for each person on their own: one record that cannot be read does not stop the others. */
async function each(people: Account[], what: string, run: (person: Account) => Promise<boolean>): Promise<number> {
  let sent = 0;
  for (const person of people) try { if (await run(person)) sent++; } catch (cause) { console.error(`[workspace] ${what} not made:`, cause instanceof Error ? cause.message : ''); }
  return sent;
}

/** The own day. Nothing goes to a person on leave, or with nothing to do. */
export async function sendMorning(today = dubaiToday()): Promise<number> {
  const db = await getDb();
  return each(await accountList(), 'a morning summary was', async person => {
    if (!wants(db, person.username, 'morning')) return false;
    // The morning report already has the own tasks, decisions and meetings.
    if (isOrganizationManager(person) && wants(db, person.username, 'morning-report')) return false;
    const employee = employeeOf(db, person);
    if (employee && approvedLeave(db, { id: employee.id }, today, today).length) return false;
    const open = (await workFeed(db, person as Me)).filter(item => item.state !== 'Done');
    const count = (stage: string) => open.filter(item => workStage(item, today) === stage).length;
    const meetings = calendarItems(db, person as Me, text(employee?.id)).filter(row => row.kind === 'Meeting' && row.from <= today && row.to >= today).sort((a, b) => a.start.localeCompare(b.start));
    const said = morningText({ late: count('Overdue'), due: count('Due today'), approvals: open.filter(item => item.approval).length, meetings: meetings.map(row => ({ time: row.start, title: row.title })) });
    if (!said || !await tell(person.username, 'morning', { en: 'Your day', ar: 'يومك' }, said, '/my-work', `morning:${today}`)) return false;
    // Yesterday's summary says nothing any more, so it does not stay in the number on the bell.
    db.run("UPDATE sync_notifications SET read = 1, read_at = ? WHERE recipient = ? AND read = 0 AND dedupe_key LIKE 'morning:%' AND dedupe_key <> ?", [new Date().toISOString(), person.username, `morning:${today}:${person.username}`]);
    saveDb();
    return true;
  });
}

/** The people who report to a manager, and the staff of the own department. */
export const teamOf = (boss: Account, people: Account[]): Account[] => people.filter(one => one.username !== boss.username
  && ((same(one.managerUsername, boss.username) && (hasOrganizationAccess(boss) || inDepartment(boss, text(one.dept))))
    || (!!boss.dept && normalizeAccess(one.dept) === normalizeAccess(boss.dept) && !isManager(one))));

/** Work somebody gave. A private to-do, and a decision, are nobody else's business. */
const given = (item: FeedItem) => !item.own && !item.approval && !/^(decided|answer|correct|rate|report):/.test(item.id);

/** The team, on the first working day of the week. */
export async function sendWeekly(today = dubaiToday()): Promise<number> {
  const db = await getDb();
  const people = await accountList();
  const monday = weekStart(today);
  const [from, to] = [addDaysISO(monday, -7), addDaysISO(monday, -1)];
  const work = new Map<string, FeedItem[]>();
  return each(people.filter(isManager), 'a weekly summary was', async boss => {
    if (!wants(db, boss.username, 'weekly')) return false;
    const [late, away]: [{ title: string; who: string; due: string }[], { name: string; from: string; to: string }[]] = [[], []];
    let done = 0;
    for (const one of teamOf(boss, people)) {
      if (!work.has(one.username)) work.set(one.username, (await workFeed(db, one as Me, from)).filter(given));
      const items = work.get(one.username)!;
      done += items.filter(item => item.state === 'Done' && item.doneOn >= from && item.doneOn <= to).length;
      late.push(...items.filter(item => workStage(item, today) === 'Overdue').map(item => ({ title: item.title, who: one.name, due: item.due })));
      const employee = employeeOf(db, one);
      if (employee) away.push(...approvedLeave(db, { id: employee.id }, today, addDaysISO(monday, 6)).map(leave => ({ name: one.name, ...leave })));
    }
    const said = weeklyText({ done, late: late.sort((a, b) => a.due.localeCompare(b.due)), away: away.sort((a, b) => a.from.localeCompare(b.from)) });
    return !!said && tell(boss.username, 'weekly', { en: 'Your team', ar: 'فريقك' }, said, '/planner?legacy=1', `weekly:${monday}`);
  });
}

/** Tasks a manager gave that are three days late: told once for each due date. */
export async function sendLateTasks(today = dubaiToday()): Promise<number> {
  const db = await getDb();
  const tasks = await getAllTasks();
  const limit = addDaysISO(today, -LATE_DAYS);
  const people = await accountList();
  const names = new Map(people.map(one => [one.username, one.name]));
  return each(people, 'an alert about late tasks was', async boss => {
    const told = new Set(workspaceRecords(db, boss.username, 'late-told').map(row => text(row.id)));
    const found = tasks.flatMap(task => {
      const item = task.assignedBy === boss.username && task.assignedTo !== boss.username ? fromMyTask(task, task.assignedTo) : null;
      if (!item || workStage(item, today) !== 'Overdue' || day(item.due) > limit) return [];
      const id = `late:${boss.username}:${task.id}:${item.due}`;
      return told.has(id) ? [] : [{ id, title: task.title, who: names.get(task.assignedTo) || task.assignedToName || task.assignedTo, days: daysTo(item.due, today) }];
    }).sort((a, b) => b.days - a.days);
    if (!found.length) return false;
    await tell(boss.username, 'late-task', { en: 'Late work', ar: 'عمل متأخر' }, lateTaskText(found), '/planner?legacy=1');
    for (const item of found) saveWorkspaceRecord(db, boss.username, 'late-told', item.id, { title: item.title }, new Date().toISOString());
    saveDb();
    return true;
  });
}

/** Everything of one day. The morning is only sent in the morning; the others also later, when the server was off. */
export async function daySummaries(today: string, hour: number): Promise<void> {
  const policy = await workPolicy();
  if (!isWorkingDay(today, policy)) return;
  if (hour < 12) await sendMorning(today);
  if (firstWorkday(today, policy)) await sendWeekly(today);
  await sendLateTasks(today);
}
