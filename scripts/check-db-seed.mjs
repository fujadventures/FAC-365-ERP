/**
 * Check-server seed: copies the live database to a folder outside the project
 * and adds test records to the COPY only, so the design checks never SKIP a row,
 * pill or drawer check. The live database is not touched.
 *
 *   node scripts/check-db-seed.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import initSqlJs from 'sql.js';

const SRC = path.join(process.cwd(), 'data', 'erp.db');
const OUT_DIR = process.env.CHECK_DATA_DIR || path.join(process.env.TEMP || 'C:\\Users\\Arshed\\AppData\\Local\\Temp', 'opencode', 'erp-check');
const OUT = path.join(OUT_DIR, 'erp.db');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.copyFileSync(SRC, OUT);

const SQL = await initSqlJs();
const db = new SQL.Database(fs.readFileSync(OUT));

const now = new Date();
/* Fixed base so seeded dates never collide with the design's sample tokens. */
const base = new Date(2026, 5, 10); // 10 Jun 2026
const iso = (d) => d.toISOString().slice(0, 10);
const stamp = (d) => d.toISOString().slice(0, 16).replace('T', ' ');
const plus = (days) => { const d = new Date(base); d.setDate(d.getDate() + days); return d; };

const letters = [
  {
    id: 'CHK-LTR-001', letterNo: 'FAC-LTR-IN-CHK-1', date: iso(now), subject: 'Test incoming letter for the design check',
    type: 'External', recipient: 'Administration', description: 'Test record on the check database.',
    priority: 'High', status: 'New', createdBy: 'check', createdByName: 'Check User',
    attachments: [], comments: [], direction: 'Incoming', senderName: 'Test Sender', senderDept: 'Exploration',
    assignTo: 'Administration', referenceNo: 'REF-CHK-1', dueDate: iso(plus(7)),
  },
  {
    id: 'CHK-LTR-002', letterNo: 'FAC-LTR-IN-CHK-2', date: iso(plus(-2)), subject: 'Test received letter for the design check',
    type: 'External', recipient: 'Administration', description: 'Test record on the check database.',
    priority: 'Medium', status: 'Received', createdBy: 'check', createdByName: 'Check User',
    attachments: [], comments: [], direction: 'Incoming', senderName: 'Second Sender', senderDept: 'Events',
    assignTo: 'Administration', referenceNo: 'REF-CHK-2', dueDate: iso(plus(3)),
  },
  {
    id: 'CHK-LTR-003', letterNo: 'FAC-LTR-OUT-CHK-3', date: iso(plus(-1)), subject: 'Test letter waiting to be signed',
    type: 'External', recipient: 'Tourism Authority', description: 'Test record on the check database.',
    priority: 'Urgent', status: 'Pending Manager Approval', createdBy: 'check', createdByName: 'Check User',
    attachments: [], comments: [], direction: 'Outgoing', senderName: '', senderDept: '',
  },
  {
    id: 'CHK-LTR-004', letterNo: 'FAC-LTR-OUT-CHK-4', date: iso(plus(-9)), subject: 'Test letter already sent',
    type: 'Internal', recipient: 'Finance', description: 'Test record on the check database.',
    priority: 'Low', status: 'Sent', createdBy: 'check', createdByName: 'Check User',
    attachments: [], comments: [], direction: 'Outgoing', senderName: '', senderDept: '',
  },
];

