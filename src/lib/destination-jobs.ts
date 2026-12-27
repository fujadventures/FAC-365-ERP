import { getDb } from '@/lib/db';
import { accountList, missedAlerts, sendAlerts } from '@/lib/destination-server';

/** What Destinations does by itself: looks every two minutes for a ranger who gave no sign. Each silence is told once. */
export async function watchRangers(now = Date.now()): Promise<number> {
  const db = await getDb();
  const alerts = missedAlerts(db, await accountList(), now);
  await sendAlerts(alerts, 'system');
  return alerts.length;
}
let started = false;
/** Inside the ERP server: a minute and a half after it starts, then every two minutes. */
export function startDestinationJobs(every = 2 * 60 * 1000) {
  if (started) return;
  started = true;
  const tick = () => watchRangers().catch(cause => console.error('[destinations] ranger watch failed:', cause));
  setTimeout(tick, 90 * 1000).unref?.();
  setInterval(tick, every).unref?.();
}
