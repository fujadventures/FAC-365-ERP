import { beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { Database } from 'sql.js';
import { NextRequest } from 'next/server';

const state = vi.hoisted(() => {
  const { mkdtempSync } = process.getBuiltinModule('node:fs');
  process.env.ERP_DATA_DIR = mkdtempSync(process.getBuiltinModule('node:path').join(process.env.ERP_DATA_DIR!, 'erp-test-data-office-'));
  return { username: 'sec', bell: [] as { user: string; title: string; link?: string; dedupeKey?: string }[] };
});
const PEOPLE: Record<string, { name: string; role: string; dept: string }> = {
  gm: { name: 'Gina General', role: 'Manager', dept: 'Management' }, boss: { name: 'Adel Boss', role: 'Manager', dept: 'Administration' }, sec: { name: 'Sara Secretary', role: 'Employee', dept: 'Administration' },
  mark: { name: 'Mark Media', role: 'Manager', dept: 'Marketing' }, mia: { name: 'Mia Poster', role: 'Employee', dept: 'Marketing' }, ian: { name: 'Ian Tech', role: 'Employee', dept: 'IT' },
};
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => { const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } }); return { authenticate, authenticateCsrf: authenticate }; });
vi.mock('@/app/api/sync/store', async load => ({ ...await load<object>(), bumpDataStamp: vi.fn() }));
vi.mock('@/lib/user-auth', async load => ({ ...await load<object>(), listResolvedUsernames: async () => Object.keys(PEOPLE), resolveSystemUser: async (username: string) => ({ username, status: 'Active', ...PEOPLE[username] }) }));
vi.mock('@/lib/user-store', async load => ({ ...await load<object>(), getUsers: async () => Object.entries(PEOPLE).map(([username, user]) => ({ username, status: 'Active', ...user })), getUserByUsername: async (username: string) => (PEOPLE[username] ? { username, status: 'Active', ...PEOPLE[username] } : null) }));
vi.mock('@/lib/notification-store', async load => ({ ...await load<object>(), addNotification: async (item: { user: string; title: string; dedupeKey?: string }) => { if (!item.dedupeKey || !state.bell.some(b => b.dedupeKey === item.dedupeKey)) state.bell.push(item); } }));

import { GET, POST } from '@/app/api/office/route';
import { GET as DATA, POST as SAVE } from '@/app/api/data/route';
import { INITIAL_MEETINGS } from '@/data/administration';
import { adminDocumentCodec, adminMeetingCodec } from '@/lib/admin-datasets';
import { inboxFor } from '@/lib/approval-inbox';
import { getDb, queryById, upsert } from '@/lib/db';
import { runOfficeDaily } from '@/lib/office-jobs';
import { officeRecords } from '@/lib/office-store';
import type { AdminDocument, AdminMeeting } from '@/types';

type Rec = Record<string, unknown>;
let db: Database;
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Dubai' });
const inDays = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
async function send(who: string, action: string, body: Rec = {}) {
  state.username = who;
  const r = await POST(new NextRequest('http://t/api/office', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), action, ...body }) }));
  return { status: r.status, body: await r.json() as Rec };
}
const ok = async (who: string, action: string, body: Rec = {}) => { const r = await send(who, action, body); expect(r.body, `${who} ${action}`).toMatchObject({ ok: true }); return String(r.body.id); };
const no = async (who: string, action: string, body: Rec, status: number, words: RegExp) => { const r = await send(who, action, body); expect([r.status, String(r.body.error)]).toEqual([status, expect.stringMatching(words)]); };
const page = async (who: string) => { state.username = who; return await (await GET(new NextRequest('http://t/api/office'))).json() as { records: Record<string, Rec[]>; reads: Rec[]; slots: Rec[]; auto: Rec[]; office: boolean }; };
const one = (kind: Parameters<typeof officeRecords>[1], id: string) => officeRecords(db, kind).find(row => row.id === id)!;
const meeting = (id: string, over: Partial<AdminMeeting>) => adminMeetingCodec.toRow({ ...INITIAL_MEETINGS[0], id, date: inDays(3), time: '10:00', endTime: '11:00', location: 'Hall', confidential: false, participants: [], organizer: 'sec', status: 'Scheduled', ...over } as AdminMeeting);
const save = async (who: string, row: Rec) => { state.username = who; const r = await SAVE(new NextRequest('http://t/api/data', { method: 'POST', body: JSON.stringify({ table: 'admin_meetings', data: [row] }) })); return { status: r.status, body: await r.json() as Rec }; };

