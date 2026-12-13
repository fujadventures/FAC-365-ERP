import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import initSqlJs,{type Database} from 'sql.js';
import {NextRequest} from 'next/server';
import {POST as createInvoice} from '@/app/api/ar/invoices/route';
import {GET as activityLog} from '@/app/api/finance/activity/route';
import {POST as allocate} from '@/app/api/ar/receipts/allocate/route';
import {POST as action,PUT as editInvoice} from '@/app/api/ar/invoices/[id]/route';
import {GET as pettyRegister,POST as petty} from '@/app/api/finance/petty-cash/route';
import {POST as accountVoucher} from '@/app/api/accounting/route';
import {GET as readWorkflow,POST as saveWorkflow} from '@/app/api/finance/workflow/route';
import {GET as readBudgets,POST as editBudget} from '@/app/api/data/route';
import {financeVATTransactions} from '@/lib/finance-vat-source';
const state=vi.hoisted(()=>({db:null as Database|null,user:{username:'finance',name:'Finance',role:'Employee',dept:'Finance'}}));
vi.mock('@/lib/db',async load=>({...await load<typeof import('@/lib/db')>(),getDb:async()=>state.db,saveDb:vi.fn()}));
vi.mock('@/lib/auth',()=>{const auth=async()=>({username:state.user.username,user:state.user});return {authenticate:auth,authenticateCsrf:auth}});
const request=(path:string,body?:object)=>new NextRequest('http://localhost'+path,body?{method:'POST',body:JSON.stringify(body)}:undefined);
beforeEach(async()=>{
 const SQL=await initSqlJs();state.db=new SQL.Database();state.user={username:'finance',name:'Finance',role:'Employee',dept:'Finance'};
 state.db.run(`
 CREATE TABLE chart_of_accounts(id TEXT PRIMARY KEY,code TEXT,type TEXT,isActive INTEGER,isControlAccount INTEGER,name TEXT,openingBalance REAL);
 INSERT INTO chart_of_accounts VALUES('cash','1000','Asset',1,0,'Cash',0),('bank','1010','Asset',1,0,'Operating Bank',0),('petty','1050','Asset',1,0,'Petty Cash',0),('ar','1100','Asset',1,1,'Receivables',0),('rev','4000','Revenue',1,0,'Sales',0),('vat','2210','Liability',1,0,'VAT',0),('expense','5100','Expense',1,0,'Office',0),('equity','3000','Equity',1,0,'Opening balance',0);
 CREATE TABLE journal_entries(id TEXT PRIMARY KEY,entryNo TEXT,date TEXT,reference TEXT,description TEXT,lines TEXT,status TEXT,reversalOf TEXT,createdBy TEXT,createdAt TEXT,postedAt TEXT,totalDebit REAL,totalCredit REAL);
 CREATE TABLE fiscal_periods(id TEXT PRIMARY KEY,status TEXT,startDate TEXT,endDate TEXT);
 CREATE TABLE customers(id TEXT PRIMARY KEY,name TEXT);INSERT INTO customers VALUES('C1','Customer One'),('C2','Customer Two');
 CREATE TABLE customer_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,customerId TEXT,date TEXT,dueDate TEXT,currency TEXT,subtotal REAL,vatAmount REAL,totalAmount REAL,status TEXT,reference TEXT,notes TEXT,createdBy TEXT,createdAt TEXT,updatedAt TEXT);
 INSERT INTO customer_invoices VALUES('I1','INV-1','C1','2026-11-01','2026-12-01','AED',100,0,100,'Sent','','','','','');
 CREATE TABLE invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,description TEXT,quantity REAL,unitPrice REAL,vatRate REAL,lineTotal REAL,accountId TEXT);
 INSERT INTO invoice_lines VALUES('LINE1','I1','Test',1,100,0,100,'rev');
 CREATE TABLE receipts(id TEXT PRIMARY KEY,receiptNo TEXT,customerId TEXT,date TEXT,amount REAL,currency TEXT,paymentMethod TEXT,bankAccountId TEXT,reference TEXT,allocatedAmount REAL,status TEXT,createdBy TEXT,createdAt TEXT);
 INSERT INTO receipts VALUES('R1','REC-1','C1','2026-11-02',100,'AED','Cash','','',0,'Unallocated','','');
 CREATE TABLE receipt_allocations(id TEXT PRIMARY KEY,receiptId TEXT,invoiceId TEXT,amount REAL);
 CREATE TABLE bank_accounts(id TEXT PRIMARY KEY,name TEXT,glAccountId TEXT,isActive INTEGER);
 INSERT INTO bank_accounts VALUES('B1','Operating bank','bank',1);
 CREATE TABLE finance_petty_cash(id TEXT PRIMARY KEY,type TEXT,amount REAL,description TEXT,date TEXT,category TEXT,receiptNo TEXT,dept TEXT,files TEXT,data TEXT,isDeleted INTEGER DEFAULT 0);
 CREATE TABLE finance_budgets(id TEXT PRIMARY KEY,dept TEXT,fiscalYear TEXT,allocated REAL,spent REAL,remaining REAL,status TEXT,notes TEXT,data TEXT,isDeleted INTEGER DEFAULT 0);
 INSERT INTO finance_budgets VALUES('BUD1','Finance','2026',1000,0,1000,'Active','Office','{"id":"BUD1","fiscalMonth":11,"pendingAmount":0}',0);
 CREATE TABLE lpos(id TEXT PRIMARY KEY,lpoNo TEXT,desc TEXT,supplier TEXT,amount REAL,date TEXT,dept TEXT,data TEXT);
 CREATE TABLE suppliers(id TEXT PRIMARY KEY,name TEXT);
 CREATE TABLE supplier_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,supplierId TEXT,date TEXT,status TEXT,reference TEXT);
 CREATE TABLE supplier_invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,description TEXT,quantity REAL,unitPrice REAL,vatRate REAL);
 CREATE TABLE vat_transactions(id TEXT PRIMARY KEY,date TEXT,type TEXT,reference TEXT,customerSupplier TEXT,taxableAmount REAL,vatRate REAL,vatAmount REAL,totalAmount REAL);
 `);
});
afterEach(()=>state.db?.close());
it('rejects cross-customer allocations and leaves all accounting records unchanged',async()=>{
 state.db!.run("UPDATE receipts SET customerId='C2'");
 const response=await allocate(request('/api/ar/receipts/allocate',{receiptId:'R1',invoiceId:'I1',amount:100}));
 expect(response.status).toBe(409);expect(state.db!.exec('SELECT COUNT(*) FROM receipt_allocations')[0].values[0][0]).toBe(0);
 expect(state.db!.exec('SELECT COUNT(*) FROM journal_entries')[0].values[0][0]).toBe(0);
});
it('rejects allocations to drafts',async()=>{
 state.db!.run("UPDATE customer_invoices SET status='Draft'");
 expect((await allocate(request('/api/ar/receipts/allocate',{receiptId:'R1',invoiceId:'I1',amount:100}))).status).toBe(409);
});
it('posts using the receipt bank and original date, and safely retries an allocation',async()=>{
 state.db!.run("UPDATE receipts SET paymentMethod='Bank Transfer',bankAccountId='B1'");
 const body={receiptId:'R1',invoiceId:'I1',amount:100,allocationId:'AL1'};
 expect((await allocate(request('/api/ar/receipts/allocate',body))).status).toBe(200);
 expect((await allocate(request('/api/ar/receipts/allocate',body))).status).toBe(200);
 const journal=state.db!.exec('SELECT date,lines FROM journal_entries')[0].values;
 expect(journal).toHaveLength(1);expect(journal[0][0]).toBe('2026-11-02');
 expect(JSON.parse(String(journal[0][1]))[0].accountId).toBe('bank');
});
it('rolls back allocation if posting fails',async()=>{
 state.db!.run('DROP TABLE journal_entries');
 expect((await allocate(request('/api/ar/receipts/allocate',{receiptId:'R1',invoiceId:'I1',amount:100}))).status).toBe(409);
 expect(state.db!.exec('SELECT COUNT(*) FROM receipt_allocations')[0].values[0][0]).toBe(0);
 expect(state.db!.exec("SELECT status FROM customer_invoices WHERE id='I1'")[0].values[0][0]).toBe('Sent');
});
it('keeps zero VAT through edit and balanced posting',async()=>{
 state.db!.run("UPDATE customer_invoices SET status='Draft'");
 const params={params:Promise.resolve({id:'I1'})};
 expect((await editInvoice(request('/api/ar/invoices/I1',{lines:[{description:'Zero VAT item',quantity:1,unitPrice:100,vatRate:0,accountId:'rev'}]}),params)).status).toBe(200);
 expect((await action(request('/api/ar/invoices/I1',{action:'send'}),params)).status).toBe(200);
 const row=state.db!.exec('SELECT totalDebit,totalCredit FROM journal_entries')[0].values[0];expect(row).toEqual([100,100]);
});
it('does not mark an invoice sent when a required ledger account is missing',async()=>{
 state.db!.run("UPDATE customer_invoices SET status='Draft';DELETE FROM chart_of_accounts WHERE id='rev'");
 expect((await action(request('/api/ar/invoices/I1',{action:'send'}),{params:Promise.resolve({id:'I1'})})).status).toBe(409);
 expect(state.db!.exec("SELECT status FROM customer_invoices WHERE id='I1'")[0].values[0][0]).toBe('Draft');
});
it('posts petty cash, budget deduction and ledger atomically and retries without doubling',async()=>{
 state.user={username:'finance.manager',name:'Finance Manager',role:'Manager',dept:'Finance'};
 const topup={id:'PC1',type:'topup',amount:200,description:'Documented opening float',date:'2026-11-02',ledgerAccountId:'equity',custodian:'Finance Custodian'};
 expect((await petty(request('/api/finance/petty-cash',topup))).status).toBe(200);
 const expense={id:'PC2',type:'expense',amount:50,description:'Stationery',date:'2026-11-03',department:'Finance',ledgerAccountId:'expense'};
 expect((await petty(request('/api/finance/petty-cash',expense))).status).toBe(200);
 expect((await petty(request('/api/finance/petty-cash',expense))).status).toBe(200);
 expect(state.db!.exec("SELECT spent,remaining FROM finance_budgets WHERE id='BUD1'")[0].values[0]).toEqual([50,950]);
 expect(state.db!.exec('SELECT COUNT(*) FROM journal_entries')[0].values[0][0]).toBe(2);
});
it('does not record an expense when the opening float has not been reconciled',async()=>{
 expect((await petty(request('/api/finance/petty-cash',{id:'PC1',type:'expense',amount:50,description:'Test',date:'2026-11-03',department:'Finance',ledgerAccountId:'expense'}))).status).toBe(409);
 expect(state.db!.exec('SELECT COUNT(*) FROM finance_petty_cash')[0].values[0][0]).toBe(0);
});
it('enforces server access even when a user crafts the request directly',async()=>{
 state.user={username:'employee',name:'Employee',role:'Employee',dept:'Marketing'};
 expect((await allocate(request('/api/ar/receipts/allocate',{receiptId:'R1',invoiceId:'I1',amount:100}))).status).toBe(403);
 expect((await editBudget(request('/api/data',{table:'finance_budgets',data:{id:'BUD1',allocated:99999}}))).status).toBe(403);
 expect(await (await readBudgets(request('/api/data?table=finance_budgets'))).json()).toEqual([]);
});
it('preserves legacy IDs/history and rejects stale updates in another session',async()=>{
 state.user.role='Super Admin';
 const data={id:'REQ-OLD',submittedBy:'employee',status:'Approved',title:'Legacy office item',estimatedAmount:100,history:[{action:'Manager Approved'}]};
 const created=await saveWorkflow(request('/api/finance/workflow?kind=requests',{data,version:0,migrate:true}));expect(created.status).toBe(200);
 const saved=await created.json();expect(saved.id).toBe('REQ-OLD');expect(saved._legacyFinancial).toBe(true);
 expect((await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:{...saved,status:'LPO Created',lpoNumber:'FAC-LPO-OLD'},version:1}))).status).toBe(200);
 expect((await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:saved,version:1}))).status).toBe(409);
 expect((await (await readWorkflow(request('/api/finance/workflow?kind=requests'))).json())[0].history).toEqual(expect.arrayContaining(data.history));
 expect(state.db!.exec('SELECT COUNT(*) FROM lpos')[0].values[0][0]).toBe(1);
});
it('cannot skip employee records directly to manager approval',async()=>{
 state.user={username:'employee',name:'Employee',role:'Employee',dept:'Marketing'};
 expect((await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:{id:'R2',submittedBy:'employee',status:'Approved'},version:0}))).status).toBe(409);
});
it('derives tax only from posted source invoices and excludes the duplicate manual reference',()=>{
 state.db!.run(`INSERT INTO journal_entries(id,reference,status) VALUES('J1','AR-INV-1','Posted');
 INSERT INTO vat_transactions VALUES('M1','2026-11-01','Sale','INV-1','Customer One',100,0,0,100)`);
 const rows=financeVATTransactions(state.db!);expect(rows).toHaveLength(1);expect(rows[0].id).toBe('SOURCE:customer_invoices:LINE1');expect(rows[0].vatAmount).toBe(0);
});

