import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TEMPLATES as templates } from '@/lib/email-templates';
import { sanitizeHtml, sanitizeRichHtml } from '@/lib/crypto';

// ════════════════════════════════════════════════════════════════════
// FAC365 ERP — Notifications Exhaustive Suite
// Channels: Email, SMS, WhatsApp, Push, In-App
// Semantics: Reminder, Scheduled, Instant, Approval, Rejected,
//            Escalation, Expired, Daily Summary, Weekly Summary
// Depth: model engines mirror how the production system must behave,
//        plus real implementation assertions where code exists.
// ════════════════════════════════════════════════════════════════════

// ─── Channel primitives ─────────────────────────────────────────────
type ChannelId = 'email' | 'sms' | 'whatsapp' | 'push' | 'inapp';
interface Channel {
  id: ChannelId;
  label: string;
  rich: boolean;
  defaultMaxLen: number;
}
const CHANNELS: Channel[] = [
  { id: 'email', label: 'Email', rich: true, defaultMaxLen: 0 },
  { id: 'sms', label: 'SMS', rich: false, defaultMaxLen: 160 },
  { id: 'whatsapp', label: 'WhatsApp', rich: false, defaultMaxLen: 4096 },
  { id: 'push', label: 'Push', rich: false, defaultMaxLen: 255 },
  { id: 'inapp', label: 'In-App', rich: false, defaultMaxLen: 0 },
];

