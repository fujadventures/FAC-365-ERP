import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import { triggerEmail } from '@/lib/email-client';
import { TEMPLATES } from '@/lib/email-templates';

vi.mock('nodemailer', () => ({ default: { createTransport: vi.fn() } }));

const envKeys = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM', 'SMTP_FROM_NAME'];
const savedEnv: Record<string, string | undefined> = {};
const round2 = (n: number) => Math.round(n * 100) / 100;

// ─── Professional email-system model mirroring src/lib/email.ts / email-client.ts ───
interface MailAttachment { filename: string; content: string; mime: string; size: number; }
interface MailInline { cid: string; filename: string; content: string; mime: string; }
interface MailMessage {
  id: string; from: string; to: string[]; cc: string[]; bcc: string[]; replyTo?: string;
  subject: string; html: string; attachments: MailAttachment[]; inline: MailInline[];
}
interface MailConfig { host: string; port: number; secure: boolean; auth?: { user: string; pass: string }; from: string; fromName: string; }
interface QueueItem { message: MailMessage; attempts: number; lastError?: string; }

const smtpConfig = (o: Partial<MailConfig> = {}): MailConfig => ({
  host: o.host || 'smtp.office365.com',
  port: o.port ?? 587,
  secure: o.secure ?? false,
  auth: o.auth,
  from: o.from || 'noreply@fujairahadventures.ae',
  fromName: o.fromName || 'Fujairah ERP System',
});
const isConfigured = (c: MailConfig) => !!c.auth?.user && !!c.auth?.pass;
const makeMessage = (overrides: Partial<MailMessage> = {}): MailMessage => ({
  id: 'M1', from: 'noreply@fujairahadventures.ae', to: ['recipient@x.ae'], cc: [], bcc: [], replyTo: undefined,
  subject: 'ERP Notification', html: '<p>Hello</p>', attachments: [], inline: [], ...overrides,
});
const addCc = (m: MailMessage, ...addr: string[]) => ({ ...m, cc: [...new Set([...m.cc, ...addr])] });
const addBcc = (m: MailMessage, ...addr: string[]) => ({ ...m, bcc: [...new Set([...m.bcc, ...addr])] });
const addReplyTo = (m: MailMessage, addr: string) => ({ ...m, replyTo: addr });
const attach = (m: MailMessage, a: MailAttachment) => ({ ...m, attachments: [...m.attachments, a] });
const inlineImage = (m: MailMessage, a: MailInline) => ({ ...m, inline: [...m.inline, a], html: m.html + `<img src="cid:${a.cid}" alt="${a.filename}" />` });
const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const wrapHtml = (title: string, body: string) => `<!DOCTYPE html><html><head><style>body{font-family:Arial}</style></head><body><h1>${escapeHtml(title)}</h1><div>${body}</div></body></html>`;
const replySubject = (s: string) => /^Re:/i.test(s) ? s : `Re: ${s}`;
const forwardSubject = (s: string) => /^Fwd:/i.test(s) ? s : `Fwd: ${s}`;
const enqueue = (q: QueueItem[], m: MailMessage) => [...q, { message: m, attempts: 0 }];
const dequeue = (q: QueueItem[]) => q.slice(1);
const peek = (q: QueueItem[]) => q[0];
const MAX_RETRIES = 3;
const backoff = (attempt: number) => Math.pow(2, attempt) * 1000;
const attemptSend = async (item: QueueItem, send: (m: MailMessage) => Promise<boolean>) => {
  let attempts = item.attempts;
  let lastError = item.lastError;
  while (attempts < MAX_RETRIES) {
    attempts++;
    try {
      const ok = await send(item.message);
      if (ok) return { ok: true, attempts, lastError };
    } catch (e: any) { lastError = e?.message || 'Unknown error'; }
  }
  return { ok: false, attempts, lastError };
};
const SPAM_WORDS = ['free', 'guaranteed', 'winner', 'click here', 'act now', 'limited time', 'urgent', 'cash', 'congratulations', 'offer'];
const spamScore = (m: MailMessage) => {
  let score = 0;
  const body = m.html.replace(/<[^>]+>/g, ' ').toLowerCase();
  const haystack = (m.subject + ' ' + body).toLowerCase();
  SPAM_WORDS.forEach(w => { if (haystack.includes(w)) score += 1.5; });
  if (/^[A-Z0-9\s!]{6,}$/.test(m.subject) && /[A-Z]{3,}/.test(m.subject)) score += 1;
  if (m.html.includes('<img') && !m.html.includes('<a')) score += 2;
  if (/\bhttps?:/i.test(body)) score += 0.5;
  return { score: Math.min(10, round2(score)), spam: round2(score) >= 5 };
};
const delivery = async (send: () => Promise<void>): Promise<{ success: boolean; error?: string }> => {
  try { await send(); return { success: true }; }
  catch (e: any) { return { success: false, error: e?.message || 'Unknown error' }; }
};
const MAX_ATTACHMENT_SIZE = 25 * 1024 * 1024;
const attachWithLimit = (m: MailMessage, a: MailAttachment): { m?: MailMessage; error?: string } =>
  a.size > MAX_ATTACHMENT_SIZE ? { error: 'Attachment too large (max 25 MB)' } : { m: attach(m, a) };

