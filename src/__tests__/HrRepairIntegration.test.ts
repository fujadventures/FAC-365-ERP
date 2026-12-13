import {savePayrollBank} from '@/lib/hr-payroll-banks';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import initSqlJs,{type Database} from 'sql.js';
import {saveHrRecord,withHrVersions} from '@/lib/hr-record-store';
import {calculateControlledPayroll,payrollRunAction,payrollProjection,adoptManualPayroll,adoptedPayrollIds} from '@/lib/hr-payroll-store';
import {queryById,queryAll} from '@/lib/db';
let db:Database;
const balance={total:30,pending:0,used:0};
beforeEach(async()=>{const SQL=await initSqlJs();db=new SQL.Database();db.run(`
 CREATE TABLE employees(id TEXT PRIMARY KEY,name TEXT,dept TEXT,status TEXT,email TEXT,"join" TEXT);INSERT INTO employees VALUES('E1','Test Employee','IT','Active','employee@example.test','2020-01-01');
 CREATE TABLE leave_requests(id TEXT PRIMARY KEY,empId TEXT,type TEXT,"from" TEXT,"to" TEXT,days REAL,status TEXT);
 CREATE TABLE leave_balances(id TEXT PRIMARY KEY,empId TEXT,year TEXT,annual TEXT,sick TEXT,emergency TEXT,unpaid TEXT,updatedAt TEXT);
 CREATE TABLE salary_structures(id TEXT PRIMARY KEY,empId TEXT,basic REAL,housing REAL,transport REAL,otherAllowances REAL,deductions REAL,effectiveFrom TEXT,effectiveTo TEXT,currency TEXT);
 INSERT INTO salary_structures VALUES('S1','E1',1000,200,100,0,100,'2026-01-01','','AED');
 CREATE TABLE payroll_runs(id TEXT PRIMARY KEY,runNo TEXT,periodStart TEXT,periodEnd TEXT,payDate TEXT,frequency TEXT,status TEXT,totalGross REAL,totalDeductions REAL,totalNet REAL,employeeCount INTEGER,createdBy TEXT,createdAt TEXT,approvedBy TEXT,approvedAt TEXT);
 CREATE TABLE payslips(id TEXT PRIMARY KEY,runId TEXT,empId TEXT,empName TEXT,periodStart TEXT,periodEnd TEXT,basic REAL,housing REAL,transport REAL,otherAllowances REAL,grossSalary REAL,totalDeductions REAL,netSalary REAL,currency TEXT,paymentMethod TEXT,status TEXT,wageProtectionSystemRef TEXT);
 CREATE TABLE payroll(id TEXT PRIMARY KEY,empId TEXT,month TEXT,year INTEGER,status TEXT,basic REAL,allowances REAL,overtime REAL,bonus REAL,deductions REAL,netPay REAL);
 CREATE TABLE chart_of_accounts(id TEXT PRIMARY KEY,code TEXT,type TEXT,isActive INTEGER);
 INSERT INTO chart_of_accounts VALUES('exp','5000','Expense',1),('payable','2100','Liability',1),('deduction','2150','Liability',1),('bank','1010','Asset',1);
 CREATE TABLE bank_accounts(id TEXT PRIMARY KEY,glAccountId TEXT,isActive INTEGER);INSERT INTO bank_accounts VALUES('BANK','bank',1);
 CREATE TABLE journal_entries(id TEXT PRIMARY KEY,entryNo TEXT,date TEXT,reference TEXT,description TEXT,lines TEXT,status TEXT,reversalOf TEXT,createdBy TEXT,createdAt TEXT,postedAt TEXT,totalDebit REAL,totalCredit REAL);
 CREATE TABLE fiscal_periods(id TEXT PRIMARY KEY,status TEXT,startDate TEXT,endDate TEXT);
 CREATE TABLE candidates(id TEXT PRIMARY KEY,interviewStatus TEXT);
 CREATE TABLE hr_service_requests(id TEXT PRIMARY KEY,type TEXT,status TEXT,requiresManager INTEGER);
 `);db.run('INSERT INTO leave_balances VALUES(?,?,?,?,?,?,?,?)',['LB1','E1','2026',JSON.stringify(balance),JSON.stringify(balance),JSON.stringify(balance),JSON.stringify(balance),'']);});