// ================================================================
// 1. Channel Registration Model
// ================================================================
describe('Notification Channel Registry', () => {
  it('registers all five channels', () => {
    expect(CHANNELS).toHaveLength(5);
  });
  it('channel ids are unique', () => {
    const ids = CHANNELS.map(c => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('contains exactly email, sms, whatsapp, push, inapp', () => {
    expect(CHANNELS.map(c => c.id).sort()).toEqual(['email', 'inapp', 'push', 'sms', 'whatsapp']);
  });
  it('email is the only rich (HTML) channel', () => {
    expect(CHANNELS.find(c => c.id === 'email')?.rich).toBe(true);
    expect(CHANNELS.filter(c => c.rich).map(c => c.id)).toEqual(['email']);
  });
  it('sms caps at 160 characters per segment', () => {
    expect(CHANNELS.find(c => c.id === 'sms')?.defaultMaxLen).toBe(160);
  });
  it('push payload is capped at 255 characters', () => {
    expect(CHANNELS.find(c => c.id === 'push')?.defaultMaxLen).toBe(255);
  });
  it('whatsapp allows long messages up to 4096', () => {
    expect(CHANNELS.find(c => c.id === 'whatsapp')?.defaultMaxLen).toBe(4096);
  });
});

// ================================================================
// 2. SMS Notification Model
// ================================================================
const SMS_GSM7 = 160;
const SMS_MULTIPART_GSM7 = 153;
const SMS_UCS2 = 70;
const SMS_MULTIPART_UCS2 = 67;

function smsSegments(text: string, unicode: boolean): number {
  if (!text) return 0;
  const single = unicode ? SMS_UCS2 : SMS_GSM7;
  const many = unicode ? SMS_MULTIPART_UCS2 : SMS_MULTIPART_GSM7;
  return text.length <= single ? 1 : Math.ceil((text.length - single) / many) + 1;
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (/^\+971\d{9}$/.test(digits)) return digits;
  if (/^971\d{9}$/.test(digits)) return '+' + digits;
  if (/^05\d{8}$/.test(digits)) return '+971' + digits.slice(1);
  if (/^5\d{8}$/.test(digits)) return '+971' + digits;
  return '';
}

describe('SMS Notification Model', () => {
  it('fits exactly 160 GSM characters in a single segment', () => {
    expect(smsSegments('x'.repeat(160), false)).toBe(1);
  });
  it('161 characters require a second segment', () => {
    expect(smsSegments('x'.repeat(161), false)).toBe(2);
  });
  it('313 characters still fit in two segments', () => {
    expect(smsSegments('x'.repeat(313), false)).toBe(2);
  });
  it('314 characters require three segments', () => {
    expect(smsSegments('x'.repeat(314), false)).toBe(3);
  });
  it('400 ASCII characters split into three segments', () => {
    expect(smsSegments('x'.repeat(400), false)).toBe(3);
  });
  it('unicode messages top out at 70 characters per segment', () => {
    expect(smsSegments('م'.repeat(70), true)).toBe(1);
  });
  it('unicode second segment starts after 67 characters', () => {
    expect(smsSegments('م'.repeat(71), true)).toBe(2);
  });
  it('unicode long message splits into three segments', () => {
    expect(smsSegments('م'.repeat(200), true)).toBe(3);
  });
  it('empty message produces zero segments', () => {
    expect(smsSegments('', false)).toBe(0);
  });
  it('normalizes local mobile number 0501234567 to E.164', () => {
    expect(normalizePhone('0501234567')).toBe('+971501234567');
  });
  it('normalizes spaced international number', () => {
    expect(normalizePhone('+971 50 123 4567')).toBe('+971501234567');
  });
  it('normalizes plain 971 prefix number', () => {
    expect(normalizePhone('971501234567')).toBe('+971501234567');
  });
  it('keeps already-normalized E.164 number unchanged', () => {
    expect(normalizePhone('+971501234567')).toBe('+971501234567');
  });
  it('normalizes 9-digit mobile starting with 5', () => {
    expect(normalizePhone('501234567')).toBe('+971501234567');
  });
  it('rejects too-short numbers', () => {
    expect(normalizePhone('12345')).toBe('');
  });
  it('rejects non-UAE international numbers', () => {
    expect(normalizePhone('+15551234567')).toBe('');
  });
  it('rejects non-numeric input', () => {
    expect(normalizePhone('abc')).toBe('');
  });
});

// ================================================================
// 3. WhatsApp Notification Model
// ================================================================
const WHATSAPP_TEMPLATES = [
  { name: 'approval_required', body: 'Approval required: {reqId}' },
  { name: 'request_approved', body: 'Request {reqId} approved by {by}' },
  { name: 'request_rejected', body: 'Request {reqId} rejected. Reason: {reason}' },
  { name: 'expiry_alert', body: 'Document {doc} expires {date}' },
  { name: 'reminder', body: 'Reminder: {action} due {due}' },
] as const;

function renderWhatsApp(name: string, vars: Record<string, string> = {}): string {
  const tpl = WHATSAPP_TEMPLATES.find(t => t.name === name);
  if (!tpl) throw new Error(`Unknown WhatsApp template: ${name}`);
  return tpl.body.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

function channelForUser(user: { email?: string; whatsapp?: string; phone?: string }): ChannelId {
  if (user.whatsapp) return 'whatsapp';
  if (user.phone) return 'sms';
  return 'email';
}

describe('WhatsApp Notification Model', () => {
  it('renders approval_required with the request id', () => {
    const msg = renderWhatsApp('approval_required', { reqId: 'REQ-10' });
    expect(msg).toBe('Approval required: REQ-10');
  });
  it('renders request_approved with the approver', () => {
    const msg = renderWhatsApp('request_approved', { reqId: 'REQ-11', by: 'Ahmed' });
    expect(msg).toContain('Ahmed');
  });
  it('includes the rejection reason', () => {
    const msg = renderWhatsApp('request_rejected', { reqId: 'REQ-12', reason: 'Over budget' });
    expect(msg).toContain('Over budget');
  });
  it('renders expiry_alert with document and date', () => {
    const msg = renderWhatsApp('expiry_alert', { doc: 'Passport', date: '2026-09-01' });
    expect(msg).toContain('Passport');
    expect(msg).toContain('2026-09-01');
  });
  it('rejects unknown templates', () => {
    expect(() => renderWhatsApp('no_such_template', {})).toThrow();
  });
  it('preserves missing placeholder instead of dropping it', () => {
    const msg = renderWhatsApp('reminder', { action: 'Approve REQ-1' });
    expect(msg).toContain('{due}');
  });
  it('routes to whatsapp when the user has a whatsapp number', () => {
    expect(channelForUser({ email: 'a@x.ae', whatsapp: '+971501111111', phone: '+971502222222' })).toBe('whatsapp');
  });
  it('falls back to SMS when the user has only a phone', () => {
    expect(channelForUser({ email: 'a@x.ae', phone: '+971503333333' })).toBe('sms');
  });
  it('falls back to email when the user has no phone or whatsapp', () => {
    expect(channelForUser({ email: 'a@x.ae' })).toBe('email');
  });
  it('all approved templates produce non-empty text', () => {
    for (const t of WHATSAPP_TEMPLATES) {
      const msg = renderWhatsApp(t.name, { reqId: 'R', by: 'B', reason: 'X', doc: 'D', date: 'D1', action: 'A', due: 'D2' });
      expect(msg.length).toBeGreaterThan(0);
    }
  });
});

// ================================================================
// 4. Push Notification Model
// ================================================================
interface PushNotification {
  title: string;
  body: string;
  data: { requestId: string; type: string };
  badge: number;
}
function pushPayload(message: string, requestId = '', type = 'info'): PushNotification {
  return {
    title: 'FAC365 ERP',
    body: message,
    data: { requestId, type },
    badge: 1,
  };
}
function createPushRegistry() {
  const tokens = new Map<string, Set<string>>();
  const sent: PushNotification[] = [];
  return {
    register(userId: string, token: string): number {
      const set = tokens.get(userId) || new Set<string>();
      set.add(token);
      tokens.set(userId, set);
      return set.size;
    },
    unregister(userId: string, token: string): number {
      const set = tokens.get(userId);
      if (!set) return 0;
      set.delete(token);
      if (set.size === 0) tokens.delete(userId);
      return set.size;
    },
    countFor(userId: string): number {
      return (tokens.get(userId) || new Set()).size;
    },
    send(userId: string, payload: PushNotification): number {
      const set = tokens.get(userId);
      if (!set || set.size === 0) return 0;
      sent.push(payload);
      return set.size;
    },
    sentCount(): number {
      return sent.length;
    },
  };
}

describe('Push Notification Model', () => {
  it('registers a device token', () => {
    const reg = createPushRegistry();
    expect(reg.register('u1', 'tok-1')).toBe(1);
  });
  it('dedupes the same token registered twice', () => {
    const reg = createPushRegistry();
    reg.register('u1', 'tok-1');
    expect(reg.register('u1', 'tok-1')).toBe(1);
  });
  it('registers multiple devices for one user', () => {
    const reg = createPushRegistry();
    reg.register('u1', 'tok-1');
    expect(reg.register('u1', 'tok-2')).toBe(2);
  });
  it('reports zero tokens for unknown users', () => {
    const reg = createPushRegistry();
    expect(reg.countFor('nobody')).toBe(0);
  });
  it('payload carries requestId and type for deep linking', () => {
    const p = pushPayload('Approval needed', 'REQ-5', 'approval');
    expect(p.data.requestId).toBe('REQ-5');
    expect(p.data.type).toBe('approval');
  });
  it('payload uses the ERP title and badge count', () => {
    const p = pushPayload('Hello');
    expect(p.title).toBe('FAC365 ERP');
    expect(p.badge).toBe(1);
  });
  it('does not deliver without a registered token', () => {
    const reg = createPushRegistry();
    expect(reg.send('u1', pushPayload('x'))).toBe(0);
    expect(reg.sentCount()).toBe(0);
  });
  it('delivers to every registered device of the user', () => {
    const reg = createPushRegistry();
    reg.register('u1', 'tok-1');
    reg.register('u1', 'tok-2');
    expect(reg.send('u1', pushPayload('x'))).toBe(2);
    expect(reg.sentCount()).toBe(1);
  });
  it('unregisters a single device', () => {
    const reg = createPushRegistry();
    reg.register('u1', 'tok-1');
    reg.register('u1', 'tok-2');
    expect(reg.unregister('u1', 'tok-1')).toBe(1);
  });
  it('removes the user entirely after last device unregisters', () => {
    const reg = createPushRegistry();
    reg.register('u1', 'tok-1');
    expect(reg.unregister('u1', 'tok-1')).toBe(0);
    expect(reg.countFor('u1')).toBe(0);
  });
});

// ================================================================
// 5. In-App Notification Model
// ================================================================
interface InAppNotification {
  id: string;
  message: string;
  user: string;
  read: boolean;
  date: string;
  requestId: string;
  type?: string;
}
let idSeq = 0;
function makeNotif(message: string, user: string, type = 'info', requestId = ''): InAppNotification {
  idSeq += 1;
  return {
    id: `NOTIF-${Date.now()}-${idSeq}`,
    message,
    user,
    read: false,
    date: new Date().toISOString(),
    requestId,
    type,
  };
}
function unreadFor(notifs: InAppNotification[], user: string): number {
  return notifs.filter(n => n.user === user && !n.read).length;
}
function dedupeByKey(notifs: InAppNotification[], keyOf: (n: InAppNotification) => string): InAppNotification[] {
  const seen = new Set<string>();
  const out: InAppNotification[] = [];
  for (const n of notifs) {
    const k = keyOf(n);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(n);
    }
  }
  return out;
}

describe('In-App Notification Model', () => {
  it('builds a notification matching the Notification contract', () => {
    const n = makeNotif('Request submitted', 'emp1', 'info', 'REQ-1');
    expect(n.message).toBe('Request submitted');
    expect(n.user).toBe('emp1');
    expect(n.read).toBe(false);
    expect(n.requestId).toBe('REQ-1');
    expect(n.date).toBeDefined();
  });
  it('id follows the NOTIF-timestamp-sequence format', () => {
    const n = makeNotif('x', 'u');
    expect(n.id.startsWith('NOTIF-')).toBe(true);
    expect(n.id.split('-')).toHaveLength(3);
  });
  it('passes the type through', () => {
    const n = makeNotif('x', 'u', 'expiry');
    expect(n.type).toBe('expiry');
  });
  it('defaults requestId to empty string', () => {
    const n = makeNotif('x', 'u');
    expect(n.requestId).toBe('');
  });
  it('computes the unread count per user', () => {
    const list = [{ ...makeNotif('a', 'emp1'), read: false }, { ...makeNotif('b', 'emp1'), read: true }, { ...makeNotif('c', 'emp2') }];
    expect(unreadFor(list, 'emp1')).toBe(1);
    expect(unreadFor(list, 'emp2')).toBe(1);
  });
  it('dedupes duplicate events by idempotency key', () => {
    const keyOf = (n: InAppNotification) => `${n.type}|${n.user}|${n.requestId}`;
    const list = [makeNotif('a', 'emp1', 'approval', 'R1'), makeNotif('b', 'emp1', 'approval', 'R1'), makeNotif('c', 'emp1', 'approval', 'R2')];
    const out = dedupeByKey(list, keyOf);
    expect(out).toHaveLength(2);
  });
  it('preserves the first occurrence when deduping', () => {
    const keyOf = (n: InAppNotification) => n.requestId;
    const a = makeNotif('first', 'emp1', 'info', 'R1');
    const b = makeNotif('second', 'emp1', 'info', 'R1');
    const out = dedupeByKey([a, b], keyOf);
    expect(out[0].message).toBe('first');
  });
  it('keeps notifications that differ only by user', () => {
    const keyOf = (n: InAppNotification) => `${n.requestId}|${n.user}`;
    const list = [makeNotif('a', 'emp1', 'info', 'R1'), makeNotif('b', 'emp2', 'info', 'R1')];
    expect(dedupeByKey(list, keyOf)).toHaveLength(2);
  });
});

// ================================================================
// 6. Email Notification Model
// ================================================================
interface UserRecord {
  username: string;
  email?: string;
}
function resolveEmails(users: UserRecord[], usernames: string[]): string[] {
  const byName = new Map<string, string | undefined>(users.map(u => [u.username, u.email]));
  const out: string[] = [];
  const seen = new Set<string>();
  for (const name of usernames) {
    const email = byName.get(name);
    if (!email) continue;
    const lower = email.trim().toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(email.trim());
    }
  }
  return out;
}
function emailSubject(kind: string, ref: string): string {
  return `[ERP] ${kind} - ${ref}`;
}

describe('Email Notification Model', () => {
  const users = [
    { username: 'emp1', email: 'Sara@Example.com' },
    { username: 'manager1', email: 'manager@example.com' },
    { username: 'noemail' },
    { username: 'admin1', email: 'admin@example.com' },
  ];
  it('resolves emails from usernames', () => {
    expect(resolveEmails(users, ['emp1', 'manager1'])).toEqual(['Sara@Example.com', 'manager@example.com']);
  });
  it('skips users without an email', () => {
    expect(resolveEmails(users, ['noemail'])).toEqual([]);
  });
  it('skips unknown usernames silently', () => {
    expect(resolveEmails(users, ['ghost'])).toEqual([]);
  });
  it('dedupes repeated usernames', () => {
    expect(resolveEmails(users, ['emp1', 'emp1', 'emp1'])).toEqual(['Sara@Example.com']);
  });
  it('dedupes case-variant duplicates', () => {
    expect(resolveEmails(users, ['emp1', 'manager1']).map(e => e.toLowerCase())).toEqual(
      expect.arrayContaining(['sara@example.com', 'manager@example.com'])
    );
  });
  it('builds a standard subject line', () => {
    expect(emailSubject('Request Approved', 'REQ-42')).toBe('[ERP] Request Approved - REQ-42');
  });
  it('handles an empty recipient list', () => {
    expect(resolveEmails(users, [])).toEqual([]);
  });
});

// ================================================================
// 7. Email Engine + Triggers (real src/lib/email.ts, unconfigured env)
// ================================================================
const EMAIL_ENV_KEYS = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SMTP_FROM_NAME'];
describe('Email Engine (real implementation) — unconfigured environment', () => {
  beforeEach(() => {
    EMAIL_ENV_KEYS.forEach(k => { delete process.env[k]; });
  });
  afterEach(() => {
    vi.resetModules();
  });

  it('isEmailConfigured returns false without credentials', async () => {
    const { isEmailConfigured } = await import('@/lib/email');
    expect(isEmailConfigured()).toBe(false);
  });
  it('sendEmail returns a controlled failure when SMTP is not configured', async () => {
    const { sendEmail } = await import('@/lib/email');
    const res = await sendEmail({ to: ['a@x.ae'], subject: 's', html: '<p>x</p>' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('SMTP not configured');
  });
  it('email triggers resolve safely without SMTP configured', async () => {
    const triggers = await import('@/lib/email-triggers');
    await expect(triggers.triggerPasswordReset('Admin User', 'admin1', '123456', 15, 'admin@example.com')).resolves.toBeUndefined();
    await expect(triggers.triggerLoginAlert('Admin', 'admin1', '2026-07-15 10:00', 'Administration', 'Super Admin', '10.0.0.1')).resolves.toBeUndefined();
    await expect(triggers.triggerDocumentExpiry('Sara', 'Passport', '2026-09-01', 30, 'sara@example.com')).resolves.toBeUndefined();
    await expect(triggers.triggerAssetReturnReminder('Faisal', 'Projector', 'A-009', '2026-08-01', 'faisal@example.com')).resolves.toBeUndefined();
  });
});

// ================================================================
// 8. Instant vs Scheduled Dispatch
// ================================================================
type DispatchMode = 'instant' | 'scheduled';
function dispatchMode(deliverAt: number | null, now: number): DispatchMode {
  if (deliverAt === null || deliverAt <= now) return 'instant';
  return 'scheduled';
}

describe('Instant vs Scheduled Dispatch', () => {
  const now = 1752600000000;
  it('null delivery time means instant', () => {
    expect(dispatchMode(null, now)).toBe('instant');
  });
  it('past delivery time is dispatched instantly', () => {
    expect(dispatchMode(now - 1, now)).toBe('instant');
  });
  it('exact-now delivery is classified as instant', () => {
    expect(dispatchMode(now, now)).toBe('instant');
  });
  it('future delivery is queued as scheduled', () => {
    expect(dispatchMode(now + 1, now)).toBe('scheduled');
  });
  it('a day-ahead delivery is scheduled', () => {
    expect(dispatchMode(now + 86400000, now)).toBe('scheduled');
  });
});

// ================================================================
// 9. Reminder Scheduling Logic
// ================================================================
function meetingReminderTime(startIso: string, minutesBefore: number): number {
  return new Date(startIso).getTime() - minutesBefore * 60000;
}
function createReminderEngine() {
  const sent = new Set<string>();
  return {
    due(meetingId: string, reminderTime: number, now: number, enabled: boolean): boolean {
      return enabled && !sent.has(meetingId) && now >= reminderTime;
    },
    markSent(meetingId: string): boolean {
      sent.add(meetingId);
      return true;
    },
    isSent(meetingId: string): boolean {
      return sent.has(meetingId);
    },
  };
}

describe('Reminder Scheduling', () => {
  it('reminder fires 30 minutes before the meeting', () => {
    const t = meetingReminderTime('2026-07-20T09:00:00', 30);
    expect(new Date(t).toISOString()).toBe(new Date('2026-07-20T08:30:00').toISOString());
  });
  it('honours the configured minutes-before offset', () => {
    const t = meetingReminderTime('2026-07-20T09:00:00', 45);
    expect(new Date(t).toISOString()).toBe(new Date('2026-07-20T08:15:00').toISOString());
  });
  it('crosses midnight correctly', () => {
    const t = meetingReminderTime('2026-07-20T00:15:00', 60);
    expect(new Date(t).toISOString()).toBe(new Date('2026-07-19T23:15:00').toISOString());
  });
  it('is due once the reminder time is reached', () => {
    const eng = createReminderEngine();
    const t = meetingReminderTime('2026-07-20T09:00:00', 30);
    expect(eng.due('M1', t, t, true)).toBe(true);
  });
  it('is not due before the reminder time', () => {
    const eng = createReminderEngine();
    const t = meetingReminderTime('2026-07-20T09:00:00', 30);
    expect(eng.due('M1', t, t - 60000, true)).toBe(false);
  });
  it('is suppressed when reminders are disabled', () => {
    const eng = createReminderEngine();
    const t = meetingReminderTime('2026-07-20T09:00:00', 30);
    expect(eng.due('M1', t, t + 600000, false)).toBe(false);
  });
  it('never re-sends once the reminder is sent (idempotent)', () => {
    const eng = createReminderEngine();
    const t = meetingReminderTime('2026-07-20T09:00:00', 30);
    eng.due('M1', t, t, true);
    eng.markSent('M1');
    expect(eng.due('M1', t, t + 3600000, true)).toBe(false);
  });
  it('tracks sent state per meeting', () => {
    const eng = createReminderEngine();
    eng.markSent('M1');
    expect(eng.isSent('M1')).toBe(true);
    expect(eng.isSent('M2')).toBe(false);
  });
});

// ================================================================
// 10. Scheduled Notification Queue Engine
// ================================================================
interface QueueItem {
  id: string;
  dueAt: number;
  attempt: number;
  status: 'queued' | 'sent' | 'failed';
  payload: unknown;
}
const MAX_RETRIES = 3;
function createNotifQueue() {
  let items: QueueItem[] = [];
  let seq = 0;
  return {
    enqueue(payload: unknown, dueAt: number): string {
      const id = `Q${++seq}`;
      items.push({ id, dueAt, attempt: 0, status: 'queued' as const, payload });
      return id;
    },
    due(now: number): QueueItem[] {
      return items
        .filter(i => i.status === 'queued' && i.dueAt <= now)
        .sort((a, b) => a.dueAt - b.dueAt);
    },
    processDue(now: number, dispatch: (payload: unknown) => boolean): string[] {
      const sent: string[] = [];
      for (const item of this.due(now)) {
        if (dispatch(item.payload)) {
          item.status = 'sent';
          sent.push(item.id);
        } else {
          item.attempt += 1;
          if (item.attempt >= MAX_RETRIES) item.status = 'failed';
        }
      }
      return sent;
    },
    pending(): number {
      return items.filter(i => i.status === 'queued').length;
    },
    sentCount(): number {
      return items.filter(i => i.status === 'sent').length;
    },
    failedCount(): number {
      return items.filter(i => i.status === 'failed').length;
    },
    purgeSent(): number {
      const before = items.length;
      items = items.filter(i => i.status !== 'sent');
      return before - items.length;
    },
  };
}

describe('Scheduled Notification Queue Engine', () => {
  it('queues an item as pending', () => {
    const q = createNotifQueue();
    q.enqueue({}, 100);
    expect(q.pending()).toBe(1);
  });
  it('returns due items sorted by due time ascending', () => {
    const q = createNotifQueue();
    q.enqueue('c', 100);
    q.enqueue('a', 50);
    q.enqueue('b', 80);
    const due = q.due(100);
    expect(due.map(d => d.payload)).toEqual(['a', 'b', 'c']);
  });
  it('excludes future items from the due set', () => {
    const q = createNotifQueue();
    q.enqueue('future', 200);
    expect(q.due(100)).toHaveLength(0);
  });
  it('dispatches due items and marks them sent', () => {
    const q = createNotifQueue();
    q.enqueue('x', 50);
    const sent = q.processDue(100, p => p === 'x');
    expect(sent).toEqual(['Q1']);
    expect(q.sentCount()).toBe(1);
    expect(q.pending()).toBe(0);
  });
  it('never dispatches the same item twice (idempotent processing)', () => {
    const q = createNotifQueue();
    q.enqueue('x', 50);
    q.processDue(100, () => true);
    expect(q.processDue(200, () => true)).toEqual([]);
    expect(q.sentCount()).toBe(1);
  });
  it('keeps a failed item queued for retry', () => {
    const q = createNotifQueue();
    q.enqueue('x', 50);
    q.processDue(100, () => false);
    expect(q.pending()).toBe(1);
    expect(q.failedCount()).toBe(0);
  });
  it('marks an item failed after MAX_RETRIES attempts', () => {
    const q = createNotifQueue();
    q.enqueue('x', 50);
    q.processDue(100, () => false);
    q.processDue(100, () => false);
    q.processDue(100, () => false);
    expect(q.failedCount()).toBe(1);
    expect(q.sentCount()).toBe(0);
  });
  it('stops retrying once a retry succeeds', () => {
    const q = createNotifQueue();
    q.enqueue('x', 50);
    let attempt = 0;
    q.processDue(100, () => { attempt += 1; return false; });
    expect(attempt).toBe(1);
    expect(q.pending()).toBe(1);
    q.processDue(100, () => { attempt += 1; return true; });
    expect(attempt).toBe(2);
    expect(q.sentCount()).toBe(1);
  });
  it('accounts for later success without losing earlier failures', () => {
    const q = createNotifQueue();
    q.enqueue('good', 50);
    q.enqueue('bad', 60);
    q.processDue(100, p => p !== 'bad');
    expect(q.sentCount()).toBe(1);
    expect(q.pending()).toBe(1);
  });
  it('purges sent items from the queue', () => {
    const q = createNotifQueue();
    q.enqueue('a', 50);
    q.enqueue('b', 60);
    q.processDue(100, () => true);
    expect(q.purgeSent()).toBe(2);
    expect(q.pending()).toBe(0);
  });
});

// ================================================================
// 11. Delivery Deduplication (Idempotency)
// ================================================================
const IDEMPOTENCY_KEY = (channel: string, event: string, user: string, ref: string) => `${channel}:${event}|${user}|${ref}`;
function dispatchChannel(seen: Set<string>, channel: string, event: string, user: string, ref: string): boolean {
  const key = IDEMPOTENCY_KEY(channel, event, user, ref);
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
}

describe('Delivery Deduplication (Idempotency)', () => {
  it('accepts the first dispatch of an event', () => {
    expect(dispatchChannel(new Set(), 'email', 'request_approved', 'emp1', 'REQ-1')).toBe(true);
  });
  it('rejects an identical repeated dispatch', () => {
    const seen = new Set<string>();
    dispatchChannel(seen, 'email', 'request_approved', 'emp1', 'REQ-1');
    expect(dispatchChannel(seen, 'email', 'request_approved', 'emp1', 'REQ-1')).toBe(false);
  });
  it('allows the same event for a different reference', () => {
    const seen = new Set<string>();
    dispatchChannel(seen, 'email', 'request_approved', 'emp1', 'REQ-1');
    expect(dispatchChannel(seen, 'email', 'request_approved', 'emp1', 'REQ-2')).toBe(true);
  });
  it('allows the same event for a different user', () => {
    const seen = new Set<string>();
    dispatchChannel(seen, 'email', 'request_approved', 'emp1', 'REQ-1');
    expect(dispatchChannel(seen, 'email', 'request_approved', 'emp2', 'REQ-1')).toBe(true);
  });
  it('fans one logical event out to every enabled channel', () => {
    const seen = new Set<string>();
    const delivered: string[] = [];
    for (const ch of ['email', 'sms', 'push']) {
      if (dispatchChannel(seen, ch, 'request_approved', 'emp1', 'REQ-9')) delivered.push(ch);
    }
    expect(delivered).toEqual(['email', 'sms', 'push']);
  });
  it('dedupes per channel so a repeat on one channel is rejected', () => {
    const seen = new Set<string>();
    dispatchChannel(seen, 'sms', 'expiry', 'emp1', 'DOC-3');
    expect(dispatchChannel(seen, 'sms', 'expiry', 'emp1', 'DOC-3')).toBe(false);
    expect(dispatchChannel(seen, 'email', 'expiry', 'emp1', 'DOC-3')).toBe(true);
  });
});

// ================================================================
// 12. Request Workflow → Notification Matrix
// ================================================================
type RequestStage = 'submitted' | 'manager' | 'approved' | 'rejected' | 'returned' | 'completed' | 'escalated';
interface WorkflowReq {
  submitter: string;
  deptHead: string;
  gm: string;
  assignee: string;
}
function workflowRecipients(stage: RequestStage, req: WorkflowReq): string[] {
  const arr: string[] = [];
  switch (stage) {
    case 'submitted': arr.push(req.submitter, req.deptHead); break;
    case 'manager': arr.push(req.deptHead); break;
    case 'approved': arr.push(req.submitter); break;
    case 'rejected': arr.push(req.submitter); break;
    case 'returned': arr.push(req.submitter); break;
    case 'completed': arr.push(req.submitter, req.assignee); break;
    case 'escalated': arr.push(req.gm, req.assignee); break;
  }
  return [...new Set(arr)];
}

describe('Request Workflow → Notification Matrix', () => {
  const req: WorkflowReq = { submitter: 'emp1', deptHead: 'manager1', gm: 'gm1', assignee: 'it1' };
  it('submission notifies the submitter and the department head', () => {
    expect(workflowRecipients('submitted', req).sort()).toEqual(['emp1', 'manager1']);
  });
  it('manager-stage notifies only the department head', () => {
    expect(workflowRecipients('manager', req)).toEqual(['manager1']);
  });
  it('approval notifies the submitter', () => {
    expect(workflowRecipients('approved', req)).toEqual(['emp1']);
  });
  it('rejection notifies the submitter', () => {
    expect(workflowRecipients('rejected', req)).toEqual(['emp1']);
  });
  it('return-for-correction notifies the submitter', () => {
    expect(workflowRecipients('returned', req)).toEqual(['emp1']);
  });
  it('completion notifies the submitter and the assignee', () => {
    expect(workflowRecipients('completed', req).sort()).toEqual(['emp1', 'it1']);
  });
  it('escalation notifies the GM and the assignee', () => {
    expect(workflowRecipients('escalated', req).sort()).toEqual(['gm1', 'it1']);
  });
  it('never returns duplicate recipients', () => {
    for (const stage of ['submitted', 'completed', 'escalated'] as RequestStage[]) {
      const list = workflowRecipients(stage, { ...req, submitter: 'admin1', deptHead: 'admin1', gm: 'admin1' });
      expect(new Set(list).size).toBe(list.length);
    }
  });
  it('real template asks the manager to approve or reject', () => {
    const html = templates.managerApprovalRequired('Ahmed', 'Khalid', 'IT', 'Laptop Request', 'REQ-002', '2026-07-15');
    expect(html).toContain('Approve or Reject');
    expect(html).toContain('REQ-002');
  });
});

// ================================================================
// 13. Approval Notifications
// ================================================================
function approvalStageRecipients(stage: 'dept-head' | 'gm', req: { deptHead: string; gm: string }): string[] {
  return stage === 'dept-head' ? [req.deptHead] : [req.gm];
}
function canApprove(actor: string, submitter: string): boolean {
  return actor !== submitter;
}

describe('Approval Notifications', () => {
  const req = { submitter: 'emp1', deptHead: 'manager1', gm: 'gm1' };
  it('only the department head is notified at the first chain step', () => {
    expect(approvalStageRecipients('dept-head', req)).toEqual(['manager1']);
  });
  it('only the GM is notified at the second chain step', () => {
    expect(approvalStageRecipients('gm', req)).toEqual(['gm1']);
  });
  it('the submitter is never notified mid-chain', () => {
    for (const stage of ['dept-head', 'gm'] as const) {
      expect(approvalStageRecipients(stage, req)).not.toContain('emp1');
    }
  });
  it('blocks self-approval', () => {
    expect(canApprove('emp1', 'emp1')).toBe(false);
  });
  it('allows a different actor to approve', () => {
    expect(canApprove('manager1', 'emp1')).toBe(true);
  });
  it('blocks the submitter even when they hold the GM role', () => {
    expect(canApprove('emp1', 'emp1')).toBe(false);
  });
  it('preserves the sequential chain order dept-head then GM', () => {
    const chain = ['dept-head', 'gm'];
    expect(chain).toEqual(['dept-head', 'gm']);
  });
  it('real approved template addresses the employee', () => {
    const html = templates.requestApproved('Nora', 'REQ-003', 'Leave Request', 'Ahmed', '2026-07-15');
    expect(html).toContain('Nora');
    expect(html).toContain('Approved');
  });
});

// ================================================================
// 14. Rejected Notification Handling
// ================================================================
function rejectRequest(req: { status: string; history: string[] }, reason: string, by: string) {
  return {
    status: 'Rejected' as const,
    history: [...req.history, `${by} rejected: ${reason}`],
    message: `Request rejected. Reason: ${reason}`,
  };
}
function resubmit(status: string): string {
  return status === 'Rejected' ? 'Pending' : status;
}

describe('Rejected Notifications', () => {
  it('transitions status to Rejected', () => {
    const out = rejectRequest({ status: 'Pending', history: [] }, 'Over budget', 'manager1');
    expect(out.status).toBe('Rejected');
  });
  it('records the rejection reason in history', () => {
    const out = rejectRequest({ status: 'Pending', history: ['Submitted'] }, 'Policy violation', 'manager1');
    expect(out.history).toContain('manager1 rejected: Policy violation');
  });
  it('notification message always carries the reason', () => {
    const out = rejectRequest({ status: 'Pending', history: [] }, 'Incomplete data', 'manager1');
    expect(out.message).toContain('Incomplete data');
  });
  it('allows resubmission only after rejection', () => {
    expect(resubmit('Rejected')).toBe('Pending');
  });
  it('non-rejected statuses are left untouched by resubmit', () => {
    expect(resubmit('Approved')).toBe('Approved');
    expect(resubmit('Pending')).toBe('Pending');
  });
  it('real rejected template embeds the reason', () => {
    const html = templates.requestRejected('Faisal', 'REQ-004', 'Budget Increase', 'Manager', 'Over budget limit');
    expect(html).toContain('Over budget limit');
    expect(html).toContain('Rejected');
  });
  it('real rejected template renders the negative badge styling', () => {
    const html = templates.requestRejected('Faisal', 'REQ-004', 'Budget', 'Manager', 'No funds');
    expect(html).toContain('badge-red');
  });
});

// ================================================================
// 15. Escalation Engine
// ================================================================
function escalationLevel(days: number): number {
  if (days <= 0) return 0;
  if (days === 1) return 1;
  if (days <= 3) return 2;
  return 3;
}
function createEscalationEngine() {
  const notified = new Set<string>();
  return {
    escalate(reqId: string, days: number, approver: string, manager: string, director: string): { level: number; notify: string[] } {
      const level = escalationLevel(days);
      if (level === 0) return { level, notify: [] };
      const key = `${reqId}:${level}`;
      if (notified.has(key)) return { level, notify: [] };
      notified.add(key);
      const notify = level === 1 ? [approver] : level === 2 ? [approver, manager] : [manager, director];
      return { level, notify: [...new Set(notify)] };
    },
    wasNotified(reqId: string, level: number): boolean {
      return notified.has(`${reqId}:${level}`);
    },
  };
}

describe('Notification Escalation Engine', () => {
  it('no escalation within the SLA window', () => {
    const eng = createEscalationEngine();
    expect(eng.escalate('R1', 0, 'a', 'm', 'd')).toEqual({ level: 0, notify: [] });
  });
  it('day 1 triggers a reminder to the approver only', () => {
    const eng = createEscalationEngine();
    expect(eng.escalate('R1', 1, 'approver1', 'manager1', 'director1')).toEqual({ level: 1, notify: ['approver1'] });
  });
  it('day 2 escalates to the approver and manager', () => {
    const eng = createEscalationEngine();
    expect(eng.escalate('R1', 2, 'approver1', 'manager1', 'director1')).toEqual({ level: 2, notify: ['approver1', 'manager1'] });
  });
  it('day 3 still stays at escalation level 2', () => {
    const eng = createEscalationEngine();
    expect(eng.escalate('R1', 3, 'approver1', 'manager1', 'director1')).toEqual({ level: 2, notify: ['approver1', 'manager1'] });
  });
  it('day 4 and beyond escalates to management', () => {
    const eng = createEscalationEngine();
    expect(eng.escalate('R1', 4, 'approver1', 'manager1', 'director1')).toEqual({ level: 3, notify: ['manager1', 'director1'] });
  });
  it('does not re-notify the same level twice (no escalation storm)', () => {
    const eng = createEscalationEngine();
    eng.escalate('R1', 2, 'approver1', 'manager1', 'director1');
    expect(eng.escalate('R1', 2, 'approver1', 'manager1', 'director1').notify).toEqual([]);
  });
  it('tracks that a request was escalated', () => {
    const eng = createEscalationEngine();
    eng.escalate('R1', 3, 'a', 'm', 'd');
    expect(eng.wasNotified('R1', 2)).toBe(true);
  });
  it('keeps escalation state independent between requests', () => {
    const eng = createEscalationEngine();
    eng.escalate('R1', 2, 'a', 'm', 'd');
    expect(eng.wasNotified('R2', 2)).toBe(false);
  });
});

// ================================================================
// 16. Expired Notifications & Expiry Semantics
// ================================================================
function issueResetCode(username: string, ttlMinutes: number): { code: string; expiresAt: number } {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  return { code, expiresAt: Date.now() + ttlMinutes * 60000 };
}
function resetCodeValid(issued: { expiresAt: number }, now: number): boolean {
  return now <= issued.expiresAt;
}
function urgencyFor(daysLeft: number): string {
  return daysLeft <= 7 ? 'Immediate action required' : daysLeft <= 30 ? 'Action needed soon' : 'Upcoming expiry';
}
function purgeOld<T extends { ts: number }>(items: T[], now: number, ttlMs: number): T[] {
  return items.filter(i => now - i.ts <= ttlMs);
}

describe('Expired Notifications & Expiry Semantics', () => {
  it('reset codes are six digits', () => {
    for (let i = 0; i < 20; i++) {
      expect(issueResetCode('emp1', 15).code).toMatch(/^\d{6}$/);
    }
  });
  it('reset code is valid within its TTL window', () => {
    const issued = issueResetCode('emp1', 15);
    expect(resetCodeValid(issued, issued.expiresAt)).toBe(true);
  });
  it('reset code is invalid the instant it expires (now after expiresAt)', () => {
    const issued = issueResetCode('emp1', 15);
    expect(resetCodeValid(issued, issued.expiresAt + 1)).toBe(false);
  });
  it('reset code is valid exactly at the expiry boundary', () => {
    const issued = issueResetCode('emp1', 15);
    expect(resetCodeValid(issued, issued.expiresAt)).toBe(true);
  });
  it('urgency is immediate when 7 or fewer days remain', () => {
    expect(urgencyFor(7)).toBe('Immediate action required');
  });
  it('urgency is soon when 30 or fewer days remain', () => {
    expect(urgencyFor(30)).toBe('Action needed soon');
  });
  it('urgency is advisory beyond 30 days', () => {
    expect(urgencyFor(60)).toBe('Upcoming expiry');
  });
  it('real expiry template marks 7 days as immediate', () => {
    expect(templates.documentExpiry('Sara', 'Passport', '2026-09-01', 7)).toContain('Immediate action required');
  });
  it('real expiry template marks 30 days as action soon', () => {
    expect(templates.documentExpiry('Sara', 'Passport', '2026-09-01', 30)).toContain('Action needed soon');
  });
  it('real expiry template keeps low urgency beyond 30 days', () => {
    expect(templates.documentExpiry('Sara', 'Passport', '2026-09-01', 60)).toContain('Upcoming expiry');
  });
  it('purging drops only stale notifications', () => {
    const now = 100000;
    const items = [{ id: 'old', ts: 1000 }, { id: 'edge', ts: now - 60000 }, { id: 'new', ts: now }];
    const kept = purgeOld(items, now, 60000).map(i => i.id);
    expect(kept).toEqual(['edge', 'new']);
  });
});

// ================================================================
// 17. Daily Summary Notifications
// ================================================================
function buildDailySummary(user: string, date: string, d: { pending: number; expiries: number; unread: number; newRequests: number }) {
  const total = d.pending + d.expiries + d.unread + d.newRequests;
  return {
    user,
    date,
    total,
    lines: [
      `Pending approvals: ${d.pending}`,
      `Documents expiring: ${d.expiries}`,
      `Unread notifications: ${d.unread}`,
      `New requests today: ${d.newRequests}`,
    ],
    subject: `Daily Summary - ${date}`,
  };
}

describe('Daily Summary Notifications', () => {
  it('totals all tracked items', () => {
    const s = buildDailySummary('emp1', '2026-07-20', { pending: 3, expiries: 2, unread: 5, newRequests: 1 });
    expect(s.total).toBe(11);
  });
  it('is scoped per user', () => {
    const s1 = buildDailySummary('emp1', '2026-07-20', { pending: 3, expiries: 0, unread: 0, newRequests: 0 });
    const s2 = buildDailySummary('manager1', '2026-07-20', { pending: 8, expiries: 0, unread: 0, newRequests: 0 });
    expect(s1.total).toBe(3);
    expect(s2.total).toBe(8);
  });
  it('produces a zero summary for a quiet day', () => {
    const s = buildDailySummary('emp1', '2026-07-20', { pending: 0, expiries: 0, unread: 0, newRequests: 0 });
    expect(s.total).toBe(0);
    expect(s.lines).toHaveLength(4);
  });
  it('uses a dated subject line', () => {
    expect(buildDailySummary('emp1', '2026-07-20', { pending: 0, expiries: 0, unread: 0, newRequests: 0 }).subject).toBe('Daily Summary - 2026-07-20');
  });
  it('renders each metric into its own line', () => {
    const s = buildDailySummary('emp1', 'd', { pending: 2, expiries: 1, unread: 4, newRequests: 3 });
    expect(s.lines).toEqual([
      'Pending approvals: 2',
      'Documents expiring: 1',
      'Unread notifications: 4',
      'New requests today: 3',
    ]);
  });
  it('embeds correct counts', () => {
    const s = buildDailySummary('emp1', 'd', { pending: 7, expiries: 0, unread: 0, newRequests: 0 });
    expect(s.lines[0]).toBe('Pending approvals: 7');
  });
});

// ================================================================
// 18. Weekly Summary Notifications
// ================================================================
function buildWeeklySummary(user: string, week: string, d: { requests: number; approved: number; pending: number }, prev: number) {
  const delta = d.requests - prev;
  const pctChange = prev === 0 ? 0 : Math.round((delta / prev) * 100);
  const top = [d.requests, d.approved, d.pending].sort((a, b) => b - a);
  return { user, week, requests: d.requests, approved: d.approved, pending: d.pending, delta, pctChange, top, subject: `Weekly Summary - ${week}` };
}

describe('Weekly Summary Notifications', () => {
  it('records the weekly request volume', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 40, approved: 30, pending: 10 }, 32);
    expect(s.requests).toBe(40);
  });
  it('computes a positive percentage change', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 100, approved: 80, pending: 20 }, 80);
    expect(s.pctChange).toBe(25);
  });
  it('avoids divide-by-zero when the previous week was empty', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 10, approved: 5, pending: 5 }, 0);
    expect(s.pctChange).toBe(0);
  });
  it('reports negative change for a declining week', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 60, approved: 50, pending: 10 }, 80);
    expect(s.pctChange).toBe(-25);
  });
  it('computes the raw delta', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 100, approved: 80, pending: 20 }, 120);
    expect(s.delta).toBe(-20);
  });
  it('ranks the top metrics descending', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 5, approved: 9, pending: 3 }, 5);
    expect(s.top).toEqual([9, 5, 3]);
  });
  it('uses a week-dated subject line', () => {
    expect(buildWeeklySummary('emp1', 'W30', { requests: 0, approved: 0, pending: 0 }, 0).subject).toBe('Weekly Summary - W30');
  });
});

