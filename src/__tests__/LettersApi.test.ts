import { beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { DELETE, GET, POST } from '@/app/api/data/route';
import { INITIAL_LETTERS } from '@/data/administration';
import { adminLetterCodec, toAdvancedLetter } from '@/lib/admin-datasets';
import { collectWaitingItems } from '@/lib/approval-waiting';
import { ensureOfficeSchema, queryById, upsert } from '@/lib/db';
import { letterErrorText, letterSave } from '@/lib/letter-rules';
import { officeRecords } from '@/lib/office-store';
import type { AdvancedLetter } from '@/types';

type Who = { name: string; role: string; dept: string };
const PEOPLE: Record<string, Who> = {
  sec: { name: 'Sara Secretary', role: 'Employee', dept: 'Administration' }, clerk: { name: 'Clara Clerk', role: 'Employee', dept: 'Administration' },
  boss: { name: 'Adel Boss', role: 'Manager', dept: 'Administration' }, gm: { name: 'Gina General', role: 'Manager', dept: 'Management' },
  hr: { name: 'Hana HR', role: 'Manager', dept: 'HR' }, mkt: { name: 'Mark Market', role: 'Employee', dept: 'Marketing' }, root: { name: 'Root', role: 'Super Admin', dept: 'IT' },
};
const state = vi.hoisted(() => ({ db: null as Database | null, who: 'sec', cover: {} as Record<string, string> }));

vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: state.who, user: { username: state.who, ...PEOPLE[state.who] } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/lib/user-store', () => ({ getUsers: async () => Object.entries(PEOPLE).map(([username, p]) => ({ username, status: 'Active', ...p })), getUserByUsername: async (u: string) => (PEOPLE[u] ? { username: u, ...PEOPLE[u] } : null) }));
vi.mock('@/lib/it-plan-report-server', () => ({ waitingReports: () => [] }));
vi.mock('@/lib/asset-server', async load => ({ ...await load<typeof import('@/lib/asset-server')>(), approvalRows: () => [] }));
vi.mock('@/data/users', () => ({ USERS: [] }));
vi.mock('@/lib/approval-engine', () => {
  const absent = (who: string) => (state.cover[who] ? { username: state.cover[who], ...PEOPLE[state.cover[who]] } : null);
  return {
    activeDelegatorsFor: async () => [], findProfile: async (u: string) => (PEOPLE[u] ? { username: u, ...PEOPLE[u] } : null),
    actingProfiles: async (actor: { username: string }) => { const p = absent(actor.username); return [{ actor, onBehalfOf: null }, ...(p ? [{ actor: p, onBehalfOf: p.username }] : [])]; },
    pickApprover: async (actor: { username: string }, allowed: (p: unknown) => boolean) => { if (allowed(actor)) return { profile: actor, onBehalfOf: null }; const p = absent(actor.username); return p && allowed(p) ? { profile: p, onBehalfOf: p.username } : null; },
  };
});

const letter = (id: string, over: Partial<AdvancedLetter> = {}): AdvancedLetter => toAdvancedLetter({
  id, letterNo: 'typed by the browser', subject: id, recipient: 'Bank', description: '', body: '<p>Text</p>', date: '2026-12-20', type: 'External', priority: 'Medium', direction: 'Outgoing',
  status: 'Pending Manager Approval', createdBy: 'somebody', createdByName: 'Some Body', attachments: [], comments: [], managerAssignedTo: 'gm', ...over,
} as AdvancedLetter);
async function send(who: string, ...letters: AdvancedLetter[]) {
  state.who = who;
  const r = await POST(new NextRequest('http://t/api/data', { method: 'POST', body: JSON.stringify({ table: 'admin_letters', data: letters.map(adminLetterCodec.toRow) }) }));
  return { status: r.status, body: await r.json() as { saved: number; error?: string; rejected?: { row: unknown }[] } };
}
const list = async (who: string) => { state.who = who; const r = await GET(new NextRequest('http://t/api/data?table=admin_letters')); return { status: r.status, rows: r.ok ? (await r.json() as Record<string, unknown>[]).map(adminLetterCodec.fromRow) : [] }; };
const now = (id: string) => adminLetterCodec.fromRow(queryById(state.db!, 'admin_letters', id)!);
/** What a page does: take the letter as stored and change some fields. */
const change = (who: string, id: string, patch: Partial<AdvancedLetter>) => send(who, { ...now(id), ...patch });
const signed = (name: string) => [{ id: 's1', userId: name, userName: name, userRole: 'General Manager', dataUrl: '', signedAt: '2020-01-01' }];

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db = new SQL.Database(); state.cover = {};
  ensureOfficeSchema(state.db);
  state.db.run(`CREATE TABLE admin_letters (id TEXT PRIMARY KEY, refNo TEXT, letterNo TEXT, subject TEXT, recipient TEXT, body TEXT, category TEXT, status TEXT, date TEXT, createdBy TEXT, signature TEXT, notes TEXT, attachments TEXT, comments TEXT, data TEXT)`);
});

