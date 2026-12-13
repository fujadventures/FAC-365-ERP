import type {Database} from 'sql.js';
import {queryAll,queryById,upsert} from '@/lib/db';
import {hrVersion,ensureHrVersions} from '@/lib/hr-record-store';
const keys=['annual','sick','emergency','unpaid'] as const;
const keyFor=(s:unknown)=>s==='Annual Leave'?'annual':s==='Sick Leave'?'sick':s==='Emergency Leave'?'emergency':'unpaid';
const parse=(v:unknown)=>typeof v==='string'?JSON.parse(v):v as Record<string,number>;
export function leaveReconciliation(db:Database,year:string){
 if(!/^\d{4}$/.test(year))throw new Error('Choose a valid entitlement year.');
 db.run('CREATE TABLE IF NOT EXISTS hr_leave_reconciliation(id TEXT PRIMARY KEY,balanceId TEXT,bucket TEXT,openingUsed REAL,reason TEXT,reviewedBy TEXT,reviewedAt TEXT)');
 const requests=queryAll(db,'leave_requests'),employees=queryAll(db,'employees');
 return queryAll(db,'leave_balances').filter(b=>String(b.year)===year).flatMap(b=>keys.map(key=>{
 const bucket=parse(b[key]),matched=requests.filter(r=>r.empId===b.empId&&String(r.from).slice(0,4)===year&&keyFor(r.type)===key);
 const pending=matched.filter(r=>['Pending','Manager Approved','HR Reviewed'].includes(String(r.status))).reduce((n,r)=>n+Number(r.days),0);
 const approved=matched.filter(r=>r.status==='Approved').reduce((n,r)=>n+Number(r.days),0);
 const prior=queryById(db,'hr_leave_reconciliation',b.id+':'+key),openingUsed=Number(prior?.openingUsed||0);
 return {id:b.id+':'+key,balanceId:b.id,empId:b.empId,employee:String(employees.find(e=>e.id===b.empId)?.name||b.empId),year,bucket:key,total:Number(bucket?.total||0),used:Number(bucket?.used||0),pending:Number(bucket?.pending||0),requestUsed:approved,requestPending:pending,openingUsed,expectedUsed:approved+openingUsed,mismatch:Number(bucket?.used||0)!==approved+openingUsed||Number(bucket?.pending||0)!==pending,version:hrVersion(db,'leave_balances',String(b.id)),reviewedBy:prior?.reviewedBy||''};
 }));
}
export function reconcileLeave(db:Database,data:Record<string,unknown>,actor:string){
 const rows=leaveReconciliation(db,String(data.year)),row=rows.find(r=>r.id===data.id);
 if(!row||Number(data.version)!==row.version)throw new Error('Balance changed. Refresh the reconciliation.');
 const opening=Number(data.openingUsed),reason=String(data.reason||'').trim();
 if(!Number.isFinite(opening)||opening<0||!reason)throw new Error('Record the reviewed historical used days and reconciliation reason.');
 if(row.requestUsed+opening+row.requestPending>row.total)throw new Error('Recorded requests exceed entitlement. Resolve the requests or entitlement first.');
 const b=queryById(db,'leave_balances',String(row.balanceId))!,bucket=parse(b[row.bucket]);
 if(!upsert(db,'leave_balances',{...b,[row.bucket]:JSON.stringify({...bucket,used:row.requestUsed+opening,pending:row.requestPending}),updatedAt:new Date().toISOString()}))throw new Error('Balance could not be reconciled.');
 if(!upsert(db,'hr_leave_reconciliation',{id:row.id,balanceId:row.balanceId,bucket:row.bucket,openingUsed:opening,reason,reviewedBy:actor,reviewedAt:new Date().toISOString()}))throw new Error('Review could not be saved.');
 ensureHrVersions(db);db.run('INSERT INTO hr_record_versions(id,version) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET version=excluded.version',['leave_balances:'+row.balanceId,row.version+1]);
 return {id:row.id};
}
