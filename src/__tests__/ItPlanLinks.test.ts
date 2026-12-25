import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { strFromU8, unzipSync } from 'fflate';
import { NextRequest } from 'next/server';
import { GET, POST } from '@/app/api/it/plan/links/route';
import { POST as PLAN, GET as READ } from '@/app/api/it/plan/route';
import { readBackupMail } from '@/lib/backup-mail';
import { ensureITSchema, ensureProjectSchema, queryAll } from '@/lib/db';
import { runPlanLinks } from '@/lib/it-plan-links';
import type { PlanKpi, PlanRecord, Rec, Result } from '@/lib/it-plan-rules';
import { zabbixUrl } from '@/lib/zabbix';

/* Results that arrive by themselves, against an invented Zabbix and invented emails. */

const state = vi.hoisted(() => ({ db: null as Database | null, username: 'boss' }));
const PEOPLE: Record<string, Rec> = { boss: { name: 'Ida Boss', role: 'Manager', dept: 'IT' }, tech: { name: 'Tom Tech', role: 'Employee', dept: 'IT' }, out: { name: 'Olga Out', role: 'Manager', dept: 'Marketing' } };
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => { const authenticate = async () => ({ username: state.username, user: { username: state.username, ...PEOPLE[state.username] } }); return { authenticate, authenticateCsrf: authenticate }; });
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

const db = () => state.db!;
const at = (stamp: string) => Date.parse(`${stamp}:00+04:00`) / 1000;
/** The invented Zabbix. */
const zabbix = { version: '7.0.5', problems: [] as { eventid: string; objectid: string; from: number; to?: number }[], gap: 0, calls: [] as { method: string; auth: string; key: string }[], down: false };
let server: Server;
let address = '';
let folder = '';

const answer = (method: string, p: Rec): unknown => {
  const list = (value: unknown) => (value as string[] | undefined) || [];
  const row = (item: typeof zabbix.problems[number]) => ({ eventid: item.eventid, objectid: item.objectid, clock: String(item.from), r_eventid: item.to ? `9${item.eventid}` : '0' });
  if (method === 'apiinfo.version') return zabbix.version;
  if (method === 'host.get') return [{ hostid: '1', name: 'Core switch' }, { hostid: '2', name: 'Web server' }];
  if (method === 'trigger.get') return p.triggerids ? list(p.triggerids).map(triggerid => ({ triggerid, items: [{ itemid: `7${triggerid}`, value_type: '3' }] })) : [{ triggerid: '12', description: 'High CPU', priority: '2' }, { triggerid: '11', description: 'Unavailable by ICMP ping', priority: '4' }];
  if (method === 'event.get' && p.eventids) return zabbix.problems.filter(item => list(p.eventids).includes(`9${item.eventid}`)).map(item => ({ eventid: `9${item.eventid}`, clock: String(item.to) }));
  if (method === 'event.get') return zabbix.problems.filter(item => list(p.objectids).includes(item.objectid) && item.from >= Number(p.time_from) && item.from <= Number(p.time_till)).map(row);
  if (method === 'problem.get') return zabbix.problems.filter(item => list(p.objectids).includes(item.objectid) && !item.to).map(row);
  if (method === 'trend.get') { const out = []; for (let clock = Number(p.time_from) + zabbix.gap * 3600; clock <= Number(p.time_till); clock += 3600) for (const itemid of list(p.itemids)) out.push({ itemid, clock: String(clock) }); return out; }
  return [];
};
beforeEach(async () => {
  vi.stubEnv('TOKEN_SECRET', 'test-secret');
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2027-02-10T08:00:00Z') });
  Object.assign(zabbix, { version: '7.0.5', problems: [], gap: 0, calls: [], down: false });
  folder = mkdtempSync(path.join(tmpdir(), 'mails-'));
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', part => { raw += part; }).on('end', () => {
      if (zabbix.down) { res.statusCode = 500; res.end('<html>'); return; }
      const body = JSON.parse(raw) as { method: string; params: Rec; auth?: string };
      const auth = req.headers.authorization?.replace('Bearer ', '') || '';
      zabbix.calls.push({ method: body.method, auth, key: body.auth || '' });
      const refused = body.method !== 'apiinfo.version' && (auth || body.auth) !== 'good-token';
      res.end(JSON.stringify(refused ? { error: { message: 'Not authorised.', data: 'Invalid token' } } : { result: answer(body.method, body.params) }));
    });
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  address = `http://127.0.0.1:${(server.address() as { port: number }).port}/zabbix`;
  state.db = new (await initSqlJs()).Database();
  ensureProjectSchema(db()); ensureITSchema(db());
  db().run('CREATE TABLE IF NOT EXISTS admin_audit_logs (id TEXT PRIMARY KEY, action TEXT, actor TEXT, module TEXT, target TEXT, details TEXT, ip TEXT, date TEXT)');
  const line = (no: number, kind: string) => ({ no, name: `Work ${no}`, process: 'Area', kpi: `Measure ${no}`, target: 0.99, frequency: 'Monthly', lower: false, kind });
  expect(await plan({ action: 'import', year: 2027, lines: [line(1, 'network'), line(2, 'backup')] })).toMatchObject({ ok: true });
});
afterEach(async () => { vi.useRealTimers(); vi.unstubAllEnvs(); rmSync(folder, { recursive: true }); await new Promise(done => server.close(done)); });

