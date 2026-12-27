import { getDb, saveDb } from '@/lib/db';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { dailyUpdates } from '@/lib/email-templates';
import { accountList } from '@/lib/exploration-server';
import { dubaiToday } from '@/lib/marketing-server';
import { text } from '@/lib/org-rules';
import { alertSettings, saveWorkspaceRecord, settingsId } from '@/lib/workspace-records';
import { updateRows } from '@/lib/workspace-updates';

/* One email a day, only to people who turned it on, and only when something is new or must be confirmed. */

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

let started = false;
let running = false;
/** Inside the ERP server: looks every half hour, and sends from 07:00. */
export function startWorkspaceJobs(every = 30 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => {
    if (running || !isEmailConfigured() || dubaiHour() < FIRST_HOUR) return;
    running = true;
    try { await sendDailyUpdates(); } catch (cause) { console.error('[workspace] daily emails failed:', cause); } finally { running = false; }
  };
  setTimeout(tick, 4 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