it('connects the existing approval stages through one LPO, supplier bill and payment without duplicate postings',async()=>{
 state.user.role='Super Admin';
 state.db!.run(`
 INSERT INTO chart_of_accounts VALUES('ap','2000','Liability',1,1,'Payables',0);
 DROP TABLE supplier_invoices;DROP TABLE supplier_invoice_lines;
 CREATE TABLE supplier_invoices(id TEXT PRIMARY KEY,invoiceNo TEXT,supplierId TEXT,date TEXT,dueDate TEXT,currency TEXT,subtotal REAL,vatAmount REAL,totalAmount REAL,paidAmount REAL,status TEXT,reference TEXT,notes TEXT,createdBy TEXT,createdAt TEXT,updatedAt TEXT);
 CREATE TABLE supplier_invoice_lines(id TEXT PRIMARY KEY,invoiceId TEXT,description TEXT,quantity REAL,unitPrice REAL,vatRate REAL,lineTotal REAL,accountId TEXT);
 CREATE TABLE supplier_payments(id TEXT PRIMARY KEY,paymentNo TEXT,supplierId TEXT,date TEXT,amount REAL,currency TEXT,paymentMethod TEXT,bankAccountId TEXT,reference TEXT,allocatedAmount REAL,status TEXT,createdBy TEXT,createdAt TEXT);
 CREATE TABLE supplier_payment_allocations(id TEXT PRIMARY KEY,paymentId TEXT,invoiceId TEXT,amount REAL);
 INSERT INTO suppliers VALUES('SUP1','Office Supplier');
 `);
 let data:any={id:'WF1',title:'Office order',type:'lpo',submittedBy:'employee',status:'Assigned',estimatedAmount:100,invoiceAmount:100,invoiceVat:0,vendorName:'Office Supplier',dept:'Finance',history:[]};
 let response=await saveWorkflow(request('/api/finance/workflow?kind=requests',{data,version:0}));expect(await response.clone().json()).not.toHaveProperty('error');data=await response.json();
 for(const status of ['Under Finance Review','Pending Manager Approval','Approved','LPO Created','LPO Available for Download','Invoice Submitted','Invoice Under Review','Invoice Approved','Payment Processing','Payment Completed','Completed']){
   const next={...data,status,...(status==='LPO Created'?{lpoNumber:'FAC-LPO-1'}:{}),...(status==='Payment Completed'?{paymentMethod:'Cash',paymentRef:'VOUCHER-1',paymentDate:'2026-11-07'}:{})};
   response=await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:next,version:data._version}));
   expect(await response.clone().json(),status).not.toHaveProperty('error');
   expect(response.status,status).toBe(200);data=await response.json();
 }
 expect(state.db!.exec('SELECT COUNT(*) FROM lpos')[0].values[0][0]).toBe(1);
 expect(state.db!.exec('SELECT status FROM supplier_invoices')[0].values[0][0]).toBe('Paid');
 expect(state.db!.exec('SELECT COUNT(*) FROM supplier_payments')[0].values[0][0]).toBe(1);
 expect(state.db!.exec('SELECT COUNT(*) FROM journal_entries')[0].values[0][0]).toBe(2);
 expect(state.db!.exec('SELECT SUM(totalDebit)-SUM(totalCredit) FROM journal_entries')[0].values[0][0]).toBe(0);
});
import {GET as financeOverview} from '@/app/api/finance/overview/route';
it('allocates new shared request numbers without changing legacy IDs or duplicating retry tokens',async()=>{
 const first={id:'FAC-REQ-001',_clientToken:'token-one',title:'Office supplies',estimatedAmount:100,submittedBy:'finance',status:'Assigned'};
 const created=await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:first,version:0}));
 expect(created.status).toBe(200);const one=await created.json();
 const createdAgain=await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:{...first,_clientToken:'token-two',title:'Another order'},version:0}));
 expect(createdAgain.status).toBe(200);const two=await createdAgain.json();expect(two.id).not.toBe(one.id);
 const retry=await saveWorkflow(request('/api/finance/workflow?kind=requests',{data:first,version:0}));
 expect((await retry.json()).id).toBe(one.id);
 expect((await (await readWorkflow(request('/api/finance/workflow?kind=requests'))).json())).toHaveLength(2);
});
it('shows canonical budget and posted monthly values on the dashboard',async()=>{
 state.db!.run(`CREATE TABLE fixed_assets(id TEXT,purchaseCost REAL,accumulatedDepreciation REAL,status TEXT);
 INSERT INTO journal_entries(id,date,status,lines) VALUES('J1','2026-01-02','Posted','[{"accountId":"expense","debit":50,"credit":0},{"accountId":"cash","debit":0,"credit":50}]');`);
 const result=await (await financeOverview(request('/api/finance/overview?year=2026'))).json();
 expect(result.budgets).toHaveLength(1);expect(result.monthly[0].expenses).toBe(50);expect(result.pettyCash).toBe(0);
});

