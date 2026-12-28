import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Database as SqlJsDatabase } from 'sql.js';
import { ORGANIZATION_AR } from '@/i18n/organization-ar';
import { officialEn, shellAr } from '@/i18n/shell-ar';
import { isOrganizationManager } from '@/lib/access-policy';
import type { Account } from '@/lib/asset-server';
import { addDaysISO, isWorkingDay } from '@/lib/attendance';
import { getDb, queryAll, saveDb } from '@/lib/db';
import { centreOf } from '@/lib/dept-dash/centre';
import { centreSource } from '@/lib/dept-dash/centre-source';
import { morningAlert, morningOf, type Morning } from '@/lib/dept-dash/morning';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { pageAddress } from '@/lib/email-templates';
import { accountList } from '@/lib/exploration-server';
import { approvedLeave } from '@/lib/leave-days';
import { dubaiToday } from '@/lib/marketing-server';
import { LOGO_CID, morningEmail, morningSubject } from '@/lib/morning-email';
import { same } from '@/lib/org-records';
import { text } from '@/lib/org-rules';
import { calendarItems } from '@/lib/workspace-calendar';
import { alertSettings, saveWorkspaceRecord, workspaceRecords } from '@/lib/workspace-records';
import { workStage } from '@/lib/workspace-rules';
import { workFeed, type Me } from '@/lib/workspace-server';
import { tell, wants, workPolicy } from '@/lib/workspace-summaries';

/*
 * The morning report: made for the General Manager only, once each working day,
 * in the bell and by email. It reads; it never decides or changes a record.
 */
const TYPE = 'morning-report';
const KEPT = 'morning-report';
const arabic = (words: string) => ORGANIZATION_AR[words] || shellAr(words) || words;

export async function morningReport(db: SqlJsDatabase, person: Me, today = dubaiToday(), at = new Date()): Promise<Morning> {
  const policy = await workPolicy();
  let workday = addDaysISO(today, -1);
  for (let i = 0; i < 14 && !isWorkingDay(workday, policy); i++) workday = addDaysISO(workday, -1);
  const source = { ...await centreSource(db, { username: person.username, name: person.name, dept: text(person.dept), role: text(person.role) }, at), morning: true };
  const open = (await workFeed(db, person)).filter(item => item.state !== 'Done');
  const mine = open.filter(item => !item.approval), count = (stage: string) => mine.filter(item => workStage(item, today) === stage).length;
  return morningOf(source, centreOf(source), {
    approvals: open.filter(item => item.approval).map(item => { const kind = text(item.more) || 'Request'; return { kind, kindAr: arabic(kind), title: item.title, from: officialEn(item.from) || item.from, fromAr: arabic(item.from), go: item.url }; }),
    late: count('Overdue'), due: count('Due today'),
    meetings: calendarItems(db, person, '').filter(row => row.kind === 'Meeting' && row.from <= today && row.to >= today).map(row => ({ time: row.start, title: row.title, place: row.place })),
  }, workday);
}

const logo = () => readFile(path.join(process.cwd(), 'public', 'brand', 'fac-logo-light.png')).then(file => file.toString('base64')).catch(() => '');

/** Sent to each General Manager who did not mute it. An email that fails is tried again until noon; the alert is never repeated. */
export async function sendMorningReports(today = dubaiToday(), at = new Date(), send = sendEmail, canMail = isEmailConfigured()): Promise<number> {
  if (!isWorkingDay(today, await workPolicy())) return 0;
  const db = await getDb();
  let sent = 0;
  for (const person of (await accountList()).filter(isOrganizationManager) as Account[]) try {
    if (!wants(db, person.username, TYPE)) continue;
    const id = `${KEPT}:${person.username}`;
    if (text(workspaceRecords(db, person.username, KEPT)[0]?.day) >= today) continue;
    const employee = person.email ? queryAll(db, 'employees').find(row => same(row.email, person.email)) : undefined;
    if (employee && approvedLeave(db, { id: employee.id }, today, today).length) continue;
    const report = await morningReport(db, person as Me, today, at), said = morningAlert(report);
    if (await tell(person.username, TYPE, { en: 'Morning report', ar: 'تقرير الصباح' }, said, '/dashboard', `${TYPE}:${today}`)) {
      sent++;
      db.run("UPDATE sync_notifications SET read = 1, read_at = ? WHERE recipient = ? AND read = 0 AND dedupe_key LIKE 'morning-report:%' AND dedupe_key <> ?", [at.toISOString(), person.username, `${TYPE}:${today}:${person.username}`]);
    }
    if (canMail && person.email) {
      const lang = alertSettings(db, person.username).reportLang || 'en', picture = await logo();
      const result = await send({ to: [text(person.email)], subject: morningSubject(report, lang), html: morningEmail(report, lang, pageAddress),
        ...(picture ? { attachments: [{ filename: 'logo.png', content: picture, encoding: 'base64', contentType: 'image/png', cid: LOGO_CID }] } : {}) });
      if (!result.success) { console.error('[morning] the report was not sent by email:', result.error); saveDb(); continue; }
    }
    saveWorkspaceRecord(db, person.username, KEPT, id, { day: today }, at.toISOString());
    saveDb();
  } catch (cause) { console.error('[morning] a report was not made:', cause instanceof Error ? cause.message : ''); }
  return sent;
}
