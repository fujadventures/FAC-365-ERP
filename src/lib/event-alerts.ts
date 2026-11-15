import type { Database } from 'sql.js';
import { queryAll, upsert } from '@/lib/db';
import { USERS } from '@/data/users';
import { isEmailConfigured, sendEmail } from '@/lib/email';
import { dubaiDate } from '@/lib/department-kpis';
import { eventAccounts, eventFinanceSnapshot, money, nextApprover } from '@/lib/event-finance';

/**
 * The two alerts that time, not a person, produces: an advance whose receipts
 * and leftover cash are past their settlement date, and an event budget that is
 * nearly gone. Nothing in this ERP runs on a clock of its own, so the sweep
 * runs at most once a day - from the endpoint the watchdog can reach, and from
 * the first Finance glance at Event Finance - and every alert is keyed to its
 * day, so running it twice changes nothing.
 */

const SWEEP_KEY = 'alert_sweep_date';
/** The share of a bucket that counts as "nearly gone" and must be decided now. */
export const BUDGET_WARNING_SHARE = 0.9;

const weekOf = (date: string): string => {
  const [year, month, day] = date.split('-').map(Number);
  if (!year || !month || !day) return date.slice(0, 7);
  const ordinal = Math.floor(Date.UTC(year, month - 1, day) / 86400000);
  const first = Math.floor(Date.UTC(year, 0, 1) / 86400000);
  return `${year}-W${Math.ceil((ordinal - first + 1) / 7)}`;
};

/** Event records carry names; the notification bell filters by username. */
function accountFor(db: Database, who: string): string {
  const match = eventAccounts(db).find(row => row.username === who || row.name === who);
  return match?.username || who;
}

/**
 * The same alert by post as well as in the app, when this server can send
 * mail. It is a copy, never the record: it must not delay or fail the entry,
 * and it is silent when the account has no address or SMTP is not configured.
 */
/** The message is data, never markup. */
const escapeHtml = (value: string): string => value
  .replace(/[&<>"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]!);

export async function emailAlert(db: Database, recipient: string, title: string, message: string): Promise<boolean> {
  if (!recipient || !isEmailConfigured()) return false;
  const account = USERS.find(row => row.username === recipient);
  const staff = account ? undefined : queryAll(db, 'employees')
    .find(row => String(row.name || '') === recipient && String(row.email || ''));
  const address = account?.email || String(staff?.email || '');
  if (!address) return false;
  try {
    const result = await sendEmail({ to: [address], subject: `FAC 360 · ${title}`, html: `<p>${escapeHtml(message)}</p>` });
    return result.success;
  } catch {
    /* the in-app alert already stands; a failed copy is not a failed record */
    return false;
  }
}

export function runEventAlertSweep(db: Database, actor: string, today = dubaiDate()) {
  const snapshot = eventFinanceSnapshot(db);
  const financeManager = nextApprover(db, 'Finance Manager', [actor]);
  const already = (id: string) => db.exec('SELECT 1 FROM event_notifications WHERE id = ? LIMIT 1', [id]).length > 0;
  let overdueAlerts = 0;
  let budgetAlerts = 0;

  for (const event of queryAll(db, 'events').filter((entry: Record<string, unknown>) => !Number(entry.softDeleted))) {
    const eventId = String(event.id);
    const detail = snapshot.detail(eventId);
    if (!detail.allocation) continue;

    for (const advance of detail.eventAdvances.filter(row => row.overdue)) {
      const id = `EF-OD-${advance.id}-${today}`;
      if (already(id)) continue;
      const recipient = accountFor(db, advance.requester);
      upsert(db, 'event_notifications', {
        id, dedupeKey: id, category: 'Finance', title: 'Cash advance overdue',
        message: `${advance.purpose} (${money(advance.amount).toFixed(2)} AED) was due to be settled on ${advance.settlementDue}.`
          + ' Submit the receipts and any cash left over.',
        recordRef: eventId, recordType: 'events', priority: 'High', read: 0, channel: 'in-app',
        createdDate: today, createdBy: 'system', recipient, recipientRole: 'Event Coordinator',
      });
      if (financeManager && financeManager !== recipient) {
        upsert(db, 'event_notifications', {
          id: `${id}-FIN`, dedupeKey: `${id}-FIN`, category: 'Finance', title: 'Cash advance overdue',
          message: `${String(event.title)}: ${advance.purpose} is past its settlement date of ${advance.settlementDue}.`,
          recordRef: eventId, recordType: 'events', priority: 'High', read: 0, channel: 'in-app',
          createdDate: today, createdBy: 'system', recipient: financeManager, recipientRole: 'Finance Manager',
        });
      }
      overdueAlerts++;
    }

    /* A bucket that is nearly gone is a decision Finance must take before the
       next commitment, not after it - so it is raised once a week, not daily. */
    for (const [label, bucket] of [['LPO', detail.totals.lpo], ['cash advance', detail.totals.advance]] as const) {
      if (bucket.allocated <= 0 || bucket.consumed / bucket.allocated < BUDGET_WARNING_SHARE) continue;
      const id = `EF-BW-${label}-${eventId}-${weekOf(today)}`;
      if (already(id) || !financeManager) continue;
      upsert(db, 'event_notifications', {
        id, dedupeKey: id, category: 'Finance', title: `Event ${label} budget nearly exhausted`,
        message: `${String(event.title)}: ${bucket.consumed.toFixed(2)} of ${bucket.allocated.toFixed(2)} AED committed as ${label}.`
          + ' A revision needs the Main Manager to release it.',
        recordRef: eventId, recordType: 'events', priority: 'High', read: 0, channel: 'in-app',
        createdDate: today, createdBy: 'system', recipient: financeManager, recipientRole: 'Finance Manager',
      });
      budgetAlerts++;
    }
  }
  return { overdueAlerts, budgetAlerts, date: today };
}

/**
 * Called from the Finance read path. The marker is written first, so a slow
 * sweep is never run twice by two tabs opened at once.
 */
export function sweepOnceToday(db: Database, actor: string) {
  const today = dubaiDate();
  const marker = queryAll(db, 'event_settings').find(row => String(row.key) === SWEEP_KEY);
  if (String(marker?.value || '') === today) return null;
  upsert(db, 'event_settings', {
    id: SWEEP_KEY, key: SWEEP_KEY, value: today,
    updatedBy: actor, updatedDate: new Date().toISOString(),
  });
  return runEventAlertSweep(db, actor, today);
}
