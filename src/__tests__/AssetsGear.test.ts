import { readFileSync } from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ASSET_AREAS } from '@/lib/asset-care-commands';
import { parseSizes, serialsFrom } from '@/lib/asset-gear-rules';
import { qrAddress, qrOf, qrPayload, qrSvg } from '@/lib/asset-qr';
import { SAFETY, type Row } from '@/lib/asset-rules';
import { assetRows, type Account, type AssetCommand } from '@/lib/asset-server';
import { ensureARBankFASchema, ensureAssetWorkflowSchema, queryAll } from '@/lib/db';
import { saveRow, tableRows } from '@/lib/marketing-server';
import { ASSET_READ_ONLY, BRIDGE_TABLES } from '@/lib/table-access';

/* Assets & Gear (31 Dec 2026): a delivery registered in one go, a QR code for every item, and the Finance link. */

const TODAY = '2026-12-31';
let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let db: Database;
let schema: string[];
const sara: Account = { username: 'sara', name: 'Sara Ali', role: 'Employee', dept: 'Assets', email: 'sara@x.ae' };

function run(area: string, action: string, body: Row) {
  const cmd: AssetCommand = { db, user: sara, username: 'sara', actorName: sara.name, now: `${TODAY}T08:00:00.000Z`, today: TODAY, action, body, staff: true, manager: false, covering: [], accounts: [sara], alerts: [] };
  db.run('BEGIN');
  try { const result = ASSET_AREAS[area](cmd); db.run('COMMIT'); return result.body as Row & { id: string }; } catch (cause) { db.run('ROLLBACK'); throw cause; }
}
const delivery = (extra: Row = {}) => run('gear', 'bulk', {
  name: 'Climbing harness', category: SAFETY, activity: 'Climbing', sizes: 'S 2, M 3, L 1', maker: 'Petzl', model: 'Corax', serialFrom: '24C0091', supplier: 'Adventure HQ', invoiceNo: 'INV-1',
  purchaseDate: '2026-11-01', unitCost: '420', madeOn: '2026-10-01', useLimit: '300', usefulLife: '10', material: 'Textile or plastic', location: 'Climbing store · shelf C2', address: 'https://erp.fac.ae', ...extra,
});