beforeAll(async () => { db = await getDb(); });

describe('directives', () => {
  let id = '';
  it('goes from the manager to the person and back, with a code', async () => {
    await no('mia', 'directive.add', { title: 'x', owner: 'ian', due: inDays(4) }, 403, /Only a manager/);
    await no('gm', 'directive.add', { title: 'Fix the gate', owner: 'nobody', due: inDays(4) }, 400, /who does it/);
    await no('gm', 'directive.add', { title: 'Fix the gate', owner: 'ian', due: inDays(-1) }, 400, /past/);
    id = await ok('sec', 'directive.add', { title: 'Fix the gate', owner: 'Ian Tech', due: inDays(4), asker: 'gm' });
    expect(one('directive', id)).toMatchObject({ code: `FAC-DIR-${today.slice(0, 4)}-00001`, owner: 'ian', asker: 'gm', status: 'New' });
    expect(state.bell.at(-1)).toMatchObject({ user: 'ian', link: '/approvals-inbox' });
    await no('mark', 'directive.done', { id, note: 'x' }, 403, /Only the person/);
    await ok('ian', 'directive.progress', { id, progress: 40 });
    await no('ian', 'directive.done', { id }, 400, /what was done/);
    await ok('ian', 'directive.done', { id, note: 'New lock' });
    await no('sec', 'directive.close', { id }, 403, /who gave/);
    await ok('gm', 'directive.reopen', { id, reason: 'The key is missing' });
    await ok('ian', 'directive.done', { id, note: 'Key given' });
    await ok('gm', 'directive.close', { id });
    expect(one('directive', id).status).toBe('Closed');
    expect((one('directive', id).history as Rec[])[0]).toMatchObject({ what: 'Closed', by: 'Gina General' });
  });
  it('shows it to its people only', async () => {
    expect((await page('ian')).records.directive).toHaveLength(1);
    expect((await page('mia')).records.directive).toHaveLength(0);
    expect((await page('sec')).records.directive).toHaveLength(1);
  });
  it('a replayed click changes nothing', async () => {
    const operationId = randomUUID(), body = { operationId, title: 'Twice', owner: 'ian', due: inDays(2) };
    await send('gm', 'directive.add', body); await send('gm', 'directive.add', body);
    expect(officeRecords(db, 'directive').filter(d => d.title === 'Twice')).toHaveLength(1);
  });
});

describe('circulars and decisions', () => {
  let id = '';
  it('is signed by the General Manager and read by the people it is for', async () => {
    id = await ok('sec', 'paper.save', { type: 'Circular', title: 'Working hours', body: 'From eight to three.', audience: ['Marketing'] });
    expect((await page('mia')).records.paper).toHaveLength(0);
    await ok('sec', 'paper.send', { id });
    expect((await inboxFor({ username: 'gm', ...PEOPLE.gm })).some(item => item.id === id && item.kind === 'Circular' && /^FAC-CIR-/.test(String(item.code)) && !/FAC-CIR/.test(item.title))).toBe(true);
    await no('boss', 'paper.sign', { id }, 403, /General Manager/);
    await ok('gm', 'paper.sign', { id });
    expect((await page('mia')).records.paper).toHaveLength(1);
    expect((await page('ian')).records.paper).toHaveLength(0);
    await no('ian', 'paper.read', { id }, 404, /not found/);
    await ok('mia', 'paper.read', { id }); await ok('mia', 'paper.read', { id });
    expect((await page('sec')).reads).toHaveLength(1);
    await ok('sec', 'paper.remind', { id });
    expect(state.bell.filter(b => b.title === 'Please read this').map(b => b.user)).toEqual(['mark']);
    await no('sec', 'paper.save', { id, title: 'x' }, 409, /does not change/);
  });
  it('a new one replaces the old one', async () => {
    const next = await ok('sec', 'paper.save', { type: 'Circular', title: 'Summer hours', body: 'From seven.', audience: 'All staff', replaces: id });
    await ok('sec', 'paper.send', { id: next }); await ok('gm', 'paper.sign', { id: next });
    expect(one('paper', id)).toMatchObject({ status: 'Replaced', replacedBy: next });
  });
});

