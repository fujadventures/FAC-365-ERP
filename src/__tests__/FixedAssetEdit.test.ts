import { beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { queryAll, upsert } from '@/lib/db';

const state = vi.hoisted(() => ({ db: null as Database | null, user: { username: 'h.alkendi', role: 'Manager', dept: 'Finance' } }));
vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const auth = async () => ({ username: state.user.username, user: state.user });
  return { authenticate: auth, authenticateCsrf: auth };
});

import { PATCH } from '@/app/api/fixed-assets/route';

const patch = (body: object) => PATCH(new NextRequest('http://localhost/api/fixed-assets', { method: 'PATCH', body: JSON.stringify(body) }));
const asset = () => queryAll(state.db!, 'fixed_assets')[0];

beforeEach(async () => {
  const SQL = await initSqlJs();
  state.db?.close();
  state.db = new SQL.Database();
  state.db.run(`
    CREATE TABLE chart_of_accounts(id TEXT PRIMARY KEY,code TEXT,name TEXT,type TEXT,isActive INTEGER);
    INSERT INTO chart_of_accounts VALUES('fa','1500','Equipment','Asset',1),('acc','1590','Accumulated depreciation','Asset',1),('dep','6100','Depreciation','Expense',1),('old','6101','Old','Expense',0);
    CREATE TABLE fixed_assets(id TEXT PRIMARY KEY,assetNo TEXT,name TEXT,category TEXT,costCenter TEXT,purchaseDate TEXT,purchaseCost REAL,salvageValue REAL,usefulLife REAL,depreciationMethod TEXT,depreciationRate REAL,accumulatedDepreciation REAL,netBookValue REAL,location TEXT,custodian TEXT,status TEXT,glAssetAccountId TEXT,glDepreciationAccountId TEXT,glAccumDepAccountId TEXT,createdAt TEXT,updatedAt TEXT);
    CREATE TABLE depreciation_runs(id TEXT PRIMARY KEY,status TEXT);
    CREATE TABLE depreciation_lines(id TEXT PRIMARY KEY,runId TEXT,assetId TEXT,depreciationAmount REAL);
  `);
  upsert(state.db, 'fixed_assets', { id: 'FA1', assetNo: 'FA-1', name: 'Kayak trailer', category: 'Vehicles', costCenter: '', purchaseDate: '2026-01-10', purchaseCost: 12000, salvageValue: 0, usefulLife: 5, depreciationMethod: 'StraightLine', depreciationRate: 0, accumulatedDepreciation: 0, netBookValue: 12000, status: 'Active', glAssetAccountId: 'fa', glDepreciationAccountId: '', glAccumDepAccountId: '' });
  state.user = { username: 'h.alkendi', role: 'Manager', dept: 'Finance' };
});

it('lets a Finance manager add the missing GL accounts so depreciation can post', async () => {
  const res = await patch({ id: 'FA1', glDepreciationAccountId: '6100', glAccumDepAccountId: 'acc' });
  expect(res.status).toBe(200);
  expect(asset()).toMatchObject({ glDepreciationAccountId: 'dep', glAccumDepAccountId: 'acc' });
});

it('refuses inactive or wrong-type accounts', async () => {
  expect((await patch({ id: 'FA1', glDepreciationAccountId: 'old' })).status).toBe(400);
  expect((await patch({ id: 'FA1', glDepreciationAccountId: 'fa' })).status).toBe(400);
});

it('keeps GL accounts and cost with Finance managers', async () => {
  state.user = { username: 'clerk', role: 'Employee', dept: 'Finance' };
  expect((await patch({ id: 'FA1', glDepreciationAccountId: 'dep' })).status).toBe(403);
  expect((await patch({ id: 'FA1', purchaseCost: 1 })).status).toBe(403);
  expect((await patch({ id: 'FA1', name: 'Kayak trailer (blue)', custodian: 'Ops store' })).status).toBe(200);
  expect(asset()).toMatchObject({ name: 'Kayak trailer (blue)', custodian: 'Ops store', purchaseCost: 12000 });
});

it('recomputes book value when cost changes before any depreciation', async () => {
  expect((await patch({ id: 'FA1', purchaseCost: 15000 })).status).toBe(200);
  expect(asset()).toMatchObject({ purchaseCost: 15000, netBookValue: 15000 });
  expect((await patch({ id: 'FA1', salvageValue: 20000 })).status).toBe(400);
});

it('locks cost and used accounts once depreciation is posted, but still fills an empty account', async () => {
  state.db!.run("INSERT INTO depreciation_runs VALUES('R','Posted');INSERT INTO depreciation_lines VALUES('L','R','FA1',200)");
  expect((await patch({ id: 'FA1', purchaseCost: 15000 })).status).toBe(409);
  expect((await patch({ id: 'FA1', glAssetAccountId: 'acc' })).status).toBe(409);
  expect((await patch({ id: 'FA1', glDepreciationAccountId: 'dep' })).status).toBe(200);
});

it('ignores draft runs and keeps disposed assets read-only', async () => {
  state.db!.run("INSERT INTO depreciation_runs VALUES('R','Draft');INSERT INTO depreciation_lines VALUES('L','R','FA1',200)");
  expect((await patch({ id: 'FA1', purchaseCost: 13000 })).status).toBe(200);
  state.db!.run("UPDATE fixed_assets SET status='Disposed'");
  expect((await patch({ id: 'FA1', name: 'x' })).status).toBe(409);
});
