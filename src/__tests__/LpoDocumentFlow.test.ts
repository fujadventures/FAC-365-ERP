import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';

/*
 * The signed purchase order is one fact shared by three records: the LPO
 * document, the requisition that raised it, and the person who asked for the
 * purchase. These tests hold that together - including the two ways it used to
 * drift: an uploaded order whose requisition still said "no LPO", and a Finance
 * approval that never reached the document.
 */

const state = vi.hoisted(() => ({ db: null as Database | null }));
vi.mock('@/lib/db', async load => ({
  ...await load<typeof import('@/lib/db')>(),
  getDb: async () => state.db,
  saveDb: vi.fn(),
}));
vi.mock('@/app/api/sync/store', () => ({
  bumpDataStamp: vi.fn(),
  notifications: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/email', () => ({
  isEmailConfigured: () => true,
  sendEmail: vi.fn(async () => ({ success: true })),
}));
vi.mock('@/lib/finance-access', async load => {
  const actual = await load<typeof import('@/lib/finance-access')>();
  return { ...actual, authenticateFinanceCsrf: vi.fn() };
});
vi.mock('@/lib/auth', () => ({
  authenticate: async () => ({ user: { username: 'x' }, username: 'x' }),
  authenticateCsrf: async () => ({ user: { username: 'x' }, username: 'x' }),
}));
vi.mock('@/lib/audit-store', () => ({ writeAudit: vi.fn(async () => undefined) }));

import { attachLpoDocument, findSupplierContact } from '@/lib/lpo-document';
import { ensureWorkflowStore, readWorkflow, writeWorkflow } from '@/lib/finance-workflow-storage';
import { sendEmail } from '@/lib/email';

const file = { name: 'signed-lpo.pdf', data: 'data:application/pdf;base64,' + Buffer.from('%PDF-1.7 signed').toString('base64'), type: 'application/pdf' };
const financeUser = { username: 'h.alkendi', name: 'Halima Al-Kindi', role: 'Manager', dept: 'Finance' };

beforeEach(async () => {
  const SQL = await initSqlJs();
  const db = state.db = new SQL.Database();
  db.run(`
    CREATE TABLE lpos (id TEXT PRIMARY KEY, lpoNo TEXT, desc TEXT, supplier TEXT, amount REAL, dept TEXT,
      date TEXT, status TEXT, invoiceNo TEXT, paymentStatus TEXT, managerApproval TEXT, data TEXT, isDeleted INTEGER);
    CREATE TABLE suppliers (id TEXT PRIMARY KEY, code TEXT UNIQUE, name TEXT, email TEXT, status TEXT);
  `);
  ensureWorkflowStore(db);

  db.run('INSERT INTO lpos (id, lpoNo, supplier, amount, dept, date, status, paymentStatus, managerApproval, data) VALUES (?,?,?,?,?,?,?,?,?,?)', [
    'WF-LPO:procurement:PR-1', 'FAC-LPO-2026-00009', 'Fujairah Stage Trading', 60000, 'Events', '2026-11-14',
    'Generated', 'Pending', 'Approved', JSON.stringify({
      id: 'WF-LPO:procurement:PR-1', lpoNumber: 'FAC-LPO-2026-00009', requestId: 'PR-1', requestTitle: 'Stage hire',
      supplier: 'Fujairah Stage Trading', amount: 60000, dept: 'Events', status: 'Generated', docStatus: 'Generated',
      managerApproval: 'Approved', financeApproval: 'Pending', paymentStatus: 'Pending', requestSubmittedBy: 'a.alkeilani',
    }),
  ]);
  await writeWorkflow('procurement', {
    id: 'PR-1', requester: 'a.alkeilani', title: 'Stage hire', dept: 'Events', status: 'LPO Generated',
    items: [{ name: 'Stage', qty: 1, unitPrice: 60000 }], finApprovedBy: 'h.alkendi', lpoNumber: 'FAC-LPO-2026-00009',
  }, 'a.alkeilani', 0);
  await writeWorkflow('requests', {
    id: 'FR-1', submittedBy: 'arshed', title: 'Laptop', status: 'LPO Created', estimatedAmount: 4000,
    lpoNumber: 'FAC-LPO-2026-00010',
  }, 'arshed', 0);
  db.run("INSERT INTO suppliers (id, code, name, email, status) VALUES ('SUP-1','SUP-0001','Fujairah Stage Trading','orders@stage.ae','Active')");
});
afterEach(() => state.db?.close());

it('attaches the signed document to the LPO and its requisition', async () => {
  const result = await attachLpoDocument({ actor: financeUser, lpoId: 'WF-LPO:procurement:PR-1', file });
  expect(result.ok).toBe(true);

  const db = state.db!;
  const row = db.exec('SELECT status, data FROM lpos WHERE id=?', ['WF-LPO:procurement:PR-1'])[0].values[0];
  const blob = JSON.parse(String(row[1]));
  expect(row[0]).toBe('Uploaded');
  expect(blob.docStatus).toBe('Uploaded');
  expect(blob.attachmentName).toBe('signed-lpo.pdf');
  expect(blob.uploadedBy).toBe('Halima Al-Kindi');

  const requisition = (await readWorkflow('procurement')).find(r => r.id === 'PR-1')!;
  expect(String(requisition.lpoAttachment).startsWith('data:application/pdf;base64,')).toBe(true);
  expect(requisition.lpoAttachmentName).toBe('signed-lpo.pdf');
  /* Procurement moves on goods receipt, not on the document upload. */
  expect(requisition.status).toBe('LPO Generated');
});

