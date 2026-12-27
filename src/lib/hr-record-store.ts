import {leaveReconciliation} from '@/lib/hr-leave-reconciliation';
import {resignationReady} from '@/lib/hr-lifecycle';
import {adoptedPayrollIds} from '@/lib/hr-payroll-store';
import type { Database } from 'sql.js';
import { queryAll, queryById, upsert } from '@/lib/db';

type Row = Record<string, unknown>;
export function ensureHrVersions(db: Database) {
 db.run('CREATE TABLE IF NOT EXISTS hr_record_versions (id TEXT PRIMARY KEY, version INTEGER NOT NULL)');
}
export function hrVersion(db: Database, table: string, id: string): number {
 ensureHrVersions(db);
 return Number(db.exec('SELECT version FROM hr_record_versions WHERE id=?',[table+':'+id])[0]?.values[0]?.[0]||0);
}
export function withHrVersions(db: Database, table: string, rows: Row[]): Row[] {
 ensureHrVersions(db); return rows.map(row=>({...row,_version:hrVersion(db,table,String(row.id))}));
}
const parse = (value: unknown): Row => {if(typeof value==='string'){try{return JSON.parse(value)}catch{return {}}}return value&&typeof value==='object'?value as Row:{}};
const bucketKey=(type:unknown)=>type==='Annual Leave'?'annual':type==='Sick Leave'?'sick':type==='Emergency Leave'?'emergency':'unpaid';
const reservation=(row:Row|null)=>row&&['Pending','Manager Approved','HR Reviewed'].includes(String(row.status))?Number(row.days):0;
const consumed=(row:Row|null)=>row?.status==='Approved'?Number(row.days):0;
export function saveHrRecord(db:Database,table:string,row:Row,existing:Row|null,hrAdmin:boolean){
 const incoming={...row};
 row={...existing,...row};
 if(existing&&Object.entries(incoming).every(([key,value])=>key==='_version'||JSON.stringify(value)===JSON.stringify(existing[key])))return {...existing,_version:hrVersion(db,table,String(row.id))};
 const revision=hrVersion(db,table,String(row.id));
 if(Number(row._version||0)!==revision)throw new Error('This record changed in another session. Refresh before saving.');
 if(table==='performance_reviews'&&(!Number.isFinite(Number(row.kpiScore))||Number(row.kpiScore)<0||Number(row.kpiScore)>100||Number(row.targetsAchieved)>Number(row.targetsTotal)))throw new Error('Review score must be 0–100 and achieved targets cannot exceed total targets.');
 if(table==='attendance')throw new Error('Use the audited attendance correction form.');
 if(table==='payroll'&&adoptedPayrollIds(db).has(String(row.id)))throw new Error('This manual record is linked to a payroll run and is retained read-only.');
 if(table==='payroll'&&row.status!==existing?.status&&row.status!=='Draft')throw new Error('Prepare a payroll run to process or record payment.');
 if(table==='payroll'&&String(row.id).startsWith('WPS:'))throw new Error('Linked payroll is controlled from Payroll & WPS.');
 if(table==='candidates'&&row.interviewStatus==='Hired'&&existing?.interviewStatus!=='Hired')throw new Error('Use Hire & Start Onboarding to create the linked employee.');
 if(table==='hr_service_requests'&&existing?.requiresManager&&existing.status==='Pending'&&['HR Processing','Completed'].includes(String(row.status)))throw new Error('Manager approval is required before HR processing.');
 if(table==='hr_service_requests'&&row.type==='Data Update'&&row.status==='Completed'&&existing?.status!=='Completed'&&queryAll(db,'hr_employee_records').some(r=>{const change=r.kind==='change'?parse(r.data):{};return change.requestId===row.id&&!change.decided;}))throw new Error('Open the employee profile and approve the change there, so the record is updated.');
 if(table==='hr_service_requests'&&row.type==='Resignation'&&row.status==='Completed'&&existing?.status!=='Completed'&&!resignationReady(db,String(row.id)))throw new Error('Record Documents, IT, Assets and Finance clearance evidence before completing resignation.');
 if(table==='hr_service_requests'&&row.type==='Onboarding'&&row.status==='Completed'&&existing?.status!=='Completed'){
  const checks=queryAll(db,'hr_onboarding_checks').filter(c=>c.requestId===row.id&&c.completedBy);
  if(['documents','access','equipment'].some(k=>!checks.some(c=>c.task===k)))throw new Error('Complete document, IT access and equipment checks before completing onboarding.');
 }
 if(table==='leave_requests'){
  const from=String(row.from||''),to=String(row.to||'');
  const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
  if(!valid(from)||!valid(to)||to<from)throw new Error('Choose a valid leave start and end date.');
  if(from.slice(0,4)!==to.slice(0,4))throw new Error('Submit separate leave requests for each entitlement year.');
  const days=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
  if(!Number.isFinite(days)||Number(row.days)!==days)throw new Error('Leave days do not match the selected calendar dates.');
  if(existing&&['empId','type','from','to','days'].some(key=>String(row[key])!==String(existing[key])))throw new Error('Cancel and submit a new request to change employee, leave type or dates.');
  if(row.status!=='Rejected'&&queryAll(db,'leave_requests').some(other=>other.id!==row.id&&other.empId===row.empId&&other.status!=='Rejected'&&String(other.from)<=to&&String(other.to)>=from))throw new Error('This employee already has overlapping leave.');
  const balances=queryAll(db,'leave_balances').filter(b=>String(b.empId)===String(row.empId)&&String(b.year)===from.slice(0,4));
  if(balances.length!==1)throw new Error('HR must record one entitlement for this employee and year before submitting leave.');
  const balance=balances[0],key=bucketKey(row.type),bucket=parse(balance[key]);
  if(row.status==='Approved'&&existing?.status!=='Approved'&&leaveReconciliation(db,from.slice(0,4)).find(r=>r.balanceId===balance.id&&r.bucket===key)?.mismatch)throw new Error('Reconcile this employee leave balance with existing requests before approval.');
  const pending=Number(bucket.pending||0)+reservation(row)-reservation(existing);
  const used=Number(bucket.used||0)+consumed(row)-consumed(existing);
  if(pending < -0.001 || used < -0.001)throw new Error('The historical leave balance needs reconciliation before this action.');
  if(pending+used>Number(bucket.total||0)+0.001)throw new Error('Insufficient leave entitlement.');
  if(!upsert(db,'leave_balances',{...balance,[key]:JSON.stringify({...bucket,pending,used}),updatedAt:new Date().toISOString()}))throw new Error('Leave balance could not be saved.');
  db.run('INSERT INTO hr_record_versions(id,version) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET version=version+1',['leave_balances:'+balance.id]);
 }
 if(table==='leave_balances'){
  if(!hrAdmin)throw new Error('HR administration manages entitlements; request actions update usage automatically.');
  for(const key of ['annual','sick','emergency','unpaid']){
   const next=parse(row[key]),prior=parse(existing?.[key]);
   if(existing&&(Number(next.used||0)!==Number(prior.used||0)||Number(next.pending||0)!==Number(prior.pending||0)))throw new Error('Leave usage is controlled by request approvals, not entitlement editing.');
   if(!Number.isFinite(Number(next.total))||Number(next.total)<Number(next.used||0)+Number(next.pending||0))throw new Error('Entitlement cannot be less than recorded used and pending days.');
  }
 }
 if(!upsert(db,table,row))throw new Error('The HR record could not be saved.');
 db.run('INSERT INTO hr_record_versions(id,version) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version',[table+':'+row.id,revision+1]);
 return {...row,_version:revision+1};
}
