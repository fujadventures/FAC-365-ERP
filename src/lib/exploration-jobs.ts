import type { Database as SqlJsDatabase } from 'sql.js';
import { getDb, saveDb } from '@/lib/db';
import { bumpDataStamp } from '@/app/api/sync/store';
import { CERT_SOON, certUntil, day, debriefDue, fixesLate, gap, HEAD, kitStage, lateBy, LATE_DUTY, reportDue, resurveyDue, shiftDays, text, type Rec } from '@/lib/exploration-rules';
import { accountList, expRecords, fieldAlerts, memberRows, nextExpNumber, saveExpRecord, seatHolders, sendAlerts, teamsOut, type Account, type Alert } from '@/lib/exploration-server';
import { normalizeAccess } from '@/lib/access-policy';
import { dubaiToday, tableRows } from '@/lib/marketing-server';

/*
 * What Exploration does by itself: watches the teams in the field every two
 * minutes, and once a day reminds people of what is due. Everything looks at
 * what is already done, so running it twice changes nothing.
 */

/** A team that missed its check-in becomes one incident for that check-in. */
export function overdueIncidents(db: SqlJsDatabase, now: Date): number {
  let count = 0;
  for (const team of teamsOut(db)) {
    if (lateBy(team, now.getTime()) < LATE_DUTY || team.lateFor === team.lastAt) continue;
    const at = now.toISOString();
    const key = nextExpNumber(db, expRecords(db, 'incident').map(item => item.id), 'INC-');
    saveExpRecord(db, 'incident', key, {
      what: `${text(team.name)} did not check in on time.`, kind: 'Overdue team', severity: 'Serious', people: '', at, missionId: team.missionId, siteId: team.siteId, place: `${text(team.missionId)} · ${text(team.missionName)}`,
      amount: 0, status: 'Reported', actions: [], auto: true, teamId: team.id, createdBy: 'system', reportedBy: 'System',
    }, at);
    saveExpRecord(db, 'team', text(team.id), { lateFor: team.lastAt }, at);
    count++;
  }
  return count;
}

export function dailyReminders(db: SqlJsDatabase, accounts: Account[], today: string): { alerts: Alert[]; reports: Rec[] } {
  const alerts: Alert[] = [];
  const heads = seatHolders(db, accounts, HEAD).map(user => user.username);
  const people = (...names: unknown[]) => accounts.filter(user => names.some(name => text(name) && [user.name, user.username].some(own => normalizeAccess(own) === normalizeAccess(name)))).map(user => user.username);
  const tell = (users: string[], title: string, message: string, dedupeKey: string) => { if (users.length) alerts.push({ users, title, message, dedupeKey: `exp-${dedupeKey}` }); };
  for (const mission of tableRows(db, 'exploration_missions')) {
    const title = `${text(mission.id)}: ${text(mission.title)}`;
    const team = people(mission.teamLead, mission.createdBy);
    if (mission.status === 'Debrief' && debriefDue(mission) <= shiftDays(today, 1)) tell([...team, ...(debriefDue(mission) < today ? heads : [])], debriefDue(mission) < today ? 'Debrief is late' : 'Debrief is due', `${title}, by ${debriefDue(mission)}`, `debrief:${mission.id}:${debriefDue(mission) < today}`);
    if (mission.status === 'Approved' && [today, shiftDays(today, 1)].includes(day(mission.startDate))) tell(team, day(mission.startDate) === today ? 'Record go or no-go today' : 'Your mission is tomorrow', `${title}. Check the route and the kit first.`, `go:${mission.id}:${day(mission.startDate)}:${today}`);
  }
  for (const incident of expRecords(db, 'incident')) if (incident.status !== 'Closed') for (const fix of fixesLate(incident, today)) tell([...new Set([...people(fix.owner), ...heads])], 'Corrective action is late', `${text(incident.id)}: ${fix.text}, due ${fix.due}`, `fix:${incident.id}:${fix.id}`);
  for (const step of expRecords(db, 'protection')) if (!step.doneAt && day(step.due) < today) tell([...new Set([...people(step.owner), ...heads])], 'Protection action is late', `${text(step.findId)}: ${text(step.text)}, due ${day(step.due)}`, `protect:${step.id}`);
  for (const member of memberRows(db, today)) {
    const until = certUntil(member);
    if (!member.active || !until || gap(today, until) > CERT_SOON) continue;
    const stage = until < today ? 'over' : gap(today, until) <= 14 ? '14' : 'soon';
    tell([...new Set([...people(member.name), ...heads])], until < today ? 'Certificate has ended' : 'Certificate ends soon', `${text(member.name)}, ${until}`, `cert:${member.id}:${until}:${stage}`);
  }
  const checks = expRecords(db, 'check');
  for (const site of tableRows(db, 'exploration_sites')) { const due = resurveyDue(site, checks); if (site.status !== 'Closed' && due && due <= today) tell(heads, 'Re-survey is due', `${text(site.name)}, since ${due}`, `survey:${site.id}:${due}`); }
  // Items checked before each mission are not a reminder of their own.
  for (const item of expRecords(db, 'kit')) if (/month/.test(text(item.every)) && day(item.lastCheck) && kitStage(item, today) === 'Check due') tell(heads, 'Kit check is due', `${text(item.id)}: ${text(item.name)}`, `kit:${item.id}:${day(item.lastCheck)}`);
  const reports = expRecords(db, 'report').filter(item => reportDue(item, today));
  for (const item of reports) tell(people(item.owner), 'Report to run', `${text(item.name) || text(item.id)} is ready in Exploration, Analytics.`, `report:${item.id}:${today}`);
  return { alerts, reports };
}

let remindedOn = '';
export async function runExplorationJobs(now = new Date()) {
  const db = await getDb();
  const today = dubaiToday();
  const daily = remindedOn !== today;
  const teams = teamsOut(db);
  if (!teams.length && !daily) return { incidents: 0, alerts: 0 };
  const accounts = await accountList();
  const watch = fieldAlerts(db, accounts, now.getTime());
  let incidents = 0;
  let extra: Alert[] = [];
  let reports: Rec[] = [];
  db.run('BEGIN');
  try {
    incidents = overdueIncidents(db, now);
    if (daily) { ({ alerts: extra, reports } = dailyReminders(db, accounts, today)); for (const item of reports) saveExpRecord(db, 'report', text(item.id), { lastRun: now.toISOString(), lastRunBy: 'Schedule' }, now.toISOString()); }
    db.run('COMMIT');
  } catch (cause) { db.run('ROLLBACK'); throw cause; }
  if (incidents || reports.length) { saveDb(); bumpDataStamp('exploration_records'); }
  await sendAlerts([...watch, ...extra], 'system');
  remindedOn = today;
  return { incidents, alerts: watch.length + extra.length };
}
let started = false;
/** Inside the ERP server: shortly after it starts, then every two minutes. */
export function startExplorationJobs(every = 2 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => runExplorationJobs().catch(cause => console.error('[exploration] field watch failed:', cause));
  setTimeout(tick, 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