beforeAll(async () => {
  SQL = await initSqlJs({ locateFile: (file: string) => path.join(process.cwd(), 'node_modules/sql.js/dist', file) });
  const source = readFileSync(path.join(process.cwd(), 'src/lib/db.ts'), 'utf8');
  schema = ['employees', 'assets', 'asset_requests', 'asset_inspections', 'asset_history', 'work_orders', 'inspection_templates', 'warranties', 'service_contracts', 'asset_tags', 'hr_employee_profiles']
    .map(name => source.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${name} \\([\\s\\S]*?\\);?\``))![0].replace(/`$/, ''));
});
beforeEach(() => {
  db = new SQL.Database();
  schema.forEach(sql => db.run(sql));
  ensureARBankFASchema(db);
  ensureAssetWorkflowSchema(db);
});

describe('the rules of a delivery', () => {
  it('reads sizes and counts, and says what is wrong', () => {
    expect(parseSizes('S 30, M 45, L 25').sizes).toEqual([{ size: 'S', count: 30 }, { size: 'M', count: 45 }, { size: 'L', count: 25 }]);
    expect(parseSizes('53-61 12').sizes).toEqual([{ size: '53-61', count: 12 }]);
    expect(parseSizes('20').sizes).toEqual([{ size: '', count: 20 }]);
    expect(parseSizes('Large').error).toMatch(/no count/);
  });
  it('counts serial numbers up and keeps their width', () => {
    expect(serialsFrom('24C0098', 3)).toEqual(['24C0098', '24C0099', '24C0100']);
    expect(serialsFrom('', 2)).toEqual(['', '']);
  });
});

describe('QR codes', () => {
  it('never puts this computer’s own address in a code', () => {
    expect(qrAddress('', 'http://localhost:3405')).toBe('');
    expect(qrAddress('https://erp.fac.ae/', '')).toBe('https://erp.fac.ae/assets/view');
    expect(qrPayload('LS-0001', 'https://erp.fac.ae/assets/view')).toBe('https://erp.fac.ae/assets/view/LS-0001');
  });
  it('draws a real code as an SVG', () => {
    const svg = qrSvg('https://erp.fac.ae/assets/view/LS-0001');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('<path');
  });
});

describe('registering a delivery in one go', () => {
  it('makes one batch, one asset for every item with its size, serial and tag, and a QR code for each', () => {
    const made = delivery();
    expect(made.count).toBe(6);
    const batch = tableRows(db, 'asset_batches')[0];
    expect(batch).toMatchObject({ ref: 'BAT-0001', qty: 6, totalCost: 2520, supplier: 'Adventure HQ' });
    const items = tableRows(db, 'assets').filter(asset => asset.batchId === batch.id).sort((a, b) => String(a.assetTag).localeCompare(String(b.assetTag)));
    expect(items).toHaveLength(6);
    expect(items.map(asset => asset.size)).toEqual(['S', 'S', 'M', 'M', 'M', 'L']);
    expect(items.map(asset => asset.serialNo)).toEqual(['24C0091', '24C0092', '24C0093', '24C0094', '24C0095', '24C0096']);
    expect(new Set(items.map(asset => asset.assetTag)).size).toBe(6);
    expect(items.every(asset => asset.isLifeSafety === 1 && asset.usefulLife === 10 && asset.material === 'Textile or plastic')).toBe(true);
    for (const asset of items) {
      const code = qrOf(db, String(asset.id))!;
      expect(code.payload).toBe(`https://erp.fac.ae/assets/view/${asset.assetTag}`);
      expect(String(code.svg)).toContain('<svg');
      expect(asset.qrData).toBe(code.payload);
    }
  });
  it('sends the gear fields to the pages', () => {
    delivery();
    const row = assetRows(db, [], `${TODAY}T08:00:00.000Z`).find(asset => asset.serialNo === '24C0091')!;
    expect(row).toMatchObject({ size: 'S', activity: 'Climbing', invoiceNo: 'INV-1', usefulLife: 10 });
    expect(row.batchId).toBeTruthy();
  });
  it('saves nothing when one line is wrong', () => {
    saveRow(db, 'assets', 'OLD', { name: 'Old harness', serialNo: '24C0093', status: 'Active' });
    expect(() => delivery()).toThrow(/24C0093 is already in the register/);
    expect(tableRows(db, 'asset_batches')).toHaveLength(0);
    expect(queryAll(db, 'assets')).toHaveLength(1);
    expect(() => delivery({ sizes: '', qty: '501' })).toThrow(/valid number of items/);
    expect(() => delivery({ purchaseDate: '2027-05-01' })).toThrow(/future/);
  });
  it('makes codes for assets saved before, and keeps one code while nothing changes', () => {
    saveRow(db, 'assets', 'A1', { name: 'Radio', assetTag: 'RD-0001', status: 'Active' });
    run('gear', 'qr', { ids: ['A1'], address: 'https://erp.fac.ae' });
    run('gear', 'qr', { ids: ['A1'], address: 'https://erp.fac.ae' });
    expect(queryAll(db, 'asset_qr_codes').filter(code => code.assetId === 'A1')).toHaveLength(1);
  });
});

describe('the Finance link', () => {
  beforeEach(() => {
    saveRow(db, 'assets', 'A1', { name: 'Kayak', assetTag: 'BT-0001', status: 'Active', purchaseCost: 3400 });
    saveRow(db, 'assets', 'A2', { name: 'Kayak', assetTag: 'BT-0002', status: 'Active', purchaseCost: 3400 });
    db.run("INSERT INTO fixed_assets (id, assetNo, name, purchaseCost) VALUES ('FA1', 'FA-0001', 'Kayak', 3400)");
  });
  it('joins one asset to one Finance asset, and refuses a second', () => {
    run('gear', 'link-finance', { id: 'A1', fixedAssetId: 'FA-0001' });
    expect(queryAll(db, 'assets').find(asset => asset.id === 'A1')?.fixedAssetId).toBe('FA1');
    expect(() => run('gear', 'link-finance', { id: 'A2', fixedAssetId: 'FA1' })).toThrow(/already joined/);
    run('gear', 'unlink-finance', { id: 'A1' });
    expect(queryAll(db, 'assets').find(asset => asset.id === 'A1')?.fixedAssetId).toBeNull();
  });
});

describe('the new registers', () => {
  it('are read through the Assets pages only', () => {
    for (const table of ['asset_batches', 'asset_qr_codes']) {
      expect(BRIDGE_TABLES).toContain(table);
      expect(ASSET_READ_ONLY).toContain(table);
    }
  });
});
