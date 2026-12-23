import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { sendNotices } from '@/lib/asset-alerts';
import { askForRequest, quarantineNow, runPlans } from '@/lib/asset-commands';
import { inspectionWaiting, isGone, isQuarantined, nextRun, quarantineReason, reportTable, requestStage, text, type Row } from '@/lib/asset-rules';
import { accountList, alertTeam, alertUsers, approvalRows, assetRows, jobRows, sendAlerts, SYSTEM, type Account, type AssetCommand } from '@/lib/asset-server';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { dubaiToday, saveRow, tableRows } from '@/lib/marketing-server';

/*
 * What Assets does by itself every day. Each step looks at what is already
 * done, so running it twice changes nothing the second time.
 */

/** A command that nobody typed, so the same rules can be used by the job. */
export const systemCommand = (db: SqlJsDatabase, accounts: Account[], now = new Date().toISOString(), today = dubaiToday()): AssetCommand => ({
  db, accounts, now, today, user: { role: 'system' }, username: SYSTEM, actorName: 'System', action: 'daily', body: {}, staff: true, manager: true, covering: [], alerts: [],
});

/** Opens the approval of requests that came from HR, which knows nothing about approvals. */
export function adoptRequests(cmd: AssetCommand): number {
  const known = new Set(approvalRows(cmd.db).map(item => text(item.recordId)));
  const loose = tableRows(cmd.db, 'asset_requests').filter(request => ['Submitted', 'Pending'].includes(text(request.status)) && !known.has(text(request.id)));
  for (const request of loose) askForRequest(cmd, request);
  return loose.length;
}

export interface DailyResult { quarantined: number; jobs: number; reminders: number; inspections: number; approvals: number; notices: number; reports: Row[] }
/** The part that changes the database; no await inside, so it can run in one transaction. */
export function dailyWork(cmd: AssetCommand): DailyResult {
  const { db, today } = cmd;
  const approvals = adoptRequests(cmd);
  let quarantined = 0;
  for (const asset of tableRows(db, 'assets')) {
    if (isGone(asset) || isQuarantined(asset)) continue;
    const why = quarantineReason(asset, today);
    if (why) { quarantineNow(cmd, asset, why); quarantined++; }
  }
  const jobs = runPlans(cmd).length;
  const late = tableRows(db, 'asset_requests').filter(request => requestStage(request, today) === 'Overdue');
  for (const request of late) alertUsers(cmd, [request.empName, request.submittedBy], 'Please return the equipment', `${text(request.ref) || text(request.facRef)} · was due ${text(request.returnDate).slice(0, 10)}`, `ast-late:${request.id}:${today}`);
  if (late.length) alertTeam(cmd, 'Late returns', `${late.length} request(s) are past their return date.`, `ast-late:${today}`);
  const checks = tableRows(db, 'asset_inspections').filter(check => inspectionWaiting(check) && text(check.date).slice(0, 10) <= today);
  for (const check of checks) alertUsers(cmd, [check.inspector], 'Inspection due', `${text(check.assetName)} · ${text(check.checklist)} · ${text(check.date).slice(0, 10)}`, `ast-check:${check.id}:${text(check.date).slice(0, 10)}`);
  const reports = tableRows(db, 'asset_report_schedules').filter(item => item.status === 'Scheduled' && nextRun(item) <= today);
  for (const item of reports) saveRow(db, 'asset_report_schedules', text(item.id), { lastRun: cmd.now, ranAt: cmd.now, ranBy: 'Schedule' });
  const notices = sendNotices(cmd);
  return { quarantined, jobs, reminders: late.length, inspections: checks.length, approvals, notices, reports };
}

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
async function deliver(cmd: AssetCommand, reports: Row[]) {
  for (const item of reports) {
    const owner = cmd.accounts.find(user => user.name === item.owner);
    if (!owner) continue;
    const jobs = jobRows(cmd.db);
    const table = reportTable(text(item.report), { today: cmd.today, now: cmd.now, jobs, assets: assetRows(cmd.db, jobs, cmd.now), counts: tableRows(cmd.db, 'asset_stock_counts'), lines: tableRows(cmd.db, 'asset_stock_count_lines') });
    let sent = false;
    if (owner.email && isEmailConfigured()) {
      const csv = '\ufeff' + [table.headers, ...table.rows].map(line => line.map(cell => `"${String(cell).replace(/^[=+@-](?!\d)/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\r\n');
      sent = (await sendEmail({ to: [owner.email], subject: `${text(item.report)} · ${cmd.today}`, html: `<p>${esc(item.report)} for ${cmd.today}: ${table.rows.length} line(s). The full list is attached and opens in Excel.</p>`, attachments: [{ filename: `${text(item.report).replace(/[^\w -]+/g, '')}.csv`, content: `data:text/csv;base64,${Buffer.from(csv, 'utf8').toString('base64')}`, contentType: 'text/csv' }] })).success;
    }
    await sendAlerts([{ users: [owner.username], title: 'Report ready', message: `${text(item.report)}${sent ? ' was sent to your email.' : ' is ready in Assets, Reports.'}`, dedupeKey: `ast-report:${item.id}:${cmd.today}` }], SYSTEM);
  }
}

/** Runs the daily work on the live data and tells the people concerned. */
export async function runAssetJobs() {
  const accounts = await accountList();
  const db = await getDb();
  const cmd = systemCommand(db, accounts);
  let result: DailyResult;
  db.run('BEGIN');
  try { result = dailyWork(cmd); db.run('COMMIT'); } catch (cause) { db.run('ROLLBACK'); throw cause; }
  if (result.quarantined || result.jobs || result.approvals || result.notices || result.reports.length) {
    saveDb();
    bumpDataStamp('assets', 'work_orders', 'asset_requests', 'asset_transactions', 'maintenance_plans', 'asset_report_schedules');
  }
  await sendAlerts(cmd.alerts, SYSTEM);
  await deliver(cmd, result.reports);
  return { ...result, reports: result.reports.length };
}
let started = false;
/** Inside the ERP server: shortly after it starts, then every quarter of an hour, so a due plan or a request from HR never waits for somebody to open a page. */
export function startAssetJobs(every = 15 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => runAssetJobs().catch(cause => console.error('[assets] daily check failed:', cause));
  setTimeout(tick, 90 * 1000);
  setInterval(tick, every).unref?.();
}