it('brings the Finance approval onto the document instead of leaving it Pending', async () => {
  const result = await attachLpoDocument({ actor: financeUser, lpoId: 'WF-LPO:procurement:PR-1', file });
  expect(result.ok && result.financeApproval).toBe('Approved');
});

it('moves a Request Management order to ready-to-download', async () => {
  const db = state.db!;
  db.run('INSERT INTO lpos (id, lpoNo, supplier, amount, dept, date, status, data) VALUES (?,?,?,?,?,?,?,?)', [
    'WF-LPO:requests:FR-1', 'FAC-LPO-2026-00010', 'Dell', 4000, 'IT', '2026-11-14', 'Generated',
    JSON.stringify({ id: 'WF-LPO:requests:FR-1', lpoNumber: 'FAC-LPO-2026-00010', requestId: 'FR-1', supplier: 'Dell', amount: 4000, docStatus: 'Generated' }),
  ]);
  const result = await attachLpoDocument({ actor: financeUser, lpoId: 'WF-LPO:requests:FR-1', file });
  expect(result.ok && result.requisition).toEqual({ kind: 'requests', id: 'FR-1' });
  const request = (await readWorkflow('requests')).find(r => r.id === 'FR-1')!;
  expect(request.status).toBe('LPO Available for Download');
});

it('refuses a document that is not a document, and an unknown LPO', async () => {
  const notADoc = await attachLpoDocument({ actor: financeUser, lpoId: 'WF-LPO:procurement:PR-1', file: { name: 'x.txt', data: 'data:text/plain;base64,AAA', type: 'text/plain' } });
  expect(notADoc.ok).toBe(false);
  if (!notADoc.ok) expect([notADoc.status, notADoc.error]).toEqual([400, expect.stringContaining('PDF')]);

  const missing = await attachLpoDocument({ actor: financeUser, lpoId: 'nope', file });
  expect(!missing.ok && (missing as { status: number }).status).toBe(404);

  const huge = await attachLpoDocument({ actor: financeUser, lpoId: 'WF-LPO:procurement:PR-1', file: { name: 'big.pdf', data: 'data:application/pdf;base64,' + 'A'.repeat(7 * 1024 * 1024), type: 'application/pdf' } });
  expect(!huge.ok).toBe(true);
});

it('only sends to a supplier that is registered with an email', async () => {
  const known = await findSupplierContact('Fujairah Stage Trading');
  expect(known).toEqual({ email: 'orders@stage.ae', name: 'Fujairah Stage Trading', code: 'SUP-0001' });

  const unknown = await findSupplierContact('No Such Vendor');
  expect('error' in unknown).toBe(true);
  if ('error' in unknown) expect(unknown.error).toContain('Payables');

  state.db!.run("INSERT INTO suppliers (id, code, name, email, status) VALUES ('SUP-2','SUP-0002','Silent Traders','','Active')");
  const silent = await findSupplierContact('Silent Traders');
  expect('error' in silent && (silent as { error: string }).error).toContain('no email on file');
});

it('records the send on both the order and the requisition', async () => {
  const { POST } = await import('@/app/api/finance/lpo/send/route');
  const { authenticateFinanceCsrf } = await import('@/lib/finance-access');
  vi.mocked(authenticateFinanceCsrf).mockResolvedValue({ user: financeUser, username: financeUser.username } as never);

  await attachLpoDocument({ actor: financeUser, lpoId: 'WF-LPO:procurement:PR-1', file });
  const request = new Request('http://localhost/api/finance/lpo/send', {
    method: 'POST', body: JSON.stringify({ lpoId: 'WF-LPO:procurement:PR-1' }),
  });
  const response = await POST(request as never);
  const body = await response.json();
  expect(response.status).toBe(200);
  expect(body.sentTo).toBe('orders@stage.ae');
  expect(vi.mocked(sendEmail).mock.calls[0][0].attachments?.[0].filename).toBe('signed-lpo.pdf');

  const requisition = (await readWorkflow('procurement')).find(r => r.id === 'PR-1')!;
  expect(requisition.lpoSentTo).toBe('orders@stage.ae');
});

it('refuses to email an order that has no signed document yet', async () => {
  const { POST } = await import('@/app/api/finance/lpo/send/route');
  const { authenticateFinanceCsrf } = await import('@/lib/finance-access');
  vi.mocked(authenticateFinanceCsrf).mockResolvedValue({ user: financeUser, username: financeUser.username } as never);
  const response = await POST(new Request('http://localhost/api/finance/lpo/send', {
    method: 'POST', body: JSON.stringify({ lpoId: 'WF-LPO:procurement:PR-1' }),
  }) as never);
  expect(response.status).toBe(409);
  expect((await response.json()).error).toContain('Upload the signed LPO');
});
