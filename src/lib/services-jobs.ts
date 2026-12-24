import type { Database as SqlJsDatabase } from 'sql.js';
import { bumpDataStamp } from '@/app/api/sync/store';
import { normalizeAccess } from '@/lib/access-policy';
import { getDb, saveDb } from '@/lib/db';
import { settleFines } from '@/lib/destination-fines';
import { accountList, type Account } from '@/lib/exploration-server';
import { dubaiToday, tableRows } from '@/lib/marketing-server';
import { day, feedbackStage, gap, guideStage, HEAD, inspectionStage, NOTICE_DAYS, noticeStage, papersDue, pauseReason, permitRef, permitStage, requestStage, shiftDays, text } from '@/lib/services-rules';
import { feedbackRows, requestRows, seatHolders, sendAlerts, servicesSettings, staffNames, svcRecords, type Alert } from '@/lib/services-server';
import type { Row } from '@/lib/project-records';

/*
 * What Services does by itself once a day: it tells the team which renewal
 * notices, papers, replies and visits are due, and marks the fines whose invoice
 * was paid. Everything looks at what is already done, so a second run changes nothing.
 */
export function dailyReminders(db: SqlJsDatabase, accounts: Account[], today: string): Alert[] {
  const alerts: Alert[] = [];
  const heads = seatHolders(accounts, HEAD).map(user => user.username);
  const team = [...new Set([...staffNames(accounts), ...heads])];
  const people = (...names: unknown[]) => accounts.filter(user => names.some(name => text(name) && [user.name, user.username].some(own => normalizeAccess(own) === normalizeAccess(name)))).map(user => user.username);
  const tell = (users: string[], title: string, message: string, key: string) => { if (users.length) alerts.push({ users: [...new Set(users)], title, message, dedupeKey: `svc-${key}` }); };
  const { grace } = servicesSettings(db);
  for (const permit of tableRows(db, 'permits')) {
    const title = `${permitRef(permit)} ${text(permit.company)}`;
    const days = noticeStage(permit, today);
    if (days) tell(team, 'Send a renewal notice', `${title} ends ${day(permit.expiryDate)}`, `notice:${permit.id}:${day(permit.expiryDate)}:${days}`);
    if (permitStage(permit, today, grace) === 'Expired' && gap(day(permit.expiryDate), today) <= grace + 7) tell(team, 'Permit has expired', `${title}, ${day(permit.expiryDate)}. Plan a site check if they still work.`, `expired:${permit.id}:${day(permit.expiryDate)}`);
  }
  for (const operator of tableRows(db, 'service_tourism_companies')) if (operator.status !== 'Blocked') for (const paper of papersDue(operator, today)) tell(team, paper.until < today ? 'Operator document has ended' : 'Operator document ends soon', `${text(operator.name)}: ${paper.name}, ${paper.until}`, `paper:${operator.id}:${paper.name}:${paper.until}:${paper.until < today}`);
  for (const guide of tableRows(db, 'service_guides')) {
    const why = guide.status === 'Suspended' ? '' : pauseReason(guide, today);
    if (why) tell(team, 'Guide licence paused', `${text(guide.name)}: ${why}`, `guide:${guide.id}:${day(guide.aidUntil)}:${day(guide.expiryDate)}`);
    else if (['Licensed', 'Renewal due'].includes(guideStage(guide, today))) for (const [name, until] of [['First aid', day(guide.aidUntil)], ['Licence', day(guide.expiryDate)]]) {
      const left = gap(today, until);
      const stage = [...NOTICE_DAYS].reverse().find(days => left <= days);
      if (stage) tell(team, `${name} of a guide ends soon`, `${text(guide.name)}, ${until}`, `guide-soon:${guide.id}:${name}:${until}:${stage}`);
    }
  }
  for (const request of requestRows(db)) {
    if (requestStage(request, (request.letter as Row | null) || undefined, today) === 'Answered' || !day(request.due) || day(request.due) > shiftDays(today, 2)) continue;
    const late = day(request.due) < today;
    tell([...people(request.assignedTo), ...(late ? heads : [])], late ? 'Government request is late' : 'Government request is due', `${text(request.id)}: ${text(request.subject) || text(request.requestType)}, ${text(request.entity)}, due ${day(request.due)}`, `gov:${request.id}:${day(request.due)}:${late}`);
  }
  for (const item of feedbackRows(db)) if (feedbackStage(item, today) === 'Late') tell(team, 'Reply to a complaint is late', `${text(item.ref)} ${text(item.name)}, due ${day(item.due)}`, `late:${item.id}:${day(item.due)}`);
  for (const visit of svcRecords(db, 'inspection')) {
    if (visit.status === 'Scheduled' && day(visit.date) <= today) tell(people(visit.inspector), day(visit.date) === today ? 'Site check today' : 'Site check has no result', `${visit.id}: ${text(visit.holder)}, ${text(visit.site)}`, `visit:${visit.id}:${day(visit.date)}:${day(visit.date) === today}`);
    if (inspectionStage(visit, today) === 'Follow-up due') tell(people(visit.inspector, visit.createdBy), 'Follow-up is due', `${visit.id}: ${text(visit.holder)}, ${day(visit.followUp)}`, `follow:${visit.id}:${day(visit.followUp)}`);
  }
  return alerts;
}

let remindedOn = '';
export async function runServicesJobs() {
  const today = dubaiToday();
  if (remindedOn === today) return { alerts: 0, fines: 0 };
  const db = await getDb();
  const accounts = await accountList();
  let fines = 0;
  db.run('BEGIN');
  try {
    fines = settleFines(db);
    db.run('COMMIT');
  } catch (cause) { db.run('ROLLBACK'); throw cause; }
  if (fines) { saveDb(); bumpDataStamp('fines'); }
  const alerts = dailyReminders(db, accounts, today);
  await sendAlerts(alerts, 'system');
  remindedOn = today;
  return { alerts: alerts.length, fines };
}
let started = false;
/** Inside the ERP server: two minutes after it starts, then every hour; the work itself runs once a day. */
export function startServicesJobs(every = 60 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => runServicesJobs().catch(cause => console.error('[services] daily checks failed:', cause));
  setTimeout(tick, 2 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
