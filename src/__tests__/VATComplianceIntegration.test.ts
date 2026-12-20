import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import initSqlJs,{type Database} from 'sql.js';
import {makeVATTransaction,computeVATReturn} from '@/lib/vat';
import {buildVAT201} from '@/lib/uae-vat201';
import {financeVATTransactions} from '@/lib/finance-vat-source';
import {ensureVATStore,saveInvoiceVATMeta,assertVATUnlocked,assertVATJournalUnlocked} from '@/lib/vat-metadata';
import {vatSettings,saveVATSettings,vatReport,saveVATPaper} from '@/lib/vat-workpapers';
import {createVATAdjustment} from '@/lib/vat-adjustments';
import {vatProviderReadiness,stageVATInvoice} from '@/lib/vat-provider';
import {upsert,queryAll} from '@/lib/db';
import {NextRequest} from 'next/server';
import {POST as vatPost,GET as vatGet,DELETE as vatDelete} from '@/app/api/vat/route';
import {invoiceVATCode,validVATDate} from '@/lib/vat-codes';
const state=vi.hoisted(()=>({db:null as Database|null,user:{username:'preparer',role:'Employee',dept:'Finance'}}));
vi.mock('@/lib/db',async load=>({...await load<typeof import('@/lib/db')>(),getDb:async()=>state.db,saveDb:vi.fn()}));
vi.mock('@/lib/auth',()=>{const auth=async()=>({username:state.user.username,user:state.user});return {authenticate:auth,authenticateCsrf:auth}});
const request=(body:object)=>new NextRequest('http://localhost/api/vat',{method:'POST',body:JSON.stringify(body)});
let db:Database;
const from='2026-10-01',to='2026-10-31';
const tx=(code:'STANDARD'|'ZERO'|'EXEMPT'|'OUTSIDE'|'RCM'|'IMPORT'|'IMPORT_ADJUSTMENT'='STANDARD',type:'Sale'|'Purchase'='Sale',amount=100)=>makeVATTransaction({id:crypto.randomUUID(),date:from,type,reference:'T',customerSupplier:'Party',taxableAmount:amount,vatRate:['ZERO','EXEMPT','OUTSIDE'].includes(code)?0:5,taxCode:code,emirate:'Fujairah',recoverablePercent:50});
beforeEach(async()=>{
 const SQL=await initSqlJs();db=new SQL.Database();db.run(`
 CREATE TABLE chart_of_accounts(id TEXT PRIMARY KEY,code TEXT,name TEXT,type TEXT,isActive INTEGER);
 INSERT INTO chart_of_accounts VALUES('output','2210','VAT Output','Liability',1),('input','1310','VAT Input','Asset',1),('expense','5100','Expense','Expense',1);
 CREATE TABLE journal_entries(id TEXT PRIMARY KEY,date TEXT,reference TEXT,lines TEXT,status TEXT,reversalOf TEXT);
 CREATE TABLE customers(id TEXT PRIMARY KEY,name TEXT,trn TEXT);INSERT INTO customers VALUES('C','Customer','100000000000003');
 CREATE TABLE suppliers(id TEXT PRIMARY KEY,name TEXT,trn TEXT);INSERT INTO suppliers VALUES('S','Supplier','100000000000004');
 CREATE TABLE customer_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,customerId TEXT,date TEXT,currency TEXT,subtotal REAL,vatAmount REAL,totalAmount REAL,status TEXT);
 CREATE TABLE supplier_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,supplierId TEXT,date TEXT,currency TEXT,subtotal REAL,vatAmount REAL,totalAmount REAL,status TEXT);
 CREATE TABLE invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,quantity REAL,unitPrice REAL,vatRate REAL);
 CREATE TABLE supplier_invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,quantity REAL,unitPrice REAL,vatRate REAL);
 CREATE TABLE vat_transactions(id TEXT PRIMARY KEY,date TEXT,type TEXT,reference TEXT,customerSupplier TEXT,taxableAmount REAL,vatRate REAL,vatAmount REAL,totalAmount REAL,journalEntryId TEXT);
 CREATE TABLE vat_returns(id TEXT PRIMARY KEY,status TEXT,periodStart TEXT,periodEnd TEXT);
 `);ensureVATStore(db);state.db=db;state.user={username:'preparer',role:'Employee',dept:'Finance'};
});
afterEach(()=>db.close());
function configure(){return saveVATSettings(db,{...vatSettings(db),registrationConfirmed:true,periodConfirmed:true,periodStart:from,periodEnd:to,dueDate:'2026-11-28'},'manager');}
function invoice(type:'Sale'|'Purchase'='Sale',rate=5,recovery=100){
 const table=type==='Sale'?'customer_invoices':'supplier_invoices',lineTable=type==='Sale'?'invoice_lines':'supplier_invoice_lines',prefix=type==='Sale'?'AR-':'AP-';
 upsert(db,table,{id:'I',invoiceNo:'INV1',[type==='Sale'?'customerId':'supplierId']:type==='Sale'?'C':'S',date:from,currency:'AED',subtotal:100,vatAmount:rate,totalAmount:100+rate,status:type==='Sale'?'Sent':'Approved'});
 upsert(db,lineTable,{id:'L',invoiceId:'I',quantity:1,unitPrice:100,vatRate:rate});
 saveInvoiceVATMeta(db,table,'L',{taxCode:rate===5?'STANDARD':'ZERO',vatRate:rate,emirate:'Fujairah',recoverablePercent:recovery,evidenceReference:'TAX-INV-1'},'preparer');
 upsert(db,'journal_entries',{id:'J',date:from,reference:prefix+'INV1',lines:JSON.stringify([{accountId:type==='Sale'?'output':'input',debit:type==='Purchase'?rate*recovery/100:0,credit:type==='Sale'?rate:0}]),status:'Posted'});
}
function submitted(){configure();const draft=saveVATPaper(db,{action:'prepare',from,to},'preparer',false);return saveVATPaper(db,{action:'submit',id:draft.id,version:draft.version,checks:{sourceDocuments:true,customsAndReverseCharge:true,adjustments:true}},'preparer',false);}
it('separates zero-rated and exempt amounts, excluding outside scope',()=>{const r=computeVATReturn([tx('ZERO'),tx('EXEMPT'),tx('OUTSIDE')],from,to);expect(r.zeroRatedSales).toBe(100);expect(r.exemptSales).toBe(100);expect(r.totalSales).toBe(200);});
it('uses only recoverable purchase VAT in box9 and net VAT',()=>{const r=buildVAT201([tx(),tx('STANDARD','Purchase')]);expect(r.inputVAT).toBe(2.5);expect(r.netVAT).toBe(2.5);expect(r.boxes[8].amount).toBe(100);});
it('excludes wholly blocked purchase VAT from box9',()=>{expect(buildVAT201([{...tx('STANDARD','Purchase'),recoverablePercent:0}]).boxes[8].amount).toBe(0);});
it('maps reverse charge and customs output with recoverable input separately',()=>{const r=buildVAT201([tx('RCM','Purchase'),tx('IMPORT','Purchase'),tx('IMPORT_ADJUSTMENT','Purchase')]);expect(r.boxes[2].vat).toBe(5);expect(r.boxes[5].vat).toBe(5);expect(r.boxes[6].vat).toBe(5);expect(r.boxes[9].vat).toBe(7.5);expect(r.netVAT).toBe(7.5);});
it('allocates standard supplies by Emirate and handles signed corrections',()=>{const r=buildVAT201([tx(),tx('STANDARD','Sale',-40)]);expect(r.emirates.find(e=>e.emirate==='Fujairah')?.vat).toBe(3);expect(r.outputVAT).toBe(3);});
it('preserves original VAT when cancellation is in a later period',()=>{invoice();db.run("UPDATE customer_invoices SET status='Cancelled'");upsert(db,'journal_entries',{id:'REV',date:'2026-11-07',reference:'REV-AR-INV1',status:'Posted',lines:'[]'});const r=financeVATTransactions(db);expect(r).toHaveLength(2);expect(r.find(t=>t.date===from)?.vatAmount).toBe(5);expect(r.find(t=>t.date==='2026-11-07')?.vatAmount).toBe(-5);});
it('keeps tax on a written-off invoice until a reviewed tax adjustment exists',()=>{invoice();db.run("UPDATE customer_invoices SET status='Written Off'");expect(financeVATTransactions(db)[0].vatAmount).toBe(5);});
it('does not count unposted draft invoices',()=>{invoice();db.run('DELETE FROM journal_entries');db.run("UPDATE customer_invoices SET status='Draft'");expect(financeVATTransactions(db)).toHaveLength(0);});
it('flags missing postings instead of treating them as nil VAT',()=>{configure();invoice();db.run('DELETE FROM journal_entries');expect(vatReport(db,from,to).issues.join()).toContain('missing posted journal');});
it('flags legacy tax classification and recovery evidence',()=>{invoice('Purchase');db.run('DELETE FROM vat_metadata');expect(financeVATTransactions(db)[0].issues?.join()).toContain('recovery');});
it('avoids double counting invoice VAT manually keyed under its invoice reference',()=>{invoice();upsert(db,'vat_transactions',{id:'M',date:from,type:'Sale',reference:'AR-INV1',taxableAmount:100,vatRate:5,vatAmount:5,totalAmount:105});expect(financeVATTransactions(db)).toHaveLength(1);});
it('does not suppress a purchase because it has the same reference as a sale',()=>{invoice();upsert(db,'vat_transactions',{id:'M',date:from,type:'Purchase',reference:'INV1',taxableAmount:100,vatRate:5,vatAmount:5,totalAmount:105});expect(financeVATTransactions(db)).toHaveLength(2);});
it('reconciles correctly classified posted invoices and partial recovery',()=>{configure();invoice('Purchase',5,40);const r=vatReport(db,from,to);expect(r.inputVAT).toBe(2);expect(r.reconciliation.inputDifference).toBe(0);expect(r.issues).toEqual([]);});
it('blocks submit on ledger mismatch',()=>{configure();invoice();db.run("UPDATE journal_entries SET lines='[]'");const p=saveVATPaper(db,{action:'prepare',from,to},'preparer',false);expect(()=>saveVATPaper(db,{action:'submit',id:p.id,version:1,checks:{sourceDocuments:true,customsAndReverseCharge:true,adjustments:true}},'preparer',false)).toThrow('reconciliation');});
it('requires exact assigned return period and registration confirmation',()=>{expect(vatReport(db,from,to).issues.join()).toContain('registration');configure();expect(vatReport(db,from,'2026-10-30').issues.join()).toContain('exact FTA');});
it('prevents preparer self approval',()=>{const p=submitted();expect(()=>saveVATPaper(db,{action:'approve',id:p.id,version:p.version},'preparer',true)).toThrow('different');});
it('prevents nonmanager approval',()=>{const p=submitted();expect(()=>saveVATPaper(db,{action:'approve',id:p.id,version:p.version},'employee',false)).toThrow('manager');});
it('detects source changes after submission',()=>{invoice();const p=submitted();db.run("UPDATE invoice_lines SET unitPrice=200");expect(()=>saveVATPaper(db,{action:'approve',id:p.id,version:p.version},'manager',true)).toThrow('Source data changed');});
it('detects stale return versions',()=>{const p=submitted();expect(()=>saveVATPaper(db,{action:'approve',id:p.id,version:1},'manager',true)).toThrow('changed');});
it('locks approved period tax postings and metadata dates',()=>{const p=submitted();saveVATPaper(db,{action:'approve',id:p.id,version:p.version},'manager',true);expect(()=>assertVATUnlocked(db,from)).toThrow('approved/filed');expect(()=>assertVATJournalUnlocked(db,from,[{accountId:'output'}])).toThrow('approved/filed');expect(()=>assertVATJournalUnlocked(db,from,[{accountId:'expense'}])).not.toThrow();});
it('requires a reason to reopen and makes filed snapshots immutable',()=>{const p=submitted();const approved=saveVATPaper(db,{action:'approve',id:p.id,version:p.version},'manager',true);expect(()=>saveVATPaper(db,{action:'reopen',id:p.id,version:approved.version},'manager',true)).toThrow('reason');expect(()=>saveVATPaper(db,{action:'record-filing',id:p.id,version:approved.version},'manager',true)).toThrow('reference');const filed=saveVATPaper(db,{action:'record-filing',id:p.id,version:approved.version,filingReference:'FTA-EXTERNAL-1',filedDate:'2026-11-07'},'manager',true);expect(filed.status).toBe('Filed');expect(()=>saveVATPaper(db,{action:'reopen',id:p.id,version:filed.version,notes:'why'},'manager',true)).toThrow('immutable');});
it('refuses overlapping return periods',()=>{saveVATPaper(db,{action:'prepare',from,to},'preparer',false);expect(()=>saveVATPaper(db,{action:'prepare',from:'2026-10-20',to:'2026-11-20'},'preparer',false)).toThrow('covers');});
it('validates TRN and settings revisions',()=>{expect(vatSettings(db).trn).toBe('100423291200003');expect(()=>saveVATSettings(db,{...vatSettings(db),trn:'123'},'manager')).toThrow('15-digit');const old=vatSettings(db);configure();expect(()=>saveVATSettings(db,old,'manager')).toThrow('changed');});
it('validates tax codes against invoice VAT rates and calendar dates',()=>{expect(()=>invoiceVATCode('EXEMPT',5)).toThrow('match');expect(()=>invoiceVATCode('STANDARD',15)).toThrow('match');expect(validVATDate('2026-02-30')).toBe(false);});
it('requires posted evidence before manual reverse charge and retains audit',()=>{configure();upsert(db,'journal_entries',{id:'RCM',date:from,reference:'RCM-J',status:'Posted',lines:JSON.stringify([{accountId:'output',credit:5,debit:0},{accountId:'input',credit:0,debit:5}])});const a={date:from,type:'Purchase',taxCode:'RCM',taxableAmount:100,vatRate:5,recoverablePercent:100,reference:'RCM-1',journalEntryId:'RCM',evidenceReference:'Foreign invoice',reason:'Imported services'};createVATAdjustment(db,a,'preparer');expect(vatReport(db,from,to).issues).toEqual([]);expect(vatReport(db,from,to).boxes[2].vat).toBe(5);expect(()=>createVATAdjustment(db,a,'preparer')).toThrow('already');expect(queryAll(db,'vat_audit')).toHaveLength(2);});
it('does not pretend an accredited provider is connected',()=>{expect(vatProviderReadiness().connected).toBe(false);expect(vatProviderReadiness().liveSendingEnabled).toBe(false);expect(()=>stageVATInvoice(db,'missing','preparer')).toThrow('posted');});
it('stages a minimal idempotent internal preview only',()=>{configure();invoice();const a=stageVATInvoice(db,'I','preparer'),b=stageVATInvoice(db,'I','preparer');expect(a.id).toBe(b.id);expect(queryAll(db,'vat_outbox')).toHaveLength(1);expect(a.document.format).toContain('not PINT-AE');});
it('reports unavailable source tables instead of a clean nil return',()=>{configure();db.run('DROP TABLE invoice_lines');expect(vatReport(db,from,to).issues.join()).toContain('unavailable');});