async function call(handler: typeof POST, who: string, body: Rec) { state.username = who; const response = await handler(new NextRequest('http://localhost/api', { method: 'POST', body: JSON.stringify({ operationId: randomUUID(), ...body }) })); return { ...await response.json() as Rec, status: response.status } as Rec; }
const plan = (body: Rec) => call(PLAN, 'boss', body);
const link = (body: Rec, who = 'boss') => call(POST, who, body);
async function look(query = '', who = 'boss') { state.username = who; return (await GET(new NextRequest(`http://localhost/api/it/plan/links${query}`))).json() as Promise<Rec>; }
async function month(key = '2027-01') { state.username = 'boss'; return (await READ(new NextRequest(`http://localhost/api/it/plan?year=2027&month=${key}`))).json() as Promise<{ rows: { kpi: PlanKpi; result: Result }[]; records: PlanRecord[] }>; }
const result = async (no: number, key?: string) => (await month(key)).rows.find(row => row.kpi.no === no)!.result;
const SWITCH = { hostId: '1', host: 'Core switch', triggerId: '11', trigger: 'Unavailable by ICMP ping' };
async function connect(since = '2027-01-01') {
  expect(await link({ action: 'connect', url: `${address}/zabbix.php?action=dashboard.view`, token: 'good-token' })).toMatchObject({ ok: true, message: 'Connected to Zabbix 7.0.5' });
  expect(await link({ action: 'watch', since, watch: { network: [SWITCH] } })).toMatchObject({ ok: true });
}