describe('rooms, visitors and meetings', () => {
  it('gives a room once', async () => {
    await no('mia', 'room.save', { name: 'Hall' }, 403, /Only Administration/);
    await ok('sec', 'room.save', { name: 'Hall', seats: 12 });
    await no('sec', 'room.save', { name: 'hall' }, 409, /already/);
    const id = await ok('mia', 'booking.add', { room: 'Hall', date: inDays(3), start: '10:30', end: '11:30', title: 'Shoot plan' });
    await no('ian', 'booking.add', { room: 'Hall', date: inDays(3), start: '11:00', end: '12:00', title: 'x' }, 409, /taken from 10:30/);
    expect(await save('sec', meeting('M1', {}))).toMatchObject({ status: 409, body: { error: expect.stringMatching(/Hall is taken/) } });
    expect(queryById(db, 'admin_meetings', 'M1')).toBeFalsy();
    await no('ian', 'booking.cancel', { id }, 403, /booked the room/);
    await ok('mia', 'booking.cancel', { id });
    expect((await save('sec', meeting('M1', {}))).status).toBe(200);
    expect((await save('sec', meeting('M1', { title: 'New title' }))).status).toBe(200);
    await no('sec', 'visit.save', { guest: 'Bank', subject: 'Cards', host: 'gm', date: inDays(3), start: '10:45', room: 'Hall' }, 409, /taken/);
  });
  it('a visitor is confirmed by the host and checked in on the day', async () => {
    await no('mia', 'visit.save', { guest: 'A', subject: 'b', host: 'gm', date: today, start: '09:00' }, 403, /own visitors/);
    const id = await ok('sec', 'visit.save', { guest: 'Omar Bank', subject: 'Cards', host: 'gm', date: today, start: '09:00', minutes: 30 });
    await no('sec', 'visit.arrive', { id }, 409, /confirmed/);
    await ok('gm', 'visit.confirm', { id }); await ok('sec', 'visit.arrive', { id, badge: '7' }); await ok('sec', 'visit.leave', { id });
    expect(one('visit', id)).toMatchObject({ status: 'Finished', end: '09:30' });
  });
  it('hides a confidential meeting on the server, in the list and in the room plan', async () => {
    upsert(db, 'admin_meetings', meeting('M2', { confidential: true, title: 'Secret', organizer: 'gm', time: '13:00', endTime: '14:00' }));
    const list = async (who: string) => { state.username = who; return (await (await DATA(new NextRequest('http://t/api/data?table=admin_meetings'))).json() as Rec[]).map(m => m.id); };
    expect(await list('sec')).not.toContain('M2');
    expect(await list('boss')).toContain('M2');
    expect(JSON.stringify((await page('sec')).slots)).not.toContain('Secret');
    await save('sec', meeting('M2', { confidential: false, title: 'Open' }));
    expect(queryById(db, 'admin_meetings', 'M2')?.title).toBe('Secret');
  });
});