afterEach(()=>db.close());
const request={id:'L1',empId:'E1',type:'Annual Leave',from:'2026-11-02',to:'2026-11-04',days:3,status:'Pending'};
const read=(table:string,id:string)=>queryById(db,table,id)!;
const buckets=()=>JSON.parse(String(read('leave_balances','LB1').annual));
function saveLeave(row:Record<string,unknown>){db.run('BEGIN');try{const result=saveHrRecord(db,'leave_requests',row,queryById(db,'leave_requests',String(row.id)),true);db.run('COMMIT');return result;}catch(e){db.run('ROLLBACK');throw e}}
const run={id:'RUN1',frequency:'Monthly',periodStart:'2026-11-01',periodEnd:'2026-11-30',payDate:'2026-11-30'};
function transact<T>(fn:()=>T){db.run('BEGIN');try{const result=fn();db.run('COMMIT');return result}catch(e){db.run('ROLLBACK');throw e}}
const approval={runId:'RUN1',expenseAccountId:'exp',payableAccountId:'payable',deductionsAccountId:'deduction'};
it('reserves leave through manager approval and consumes it once at HR approval',()=>{let row=saveLeave(request);expect(buckets()).toMatchObject({pending:3,used:0});row=saveLeave({...row,status:'Manager Approved'});expect(buckets()).toMatchObject({pending:3,used:0});row=saveLeave({...row,status:'Approved'});expect(buckets()).toMatchObject({pending:0,used:3});saveLeave(row);expect(buckets()).toMatchObject({pending:0,used:3});});
it('releases rejected leave without deducting used days',()=>{const row=saveLeave(request);saveLeave({...row,status:'Rejected'});expect(buckets()).toMatchObject({pending:0,used:0});});
it('rejects stale approval changes',()=>{const row=saveLeave(request);saveLeave({...row,status:'Manager Approved'});expect(()=>saveLeave({...row,status:'Rejected'})).toThrow(/changed/);expect(buckets().pending).toBe(3)});
it('rejects overlapping dates and preserves the first reservation',()=>{saveLeave(request);expect(()=>saveLeave({...request,id:'L2'})).toThrow(/overlapping/);expect(buckets().pending).toBe(3)});
it('rejects insufficient entitlement',()=>{db.run('UPDATE leave_balances SET annual=?',[JSON.stringify({...balance,total:2})]);expect(()=>saveLeave(request)).toThrow(/Insufficient/);expect(queryAll(db,'leave_requests')).toHaveLength(0)});
it('rejects invalid or reversed dates',()=>{expect(()=>saveLeave({...request,from:'2026-11-10'})).toThrow(/date/);expect(()=>saveLeave({...request,from:'2026-02-30'})).toThrow(/date/)});
it('rolls back reservation when request saving fails',()=>{db.run("CREATE TRIGGER reject_leave BEFORE INSERT ON leave_requests BEGIN SELECT RAISE(ABORT,'failed'); END");expect(()=>saveLeave(request)).toThrow();expect(buckets().pending).toBe(0)});
it('does not let a manager rewrite balance counters directly',()=>{expect(()=>saveHrRecord(db,'leave_balances',{...read('leave_balances','LB1'),annual:JSON.stringify({...balance,used:5})},read('leave_balances','LB1'),false)).toThrow(/administration/)});
it('does not allow candidate Hired as a disconnected field update',()=>{expect(()=>saveHrRecord(db,'candidates',{id:'C1',interviewStatus:'Hired'},null,true)).toThrow(/Onboarding/)});
it('requires onboarding verification before completion',()=>{expect(()=>saveHrRecord(db,'hr_service_requests',{id:'O1',type:'Onboarding',status:'Completed'},{id:'O1',type:'Onboarding',status:'HR Processing'},true)).toThrow(/checks/)});
it('selects the latest applicable salary structure, not a future salary',()=>{db.run("INSERT INTO salary_structures VALUES('FUTURE','E1',9000,0,0,0,0,'2027-01-01','','AED')");const result=transact(()=>calculateControlledPayroll(db,run,'hr'));expect(result.payslips[0].grossSalary).toBe(1300);expect(payrollProjection(db)[0]).toMatchObject({month:11,year:2026,netPay:1200,status:'Draft'});});
it('reports employees missing salary structures',()=>{db.run('DELETE FROM salary_structures');expect(()=>transact(()=>calculateControlledPayroll(db,run,'hr'))).toThrow(/Missing/);expect(queryAll(db,'payroll_runs')).toHaveLength(0)});
it('blocks unreviewed mid-month proration',()=>{db.run(`UPDATE employees SET "join"='2026-11-15'`);expect(()=>transact(()=>calculateControlledPayroll(db,run,'hr'))).toThrow(/proration/)});
it('prevents duplicate and overlapping runs',()=>{transact(()=>calculateControlledPayroll(db,run,'hr'));expect(()=>transact(()=>calculateControlledPayroll(db,{...run,id:'RUN2'},'hr'))).toThrow(/exists/)});
it('rolls back the run when a payslip fails',()=>{db.run("CREATE TRIGGER reject_slip BEFORE INSERT ON payslips BEGIN SELECT RAISE(ABORT,'failed'); END");expect(()=>transact(()=>calculateControlledPayroll(db,run,'hr'))).toThrow();expect(queryAll(db,'payroll_runs')).toHaveLength(0)});
it('posts approval, releases and records payment exactly once',()=>{transact(()=>calculateControlledPayroll(db,run,'hr'));transact(()=>payrollRunAction(db,'approve-run',approval,'finance'));transact(()=>payrollRunAction(db,'approve-run',approval,'finance'));expect(queryAll(db,'journal_entries')).toHaveLength(1);expect(()=>transact(()=>calculateControlledPayroll(db,run,'hr'))).toThrow(/Approved/);transact(()=>payrollRunAction(db,'release-run',{runId:'RUN1'},'hr'));const data={runId:'RUN1',bankAccountId:'BANK',paymentDate:'2026-11-30',paymentRef:'EXTERNAL-1'};transact(()=>payrollRunAction(db,'pay-run',data,'finance'));transact(()=>payrollRunAction(db,'pay-run',data,'finance'));expect(queryAll(db,'journal_entries')).toHaveLength(2);expect(payrollProjection(db)[0]).toMatchObject({status:'Paid',paymentDate:'2026-11-30'});});
it('does not release unapproved payroll',()=>{transact(()=>calculateControlledPayroll(db,run,'hr'));expect(()=>transact(()=>payrollRunAction(db,'release-run',{runId:'RUN1'},'hr'))).toThrow(/approve/)});
it('rolls back approval when ledger posting fails',()=>{transact(()=>calculateControlledPayroll(db,run,'hr'));db.run('DROP TABLE journal_entries');expect(()=>transact(()=>payrollRunAction(db,'approve-run',approval,'finance'))).toThrow(/journal/);expect(read('payroll_runs','RUN1').approvedBy).toBeNull()});
it('rejects overlapping manual payroll records instead of double counting',()=>{db.run("INSERT INTO payroll(id,empId,month,year,status) VALUES('OLD','E1','11',2026,'Paid')");expect(()=>transact(()=>calculateControlledPayroll(db,run,'hr'))).toThrow(/legacy/)});