it('saves rounded invoice totals consistently with its zero and taxable lines', async () => {
 const response = await createInvoice(request('/api/ar/invoices', {customerId:'C1',lines:[{description:'Fractional',quantity:3,unitPrice:0.333,vatRate:5,accountId:'rev'},{description:'Zero rated',quantity:1,unitPrice:10,vatRate:0,accountId:'rev'}]}));
 expect(response.status).toBe(201);
 const result = await response.json();
 expect(result.invoice.subtotal).toBe(11); expect(result.invoice.vatAmount).toBe(0.05);expect(result.invoice.totalAmount).toBe(11.05);
});
it('does not keep an invoice header when its lines fail to save', async () => {
 state.db!.run("CREATE TRIGGER reject_invoice_line BEFORE INSERT ON invoice_lines BEGIN SELECT RAISE(ABORT, 'Test failure'); END");
 const response=await createInvoice(request('/api/ar/invoices',{customerId:'C1',lines:[{description:'Test',quantity:1,unitPrice:100,vatRate:0}]}));
 expect(response.status).toBe(400);
 expect(state.db!.exec('SELECT COUNT(*) FROM customer_invoices')[0].values[0][0]).toBe(1);
});
it('includes posted accounting entries and workflow history in the finance activity log', async () => {
 state.db!.run('CREATE TABLE finance_activities(id TEXT PRIMARY KEY,date TEXT,type TEXT,description TEXT,department TEXT,amount REAL,user TEXT,details TEXT,isDeleted INTEGER)');
 await allocate(request('/api/ar/receipts/allocate',{receiptId:'R1',invoiceId:'I1',amount:100}));
 const response=await activityLog(request('/api/finance/activity'));
 expect(response.status).toBe(200);
 const events=await response.json();expect(events.some((e:{id:string})=>e.id.startsWith('JOURNAL:'))).toBe(true);
 state.user={username:'employee',name:'Employee',role:'Employee',dept:'Marketing'};
 expect((await activityLog(request('/api/finance/activity'))).status).toBe(403);
});