it('denies non-finance writes and unrelated employee reads',async()=>{state.user.dept='HR';expect((await vatPost(request({action:'prepare',from,to}))).status).toBe(403);expect((await vatGet(new NextRequest('http://localhost/api/vat'))).status).toBe(403);});
it('allows organisation managers Finance access',async()=>{state.user={username:'manager',role:'Manager',dept:'Management'};expect((await vatGet(new NextRequest('http://localhost/api/vat'))).status).toBe(200);expect((await vatPost(request({action:'prepare',from,to}))).status).toBe(200);});
it('never accepts client-computed return totals',async()=>{configure();invoice();const response=await vatPost(request({action:'prepare',from,to,report:{netVAT:-99999},netVAT:-99999}));expect(response.status).toBe(200);expect((await response.json()).data.report.netVAT).toBe(5);});
it('requires classification version and leaves source money unchanged',async()=>{invoice();const id='SOURCE:customer_invoices:L';let response=await vatPost(request({action:'classify',id,version:0,data:{taxCode:'STANDARD',emirate:'Fujairah',evidenceReference:'INV',reason:'Reviewed'}}));expect(response.status).toBe(400);response=await vatPost(request({action:'classify',id,version:1,data:{taxCode:'STANDARD',emirate:'Almarai',evidenceReference:'INV',reason:'Reviewed',taxableAmount:9999}}));expect(response.status).toBe(200);expect(financeVATTransactions(db)[0].taxableAmount).toBe(100);expect(financeVATTransactions(db)[0].emirate).toBe('Almarai');});
it('retains financial VAT records instead of deleting audit history',async()=>{expect((await vatDelete(new NextRequest('http://localhost/api/vat?id=x',{method:'DELETE'}))).status).toBe(409);});