describe('who may approve, sign and send a letter', () => {
  it('follows the whole path, and the server writes the names and dates', async () => {
    expect((await send('sec', letter('A'))).status).toBe(200);
    expect(now('A')).toMatchObject({ createdBy: 'sec', createdByName: 'Sara Secretary', status: 'Pending Manager Approval', letterNo: 'FAC-LTR-OUT-2026-00001' });
    expect((await change('gm', 'A', { status: 'Approved', approvedBy: 'Adel Boss', approvalDate: '2020-01-01' })).status).toBe(200);
    expect(now('A').approvedBy).toBe('Gina General');
    expect(now('A').approvalDate).not.toBe('2020-01-01');
    expect(now('A').auditTrail[0]).toMatchObject({ action: 'Approved', user: 'gm' });
    expect((await change('sec', 'A', { status: 'Sent' })).status).toBe(409);
    expect((await change('gm', 'A', { signatures: signed('boss') })).status).toBe(200);
    expect(now('A').signatures[0]).toMatchObject({ userId: 'gm', userName: 'Gina General', userRole: 'Manager' });
    expect((await change('sec', 'A', { status: 'Sent' })).status).toBe(200);
    expect(now('A')).toMatchObject({ status: 'Sent' });
    expect(now('A').sentDate).toBeTruthy();
  });

  it('refuses the writer, other staff and every other manager: the General Manager decides', async () => {
    await send('sec', letter('A', { managerAssignedTo: 'boss' }));
    expect(now('A').managerAssignedTo).toBe('gm');
    for (const who of ['sec', 'clerk', 'boss']) {
      expect((await change(who, 'A', { status: 'Approved' })).status, who).toBe(403);
      expect((await change(who, 'A', { status: 'Returned for Correction' })).status, who).toBe(403);
      expect((await change(who, 'A', { status: 'Sent', signatures: signed(who) })).status, who).toBe(409);
    }
    expect((await change('mkt', 'A', { status: 'Approved' })).status).toBe(403);
    expect(now('A')).toMatchObject({ status: 'Pending Manager Approval', signatures: [] });
    expect((await change('gm', 'A', { status: 'Approved' })).status).toBe(200);
  });

  it('nobody approves a letter they wrote, except the General Manager', async () => {
    await send('boss', letter('B', { managerAssignedTo: undefined }));
    expect((await change('boss', 'B', { status: 'Approved' })).body.error).toMatch(/you wrote/);
    expect((await send('boss', letter('B2', { managerAssignedTo: 'boss' }))).status).toBe(200);
    expect(now('B2').managerAssignedTo).toBe('gm');
    await send('gm', letter('G', { managerAssignedTo: 'gm' }));
    expect((await change('gm', 'G', { status: 'Approved', signatures: signed('gm') })).status).toBe(200);
  });

  it('a new letter cannot arrive approved, signed or under another name', async () => {
    await send('sec', letter('N', { status: 'Sent', signatures: signed('gm'), approvedBy: 'GM', sentDate: '2026-12-01' }));
    expect(now('N')).toMatchObject({ status: 'Draft', signatures: [], createdBy: 'sec' });
    expect(now('N').approvedBy).toBeUndefined();
    expect(now('N').sentDate).toBeUndefined();
  });

  it('an approved letter keeps its text until it is returned; a return clears the approval', async () => {
    await send('sec', letter('C'));
    await change('gm', 'C', { status: 'Approved' });
    expect((await change('sec', 'C', { body: '<p>Other</p>' })).status).toBe(409);
    expect((await change('sec', 'C', { archivedAt: '2026-12-21' })).status).toBe(409);
    expect((await change('sec', 'C', { comments: [{ id: 'c', user: 'boss', userName: 'Boss', text: 'ok', date: '' }] })).status).toBe(200);
    expect(now('C').comments[0].user).toBe('sec');
    await change('gm', 'C', { status: 'Returned for Correction' });
    expect(now('C').approvedBy).toBeUndefined();
    expect((await change('sec', 'C', { body: '<p>Other</p>', status: 'Pending Manager Approval' })).status).toBe(200);
  });

  it('somebody covering for the General Manager may decide, and it is written down', async () => {
    await send('sec', letter('D'));
    state.cover = { mkt: 'gm' };
    expect((await list('mkt')).rows.map(l => l.id)).toEqual(['D']);
    expect((await change('mkt', 'D', { body: 'changed', status: 'Approved' })).status).toBe(403);
    expect((await change('mkt', 'D', { status: 'Approved' })).status).toBe(200);
    expect(now('D').auditTrail[0].details).toContain('on behalf of Gina General');
    await send('clerk', letter('E'));
    state.cover = { clerk: 'gm' };
    expect((await change('clerk', 'E', { status: 'Approved' })).status).toBe(403);
  });

  it('a manager of another department has no part in it', async () => {
    await send('sec', letter('H', { managerAssignedTo: 'hr' }));
    expect(now('H').managerAssignedTo).toBe('gm');
    expect((await list('hr')).status).toBe(403);
    expect((await change('hr', 'H', { status: 'Approved' })).status).toBe(403);
  });

  it('closes the incoming letter when its answer is sent, and counts it once', async () => {
    await send('sec', letter('IN', { direction: 'Incoming', status: 'New', managerAssignedTo: undefined, assignTo: 'Clara Clerk', priority: 'High' }));
    expect(now('IN').dueDate).toMatch(/^\d{4}-\d\d-\d\d$/);
    await send('sec', letter('OUT', { threadId: now('IN').letterNo }));
    await change('gm', 'OUT', { status: 'Approved', signatures: signed('gm') });
    expect(now('IN').status).toBe('New');
    await change('sec', 'OUT', { status: 'Sent' });
    expect(now('IN')).toMatchObject({ status: 'Completed' });
    expect(now('IN').auditTrail[0]).toMatchObject({ action: 'Answered', details: now('OUT').letterNo });
    expect(officeRecords(state.db!, 'auto').map(row => `${row.rule} ${row.n}`).sort()).toEqual(['link-reply 1', 'reply-date 1']);
  });
});