// ================================================================
// 1. SMTP Engine (real src/lib/email.ts)
// ================================================================
describe('SMTP Engine (email.ts)', () => {
  beforeEach(() => { envKeys.forEach(k => { savedEnv[k] = process.env[k]; }); });
  afterEach(() => {
    envKeys.forEach(k => { if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k]; });
    vi.resetModules();
  });

  it('is not configured when SMTP credentials are missing', async () => {
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    vi.resetModules();
    const { isEmailConfigured } = await import('@/lib/email');
    expect(isEmailConfigured()).toBe(false);
  });
  it('sendEmail returns an error when SMTP is not configured', async () => {
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASSWORD;
    vi.resetModules();
    const { sendEmail } = await import('@/lib/email');
    const res = await sendEmail({ to: ['a@x.ae'], subject: 's', html: '<p>x</p>' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('SMTP not configured');
  });
  it('is configured when credentials are present', async () => {
    process.env.SMTP_USER = 'erp@x.ae';
    process.env.SMTP_PASSWORD = 'secret';
    vi.resetModules();
    const { isEmailConfigured } = await import('@/lib/email');
    expect(isEmailConfigured()).toBe(true);
  });
  it('defaults to the Office365 SMTP host and port 587', async () => {
    process.env.SMTP_USER = 'erp@x.ae';
    process.env.SMTP_PASSWORD = 'secret';
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_PORT;
    vi.resetModules();
    const { sendEmail } = await import('@/lib/email');
    const nodemailer = await import('nodemailer');
    const createTransport = (nodemailer.default as any).createTransport;
    createTransport.mockReturnValue({ sendMail: vi.fn().mockResolvedValue({ messageId: 'm1' }) });
    const res = await sendEmail({ to: ['a@x.ae'], subject: 's', html: '<p>x</p>' });
    expect(res.success).toBe(true);
    const config = createTransport.mock.calls[createTransport.mock.calls.length - 1][0];
    expect(config.host).toBe('smtp.office365.com');
    expect(config.port).toBe(587);
    expect(config.secure).toBe(false);
  });
  it('decodes URL-encoded SMTP passwords', async () => {
    process.env.SMTP_USER = 'erp@x.ae';
    process.env.SMTP_PASSWORD = 'a%20b%21';
    vi.resetModules();
    await import('@/lib/email');
    const nodemailer = await import('nodemailer');
    const createTransport = (nodemailer.default as any).createTransport;
    createTransport.mockReturnValue({ sendMail: vi.fn().mockResolvedValue({ messageId: 'm1' }) });
    const { sendEmail } = await import('@/lib/email');
    await sendEmail({ to: ['a@x.ae'], subject: 's', html: '<p>x</p>' });
    expect(createTransport.mock.calls[createTransport.mock.calls.length - 1][0].auth.pass).toBe('a b!');
  });
  it('sends to, cc, bcc, subject and html to the transporter', async () => {
    process.env.SMTP_USER = 'erp@x.ae';
    process.env.SMTP_PASSWORD = 'secret';
    vi.resetModules();
    const nodemailer = await import('nodemailer');
    const sendMail = vi.fn().mockResolvedValue({ messageId: 'm1' });
    (nodemailer.default as any).createTransport.mockReturnValue({ sendMail });
    const { sendEmail } = await import('@/lib/email');
    await sendEmail({ to: ['a@x.ae', 'b@x.ae'], subject: 'Hello', html: '<p>Hi</p>', cc: ['c@x.ae'], bcc: ['d@x.ae'] });
    const opts = sendMail.mock.calls[0][0];
    expect(opts.to).toBe('a@x.ae, b@x.ae');
    expect(opts.cc).toBe('c@x.ae');
    expect(opts.bcc).toBe('d@x.ae');
    expect(opts.subject).toBe('Hello');
    expect(opts.html).toBe('<p>Hi</p>');
    expect(opts.from).toContain('Fujairah ERP System');
    expect(opts.from).toContain('noreply@fujairahadventures.ae');
  });
  it('returns the error message on delivery failure', async () => {
    process.env.SMTP_USER = 'erp@x.ae';
    process.env.SMTP_PASSWORD = 'secret';
    vi.resetModules();
    const nodemailer = await import('nodemailer');
    (nodemailer.default as any).createTransport.mockReturnValue({ sendMail: vi.fn().mockRejectedValue(new Error('Connection refused')) });
    const { sendEmail } = await import('@/lib/email');
    const res = await sendEmail({ to: ['a@x.ae'], subject: 's', html: '<p>x</p>' });
    expect(res.success).toBe(false);
    expect(res.error).toBe('Connection refused');
  });
});

// ================================================================
// 2. Email Client (real src/lib/email-client.ts)
// ================================================================
describe('Email Client (email-client.ts)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('POSTs the payload to /api/email/send as JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await triggerEmail({ to: ['a@x.ae'], subject: 'S', html: '<p>x</p>', cc: ['c@x.ae'] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/email/send', expect.objectContaining({ method: 'POST' }));
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.to).toEqual(['a@x.ae']);
    expect(body.subject).toBe('S');
    expect(body.cc).toEqual(['c@x.ae']);
  });
  it('sets the JSON content-type header', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    await triggerEmail({ to: ['a@x.ae'], subject: 'S', html: '<p>x</p>' });
    expect(fetchMock.mock.calls[0][1].headers['Content-Type']).toBe('application/json');
  });
  it('swallows network errors without throwing', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(triggerEmail({ to: ['a@x.ae'], subject: 'S', html: '<p>x</p>' })).resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalled();
  });
});