it('prepares a reviewed manual draft once and retains its original record',()=>{db.run("INSERT INTO payroll VALUES('MANUAL','E1','11',2026,'Draft',1000,100,50,20,70,1100)");const id=transact(()=>adoptManualPayroll(db,'MANUAL','hr'));expect(transact(()=>adoptManualPayroll(db,'MANUAL','hr'))).toBe(id);expect(queryAll(db,'payroll_runs')).toHaveLength(1);expect(adoptedPayrollIds(db).has('MANUAL')).toBe(true);expect(read('payroll','MANUAL').status).toBe('Draft');expect(payrollProjection(db)[0]).toMatchObject({netPay:1100,allowances:100,overtime:50,bonus:20});});
it('refuses malformed manual payroll totals',()=>{db.run("INSERT INTO payroll VALUES('MANUAL','E1','11',2026,'Draft',1000,100,50,20,70,9999)");expect(()=>transact(()=>adoptManualPayroll(db,'MANUAL','hr'))).toThrow(/total/);expect(queryAll(db,'payroll_runs')).toHaveLength(0)});
it('rejects unsupported or invalid extra payroll amounts',()=>{expect(()=>transact(()=>calculateControlledPayroll(db,{...run,additionalDeductions:{E1:-10}},'hr'))).toThrow(/adjustment/);});

it('normalizes numeric-string adjustments before calculating gross pay',()=>{const result=transact(()=>calculateControlledPayroll(db,{...run,adjustmentReason:'Authorized allowance',additionalAllowances:{E1:'100'}},'hr'));expect(result.payslips[0].grossSalary).toBe(1400);expect(result.payslips[0].otherAllowances).toBe(100)});
it('rejects payment before release without posting another journal',()=>{transact(()=>calculateControlledPayroll(db,run,'hr'));transact(()=>payrollRunAction(db,'approve-run',approval,'finance'));expect(()=>transact(()=>payrollRunAction(db,'pay-run',{runId:'RUN1',bankAccountId:'BANK',paymentDate:'2026-11-30',paymentRef:'T1'},'finance'))).toThrow(/Release/);expect(queryAll(db,'journal_entries')).toHaveLength(1)});

it('snapshots reviewed bank instructions and calculates reviewed unpaid leave and overtime',()=>{
 db.run('ALTER TABLE payslips ADD COLUMN bankAccount TEXT');
 const base='0330000000000000123';let mod=0;for(const char of base+'101400')mod=(mod*10+Number(char))%97;
 const iban='AE'+String(98-mod).padStart(2,'0')+base;
 savePayrollBank(db,{empId:'E1',iban,bankName:'Test Bank',reviewConfirmed:true},'hr');
 db.run("INSERT INTO leave_requests VALUES('UNPAID','E1','Unpaid Leave','2026-11-01','2026-11-03',3,'Approved')");
 const result=calculateControlledPayroll(db,{...run,id:'BANK-RUN',adjustmentReason:'Approved policy and overtime evidence',unpaidLeaveBasis:'Basic',reviewedOvertime:{E1:{hours:5,rate:20}}},'hr');
 expect(result.payslips[0].bankAccount).toBe(iban);
 expect(result.payslips[0].grossSalary).toBe(1400);
 expect(result.payslips[0].totalDeductions).toBe(200);
 expect(result.payslips[0].netSalary).toBe(1200);
 expect(queryById(db,'payslips',result.payslips[0].id)?.bankAccount).toBe(iban);
 expect(()=>savePayrollBank(db,{empId:'E1',iban,bankName:'Test Bank',reviewConfirmed:true,version:0},'hr')).toThrow(/changed/);
});