describe('confidential letters, late saves and deletes', () => {
  it('leaves confidential letters out for those who may not read them', async () => {
    await send('boss', letter('S', { isConfidential: true, managerAssignedTo: 'gm' }));
    await send('sec', letter('O', { isConfidential: true }));
    expect((await list('sec')).rows.map(l => l.id)).toEqual(['O']);
    expect((await list('clerk')).rows).toEqual([]);
    expect((await list('gm')).rows).toHaveLength(2);
    const blind = await send('sec', letter('S', { isConfidential: false }));
    expect(blind.status).toBe(403);
    expect(blind.body.rejected![0].row).toBeNull();
    expect(now('S').isConfidential).toBe(true);
  });

  it('a save made on an older copy does not undo a decision', async () => {
    await send('sec', letter('A'));
    const old = now('A');
    await change('gm', 'A', { status: 'Approved' });
    const late = await send('sec', { ...old, subject: 'late' });
    expect(late.status).toBe(409);
    expect(late.body.rejected![0].row).toMatchObject({ status: 'Approved' });
    expect(now('A')).toMatchObject({ status: 'Approved', subject: 'A' });
  });

  it('never deletes a letter', async () => {
    await send('sec', letter('A'));
    state.who = 'root';
    expect((await DELETE(new NextRequest('http://t/api/data?table=admin_letters&id=A', { method: 'DELETE' }))).status).toBe(409);
    const gone = await POST(new NextRequest('http://t/api/data', { method: 'POST', body: JSON.stringify({ table: 'admin_letters', data: [{ ...adminLetterCodec.toRow(now('A')), isDeleted: 1 }] }) }));
    expect(gone.status).toBe(409);
    expect(now('A').id).toBe('A');
  });
});