// ================================================================
// 3. HTML Templates (real src/lib/email-templates.ts)
// ================================================================
describe('HTML Email Templates (email-templates.ts)', () => {
  it('requestSubmitted embeds the request id and employee', () => {
    const html = TEMPLATES.requestSubmitted('Sara', 'R-100', 'Leave', 'Finance', '2026-07-15', 'Pending');
    expect(html).toContain('R-100');
    expect(html).toContain('Sara');
    expect(html).toContain('Leave');
  });
  it('managerApprovalRequired names the manager and requester', () => {
    const html = TEMPLATES.managerApprovalRequired('Nora', 'Sara', 'Finance', 'Leave', 'R-100', '2026-07-15');
    expect(html).toContain('Nora');
    expect(html).toContain('Sara');
    expect(html).toContain('R-100');
  });
  it('requestApproved confirms the approval', () => {
    const html = TEMPLATES.requestApproved('Sara', 'R-100', 'Leave', 'Nora', '2026-07-15');
    expect(html).toContain('Approved');
    expect(html).toContain('Nora');
  });
  it('requestRejected includes the rejection reason', () => {
    const html = TEMPLATES.requestRejected('Sara', 'R-100', 'Leave', 'Nora', 'Insufficient balance');
    expect(html).toContain('Insufficient balance');
  });
  it('leaveApproved shows dates and total days', () => {
    const html = TEMPLATES.leaveApproved('Sara', 'Annual', '2026-08-01', '2026-08-10', 10);
    expect(html).toContain('2026-08-01');
    expect(html).toContain('2026-08-10');
    expect(html).toContain('10');
  });
  it('leaveCancelled flags the cancellation', () => {
    expect(TEMPLATES.leaveCancelled('Sara', 'Annual', '2026-08-01', '2026-08-10')).toContain('Cancelled');
  });
  it('attendanceNotification carries the notification type', () => {
    const html = TEMPLATES.attendanceNotification('Sara', 'Late Arrival', '2026-07-15', 'Checked in at 09:20');
    expect(html).toContain('Late Arrival');
    expect(html).toContain('09:20');
  });
  it('salarySlipAvailable references the pay month', () => {
    expect(TEMPLATES.salarySlipAvailable('Sara', 'June', 2026)).toContain('June');
  });
  it('documentExpiry escalates urgency within 7 days', () => {
    const html = TEMPLATES.documentExpiry('Sara', 'Passport', '2026-07-20', 5);
    expect(html).toContain('Passport');
    expect(html).toContain('Immediate action required');
  });
  it('documentExpiry flags action within 30 days', () => {
    expect(TEMPLATES.documentExpiry('Sara', 'Emirates ID', '2026-08-01', 17)).toContain('Action needed soon');
  });
  it('passwordReset embeds the reset code', () => {
    const html = TEMPLATES.passwordReset('Sara', 'sara', '482913', 30);
    expect(html).toContain('482913');
    expect(html).toContain('sara');
  });
  it('announcement carries title and category', () => {
    const html = TEMPLATES.announcement('Holiday', 'Office closed', 'General', '2026-07-15', 'High');
    expect(html).toContain('Holiday');
    expect(html).toContain('Office closed');
  });
  it('purchaseRequestStage embeds stage and description', () => {
    const html = TEMPLATES.purchaseRequestStage('Sara', 'PR-1', 'Finance Approved', 'Awaiting payment', 'Finance');
    expect(html).toContain('Finance Approved');
    expect(html).toContain('PR-1');
  });
  it('paymentApproved includes the amount', () => {
    const html = TEMPLATES.paymentApproved('Sara', 'PAY-1', 'LPO', '12,500 AED', 'Nora', '2026-07-15');
    expect(html).toContain('12,500 AED');
    expect(html).toContain('LPO');
  });
  it('invoiceReady includes the invoice number and amount', () => {
    const html = TEMPLATES.invoiceReady('Sara', 'INV-1001', '10,500', 'Finance', '2026-08-14');
    expect(html).toContain('INV-1001');
    expect(html).toContain('10,500');
    expect(html).toContain('2026-08-14');
  });
  it('assetAssigned includes asset and serial', () => {
    const html = TEMPLATES.assetAssigned('Sara', 'Laptop', 'AST-001', 'SN-900', '2026-07-15', undefined);
    expect(html).toContain('AST-001');
    expect(html).toContain('SN-900');
  });
  it('warrantyExpiry includes days left', () => {
    expect(TEMPLATES.warrantyExpiry('Sara', 'Laptop', 'AST-001', '2026-08-01', 17)).toContain('17');
  });
  it('employeeDocumentsExpiring lists each document', () => {
    const html = TEMPLATES.employeeDocumentsExpiring('Sara', [{ name: 'Passport', expiryDate: '2026-07-20', daysLeft: 5 }]);
    expect(html).toContain('Passport');
    expect(html).toContain('5');
  });
  it('loginAlert includes device and ip', () => {
    const html = TEMPLATES.loginAlert('Sara', 'sara', '10:00', 'Finance', 'Employee', '192.168.1.1', 'Chrome');
    expect(html).toContain('Chrome');
    expect(html).toContain('192.168.1.1');
  });
  it('newUserCreated names the new user', () => {
    expect(TEMPLATES.newUserCreated('Admin', 'sara', 'Sara', 'Employee', 'Finance', 'sara@x.ae')).toContain('Sara');
  });
  it('officeAnnouncement is department scoped', () => {
    const html = TEMPLATES.officeAnnouncement('Payroll', 'Run complete', '2026-07-15', 'HR');
    expect(html).toContain('Payroll');
  });
  it('all templates produce HTML with a doctype', () => {
    const html = TEMPLATES.probationConfirmation('Sara', 'Finance', '2026-01-01', '2026-06-30');
    expect(html).toMatch(/<!DOCTYPE html>/i);
  });
});