const insertLetter = db.prepare(`INSERT OR REPLACE INTO admin_letters
  (id, refNo, letterNo, subject, recipient, body, category, status, date, createdBy, signature, notes, attachments, comments, data)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
for (const l of letters) {
  insertLetter.run([
    l.id, l.referenceNo || '', l.letterNo, l.subject, l.recipient, l.description,
    'Administration', l.status, l.date, l.createdBy, '', '', JSON.stringify([]), JSON.stringify([]), JSON.stringify(l),
  ]);
}
insertLetter.free();

const documents = [
  { id: 'CHK-DOC-001', name: 'Test policy document', type: 'Policy', category: 'Administration', description: 'Test record on the check database.', status: 'Pending', uploadedBy: 'Check User', uploadDate: iso(now), size: '120 KB', tags: ['check'] },
  { id: 'CHK-DOC-002', name: 'Test circular', type: 'Circular', category: 'Administration', description: 'Test record on the check database.', status: 'Approved', uploadedBy: 'Check User', uploadDate: iso(plus(-4)), size: '88 KB', tags: ['check'] },
];
const insertDoc = db.prepare(`INSERT OR REPLACE INTO admin_documents
  (id, title, type, dept, desc, file, status, createdBy, date, version, notes, data)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
for (const d of documents) {
  insertDoc.run([d.id, d.name, d.type, d.category, d.description, '', d.status, d.uploadedBy, d.uploadDate, 1, '', JSON.stringify(d)]);
}
insertDoc.free();

const classes = [
  { id: 'CHK-RC-001', code: 'ADM-01', name: 'Incoming correspondence', examples: 'Letters, circulars', keepFor: '5 years', keepThen: 'Archive', itemsDue: 2, owner: 'Administration', status: 'Active' },
  { id: 'CHK-RC-002', code: 'ADM-02', name: 'Meeting minutes', examples: 'Minutes, attendance', keepFor: '7 years', keepThen: 'Destroy', itemsDue: 1, owner: 'Administration', status: 'Disposal review' },
];
const insertClass = db.prepare(`INSERT OR REPLACE INTO admin_record_classes
  (id, code, name, examples, keepFor, keepThen, itemsDue, owner, status, data)
  VALUES (?,?,?,?,?,?,?,?,?,?)`);
for (const c of classes) {
  insertClass.run([c.id, c.code, c.name, c.examples, c.keepFor, c.keepThen, c.itemsDue, c.owner, c.status, JSON.stringify(c)]);
}
insertClass.free();

/* A Finance budget row, so the budget page's drawer and pill checks run. */
const budgets = [
  {
    id: 'CHK-BUD-001', department: 'Administration', fiscalYear: now.getFullYear(), fiscalMonth: now.getMonth() + 1,
    totalAllocated: 280000, usedAmount: 191700, remainingAmount: 79500, pendingAmount: 8800,
    status: 'Active', description: 'Administration 2026', attachmentName: '', attachmentData: '',
    createdBy: 'Check User', createdAt: stamp(now), approvedBy: 'Check User', approvedAt: stamp(now),
  },
  {
    id: 'CHK-BUD-002', department: 'Marketing', fiscalYear: now.getFullYear(), fiscalMonth: now.getMonth() + 1,
    totalAllocated: 520000, usedAmount: 0, remainingAmount: 520000, pendingAmount: 0,
    status: 'Submitted', description: 'Marketing 2026', attachmentName: '', attachmentData: '',
    createdBy: 'Check User', createdAt: stamp(now), approvedBy: '', approvedAt: '',
  },
];
try { db.run("ALTER TABLE finance_budgets ADD COLUMN data TEXT"); } catch { /* already there */ }
const insertBudget = db.prepare(`INSERT OR REPLACE INTO finance_budgets
  (id, fiscalYear, dept, category, allocated, spent, remaining, status, notes, data)
  VALUES (?,?,?,?,?,?,?,?,?,?)`);
for (const b of budgets) {
  insertBudget.run([b.id, String(b.fiscalYear), b.department, b.description, b.totalAllocated, b.usedAmount, b.remainingAmount, b.status, b.description, JSON.stringify(b)]);
}
insertBudget.free();

/* AP rows so the Payables and Suppliers pill/drawer checks have a record with
   the amber tone (To approve / Bank change check) on the check database. */
const supplierId = 'CHK-SUP-001';
for (const col of ['category', 'documents', 'eInvoiceId', 'comments']) {
  try { db.run(`ALTER TABLE suppliers ADD COLUMN ${col} TEXT`); } catch { /* already there */ }
}
try { db.run('ALTER TABLE supplier_invoices ADD COLUMN comments TEXT'); } catch { /* already there */ }
db.run(`INSERT OR REPLACE INTO suppliers
  (id, code, name, nameAr, email, phone, address, trn, iban, bankName, paymentTerms, currency, glAccountId, status, createdAt, updatedAt, category, documents, eInvoiceId, comments)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
  supplierId, 'CHK-SUP-001', 'Check Supplier', '', 'check@example.ae', '', '', '100000000000003',
  'AE070331234567890123456', 'Emirates NBD', 'Net 30', 'AED', '', 'Bank change check',
  stamp(now), stamp(now), 'General', 'All valid', 'Peppol', '',
]);
db.run(`INSERT OR REPLACE INTO supplier_invoices
  (id, invoiceNo, supplierId, date, dueDate, currency, subtotal, vatAmount, totalAmount, paidAmount, status, reference, notes, supplierInvoiceNo, createdBy, createdAt, updatedAt)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
  'CHK-SINV-001', 'CHK-SINV-001', supplierId, iso(now), iso(plus(14)), 'AED',
  1000, 50, 1050, 0, 'Submitted', '', '', 'CHK-0001', 'Check User', stamp(now), stamp(now),
]);

/* Nudge any copied record whose displayed date would collide with the design's
   sample tokens (the gate flags those tokens on the ERP page). Copy only. */
const bump = (table, col) => {
  try {
    const rows = db.exec(`SELECT id, ${col} FROM ${table} WHERE ${col} IS NOT NULL AND ${col} != ''`)[0]?.values ?? [];
    const bad = new Set(['2026-12-02','2026-12-03','2026-12-04','2026-12-12','2026-12-18','2027-01-04']);
    for (const [id, v] of rows) {
      const d = String(v).slice(0, 10);
      if (!bad.has(d)) continue;
      const nd = new Date(d + 'T00:00:00Z'); nd.setUTCDate(nd.getUTCDate() + 3);
      db.run(`UPDATE ${table} SET ${col}=? WHERE id=?`, [nd.toISOString().slice(0, 10), id]);
    }
  } catch { /* table/column not present in this copy */ }
};
bump('admin_letters', 'date');
bump('admin_meetings', 'date');
bump('admin_documents', 'date');
bump('admin_documents', 'uploadDate');

fs.writeFileSync(OUT, Buffer.from(db.export()));
db.close();
console.log(JSON.stringify({ copy: OUT, letters: letters.length, documents: documents.length, recordClasses: classes.length }));
