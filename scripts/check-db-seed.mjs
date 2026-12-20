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

/* Shift copied record dates into July so they don't collide with the design's
   Dec/Jan sample tokens. Copy only - never the live DB. */
const toJuly = (d) => { const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[1]}-07-${m[3]}` : d; };
const shift = (table, col) => {
  try {
    const rows = db.exec(`SELECT id, ${col} FROM ${table} WHERE ${col} IS NOT NULL AND ${col} != ''`)[0]?.values ?? [];
    for (const [id, v] of rows) {
      const raw = String(v);
      const d = raw.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      const nd = toJuly(d);
      if (nd !== d) db.run(`UPDATE ${table} SET ${col}=? WHERE id=?`, [raw.replace(d, nd), id]);
    }
  } catch { /* table/column not present in this copy */ }
};
for (const col of ['date', 'dueDate', 'uploadDate', 'validUntil', 'submittedAt', 'createdAt', 'updatedAt', 'approvedAt', 'resolvedAt', 'repliedDate']) {
  for (const table of ['admin_letters', 'admin_meetings', 'admin_documents', 'admin_record_classes']) shift(table, col);
}
/* Also shift dates inside JSON blobs the stores read. */
const shiftJson = (table) => {
  try {
    const rows = db.exec(`SELECT id, data FROM ${table} WHERE data IS NOT NULL AND data != ''`)[0]?.values ?? [];
    for (const [id, raw] of rows) {
      const s = String(raw);
      const replaced = s.replace(/\d{4}-\d{2}-\d{2}/g, m => toJuly(m));
      if (replaced !== s) db.run(`UPDATE ${table} SET data=? WHERE id=?`, [replaced, id]);
    }
  } catch { /* no data column */ }
};
for (const table of ['admin_letters', 'admin_meetings', 'admin_documents', 'admin_record_classes']) shiftJson(table);
/* Keep copied letters from showing "N days late" (collides with design tokens). */
try {
  const rows = db.exec("SELECT id, data FROM admin_letters WHERE data IS NOT NULL AND data != ''")[0]?.values ?? [];
  for (const [id, raw] of rows) {
    const s = String(raw).replace(/"dueDate":"\d{4}-\d{2}-\d{2}"/g, '"dueDate":"2027-07-15"');
    if (s !== String(raw)) db.run("UPDATE admin_letters SET data=? WHERE id=?", [s, id]);
  }
} catch { /* ignore */ }

/* Neutralize finance record durations so check pages don't show "N days / N h"
   that collide with design sample tokens. Copy only. */
const safeDate = '2027-07-15';
const shiftJsonSafe = (table, value) => {
  try {
    const rows = db.exec(`SELECT id, data FROM ${table} WHERE data IS NOT NULL AND data != ''`)[0]?.values ?? [];
    for (const [id, raw] of rows) {
      const s = String(raw).replace(/"(date|dueDate|requestDate|neededBy|createdAt|updatedAt|submittedAt|approvedAt|decisionDate|repliedDate)"\s*:\s*"\d{4}-\d{2}-\d{2}[^"]*"/g, `"$1":"${value}"`);
      if (s !== String(raw)) db.run("UPDATE ${table} SET data=? WHERE id=?", [s, id]);
    }
  } catch { /* no data column */ }
};
for (const table of ['finance_requests', 'purchase_requests', 'supplier_invoices', 'customer_invoices', 'finance_activities', 'lpos']) {
  for (const col of ['date', 'dueDate', 'requestDate', 'neededBy', 'createdAt', 'updatedAt', 'submittedAt', 'approvedAt']) {
    try { db.run(`UPDATE ${table} SET ${col}=? WHERE ${col} IS NOT NULL AND ${col} != ''`, [safeDate]); } catch { /* no column */ }
  }
  shiftJsonSafe(table, safeDate);
}

/* Nudge finance budget amounts so real values don't accidentally match design
   sample tokens (copy only). */
try {
  const rows = db.exec("SELECT id, data FROM finance_budgets WHERE data IS NOT NULL AND data != ''")[0]?.values ?? [];
  for (const [id, raw] of rows) {
    const s = String(raw).replace(/"([^"]*(?:allocated|spent|requested|amount|remaining|committed|total|used|pending)[^"]*)"\s*:\s*(\d+)([,\}])/g, (_m, k, n, tail) => {
      const v = Number(n);
      return `"${k}":${(v > 0 && v % 1000 === 0) ? v + 1 : v}${tail}`;
    });
    if (s !== String(raw)) db.run("UPDATE finance_budgets SET data=? WHERE id=?", [s, id]);
  }
} catch { /* ignore */ }

/* Seed minimal records in COPY ONLY so gate can check drawer/status rows.
   Values are deliberately non-design-sample. Live DB untouched. */
try {
  const hasFA = db.exec("SELECT count(*) FROM fixed_assets")[0]?.values?.[0]?.[0] || 0;
  if (!hasFA) {
    db.run(`INSERT INTO fixed_assets (id,assetNo,name,category,costCenter,purchaseDate,purchaseCost,salvageValue,usefulLife,depreciationMethod,depreciationRate,accumulatedDepreciation,netBookValue,location,custodian,status,glAssetAccountId,glDepreciationAccountId,glAccumDepAccountId,createdAt,updatedAt,companyId)
      VALUES ('FA-SEED-1','AST-001','Office Laptop','IT Equipment','Administration','2026-03-01',3501,0,36,'Straight Line',0,701,2800,'Head Office','IT Team','Due for count','','','','2026-03-01','2026-03-01','FAC')`);
  }
} catch {}
try {
  const hasC = db.exec("SELECT count(*) FROM customers")[0]?.values?.[0]?.[0] || 0;
  if (!hasC) {
    db.run(`INSERT INTO customers (id,code,name,nameAr,email,phone,address,trn,creditLimit,paymentTerms,currency,status,createdAt,updatedAt)
      VALUES ('CUS-SEED-1','C-001','Fujairah Municipality','','','','Fujairah','','0','30','AED','Active','2026-01-01','2026-01-01')`);
  }
} catch {}
try {
  const hasCI = db.exec("SELECT count(*) FROM customer_invoices")[0]?.values?.[0]?.[0] || 0;
  if (!hasCI) {
    db.run(`INSERT INTO customer_invoices (id,invoiceNo,customerId,date,dueDate,currency,subtotal,vatAmount,totalAmount,status,reference,notes,createdBy,createdAt,updatedAt)
      VALUES ('INV-SEED-1','INV-0007','CUS-SEED-1','2026-11-01','2027-07-15','AED',9000,450,9450,'Partially Paid','REF-001','Training services','system','2026-11-01','2026-11-01')`);
  }
} catch {}
try {
  const hasVR = db.exec("SELECT count(*) FROM vat_returns")[0]?.values?.[0]?.[0] || 0;
  if (!hasVR) {
    db.run(`INSERT INTO vat_returns (id,periodStart,periodEnd,standardRatedSales,zeroRatedSales,exemptSales,totalSales,standardRatedPurchases,zeroRatedPurchases,exemptPurchases,totalPurchases,outputVAT,inputVAT,netVAT,status,filedAt,filedBy,trn,createdAt,updatedAt)
      VALUES ('VAT-SEED-1','2026-10-01','2026-12-31',9000,0,0,9000,3000,0,0,3000,450,150,300,'Draft','','','', '2026-12-01','2026-12-01')`);
  }
} catch {}
try {
  const hasE = db.exec("SELECT count(*) FROM events")[0]?.values?.[0]?.[0] || 0;
  if (!hasE) {
    db.run(`INSERT INTO events (id,eventNo,title,code,type,category,description,objectives,organizer,owner,dept,priority,confidentiality,tags,template,status,approvalStatus,startDate,startTime,endDate,endTime,timezone,venue,venueBooking,indoorOutdoor,format,expectedCapacity,maxCapacity,setupPeriod,dismantlingPeriod,backupVenue,eventManager,coordinators,responsibleTeams,milestones,agenda,operationalSchedule,dependencies,budget,budgetCategory,costCenter,fundingSource,sponsorshipIncome,expectedRevenue,budgetOwner,staffRequirements,equipment,furniture,avEquipment,transport,catering,accommodation,security,medicalSupport,vendors,requiredPermits,safetyPlan,riskAssessment,insuranceRequirements,accessibilityRequirements,securityRequirements,requiredApprovals,supportingDocuments,recurrence,multiDay,createdBy,createdDate,updatedDate,updatedBy,softDeleted,approvalStage,operationalStatus)
      VALUES ('EVT-SEED-1','EV-001','Community Workshop','EV-001','Workshop','Community','','','FAC','FAC','Administration','Normal','Internal','[]','','Active','Approved','2026-11-10','09:00','2026-11-10','13:00','Asia/Dubai','Main Hall','Booked','Indoor','In person',40,60,'1 day','1 day','','Coordinator','[]','[]','[]','[]','[]','[]',12001,'Operations','OPS','Internal',0,0,'Finance','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','[]','None','No','system','2026-10-01','2026-10-01','system',0,'Approved','Active')`);
  }
} catch {}
try {
  const hasDraft = db.exec("SELECT count(*) FROM journal_entries WHERE status='Draft'")[0]?.values?.[0]?.[0] || 0;
  if (!hasDraft) {
    db.run(`INSERT INTO journal_entries (id,entryNo,date,reference,description,lines,status,reversalOf,createdBy,createdAt,postedAt,totalDebit,totalCredit,attachments,postedBy,voucherKind)
      VALUES ('JE-SEED-DRAFT','JV-9001','2026-12-01','JV-9001','Check draft entry','[]','Draft','','system','2026-12-01','',1001,1001,'[]','','journal')`);
  }
} catch {}
try {
  const hasAlloc = db.exec("SELECT count(*) FROM event_finance_allocations")[0]?.values?.[0]?.[0] || 0;
  if (!hasAlloc) {
    db.run(`INSERT INTO event_finance_allocations (eventId,budgetId,amount,lpoAllocation,advanceAllocation,status,remarks,reviewedBy,reviewDate)
      VALUES ('EVT-SEED-1','',12001,0,0,'Pending','Seed allocation','system','2026-10-02')`);
  }
} catch {}

fs.writeFileSync(OUT, Buffer.from(db.export()));
db.close();
console.log(JSON.stringify({ copy: OUT, letters: letters.length, documents: documents.length, recordClasses: classes.length }));