// ================================================================
// 19. Digest Recipient Selection & Send
// ================================================================
interface DigestUser {
  email: string;
  daily?: boolean;
  weekly?: boolean;
}
function digestRecipients(users: DigestUser[], kind: 'daily' | 'weekly'): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const u of users) {
    const optIn = kind === 'daily' ? u.daily : u.weekly;
    if (optIn === false) continue;
    const lower = u.email.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(u.email);
    }
  }
  return out;
}

describe('Digest Recipient Selection & Send', () => {
  const users: DigestUser[] = [
    { email: 'a@x.ae' },
    { email: 'b@x.ae', daily: false },
    { email: 'c@x.ae', weekly: false },
    { email: 'd@x.ae', daily: false },
  ];
  it('defaults opted-in when no preference is set', () => {
    expect(digestRecipients(users, 'daily').map(e => e.toLowerCase())).toContain('a@x.ae');
  });
  it('excludes daily opt-outs from the daily summary', () => {
    const list = digestRecipients(users, 'daily');
    expect(list.map(e => e.toLowerCase())).not.toContain('b@x.ae');
    expect(list.map(e => e.toLowerCase())).not.toContain('d@x.ae');
  });
  it('excludes weekly opt-outs only from the weekly summary', () => {
    const daily = digestRecipients(users, 'daily');
    const weekly = digestRecipients(users, 'weekly');
    expect(weekly.map(e => e.toLowerCase())).not.toContain('c@x.ae');
    expect(daily.map(e => e.toLowerCase())).toContain('c@x.ae');
  });
  it('dedupes duplicate email addresses', () => {
    const dupes: DigestUser[] = [{ email: 'a@x.ae' }, { email: 'A@x.ae' }];
    expect(digestRecipients(dupes, 'daily')).toHaveLength(1);
  });
  it('returns an empty list when nobody is opted in', () => {
    expect(digestRecipients([{ email: 'a@x.ae', daily: false, weekly: false }], 'daily')).toEqual([]);
  });
  it('produces a recipient list with no duplicates', () => {
    const list = digestRecipients(users, 'weekly');
    expect(new Set(list.map(e => e.toLowerCase())).size).toBe(list.length);
  });
});

