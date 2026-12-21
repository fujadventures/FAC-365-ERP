// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

/*
 * erp.db must never be silently replaced by an empty database. These tests
 * point the data folder at a temp directory and check that a damaged,
 * empty or missing-with-backup database stops the server instead.
 */

let dir = '';
let previous: string | undefined;

async function freshDb() {
  // State lives on globalThis so every route bundle shares one instance;
  // clear it so each test opens from disk again.
  delete (globalThis as unknown as { __erpDbState?: unknown }).__erpDbState;
  vi.resetModules();
  return import('@/lib/db');
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'erp-db-'));
  previous = process.env.ERP_DATA_DIR;
  process.env.ERP_DATA_DIR = dir;
});

afterEach(() => {
  delete (globalThis as unknown as { __erpDbState?: unknown }).__erpDbState;
  if (previous === undefined) delete process.env.ERP_DATA_DIR; else process.env.ERP_DATA_DIR = previous;
  vi.resetModules();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('Database open safety', () => {
  it('refuses a file that is not a database and leaves it and its backup untouched', async () => {
    const dbFile = path.join(dir, 'erp.db');
    const junk = Buffer.from('this is not a sqlite file, but it is the only copy we have');
    fs.writeFileSync(dbFile, junk);
    fs.writeFileSync(`${dbFile}.bak`, junk);
    const { getDb, saveDb } = await freshDb();
    await expect(getDb()).rejects.toThrow(/could not be opened/);
    saveDb(); // nothing loaded, so nothing may be written
    expect(fs.readFileSync(dbFile)).toEqual(junk);
    expect(fs.readFileSync(`${dbFile}.bak`)).toEqual(junk);
  });

  it('refuses a zero-byte erp.db', async () => {
    fs.writeFileSync(path.join(dir, 'erp.db'), '');
    const { getDb } = await freshDb();
    await expect(getDb()).rejects.toThrow(/empty/);
  });

  it('refuses to start empty when erp.db is missing but a backup exists', async () => {
    fs.writeFileSync(path.join(dir, 'erp.db.bak'), 'backup bytes');
    const { getDb } = await freshDb();
    await expect(getDb()).rejects.toThrow(/missing/);
    expect(fs.existsSync(path.join(dir, 'erp.db'))).toBe(false);
    expect(fs.readFileSync(path.join(dir, 'erp.db.bak'), 'utf8')).toBe('backup bytes');
  });

  it('still creates a new database on a clean install and reopens it', async () => {
    let mod = await freshDb();
    const db = await mod.getDb();
    db.run(`INSERT INTO employees (id, name) VALUES ('E900', 'Test Person')`);
    mod.saveDb();
    mod = await freshDb();
    const reopened = await mod.getDb();
    const rows = reopened.exec(`SELECT name FROM employees WHERE id = 'E900'`);
    expect(rows[0]?.values[0][0]).toBe('Test Person');
  });
});
