import { beforeEach, describe, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/finance/letters/route';

const state = vi.hoisted(() => ({ db: null as Database | null }));

vi.mock('@/lib/db', async load => ({ ...await load<typeof import('@/lib/db')>(), getDb: async () => state.db, saveDb: vi.fn() }));
vi.mock('@/lib/auth', () => {
  const authenticate = async () => ({ username: 'fin', user: { username: 'fin', name: 'Fin Officer', role: 'Employee', dept: 'Finance' } });
  return { authenticate, authenticateCsrf: authenticate };
});
vi.mock('@/app/api/sync/store', () => ({ bumpDataStamp: vi.fn() }));

const rows = (sql: string) => state.db!.exec(sql)[0]?.values || [];

async function issue(subject: string) {
  const response = await POST(new NextRequest('http://localhost/api/finance/letters', {
    method: 'POST',
    body: JSON.stringify({ requestId: 'FR-1', subject, recipient: 'Vendor', body: '<p>Ref: {{LETTER_NO}}</p>', date: '2026-12-24' }),
  }));
  expect(response.status).toBe(201);
  return (await response.json()).letter as { id: string; letterNo: string; body: string };
}

describe('Finance official letter number', () => {
  beforeEach(async () => {
    const SQL = await initSqlJs();
    state.db = new SQL.Database();
    state.db.run(`CREATE TABLE admin_letters (id TEXT PRIMARY KEY, refNo TEXT, letterNo TEXT, subject TEXT, recipient TEXT,
      body TEXT, category TEXT, status TEXT, date TEXT, createdBy TEXT, signature TEXT, notes TEXT, attachments TEXT, comments TEXT)`);
  });

  it('shows the same number on the letter, on screen and in the register', async () => {
    const letter = await issue('Payment confirmation');
    expect(letter.letterNo).toBe('FAC-LTR-OUT-2026-00001');
    expect(rows('SELECT letterNo, body FROM admin_letters')).toEqual([[letter.letterNo, `<p>Ref: ${letter.letterNo}</p>`]]);
  });

  it('uses one number per letter, with no gaps', async () => {
    const numbers = [(await issue('First')).letterNo, (await issue('Second')).letterNo];
    expect(numbers).toEqual(['FAC-LTR-OUT-2026-00001', 'FAC-LTR-OUT-2026-00002']);
    expect(rows('SELECT COUNT(*) FROM fac_document_numbers')).toEqual([[2]]);
  });
});