describe('Zabbix', () => {
  it('finds the address from any page', () => {
    expect(['http://10.0.0.1/zabbix/zabbix.php?action=x', '10.0.0.1/zabbix/', 'https://mon.example/index.php'].map(zabbixUrl)).toEqual(['http://10.0.0.1/zabbix/api_jsonrpc.php', 'http://10.0.0.1/zabbix/api_jsonrpc.php', 'https://mon.example/api_jsonrpc.php']);
    expect(() => zabbixUrl('file:///etc')).toThrow(/address/);
  });
  it('is changed by the IT manager only and never shows or stores the token openly', async () => {
    await connect();
    expect((await link({ action: 'off', id: 'zabbix' }, 'tech')).status).toBe(403);
    expect((await link({ action: 'read' }, 'out')).status).toBe(403);
    expect((await look('?devices', 'tech')).error).toMatch(/IT manager/);
    expect(JSON.stringify(await look())).not.toContain('good-token');
    expect(JSON.stringify([queryAll(db(), 'it_plan_links'), queryAll(db(), 'admin_audit_logs'), queryAll(db(), 'it_audit_log')])).not.toContain('good-token');
  });
  it('says what is wrong with an address, a token or an old version', async () => {
    expect((await link({ action: 'connect', url: address, token: 'bad' })).error).toMatch(/refused the token/);
    expect((await link({ action: 'connect', url: 'http://127.0.0.1:9/zabbix', token: 'x' })).error).toMatch(/did not answer/);
    zabbix.version = '5.0.1';
    expect((await link({ action: 'connect', url: address, token: 'good-token' })).error).toMatch(/too old/);
    zabbix.version = '6.0.2';
    expect(await link({ action: 'connect', url: address, token: 'good-token' })).toMatchObject({ ok: true });
    expect(zabbix.calls.at(-1)).toMatchObject({ auth: '', key: 'good-token' });
    // The saved token does not follow a changed address.
    expect((await link({ action: 'connect', url: `${address}2` })).error).toMatch(/Enter the token/);
  });
  it('offers the alert that means a device stopped first', async () => {
    await connect();
    expect((await look('?devices')).devices).toHaveLength(2);
    expect((await look('?device=1')).alerts).toMatchObject([{ id: '11', down: true }, { id: '12', down: false }]);
    expect((await link({ action: 'watch', since: '2027-01-01', watch: { network: [SWITCH, { ...SWITCH, triggerId: '12' }] } })).error).toMatch(/each device once/);
  });
  it('adds outages and the month report once, and counts them', async () => {
    zabbix.problems = [{ eventid: '100', objectid: '11', from: at('2027-01-05T10:00') + 20, to: at('2027-01-05T17:26') }, { eventid: '101', objectid: '12', from: at('2027-01-06T10:00'), to: at('2027-01-06T12:00') }];
    await connect();
    expect(await link({ action: 'read' })).toMatchObject({ ok: true, message: 'Read. New or changed entries: 2' });
    const january = await result(1);
    expect(january).toMatchObject({ status: 'On target', whole: 744 });
    expect(january.actual).toBeCloseTo((744 - 446 / 60) / 744, 6);
    expect(january.notes.join()).toMatch(/Outages without a cause: 1/);
    expect(await runPlanLinks()).toBe(0);
    const report = queryAll(db(), 'it_plan_files')[0];
    const said = strFromU8(unzipSync(report.content as Uint8Array)['word/document.xml']);
    for (const words of ['Core switch', '7.0.5', '05/01/2027 10:00', '100']) expect(said).toContain(words);
  });
  it('keeps what a person changed or cancelled, and closes an open outage', async () => {
    zabbix.problems = [{ eventid: '100', objectid: '11', from: at('2027-02-05T10:00') }, { eventid: '102', objectid: '11', from: at('2027-02-07T10:00'), to: at('2027-02-07T10:30') }];
    await connect('2027-02-01');
    await link({ action: 'read' });
    const [first, second] = (await month('2027-02')).records;
    expect(first).toMatchObject({ ref: 'E01-001', by: 'Zabbix', data: { from: '2027-02-05T10:00' } });
    await plan({ action: 'save', kpiId: first.kpiId, month: '2027-02', id: first.id, values: { entry: 'Outage', what: 'Core switch', from: '2027-02-05T10:00', cause: 'Power', proofRef: 'Zabbix event 100' } });
    await plan({ action: 'cancel', id: second.id, reason: 'Planned test' });
    zabbix.problems[0].to = at('2027-02-05T12:00');
    expect(await runPlanLinks()).toBe(1);
    const { records } = await month('2027-02');
    expect(records).toHaveLength(1);
    expect(records[0].data).toMatchObject({ to: '2027-02-05T12:00', cause: 'Power' });
  });
  it('makes no report when Zabbix did not watch all the hours, or does not answer', async () => {
    zabbix.gap = 48;
    await connect();
    await link({ action: 'read' });
    expect((await result(1)).status).toBe('Missing');
    expect(((await look()).zabbix as Rec).state).toMatchObject({ waiting: [expect.stringMatching(/2027-01: Core switch 93\.54%/)] });
    zabbix.down = true;
    expect(String((await link({ action: 'read' })).message)).toMatch(/not Zabbix|did not answer/);
    expect((((await look()).zabbix as Rec).state as Rec).error).toBeTruthy();
    expect((await result(1)).status).toBe('Missing');
  });
  it('does not report a month that began before the first day', async () => {
    await connect('2027-01-10');
    await link({ action: 'read' });
    expect((await result(1)).status).toBe('Missing');
  });
  it('leaves a locked month alone', async () => {
    await connect();
    db().run("INSERT INTO it_plan_reports (id, period, version, status, createdAt) VALUES ('r', '2027-01', 1, 'Approved', '2027-02-01')");
    zabbix.problems = [{ eventid: '100', objectid: '11', from: at('2027-01-05T10:00'), to: at('2027-01-05T12:00') }];
    expect(await runPlanLinks()).toBe(0);
    expect(((await look()).zabbix as Rec).state).toMatchObject({ locked: 1 });
  });
});

