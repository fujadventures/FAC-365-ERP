import { readFileSync } from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ASSET_AREAS as ASSET_HANDLERS } from '@/lib/asset-care-commands';
import { damageCost, insuranceOn, tripAt, vehicleFacts, WHO_PAYS } from '@/lib/asset-care-rules';
import { dailyWork, systemCommand } from '@/lib/asset-jobs';
import { noticesOf } from '@/lib/asset-alerts';
import { leaversOf, returnBlock } from '@/lib/asset-holders';
import { assetStage, completeness, coverFor, custodyId, custodyOf, expiryStage, jobLate, NOT_CHECKED, planAssets, safetyWarnings, healthParts, healthScore, itemsOf, itemsOut, plusDays, quarantineReason, REPORTS, reportTable, retireDate, SAFETY, type Row } from '@/lib/asset-rules';
import { approvalRows, assetDoors, assetRecords, assetRows, coverRows, findAsset, isAssetsStaff, jobRows, type Account, type AssetCommand } from '@/lib/asset-server';
import { departmentApiDenial } from '@/lib/access-policy';
import { ensureAssetWorkflowSchema, ensureTrainingSchema, queryAll, queryById } from '@/lib/db';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { putRow } from '@/lib/project-records';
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
  it('finds the line manager in the accounts register when the login leaves it out', () => {
    db.run('CREATE TABLE IF NOT EXISTS erp_users (username TEXT PRIMARY KEY, managerUsername TEXT)');
    db.run("INSERT INTO erp_users (username, managerUsername) VALUES ('omar', 'lead')");
    const { managerUsername: _left, ...omar } = who.omar;
    const cmd = { ...command('sara', 'save', { tripName: 'Ridge hike', assetIds: ['A1'], requiredDate: '2026-12-24', returnDate: '2026-12-26', empName: 'Omar Guide' }), accounts: [who.sara, who.head, omar, who.lead] };
    const { id } = ASSET_HANDLERS.requests(cmd).body as { id: string };
    expect(approvalOf(id)).toMatchObject({ stage: 'Supervisor', currentApprover: 'lead' });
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

describe('what ends soon', () => {
  const cover = (extra: Row = {}) => run('warranties', 'sara', 'save', { type: 'Insurance', provider: 'Insurer', assetId: 'A1', startDate: '2026-01-01', endDate: '2027-01-15', certificate: PHOTO, ...extra }).id;
  const daily = (today = TODAY) => { const cmd = systemCommand(db, Object.values(who), `${today}T08:00:00.000Z`, today); const result = dailyWork(cmd); return { ...result, alerts: cmd.alerts }; };
  it('steps through 60, 30 and 7 days and the end', () => {
    const at = (days: number) => expiryStage(plusDays(TODAY, days), TODAY);
    expect([61, 60, 45, 30, 8, 7, 0, -1].map(at)).toEqual([null, 60, 60, 30, 30, 7, 7, 0]);
    expect(expiryStage('', TODAY)).toBeNull();
  });
  it('also tells a manager who sits outside the department', () => {
    cover();
    const boss = { username: 'boss', name: 'Badr Boss', role: 'Manager', dept: 'Management', email: 'boss@x.ae' };
    const cmd = systemCommand(db, [who.title, boss], `${TODAY}T08:00:00.000Z`, TODAY);
    dailyWork(cmd);
    expect(cmd.alerts.filter(alert => /Ending soon/.test(alert.title)).flatMap(alert => alert.users)).toEqual(['title', 'boss']);
  });
  it('tells the team once for each step, and again after a renewal', () => {
    const id = cover();
    const first = daily();
    expect(first.notices).toBe(1);
    expect(first.alerts.filter(alert => /Ending soon/.test(alert.title)).flatMap(alert => alert.users)).toEqual(['sara', 'head', 'title']);
    expect(daily()).toMatchObject({ notices: 0, alerts: [] });
    expect(daily('2027-01-10').notices).toBe(1);
    run('warranties', 'sara', 'renew', { id, endDate: '2028-01-15' });
    expect(daily('2027-01-11').notices).toBe(0);
    expect(daily('2027-12-01').notices).toBe(1);
  });
  it('never takes an insurance or a registration for a repair cover', () => {
    cover(); cover({ type: 'Registration' });
    expect(coverFor(coverRows(db), asset(), TODAY)).toBeUndefined();
    expect(asset().warrantyEnd).toBeFalsy();
    expect(() => run('warranties', 'sara', 'claim', { id: cover(), assetId: 'A1', amount: 100, problem: 'x' })).toThrow(/repair claims/);
    expect(() => cover({ type: 'Registration', group: 'Vehicles' })).toThrow(/one asset/);
    expect(() => cover({ type: 'Warranty' })).toThrow(/coverage/);
  });
  it('warns before life-safety gear reaches its limit, and stops once it is quarantined', () => {
    const gear = (extra: Row) => ({ id: 'S', name: 'Harness', group: SAFETY, isLifeSafety: 1, status: 'Active', lastInspected: '2026-10-01', useLimit: 100, ...extra });
    expect(safetyWarnings(gear({ usageCount: 79 }), TODAY)).toEqual([]);
    expect(safetyWarnings(gear({ usageCount: 80 }), TODAY)[0].text).toBe('80 of 100 uses');
    expect(safetyWarnings(gear({ usageCount: 100 }), TODAY)).toEqual([]);
    expect(safetyWarnings(gear({ lastInspected: '2026-01-10' }), TODAY)[0].text).toMatch(/12-month check/);
    expect(safetyWarnings({ ...gear({ usageCount: 90 }), group: 'Tools & Equipment', isLifeSafety: 0 }, TODAY)).toEqual([]);
  });
  it('sends a late job to the manager and to its person, again after a week', () => {
    const id = run('work-orders', 'sara', 'raise', { assetId: 'A1', problem: 'Pump', type: 'Repair', priority: 'High', assignedTo: 'Omar Guide' }, '2026-12-17').id;
    expect(jobLate(one('work_orders', id), TODAY)).toBe(true);
    const late = daily().alerts.filter(alert => /late/i.test(alert.title));
    expect(late.flatMap(alert => alert.users).sort()).toEqual(['head', 'omar']);
    expect(daily('2026-12-24').notices).toBe(0);
    expect(daily('2026-12-30').notices).toBeGreaterThan(0);
  });
  it('keeps quiet about things that ended long ago', () => {
    expect(noticesOf({ today: TODAY, assets: [], jobs: [], leavers: [], covers: [{ id: 'W', group: 'IT', endDate: '2024-01-01', status: 'Active' }] })).toEqual([]);
  });
});

describe('custody', () => {
  const ARABIC = 'عمر المرشد';
  const held = (id = 'H1', extra: Row = {}) => add(id, { custodian: ARABIC, assignedTo: ARABIC, assignedEmp: 'نعم', ...extra });
  const link = () => run('custody', 'sara', 'link', { name: ARABIC, empId: 'E3' });
  const answer = (id = 'H1') => custodyOf(asset(id), assetRecords(db, 'custody').find(row => row.id === custodyId(id)));
  it('counts an Arabic name only after somebody linked it', () => {
    held();
    expect(() => run('custody', 'omar', 'confirm', { ids: ['H1'] })).toThrow(/not in your name/);
    link();
    run('custody', 'omar', 'confirm', { ids: ['H1'] });
    expect(answer()).toBe('Confirmed');
    expect(() => run('custody', 'lead', 'confirm', { ids: ['H1'] })).toThrow(/not in your name/);
  });
  it('tells the team when the holder does not have it, and changes no holder', () => {
    held(); link();
    expect(() => run('custody', 'omar', 'deny', { ids: ['H1'] })).toThrow(/Say where/);
    const result = run('custody', 'omar', 'deny', { ids: ['H1'], note: 'Given to the store' });
    expect((result.alerts as { users: string[] }[]).flatMap(alert => alert.users)).toEqual(['sara', 'head', 'title']);
    expect(answer()).toBe('Not with them');
    expect(asset('H1').custodian).toBe(ARABIC);
  });
  it('asks once for all assets of a person, and a new holder starts again', () => {
    held(); held('H2'); link();
    const asked = run('custody', 'sara', 'ask', { people: ['E3'] });
    expect((asked.alerts as { users: string[] }[]).flatMap(alert => alert.users)).toEqual(['omar']);
    expect(answer()).toBe('Waiting for an answer');
    run('custody', 'sara', 'handover', { ids: ['H1'], person: 'Lina Lead', reason: 'New job' });
    expect(answer()).toBe('Not asked');
    expect(asset('H1')).toMatchObject({ custodian: 'Lina Lead', assignedEmp: 'E4' });
  });
  it('takes an asset back without putting a broken one back in use', () => {
    held('H1', { status: 'Under Repair' });
    const before = assetStage(asset('H1'));
    run('custody', 'sara', 'handover', { ids: ['H1'], reason: 'Leaving' });
    expect(assetStage(asset('H1'))).toBe(before);
    expect(asset('H1').custodian).toBeFalsy();
    issued();
    expect(() => run('custody', 'sara', 'handover', { ids: ['A1'], reason: 'x' })).toThrow(/trip/);
  });
  it('stops HR from clearing a leaver who still holds assets or whose name is unknown', () => {
    expect(returnBlock(db, 'E3')).toBe('');
    held();
    expect(returnBlock(db, 'E3')).toMatch(/no Arabic name/);
    link();
    expect(returnBlock(db, 'E3')).toMatch(/still assigned.*Asset H1/);
    run('custody', 'sara', 'handover', { ids: ['H1'], reason: 'Leaving' });
    expect(returnBlock(db, 'E3')).toBe('');
  });
  it('knows who is leaving, but not from a request the manager has not seen', () => {
    db.run('CREATE TABLE hr_service_requests (id TEXT, empId TEXT, type TEXT, status TEXT)');
    db.run("INSERT INTO hr_service_requests VALUES ('R1','E3','Resignation','Pending')");
    expect(leaversOf(db)).toEqual([]);
    db.run("UPDATE hr_service_requests SET status = 'Manager Approved'");
    expect(leaversOf(db)).toMatchObject([{ empId: 'E3', why: 'Resignation approved' }]);
    db.run("UPDATE employees SET status = 'Inactive' WHERE id = 'E4'");
    expect(leaversOf(db)).toHaveLength(2);
  });
});

describe('data complete and ready plans', () => {
  it('asks for a serial number only where there is one, and does not trust the imported condition', () => {
    const chair = { id: 'C', name: 'Chair', cat: 'Furniture', group: 'Furniture', status: 'Active', condition: 'Good', location: 'Building 3 · Office 2', custodian: 'X', purchaseDate: '2025-01-01', purchaseCost: 10 };
    expect(completeness(chair, true, []).missing).toEqual(['Condition checked']);
    expect(completeness({ ...chair, conditionAt: TODAY }, true, []).score).toBe(100);
    expect(completeness({ ...chair, name: 'Van', group: 'Vehicles' }, true, []).missing).toEqual(['Condition checked', 'Serial number', 'Registration', 'Insurance']);
    expect(completeness({ ...chair, name: 'Kayak', group: 'Boats' }, true, []).missing).toEqual(['Condition checked']);
  });
  it('fills only what was typed and refuses a serial number twice', () => {
    add('A2', { serialNo: 'SN-1' });
    expect(() => run('register', 'sara', 'fill', { id: 'A1' })).toThrow(/photo/);
    expect(() => run('register', 'sara', 'fill', { id: 'A1', serialNo: 'sn-1' })).toThrow(/already has/);
    run('register', 'sara', 'fill', { id: 'A1', serialNo: 'SN-2' });
    expect(asset()).toMatchObject({ serialNo: 'SN-2', condition: 'Good' });
    expect(asset().conditionAt).toBeFalsy();
    run('register', 'sara', 'fill', { id: 'A1', condition: 'Fair', photos: PHOTO });
    expect(asset()).toMatchObject({ serialNo: 'SN-2', condition: 'Fair', conditionAt: `${TODAY}T08:00:00.000Z` });
  });
  it('finds the air conditioners by name and the boats that have an engine', () => {
    const rows = [{ id: '1', name: 'مكيف سبليت', cat: 'Tools', status: 'Active' }, { id: '2', name: 'Boat', group: 'Boats', status: 'Active' }, { id: '3', name: 'قارب كاياك', group: 'Boats', status: 'Active' }];
    expect(planAssets({ appliesTo: 'All air conditioners' }, rows).map(row => row.id)).toEqual(['1']);
    expect(planAssets({ appliesTo: 'All motor boats' }, rows).map(row => row.id)).toEqual(['2']);
  });
  it('keeps a plan paused until the manual was checked', () => {
    const id = run('maintenance', 'sara', 'save', { name: 'AC', appliesTo: 'One asset', assetId: 'A1', trigger: 'Every N days', interval: 1, checklist: 'Filter', checked: NOT_CHECKED }).id;
    expect(one('maintenance_plans', id)).toMatchObject({ status: 'Paused', makerChecked: NOT_CHECKED });
    expect(() => run('maintenance', 'sara', 'resume', { id })).toThrow(/manual/);
    run('maintenance', 'sara', 'resume', { id, reason: 'Manual p. 4' });
    expect(one('maintenance_plans', id)).toMatchObject({ status: 'Active', makerChecked: 'Yes' });
    const again = { name: 'ac ', appliesTo: 'One asset', trigger: 'Every N days', interval: 5, checklist: 'Filter' };
    expect(() => run('maintenance', 'sara', 'save', { ...again, assetId: 'A1' })).toThrow(/already covers/);
    run('maintenance', 'sara', 'save', { ...again, id, assetId: 'A1' });
    expect(one('maintenance_plans', id)).toMatchObject({ status: 'Active' });
    run('maintenance', 'sara', 'save', { ...again, id, assetId: 'A1', checked: NOT_CHECKED });
    expect(one('maintenance_plans', id)).toMatchObject({ status: 'Paused', makerChecked: NOT_CHECKED });
  });
});

describe('vehicle log', () => {
  const van = (extra: Row = {}) => add('V1', { group: 'Vehicles', name: 'Patrol', ...extra });
  const log = () => assetRecords(db, 'vehicle-log');
  const out = (extra: Row = {}, today = TODAY) => run('vehicles', 'sara', 'trip-out', { assetId: 'V1', driver: 'E3', purpose: 'Wadi visit', startKm: 1000, backBy: today, licenceUntil: '2027-12-01', ...extra }, today).id;

  it('writes a trip with its km and leaves the holder and the status alone', () => {
    van({ custodian: 'Store', assignedTo: 'Store' });
    const id = out();
    expect(log()[0]).toMatchObject({ driver: 'Omar Guide', status: 'Out', startKm: 1000 });
    expect(asset('V1')).toMatchObject({ status: 'Active', custodian: 'Store', meterValue: 1000 });
    expect(() => out({ driver: 'E1' })).toThrow(/already out/);
    expect(() => run('vehicles', 'sara', 'trip-in', { id, endKm: 900 })).toThrow(/below/);
    expect(run('vehicles', 'sara', 'trip-in', { id, endKm: 1120 }).km).toBe(120);
    expect(asset('V1').meterValue).toBe(1120);
    expect(() => run('vehicles', 'sara', 'trip-in', { id, endKm: 1130 })).toThrow(/already ended/);
  });
  it('refuses a driver without a valid licence, and anything that is not a vehicle', () => {
    van();
    expect(() => out({ licenceUntil: '' })).toThrow(/Write the end date/);
    expect(() => out({ licenceUntil: '2026-12-01' })).toThrow(/has ended/);
    expect(assetRecords(db, 'driver')).toHaveLength(0);
    expect(() => out({ assetId: 'A1' })).toThrow(/Only a vehicle/);
    run('vehicles', 'sara', 'licence', { driver: 'E3', until: '2027-01-10' });
    expect(out({ licenceUntil: '' })).toBeTruthy();
  });
  it('refuses a driver whose driving certificate in Training has ended', () => {
    van();
    ensureTrainingSchema(db);
    const course = (id: string, expiryDate: string) => saveRow(db, 'training_certificates', id, { number: id, studentId: 'E3', courseId: 'C1', courseName: 'Off-road driving', duty: 'Driving', expiryDate, status: 'Valid' });
    course('OLD', '2026-01-01');
    expect(() => out()).toThrow(/Off-road driving certificate of Omar Guide ended/);
    course('NEW', '2028-01-01');
    expect(out()).toBeTruthy();
  });
  it('refuses a vehicle that is broken or booked, and blocks issue and disposal while it is out', () => {
    van({ status: 'Under repair' });
    expect(() => out()).toThrow(/cannot go out/);
    saveRow(db, 'assets', 'V1', { status: 'Active' });
    ready({ assetIds: ['V1'], requiredDate: TODAY });
    expect(() => out()).toThrow(/is booked/);
    add('V2', { group: 'Vehicles' });
    out({ assetId: 'V2' });
    expect(() => run('register', 'sara', 'issue', { id: 'V2', person: 'Omar Guide', purpose: 'x', returnDate: '2026-12-25', signature: PNG })).toThrow(/End the trip/);
    expect(() => run('disposal', 'sara', 'save', { assetId: 'V2', reason: 'Past its life', method: 'Sell', explanation: 'Old', photos: PHOTO })).toThrow(/End the trip/);
  });
  it('puts the reading back when a wrong entry is cancelled', () => {
    van({ meterValue: 500 });
    const id = out({ startKm: 520 });
    run('vehicles', 'sara', 'trip-in', { id, endKm: 99999 });
    run('vehicles', 'sara', 'cancel', { id, reason: 'Typed wrong' });
    expect(asset('V1').meterValue).toBe(500);
    expect(vehicleFacts(log(), 'V1', TODAY).km).toBe(0);
    expect(() => run('vehicles', 'sara', 'cancel', { id, reason: 'again' })).toThrow(/cancelled/);
  });
  it('keeps a good reading made during a trip that is cancelled', () => {
    van({ meterValue: 900 });
    const id = out();
    run('vehicles', 'sara', 'fuel', { assetId: 'V1', date: TODAY, litres: 10, cost: 30, km: 1050 });
    run('vehicles', 'sara', 'trip-in', { id, endKm: 99999 });
    run('vehicles', 'sara', 'cancel', { id, reason: 'Typed wrong' });
    expect(asset('V1').meterValue).toBe(1050);
    run('register', 'sara', 'meter', { id: 'V1', value: 1060 });
    const wrong = run('vehicles', 'sara', 'fuel', { assetId: 'V1', date: TODAY, litres: 10, cost: 30, km: 9000 }).id;
    run('vehicles', 'sara', 'cancel', { id: wrong, reason: 'Typed wrong' });
    expect(asset('V1').meterValue).toBe(1060);
  });
  it('takes fuel, also a late receipt, and works out the use', () => {
    van({ meterValue: 1000 });
    const fuel = (extra: Row) => run('vehicles', 'sara', 'fuel', { assetId: 'V1', date: TODAY, litres: 50, cost: 150, ...extra });
    fuel({ km: 1500 });
    fuel({ km: 1000, date: '2026-12-20' });
    expect(asset('V1').meterValue).toBe(1500);
    expect(() => fuel({ km: 1400 })).toThrow(/below/);
    expect(vehicleFacts(log(), 'V1', TODAY)).toMatchObject({ per100: 10, litres: 100, fuelCost: 300 });
  });
  it('finds the driver of a fine from the hour in the UAE, and takes a number once', () => {
    van();
    const id = out({ date: '2026-12-22', time: '08:00', backBy: TODAY });
    run('vehicles', 'sara', 'trip-in', { id, endKm: 1100, date: '2026-12-22', time: '10:00' });
    const second = out({ driver: 'E1', date: '2026-12-22', time: '11:00', startKm: 1150 });
    const fine = (fineNo: string, time: string) => run('vehicles', 'sara', 'fine', { assetId: 'V1', date: '2026-12-22', time, amount: 600, fineNo, note: 'Speed' });
    const made = fine('F1', '09:30');
    expect(made.driver).toBe('Omar Guide');
    expect(made.alerts).toMatchObject([{ users: ['omar'] }]);
    expect(fine('F2', '12:00').driver).toBe('Sara Ali');
    expect(fine('F3', '').driver).toBe('');
    expect(() => fine('f1', '09:30')).toThrow(/already/);
    expect(tripAt(log(), 'V1', '2026-12-22', '2026-12-22T06:30:00.000Z')).toBeUndefined();
    run('vehicles', 'sara', 'fine-paid', { id: made.id });
    expect(vehicleFacts(log(), 'V1', TODAY)).toMatchObject({ unpaid: 2, owed: 1200, unlogged: 50 });
    expect(second).toBeTruthy();
  });
  it('opens one job and one damage record for a damaged vehicle', () => {
    van();
    const id = out();
    expect(() => run('vehicles', 'sara', 'trip-in', { id, endKm: 1010, damaged: 'Yes', note: 'Dent' })).toThrow(/photo/);
    run('vehicles', 'sara', 'trip-in', { id, endKm: 1010, damaged: 'Yes', note: 'Dent', photos: PHOTO });
    expect(jobRows(db)).toHaveLength(1);
    expect(assetRecords(db, 'damage')).toMatchObject([{ person: 'Omar Guide', jobId: jobRows(db)[0].id, ref: 'DM-0001' }]);
    expect(assetStage(asset('V1'))).toBe('Under repair');
  });
  it('tells about licences, parts and late vehicles once, and again after a renewal', () => {
    van();
    out({ licenceUntil: '2027-01-15' });
    run('parts', 'sara', 'save', { name: 'Oil filter', unit: 'Piece', minimum: 2, qty: 1, cost: 20 });
    const daily = (today: string) => { const cmd = systemCommand(db, Object.values(who), `${today}T04:00:00.000Z`, today); dailyWork(cmd); return cmd.alerts.map(alert => alert.title); };
    const first = daily('2026-12-24');
    expect(first).toEqual(expect.arrayContaining(['Driving licence ending soon', 'Your driving licence ending soon', 'Spare parts to order', 'Vehicle not back yet']));
    expect(daily('2026-12-24')).toEqual([]);
    run('vehicles', 'sara', 'licence', { driver: 'E3', until: '2028-01-15' }, '2026-12-24');
    expect(daily('2027-12-01').join()).toMatch(/Driving licence ending soon/);
  });
});

describe('spare parts and fault causes', () => {
  const part = (extra: Row = {}) => run('parts', 'sara', 'save', { name: 'Oil filter', partNo: 'OF-1', unit: 'Piece', minimum: 2, qty: 10, cost: 20, ...extra }).id;
  const stock = (id: string) => assetRecords(db, 'part').find(row => row.id === id)!;
  const job = (extra: Row = {}) => run('work-orders', 'sara', 'raise', { assetId: 'A1', type: 'Repair', priority: 'High', assignedTo: 'Sara Ali', problem: 'Leak', ...extra }).id;

  it('averages the price, and never goes below zero', () => {
    const id = part();
    run('parts', 'sara', 'receive', { id, qty: 10, cost: 30 });
    expect(stock(id)).toMatchObject({ qty: 20, cost: 25 });
    const wo = job();
    expect(() => run('work-orders', 'sara', 'use-part', { id: wo, partId: id, qty: 21 })).toThrow(/Only 20/);
    expect(() => part()).toThrow(/already in the list/);
    run('parts', 'sara', 'count', { id, qty: 18, reason: 'Two broken' });
    expect(stock(id).qty).toBe(18);
    expect(() => run('parts', 'sara', 'stop', { id })).toThrow(/still stock/);
  });
  it('puts the parts on the job once: use, put back, finish', () => {
    const id = part();
    const wo = job();
    run('work-orders', 'sara', 'use-part', { id: wo, partId: id, qty: 3 });
    run('parts', 'sara', 'receive', { id, qty: 7, cost: 50 });
    const [line] = one('work_orders', wo).partsUsed as Row[];
    run('work-orders', 'sara', 'put-back', { id: wo, moveId: line.moveId, qty: 1 });
    expect(stock(id).qty).toBe(15);
    expect(one('work_orders', wo).partsCost).toBe(40);
    expect(() => run('work-orders', 'sara', 'put-back', { id: wo, moveId: line.moveId, qty: 3 })).toThrow(/Only 2/);
    run('work-orders', 'sara', 'done', { id: wo, resolution: 'New filter', cost: 100, cause: 'Normal wear', symptom: 'Leak', remedy: 'Part replaced' });
    expect(one('work_orders', wo)).toMatchObject({ actualCost: 140, cause: 'Normal wear' });
    expect(assetRows(db, jobRows(db), `${TODAY}T09:00:00.000Z`).find(row => row.id === 'A1')!.repairsTotal).toBe(140);
    expect(() => run('work-orders', 'sara', 'put-back', { id: wo, moveId: line.moveId, qty: 1 })).toThrow(/finished/);
  });
  it('keeps the approval rule for parts', () => {
    const id = part({ cost: 3000 });
    expect(() => run('work-orders', 'sara', 'use-part', { id: job({ estimatedCost: 6000 }), partId: id, qty: 1 })).toThrow(/not approved/);
    const small = job();
    expect(() => run('work-orders', 'sara', 'use-part', { id: small, partId: id, qty: 2 })).toThrow(/Edit the estimate/);
    expect(stock(id).qty).toBe(10);
    run('work-orders', 'sara', 'use-part', { id: small, partId: id, qty: 1 });
    expect(() => run('work-orders', 'sara', 'done', { id: small, resolution: 'x', cost: 2500 })).toThrow(/above/);
    const fault = run('work-orders', 'sara', 'report', { assetId: 'A1', problem: 'x', unsafe: 'No' }).id;
    expect(() => run('work-orders', 'sara', 'use-part', { id: fault, partId: id, qty: 1 })).toThrow(/Accept the fault/);
  });
  it('tells who waits for a part when it arrives', () => {
    const id = part({ qty: '' });
    const wo = job();
    run('work-orders', 'head', 'parts', { id: wo, part: 'Oil filter · OF-1 · SP-0001' });
    expect(run('parts', 'head', 'receive', { id, qty: 1, cost: 5 }).alerts).toMatchObject([{ users: ['sara'], title: 'The part you wait for is here' }]);
  });
  it('counts repairs by cause, and says Not known when nobody chose one', () => {
    for (const cause of ['Battery', 'Battery', '']) run('work-orders', 'sara', 'done', { id: job(), resolution: 'x', cost: 10, cause });
    const table = reportTable(REPORTS[6].name, { today: TODAY, now: `${TODAY}T09:00:00.000Z`, assets: tableRows(db, 'assets'), jobs: jobRows(db), lines: [], counts: [] });
    expect(table.headers).toHaveLength(9);
    expect(table.rows.map(row => [row[1], row[4], row[6], row[7]])).toEqual([['Battery', 2, 'Asset A1 · 2 times', 20], ['Not known', 1, '', 10]]);
    expect(() => run('work-orders', 'sara', 'done', { id: job(), resolution: 'x', cause: 'Magic' })).toThrow(/cause/);
  });
});

describe('damage records', () => {
  const rows = () => assetRecords(db, 'damage');
  const insure = (startDate: string, endDate: string) => run('warranties', 'sara', 'save', { type: 'Insurance', provider: 'Insurer', assetId: 'A1', startDate, endDate, certificate: PHOTO });

  it('opens by itself with the person who had it, once', () => {
    const id = issued();
    run('requests', 'sara', 'return', { id, photos: PHOTO, items: [{ assetId: 'A1', condition: 'Damaged', note: 'Cracked' }] });
    expect(rows()).toMatchObject([{ kind: 'Damage', person: 'Omar Guide', what: 'Cracked', jobId: jobRows(db)[0].id }]);
    expect(() => run('damage', 'sara', 'save', { jobId: jobRows(db)[0].id, kind: 'Damage', what: 'x', on: TODAY })).toThrow(/already has/);
  });
  it('also opens when a holder gives something back damaged', () => {
    saveRow(db, 'assets', 'A1', { custodian: 'Omar Guide', assignedTo: 'Omar Guide' });
    run('custody', 'sara', 'handover', { ids: ['A1'], person: '', condition: 'Damaged', reason: 'Broken leg' });
    expect(rows()).toMatchObject([{ person: 'Omar Guide', what: 'Broken leg' }]);
  });
  it('keeps a holder who is no employee, and finds the employee behind a linked name', () => {
    const back = (id: string) => run('custody', 'sara', 'handover', { ids: [id], person: '', condition: 'Damaged', reason: 'Broken' });
    saveRow(db, 'assets', 'A1', { custodian: '\u0633\u0627\u0644\u0645', assignedTo: '\u0633\u0627\u0644\u0645' });
    back('A1');
    const { id, person } = rows()[0];
    expect(person).toBe('\u0633\u0627\u0644\u0645');
    run('damage', 'sara', 'save', { id, kind: 'Damage', what: 'Broken leg', on: TODAY, person, cost: 40 });
    expect(() => run('damage', 'sara', 'save', { id, kind: 'Damage', what: 'x', on: TODAY, person: 'Nobody' })).toThrow(/from the list/);
    run('damage', 'head', 'close', { id, whoPays: WHO_PAYS[0], note: 'x' });
    add('A9', { custodian: '\u0647\u062f\u0649', assignedTo: '\u0647\u062f\u0649' });
    const huda = queryAll(db, 'employees').find(row => row.name === 'Huda Head')!;
    putRow(db, 'asset_records', { id: 'holder:x', kind: 'holder-link', data: JSON.stringify({ name: '\u0647\u062f\u0649', empId: huda.id }), createdAt: TODAY });
    back('A9');
    const own = rows().find(row => row.assetId === 'A9')!;
    expect(own.person).toBe('Huda Head');
    expect(() => run('damage', 'head', 'close', { id: own.id, whoPays: WHO_PAYS[0], note: 'x' })).toThrow(/own/);
  });
  it('refuses to finish a disposal that was asked before the trip', () => {
    add('V1', { group: 'Vehicles' });
    expect(run('parts', 'sara', 'save', { name: 'Fuse', unit: 'Piece', qty: '0' }).id).toBeTruthy();
    run('vehicles', 'sara', 'trip-out', { assetId: 'V1', driver: 'E3', purpose: 'x', startKm: 5, backBy: TODAY, licenceUntil: '2027-12-01' });
    saveRow(db, 'asset_disposals', 'D1', { assetId: 'V1', status: 'Approved', reason: 'Past its life', method: 'Sell' });
    expect(() => run('disposal', 'head', 'record', { id: 'D1', date: TODAY, amount: 10 })).toThrow(/End the trip/);
  });
  it('claims on the insurance of that day, also when it has ended since', () => {
    insure('2025-12-01', '2026-12-10');
    const late = run('damage', 'sara', 'save', { assetId: 'A1', kind: 'Accident', what: 'Hit', on: '2026-12-20' }).id;
    expect(() => run('damage', 'sara', 'claim', { id: late, amount: 900, claimNo: 'C1' })).toThrow(/No insurance/);
    const id = run('damage', 'sara', 'save', { assetId: 'A1', kind: 'Accident', what: 'Hit', on: '2026-12-05', cost: 1000 }).id;
    run('damage', 'sara', 'claim', { id, amount: 900, claimNo: 'C1' });
    expect(() => run('damage', 'head', 'close', { id, whoPays: 'Insurance', note: 'x' })).toThrow(/still waits/);
    expect(() => run('damage', 'sara', 'claim-result', { id, result: 'Paid', amount: 950 })).toThrow(/was for/);
    run('damage', 'sara', 'claim-result', { id, result: 'Paid', amount: 800 });
    expect(() => run('damage', 'sara', 'close', { id, whoPays: 'Insurance', note: 'x' })).toThrow(/Only the/);
    run('damage', 'head', 'close', { id, whoPays: 'Insurance', note: 'Paid' });
    expect(rows().find(row => row.id === id)).toMatchObject({ status: 'Closed', paid: 800, finalCost: 1000 });
    expect(insuranceOn(coverRows(db), asset(), '2026-12-11')).toBeUndefined();
    expect(tableRows(db, 'warranty_claims')).toHaveLength(0);
  });
  it('closes after the asset has left, and never by the person who had it', () => {
    const id = run('damage', 'sara', 'save', { assetId: 'A1', kind: 'Lost', what: 'Gone', on: TODAY, person: 'Huda Head' }).id;
    saveRow(db, 'assets', 'A1', { status: 'Disposed' });
    expect(() => run('damage', 'head', 'close', { id, whoPays: WHO_PAYS[0], note: 'x' })).toThrow(/own/);
    run('damage', 'sara', 'save', { id, kind: 'Lost', what: 'Gone', on: TODAY, person: 'Omar Guide' });
    run('damage', 'head', 'close', { id, whoPays: WHO_PAYS[0], note: 'Old' });
    expect(() => run('damage', 'sara', 'save', { id, kind: 'Lost', what: 'x', on: TODAY })).toThrow(/closed/);
  });
  it('reads the cost from the finished job', () => {
    expect(damageCost({ cost: 50 }, { status: 'Completed', actualCost: 70 })).toBe(70);
    expect(damageCost({ cost: 50 }, { status: 'Open', estimatedCost: 90 })).toBe(50);
  });
});

describe('replacement plan', () => {
  it('keeps the year and the price for several assets, with the history, and goes back to the ERP\'s own year', () => {
    add('A1'); add('A2');
    run('register', 'sara', 'replacement', { ids: ['A1', 'A2'], year: '2029', price: '1500' });
    expect([asset('A1'), asset('A2')].map(row => [row.replaceYear, row.replacePrice, row.purchaseCost])).toEqual([[2029, 1500, 1000], [2029, 1500, 1000]]);
    expect(queryAll(db, 'asset_audit_log').filter(row => row.field === 'replaceYear')).toHaveLength(2);
    expect(assetRows(db, [], `${TODAY}T08:00:00Z`).find(row => row.id === 'A1')).toMatchObject({ replaceYear: 2029, replacePrice: 1500 });
    run('register', 'sara', 'replacement', { ids: ['A1'], year: '', price: '' });
    expect(assetRows(db, [], `${TODAY}T08:00:00Z`).find(row => row.id === 'A1')).not.toHaveProperty('replaceYear');
  });
  it('refuses a wrong year, no asset, and safety gear after its last day', () => {
    add('A1'); safety('S1', { retireBy: '2027-05-01' });
    expect(() => run('register', 'sara', 'replacement', { ids: ['A1'], year: '2020' })).toThrow(/year/i);
    expect(() => run('register', 'sara', 'replacement', { ids: [], year: '2028' })).toThrow(/Choose/);
    expect(() => run('register', 'sara', 'replacement', { ids: ['S1'], year: '2028' })).toThrow(/last day of use/);
  });
});