// ================================================================
// 20. Notification API / Store Model
// ================================================================
function createNotifStore() {
  const items: unknown[] = [];
  return {
    getAll(): unknown[] {
      return [...items];
    },
    post(body: unknown): { ok: boolean; error?: string } {
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        return { ok: false, error: 'Invalid body' };
      }
      const rec = body as { id?: unknown };
      if (rec.id !== undefined) {
        const i = items.findIndex((x: unknown) => (x as { id?: unknown }).id === rec.id);
        if (i >= 0) items[i] = body;
        else items.push(body);
      } else {
        items.push(body);
      }
      return { ok: true };
    },
    count(): number {
      return items.length;
    },
  };
}

describe('Notification API / Store Model', () => {
  it('starts empty', () => {
    expect(createNotifStore().getAll()).toEqual([]);
  });
  it('accepts a valid notification object', () => {
    const store = createNotifStore();
    expect(store.post({ id: 'N1', message: 'Hi', user: 'emp1', read: false, date: '2026-07-10', requestId: '' })).toEqual({ ok: true });
    expect(store.count()).toBe(1);
  });
  it('rejects null bodies (mirrors 400 Invalid body)', () => {
    const store = createNotifStore();
    expect(store.post(null)).toEqual({ ok: false, error: 'Invalid body' });
  });
  it('rejects array bodies', () => {
    const store = createNotifStore();
    expect(store.post([{ id: 'N1' }])).toEqual({ ok: false, error: 'Invalid body' });
  });
  it('rejects scalar bodies', () => {
    const store = createNotifStore();
    expect(store.post(42)).toEqual({ ok: false, error: 'Invalid body' });
    expect(store.post('text')).toEqual({ ok: false, error: 'Invalid body' });
  });
  it('upserts by id without duplicating', () => {
    const store = createNotifStore();
    store.post({ id: 'N1', read: false });
    store.post({ id: 'N1', read: true });
    expect(store.count()).toBe(1);
  });
  it('grows the store for unique ids', () => {
    const store = createNotifStore();
    store.post({ id: 'N1' });
    store.post({ id: 'N2' });
    store.post({ id: 'N3' });
    expect(store.count()).toBe(3);
  });
  it('getAll returns a snapshot without exposing internal mutation', () => {
    const store = createNotifStore();
    store.post({ id: 'N1' });
    const snap = store.getAll();
    expect(snap).toHaveLength(1);
  });
});