it('keeps an employee expense pending until manager approval, then posts it once', async () => {
 state.user={username:'finance.manager',name:'Finance Manager',role:'Manager',dept:'Finance'};
 await petty(request('/api/finance/petty-cash',{id:'FLOAT',type:'topup',amount:200,description:'Documented float',date:'2026-11-02',ledgerAccountId:'equity',custodian:'Finance Custodian'}));
 state.user={username:'employee',name:'Employee',role:'Employee',dept:'Finance'};
 const submitted=await petty(request('/api/finance/petty-cash',{id:'EXP',type:'expense',amount:50,description:'Supplies',date:'2026-11-03',department:'Finance',ledgerAccountId:'expense'}));
 expect(submitted.status).toBe(200);expect(JSON.parse((await submitted.json()).row.data).status).toBe('Pending Approval');
 expect(state.db!.exec('SELECT COUNT(*) FROM journal_entries')[0].values[0][0]).toBe(1);
 expect((await petty(request('/api/finance/petty-cash',{action:'approve',id:'EXP'}))).status).toBe(403);
 state.user={username:'finance.manager',name:'Finance Manager',role:'Manager',dept:'Finance'};
 expect((await petty(request('/api/finance/petty-cash',{action:'approve',id:'EXP'}))).status).toBe(200);
 expect((await petty(request('/api/finance/petty-cash',{action:'approve',id:'EXP'}))).status).toBe(409);
 expect(state.db!.exec('SELECT COUNT(*) FROM journal_entries')[0].values[0][0]).toBe(2);
});