/* ── Backup emails ─────────────────────────────────────────────────────── */
const html = (state = 'Success', { time = '6:30:05 PM', day = 'Wednesday, January 6, 2027', rows = '', job = 'Daily-JOB' } = {}) => `<html><head><style>td{x:y}</style></head><body><table><tr><td>Backup job: ${job}<div>Created by HOST\\Admin at 3/16/2026 2:29 PM.</div></td><td>${state}<div>2 of 2 VMs processed</div></td></tr>
<tr><td>${day} ${time}</td></tr><tr><td><b>Success</b></td><td>2</td><td><b>Start time</b></td><td>${time}</td><td><b>Total size</b></td><td>1.2 TB</td><td><b>Backup size</b></td><td>362.7 MB</td><td rowspan="3">&nbsp;</td></tr>
<tr><td><b>Warning</b></td><td>0</td><td><b>End time</b></td><td>6:34:02 PM</td></tr><tr><td><b>Error</b></td><td>0</td><td><b>Duration</b></td><td>0:03:57</td></tr><tr><td>Details</td></tr>
<tr><td><b>Name</b></td><td><b>Status</b></td><td><b>Start time</b></td><td><b>End time</b></td><td><b>Details</b></td></tr>${rows || '<tr><td>VM-A</td><td>Success</td><td>6:30:31 PM</td><td>6:32:36 PM</td><td>&nbsp;</td></tr>'}</table></body></html>`;
const eml = (body: string, how: 'base64' | 'quoted-printable' = 'base64', from = 'Backup <backup@example.test>') => Buffer.from([`From: ${from}`, 'Subject: result', 'MIME-Version: 1.0', 'Content-Type: multipart/alternative;', ' boundary="abc"', '', '--abc', 'Content-Type: text/plain', '', 'Look at the other part', '--abc', 'Content-Type: text/html; charset="utf-8"', `Content-Transfer-Encoding: ${how}`, '',
  how === 'base64' ? Buffer.from(body).toString('base64').replace(/(.{76})/g, '$1\r\n') : body.replace(/=/g, '=3D').replace(/(.{70})/g, '$1=\r\n'), '--abc--', ''].join('\r\n'));
const FAILED = '<tr><td>VM-A</td><td>Failed</td><td>6:30:31 PM</td><td>6:32:36 PM</td><td>Disk is full</td></tr>';