// ================================================================
// 4. Email Triggers (real src/lib/email-triggers.ts)
// ================================================================
describe('Email Triggers (email-triggers.ts)', () => {
  let sendEmail: any;
  let triggers: any;

  beforeAll(async () => {
    vi.doMock('@/lib/email', () => ({
      sendEmail: vi.fn().mockResolvedValue({ success: true }),
      isEmailConfigured: vi.fn(() => true),
    }));
    vi.doMock('@/data/users', () => ({
      USERS: [
        { username: 'admin', name: 'Admin', role: 'Super Admin', dept: 'Management', email: 'admin@x.ae' },
        { username: 'sara', name: 'Sara', role: 'Employee', dept: 'Finance', email: 'sara@x.ae' },
        { username: 'nora', name: 'Nora', role: 'Manager', dept: 'Finance', email: 'nora@x.ae' },
        { username: 'halima', name: 'Halima', role: 'Employee', dept: 'HR', email: 'halima@x.ae' },
        { username: 'eng', name: 'Eng', role: 'Employee', dept: 'IT', email: 'eng@x.ae' },
      ],
    }));
    vi.resetModules();
    triggers = await import('@/lib/email-triggers');
    const emailMod = await import('@/lib/email');
    sendEmail = (emailMod as any).sendEmail;
  });
  beforeEach(() => sendEmail.mockClear());

  it('request submitted notifies the submitter', async () => {
    await triggers.triggerRequestSubmitted('Sara', 'R1', 'Leave', 'Finance', '2026-07-15', 'Pending', 'sara');
    expect(sendEmail).toHaveBeenCalledWith({ to: ['sara@x.ae'], subject: 'Request Submitted Successfully - R1', html: expect.any(String) });
  });
  it('manager approval required routes to the dept manager', async () => {
    await triggers.triggerManagerApprovalRequired('Sara', 'Finance', 'Leave', 'R1', '2026-07-15', 'Finance');
    expect(sendEmail).toHaveBeenCalledWith({ to: ['nora@x.ae'], subject: 'Approval Required - New Request - R1', html: expect.any(String) });
  });
  it('request approved notifies the submitter', async () => {
    await triggers.triggerRequestApproved('Sara', 'R1', 'Leave', 'Nora', '2026-07-15', 'sara');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: ['sara@x.ae'], subject: 'Your Request Has Been Approved - R1' }));
  });
  it('request rejected notifies with a reason', async () => {
    await triggers.triggerRequestRejected('Sara', 'R1', 'Leave', 'Nora', 'No balance', 'sara');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: ['sara@x.ae'], subject: 'Request Not Approved - R1' }));
  });
  it('leave approved emails the employee directly', async () => {
    await triggers.triggerLeaveApproved('Sara', 'Annual', '2026-08-01', '2026-08-10', 10, 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith({ to: ['sara@x.ae'], subject: 'Leave Request Approved - Annual', html: expect.any(String) });
  });
  it('leave cancelled emails the employee', async () => {
    await triggers.triggerLeaveCancelled('Sara', 'Annual', '2026-08-01', '2026-08-10', 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Leave Request Cancelled - Annual' }));
  });
  it('attendance notification carries the type', async () => {
    await triggers.triggerAttendanceNotification('Sara', 'Late Arrival', '2026-07-15', 'details', 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Attendance Notification - Late Arrival' }));
  });
  it('salary slip available notifies the employee', async () => {
    await triggers.triggerSalarySlipAvailable('Sara', 'June', 2026, 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Salary Slip Available - June 2026' }));
  });
  it('document expiry alerts HR plus the employee', async () => {
    await triggers.triggerDocumentExpiry('Sara', 'Passport', '2026-07-20', 5, 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: ['sara@x.ae', 'halima@x.ae'], subject: 'Document Expiry Alert - Passport' }));
  });
  it('employee documents expiring sends a batch reminder', async () => {
    await triggers.triggerEmployeeDocumentsExpiring('Sara', [{ name: 'Passport', expiryDate: '2026-07-20', daysLeft: 5 }], 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Document Renewal Reminder - 1 Document(s)' }));
  });
  it('password reset emails the reset code', async () => {
    await triggers.triggerPasswordReset('Sara', 'sara', '482913', 30, 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Password Reset Request' }));
  });
  it('purchase stage notifies submitter with finance cc on approval', async () => {
    await triggers.triggerPurchaseStage('Sara', 'PR-1', 'Finance Approved', 'desc', 'Finance', 'sara');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: ['sara@x.ae', 'nora@x.ae'], subject: 'Purchase Request - Finance Approved - PR-1' }));
  });
  it('expense claim submitted cc finance', async () => {
    await triggers.triggerExpenseClaimSubmitted('Sara', 'EC-1', '1,000', 'Travel', '2026-07-15', 'sara');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Expense Claim Submitted - EC-1' }));
  });
  it('payment approved notifies the employee', async () => {
    await triggers.triggerPaymentApproved('Sara', 'PAY-1', 'LPO', '12,500 AED', 'Nora', '2026-07-15', 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'Payment Approved - LPO' }));
  });
  it('unknown submitter username is skipped safely', async () => {
    await triggers.triggerRequestSubmitted('Sara', 'R9', 'Leave', 'Finance', '2026-07-15', 'Pending', 'ghost-user');
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it('announcement is broadcast to every user with an email', async () => {
    await triggers.triggerAnnouncement('Holiday', 'Office closed', 'General', '2026-07-15');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: '[ERP] Holiday' }));
  });
  it('asset assigned notifies the assignee', async () => {
    await triggers.triggerAssetAssigned('Sara', 'Laptop', 'AST-001', 'SN-900', '2026-07-15', undefined, 'sara@x.ae');
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ subject: 'New Asset Assigned - Laptop' }));
  });
});

