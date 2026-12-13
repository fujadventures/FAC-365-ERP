import {NextRequest,NextResponse} from 'next/server';
import {authenticateCsrf} from '@/lib/auth';
import {resolveHrScope} from '@/lib/hr-access';
import {getDb,queryAll,queryById,upsert,saveDb} from '@/lib/db';
import {bumpDataStamp} from '@/app/api/sync/store';
import {writeAudit} from '@/lib/audit-store';
export async function POST(req:NextRequest){
 const auth=await authenticateCsrf(req);if(auth instanceof NextResponse)return auth;
 if(!(await resolveHrScope({...auth.user,username:auth.username})).isHrAdmin)return NextResponse.json({error:'HR administration access required.'},{status:403});
 const db=await getDb();db.run('CREATE TABLE IF NOT EXISTS hr_hires(id TEXT PRIMARY KEY,empId TEXT NOT NULL,requestId TEXT NOT NULL)');
 let transaction=false;
 try{
 const body=await req.json(),id=String(body.candidateId||'');
 const prior=queryById(db,'hr_hires',id);if(prior)return NextResponse.json({success:true,...prior});
 const candidate=queryById(db,'candidates',id);if(!candidate)throw new Error('Candidate not found.');
 if(!['Offer Made','Hired'].includes(String(candidate.interviewStatus)))throw new Error('Record the candidate offer before accepting the hire.');
 if(body.offerAccepted!==true)throw new Error('Confirm the accepted offer.');
 const join=String(body.join||''),dept=String(body.dept||'').trim(),role=String(body.role||'').trim();
 if(!dept||!role||!/^\d{4}-\d{2}-\d{2}$/.test(join)||!Number.isFinite(Date.parse(join))||new Date(join+'T00:00:00Z').toISOString().slice(0,10)!==join)throw new Error('Department, job title and valid joining date are required.');
 const email=String(candidate.email||'').trim().toLowerCase();if(!email)throw new Error('Record a candidate email first.');
 if(queryAll(db,'employees').some(e=>String(e.email||'').trim().toLowerCase()===email))throw new Error('An employee already uses this email. Link/reconcile the existing employee before hiring.');
 const empId='E-'+crypto.randomUUID(),requestId='ONB-'+crypto.randomUUID();
 db.run('BEGIN');transaction=true;
 for(const [table,row] of [
  ['employees',{id:empId,name:candidate.name,email,phone:candidate.phone||'',dept,role,join,status:'Active'}],
  ['hr_service_requests',{id:requestId,empId,empName:candidate.name,dept,type:'Onboarding',details:'Accepted candidate '+id+'; review documents, IT access and equipment before completion.',status:'Pending',requiresManager:1,submittedBy:auth.username,submittedDate:new Date().toISOString().slice(0,10),completedDate:'',files:'[]'}],
  ['candidates',{...candidate,interviewStatus:'Hired'}],['hr_hires',{id,empId,requestId}]
 ] as const){if(!upsert(db,table,row))throw new Error('Hire could not be saved: '+table);}
 db.run('COMMIT');transaction=false;saveDb();bumpDataStamp('employees','candidates','hr_service_requests');
 await writeAudit({action:'hr.hire',actor:auth.username,module:'HR',target:id,details:'Created linked employee '+empId+' and onboarding '+requestId});
 return NextResponse.json({success:true,empId,requestId});
 }catch(e){if(transaction)db.run('ROLLBACK');return NextResponse.json({error:e instanceof Error?e.message:'Hire failed.'},{status:409});}
}