describe('letter numbers and reminders', () => {
  it('gives incoming letters IN numbers and lets Administration handle them', async () => {
    await send('sec', letter('I', { direction: 'Incoming', status: 'New', managerAssignedTo: undefined }), letter('A'));
    expect([now('I').letterNo, now('A').letterNo]).toEqual(['FAC-LTR-IN-2026-00001', 'FAC-LTR-OUT-2026-00001']);
    expect((await change('clerk', 'I', { status: 'Approved', assignTo: 'Clara Clerk' })).status).toBe(200);
    expect((await change('clerk', 'I', { status: 'Archived' })).status).toBe(200);
    expect((await change('clerk', 'I', { status: 'Approved' })).status).toBe(403);
  });

  it('shows the registered number of an old incoming letter and keeps the wrong one beside it', () => {
    const row = { ...adminLetterCodec.toRow(letter('X', { direction: 'Incoming', letterNo: 'INC-2026-0004' })), letterNo: 'FAC-LTR-OUT-2026-00016' };
    expect(adminLetterCodec.fromRow(row)).toMatchObject({ letterNo: 'INC-2026-0004', issuedNo: 'FAC-LTR-OUT-2026-00016' });
    const seed = INITIAL_LETTERS.find(l => l.direction === 'Incoming')!;
    const resaved = { ...adminLetterCodec.toRow({ ...toAdvancedLetter(seed), letterNo: 'FAC-LTR-OUT-2026-00001' }) };
    expect(adminLetterCodec.fromRow(resaved).letterNo).toBe(seed.letterNo);
  });

  it('loads the old register from the ERP itself, not from what the browser sends', async () => {
    const seed = toAdvancedLetter(INITIAL_LETTERS[0]);
    expect((await send('sec', { ...seed, subject: 'forged' })).status).toBe(200);
    expect(now(seed.id).subject).toBe(seed.subject);
  });

  it('reminds the General Manager only, never about incoming letters', async () => {
    upsert(state.db!, 'admin_letters', adminLetterCodec.toRow(letter('I', { direction: 'Incoming', status: 'New' })));
    await send('sec', letter('A', { managerAssignedTo: 'gm' }), letter('B', { managerAssignedTo: undefined }));
    await send('boss', letter('C', { managerAssignedTo: undefined }));
    const items = (await collectWaitingItems()).filter(item => item.key.startsWith('letter:'));
    expect(items.map(item => `${item.key.split(':')[1]} ${item.holder}`).sort()).toEqual(['A gm', 'B gm', 'C gm']);
  });

  it('every refusal has Arabic words', async () => {
    const base = { ...letter('A'), rev: 1 }, writer = { who: { username: 'clerk', ...PEOPLE.clerk }, now: '', today: '' };
    const verdict = letterSave(base, { ...base, status: 'Approved' }, writer);
    expect('error' in verdict && letterErrorText(verdict.error, true)).toBe('هذا الخطاب بانتظار معتمِد آخر.');
  });
});
