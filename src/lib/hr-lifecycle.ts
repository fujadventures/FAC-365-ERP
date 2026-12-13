import type {Database} from 'sql.js';
import {queryAll,queryById,upsert} from '@/lib/db';
export function ensureLifecycle(db:Database){db.run('CREATE TABLE IF NOT EXISTS hr_lifecycle_reviews(id TEXT PRIMARY KEY,empId TEXT,requestId TEXT,kind TEXT,decision TEXT,documentId TEXT,notes TEXT,nextReview TEXT,reviewedBy TEXT,reviewedAt TEXT,version INTEGER)')}
export function lifecycleRows(db:Database){ensureLifecycle(db);return queryAll(db,'hr_lifecycle_reviews')}
export function saveLifecycle(db:Database,data:Record<string,unknown>,actor:string){
 ensureLifecycle(db);const emp=queryById(db,'employees',String(data.empId));if(!emp)throw new Error('Employee not found.');
 const kind=String(data.kind);if(!['Contract','Probation','Resignation Documents','Resignation IT','Resignation Assets','Resignation Finance'].includes(kind))throw new Error('Invalid lifecycle review.');
 const requestId=kind.startsWith('Resignation')?String(data.requestId||''):'';
 if(requestId){const request=queryById(db,'hr_service_requests',requestId);if(!request||request.empId!==emp.id||request.type!=='Resignation'||!['Manager Approved','HR Processing'].includes(String(request.status)))throw new Error('Manager-approved resignation request is required.');}
 else if(kind.startsWith('Resignation'))throw new Error('Choose an existing resignation request.');
 const id=String(emp.id)+':'+kind+':'+requestId,prior=queryById(db,'hr_lifecycle_reviews',id);
 if(Number(data.version||0)!==Number(prior?.version||0))throw new Error('Lifecycle review changed. Refresh before saving.');
 const doc=queryById(db,'employee_documents',String(data.documentId||''));if(!doc||doc.empId!==emp.id||['Deleted','Archived','Rejected'].includes(String(doc.status)))throw new Error('Select a current document belonging to this employee.');
 if(kind==='Contract'&&!/contract|employment agreement/i.test(String(doc.type)+' '+doc.name))throw new Error('Link an employment contract from Employee Documents.');
 const decision=String(data.decision||''),notes=String(data.notes||'').trim(),nextReview=String(data.nextReview||'');
 if(!notes)throw new Error('Record the decision, approval reference and evidence reviewed.');
 if(kind==='Probation'&&!['Confirmed','Extended','Not Confirmed'].includes(decision))throw new Error('Choose a probation decision.');
 if(kind==='Probation'&&decision==='Extended'&&(!/^\d{4}-\d{2}-\d{2}$/.test(nextReview)||!Number.isFinite(Date.parse(nextReview))))throw new Error('An extended probation requires the next review date.');
 if(kind.startsWith('Resignation')&&!['Cleared','Not Applicable'].includes(decision))throw new Error('Choose cleared or justified not applicable.');
 if(kind==='Resignation Assets'&&queryAll(db,'assets').some(a=>[emp.id,emp.name].includes(String(a.assignedEmp))||[emp.id,emp.name].includes(String(a.assignedTo))))throw new Error('Assets are still assigned to this employee. Return or reassign them in Asset Management first.');
 const row={id,empId:emp.id,requestId,kind,decision:kind==='Contract'?'Linked':decision,documentId:doc.id,notes,nextReview,reviewedBy:actor,reviewedAt:new Date().toISOString(),version:Number(prior?.version||0)+1};if(!upsert(db,'hr_lifecycle_reviews',row))throw new Error('Lifecycle review could not be saved.');return row;
}
export function resignationReady(db:Database,requestId:string){
 const request=queryById(db,'hr_service_requests',requestId),emp=request?queryById(db,'employees',String(request.empId)):null;if(!emp)return false;
 const rows=lifecycleRows(db).filter(r=>r.requestId===requestId&&r.empId===emp.id);
 if(queryAll(db,'assets').some(a=>[emp.id,emp.name].includes(String(a.assignedEmp))||[emp.id,emp.name].includes(String(a.assignedTo))))return false;
 return ['Resignation Documents','Resignation IT','Resignation Assets','Resignation Finance'].every(kind=>rows.some(r=>{const doc=queryById(db,'employee_documents',String(r.documentId));return r.kind===kind&&['Cleared','Not Applicable'].includes(String(r.decision))&&doc?.empId===emp.id&&!['Deleted','Archived','Rejected'].includes(String(doc?.status));}));
}
