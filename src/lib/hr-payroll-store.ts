import {reviewedMonthlySalary} from '@/lib/hr-payroll-proration';
import {payrollBanks} from '@/lib/hr-payroll-banks';
import { queryAll, queryById, upsert } from '@/lib/db';
import type { Database } from 'sql.js';
import { calculatePayrollRun, round2 } from '@/lib/payroll';
import { postingLedgers, postJournalEntry } from '@/lib/finance-store';
import { isFinancePostingLocked } from '@/lib/finance-close';
import type { Employee, SalaryStructure, PayrollRun, Payslip } from '@/types';
type Row=Record<string,unknown>;
export function ensurePayrollControl(db:Database){db.run('CREATE TABLE IF NOT EXISTS hr_payroll_control(id TEXT PRIMARY KEY,data TEXT NOT NULL)');}
function control(db:Database,id:string):Row{ensurePayrollControl(db);const value=db.exec('SELECT data FROM hr_payroll_control WHERE id=?',[id])[0]?.values[0]?.[0];return value?JSON.parse(String(value)):{};}
function saveControl(db:Database,id:string,value:Row){db.run('INSERT INTO hr_payroll_control(id,data) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data',[id,JSON.stringify(value)]);}
const validDate=(s:unknown)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function save(db:Database,table:string,row:object){if(!upsert(db,table,row as Row))throw new Error('Could not save '+table);}
export function payrollProjection(db:Database):Row[]{
 const employees=queryAll(db,'employees');
 return queryAll(db,'payslips').map(p=>({id:'WPS:'+p.id,empId:p.empId,empName:p.empName,dept:employees.find(e=>e.id===p.empId)?.dept||'',month:Number(String(p.periodEnd).slice(5,7)),year:Number(String(p.periodEnd).slice(0,4)),basic:p.basic,allowances:Number(p.housing||0)+Number(p.transport||0)+Number(p.otherAllowances||0),overtime:0,bonus:0,deductions:p.totalDeductions,netPay:p.netSalary,status:p.status==='Paid'?'Paid':p.status==='Released'?'Processed':'Draft',paymentDate:p.status==='Paid'?String(control(db,String(p.runId)).paymentDate||''):'',slipData:'',description:'Linked payroll run '+p.runId,...((control(db,String(p.runId)).legacyBreakdown as Record<string,object>|undefined)?.[String(p.id)]||{})}));
}
export function calculateControlledPayroll(db:Database,data:Row,actor:string){
 ensurePayrollControl(db);
 const start=String(data.periodStart||''),end=String(data.periodEnd||'');
 if(!validDate(start)||!validDate(end)||end<start||!validDate(data.payDate))throw new Error('Valid payroll start, end and pay dates are required.');
 if(data.frequency!=='Monthly')throw new Error('Weekly/biweekly calculations require an approved proration policy. Use Monthly for now.');
 const periodDays=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
 if(start.slice(8)!=='01'||new Date(Date.parse(end)+86400000).toISOString().slice(8,10)!=='01'||start.slice(0,7)!==end.slice(0,7))throw new Error('Monthly runs must cover exactly one complete calendar month.');
 if(isFinancePostingLocked(db,end))throw new Error('Payroll period is closed.');
 const runs=queryAll(db,'payroll_runs');
 const same=runs.find(r=>r.periodStart===start&&r.periodEnd===end);
 if(same){if(!data.id||same.id!==data.id)throw new Error('A payroll run already exists for this period. Open the existing run.');if(same.status!=='Calculated'&&same.status!=='Draft'||control(db,String(same.id)).approvedBy)throw new Error('Approved payroll cannot be recalculated.');}
 if(runs.some(r=>r.id!==data.id&&String(r.periodStart)<=end&&String(r.periodEnd)>=start))throw new Error('A payroll run overlaps this period.');
 const employees=queryAll(db,'employees').filter(e=>e.status==='Active'&&(!e.join||String(e.join)<=end)) as unknown as Employee[];
 const legacy=queryAll(db,'payroll').filter(p=>employees.some(e=>e.id===p.empId)&&Number(p.month)===Number(end.slice(5,7))&&Number(p.year)===Number(end.slice(0,4)));
 if(legacy.length)throw new Error('Existing monthly payroll records overlap this run. Reconcile those legacy records before calculating.');
 const structures=queryAll(db,'salary_structures'),leaves=queryAll(db,'leave_requests');const map:Record<string,SalaryStructure>={};
 const calculated:Record<string,ReturnType<typeof reviewedMonthlySalary>>={};
 if(!employees.length)throw new Error('No active employees are eligible for this period.');
 for(const emp of employees){const details=reviewedMonthlySalary(emp as unknown as Row,structures,leaves,start,end,data);map[emp.id]=details.structure;calculated[emp.id]=details;}
 for(const key of ['additionalDeductions','additionalAllowances'])for(const [employeeId,value] of Object.entries((data[key]||{}) as Row)){if(!employees.some(e=>e.id===employeeId)||!Number.isFinite(Number(value))||Number(value)<0)throw new Error('Invalid reviewed payroll adjustment.');}
 const overtime:Record<string,number>={};
 for(const [id,entry] of Object.entries((data.reviewedOvertime||{}) as Record<string,Row>)){const hours=Number(entry.hours||0),rate=Number(entry.rate||0);if(!employees.some(e=>e.id===id)||!Number.isFinite(hours)||!Number.isFinite(rate)||hours<0||rate<0||hours>744||hours>0&&(!rate||!String(data.adjustmentReason||'').trim()))throw new Error('Overtime requires reviewed hours, an approved hourly rate and a reason.');overtime[id]=round2(hours*rate);}
 const deductions=Object.fromEntries(employees.map(e=>[e.id,round2(Number((data.additionalDeductions as Row|undefined)?.[e.id]||0)+calculated[e.id].unpaidDeduction)]));
 const allowances=Object.fromEntries(employees.map(e=>[e.id,round2(Number((data.additionalAllowances as Row|undefined)?.[e.id]||0)+(overtime[e.id]||0))]));
 if(Object.values((data.additionalDeductions||{}) as Row).some(n=>Number(n)>0)||Object.values((data.additionalAllowances||{}) as Row).some(n=>Number(n)>0)){if(!String(data.adjustmentReason||'').trim())throw new Error('Record an adjustment reason.');}
 const run={...data,id:data.id||'PRUN-'+crypto.randomUUID(),runNo:data.runNo||data.id||'PAY-'+crypto.randomUUID(),status:'Draft',createdBy:actor,createdAt:new Date().toISOString()} as unknown as PayrollRun;
 const result=calculatePayrollRun({run,employees,structures:map,additionalDeductions:deductions,additionalAllowances:allowances});
 const banks=payrollBanks(db);
 for(const p of result.payslips){const bank=banks.find(b=>b.empId===p.empId);if(bank?.reviewedBy)p.bankAccount=String(bank.iban);if(p.netSalary<0||p.totalDeductions>p.grossSalary)throw new Error('Deductions exceed gross salary: '+p.empName);}
 save(db,'payroll_runs',result.run);
 db.run('DELETE FROM payslips WHERE runId=?',[run.id]);
 result.payslips.forEach(p=>save(db,'payslips',p));
 saveControl(db,run.id,{adjustmentReason:data.adjustmentReason||'',periodDays,prorationPolicy:data.prorationPolicy||'FullMonth',unpaidLeaveBasis:data.unpaidLeaveBasis||'',calculations:calculated,reviewedOvertime:data.reviewedOvertime||{},legacyBreakdown:Object.fromEntries(result.payslips.map(p=>[p.id,{overtime:overtime[p.empId]||0,allowances:round2(p.housing+p.transport+p.otherAllowances-(overtime[p.empId]||0))}]))});
 return result;
}
export function payrollRunAction(db:Database,action:string,data:Row,actor:string){
 ensurePayrollControl(db);const id=String(data.runId||'');const run=queryById(db,'payroll_runs',id);if(!run)throw new Error('Payroll run not found.');
 const meta=control(db,id);const slips=queryAll(db,'payslips').filter(p=>p.runId===id);
 if(!slips.length)throw new Error('This payroll run has no payslips.');
 if(action==='approve-run'){
  if(meta.approvedBy)return {success:true};
  if(run.status!=='Calculated')throw new Error('Calculate this run before approval.');
  if(isFinancePostingLocked(db,String(run.periodEnd)))throw new Error('Payroll period is closed.');
  const accounts=postingLedgers(db);
  const requireAccount=(key:string,type:string)=>{const a=accounts.find(a=>a.id===data[key]&&a.type===type&&Number(a.isActive)===1);if(!a)throw new Error('Select an active '+type+' account for '+key);return String(a.id)};
  const expense=requireAccount('expenseAccountId','Expense'),payable=requireAccount('payableAccountId','Liability');
  const gross=round2(slips.reduce((n,p)=>n+Number(p.grossSalary),0)),net=round2(slips.reduce((n,p)=>n+Number(p.netSalary),0)),deductions=round2(gross-net);
  const deduction=deductions?requireAccount('deductionsAccountId','Liability'):payable;
  const journal=postJournalEntry(db,{date:String(run.periodEnd),reference:'PAYROLL:'+id,description:'Approved payroll '+id,createdBy:actor,lines:[{accountId:expense,debit:gross,credit:0},{accountId:payable,debit:0,credit:net},...(deductions?[{accountId:deduction,debit:0,credit:deductions}]:[])]});
  if(!journal)throw new Error('Payroll journal could not be posted.');
  saveControl(db,id,{...meta,approvedBy:actor,approvedAt:new Date().toISOString(),payableAccountId:payable,journalId:journal});
  save(db,'payroll_runs',{...run,approvedBy:actor,approvedAt:new Date().toISOString()});
 }else if(action==='release-run'){
  if(run.status==='Released'||run.status==='Paid')return {success:true};
  if(!meta.approvedBy||run.status!=='Calculated')throw new Error('Finance must approve and post this run first.');
  slips.forEach(p=>save(db,'payslips',{...p,status:'Released'}));save(db,'payroll_runs',{...run,status:'Released'});
 }else if(action==='pay-run'){
  if(run.status==='Paid')return {success:true};
  if(run.status!=='Released'||!meta.journalId)throw new Error('Release the approved payroll first.');
  if(!validDate(data.paymentDate)||!String(data.paymentRef||'').trim())throw new Error('Payment date and transaction reference are required.');
  if(isFinancePostingLocked(db,String(data.paymentDate)))throw new Error('Payment period is closed.');
  const bank=queryAll(db,'bank_accounts').find(b=>b.id===data.bankAccountId&&Number(b.isActive)===1);const account=postingLedgers(db).find(a=>(a.id===bank?.glAccountId||a.code===bank?.glAccountId)&&a.type==='Asset'&&Number(a.isActive)===1);
  if(!account)throw new Error('Select an active paying bank linked to an asset ledger account.');
  const net=round2(slips.reduce((n,p)=>n+Number(p.netSalary),0));
  const journal=postJournalEntry(db,{date:String(data.paymentDate),reference:'PAYROLL-PAY:'+id,description:'Payroll payment '+String(data.paymentRef),createdBy:actor,lines:[{accountId:String(meta.payableAccountId),debit:net,credit:0},{accountId:String(account.id),debit:0,credit:net}]});
  if(!journal)throw new Error('Payroll payment journal could not be posted.');
  slips.forEach(p=>save(db,'payslips',{...p,status:'Paid',wageProtectionSystemRef:String(data.paymentRef)}));save(db,'payroll_runs',{...run,status:'Paid'});
  saveControl(db,id,{...meta,paymentDate:data.paymentDate,paymentRef:data.paymentRef,paymentJournalId:journal});
 }else throw new Error('Unsupported payroll action.');
 return {success:true};
}