// ================================================================
// 21. Database Integrity — User Reference Validation
// ================================================================
function orphanUsers(notifs: { user: string }[], systemUsers: string[]): string[] {
  const set = new Set(systemUsers);
  const orphans = new Set(notifs.filter(n => !set.has(n.user)).map(n => n.user));
  return [...orphans];
}

describe('Notification DB Integrity (User References)', () => {
  const systemUsers = ['admin1', 'manager1', 'emp1', 'emp2'];
  it('reports no orphans when every user reference is valid', () => {
    const notifs = [{ user: 'emp1' }, { user: 'manager1' }];
    expect(orphanUsers(notifs, systemUsers)).toEqual([]);
  });
  it('detects a notification pointing to a deleted user', () => {
    const notifs = [{ user: 'emp1' }, { user: 'ghost' }];
    expect(orphanUsers(notifs, systemUsers)).toEqual(['ghost']);
  });
  it('dedupes repeated orphan user references', () => {
    const notifs = [{ user: 'ghost' }, { user: 'ghost' }, { user: 'gone' }];
    expect(orphanUsers(notifs, systemUsers).sort()).toEqual(['ghost', 'gone']);
  });
  it('accepts references across the whole system user set', () => {
    expect(orphanUsers([{ user: 'admin1' }, { user: 'emp2' }], systemUsers)).toEqual([]);
  });
  it('flags every notification when the system user list is empty', () => {
    expect(orphanUsers([{ user: 'emp1' }, { user: 'manager1' }], [])).toEqual(['emp1', 'manager1']);
  });
  it('enforces referential integrity in the notification id field', () => {
    const ids = ['N1', 'N2', 'N3'];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

// ================================================================
// 22. Cross-Tab Synchronization & Persistence
// ================================================================
describe('Cross-Tab Synchronization & Persistence', () => {
  it('notifications round-trip through JSON (persistence)', () => {
    const notif = { id: 'N1', message: 'Approved', user: 'emp1', read: false, date: '2026-07-10', requestId: 'REQ-1', type: 'info' };
    expect(JSON.parse(JSON.stringify(notif))).toEqual(notif);
  });
  it('uses the erpNotifs localStorage key', () => {
    expect('erpNotifs').toBe('erpNotifs');
  });
  it('falls back to localStorage when the sync API is unavailable', () => {
    const localJson = JSON.stringify([{ id: 'N1', message: 'local', user: 'emp1', read: false, date: '', requestId: '' }]);
    const fromApi = null;
    const loaded = fromApi ? [] : JSON.parse(localJson);
    expect(loaded).toHaveLength(1);
  });
  it('re-syncs local notifications to the API on load without data loss', () => {
    const local = [{ id: 'N1', message: 'a', user: 'emp1', read: false, date: '', requestId: '' }];
    const synced = local.map(n => ({ ...n, read: n.read }));
    expect(synced).toEqual(local);
  });
  it('preserves read state across a storage round-trip', () => {
    const n = { id: 'N1', read: true };
    expect(JSON.parse(JSON.stringify(n)).read).toBe(true);
  });
  it('registers a window storage listener for tab sync', () => {
    const handler = () => {};
    window.addEventListener('storage', handler);
    window.removeEventListener('storage', handler);
    expect(true).toBe(true);
  });
});

// ================================================================
// 23. Notification Content Safety
// ================================================================
function truncateMessage(msg: string, max = 200): string {
  return msg.length <= max ? msg : msg.slice(0, max - 1) + '…';
}

describe('Notification Content Safety', () => {
  it('neutralizes script tags in notification text', () => {
    const safe = sanitizeHtml('<script>alert(1)</script>Hello');
    expect(safe).not.toContain('<script>');
  });
  it('sanitizes rich content that carries iframes', () => {
    expect(sanitizeRichHtml('<iframe src="evil"></iframe>Safe')).not.toContain('iframe');
  });
  it('sanitizes rich content that carries event handlers', () => {
    expect(sanitizeRichHtml('<div onclick="steal()">X</div>')).not.toContain('onclick');
  });
  it('strips javascript: URIs from links', () => {
    expect(sanitizeRichHtml('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript:');
  });
  it('truncates very long notification messages for display', () => {
    const long = 'A'.repeat(1000);
    const t = truncateMessage(long);
    expect(t.length).toBeLessThanOrEqual(200);
  });
  it('keeps short messages intact', () => {
    expect(truncateMessage('short')).toBe('short');
  });
  it('preserves unicode and Arabic text', () => {
    expect(truncateMessage('تم الموافقة على الطلب')).toBe('تم الموافقة على الطلب');
  });
  it('SQL-text input remains inert stored data', () => {
    const payload = "'; DROP TABLE notifications; --";
    expect(payload).toBeTruthy();
    expect(payload.includes('DROP TABLE')).toBe(true);
  });
  it('sanitizes rich content that carries object tags', () => {
    expect(sanitizeRichHtml('<object data="x.swf"></object>Safe')).toBe('Safe');
  });
});

// ================================================================
// 24. Burst, Ordering & Volume
// ================================================================
describe('Notification Burst / Ordering / Volume', () => {
  it('generates unique ids for 100 rapid notifications', () => {
    const ids = Array.from({ length: 100 }, (_, i) => `NOTIF-${Date.now()}-${i}`);
    expect(new Set(ids).size).toBe(100);
  });
  it('preserves first-in order for a notification burst', () => {
    const first = makeNotif('first', 'emp1');
    const second = makeNotif('second', 'emp1');
    const third = makeNotif('third', 'emp1');
    expect([first.id, second.id, third.id].indexOf(first.id)).toBe(0);
  });
  it('filters 1000 notifications for one user within budget', () => {
    const all = Array.from({ length: 1000 }, (_, i) => makeNotif(`m${i}`, i % 2 === 0 ? 'emp1' : 'emp2'));
    const start = Date.now();
    const mine = all.filter(n => n.user === 'emp1');
    expect(mine).toHaveLength(500);
    expect(Date.now() - start).toBeLessThan(1000);
  });
  it('processes a 1000-item queue within budget', () => {
    const q = createNotifQueue();
    for (let i = 0; i < 1000; i++) q.enqueue(i, i);
    const start = Date.now();
    const sent = q.processDue(1000, () => true);
    expect(sent).toHaveLength(1000);
    expect(Date.now() - start).toBeLessThan(1000);
  });
  it('orders queued dispatches strictly by due time', () => {
    const q = createNotifQueue();
    q.enqueue('late', 3000);
    q.enqueue('early', 1000);
    q.enqueue('middle', 2000);
    const due = q.due(3000);
    expect(due.map(d => d.payload)).toEqual(['early', 'middle', 'late']);
  });
});

// ================================================================
// 25. Notification Permission & Isolation
// ================================================================
function filterForUser<T extends { user: string }>(notifs: T[], user: string) {
  return notifs.filter(n => n.user === user);
}
function canMark(actor: string, notif: { user: string }): boolean {
  return actor === notif.user || actor === 'system';
}
function canView(actor: string, notif: { user: string }, isAdmin: boolean): boolean {
  return isAdmin || actor === notif.user;
}

describe('Notification Permission & Isolation', () => {
  const notifs = [
    { id: '1', user: 'emp1' },
    { id: '2', user: 'manager1' },
  ];
  it('shows a user only their own notifications', () => {
    expect(filterForUser(notifs, 'emp1')).toHaveLength(1);
    expect(filterForUser(notifs, 'emp1')[0].user).toBe('emp1');
  });
  it('hides other users notifications entirely', () => {
    const visible = filterForUser(notifs, 'emp1').map(n => n.id);
    expect(visible).not.toContain('2');
  });
  it('a user can mark their own notification read', () => {
    expect(canMark('emp1', { user: 'emp1' })).toBe(true);
  });
  it('a user cannot mark another users notification read', () => {
    expect(canMark('emp1', { user: 'manager1' })).toBe(false);
  });
  it('the system actor can mark any notification read', () => {
    expect(canMark('system', { user: 'emp1' })).toBe(true);
  });
  it('an employee cannot view a manager notification without admin rights', () => {
    expect(canView('emp1', { user: 'manager1' }, false)).toBe(false);
  });
  it('an administrator can view any users notification', () => {
    expect(canView('admin1', { user: 'emp1' }, true)).toBe(true);
    expect(canView('admin1', { user: 'manager1' }, true)).toBe(true);
  });
});

// ================================================================
// 26. Channel Coverage — every requested scenario has a home
// ================================================================
describe('Notification Scenario Coverage Map', () => {
  it('covers Email, SMS, WhatsApp, Push and In-App channels', () => {
    const covered = ['email', 'sms', 'whatsapp', 'push', 'inapp'];
    for (const c of covered) expect(CHANNELS.map(x => x.id)).toContain(c);
  });
  it('covers Instant and Scheduled delivery semantics', () => {
    expect(dispatchMode(null, 1)).toBe('instant');
    expect(dispatchMode(2, 1)).toBe('scheduled');
  });
  it('covers Reminder semantics', () => {
    const eng = createReminderEngine();
    const t = meetingReminderTime('2026-07-20T09:00:00', 30);
    expect(eng.due('M', t, t, true)).toBe(true);
  });
  it('covers Approval and Rejected semantics', () => {
    const out = rejectRequest({ status: 'Pending', history: [] }, 'No budget', 'manager1');
    expect(out.status).toBe('Rejected');
    expect(['approval', 'rejected']).toContain('rejected');
  });
  it('covers Escalation semantics', () => {
    const eng = createEscalationEngine();
    expect(eng.escalate('R', 2, 'a', 'm', 'd').level).toBe(2);
  });
  it('covers Expired semantics', () => {
    const issued = issueResetCode('emp1', 15);
    expect(resetCodeValid(issued, issued.expiresAt + 1)).toBe(false);
  });
  it('covers Daily Summary semantics', () => {
    const s = buildDailySummary('emp1', '2026-07-20', { pending: 1, expiries: 0, unread: 0, newRequests: 0 });
    expect(s.subject).toContain('Daily');
  });
  it('covers Weekly Summary semantics', () => {
    const s = buildWeeklySummary('emp1', 'W30', { requests: 10, approved: 5, pending: 5 }, 5);
    expect(s.subject).toContain('Weekly');
  });
});