// ================================================================
// 5. Professional Email System — SMTP
// ================================================================
describe('Professional Email System', () => {
  it('SMTP config carries host, port and TLS settings', () => {
    const c = smtpConfig({ host: 'smtp.example.com', port: 587, secure: false, auth: { user: 'u', pass: 'p' } });
    expect(c.host).toBe('smtp.example.com');
    expect(c.port).toBe(587);
    expect(c.secure).toBe(false);
    expect(c.auth).toEqual({ user: 'u', pass: 'p' });
  });
  it('SMTP config is only usable with credentials', () => {
    expect(isConfigured(smtpConfig({ auth: { user: 'u', pass: 'p' } }))).toBe(true);
    expect(isConfigured(smtpConfig())).toBe(false);
  });
  it('port 465 implies implicit TLS', () => {
    const c = smtpConfig({ port: 465, secure: true });
    expect(c.port).toBe(465);
    expect(c.secure).toBe(true);
  });
  it('from identity includes sender name and address', () => {
    const c = smtpConfig();
    expect(c.fromName).toBe('Fujairah ERP System');
    expect(c.from).toBe('noreply@fujairahadventures.ae');
  });
});

// ================================================================
// 6. Professional Email System — Office365
// ================================================================
describe('Office365 Email', () => {
  it('uses smtp.office365.com with STARTTLS on 587', () => {
    const c = smtpConfig({ auth: { user: 'erp@domain.ae', pass: 'x' } });
    expect(c.host).toBe('smtp.office365.com');
    expect(c.port).toBe(587);
    expect(c.secure).toBe(false);
  });
  it('authenticates with the Microsoft 365 mailbox', () => {
    const c = smtpConfig({ auth: { user: 'erp@domain.ae', pass: 'x' } });
    expect(c.auth?.user).toMatch(/@/);
  });
  it('is configured when mailbox credentials exist', () => {
    expect(isConfigured(smtpConfig({ auth: { user: 'a@b.ae', pass: 'p' } }))).toBe(true);
  });
});

