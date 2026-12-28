import { getDb, saveDb } from '@/lib/db';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { dailyUpdates } from '@/lib/email-templates';
import { sendMorningReports } from '@/lib/morning-jobs';
import { accountList } from '@/lib/exploration-server';
import { dubaiToday } from '@/lib/marketing-server';
import { text } from '@/lib/org-rules';
import { alertSettings, saveWorkspaceRecord, settingsId } from '@/lib/workspace-records';
import { sendNotices } from '@/lib/workspace-commands';
import { runJourneys } from '@/lib/workspace-journeys';
import { daySummaries } from '@/lib/workspace-summaries';
import { updateRows } from '@/lib/workspace-updates';

/* Journeys that start by themselves, the summaries of the day and the week (workspace-summaries.ts), and one email a day, only to people who turned it on, and only when something is new or must be confirmed. */

const MAX_LINES = 25;
const FIRST_HOUR = 7;
const dubaiHour = () => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Dubai' }));

export async function sendDailyUpdates(today = dubaiToday(), send = sendEmail): Promise<number> {
  const db = await getDb();
  let sent = 0;
  for (const account of await accountList()) {
    const settings = alertSettings(db, account.username);
    if (!settings.email || !account.email || settings.emailedAt.slice(0, 10) >= today) continue;
    const since = settings.emailedAt || new Date(Date.now() - 86400000).toISOString();
    const rows = (await updateRows(db, account)).filter(row => row.status === 'Must confirm' || (row.status === 'Unread' && row.at.slice(0, 10) >= since.slice(0, 10)));
    if (rows.length) {
      const shown = rows.slice(0, MAX_LINES).map(row => ({ from: row.from, title: row.title, confirm: row.status === 'Must confirm' }));
      const result = await send({ to: [text(account.email)], subject: `ERP: ${rows.length} update${rows.length === 1 ? '' : 's'} for you`, html: dailyUpdates(account.name, shown, rows.length - shown.length) });
      if (!result.success) { console.error('[workspace] a daily email was not sent:', result.error); continue; }
      sent++;
    }
    // Read again: the person may have changed the settings while the email went out.
    saveWorkspaceRecord(db, account.username, 'alerts', settingsId(account.username), { ...alertSettings(db, account.username), emailedAt: today }, new Date().toISOString());
    saveDb();
  }
  return sent;
}

/** Journeys: new ones, and an alert for each late step. The alert's key keeps it to one. */
export async function dailyJourneys(today = dubaiToday()): Promise<number> {
  const db = await getDb();
  const { started: count, notices } = await runJourneys(db, today);
  saveDb();
  await sendNotices(notices, 'system');
  return count;
}

let started = false;
let running = false;
let journeysOn = '';
let summariesOn = '';
/** Inside the ERP server: looks every half hour, and sends from 07:00. */
export function startWorkspaceJobs(every = 30 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => {
    if (running || dubaiHour() < FIRST_HOUR) return;
    running = true;
    try { if (journeysOn !== dubaiToday()) { await dailyJourneys(); journeysOn = dubaiToday(); } } catch (cause) { console.error('[workspace] journeys failed:', cause); }
    // Each half hour until noon, so that an email that failed is tried again; who has it is passed over.
    try { if (dubaiHour() < 12) await sendMorningReports(); } catch (cause) { console.error('[morning] reports failed:', cause); }
    // Before the email, so that the email can carry the morning.
    try { if (summariesOn !== dubaiToday()) { await daySummaries(dubaiToday(), dubaiHour()); summariesOn = dubaiToday(); } } catch (cause) { console.error('[workspace] summaries failed:', cause); }
    try { if (isEmailConfigured()) await sendDailyUpdates(); } catch (cause) { console.error('[workspace] daily emails failed:', cause); } finally { running = false; }
  };
  setTimeout(tick, 4 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