it('reflects posted 1050 vouchers, reversals and native expenses in one petty cash balance', async () => {
  state.user = { username: 'finance.manager', name: 'Finance Manager', role: 'Manager', dept: 'Finance' };
  state.db!.run("UPDATE chart_of_accounts SET openingBalance=20 WHERE id='petty'");
  state.db!.run("INSERT INTO finance_petty_cash (id,type,amount,description,date) VALUES ('OLD','topup',999,'Historical unposted entry','2026-11-01')");
  const voucher = (id: string, reference: string, cashIn: boolean, amount: number, postNow: boolean) =>
    accountVoucher(request('/api/accounting', { table: 'journal_entries', action: 'post-entry', data: {
      id, reference, postNow, date: '2026-11-02', description: reference,
      lines: [
        { accountId: '1050', debit: cashIn ? amount : 0, credit: cashIn ? 0 : amount },
        { accountId: 'bank', debit: cashIn ? 0 : amount, credit: cashIn ? amount : 0 },
      ],
    } }));
  expect((await voucher('REC1', 'REC-001', true, 200, true)).status).toBe(200);
  expect((await voucher('PAY1', 'PAY-001', false, 40, true)).status).toBe(200);
  expect((await voucher('DRAFT1', 'REC-DRAFT', true, 400, false)).status).toBe(200);
  const read = async () => (await pettyRegister(request('/api/finance/petty-cash'))).json();
  let result = await read();
  expect(result.balance).toBe(180);
  expect(result.entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ voucherReference: 'REC-001', type: 'topup', amount: 200 }),
    expect.objectContaining({ voucherReference: 'PAY-001', type: 'expense', amount: 40 }),
    expect.objectContaining({ id: 'OLD', ledgerPosted: false }),
  ]));
  expect(result.entries.some((row: { voucherReference?: string }) => row.voucherReference === 'REC-DRAFT')).toBe(false);

  const expense = { id: 'PC-CASH', type: 'expense', amount: 60, description: 'Stationery', date: '2026-11-03',
    department: 'Finance', ledgerAccountId: 'expense', category: 'Office Supplies' };
  expect((await petty(request('/api/finance/petty-cash', expense))).status).toBe(200);
  result = await read();
  expect(result.balance).toBe(120);
  expect(result.entries.filter((row: { voucherReference?: string }) => row.voucherReference === 'PETTY:PC-CASH')).toHaveLength(1);

  const reversal = await accountVoucher(request('/api/accounting', { table: 'journal_entries', action: 'reverse-entry', data: { id: 'PAY1' } }));
  expect(reversal.status).toBe(200);
  result = await read();
  expect(result.balance).toBe(160);
  expect(result.entries).toContainEqual(expect.objectContaining({ voucherReference: 'REV-PAY-001', type: 'topup', amount: 40 }));
});
