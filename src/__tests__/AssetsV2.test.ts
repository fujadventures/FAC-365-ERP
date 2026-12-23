import { readFileSync } from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ASSET_HANDLERS } from '@/lib/asset-commands';
import { dailyWork, systemCommand } from '@/lib/asset-jobs';
import { assetStage, healthParts, healthScore, itemsOf, itemsOut, plusDays, quarantineReason, REPORTS, reportTable, retireDate, SAFETY, type Row } from '@/lib/asset-rules';
import { approvalRows, assetDoors, assetRows, findAsset, isAssetsStaff, jobRows, type Account, type AssetCommand } from '@/lib/asset-server';
import { departmentApiDenial } from '@/lib/access-policy';
import { ensureAssetWorkflowSchema, queryAll, queryById } from '@/lib/db';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { ASSET_READ_ONLY } from '@/lib/table-access';

/* The rules of the Assets registers, against a fresh in-memory database. */

const TODAY = '2026-12-23';
const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64')}`;
const PHOTO = [{ name: 'photo.png', size: 12, data: PNG }];
let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: Database;
let schema: string[];

const who = {
  sara: { username: 'sara', name: 'Sara Ali', role: 'Employee', dept: 'Assets', email: 'sara@x.ae' },
  head: { username: 'head', name: 'Huda Head', role: 'Manager', dept: 'Assets', email: 'head@x.ae' },
  omar: { username: 'omar', name: 'Omar Guide', role: 'Employee', dept: 'Events', email: 'omar@x.ae', managerUsername: 'lead' },
  lead: { username: 'lead', name: 'Lina Lead', role: 'Manager', dept: 'Events', email: 'lead@x.ae' },
  title: { username: 'title', name: 'Tariq Title', role: 'Manager', dept: 'Finance', email: 'title@x.ae' },
} satisfies Record<string, Account>;
type Who = keyof typeof who;