export function adoptedPayrollIds(db:Database):Set<string>{ensurePayrollControl(db);return new Set(queryAll(db,'hr_payroll_control').flatMap(r=>{try{return JSON.parse(String(r.data)).legacyIds||[]}catch{return []}}));}
export function adoptManualPayroll(db:Database,id:string,actor:string){
 ensurePayrollControl(db);const prior=queryAll(db,'hr_payroll_control').find(r=>{try{return (JSON.parse(String(r.data)).legacyIds||[]).includes(id)}catch{return false}});if(prior)return String(prior.id);
 const row=queryById(db,'payroll',id);if(!row||row.status!=='Draft')throw new Error('Only a reviewed Draft manual payroll can be prepared. Reconcile historical processed or paid records separately.');
 const employee=queryById(db,'employees',String(row.empId));if(!employee)throw new Error('Employee not found.');
 const month=Number(row.month),year=Number(row.year);if(!Number.isInteger(month)||month<1||month>12||!Number.isInteger(year)||year<1900)throw new Error('Invalid payroll period.');
 const start=year+'-'+String(month).padStart(2,'0')+'-01',end=new Date(Date.UTC(year,month,0)).toISOString().slice(0,10);
 if(isFinancePostingLocked(db,end))throw new Error('Payroll period is closed.');
 if(queryAll(db,'payroll_runs').some(r=>String(r.periodStart)<=end&&String(r.periodEnd)>=start))throw new Error('A run already covers this period. Reconcile the manual record with that run.');
 const basic=Number(row.basic||0),allowances=Number(row.allowances||0),overtime=Number(row.overtime||0),bonus=Number(row.bonus||0),deductions=Number(row.deductions||0);
 if([basic,allowances,overtime,bonus,deductions].some(n=>!Number.isFinite(n)||n<0))throw new Error('Invalid manual payroll amounts.');
 const gross=round2(basic+allowances+overtime+bonus),net=round2(gross-deductions);if(net<=0||Math.abs(net-Number(row.netPay))>0.01)throw new Error('Review the manual payroll total before preparing.');
 const runId='PRUN-'+crypto.randomUUID(),slipId='PSL-'+runId+'-'+row.empId;
 save(db,'payroll_runs',{id:runId,runNo:runId,periodStart:start,periodEnd:end,payDate:end,frequency:'Monthly',status:'Calculated',totalGross:gross,totalDeductions:deductions,totalNet:net,employeeCount:1,createdBy:actor,createdAt:new Date().toISOString()});
 save(db,'payslips',{id:slipId,runId,empId:row.empId,empName:row.empName||employee.name,periodStart:start,periodEnd:end,basic,housing:0,transport:0,otherAllowances:allowances+overtime+bonus,bankAccount:String(payrollBanks(db).find(b=>b.empId===row.empId&&b.reviewedBy)?.iban||''),grossSalary:gross,totalDeductions:deductions,netSalary:net,currency:'AED',paymentMethod:'Bank Transfer',status:'Draft'});
 saveControl(db,runId,{legacyIds:[id],legacyBreakdown:{[slipId]:{allowances,overtime,bonus}}});return runId;
}
