import { beforeEach, expect, it, vi } from 'vitest';
import initSqlJs, { type Database } from 'sql.js';
import { queryAll, upsert } from '@/lib/db';
import { ensureVATStore, saveInvoiceVATMeta } from '@/lib/vat-metadata';
import { saveVATSettings, vatSettings } from '@/lib/vat-workpapers';
import { buildEInvoice, prepareEInvoice, eInvoiceLog, PINT_AE } from '@/lib/e-invoice';
import { postCreditNote } from '@/lib/credit-note-posting';

vi.mock('@/lib/finance-close', () => ({ isFinancePostingLocked: () => false }));
let db: Database;

beforeEach(async () => {
  const SQL = await initSqlJs();
  db = new SQL.Database();
  db.run(`
    CREATE TABLE chart_of_accounts(id TEXT PRIMARY KEY,code TEXT,name TEXT,type TEXT,isActive INTEGER);
    INSERT INTO chart_of_accounts VALUES('ar','1100','Receivables','Asset',1),('vat','2210','VAT Output','Liability',1),('rev','4000','Sales','Revenue',1);
    CREATE TABLE journal_entries(id TEXT PRIMARY KEY,entryNo TEXT,date TEXT,reference TEXT,description TEXT,lines TEXT,status TEXT,reversalOf TEXT,createdBy TEXT,createdAt TEXT,postedAt TEXT,totalDebit REAL,totalCredit REAL);
    CREATE TABLE customers(id TEXT PRIMARY KEY,name TEXT,trn TEXT,address TEXT);INSERT INTO customers VALUES('C','Al Noor Travel & Tours','100000000000003','Dubai Marina');
    CREATE TABLE customer_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,customerId TEXT,date TEXT,dueDate TEXT,currency TEXT,subtotal REAL,vatAmount REAL,totalAmount REAL,status TEXT,updatedAt TEXT);
    CREATE TABLE invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,description TEXT,quantity REAL,unitPrice REAL,vatRate REAL,accountId TEXT);
    CREATE TABLE receipt_allocations(id TEXT PRIMARY KEY,receiptId TEXT,invoiceId TEXT,amount REAL);
    CREATE TABLE credit_notes(id TEXT PRIMARY KEY,creditNo TEXT,customerId TEXT,invoiceId TEXT,date TEXT,amount REAL,reason TEXT,status TEXT,createdBy TEXT,createdAt TEXT);
    CREATE TABLE vat_transactions(id TEXT PRIMARY KEY,date TEXT,type TEXT,reference TEXT,customerSupplier TEXT,taxableAmount REAL,vatRate REAL,vatAmount REAL,totalAmount REAL,journalEntryId TEXT);
    CREATE TABLE vat_returns(id TEXT PRIMARY KEY,status TEXT,periodStart TEXT,periodEnd TEXT);
  `);
  ensureVATStore(db);
  upsert(db, 'customer_invoices', { id: 'I', invoiceNo: 'SI-2026-0007', customerId: 'C', date: '2026-12-01', dueDate: '2026-12-31', currency: 'AED', subtotal: 1000, vatAmount: 50, totalAmount: 1050, status: 'Sent' });
  upsert(db, 'invoice_lines', { id: 'L', invoiceId: 'I', description: 'Kayak tour <group>', quantity: 4, unitPrice: 250, vatRate: 5, accountId: 'rev' });
  saveInvoiceVATMeta(db, 'customer_invoices', 'L', { taxCode: 'STANDARD', vatRate: 5, emirate: 'Fujairah' }, 'asma');
  upsert(db, 'journal_entries', { id: 'J', date: '2026-12-01', reference: 'AR-SI-2026-0007', lines: '[]', status: 'Posted' });
});

const ready = () => saveVATSettings(db, { ...vatSettings(db), registrationConfirmed: true, tradeLicence: '12345', address: 'Al Faseel, Fujairah' }, 'asma');

it('builds a PINT AE tax invoice with TRNs, tax totals and escaped text', () => {
  ready();
  const r = buildEInvoice(db, 'invoice', 'I');
  expect(r.problems).toEqual([]);
  expect(r.xml).toContain(`<cbc:CustomizationID>${PINT_AE.customizationId}</cbc:CustomizationID>`);
  expect(r.xml).toContain('<cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>');
  expect(r.xml).toContain('<cbc:CompanyID>100000000000003</cbc:CompanyID>');
  expect(r.xml).toContain('<cbc:EndpointID schemeID="0235">1000000000</cbc:EndpointID>');
  expect(r.xml).toContain('<cbc:TaxAmount currencyID="AED">50.00</cbc:TaxAmount>');
  expect(r.xml).toContain('<cbc:PayableAmount currencyID="AED">1050.00</cbc:PayableAmount>');
  expect(r.xml).toContain('Al Noor Travel &amp; Tours');
  expect(r.xml).toContain('Kayak tour &lt;group&gt;');
});

it('lists the data still missing instead of pretending the file is complete', () => {
  db.run("UPDATE customers SET trn='',address=''");
  const r = buildEInvoice(db, 'invoice', 'I');
  expect(r.problems.join(' ')).toMatch(/VAT registration[\s\S]*trade licence[\s\S]*no TRN[\s\S]*address/);
});

it('refuses drafts and unposted credit notes', () => {
  db.run("UPDATE customer_invoices SET status='Draft'");
  expect(() => buildEInvoice(db, 'invoice', 'I')).toThrow('post it');
  upsert(db, 'credit_notes', { id: 'CN1', creditNo: 'CN-1', customerId: 'C', invoiceId: 'I', date: '2026-12-10', amount: 210, reason: 'Shortened', status: 'Draft', createdBy: 'asma' });
  expect(() => buildEInvoice(db, 'credit', 'CN1')).toThrow('Post the credit note');
});

it('builds a 381 credit note that matches the posted credit and references the invoice', () => {
  ready();
  upsert(db, 'credit_notes', { id: 'CN1', creditNo: 'CN-1', customerId: 'C', invoiceId: 'I', date: '2026-12-10', amount: 210, reason: 'Shortened', status: 'Draft', createdBy: 'asma' });
  postCreditNote(db, 'CN1', { username: 'h.alkendi', role: 'Manager', dept: 'Finance' });
  const r = buildEInvoice(db, 'credit', 'CN1');
  expect(r.xml).toContain('<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>');
  expect(r.xml).toContain('<cbc:ID>SI-2026-0007</cbc:ID>');
  expect(r.xml).toContain('<cbc:PayableAmount currencyID="AED">210.00</cbc:PayableAmount>');
});

it('logs each prepared file and never marks it sent', () => {
  ready();
  const r = prepareEInvoice(db, 'invoice', 'I', 'asma');
  expect(r.status).toBe('Ready for provider');
  expect(eInvoiceLog(db, 'I')).toHaveLength(1);
  expect(queryAll(db, 'vat_outbox').every(o => !/sent|transmitted/i.test(String(o.status)))).toBe(true);
  expect(queryAll(db, 'vat_audit').some(a => String(a.details).includes('Not transmitted'))).toBe(true);
});