function command(as: Who, action: string, body: Row, today = TODAY): AssetCommand {
  const user = who[as];
  return { db, user, username: user.username, actorName: user.name, now: `${today}T08:00:00.000Z`, today, action, body, staff: true, manager: as === 'head', covering: [], accounts: Object.values(who), alerts: [] };
}
/** Runs one command the way the route does: everything or nothing. */
function run(area: string, as: Who, action: string, body: Row = {}, today = TODAY) {
  const cmd = command(as, action, body, today);
  db.run('BEGIN');
  try { const result = ASSET_HANDLERS[area](cmd); db.run('COMMIT'); return { ...result.body, alerts: cmd.alerts } as unknown as Row & { id: string }; } catch (cause) { db.run('ROLLBACK'); throw cause; }
}
const asset = (id = 'A1') => findAsset(db, id)!;
const one = (table: string, id: string) => tableRows(db, table).find(row => row.id === id)!;
const add = (id: string, extra: Row = {}) => saveRow(db, 'assets', id, { name: `Asset ${id}`, cat: 'Tools', location: 'Building 3 · Office 2', status: 'Active', condition: 'Good', purchaseCost: 1000, purchaseDate: '2025-01-01', ...extra });
const safety = (id: string, extra: Row = {}) => add(id, { group: SAFETY, isLifeSafety: 1, lastInspected: '2026-10-01', useLimit: 100, ...extra });
const ask = (extra: Row = {}, as: Who = 'sara') => run('requests', as, 'save', { tripName: 'Ridge hike', assetIds: ['A1'], requiredDate: '2026-12-24', returnDate: '2026-12-26', empName: 'Omar Guide', ...extra });
const approvalOf = (recordId: string) => approvalRows(db).filter(row => row.recordId === recordId).pop()!;
const ready = (extra: Row = {}) => { const id = ask(extra).id; run('approvals', 'lead', 'approve', { id: approvalOf(id).id }); run('approvals', 'head', 'approve', { id: approvalOf(id).id }); return id; };
const issued = (extra: Row = {}) => { const id = ready(extra); run('requests', 'sara', 'issue', { id, signature: PNG, items: itemsOf(one('asset_requests', id)).map(item => ({ assetId: item.assetId, condition: 'Good' })) }); return id; };

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file: string) => path.join(process.cwd(), 'node_modules/sql.js/dist', file) });
  const source = readFileSync(path.join(process.cwd(), 'src/lib/db.ts'), 'utf8');
  schema = ['employees', 'assets', 'asset_requests', 'asset_inspections', 'asset_history', 'work_orders', 'inspection_templates', 'warranties', 'service_contracts', 'asset_tags', 'hr_employee_profiles']
    .map(name => source.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\([\\s\\S]*?\\);?\``))![0].replace(/`$/, ''));
});
beforeEach(() => {
  db = new SQL.Database();
  schema.forEach(sql => db.run(sql));
  ensureAssetWorkflowSchema(db);
  for (const [i, person] of Object.values(who).entries()) db.run('INSERT INTO employees (id, name, email, dept, role, status) VALUES (?,?,?,?,?,?)', [`E${i + 1}`, person.name, person.email, person.dept, person.username === 'title' ? 'Assets Specialist' : 'Staff', 'Active']);
  add('A1');
});

describe('who may do what', () => {
  it('makes the team from the department or the job title, and nobody else', () => {
    expect(isAssetsStaff(db, who.sara)).toBe(true);
    expect(isAssetsStaff(db, who.title)).toBe(true);
    expect(isAssetsStaff(db, who.omar)).toBe(false);
  });
  it('opens the approvals to a line manager only when something waited for them', async () => {
    expect(await assetDoors(db, who.title)).toEqual(['assets']);
    expect(await assetDoors(db, who.lead)).toEqual([]);
    ask();
    expect(await assetDoors(db, who.lead)).toEqual(['assets-approvals']);
  });
  it('leaves only the checked routes open to other departments, and closes the bridge to writes', () => {
    expect(departmentApiDenial(who.omar, '/api/assets/pages')).toBeNull();
    expect(departmentApiDenial(who.omar, '/api/assets/command/work-orders')).toBeNull();
    expect(departmentApiDenial(who.omar, '/api/assets/ops')).toBeTruthy();
    for (const table of ['assets', 'asset_requests', 'asset_inspections', 'asset_disposals', 'asset_transactions']) expect(ASSET_READ_ONLY).toContain(table);
  });
});

describe('requests', () => {
  it('goes to the line manager, then the Assets manager, then to the shelf', () => {
    const id = ask().id;
    expect(approvalOf(id)).toMatchObject({ stage: 'Supervisor', currentApprover: 'lead' });
    expect(() => run('approvals', 'sara', 'approve', { id: approvalOf(id).id })).toThrow(/waits for/);
    run('approvals', 'lead', 'approve', { id: approvalOf(id).id });
    expect(one('asset_requests', id).status).toBe('Submitted');
    run('approvals', 'head', 'approve', { id: approvalOf(id).id });
    expect(one('asset_requests', id).status).toBe('Ready to collect');
    expect(queryAll(db, 'asset_bookings').map(row => row.status)).toEqual(['Approved']);
  });
  it('refuses your own request, also when somebody else typed it for you', () => {
    const id = ask({ empName: 'Huda Head' }).id;
    expect(() => run('approvals', 'head', 'approve', { id: approvalOf(id).id })).toThrow();
  });
  it('refuses the same asset twice in the same days, and frees it after a rejection', () => {
    const id = ask().id;
    expect(() => ask({ tripName: 'Other' })).toThrow(/already booked/);
    run('approvals', 'lead', 'reject', { id: approvalOf(id).id, reason: 'No' });
    expect(one('asset_requests', id).status).toBe('Rejected');
    expect(ask({ tripName: 'Other' }).id).toBeTruthy();
  });
  it('counts a late asset as still out', () => {
    issued();
    expect(() => ask({ requiredDate: '2026-12-28', returnDate: '2026-12-29' }, 'sara')).not.toThrow();
    const late = command('sara', 'save', { tripName: 'New', assetIds: ['A1'], requiredDate: '2026-12-28', returnDate: '2026-12-29', empName: 'Omar Guide' }, '2026-12-28');
    expect(() => ASSET_HANDLERS.requests(late)).toThrow();
  });
  it('hands over with a signature and puts everything back where it was', () => {
    saveRow(db, 'assets', 'A1', { custodian: 'Store', assignedTo: 'Store', assignedEmp: 'E9' });
    const id = ready();
    expect(() => run('requests', 'sara', 'issue', { id, items: [{ assetId: 'A1', condition: 'Good' }] })).toThrow(/sign/);
    run('requests', 'sara', 'issue', { id, signature: PNG, items: [{ assetId: 'A1', condition: 'Good' }] });
    expect(asset()).toMatchObject({ status: 'Issued', custodian: 'Omar Guide', assignedTo: 'Omar Guide', assignedEmp: 'E3', usageCount: 1, location: 'Building 3 · Office 2' });
    run('requests', 'sara', 'return', { id, items: [{ assetId: 'A1', condition: 'Good' }] });
    expect(asset()).toMatchObject({ status: 'Active', custodian: 'Store', assignedTo: 'Store', assignedEmp: 'E9' });
    expect(queryAll(db, 'asset_bookings').every(row => row.status === 'Released')).toBe(true);
  });
  it('gives every item of a kit its own condition and keeps the rest out', () => {
    add('A2'); safety('S1');
    const kit = run('requests', 'sara', 'save-kit', { name: 'Hike kit', assetIds: ['A1', 'A2', 'S1'] }).id;
    const id = issued({ kitId: kit, assetIds: [] });
    expect(() => run('requests', 'sara', 'return', { id, items: [{ assetId: 'S1', condition: 'Damaged' }] })).toThrow(/photo/);
    const back = run('requests', 'sara', 'return', { id, photos: PHOTO, items: [{ assetId: 'S1', condition: 'Damaged', note: 'Cut strap' }, { assetId: 'A2', condition: 'Lost' }] });
    expect(back.left).toBe(1);
    expect(one('asset_requests', id).status).toBe('Issued');
    expect(asset('S1').status).toBe('Quarantined');
    expect(asset('A2').status).toBe('Lost');
    expect(asset('A1').status).toBe('Issued');
    expect(jobRows(db)).toHaveLength(1);
    run('requests', 'sara', 'return', { id, items: [{ assetId: 'A1', condition: 'Fair' }] });
    expect(one('asset_requests', id)).toMatchObject({ status: 'Returned', returnedCondition: 'Lost' });
  });
  it('lets the team choose the items of a request that came from HR in words', () => {
    saveRow(db, 'asset_requests', 'HR1', { empId: 'E3', empName: 'Omar Guide', purpose: 'Laptop', status: 'Submitted', submittedBy: 'omar' });
    dailyWork(systemCommand(db, Object.values(who), `${TODAY}T01:00:00Z`, TODAY));
    expect(approvalOf('HR1')).toMatchObject({ stage: 'Supervisor', currentApprover: 'lead' });
    run('approvals', 'lead', 'approve', { id: approvalOf('HR1').id });
    run('approvals', 'head', 'approve', { id: approvalOf('HR1').id });
    expect(one('asset_requests', 'HR1').status).toBe('Approved');
    run('requests', 'sara', 'choose', { id: 'HR1', assetIds: ['A1'], requiredDate: TODAY, returnDate: '2027-12-01' });
    expect(one('asset_requests', 'HR1').status).toBe('Ready to collect');
  });
});

describe('what cannot be issued', () => {
  const issue = (id: string) => () => run('register', 'sara', 'issue', { id, person: 'Omar Guide', purpose: 'Trip', returnDate: '2026-12-30', signature: PNG });
  it('stops at the use limit, the last day of use, a missed check, a repair and a lost item', () => {
    safety('S1', { usageCount: 100 }); safety('S2', { retireBy: '2026-12-01' }); safety('S3', { lastInspected: '2025-10-01' }); add('R1', { status: 'Under repair' }); add('L1', { status: 'Lost' }); safety('OK');
    for (const id of ['S1', 'S2', 'S3', 'R1', 'L1']) expect(issue(id), id).toThrow();
    expect(issue('OK')).not.toThrow();
    expect(issue('OK')).toThrow();
  });
  it('retires textile gear ten years after it was made', () => {
    expect(retireDate({ group: SAFETY, material: 'Textile or plastic', madeOn: '2016-12-01' })).toBe('2026-12-01');
    expect(retireDate({ group: SAFETY, material: 'Metal', madeOn: '2016-12-01' })).toBe('');
  });
  it('never quarantines from the expected life or from a date nobody entered', () => {
    expect(quarantineReason({ group: 'Furniture', expectedLife: 2017 }, TODAY)).toBe('');
    add('F1', { expectedLife: 2017 });
    const result = dailyWork(systemCommand(db, Object.values(who), `${TODAY}T01:00:00Z`, TODAY));
    expect(result.quarantined).toBe(0);
  });
});

describe('inspections', () => {
  const plan = (assetId: string) => run('inspections', 'sara', 'schedule', { assetId, checklistId: run('inspections', 'sara', 'save-checklist', { name: 'Rope check', items: 'Sheath\nCore', days: 180 }).id, date: TODAY, inspector: 'Sara Ali' }).id;
  const finish = (id: string, core: string, extra: Row = {}) => run('inspections', 'sara', 'finish', { id, result: 'Passed', status: 'Passed', photos: PHOTO, answers: [{ item: 'Sheath', result: 'Pass' }, { item: 'Core', result: core, ...extra }] });
  it('works out the result itself, quarantines on a fail and needs a photo of it', () => {
    safety('S1');
    const id = plan('S1');
    expect(() => finish(id, 'Fail')).toThrow(/photo/);
    expect(finish(id, 'Fail', { photo: PHOTO })).toMatchObject({ ok: false });
    expect(one('asset_inspections', id).status).toBe('Failed');
    expect(asset('S1').status).toBe('Quarantined');
    expect(jobRows(db)).toHaveLength(1);
  });
  it('refuses a check with a line left open', () => {
    const id = plan('A1');
    expect(() => run('inspections', 'sara', 'finish', { id, photos: PHOTO, answers: [{ item: 'Sheath', result: 'Pass' }] })).toThrow(/Answer every line/);
  });
  it('lifts quarantine on a pass and plans the next, but never past the use limit', () => {
    safety('S1', { status: 'Quarantined', quarantineStatus: 'quarantined' });
    safety('S2', { status: 'Quarantined', quarantineStatus: 'quarantined', usageCount: 100 });
    expect(finish(plan('S1'), 'Pass')).toMatchObject({ ok: true, next: plusDays(TODAY, 180) });
    expect(asset('S1').status).toBe('Active');
    expect(tableRows(db, 'asset_inspections').filter(row => row.assetId === 'S1' && row.status === 'Scheduled')).toHaveLength(1);
    expect(finish(plan('S2'), 'Pass').kept).toBeTruthy();
    expect(asset('S2').status).toBe('Quarantined');
  });
  it('does not lift quarantine by finishing the repair', () => {
    safety('S1');
    const job = run('work-orders', 'omar', 'report', { tag: 'S1', problem: 'Buckle broken', unsafe: 'yes' }).id;
    expect(asset('S1').status).toBe('Quarantined');
    run('work-orders', 'sara', 'accept', { id: job, assignedTo: 'Sara Ali' });
    run('work-orders', 'sara', 'done', { id: job, resolution: 'New buckle', cost: 40, condition: 'Good' });
    expect(asset('S1').status).toBe('Quarantined');
  });
});

describe('work orders', () => {
  it('counts the downtime and returns the asset when the last job is done', () => {
    const job = run('register', 'sara', 'repair', { id: 'A1', problem: 'Motor', priority: 'High', assignedTo: 'Sara Ali' });
    expect(asset().status).toBe('Under repair');
    const id = jobRows(db)[0].id;
    run('work-orders', 'sara', 'done', { id, resolution: 'Fixed', cost: 100 }, '2026-12-24');
    expect(asset().status).toBe('Active');
    expect(one('work_orders', String(id)).downtimeHours).toBe(24);
    expect(job.ref).toMatch(/^WO-/);
  });
  it('holds a repair above the limit until it is approved, and asks again when it grows', () => {
    const { id } = run('work-orders', 'sara', 'raise', { assetId: 'A1', type: 'Repair', priority: 'High', assignedTo: 'Contractor', problem: 'Engine', estimatedCost: 6000 });
    expect(() => run('work-orders', 'sara', 'start', { id })).toThrow(/not approved/);
    run('approvals', 'head', 'approve', { id: approvalOf(id).id });
    run('work-orders', 'sara', 'start', { id });
    expect(() => run('work-orders', 'sara', 'done', { id, resolution: 'x', cost: 7000 })).toThrow(/above/);
    run('work-orders', 'sara', 'edit', { id, type: 'Repair', priority: 'High', assignedTo: 'Contractor', problem: 'Engine', estimatedCost: 7000 });
    expect(approvalOf(id).status).toBe('Waiting');
    expect(() => run('work-orders', 'sara', 'done', { id, resolution: 'x', cost: 7000 })).toThrow(/not approved/);
  });
  it('says so when the asset is covered, and saves money only when the claim is accepted', () => {
    const cover = run('warranties', 'sara', 'save', { type: 'Warranty', assetId: 'A1', provider: 'Acme', startDate: '2026-01-01', endDate: '2027-01-01', coverage: 'Parts and labour', certificate: PHOTO });
    const job = run('work-orders', 'sara', 'raise', { assetId: 'A1', type: 'Repair', priority: 'High', assignedTo: 'Contractor', problem: 'Screen' });
    expect(job.covered).toMatch(/do not pay/);
    const claim = run('warranties', 'sara', 'claim', { id: cover.id, assetId: 'A1', workOrderId: job.id, amount: 500, problem: 'Screen' }).id;
    expect(one('warranty_claims', claim).savedAmount).toBe(0);
    run('warranties', 'sara', 'claim-result', { id: claim, result: 'Accepted', savedAmount: 450 });
    expect(one('warranty_claims', claim).savedAmount).toBe(450);
  });
});

describe('maintenance plans', () => {
  const boat = (id: string, meter: number) => add(id, { cat: 'Boats', group: 'Boats', meterType: 'engine hours', meterValue: meter });
  const save = (extra: Row = {}) => run('maintenance', 'sara', 'save', { name: 'Engine service', appliesTo: 'All boats', trigger: 'Every N engine hours', interval: 100, warnBefore: 10, checklist: 'Oil', assignedTo: 'Sara Ali', ...extra });
  const daily = (today: string) => dailyWork(systemCommand(db, Object.values(who), `${today}T01:00:00Z`, today));
  it('makes the job when the meter says so, once, and starts again after it is done', () => {
    boat('B1', 500); boat('B2', 20);
    save();
    expect(daily(TODAY).jobs).toBe(0);
    run('register', 'sara', 'meter', { id: 'B1', value: 595 });
    expect(daily(TODAY).jobs).toBe(1);
    expect(daily('2026-12-24').jobs).toBe(0);
    const job = jobRows(db)[0];
    expect(job.assetId).toBe('B1');
    run('work-orders', 'sara', 'done', { id: job.id, resolution: 'Oil changed' });
    expect(daily('2026-12-25').jobs).toBe(0);
    expect(() => run('register', 'sara', 'meter', { id: 'B1', value: 10 })).toThrow(/below/);
  });
  it('makes a job by date and picks up an asset added later', () => {
    boat('B1', 0);
    save({ trigger: 'Every N days', interval: 30, warnBefore: 5 });
    boat('B2', 0);
    daily(TODAY);
    expect(queryAll(db, 'maintenance_plan_assets')).toHaveLength(2);
    expect(daily('2027-01-20').jobs).toBe(2);
    expect(daily('2027-01-20').jobs).toBe(0);
  });
});

describe('register', () => {
  const form = { name: 'Rope 60m', category: SAFETY, criticality: 'A · life-safety or core', location: 'Building 3 · Store', purchaseDate: '2026-12-01', purchaseCost: 900 };
  it('needs a photo, gives a tag and keeps an empty tag empty', () => {
    expect(() => run('register', 'sara', 'create', form)).toThrow(/photo/);
    expect(run('register', 'sara', 'create', { ...form, photos: PHOTO }).tag).toBe('LS-0001');
    expect(run('register', 'sara', 'create', { ...form, photos: PHOTO }).tag).toBe('LS-0002');
    add('N1'); add('N2');
    run('register', 'sara', 'edit', { ...form, id: 'N1', category: 'Furniture', location: 'Building 3 · Office 2' });
    run('register', 'sara', 'edit', { ...form, id: 'N2', category: 'Furniture', location: 'Building 3 · Office 2' });
    expect(queryById(db, 'assets', 'N1')!.assetTag).toBeNull();
    expect(() => run('register', 'sara', 'edit', { ...form, id: 'N2', assetTag: 'ls-0001' })).toThrow(/already has the tag/);
  });
  it('turns a draft into an asset with its photo', () => {
    const draft = run('register', 'sara', 'draft', { name: 'Tent', photos: PHOTO }).id;
    const made = run('register', 'sara', 'create', { ...form, id: draft, category: 'Camping' });
    expect(queryAll(db, 'asset_records').filter(row => row.kind === 'asset-draft')).toHaveLength(0);
    expect(queryAll(db, 'asset_files').map(row => row.recordId)).toEqual([made.id]);
  });
  it('moves inside a site at once and to another site after approval', () => {
    run('register', 'sara', 'move', { id: 'A1', location: 'Building 3 · Office 9', reason: 'New desk' });
    expect(asset().location).toBe('Building 3 · Office 9');
    const sent = run('register', 'sara', 'move', { id: 'A1', location: 'Building 5 · Office 1', reason: 'New team' });
    expect(sent.waiting).toBe(true);
    expect(asset().location).toBe('Building 3 · Office 9');
    run('approvals', 'head', 'approve', { id: approvalOf('A1').id });
    expect(asset().location).toBe('Building 5 · Office 1');
  });
  it('finds an asset by the address a scanner types', () => {
    saveRow(db, 'assets', 'A1', { assetTag: 'TL-001' });
    expect(findAsset(db, 'https://erp.example/assets/view/TL-001')?.id).toBe('A1');
    expect(findAsset(db, 'tl-001')?.id).toBe('A1');
    expect(findAsset(db, 'nothing')).toBeUndefined();
  });
  it('imports all rows or none', () => {
    const good = { name: 'Chair', category: 'Furniture', location: 'Building 3' };
    expect(() => run('register', 'sara', 'import', { rows: [good, { ...good, category: 'Wrong' }] })).toThrow(/Row 3/);
    expect(queryAll(db, 'assets')).toHaveLength(1);
    expect(run('register', 'sara', 'import', { rows: [good, good] }).count).toBe(2);
  });
  it('cleans once, keeps the old values, deletes nothing and is the manager\'s to run', () => {
    saveRow(db, 'assets', 'A1', { assignedEmp: 'نعم', location: 'مبنى 3 مكتب 2' });
    const steps = ['location', 'group', 'assetTag', 'assignedEmp'];
    expect(() => run('register', 'sara', 'cleanup', { steps })).toThrow(/Only the/);
    const { id } = run('register', 'head', 'cleanup', { steps });
    expect(queryAll(db, 'assets')).toHaveLength(1);
    const lines = queryAll(db, 'asset_audit_log').filter(row => row.correlationId === id);
    expect(lines.find(row => row.field === 'assignedEmp')?.oldValue).toBe('نعم');
    expect(() => run('register', 'head', 'cleanup', { steps })).toThrow(/nothing left/);
  });
});

describe('disposal and stock count', () => {
  it('needs the manager, then the record, and only then leaves the register', () => {
    const send = (as: Who = 'sara') => run('disposal', as, 'save', { assetId: 'A1', reason: 'Damaged beyond repair', method: 'Sell', explanation: 'Broken', photos: PHOTO }).id;
    const id = send();
    expect(approvalOf(id).stage).toBe('Assets manager');
    expect(() => run('disposal', 'sara', 'record', { id, date: TODAY, saleValue: 100 })).toThrow(/approved/);
    expect(() => run('approvals', 'sara', 'approve', { id: approvalOf(id).id })).toThrow();
    run('approvals', 'head', 'approve', { id: approvalOf(id).id });
    expect(asset().status).toBe('Active');
    run('disposal', 'sara', 'record', { id, date: TODAY, saleValue: 100 });
    expect(assetStage(asset())).toBe('Disposed');
    expect(() => run('register', 'sara', 'quarantine', { id: 'A1', reason: 'x' })).toThrow(/left the register/);
  });
  it('counts by tag, finds the wrong place and calls the rest missing on closing', () => {
    add('A2'); add('A3', { location: 'Building 9 · Hall' });
    const { id, count } = run('stock-count', 'sara', 'start', { sites: ['Building 3'], counters: ['Sara Ali'], startDate: TODAY, finishBy: '2026-12-30' });
    expect(count).toBe(2);
    expect(run('stock-count', 'sara', 'count', { tag: 'A1', foundAt: 'Building 3 · Office 5' }).status).toBe('Found');
    expect(run('stock-count', 'sara', 'count', { tag: 'A3', foundAt: 'Building 3' }).status).toBe('Wrong place');
    expect(() => run('stock-count', 'sara', 'close', { id })).toThrow(/not counted/);
    expect(run('stock-count', 'sara', 'close', { id, confirm: true }).missing).toBe(1);
    expect(tableRows(db, 'asset_stock_count_lines').find(row => row.assetId === 'A2')?.status).toBe('Missing');
  });
});

describe('figures', () => {
  it('leaves health empty when too little is known', () => {
    expect(healthScore(healthParts({ name: 'x' }, TODAY, 0, undefined))).toBeNull();
    const score = healthScore(healthParts({ condition: 'Good', purchaseDate: '2025-01-01', expectedLife: 2030, purchaseCost: 1000 }, TODAY, 100, 0));
    expect(score).toBeGreaterThan(40);
    expect(score).toBeLessThanOrEqual(100);
  });
  it('builds every report', () => {
    const id = issued();
    expect(itemsOut(one('asset_requests', id))).toHaveLength(1);
    const jobs = jobRows(db);
    for (const { name } of REPORTS) {
      const table = reportTable(name, { today: TODAY, now: `${TODAY}T08:00:00Z`, jobs, assets: assetRows(db, jobs, `${TODAY}T08:00:00Z`), counts: [], lines: [] });
      expect(table.headers.length, name).toBeGreaterThan(1);
      for (const line of table.rows) expect(line).toHaveLength(table.headers.length);
    }
  });
});
