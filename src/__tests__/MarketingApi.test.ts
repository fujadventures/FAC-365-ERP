import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { GET } from '@/app/api/marketing/route';
import { POST } from '@/app/api/marketing/[area]/route';
import { ensureCRMSchema, ensureMarketingSchema, queryAll, queryById } from '@/lib/db';
import { bookingsByChannel, campaignStage, contactsFrom, leadScore, lineMoney, mediaStage, membersOf, parseContacts, parseRules, SETTINGS } from '@/lib/marketing-rules';
import { saveRow } from '@/lib/marketing-server';

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'staff1', role: 'Employee', dept: 'Marketing' }));

vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, name: state.username, role: state.role, dept: state.dept } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));
vi.mock('@/lib/approval-engine', () => ({ pickApprover: async () => null }));
vi.mock('@/lib/user-auth', () => ({ listResolvedUsernames: async () => ['staff1'], resolveSystemUser: async () => ({ username: 'staff1', name: 'Staff One' }) }));

type Body = Record<string, unknown>;
const db = () => state.db!;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const year = today.slice(0, 4);

const staff = () => Object.assign(state, { username: 'staff1', role: 'Employee', dept: 'Marketing' });
const manager = () => Object.assign(state, { username: 'boss', role: 'Manager', dept: 'Marketing' });
const finance = () => Object.assign(state, { username: 'fin', role: 'Manager', dept: 'Finance' });

