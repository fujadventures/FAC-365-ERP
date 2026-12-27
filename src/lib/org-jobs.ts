import { bumpDataStamp } from '@/app/api/sync/store';
import { isSystemAdministrator } from '@/lib/access-policy';
import { listDelegations } from '@/lib/approval-engine';
import { getDb, saveDb } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { dubaiToday } from '@/lib/marketing-server';
import { ledgerNow, saveLedger } from '@/lib/org-ledger';
import { departmentBudgets, headsOf, orgRecords, orgSettings, requestRows, same, saveOrgRecord, seedCatalogue, topManagers } from '@/lib/org-records';
import { REPORT_BUILDERS } from '@/lib/org-reports';
import { requestDue, requestLate, requestStage, text } from '@/lib/org-rules';
import { departmentRows, isHr, reportRows, sendAlerts, serviceRows, uncovered, type Alert } from '@/lib/org-server';
import type { Row } from '@/lib/project-records';

/*
 * What the Organization pages do by themselves. Every half hour: note which
 * approvals came, went or moved up. Once a day: late requests, people away with
 * nobody named, budgets near their limit, the month's department status and the
 * reports that are due. A second run changes nothing.
 */
let running = false;
export async function runLedger() {
  if (running) return 0;
  running = true;
  try {
    const db = await getDb();
    const accounts = await accountList();
    const { changed } = await ledgerNow(db, accounts, true);
    if (!changed.length) return 0;
    const now = new Date().toISOString();
    db.run('BEGIN');
    try { saveLedger(db, changed, now); db.run('COMMIT'); } catch (cause) { db.run('ROLLBACK'); throw cause; }
    saveDb();
    bumpDataStamp('org_records');
    // The reminder job writes about items that wait too long; this is the other way up: above the delegate's limit.
    await sendAlerts(changed.filter(row => row.raised === 'limit' && !row.endedAt).map((row): Alert => ({ users: [text(row.raisedTo)], title: 'Above the delegate\'s limit', message: text(row.title), link: '/approvals-inbox', dedupeKey: `org-limit:${row.id}` })), 'system');
    return changed.length;
  } finally { running = false; }
}

let ranOn = '';
export async function runOrgDaily(today = dubaiToday(), force = false) {
  if (ranOn === today && !force) return { alerts: 0, reports: 0 };
  const db = await getDb();
  const now = new Date().toISOString();
  const accounts = await accountList();
  const ledger = await ledgerNow(db, accounts);
  const delegations = await listDelegations({ all: true });
  const alerts: Alert[] = [];
  const tell = (users: (string | undefined)[], title: string, message: string, link: string, key: string) => { const list = users.filter((user): user is string => !!user); if (list.length) alerts.push({ users: list, title, message, link, dedupeKey: `org-${key}` }); };
  const top = topManagers(accounts).map(user => user.username);
  const heads = (dept: unknown) => { const own = headsOf(accounts, dept).map(user => user.username); return own.length ? own : top; };

  for (const r of requestRows(db).filter(row => row.serviceId)) {
    if (requestLate(r, today)) tell([text(r.assignedTo), ...heads(r.targetDept)], 'Request is late', `${text(r.id)} ${text(r.title)}, due ${requestDue(r)}`, '/requests', `late:${r.id}:${requestDue(r)}`);
    if (requestStage(r) === 'Done' && !r.rating) tell([text(r.submittedBy)], 'Please rate a finished request', `${text(r.id)} ${text(r.title)}`, '/requests', `rate:${r.id}`);
  }
  const hr = accounts.filter(user => isHr(user) && !isSystemAdministrator(user)).map(user => user.username);
  for (const gap of uncovered(db, accounts, ledger, delegations, today)) {
    const name = accounts.find(user => same(user.username, gap.delegator))?.name || text(gap.delegator);
    tell([text(gap.delegator)], 'Name a delegate for your leave', `${gap.startDate} to ${gap.endDate}`, '/delegations', `gap-own:${gap.leaveId}`);
    tell(hr, 'Approver away with no delegate', `${name}, ${gap.startDate} to ${gap.endDate}`, '/delegations', `gap-hr:${gap.leaveId}`);
  }
  const { warnAt, stopAt } = orgSettings(db);
  const finance = accounts.filter(user => text(user.dept) === 'Finance' && text(user.role) === 'Manager').map(user => user.username);
  for (const budget of departmentBudgets(db, today)) {
    if (budget.budget <= 0 || budget.used * 100 < warnAt) continue;
    const mark = budget.used * 100 >= stopAt ? stopAt : warnAt;
    tell([...headsOf(accounts, budget.department).map(user => user.username), ...finance, ...(mark === stopAt ? top : [])], mark === stopAt ? 'Budget limit reached' : 'Budget is nearly used', `${budget.department}: ${Math.round(budget.used * 100)}% of ${today.slice(0, 4)}`, '/budget-management', `budget:${budget.department}:${today.slice(0, 4)}:${mark}`);
  }

  let made = 0;
  db.run('BEGIN');
  try {
    seedCatalogue(db, now);
    const departments = departmentRows(db, accounts, ledger, today);
    // The last look of a month is that month's status.
    saveOrgRecord(db, 'status', `STATUS:${today.slice(0, 7)}`, { month: today.slice(0, 7), at: now, rows: departments.map((row): Row => ({ name: row.name, status: row.status, budgetUsed: row.budgetUsed, kpis: row.kpis, onTarget: row.onTarget, waiting: row.waiting, late: row.late, risks: row.risks })) }, now);
    for (const report of reportRows(db)) {
      const owner = accounts.find(user => same(user.username, report.owner));
      if (!owner || !report.next || text(report.next) > today) continue;
      const only = topManagers([owner]).length ? '' : text(departments.find(row => row.headUser === owner.username)?.name);
      if (!only && !topManagers([owner]).length) continue;
      const table = REPORT_BUILDERS[text(report.type)]({ db, today, accounts, ledger, departments: departments.filter(row => !only || row.name === only), only, services: serviceRows(db, today), delegations });
      saveOrgRecord(db, 'report-run', `RUN:${text(report.id)}`, { at: now, by: 'Schedule', ...(only ? {} : { table: { ...table, rows: table.rows.slice(0, 2000) } }) }, now);
      tell([owner.username], 'Your report is ready', `${text(report.name)}, ${table.rows.length} rows`, '/reports', `report:${report.id}:${today}`);
      made++;
    }
    db.run('COMMIT');
  } catch (cause) { db.run('ROLLBACK'); throw cause; }
  saveDb();
  await sendAlerts(alerts, 'system');
  ranOn = today;
  return { alerts: alerts.length, reports: made };
}

let started = false;
/** Inside the ERP server: three minutes after it starts, then every half hour. */
export function startOrgJobs(every = 30 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => {
    try { await runLedger(); await runOrgDaily(); } catch (cause) { console.error('[organization] checks failed:', cause); }
  };
  setTimeout(tick, 3 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