describe('travel, contracts and disposal', () => {
  it('prepares a trip and asks for a report', async () => {
    const id = await ok('sec', 'trip.save', { title: 'Tourism week', person: 'gm', from: today, until: today, place: 'Dubai' });
    await no('sec', 'trip.ready', { id, item: 'Speech' }, 409, /after it is accepted/);
    await ok('gm', 'trip.accept', { id }); await ok('sec', 'trip.ready', { id, item: 'Speech' });
    expect(one('trip', id).items).toEqual({ Speech: true });
    await no('gm', 'trip.finish', { id }, 400, /came out/);
    await ok('gm', 'trip.finish', { id, report: 'Two new partners' });
  });
  it('renews a contract step by step', async () => {
    const id = await ok('sec', 'contract.save', { title: 'Trade licence', type: 'Licence', party: 'Municipality', owner: 'sec', from: inDays(-300), end: inDays(20) });
    for (let i = 0; i < 3; i++) await ok('sec', 'contract.renew', { id });
    await no('sec', 'contract.renew', { id, end: inDays(5) }, 400, /after the old one/);
    await ok('sec', 'contract.renew', { id, end: inDays(385) });
    expect(one('contract', id)).toMatchObject({ status: 'Active', end: inDays(385) });
    await no('sec', 'contract.end', { id, reason: 'x' }, 403, /Administration manager/);
  });
  it('destroys records only with two people, never on legal hold', async () => {
    upsert(db, 'admin_record_classes', { id: 'RC1', code: 'A1', name: 'Letters', status: 'Active', data: '{}' });
    const id = await ok('boss', 'disposal.ask', { classId: 'RC1', items: 12 });
    await no('boss', 'disposal.approve', { id }, 403, /Somebody else/);
    db.run("UPDATE admin_record_classes SET status = 'On legal hold' WHERE id = 'RC1'");
    await no('gm', 'disposal.approve', { id }, 409, /legal hold/);
    db.run("UPDATE admin_record_classes SET status = 'Active' WHERE id = 'RC1'");
    await ok('gm', 'disposal.approve', { id });
    expect(one('disposal', id)).toMatchObject({ status: 'Agreed', agreedBy: 'Gina General' });
  });
});

describe('the daily run', () => {
  it('reminds once, survives a directive without a date or an owner who left, and follows the switches', async () => {
    const now = new Date().toISOString();
    db.run("INSERT INTO office_records (id, kind, code, data, createdAt) VALUES ('D9','directive','X','{\"status\":\"New\",\"title\":\"No date\",\"owner\":\"gone\"}',?)", [now]);
    db.run("INSERT INTO office_records (id, kind, code, data, createdAt) VALUES ('D8','directive','Y',?,?)", [JSON.stringify({ status: 'New', title: 'Late one', owner: 'ian', asker: 'gm', from: inDays(-10), due: inDays(-1) }), now]);
    state.bell.length = 0;
    await runOfficeDaily(today, true);
    const late = () => state.bell.filter(b => b.title === 'A directive is late').map(b => b.user).sort();
    expect(late()).toEqual(['gm', 'ian']);
    const total = state.bell.length, count = JSON.stringify(officeRecords(db, 'auto'));
    await runOfficeDaily(today, true);
    expect(state.bell).toHaveLength(total);
    expect(JSON.stringify(officeRecords(db, 'auto'))).toBe(count);
    await no('sec', 'rule.set', { key: 'directive-remind', on: false }, 403, /manager/);
    await ok('boss', 'rule.set', { key: 'directive-remind', on: false });
    state.bell.length = 0;
    await runOfficeDaily(today, true);
    expect(late()).toEqual([]);
  });
});

describe('documents for the staff of the other departments', () => {
  const shelf = async (who: string) => { state.username = who; return ((await (await GET(new NextRequest('http://t/api/office'))).json()) as { library: Rec[] }).library.map(d => d.id); };
  const file = async (who: string, id: string) => { state.username = who; return GET(new NextRequest(`http://t/api/office?doc=${id}`)); };
  it('shows and gives out only the published ones that are for the reader', async () => {
    const add = (id: string, over: Partial<AdminDocument>) => upsert(db, 'admin_documents', adminDocumentCodec.toRow({ id, name: id, type: 'PDF', category: 'Policies', uploadedBy: 'Sara', uploadDate: today, size: 5, status: 'Published', description: '', tags: [], audience: 'All staff', version: 1, attachments: [{ id: 'f', name: 'Policy.pdf', type: 'application/pdf', size: 5, url: `data:application/pdf;base64,${Buffer.from('hello').toString('base64')}` }], ...over } as unknown as AdminDocument) as never);
    add('L-ALL', {}); add('L-DRAFT', { status: 'Draft' } as never); add('L-MGR', { audience: 'Managers' } as never); add('L-OLD', { validUntil: inDays(-1) } as never);
    expect(await shelf('mia')).toEqual(['L-ALL']);
    expect((await shelf('mark')).sort()).toEqual(['L-ALL', 'L-MGR']);
    const got = await file('mia', 'L-ALL');
    expect([got.status, await got.text()]).toEqual([200, 'hello']);
    for (const id of ['L-DRAFT', 'L-MGR', 'L-OLD', 'nothing']) expect((await file('mia', id)).status).toBe(404);
  });
});
