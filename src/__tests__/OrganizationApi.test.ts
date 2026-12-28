import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  // A new, empty database: the numbers below do not depend on anybody's data.
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  const dir = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-org-'));
  process.env.ERP_DATA_DIR = dir;
  return { username: 'omar', bell: [] as { user: string; title: string; message: string }[] };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  omar: { name: 'Omar Main', role: 'Manager', dept: 'Management' }, gina: { name: 'Gina General', role: 'Manager', dept: 'Management' }, fin: { name: 'Fin Manager', role: 'Manager', dept: 'Finance' }, fay: { name: 'Fay Money', role: 'Manager', dept: 'Finance' },
  mark: { name: 'Mark Media', role: 'Manager', dept: 'Marketing' }, mia: { name: 'Mia Poster', role: 'Employee', dept: 'Marketing' }, ian: { name: 'Ian Tech', role: 'Manager', dept: 'IT' }, emp: { name: 'Emma Staff', role: 'Employee', dept: 'IT' },
  hal: { name: 'Hala People', role: 'Manager', dept: 'HR' }, dan: { name: 'Dan Desk', role: 'Employee', dept: 'Administration' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', async load => ({ ...await load<object>(), bumpDataStamp: vi.fn() }));
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', ...PEOPLE[username] }) }));
vi.mock('@/lib/user-store', async load => ({ ...await load<object>(), getUsers: async () => Object.entries(PEOPLE).map(([username, user]) => ({ username, status: 'Active', ...user })), getUserByUsername: async (username: string) => PEOPLE[username] ? { username, status: 'Active', ...PEOPLE[username] } : null }));
vi.mock('@/lib/notification-store', async load => ({ ...await load<object>(), addNotification: async (item: { user: string; title?: string; message: string }) => { state.bell.push({ title: '', ...item }); } }));

import { GET } from '@/app/api/org/pages/route';
import { POST } from '@/app/api/org/[area]/route';
import { POST as REASSIGN } from '@/app/api/org/reassign/route';
import { POST as LEAVE } from '@/app/api/org/leave/route';
import { DELETE as END, PATCH as ACCEPT, POST as DELEGATE } from '@/app/api/approvals/delegations/route';
import { GET as INBOX } from '@/app/api/approvals/inbox/route';
import { POST as OLD_REQUEST } from '@/app/api/sync/requests/route';
import { getDb, queryAll, queryById } from '@/lib/db';
import { runLedger, runOrgDaily } from '@/lib/org-jobs';
import { forgetWaiting } from '@/lib/org-ledger';
import { lpoStop, orgRecords, requestRows, saveOrgRequest } from '@/lib/org-records';
import { addWorkDays, workPolicy } from '@/lib/services-server';

type Body = Record<string, unknown>;
type Rec = Record<string, unknown>;
let db: Database;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const year = today.slice(0, 4);
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
const png = JSON.stringify([{ name: 'a.png', data: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a0000', 'hex').toString('base64') }]);
const request = (method: string, url: string, body?: Body) => new NextRequest('http://localhost' + url, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
const answer = async (response: Response) => ({ status: response.status, body: await response.json() as Body });
const send = async (who: string, area: string, body: Body) => { state.username = who; return answer(await POST(request('POST', '/api/org/' + area, { operationId: randomUUID(), ...body }), { params: Promise.resolve({ area }) })); };
async function ok(who: string, area: string, body: Body): Promise<string> {
  const result = await send(who, area, body);
  expect(result.body, `${who} ${area} ${body.action}`).toMatchObject({ ok: true });
  return String(result.body.id);
}
async function refused(who: string, area: string, body: Body, status: number, words: RegExp) {
  const result = await send(who, area, body);
  expect([result.status, String(result.body.error)]).toEqual([status, expect.stringMatching(words)]);
}
async function page(who: string, name: string, more = ''): Promise<Rec & { http: number }> { state.username = who; const r = await GET(request('GET', `/api/org/pages?page=${name}${more}`)); return { http: r.status, ...await r.json() }; }
const list = (value: unknown) => value as Rec[];
const inbox = async (who: string) => { state.username = who; return list((await (await INBOX(request('GET', '/api/approvals/inbox'))).json()).items); };
const req = (id: string) => requestRows(db).find(row => row.id === id)!;
const rec = (kind: string, id: string) => orgRecords(db, kind).find(row => row.id === id)!;
const budget = (id: string) => queryById(db, 'finance_budgets', id) as Rec;

const poster: Body = { name: 'Poster or banner', dept: 'Marketing', who: 'All staff', approval: 'Manager → department head', level: 5, fields: 'Size, Text, Details' };
let service = '';
const ask = (more: Body = {}): Body => ({ action: 'send', service, title: 'Banner for the trail', needed: inDays(30), details: 'Two metres wide', answers: { Size: '2 m', Text: 'Welcome' }, ...more });

beforeAll(async () => {
  db = await getDb();
  const line = (id: string, dept: string, allocated: number, spent = 0, data: Body = {}) => db.run('INSERT INTO finance_budgets (id, dept, fiscalYear, allocated, spent, remaining, status, notes, data, isDeleted) VALUES (?,?,?,?,?,?,?,?,?,0)', [id, dept, year, allocated, spent, allocated - spent, 'Active', id, JSON.stringify(data)]);
  line('MKT-A', 'Marketing', 100000, 10000);
  line('MKT-B', 'Marketing', 50000);
  line('IT-A', 'IT', 40000, 39000);
  line('EV-P', 'Events', 30000, 0, { id: 'EV-P', items: [{ id: 'I1', name: 'Stage', quantity: 1, unitPrice: 30000, totalAmount: 30000 }], status: 'Approved' });
});
afterAll(() => { vi.useRealTimers(); });

describe('service catalogue', () => {
  it('starts with the services of the old request form, once', async () => {
    const first = list((await page('omar', 'catalogue')).services);
    expect(first.length).toBeGreaterThan(20);
    expect(first.every(s => s.live && s.level === null)).toBe(true);
    expect(first.find(s => s.name === 'Leave Request')).toMatchObject({ link: '/hr/leave', approval: 'None' });
    expect(new Set(first.map(s => `${s.dept}|${s.name}`)).size).toBe(first.length);
    expect(list((await page('omar', 'catalogue')).services)).toHaveLength(first.length);
  });
  it('goes Draft, department head, Strategy, Live', async () => {
    await refused('emp', 'services', { action: 'send', ...poster }, 403, /Only Marketing/);
    service = await ok('mia', 'services', { action: 'send', ...poster });
    expect(rec('service', service)).toMatchObject({ status: 'Under review', waitingFor: 'Department head', live: false });
    await refused('emp', 'requests', ask(), 409, /not open/);
    await refused('mia', 'services', { action: 'approve', id: service }, 403, /own/i);
    await refused('ian', 'services', { action: 'approve', id: service }, 403, /department head/);
    await ok('mark', 'services', { action: 'approve', id: service });
    expect(rec('service', service)).toMatchObject({ waitingFor: 'Strategy' }); // no Strategy manager: the General Manager
    await ok('omar', 'services', { action: 'approve', id: service });
    expect(rec('service', service)).toMatchObject({ status: 'Live', live: true, waitingFor: '', level: 5 });
    await refused('mark', 'services', { action: 'send', ...poster }, 409, /already has/);
  });
  it('keeps the old service level until Strategy agrees', async () => {
    await refused('mia', 'services', { action: 'level', id: service, level: 3 }, 403, /department head/);
    await ok('mark', 'services', { action: 'level', id: service, level: 3, reason: 'Faster printer' });
    expect(rec('service', service)).toMatchObject({ level: 5, newLevel: 3, waitingFor: 'Strategy', live: true });
    await refused('omar', 'services', { action: 'reject', id: service }, 400, /reason/i);
    await ok('omar', 'services', { action: 'reject', id: service, reason: 'Not enough people' });
    expect(rec('service', service)).toMatchObject({ level: 5, waitingFor: '', live: true });
    expect(rec('service', service).newLevel).toBeUndefined();
  });
});

describe('requests', () => {
  let id = '';
  it('takes the manager, then the department head, and gives a due date', async () => {
    const key = randomUUID();
    id = await ok('emp', 'requests', ask({ operationId: key, files: png }));
    expect((await send('emp', 'requests', ask({ operationId: key, files: png }))).status).toBeLessThan(500);
    expect(requestRows(db).filter(r => r.title === 'Banner for the trail')).toHaveLength(1);
    expect(req(id)).toMatchObject({ waitingFor: 'Manager', status: 'Submitted', targetDept: 'marketing', dueDate: addWorkDays(today, 5, workPolicy(db)) });
    expect((await inbox('ian')).find(item => item.id === id)).toMatchObject({ module: 'Organization', kind: 'Request', decide: { url: '/api/org/requests' } });
    expect((await inbox('emp')).some(item => item.id === id)).toBe(false);
    await refused('emp', 'requests', { action: 'approve', id }, 403, /own/i);
    await refused('mark', 'requests', { action: 'approve', id }, 403, /waits for/);
    await ok('ian', 'requests', { action: 'approve', id });
    expect(req(id)).toMatchObject({ waitingFor: 'Department head' });
    await ok('mark', 'requests', { action: 'approve', id });
    expect(req(id)).toMatchObject({ waitingFor: '', status: 'Approved' });
    expect(state.bell.some(item => item.user === 'mia' && item.title.startsWith('New request'))).toBe(true);
  });
  it('is seen by the two departments only', async () => {
    const sees = async (who: string) => list((await page(who, 'requests')).requests).some(r => r.id === id);
    expect([await sees('emp'), await sees('ian'), await sees('mia'), await sees('omar'), await sees('dan')]).toEqual([true, true, true, true, false]);
    const file = list((await page('emp', 'requests')).files).find(f => f.recordId === id)!;
    state.username = 'dan';
    expect((await GET(request('GET', `/api/org/pages?file=${file.id}`))).status).toBe(403);
    state.username = 'mia';
    expect((await GET(request('GET', `/api/org/pages?file=${file.id}`))).status).toBe(200);
    await refused('dan', 'notes', { action: 'comment', area: 'requests', id, text: 'Hello' }, 403, /cannot write/);
  });
  it('is assigned, asks, stops the clock, is done and rated', async () => {
    await refused('mia', 'requests', { action: 'done', id }, 403, /person doing/);
    await refused('mark', 'requests', { action: 'assign', id, person: 'dan' }, 400, /not in Marketing/);
    await ok('mark', 'requests', { action: 'assign', id, person: 'mia' });
    await ok('mia', 'requests', { action: 'ask', id, reason: 'Which logo?' });
    expect(req(id).status).toBe('On Hold');
    const due = String(req(id).dueDate);
    const from = new Date(Date.now() - 7 * 86400000).toISOString();
    saveOrgRequest(db, id, { waits: [{ ...(req(id).waits as Rec[])[0], from }] });
    await refused('dan', 'requests', { action: 'answer', id, reason: 'New one' }, 403, /asked/);
    await ok('emp', 'requests', { action: 'answer', id, reason: 'The new one' });
    expect(String(req(id).dueDate) > due).toBe(true);
    await refused('emp', 'requests', { action: 'rate', id, rating: 5 }, 409, /after it is done/);
    await ok('mia', 'requests', { action: 'done', id, reason: 'At reception' });
    await refused('mark', 'requests', { action: 'rate', id, rating: 5 }, 403, /asked/);
    await ok('emp', 'requests', { action: 'rate', id, rating: 4 });
    const face = list((await page('mark', 'catalogue')).services).find(s => s.id === service);
    expect(face).toMatchObject({ asked: 1, done: 1, met: 1, rating: 4 });
  });
  it('comes back for correction and starts its approvals again', async () => {
    const back = await ok('emp', 'requests', ask({ title: 'Second banner' }));
    await refused('ian', 'requests', { action: 'return', id: back }, 400, /reason/i);
    await ok('ian', 'requests', { action: 'return', id: back, reason: 'Add the size' });
    expect(req(back).status).toBe('Returned for Correction');
    await ok('emp', 'requests', ask({ id: back, title: 'Second banner, 3 m' }));
    expect(req(back)).toMatchObject({ status: 'Submitted', waitingFor: 'Manager', title: 'Second banner, 3 m' });
    await ok('emp', 'requests', { action: 'withdraw', id: back, reason: 'Not needed' });
    await refused('ian', 'requests', { action: 'approve', id: back }, 409, /not waiting/);
  });
  it('skips a step for somebody who said yes already, and never lets a manager approve their own', async () => {
    const own = await ok('mark', 'requests', ask({ title: 'By the head' }));
    expect(req(own).waitingFor).toBe('Manager');
    await refused('mark', 'requests', { action: 'approve', id: own }, 403, /own/i);
    await ok('omar', 'requests', { action: 'approve', id: own });
    expect(req(own)).toMatchObject({ waitingFor: '', status: 'Approved' });
  });
  it('keeps the old request route away from these requests', async () => {
    state.username = 'emp';
    const result = await answer(await OLD_REQUEST(request('POST', '/api/sync/requests', { ...req(id), status: 'Approved' })));
    expect(result.status).toBe(409);
  });
  it('keeps the priority, the people to inform and the link', async () => {
    await refused('emp', 'requests', ask({ title: 'Sign at the gate', priority: 'Now' }), 400, /priority/);
    await refused('emp', 'requests', ask({ title: 'Sign at the gate', priority: 'Urgent' }), 400, /urgent/i);
    await refused('emp', 'requests', ask({ title: 'Sign at the gate', watchers: ['nobody'] }), 400, /keep informed/);
    await refused('emp', 'requests', ask({ title: 'Sign at the gate', link: 'request:RQ-9999' }), 400, /link/);
    state.bell.length = 0;
    const made = await ok('emp', 'requests', ask({ title: 'Sign at the gate', priority: 'Urgent', urgentReason: 'Opening tomorrow', watchers: ['dan', 'emp'], link: `request:${id}` }));
    expect(req(made)).toMatchObject({ priority: 'Urgent', urgentReason: 'Opening tomorrow', watchers: ['dan'], link: { id: `request:${id}`, label: expect.stringContaining('Banner for the trail') } });
    expect(state.bell.filter(item => item.user === 'dan')).toHaveLength(1);
    expect(list((await page('dan', 'requests')).requests).some(r => r.id === made)).toBe(true);
    await ok('dan', 'notes', { action: 'comment', area: 'requests', id: made, text: 'I can bring it' });
    await refused('dan', 'requests', { action: 'withdraw', id: made, reason: 'x' }, 403, /asked/);
    // The older buttons send no priority: what was chosen stays, and nobody is told twice.
    await ok('emp', 'requests', ask({ id: made, title: 'Sign at the main gate' }));
    expect(req(made)).toMatchObject({ priority: 'Urgent', watchers: ['dan'], link: { id: `request:${id}` } });
    expect(state.bell.filter(item => item.user === 'dan' && /informed/.test(item.title))).toHaveLength(1);
    await ok('emp', 'requests', ask({ id: made, title: 'Sign at the main gate', priority: 'Low', watchers: [], link: '' }));
    expect(req(made)).toMatchObject({ priority: 'Low', urgentReason: '', watchers: [], link: null });
    expect(list((await page('dan', 'requests')).requests).some(r => r.id === made)).toBe(false);
    await ok('emp', 'requests', { action: 'withdraw', id: made, reason: 'Done' });
  });
  it('asks before the same request goes out twice', async () => {
    const first = await ok('emp', 'requests', ask({ title: 'Flag for the office' }));
    await refused('emp', 'requests', ask({ title: 'flag for the office!' }), 409, /different request/);
    const draft = await ok('emp', 'requests', ask({ action: 'save', title: 'Flag for the office' }));
    const second = await ok('emp', 'requests', ask({ id: draft, title: 'Flag for the office', same: true }));
    await ok('dan', 'requests', ask({ title: 'Flag for the office' }));
    await ok('emp', 'requests', ask({ id: first, title: 'Flag for the office', details: 'Changed after sending' }));
    for (const one of [first, second]) await ok('emp', 'requests', { action: 'withdraw', id: one, reason: 'Test' });
  });
  it('wants an answer to every question marked as a must', async () => {
    const vehicle = list((await page('emp', 'requests')).services).find(s => s.name === 'Vehicle Request')!.id;
    const car = (answers: Body, more: Body = {}) => ask({ service: vehicle, title: 'Car to the wadi', answers, ...more });
    await refused('emp', 'requests', car({}), 400, /marked/);
    const draft = await ok('emp', 'requests', car({}, { action: 'save' }));
    const full = { 'Trip date': inDays(3), 'Start time': '08:00', Destination: 'Wadi', Passengers: '4' };
    await ok('emp', 'requests', car({ ...full, Extra: 'no' }, { id: draft }));
    expect(req(draft).answers).toMatchObject(full);
    expect(req(draft).answers).not.toHaveProperty('Extra');
    await ok('emp', 'requests', { action: 'withdraw', id: draft, reason: 'Test' });
    // The department writes its own questions: the starter ones stop.
    state.username = 'omar';
    await ok('omar', 'services', { action: 'save', id: vehicle, name: 'Vehicle Request', dept: 'Administration', who: 'All staff', approval: 'Manager → department head', fields: 'Details' });
    const plain = await ok('emp', 'requests', car({}));
    expect(req(plain).answers).toEqual({});
    await ok('emp', 'requests', { action: 'withdraw', id: plain, reason: 'Test' });
  });
  it('names who approves, and links only what the person may see', async () => {
    const shown = await page('emp', 'requests') as unknown as Rec & { approvers: { manager: Rec[]; heads: Record<string, Rec[]> }; links: Rec[] };
    expect(shown.approvers.manager.map(p => p.name)).toEqual(['Ian Tech']);
    expect(shown.approvers.heads.Marketing.map(p => p.name)).toEqual(['Mark Media']);
    expect(shown.links.some(l => l.id === `request:${id}`)).toBe(true);
    const other = await page('dan', 'requests') as unknown as Rec & { links: Rec[] };
    expect(other.links.some(l => l.id === `request:${id}`)).toBe(false);
  });
  it('deletes only the own draft', async () => {
    const draft = await ok('emp', 'requests', ask({ action: 'save', title: 'Later' }));
    expect(list((await page('omar', 'requests')).requests).some(r => r.id === draft)).toBe(false);
    await refused('mia', 'requests', { action: 'delete', id: draft }, 403, /wrote/);
    await refused('emp', 'requests', { action: 'delete', id }, 409, /draft/);
    await ok('emp', 'requests', { action: 'delete', id: draft });
  });
});

describe('budget transfers', () => {
  const move = (fromLine: string, toLine: string, amount: number, more: Body = {}): Body => ({ action: 'send', fromLine, toLine, amount, reason: 'Printing', ...more });
  it('needs Finance only inside a department and under the limit', async () => {
    await refused('mia', 'transfers', move('MKT-A', 'MKT-B', 5000), 403, /manager/);
    await refused('ian', 'transfers', move('MKT-A', 'MKT-B', 5000), 403, /own department/);
    await refused('mark', 'transfers', move('MKT-A', 'MKT-B', 95000), 409, /Only AED 90,000 is free/);
    const id = await ok('mark', 'transfers', move('MKT-A', 'MKT-B', 5000));
    expect(rec('transfer', id)).toMatchObject({ chain: ['Finance'], waitingFor: 'Finance' });
    await refused('omar', 'transfers', { action: 'approve', id }, 403, /Finance/);
    await ok('fin', 'transfers', { action: 'approve', id });
    expect(rec('transfer', id)).toMatchObject({ status: 'Applied', waitingFor: '' });
    expect([budget('MKT-A').allocated, budget('MKT-A').remaining, budget('MKT-B').allocated]).toEqual([95000, 85000, 55000]);
    expect(queryAll(db, 'finance_budget_history').filter(row => row.requestId === id).map(row => row.amount).sort()).toEqual([-5000, 5000]);
    await refused('fin', 'transfers', { action: 'approve', id }, 409, /not waiting/);
  });
  it('needs a second person between departments, and a plan gets an item', async () => {
    const id = await ok('fin', 'transfers', move('MKT-A', 'EV-P', 1000));
    await refused('fin', 'transfers', { action: 'approve', id }, 403, /own/i);
    await ok('fay', 'transfers', { action: 'approve', id });
    expect(rec('transfer', id)).toMatchObject({ waitingFor: 'General Manager', financeBy: 'fay' });
    expect(budget('EV-P').allocated).toBe(30000);
    await ok('omar', 'transfers', { action: 'approve', id });
    expect(budget('EV-P').allocated).toBe(31000);
    expect(JSON.parse(String(budget('EV-P').data)).items).toHaveLength(2);
    expect(budget('MKT-A').allocated).toBe(94000);
  });
  it('counts what other waiting transfers promise', async () => {
    const first = await ok('ian', 'transfers', move('IT-A', 'MKT-B', 800));
    await refused('ian', 'transfers', move('IT-A', 'MKT-B', 300), 409, /AED 200 is free/);
    await ok('ian', 'transfers', { action: 'withdraw', id: first, reason: 'Later' });
  });
  it('shows a department its own money only, and stops an LPO above the limit', async () => {
    expect(list((await page('mark', 'budget')).budgets).map(row => row.id)).toEqual(['Marketing']);
    expect(list((await page('mark', 'budget')).lines).find(row => row.id === 'IT-A')?.available).toBeUndefined();
    expect((await page('mia', 'budget')).http).toBe(403);
    expect(list((await page('fin', 'budget')).budgets).length).toBeGreaterThan(2);
    expect(lpoStop(db, 'IT', 500, today)).toBe('');
    expect(lpoStop(db, 'IT', 2000, today)).toMatch(/General Manager/);
    expect(lpoStop(db, 'Training', 2000, today)).toBe('');
  });
  it('lets only the General Manager change the rules', async () => {
    await refused('fin', 'settings', { action: 'save', transferLimit: 1 }, 403, /General Manager/);
    await refused('omar', 'settings', { action: 'save', warnAt: 100 }, 400, /before the stop/);
    await ok('omar', 'settings', { action: 'save', transferLimit: 1000 });
    const id = await ok('mark', 'transfers', move('MKT-A', 'MKT-B', 5000));
    expect(rec('transfer', id).chain).toEqual(['Finance', 'General Manager']);
    await ok('mark', 'transfers', { action: 'withdraw', id, reason: 'Test' });
  });
});

describe('out of office', () => {
  const delegate = async (who: string, body: Body) => { state.username = who; return answer(await DELEGATE(request('POST', '/api/approvals/delegations', { startDate: today, endDate: inDays(3), ...body }))); };
  const accept = async (who: string, id: unknown) => { state.username = who; return answer(await ACCEPT(request('PATCH', '/api/approvals/delegations', { id, action: 'accept' }))); };
  const end = async (who: string, id: unknown) => { state.username = who; return (await END(request('DELETE', `/api/approvals/delegations?id=${id}`))).status; };
  it('starts when the delegate accepts, and covers only what it says', async () => {
    const id = await ok('mark', 'transfers', { action: 'send', fromLine: 'MKT-A', toLine: 'IT-A', amount: 3000, reason: 'Shared screen' });
    // Both Finance managers are away: the delegate's limit decides.
    const made = await delegate('fin', { delegate: 'dan', covers: 'Money items up to a limit', limit: 1000 });
    const other = await delegate('fay', { delegate: 'dan', covers: 'Money items up to a limit', limit: 1000 });
    const dlg = (made.body.delegation as Rec).id;
    const dlg2 = (other.body.delegation as Rec).id;
    expect((await inbox('dan')).some(item => item.id === id)).toBe(false);
    expect((await accept('emp', dlg)).status).toBe(409);
    expect((await accept('dan', dlg)).status).toBe(200);
    expect((await accept('dan', dlg2)).status).toBe(200);
    expect((await inbox('dan')).some(item => item.id === id)).toBe(false);
    await refused('dan', 'transfers', { action: 'approve', id }, 403, /Finance/);
    forgetWaiting();
    expect(list((await page('omar', 'approvals')).raised).find(item => item.id === id)).toMatchObject({ raised: { why: 'limit' } });
    // A higher limit takes the place of the first period.
    const wider = await delegate('fin', { delegate: 'dan', covers: 'Money items up to a limit', limit: 5000, replaces: dlg });
    expect(wider.status).toBe(200);
    await accept('dan', (wider.body.delegation as Rec).id);
    expect((await inbox('dan')).find(item => item.id === id)).toMatchObject({ holder: 'fin', onBehalfOf: 'Fin Manager' });
    await runLedger();
    await ok('dan', 'transfers', { action: 'approve', id });
    expect(rec('transfer', id)).toMatchObject({ waitingFor: 'General Manager', financeBy: 'dan' });
    forgetWaiting();
    expect(list((await page('fin', 'delegations')).handled).some(row => row.refId === id && row.decidedBy === 'dan')).toBe(true);
    await ok('gina', 'transfers', { action: 'reject', id, reason: 'Not this year' });
    expect(await end('emp', (wider.body.delegation as Rec).id)).toBeGreaterThanOrEqual(400);
    expect(await end('fin', (wider.body.delegation as Rec).id)).toBe(200);
    expect(await end('dan', dlg2)).toBe(200);
  });
  it('lets HR name a delegate for somebody else, and staff only for themselves', async () => {
    expect((await delegate('hal', { delegator: 'ian', delegate: 'mark', covers: 'All approvals' })).body.delegation).toMatchObject({ delegator: 'ian', createdBy: 'hal' });
    const other = await delegate('mark', { delegator: 'hal', delegate: 'dan' });
    expect(other.status === 403 || (other.body.delegation as Rec)?.delegator === 'mark').toBe(true);
    if (other.status === 200) await end('mark', (other.body.delegation as Rec).id);
    const ian = list((await page('hal', 'delegations')).delegations).find(d => d.delegator === 'ian')!;
    expect(ian.status).toBe('Waiting acceptance');
    expect(list((await page('emp', 'delegations')).delegations)).toHaveLength(0);
    await end('hal', ian.id);
  });
  it('shows a sender who stands in for the manager, and that the manager is away', async () => {
    const manager = async () => (await page('emp', 'requests') as unknown as Rec & { approvers: { manager: Rec[] } }).approvers.manager[0];
    db.run("INSERT INTO leave_requests (id, empId, empName, type, status, dept) VALUES ('LV-A1','E-IAN','Ian Tech','Sick Leave','Approved','IT')");
    db.run("UPDATE leave_requests SET \"from\" = ?, \"to\" = ?, days = 3 WHERE id = 'LV-A1'", [today, inDays(2)]);
    expect(await manager()).toEqual({ name: 'Ian Tech', until: inDays(2) });
    const made = (await delegate('ian', { delegate: 'mark', covers: 'All approvals' })).body.delegation as Rec;
    expect(await manager()).toEqual({ name: 'Ian Tech', until: inDays(2) });
    await accept('mark', made.id);
    expect(await manager()).toEqual({ name: 'Ian Tech', standIn: 'Mark Media', until: inDays(3) });
    await end('ian', made.id);
    db.run("DELETE FROM leave_requests WHERE id = 'LV-A1'");
    expect(await manager()).toEqual({ name: 'Ian Tech' });
  });
});

describe('approvals', () => {
  const give = async (who: string, body: Body) => { state.username = who; return answer(await REASSIGN(request('POST', '/api/org/reassign', body))); };
  it('gives one item to a colleague and nothing else', async () => {
    const id = await ok('emp', 'requests', ask({ title: 'Give this one' }));
    const other = await ok('emp', 'requests', ask({ title: 'Not this one' }));
    const key = `Organization|Request|${id}`;
    expect((await give('mark', { key, to: 'dan', reason: 'x' })).status).toBe(403);
    expect((await give('ian', { key, to: 'emp', reason: 'x' })).body.error).toMatch(/asked/);
    expect((await give('ian', { key, to: 'dan', reason: '' })).status).toBe(400);
    expect((await give('ian', { key, to: 'dan', reason: 'I am in a meeting' })).status).toBe(200);
    expect((await inbox('dan')).map(item => item.id)).toEqual([id]);
    expect((await give('dan', { key, to: 'mia', reason: 'x' })).status).toBe(403);
    await refused('dan', 'requests', { action: 'approve', id: other }, 403, /Manager|manager/);
    await ok('dan', 'requests', { action: 'approve', id });
    expect(req(id)).toMatchObject({ waitingFor: 'Department head' });
    expect(await inbox('dan')).toHaveLength(0);
  });
  it('moves an old item up to the General Manager, who may see it but not sign it', async () => {
    const id = await ok('emp', 'requests', ask({ title: 'Forgotten' }));
    saveOrgRequest(db, id, { waitingSince: new Date(Date.now() - 20 * 86400000).toISOString() });
    forgetWaiting();
    const seen = await page('omar', 'approvals');
    expect(list(seen.raised).find(item => item.id === id)).toMatchObject({ raised: { why: 'late', to: 'omar' }, holders: ['ian'] });
    expect(list((await page('emp', 'approvals')).others).some(item => item.id === id)).toBe(true);
    expect(list((await page('dan', 'approvals')).others).some(item => item.id === id)).toBe(false);
  });
  it('writes one ledger line for each step, with who and how long', async () => {
    const id = await ok('emp', 'requests', ask({ title: 'Ledger' }));
    await runLedger();
    expect(await runLedger()).toBe(0);
    await ok('ian', 'requests', { action: 'approve', id });
    await runLedger();
    const lines = orgRecords(db, 'waiting').filter(row => row.refId === id);
    expect(lines).toHaveLength(2);
    expect(lines.find(row => row.endedAt)).toMatchObject({ result: 'Approved', decidedBy: 'ian', days: 0 });
    expect(list((await page('ian', 'approvals')).decided).some(row => row.refId === id)).toBe(true);
    expect(list((await page('dan', 'approvals')).decided).some(row => row.refId === id)).toBe(false);
  });
  it('decides leave by the rules of HR', async () => {
    db.run("INSERT INTO employees (id, name, dept, status, email) VALUES ('E-EMP','Emma Staff','IT','Active','emma@x.test'), ('E-HAL','Hala People','HR','Active','hala@x.test')");
    db.run("INSERT INTO leave_requests (id, empId, empName, type, status, dept) VALUES ('LV-T1','E-EMP','Emma Staff','Annual Leave','Pending','IT')");
    db.run("UPDATE leave_requests SET \"from\" = ?, \"to\" = ?, days = 3 WHERE id = 'LV-T1'", [`${Number(year) + 1}-02-10`, `${Number(year) + 1}-02-12`]);
    db.run('INSERT INTO leave_balances (id, empId, year, annual) VALUES (?,?,?,?)', ['LB-T1', 'E-EMP', String(Number(year) + 1), JSON.stringify({ total: 30, used: 0, pending: 3 })]);
    const decide = async (who: string, body: Body) => { state.username = who; return answer(await LEAVE(request('POST', '/api/org/leave', { id: 'LV-T1', ...body }))); };
    expect((await decide('dan', { action: 'approve' })).status).toBe(403);
    expect((await decide('mark', { action: 'approve' })).status).toBe(403);
    expect((await decide('hal', { action: 'reject' })).status).toBe(400);
    const first = await decide('hal', { action: 'approve' });
    expect([first.status, first.body.status, first.body.error]).toEqual([200, 'Manager Approved', undefined]);
    expect((await decide('hal', { action: 'approve' })).body.status).toBe('Approved');
  });
  it('sends leave in the peak season to the General Manager last', async () => {
    const next = String(Number(year) + 1);
    db.run("INSERT INTO leave_requests (id, empId, empName, type, status, dept, submittedDate) VALUES ('LV-P1','E-EMP','Emma Staff','Annual Leave','Pending','IT',?)", [today]);
    db.run("UPDATE leave_requests SET \"from\" = ?, \"to\" = ?, days = 3 WHERE id = 'LV-P1'", [`${next}-12-14`, `${next}-12-16`]);
    const store = queryById(db, 'leave_balances', 'LB-T1') as Rec;
    const annual = typeof store.annual === 'string' ? JSON.parse(store.annual) : store.annual;
    db.run("UPDATE leave_balances SET annual = ? WHERE id = 'LB-T1'", [JSON.stringify({ ...annual, pending: annual.pending + 3 })]);
    const decide = async (who: string) => { state.username = who; return answer(await LEAVE(request('POST', '/api/org/leave', { id: 'LV-P1', action: 'approve' }))); };
    const waits = async (who: string) => (await inbox(who)).find(item => item.id === 'LV-P1');
    expect((await decide('hal')).body.status).toBe('Manager Approved');
    expect((await decide('hal')).body.status).toBe('HR Reviewed');
    const again = await decide('hal');
    expect([again.status, String(again.body.error)]).toEqual([403, expect.stringMatching(/General Manager/)]);
    expect(await waits('hal')).toBeUndefined();
    expect(await waits('omar')).toMatchObject({ status: 'Awaiting General Manager approval' });
    const done = await decide('omar');
    expect([done.body.error, done.body.status]).toEqual([undefined, 'Approved']);
    expect(JSON.stringify(queryById(db, 'leave_requests', 'LV-P1')!.gmApproval)).toContain(today);
  });
});

describe('departments and reports', () => {
  it('works the status out from the numbers, each manager their own', async () => {
    const all = list((await page('omar', 'departments')).rows);
    expect(all).toHaveLength(13);
    expect(all.find(row => row.name === 'IT')).toMatchObject({ status: 'Watch', head: 'Ian Tech' });
    expect(all.find(row => row.name === 'Training')).toMatchObject({ head: '', budgetUsed: null });
    expect(list((await page('mark', 'departments')).rows).map(row => row.name)).toEqual(['Marketing']);
    expect((await page('emp', 'departments')).http).toBe(403);
  });
  it('builds every report, limited to the reader’s department', async () => {
    const reports = list((await page('omar', 'reports')).reports);
    expect(reports).toHaveLength(14);
    for (const report of reports) {
      const table = (await page('omar', 'reports', `&run=${encodeURIComponent(String(report.id))}`)).table as { headers: string[]; rows: unknown[][] };
      expect(table.rows.every(row => row.length === table.headers.length), String(report.name)).toBe(true);
    }
    const own = (await page('mark', 'reports', '&run=std%3Abudget')).table as { rows: unknown[][] };
    expect(new Set(own.rows.map(row => row[0]))).toEqual(new Set(['Marketing']));
  });
  it('runs a scheduled report once and tells its owner', async () => {
    await refused('mark', 'reports', { action: 'save', id: 'std:budget', schedule: 'Weekly', owner: 'mark' }, 403, /General Manager/);
    await refused('omar', 'reports', { action: 'save', type: 'budget', schedule: 'Weekly' }, 400, /owner/);
    await refused('omar', 'reports', { action: 'save', type: 'budget', schedule: 'Weekly', owner: 'emp' }, 400, /manager/);
    const id = await ok('omar', 'reports', { action: 'save', type: 'budget', schedule: 'Weekly', owner: 'omar', name: 'My budget' });
    expect((await runOrgDaily(today, true)).reports).toBe(0);
    expect((await runOrgDaily(inDays(8), true)).reports).toBe(1);
    expect(state.bell.some(item => item.user === 'omar' && item.title === 'Your report is ready')).toBe(true);
    expect(list((await page('omar', 'reports')).reports).find(row => row.id === id)).toMatchObject({ lastRun: expect.stringMatching(/^\d{4}/), lastBy: 'Schedule' });
    expect(orgRecords(db, 'status').length).toBeGreaterThan(0);
  });
  it('writes one audit line and one history line for each change', async () => {
    const count = (table: string) => Number(db.exec(`SELECT COUNT(*) FROM ${table}`)[0].values[0][0]);
    const before = [count('admin_audit_logs'), count('org_audit_log')];
    await ok('omar', 'notes', { action: 'comment', area: 'departments', id: 'IT', text: 'Please check the budget' });
    expect([count('admin_audit_logs'), count('org_audit_log')]).toEqual(before.map(n => n + 1));
    expect((await send('omar', 'constructor', { action: 'x' })).status).toBe(404);
  });
});
