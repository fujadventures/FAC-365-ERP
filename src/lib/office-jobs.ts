import { bumpDataStamp } from '@/app/api/sync/store';
import { adminActionItemCodec, adminDocumentCodec, adminLetterCodec, adminMeetingCodec } from '@/lib/admin-datasets';
import { getDb, queryAll, saveDb } from '@/lib/db';
import { accountList } from '@/lib/exploration-server';
import { answeredLetter, letterStage } from '@/lib/letter-rules';
import { dubaiToday } from '@/lib/marketing-server';
import { contractFace, daysTo, directiveOpen, headOfOffice, inOffice, isFor, isMe, reminderMark, ruleOn, text, timeUsed, type Person, type RuleKey } from '@/lib/office-rules';
import { countAuto, officeRecords } from '@/lib/office-store';
import { forReader } from '@/lib/office-server';
import { sendAlerts, type Alert } from '@/lib/org-server';

/*
 * What Administration does by itself, once a day: reminders for letters, directives,
 * meeting actions, circulars, contracts and documents. Each reminder has its own key,
 * so a second run on the same day tells nobody twice.
 */
let ranOn = '';
export async function runOfficeDaily(today = dubaiToday(), force = false) {
  if (ranOn === today && !force) return 0;
  const db = await getDb();
  const accounts = (await accountList()) as Person[];
  const rules = officeRecords(db, 'rule');
  const done = officeRecords(db, 'auto').filter(row => text(row.day) === today).map(row => text(row.rule));
  const alerts: Alert[] = [];
  const counts: Partial<Record<RuleKey, number>> = {};
  const userOf = (id: unknown) => accounts.find(p => isMe(p, id))?.username;
  const heads = accounts.filter(p => headOfOffice(p) && p.dept === 'Administration').map(p => p.username);
  const staff = accounts.filter(p => inOffice(p) && p.dept === 'Administration').map(p => p.username);
  const tell = (rule: RuleKey, users: (string | undefined)[], title: string, message: string, link: string, key: string) => {
    const list = users.filter((u): u is string => !!u);
    if (!list.length || !ruleOn(rules, rule)) return;
    alerts.push({ users: list, title, message, link, dedupeKey: `office:${key}` });
    counts[rule] = (counts[rule] || 0) + 1;
  };
  const open = (path: string, id: string) => `/administration/${path}?open=${encodeURIComponent(id)}`;

  const letters = queryAll(db, 'admin_letters').filter(row => !row.isDeleted).map(row => adminLetterCodec.fromRow(row)).filter(l => !l.archivedAt);
  for (const l of letters) {
    const name = `${l.letterNo}${l.isConfidential ? '' : ` ${l.subject}`}`;
    if (l.direction === 'Incoming') {
      if (!l.assignTo || !l.dueDate || ['Completed', 'Archived', 'Rejected', 'Sent'].includes(l.status)) continue;
      if (letters.some(o => o.direction === 'Outgoing' && letterStage(o) === 'sent' && answeredLetter(o, [l]))) continue;
      const mark = reminderMark(timeUsed(l.date, l.dueDate, today));
      if (mark) tell('letter-remind', [userOf(l.assignTo), ...(mark === 100 ? heads : [])], mark === 100 ? 'The answer to a letter is late' : 'A letter waits for your answer', `${name}, due ${l.dueDate}`, open('incoming', l.id), `letter:${l.id}:${l.dueDate}:${mark}`);
    } else if (letterStage(l) === 'sent' && l.checkCode && !l.delivery && (daysTo(l.sentDate, today) ?? 0) <= -3) {
      tell('proof', staff, 'Ask for the stamped copy', name, open('outgoing', l.id), `proof:${l.id}`);
    }
  }
  for (const d of officeRecords(db, 'directive').filter(directiveOpen)) {
    const mark = reminderMark(timeUsed(d.from, d.due, today));
    if (mark) tell('directive-remind', [userOf(d.owner), ...(mark === 100 ? [userOf(d.asker)] : [])], mark === 100 ? 'A directive is late' : 'A directive comes near its date', `${d.code} ${text(d.title)}, due ${text(d.due)}`, open('directives', d.id), `directive:${d.id}:${text(d.due)}:${mark}`);
  }
  const reads = (db.exec('SELECT recordId, username FROM office_reads')[0]?.values || []).map(([id, who]) => `${id}:${who}`);
  for (const p of officeRecords(db, 'paper').filter(row => text(row.status) === 'In force' && text(row.type) === 'Circular' && (!text(row.until) || text(row.until) >= today))) {
    const age = -(daysTo(p.signedAt, today) ?? 0);
    if (age < 2 || age > 30 || age % 2) continue;
    const left = accounts.filter(a => isFor(p.audience, a) && a.username !== p.signedBy && !reads.includes(`${p.id}:${a.username}`)).map(a => a.username);
    tell('circular-remind', left, 'Please read this circular', `${p.code} ${text(p.title)}`, open('circulars', p.id), `circular:${p.id}:${today}`);
  }
  for (const c of officeRecords(db, 'contract')) {
    const left = daysTo(c.end, today), face = contractFace(c, today), notice = Number(c.notice) || 60;
    if (left === null || face === 'Ended' || left > notice) continue;
    const mark = left < 0 ? 'over' : left <= 7 ? '7' : left <= 30 ? '30' : 'notice';
    tell('renewal', [userOf(c.owner), ...(mark === '7' || mark === 'over' ? heads : staff)], left < 0 ? 'This has expired' : `Ends in ${left} days`, `${c.code} ${text(c.title)}`, open('contracts', c.id), `contract:${c.id}:${text(c.end)}:${mark}`);
  }
  const meetings = new Map(queryAll(db, 'admin_meetings').map(row => { const m = adminMeetingCodec.fromRow(row); return [m.id, m]; }));
  for (const a of queryAll(db, 'admin_action_items').filter(row => !row.isDeleted).map(row => adminActionItemCodec.fromRow(row))) {
    const left = daysTo(a.dueDate, today);
    if (left === null || left > 1 || ['Completed', 'Cancelled'].includes(a.status)) continue;
    const words = meetings.get(a.meetingId)?.confidential ? 'An action from a confidential meeting' : a.description;
    tell('action-remind', [userOf(a.assignee), ...(left < 0 ? [userOf(meetings.get(a.meetingId)?.organizer)] : [])], left < 0 ? 'A meeting action is late' : 'A meeting action is due', `${words}, due ${a.dueDate}`, open('actions', a.id), `action:${a.id}:${a.dueDate}:${left < 0 ? 'late' : 'due'}`);
  }
  for (const d of queryAll(db, 'admin_documents').filter(row => !row.isDeleted).map(row => adminDocumentCodec.fromRow(row) as ReturnType<typeof adminDocumentCodec.fromRow> & { validUntil?: string; owner?: string })) {
    const left = daysTo(d.validUntil, today);
    if (left === null || left > 30 || ['Archived', 'Rejected', 'Draft'].includes(d.status)) continue;
    const mark = left < 0 ? 'over' : left <= 7 ? '7' : '30';
    tell('document-end', [userOf(d.owner), ...staff], left < 0 ? 'A document has expired' : `A document ends in ${left} days`, d.name, open('documents', d.id), `document:${d.id}:${d.validUntil}:${mark}`);
  }

  await sendAlerts(forReader(alerts, accounts), 'system');
  // The count is written once a day: a second look the same day repeats the same reminders.
  const now = new Date().toISOString();
  for (const [rule, n] of Object.entries(counts)) if (!done.includes(rule)) countAuto(db, rule, n, today, now);
  if (Object.keys(counts).length) { saveDb(); bumpDataStamp('office_records'); }
  ranOn = today;
  return alerts.length;
}
let started = false;
/** Inside the ERP server: four minutes after it starts, then every hour (the work itself runs once a day). */
export function startOfficeJobs(every = 60 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => { try { await runOfficeDaily(); } catch (cause) { console.error('[administration] daily reminders failed:', cause); } };
  setTimeout(tick, 4 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