it('holds unallocated posted credit notes and clears only evidenced signed allocation',()=>{configure();db.run("CREATE TABLE credit_notes(id TEXT PRIMARY KEY,creditNo TEXT,date TEXT,status TEXT,amount REAL);INSERT INTO credit_notes VALUES('CREDIT','CN-1','2026-10-10','Posted',105)");expect(vatReport(db,from,to).issues.join()).toContain('credit-note');upsert(db,'journal_entries',{id:'CREDIT-J',date:'2026-10-10',reference:'CN-1',status:'Posted',lines:JSON.stringify([{accountId:'output',debit:5,credit:0}])});createVATAdjustment(db,{type:'Sale',taxCode:'STANDARD',date:'2026-10-10',taxableAmount:-100,vatRate:5,recoverablePercent:0,reference:'CN-1',emirate:'Fujairah',journalEntryId:'CREDIT-J',evidenceReference:'Approved credit note',reason:'Sales credit allocation'},'preparer');expect(vatReport(db,from,to).issues).toEqual([]);expect(vatReport(db,from,to).outputVAT).toBe(-5);});

it('does not invalidate tax approval for an unrelated non-VAT journal',()=>{const p=submitted();upsert(db,'journal_entries',{id:'OTHER',date:from,reference:'Other accounting',status:'Posted',lines:JSON.stringify([{accountId:'expense',debit:100,credit:0}])});expect(saveVATPaper(db,{action:'approve',id:p.id,version:p.version},'manager',true).status).toBe('Approved');});

it('preserves legacy filed period locks and prevents duplicate filing workpapers',()=>{upsert(db,'vat_returns',{id:'LEGACY',status:'Filed',periodStart:from,periodEnd:to});expect(()=>assertVATUnlocked(db,from)).toThrow('approved/filed');expect(()=>saveVATPaper(db,{action:'prepare',from,to},'preparer',false)).toThrow('retained filed');});