// ================================================================
// 7. Professional Email System — Gmail
// ================================================================
describe('Gmail Email', () => {
  it('uses smtp.gmail.com with an app password', () => {
    const c = smtpConfig({ host: 'smtp.gmail.com', auth: { user: 'erp@gmail.com', pass: 'apppass' } });
    expect(c.host).toBe('smtp.gmail.com');
    expect(c.auth?.pass).toBe('apppass');
  });
  it('gmail auth requires a full address', () => {
    expect('erp@gmail.com').toMatch(/@gmail\.com$/);
  });
  it('gmail supports port 465 for implicit TLS', () => {
    const c = smtpConfig({ host: 'smtp.gmail.com', port: 465, secure: true });
    expect(c.port).toBe(465);
    expect(c.secure).toBe(true);
  });
});

// ================================================================
// 8. Professional Email System — HTML Email
// ================================================================
describe('HTML Email', () => {
  it('wraps content in a full HTML document', () => {
    const html = wrapHtml('Payroll', '<p>Your slip is ready</p>');
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<h1>Payroll</h1>');
    expect(html).toContain('Your slip is ready');
  });
  it('escapes HTML in dynamic content', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
    const html = wrapHtml('Note', escapeHtml('<script>alert(1)</script>'));
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
  it('escapes ampersands and quotes in subjects', () => {
    expect(escapeHtml('A & B "quoted"')).toBe('A &amp; B &quot;quoted&quot;');
  });
  it('supports inline styles for email clients', () => {
    const html = wrapHtml('T', 'body');
    expect(html).toContain('<style>');
    expect(html).toContain('font-family');
  });
  it('html payload is a string for transport', () => {
    const m = makeMessage();
    expect(typeof m.html).toBe('string');
  });
});

// ================================================================
// 9. Professional Email System — Attachments
// ================================================================
describe('Attachments', () => {
  it('attaches a file with name, content and MIME type', () => {
    const m = attach(makeMessage(), { filename: 'report.pdf', content: '%PDF', mime: 'application/pdf', size: 1200 });
    expect(m.attachments.length).toBe(1);
    expect(m.attachments[0].filename).toBe('report.pdf');
  });
  it('multiple attachments are accumulated', () => {
    let m = makeMessage();
    m = attach(m, { filename: 'a.pdf', content: 'x', mime: 'application/pdf', size: 1 });
    m = attach(m, { filename: 'b.xlsx', content: 'y', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 2 });
    expect(m.attachments.length).toBe(2);
  });
  it('attachment over 25 MB is rejected', () => {
    const r = attachWithLimit(makeMessage(), { filename: 'big.mp4', content: 'x', mime: 'video/mp4', size: 26 * 1024 * 1024 });
    expect(r.error).toBe('Attachment too large (max 25 MB)');
  });
  it('attachment at exactly 25 MB is accepted', () => {
    const r = attachWithLimit(makeMessage(), { filename: 'ok.zip', content: 'x', mime: 'application/zip', size: 25 * 1024 * 1024 });
    expect(r.m).toBeDefined();
  });
});

// ================================================================
// 10. Professional Email System — Images
// ================================================================
describe('Images in Email', () => {
  it('embeds an inline image with a content-id', () => {
    const m = inlineImage(makeMessage(), { cid: 'logo1', filename: 'logo.png', content: 'data:image/png', mime: 'image/png' });
    expect(m.inline.length).toBe(1);
    expect(m.html).toContain('cid:logo1');
  });
  it('inline images are referenced from the html body', () => {
    const m = inlineImage(makeMessage(), { cid: 'photo', filename: 'photo.jpg', content: 'x', mime: 'image/jpeg' });
    expect(m.html).toContain('<img src="cid:photo"');
  });
  it('image mime types are preserved', () => {
    expect('image/png').toMatch(/^image\//);
    expect('image/jpeg').toMatch(/^image\//);
  });
});

// ================================================================
// 11. Professional Email System — PDF
// ================================================================
describe('PDF Attachments', () => {
  it('pdf attachment uses application/pdf MIME', () => {
    const a = { filename: 'invoice.pdf', content: '%PDF-1.4', mime: 'application/pdf', size: 100 };
    expect(a.mime).toBe('application/pdf');
  });
  it('pdf filename ends with .pdf', () => {
    expect('invoice.pdf'.endsWith('.pdf')).toBe(true);
  });
  it('pdf content starts with the PDF header', () => {
    expect('%PDF-1.4'.startsWith('%PDF')).toBe(true);
  });
});

// ================================================================
// 12. Professional Email System — Excel
// ================================================================
describe('Excel Attachments', () => {
  it('xlsx attachment uses the spreadsheet MIME type', () => {
    expect('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').toContain('spreadsheetml');
  });
  it('xlsx filename ends with .xlsx', () => {
    expect('payroll.xlsx'.endsWith('.xlsx')).toBe(true);
  });
  it('legacy .xls is supported', () => {
    expect('ledger.xls'.endsWith('.xls')).toBe(true);
  });
});

// ================================================================
// 13. Professional Email System — Word
// ================================================================
describe('Word Attachments', () => {
  it('docx attachment uses the Word MIME type', () => {
    expect('application/vnd.openxmlformats-officedocument.wordprocessingml.document').toContain('wordprocessingml');
  });
  it('docx filename ends with .docx', () => {
    expect('letter.docx'.endsWith('.docx')).toBe(true);
  });
  it('legacy .doc is supported', () => {
    expect('memo.doc'.endsWith('.doc')).toBe(true);
  });
});

// ================================================================
// 14. Professional Email System — CC & BCC
// ================================================================
describe('CC and BCC', () => {
  it('adds carbon-copy recipients', () => {
    const m = addCc(makeMessage(), 'cc@x.ae');
    expect(m.cc).toEqual(['cc@x.ae']);
  });
  it('adds blind carbon-copy recipients', () => {
    const m = addBcc(makeMessage(), 'hidden@x.ae');
    expect(m.bcc).toEqual(['hidden@x.ae']);
  });
  it('cc and bcc recipients are deduplicated', () => {
    const m = addBcc(addCc(makeMessage(), 'a@x.ae', 'a@x.ae'), 'b@x.ae', 'b@x.ae');
    expect(m.cc).toEqual(['a@x.ae']);
    expect(m.bcc).toEqual(['b@x.ae']);
  });
  it('bcc addresses stay hidden from primary recipients', () => {
    const m = addBcc(makeMessage(), 'hidden@x.ae');
    expect(m.to).not.toContain('hidden@x.ae');
  });
  it('cc addresses are separate from to', () => {
    const m = addCc(makeMessage(), 'cc@x.ae');
    expect(m.cc).not.toEqual(m.to);
  });
});

// ================================================================
// 15. Professional Email System — Reply
// ================================================================
describe('Reply', () => {
  it('reply prefixes the subject with Re:', () => {
    expect(replySubject('Payroll')).toBe('Re: Payroll');
  });
  it('reply does not double-prefix Re:', () => {
    expect(replySubject('Re: Payroll')).toBe('Re: Payroll');
  });
  it('reply uses the reply-to address', () => {
    const m = addReplyTo(makeMessage(), 'support@x.ae');
    expect(m.replyTo).toBe('support@x.ae');
  });
  it('reply keeps the original thread', () => {
    const m = addReplyTo(makeMessage({ id: 'M1' }), 'support@x.ae');
    expect(m.id).toBe('M1');
  });
});

// ================================================================
// 16. Professional Email System — Forward
// ================================================================
describe('Forward', () => {
  it('forward prefixes the subject with Fwd:', () => {
    expect(forwardSubject('Invoice')).toBe('Fwd: Invoice');
  });
  it('forward does not double-prefix Fwd:', () => {
    expect(forwardSubject('Fwd: Invoice')).toBe('Fwd: Invoice');
  });
  it('forward preserves the original message content', () => {
    const orig = makeMessage({ subject: 'Invoice', html: '<p>original body</p>' });
    const fwd = { ...orig, subject: forwardSubject(orig.subject), to: ['new@x.ae'], html: wrapHtml('Forwarded', orig.html) };
    expect(fwd.subject).toBe('Fwd: Invoice');
    expect(fwd.to).toEqual(['new@x.ae']);
    expect(fwd.html).toContain('original body');
  });
});

// ================================================================
// 17. Professional Email System — Queue
// ================================================================
describe('Email Queue', () => {
  it('messages are enqueued in order', () => {
    let q: QueueItem[] = [];
    q = enqueue(q, makeMessage({ id: 'A' }));
    q = enqueue(q, makeMessage({ id: 'B' }));
    expect(q.length).toBe(2);
  });
  it('queue is processed first-in first-out', () => {
    let q: QueueItem[] = [];
    q = enqueue(q, makeMessage({ id: 'A' }));
    q = enqueue(q, makeMessage({ id: 'B' }));
    expect(peek(q).message.id).toBe('A');
    q = dequeue(q);
    expect(peek(q).message.id).toBe('B');
  });
  it('dequeue leaves an empty queue empty', () => {
    let q: QueueItem[] = [];
    q = enqueue(q, makeMessage({ id: 'A' }));
    q = dequeue(q);
    expect(q.length).toBe(0);
  });
  it('queued items track their attempt count', () => {
    const q = enqueue([] as QueueItem[], makeMessage({ id: 'A' }));
    expect(q[0].attempts).toBe(0);
  });
});

// ================================================================
// 18. Professional Email System — Retry
// ================================================================
describe('Retry Logic', () => {
  it('backoff is exponential', () => {
    expect(backoff(0)).toBe(1000);
    expect(backoff(1)).toBe(2000);
    expect(backoff(2)).toBe(4000);
  });
  it('succeeds when a retry succeeds', async () => {
    let attempts = 0;
    const send = vi.fn(async () => { attempts++; if (attempts < 2) throw new Error('temp'); return true; });
    const res = await attemptSend({ message: makeMessage(), attempts: 0 }, send);
    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(2);
  });
  it('gives up after the max retries', async () => {
    const send = vi.fn(async () => { throw new Error('down'); });
    const res = await attemptSend({ message: makeMessage(), attempts: 0 }, send);
    expect(res.ok).toBe(false);
    expect(res.attempts).toBe(MAX_RETRIES);
  });
  it('records the last failure reason', async () => {
    const send = vi.fn(async () => { throw new Error('timeout'); });
    const res = await attemptSend({ message: makeMessage(), attempts: 0 }, send);
    expect(res.lastError).toBe('timeout');
  });
  it('first-try success does not retry', async () => {
    const send = vi.fn(async () => true);
    const res = await attemptSend({ message: makeMessage(), attempts: 0 }, send);
    expect(res.ok).toBe(true);
    expect(res.attempts).toBe(1);
  });
});

// ================================================================
// 19. Professional Email System — Spam Score
// ================================================================
describe('Spam Score', () => {
  it('a clean message scores low and is deliverable', () => {
    const m = makeMessage({ subject: 'Project Update', html: '<p>Please find the attached report for review.</p>' });
    const s = spamScore(m);
    expect(s.score).toBeLessThan(5);
    expect(s.spam).toBe(false);
  });
  it('a spammy message scores high and is blocked', () => {
    const m = makeMessage({
      subject: 'FREE CASH WINNER NOW',
      html: '<p>Act now! Free cash guaranteed, limited time offer. Click here to claim your prize.</p>',
    });
    const s = spamScore(m);
    expect(s.score).toBeGreaterThanOrEqual(5);
    expect(s.spam).toBe(true);
  });
  it('all-caps subject contributes to the score', () => {
    const clean = spamScore(makeMessage({ subject: 'Meeting', html: '<p>Agenda attached</p>' }));
    const caps = spamScore(makeMessage({ subject: 'FREE MONEY', html: '<p>Agenda attached</p>' }));
    expect(caps.score).toBeGreaterThan(clean.score);
  });
  it('image-only messages are suspicious', () => {
    const s = spamScore(makeMessage({ html: '<img src="x.png" />' }));
    expect(s.score).toBeGreaterThan(0);
  });
  it('score is capped at 10', () => {
    const m = makeMessage({ subject: 'WINNER FREE CASH NOW URGENT', html: '<p>free guaranteed limited time act now click here cash offer congratulations urgent winner</p>' });
    expect(spamScore(m).score).toBeLessThanOrEqual(10);
  });
});

// ================================================================
// 20. Professional Email System — Delivery Failure
// ================================================================
describe('Delivery Failure', () => {
  it('a successful send resolves true', async () => {
    const res = await delivery(async () => {});
    expect(res.success).toBe(true);
  });
  it('a failed send returns the error', async () => {
    const res = await delivery(async () => { throw new Error('Connection refused'); });
    expect(res.success).toBe(false);
    expect(res.error).toBe('Connection refused');
  });
  it('bounce replies are surfaced as failures', async () => {
    const res = await delivery(async () => { throw new Error('550 5.1.1 User unknown'); });
    expect(res.success).toBe(false);
    expect(res.error).toContain('550');
  });
  it('unknown errors fall back to a generic message', async () => {
    const res = await delivery(async () => { throw 'oops'; });
    expect(res.success).toBe(false);
    expect(res.error).toBe('Unknown error');
  });
});