describe('backup emails', () => {
  it('reads a Veeam result in every wrapping', () => {
    const want = { from: 'backup@example.test', job: 'Daily-JOB', result: 'Success', date: '2027-01-06', start: '18:30', end: '18:34', notes: '' };
    expect(readBackupMail(eml(html()))).toEqual(want);
    expect(readBackupMail(eml(html(), 'quoted-printable'))).toEqual(want);
    expect(readBackupMail(Buffer.from('From: backup@example.test\r\n\r\nBackup job: Daily-JOB\r\nSuccess\r\n2 of 2 VMs processed\r\nWednesday, January 6, 2027 6:30:05 PM\r\nSuccess\t2\tStart time\t6:30:05 PM\r\nWarning\t0\tEnd time\t6:34:02 PM\r\n'))).toEqual(want);
    expect(readBackupMail(eml(html('Failed', { rows: FAILED })))).toMatchObject({ result: 'Failed', notes: 'VM-A: Disk is full' });
    expect(readBackupMail(eml('<p>Lunch at noon</p>'))).toBeNull();
  });
  const put = (name: string, bytes: Buffer) => writeFileSync(path.join(folder, name), bytes);
  const days = async () => (await month()).records.map(({ data }) => [data.date, data.result]);
  it('adds each email once, with the email as its proof', async () => {
    expect((await link({ action: 'mail', folder: '\\\\other\\share', from: 'backup@example.test' })).error).toMatch(/full path/);
    expect(await link({ action: 'mail', folder, from: 'Backup@Example.test' })).toMatchObject({ ok: true });
    put('a.eml', eml(html())); put('copy.eml', eml(html())); put('lunch.eml', eml('<p>Lunch</p>')); put('fake.eml', eml(html('Success', { day: 'Thursday, January 7, 2027' }), 'base64', 'other@example.test'));
    expect(await link({ action: 'read' })).toMatchObject({ message: 'Read. New or changed entries: 1' });
    expect(await days()).toEqual([['2027-01-06', 'Success']]);
    expect((await result(2)).cases.find(item => item.ok)).toMatchObject({ ref: 'E02-001', state: 'Success', proof: '1 file' });
    expect(((await look()).backup as Rec).state).toMatchObject({ unread: 2, last: 'Daily-JOB, 2027-01-06: Success' });
    expect(await runPlanLinks()).toBe(0);
    expect(readFileSync(path.join(folder, 'a.eml')).length).toBeGreaterThan(0);
  });
  it('counts the last run of a day, and does not bring back a cancelled one', async () => {
    await link({ action: 'mail', folder, from: 'backup@example.test' });
    put('a.eml', eml(html('Failed', { rows: FAILED }))); await runPlanLinks();
    expect(await days()).toEqual([['2027-01-06', 'Failed']]);
    put('b.eml', eml(html('Success', { time: '8:00:00 PM' }))); expect(await runPlanLinks()).toBe(1);
    const [record] = (await month()).records;
    expect(record).toMatchObject({ files: 2, data: { result: 'Success', start: '20:00', found: expect.stringMatching(/Earlier run at 18:30: Failed: VM-A: Disk is full/) } });
    await plan({ action: 'cancel', id: record.id, reason: 'Wrong job' });
    expect(await runPlanLinks()).toBe(0);
    expect(await days()).toEqual([]);
  });
  it('says so when the folder cannot be opened', async () => {
    await link({ action: 'mail', folder: path.join(folder, 'none'), from: 'backup@example.test' });
    expect(String((await link({ action: 'read' })).message)).toMatch(/cannot be opened/);
  });
});

it('has Arabic for the settings', async () => {
  const { planWordAr } = await import('@/i18n/it-plan-ar');
  const source = readFileSync('src/components/modules/it/PlanLinks.tsx', 'utf8');
  const words = [...source.matchAll(/>([A-Z][^<>{}]{3,})</g)].map(match => match[1].trim());
  expect(words.length).toBeGreaterThan(20);
  expect([...new Set(words)].filter(word => !planWordAr(word, true))).toEqual([]);
});
