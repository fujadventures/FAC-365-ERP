import { isWorkingDay } from '@/lib/attendance';
import { getDb, saveDb } from '@/lib/db';
import { dailyFindings, sendFindings, watchFindings } from '@/lib/dept-alerts';
import { accountList } from '@/lib/exploration-server';
import { dubaiToday } from '@/lib/marketing-server';
import { makeRepeatingDrafts } from '@/lib/repeating-journals';
import { workPolicy } from '@/lib/workspace-summaries';

/* When the department alerts are looked for. What they are is in dept-alerts.ts. */

const FIRST_HOUR = 7;
const dubaiHour = () => Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Dubai' }));

let ranOn = '';
/** Dates: once each working day, from seven in the morning. A day off loses nothing, the next working day tells it. */
export async function runDeptDaily(today = dubaiToday(), hour = dubaiHour()): Promise<number> {
  if (ranOn === today || hour < FIRST_HOUR || !isWorkingDay(today, await workPolicy())) return 0;
  const db = await getDb();
  // Finance's repeating journals: drafts only, a person posts them.
  if (makeRepeatingDrafts(db, today)) saveDb();
  const accounts = await accountList();
  const sent = await sendFindings(db, dailyFindings(db, accounts, today), new Date().toISOString(), accounts);
  ranOn = today;
  return sent;
}
/** Ticket times, new leave requests and visitors on site. */
export async function runDeptWatch(at = new Date()): Promise<number> {
  const db = await getDb();
  const accounts = await accountList();
  const now = at.toISOString(), today = new Date(at.getTime() + 4 * 36e5).toISOString().slice(0, 10);
  return sendFindings(db, watchFindings(db, accounts, today, now), now, accounts);
}

let started = false;
let running = false;
/** Inside the ERP server: five minutes after it starts, then every ten minutes. */
export function startDeptAlerts(every = 10 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runDeptDaily(); } catch (cause) { console.error('[alerts] the daily checks failed:', cause); }
    try { await runDeptWatch(); } catch (cause) { console.error('[alerts] the watch failed:', cause); } finally { running = false; }
  };
  setTimeout(tick, 5 * 60 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
