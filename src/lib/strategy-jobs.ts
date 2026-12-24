import { randomUUID } from 'node:crypto';
import type { Database as SqlJsDatabase } from 'sql.js';
import { bumpDataStamp } from '@/app/api/sync/store';
import { normalizeAccess } from '@/lib/access-policy';
import { accountList, lineManager, type Account, type Alert } from '@/lib/asset-server';
import { getDb, saveDb } from '@/lib/db';
import { dubaiToday, saveRow } from '@/lib/marketing-server';
import { refreshKpi } from '@/lib/strategy-kpi-commands';
import { makePack } from '@/lib/strategy-pack';
import { actionLate, day, dubaiDate, GM, measure, num, packDue, periodLabel, processStage, reminderStage, reportDue, shiftDays, STRATEGY, text, updateRows, type Update } from '@/lib/strategy-rules';
import { saveStRecord, seatHolders, sendAlerts, stRecords, strategyRows } from '@/lib/strategy-server';

/*
 * What Strategy does by itself once a day: fills the KPIs that come from ERP
 * data, asks people for the figures that are due, makes the pack of a review a
 * week before it, and reminds owners of late actions. Everything looks at what
 * is already done, so running it twice changes nothing.
 */

const STAGE_TITLE = { before: 'Figures are due soon', day: 'Figures are due', late: 'Figures are late' } as const;

export function dailyStrategy(db: SqlJsDatabase, accounts: Account[], today: string, now: string): { alerts: Alert[]; changes: number } {
  const alerts: Alert[] = [];
  let changes = 0;
  const people = (...names: unknown[]) => accounts.filter(user => names.some(name => text(name) && [user.name, user.username].some(own => normalizeAccess(own) === normalizeAccess(name)))).map(user => user.username);
  const office = seatHolders(accounts, STRATEGY).map(user => user.username);
  const tell = (users: string[], title: string, message: string, key: string) => { if (users.length) alerts.push({ users: [...new Set(users)], title, message, dedupeKey: `strategy-${key}` }); };

  // The figures ERP data gives, and the goals they move.
  const before = strategyRows(db, today);
  for (const kpi of before.kpis) if (kpi.autoSource && kpi.status !== 'retired' && refreshKpi(db, kpi, today, now).changed) changes++;
  const all = strategyRows(db, today);
  const { progress } = measure(all, today);
  for (const goal of all.goals) {
    const value = progress.get(text(goal.id));
    if (value !== null && value !== undefined && goal.status === 'Active' && value !== num(goal.progress)) { saveRow(db, 'strategy_goals', text(goal.id), { progress: value }); changes++; }
  }

  // One message a person for each stage, however many figures are due.
  const sent = new Set(all.reminders.map(item => `${text(item.updateId)}|${text(item.stage)}`));
  const waiting = new Map<string, { owner: string; stage: keyof typeof STAGE_TITLE; rows: Update[] }>();
  for (const row of updateRows(all, today)) {
    const stage = reminderStage(row, today);
    if (!stage || sent.has(`${row.id}|${stage}`) || !people(row.owner).length) continue;
    const key = `${normalizeAccess(row.owner)}|${stage}`;
    waiting.set(key, { owner: row.owner, stage, rows: [...(waiting.get(key)?.rows || []), row] });
  }
  for (const { owner, stage, rows } of waiting.values()) {
    const list = rows.map(row => `${row.name}, ${periodLabel(row.period, row.frequency)}`).join('; ').slice(0, 480);
    tell(people(owner), STAGE_TITLE[stage], list, `figures:${normalizeAccess(owner)}:${stage}:${today}`);
    if (stage === 'late') {
      const boss = lineManager(db, accounts, owner)?.username;
      tell((boss ? [boss] : seatHolders(accounts, GM, [owner]).map(user => user.username)), 'Figures are late in your team', `${owner}: ${list}`, `figures-boss:${normalizeAccess(owner)}:${today}`);
    }
    for (const row of rows) { saveStRecord(db, 'reminder', `SREM-${randomUUID()}`, { updateId: row.id, sourceId: row.sourceId, stage, by: 'System' }, now); changes++; }
  }

  for (const review of all.reviews) {
    if (!packDue(review, today)) continue;
    saveStRecord(db, 'review', text(review.id), { pack: makePack(all, today, now, 'System'), status: 'Pack ready' }, now);
    changes++;
    tell([...people(review.chair), ...office], 'Review pack is ready', `${text(review.title)}, ${day(review.date)}`, `pack:${review.id}`);
  }

  for (const action of all.actions) {
    if (action.status === 'Closed') continue;
    if (day(action.due) === shiftDays(today, 1)) tell(people(action.owner), 'Action is due tomorrow', `${text(action.id)} ${text(action.title)}`, `action:${action.id}:${day(action.due)}:soon`);
    if (actionLate(action, today)) tell([...people(action.owner), ...office], 'Action is late', `${text(action.id)} ${text(action.title)}, due ${day(action.due)}`, `action:${action.id}:${day(action.due)}:late`);
  }
  for (const risk of all.risks) if (risk.status !== 'Closed' && day(risk.reviewDate) && day(risk.reviewDate) <= today) tell([...people(risk.owner)], 'Risk review is due', `${text(risk.id)} ${text(risk.name)}`, `risk:${risk.id}:${day(risk.reviewDate)}`);
  for (const item of all.processes) if (processStage(item, today) === 'Review due') tell([...people(item.owner), ...office], 'Yearly process review is due', `${text(item.name)}, last reviewed ${day(item.lastReview)}`, `process:${item.id}:${day(item.lastReview)}`);
  for (const plan of all.assessments) if ([shiftDays(today, 30), shiftDays(today, 7)].includes(day(plan.date))) tell([...office, ...people(...all.criteria.map(item => item.lead))], 'Excellence assessment is near', `${text(plan.title)}, ${day(plan.date)}`, `assessment:${plan.id}:${today}`);
  for (const report of stRecords(db, 'report')) if (reportDue(report, today)) {
    tell(people(report.owner), 'Report to run', `${text(report.name) || text(report.id)} is ready in Strategy, Reports.`, `report:${report.id}:${today}`);
    saveStRecord(db, 'report', text(report.id), { lastRun: now, lastRunBy: 'Schedule' }, now);
    changes++;
  }
  return { alerts, changes };
}

let doneOn = '';
export async function runStrategyJobs(now = new Date()) {
  const today = dubaiDate(now.toISOString()) || dubaiToday();
  if (doneOn === today) return { alerts: 0, changes: 0 };
  const db = await getDb();
  const accounts = await accountList();
  let result: ReturnType<typeof dailyStrategy>;
  db.run('BEGIN');
  try { result = dailyStrategy(db, accounts, today, now.toISOString()); db.run('COMMIT'); }
  catch (cause) { db.run('ROLLBACK'); throw cause; }
  if (result.changes) { saveDb(); for (const table of ['strategy_records', 'strategy_kpis', 'strategy_goals']) bumpDataStamp(table); }
  await sendAlerts(result.alerts, 'system');
  doneOn = today;
  return { alerts: result.alerts.length, changes: result.changes };
}
let started = false;
/** Inside the ERP server: shortly after it starts, then every hour until the day's run is done. */
export function startStrategyJobs(every = 60 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => runStrategyJobs().catch(cause => console.error('[strategy] daily run failed:', cause));
  setTimeout(tick, 90 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