async function send(area: string, body: Body) {
  const response = await POST(new NextRequest('http://localhost/api/marketing/' + area, { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) }), { params: Promise.resolve({ area }) });
  return { status: response.status, body: await response.json() as Body };
}
/** Sends and expects success; answers the record's id. */
async function ok(area: string, body: Body): Promise<string> {
  const result = await send(area, body);
  expect(result.body, `${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
const load = async (query = '') => (await GET(new NextRequest('http://localhost/api/marketing' + query))).json();

const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);
const line = (category: string, approved: number) => saveRow(db(), 'marketing_budgets', randomUUID(), { year, category, approved, status: 'Approved' });
const campaign = (more: Body = {}): Body => ({
  action: 'create', name: 'Winter offers', goal: 'Bookings', target: 100, audience: 'Families', line: 'Digital ads', channels: 'Instagram,Google',
  startDate: today, endDate: inDays(20), budget: 20000, brief: 'Fill the winter weekends', ...more,
});
const approvedCampaign = async (more: Body = {}) => { staff(); const id = await ok('campaigns', campaign(more)); manager(); await ok('campaigns', { action: 'approve', id }); return id; };

beforeEach(async () => {
  const SQL = await initSqlJs();
  const database = state.db = new SQL.Database();
  database.run(`CREATE TABLE campaigns (id TEXT PRIMARY KEY, name TEXT, dept TEXT, status TEXT, budget REAL, spent REAL, startDate TEXT, endDate TEXT, desc TEXT);
    CREATE TABLE social_posts (id TEXT PRIMARY KEY, platform TEXT, content TEXT, status TEXT, scheduledDate TEXT, postedDate TEXT, engagement INTEGER);
    CREATE TABLE admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT);
    CREATE TABLE events (id TEXT PRIMARY KEY, title TEXT, startDate TEXT);
    CREATE TABLE tickets (id TEXT PRIMARY KEY, title TEXT, desc TEXT, category TEXT, priority TEXT, status TEXT, requester TEXT, dept TEXT, requesterDept TEXT, createdDate TEXT);
    CREATE TABLE requests (id TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE purchase_requests (id TEXT PRIMARY KEY, item TEXT, desc TEXT, dept TEXT, status TEXT, estCost REAL, requestedBy TEXT, data TEXT);
    CREATE TABLE supplier_invoices (id TEXT PRIMARY KEY, reference TEXT, status TEXT, totalAmount REAL);
    CREATE TABLE finance_budgets (id TEXT PRIMARY KEY, data TEXT);
    CREATE TABLE survey_responses (id TEXT PRIMARY KEY, nps INTEGER, submittedAt TEXT);`);
  ensureMarketingSchema(database);
  ensureCRMSchema(database);
  staff();
});
afterEach(() => { state.db = null; });

describe('access', () => {
  it('refuses other departments and unknown registers', async () => {
    Object.assign(state, { username: 'x', role: 'Employee', dept: 'IT' });
    expect((await GET(new NextRequest('http://localhost/api/marketing'))).status).toBe(403);
    expect((await send('campaigns', campaign())).status).toBe(403);
    staff();
    expect((await send('constructor', {})).status).toBe(404);
  });

  it('gives Finance only what it decides', async () => {
    finance();
    const data = await load();
    expect(data.campaigns).toEqual([]);
    expect(data.leads).toBeUndefined();
    expect((await send('leads', { action: 'create' })).status).toBe(403);
  });

  it('writes one audit line and one activity line, and replays an operation once', async () => {
    const body = { ...campaign(), operationId: randomUUID() };
    line('Digital ads', 50000);
    await ok('campaigns', body);
    expect((await send('campaigns', body)).body).toMatchObject({ replay: true });
    expect(queryAll(db(), 'admin_audit_logs')).toHaveLength(1);
    expect(queryAll(db(), 'marketing_activity')).toHaveLength(1);
    expect(queryAll(db(), 'campaigns')).toHaveLength(1);
  });
});

describe('campaigns', () => {
  it('goes to Finance over the limit, then live, counts bookings and closes', async () => {
    line('Digital ads', 100000);
    const id = await ok('campaigns', campaign({ budget: 60000 }));
    expect((await send('campaigns', { action: 'approve', id })).status).toBe(403);
    manager();
    await ok('campaigns', { action: 'approve', id });
    expect(queryById(db(), 'campaigns', id)?.status).toBe('Pending Approval');
    expect((await send('campaigns', { action: 'approve', id })).status).toBe(403);
    finance();
    await ok('campaigns', { action: 'approve', id });
    staff();
    let data = await load();
    const row = data.campaigns[0];
    expect(campaignStage(row, today)).toBe('Live');
    expect(row.trackingLink).toContain('utm_campaign=cmp-');
    expect(data.approvals).toHaveLength(2);
    expect(data.lines[0]).toMatchObject({ approved: 100000, reserved: 60000, free: 40000 });
    await ok('campaigns', { action: 'results', id, count: 12, value: 3600, channel: 'Google', firstChannel: 'Instagram', date: today });
    await ok('campaigns', { action: 'close', id, worked: 'Search ads', change: 'Start earlier' });
    data = await load();
    expect(data.bookings[0]).toMatchObject({ campaignId: id, count: 12 });
    expect(data.lines[0]).toMatchObject({ reserved: 0, free: 100000 });
  });

  it('cannot be approved over the free money, or by its own maker', async () => {
    line('Digital ads', 10000);
    const id = await ok('campaigns', campaign());
    manager();
    const refused = await send('campaigns', { action: 'approve', id });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain('10,000');
    expect(queryAll(db(), 'marketing_approvals')).toHaveLength(0);
    const own = await ok('campaigns', campaign({ budget: 100 }));
    expect((await send('campaigns', { action: 'approve', id: own })).status).toBe(403);
  });

  it('keeps a draft incomplete, needs a return reason, and freezes approved money', async () => {
    line('Digital ads', 50000);
    const draft = await ok('campaigns', { action: 'draft', name: 'Idea' });
    expect((await send('campaigns', { action: 'submit', id: draft })).status).toBe(400);
    const id = await ok('campaigns', campaign());
    manager();
    expect((await send('campaigns', { action: 'return', id })).status).toBe(400);
    await ok('campaigns', { action: 'approve', id });
    expect((await send('campaigns', { ...campaign({ budget: 25000 }), action: 'update', id })).status).toBe(409);
    await ok('campaigns', { ...campaign({ name: 'Winter offers 2' }), action: 'update', id });
    expect((await send('campaigns', { action: 'delete', id })).status).toBe(409);
    await ok('campaigns', { action: 'delete', id: draft });
  });
});

describe('content', () => {
  const post = (more: Body = {}): Body => ({ action: 'create', platform: 'Instagram', content: 'Come and paddle', captionAr: 'تعال وجدف معنا', rights: 'Own', scheduledDate: inDays(2), files: png, ...more });
  it('needs both captions and media, then approval, publishing and results', async () => {
    expect((await send('content', post({ captionAr: '' }))).status).toBe(400);
    expect((await send('content', post({ captionAr: 'English again' }))).status).toBe(400);
    expect((await send('content', post({ files: '' }))).status).toBe(400);
    expect(queryAll(db(), 'social_posts')).toHaveLength(0);
    const id = await ok('content', post());
    expect((await send('content', { action: 'publish', id })).status).toBe(409);
    manager();
    await ok('content', { action: 'approve', id });
    await ok('content', { action: 'publish', id });
    await ok('content', { action: 'results', id, reach: 4000, engagement: 200 });
    expect(queryById(db(), 'social_posts', id)).toMatchObject({ status: 'Published', postedDate: today });
  });

  it('goes back for approval when an approved caption changes', async () => {
    const id = await ok('content', post());
    manager();
    await ok('content', { action: 'approve', id });
    staff();
    await ok('content', { ...post({ files: '' }), action: 'update', id, scheduledDate: inDays(5) });
    expect(queryById(db(), 'social_posts', id)?.status).toBe('Scheduled');
    await ok('content', { ...post({ files: '', content: 'New words' }), action: 'update', id });
    expect(queryById(db(), 'social_posts', id)?.status).toBe('Pending Approval');
  });
});

describe('inbox', () => {
  it('sends a negative review to a team, then replies and closes', async () => {
    const id = await ok('inbox', { action: 'create', source: 'Google review', from: 'Guest', message: 'The website payment failed', rating: 1 });
    await ok('inbox', { action: 'team', id, team: 'IT', note: 'Check the payment page' });
    expect(queryAll(db(), 'tickets')).toHaveLength(1);
    expect((await send('inbox', { action: 'team', id, team: 'Destinations', note: 'x' })).status).toBe(409);
    await ok('inbox', { action: 'reply', id, reply: 'Sorry, it works now' });
    const [message] = (await load()).messages;
    expect(message).toMatchObject({ feeling: 'Negative', status: 'Replied' });
    await ok('inbox', { action: 'close', id });
    expect((await send('inbox', { action: 'reply', id, reply: 'x' })).status).toBe(409);
    const other = await ok('inbox', { action: 'create', source: 'Phone', from: 'Guest', message: 'Is there parking?' });
    await ok('inbox', { action: 'team', id: other, team: 'Destinations', note: 'Answer' });
    expect(JSON.parse(String(queryAll(db(), 'requests')[0].data))).toMatchObject({ targetDept: 'destination', status: 'Pending Department Approval' });
  });
});

describe('audiences and consent', () => {
  const audience = (more: Body = {}): Body => ({ action: 'create', name: 'Families', builtFrom: 'Imported file', rules: 'everyone', topic: 'Offers', refresh: 'When data changes', ...more });
  const people = async () => { const d = await load(); return membersOf(d.audiences[0], contactsFrom(d.leads, d.partners, d.contacts, d.consents), d.today); };

  it('is approved only with proof, and an unsubscribe leaves every audience', async () => {
    const id = await ok('audiences', audience({ contacts: 'a@x.ae, Amal\nb@x.ae, Badr' }));
    manager();
    expect((await send('audiences', { action: 'approve', id })).status).toBe(409);
    staff();
    await ok('audiences', { ...audience({ contacts: 'a@x.ae\nb@x.ae', proof: 'Booking form, Dec' }), action: 'update', id });
    manager();
    await ok('audiences', { action: 'approve', id });
    expect(await people()).toHaveLength(2);
    await ok('audiences', { action: 'unsubscribe', email: 'A@x.ae' });
    expect((await people()).map(c => c.email)).toEqual(['b@x.ae']);
    // Importing the same list again does not bring them back.
    await ok('audiences', { ...audience({ contacts: 'a@x.ae', proof: 'Old list' }), action: 'update', id });
    expect(await people()).toHaveLength(1);
    expect((await send('inbox', { action: 'ask-review', guest: 'Amal', email: 'a@x.ae' })).status).toBe(409);
  });

  it('refuses rules and lines it cannot read', async () => {
    expect((await send('audiences', audience({ rules: 'nice people' }))).status).toBe(400);
    expect((await send('audiences', audience({ contacts: 'no address here' }))).status).toBe(400);
  });
});

describe('leads', () => {
  const lead: Body = { action: 'create', company: 'Al Bidya School', type: 'School', contact: 'Mona Ali', phone: '+971 50 111 2222', email: 'mona@school.ae', interest: 'Kayak', people: 45, value: 12000 };
  it('scores up to Hot, is quoted, won and booked', async () => {
    const id = await ok('leads', lead);
    const score = async () => leadScore((await load()).leads[0], SETTINGS);
    expect((await score()).band).toBe('Warm');
    await ok('leads', { action: 'log', id, kind: 'Opened our email' });
    await ok('leads', { action: 'log', id, kind: 'Visited the pricing page' });
    expect((await score()).band).toBe('Hot');
    expect((await send('leads', { action: 'won', id })).status).toBe(409);
    await ok('leads', { action: 'quote', id, amount: 10500, validUntil: inDays(14), note: 'Kayak for 45' });
    expect(queryAll(db(), 'crm_quotes')[0]).toMatchObject({ subtotal: 10000, taxAmount: 500, total: 10500, status: 'Sent' });
    await ok('leads', { action: 'won', id });
    await ok('leads', { action: 'book', id, date: inDays(30), value: 10500 });
    expect((await send('leads', { action: 'book', id, date: inDays(30), value: 10500 })).status).toBe(409);
    expect((await load()).bookings).toHaveLength(1);
  });
  it('needs a reason to be lost', async () => {
    const id = await ok('leads', lead);
    expect((await send('leads', { action: 'lost', id })).status).toBe(400);
    await ok('leads', { action: 'lost', id, reason: 'Chose another date' });
    expect(queryById(db(), 'crm_leads', id)?.status).toBe('Closed Lost');
  });
});

describe('requests, media and partners', () => {
  it('moves a request through versions and feedback', async () => {
    const id = await ok('requests', { action: 'create', type: 'Design', title: 'Poster', requiredDate: inDays(5), brief: 'A3 poster' });
    expect((await send('requests', { action: 'version', id, files: png })).status).toBe(409);
    await ok('requests', { action: 'accept', id, assignedTo: 'staff1' });
    expect((await send('requests', { action: 'finish', id })).status).toBe(409);
    await ok('requests', { action: 'version', id, files: png, hours: 3 });
    await ok('requests', { action: 'feedback', id, feedback: 'Bigger logo' });
    await ok('requests', { action: 'version', id, files: png, hours: 1 });
    await ok('requests', { action: 'finish', id });
    expect((await load()).requests[0]).toMatchObject({ status: 'Completed', version: 2, hours: 4 });
  });

  it('stops an asset whose rights ended until they are renewed', async () => {
    line('Digital ads', 50000);
    const used = await approvedCampaign();
    staff();
    const id = await ok('media', { action: 'create', name: 'Kayak', kind: 'Photo', rights: 'Licensed', expiry: inDays(-1), files: png });
    manager();
    await ok('media', { action: 'approve', id });
    expect(mediaStage((await load()).media[0], today)).toBe('Expired');
    expect((await send('media', { action: 'use', id, campaignId: used })).status).toBe(409);
    await ok('media', { action: 'renew', id, expiry: inDays(200), proof: 'Licence 44' });
    await ok('media', { action: 'use', id, campaignId: used });
    await ok('media', { action: 'archive', id });
  });

  it('books and rates only an approved partner, with the #ad answer for influencers', async () => {
    const id = await ok('partners', { action: 'create', name: 'Reel Studio', category: 'Influencer', services: 'Reels', contactPerson: 'Sara' });
    expect((await send('partners', { action: 'job', id, work: 'Reel', date: today })).status).toBe(409);
    manager();
    await ok('partners', { action: 'approve', id });
    await ok('partners', { action: 'job', id, work: 'Reel', date: today, cost: 900 });
    expect((await send('partners', { action: 'rate', id, jobId: 'JOB-0001', rating: 4 })).status).toBe(400);
    const [job] = (await load()).jobs;
    await ok('partners', { action: 'rate', id, jobId: job.id, rating: 4, disclosure: 'Yes', bookings: 6 });
  });
});

describe('money', () => {
  it('moves an expense from reserved to committed to spent through Finance', async () => {
    line('Digital ads', 50000);
    const campaignId = await approvedCampaign();
    staff();
    const expense: Body = { action: 'create', campaignId, category: 'Digital ads', vendor: 'Ad Co', amount: 8000, date: today, files: png };
    expect((await send('spend', { ...expense, files: '' })).status).toBe(400);
    const id = await ok('spend', expense);
    manager();
    await ok('spend', { action: 'approve', id });
    const digital = async () => (await load()).lines[0];
    // The campaign's own reserve pays it: 20,000 stays set aside in all.
    expect(await digital()).toMatchObject({ reserved: 20000, free: 30000 });
    await ok('spend', { action: 'lpo', id });
    const [purchase] = queryAll(db(), 'purchase_requests');
    expect(purchase.status).toBe('Pending Manager Approval');
    expect((await send('spend', { action: 'invoice', id, invoiceNo: '7', date: today, files: png })).status).toBe(409);
    db().run("UPDATE purchase_requests SET status = 'Ordered'");
    expect(await digital()).toMatchObject({ reserved: 12000, committed: 8000, free: 30000 });
    await ok('spend', { action: 'invoice', id, invoiceNo: '7', date: today, files: png });
    db().run("INSERT INTO supplier_invoices VALUES ('i', ?, 'Paid', 8000)", ['FINANCE-PURCHASE:' + purchase.id]);
    expect(await digital()).toMatchObject({ reserved: 12000, committed: 0, spent: 8000, free: 30000 });
  });

  it('moves free money between lines, and takes new money only from a Finance budget', async () => {
    line('Digital ads', 10000);
    const move: Body = { action: 'create', from: 'Digital ads', to: 'Print', amount: 4000, reason: 'Brochures' };
    expect((await send('transfers', { ...move, amount: 11000 })).status).toBe(409);
    const id = await ok('transfers', move);
    manager();
    await ok('transfers', { action: 'approve', id });
    const { lines } = await load();
    expect(lines.map((l: Body) => l.approved)).toEqual([6000, 0, 0, 0, 4000]);
    expect((await send('transfers', { ...move, from: 'Finance budget' })).status).toBe(409);
  });
});

describe('reports, settings and notes', () => {
  it('runs a standing report and keeps settings to the manager', async () => {
    await ok('reports', { action: 'run', id: 'Campaign results' });
    expect((await send('reports', { action: 'schedule', id: 'Campaign results', schedule: 'Weekly' })).status).toBe(403);
    expect((await send('reports', { action: 'delete', id: 'Campaign results' })).status).toBe(403);
    await ok('reports', { action: 'figure', figure: 'Google rating', month: today.slice(0, 7), value: 4.6 });
    expect((await send('reports', { action: 'figure', figure: 'Google rating', month: today.slice(0, 7), value: 9 })).status).toBe(400);
    const save = { action: 'save', primaryColour: '#005172', hashtags: '#fac', financeAbove: 30000, postsNeedApproval: false };
    expect((await send('settings', save)).status).toBe(403);
    manager();
    await ok('settings', save);
    expect((await load()).settings).toMatchObject({ financeAbove: 30000, postsNeedApproval: false });
  });
  it('comments and attaches only on a real record, and serves the file back', async () => {
    line('Digital ads', 50000);
    const id = await ok('campaigns', campaign());
    expect((await send('notes', { action: 'comment', recordId: 'nope', text: 'x' })).status).toBe(404);
    await ok('notes', { action: 'comment', recordId: id, text: 'Good' });
    expect((await send('notes', { action: 'attach', recordId: id, files: JSON.stringify([{ name: 'a.png', data: 'data:;base64,AAAA' }]) })).status).toBe(415);
    await ok('notes', { action: 'attach', recordId: id, files: png });
    const { files, comments } = await load();
    expect(comments).toHaveLength(1);
    const response = await GET(new NextRequest(`http://localhost/api/marketing?file=${files[0].id}&show`));
    expect(response.headers.get('content-type')).toBe('image/png');
  });
});

describe('rules', () => {
  it('reads bookings by last, first and split touch', () => {
    const list = [{ channel: 'Google', firstChannel: 'Instagram', count: 4 }];
    expect(bookingsByChannel(list, 'last touch')).toEqual([['Google', 4]]);
    expect(bookingsByChannel(list, 'first touch')).toEqual([['Instagram', 4]]);
    expect(Object.fromEntries(bookingsByChannel(list, 'split'))).toEqual({ Google: 2, Instagram: 2 });
  });
  it('reads contact lists and rules', () => {
    expect(parseContacts('email,name\nA@x.ae, Amal, +971501112222, ar')).toEqual({ contacts: [{ email: 'a@x.ae', name: 'Amal', phone: '+971501112222', language: 'AR' }], bad: [] });
    expect(parseRules('type = School\nadded in the last 12 months').tests).toHaveLength(2);
    expect(lineMoney([], [], [], year, today).every(l => l.free === 0)).toBe(true);
  });
});
