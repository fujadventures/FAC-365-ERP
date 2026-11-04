export type HomeRow=Record<string,unknown>;
export type HomeItem={id:string;source:string;module:string;title:string;status:string;priority:string;due:string;updated:string;next:string;owner:string;kind:'work'|'request'|'reminder'|'schedule';personal:boolean};
export type HomeSnapshot={today:string;generatedAt:string;viewerId:string;modules:string[];items:HomeItem[];sources:{name:string;state:'available'|'unavailable'|'restricted'}[];identityLinked:boolean};
const text=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v):'';
export const homeClosed=(s:string)=>/^(completed|closed|cancelled|canceled|rejected|resolved|paid|issued|approved|archived)$/i.test(s.trim());
export const homeDate=(v:unknown)=>{const s=text(v).slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s?s:''};
const first=(r:HomeRow,keys:string[])=>keys.map(k=>text(r[k])).find(Boolean)||'';
export const HOME_FEEDS=[
 {table:'project_tasks',module:'projects',label:'Project tasks',kind:'work',owners:['assignee'],due:['dueDate','endDate']},
 {table:'admin_tasks',module:'administration',label:'Administration tasks',kind:'work',owners:['assignee'],due:['dueDate']},
 {table:'event_tasks',module:'events',label:'Event tasks',kind:'work',owners:['assignee'],due:['dueDate']},
 {table:'tickets',module:'it',label:'IT tickets',kind:'work',owners:['assignee'],due:['slaDeadline','dueDate']},
 {table:'work_reports',module:'work-report',label:'Work reports',kind:'work',owners:['empId'],due:['dueDate','periodEnd']},
 {table:'leave_requests',module:'hr',label:'Leave requests',kind:'request',owners:['empId'],due:['from','startDate']},
 {table:'hr_service_requests',module:'hr',label:'HR service requests',kind:'request',owners:['empId'],due:['requiredDate']},
 {table:'hr_doc_requests',module:'hr',label:'HR document requests',kind:'request',owners:['empId'],due:['requiredDate']},
 {table:'employee_documents',module:'hr',label:'Document expiry reminders',kind:'reminder',owners:['empId'],due:['expiryDate']},
 {table:'attendance',module:'hr',label:'Attendance exceptions',kind:'reminder',owners:['empId'],due:['date']},
 {table:'admin_meetings',module:'administration',label:'Meetings I organize',kind:'schedule',owners:['organizer'],due:['date']},
] as const;
export const HOME_COLUMNS=['id','title','name','task','subject','type','reportNo','status','priority','dueDate','endDate','periodEnd','slaDeadline','requiredDate','expiryDate','date','from','startDate','updatedAt','updatedDate','submittedDate','submittedAt','createdDate','resolvedDate','completedDate','assignee','empId','organizer','softDeleted','archived'];
export function personalIdentities(user:{id:string;username:string;email:string},employees:HomeRow[]){
 const email=user.email.trim().toLowerCase();const matches=employees.filter(e=>(text(e.id)===user.id)||(email&&text(e.email).trim().toLowerCase()===email));
 // Ambiguous email links must not grant access to another employee's HR records.
 const linked=matches.length===1?text(matches[0].id):'';
 return {account:new Set([user.id,user.username,user.email].filter(Boolean)),employee:new Set(linked?[linked]:[]),linked:!!linked};
}
export function buildEmployeeHome(raw:Record<string,HomeRow[]|null>,user:{id:string;username:string;email:string},modules:string[],today:string,generatedAt:string):HomeSnapshot{
 const identity=personalIdentities(user,raw.employees||[]),items:HomeItem[]=[],sources:HomeSnapshot['sources']=[];
 const owns=(r:HomeRow,field:string)=>{const value=text(r[field]);return !!value&&(field==='empId'?identity.employee.has(value):identity.account.has(value)||identity.employee.has(value))};
 for(const f of HOME_FEEDS){const selfService=f.module==='hr';const allowed=selfService||modules.includes(f.module);const rows=raw[f.table];sources.push({name:f.label,state:!allowed?'restricted':rows===null||rows===undefined?'unavailable':'available'});if(!allowed||!rows)continue;
  for(const r of rows){if(!r.id||/^(1|true)$/i.test(String(r.softDeleted))||/^(1|true)$/i.test(String(r.archived))||!f.owners.some(field=>owns(r,field)))continue;
   const due=homeDate(first(r,[...f.due])),status=first(r,['status']);
   if(f.table==='attendance'&&(!['Absent','Late','Half Day'].includes(status)||due!==today))continue;
   if(f.table==='employee_documents'){const until=new Date(today+'T12:00:00Z');until.setUTCDate(until.getUTCDate()+30);if(!due||due>until.toISOString().slice(0,10)||/archived|replaced/i.test(status))continue}
   if(f.kind==='schedule'&&(homeClosed(status)||due<today))continue;
   const personal=f.kind==='request';const next=f.kind==='schedule'?'Check the meeting details':f.kind==='reminder'?(f.table==='attendance'?'Check your attendance record':'Review document renewal'):personal?(/returned|correction/i.test(status)?'Review and correct your submission':homeClosed(status)?'View the outcome':'Track the current workflow stage'):/draft/i.test(status)?'Complete and submit':/return|correction/i.test(status)?'Review requested corrections':/blocked|on hold/i.test(status)?'Review the blocker':'Open and continue assigned work';
   items.push({id:text(r.id),source:f.table,module:f.module,title:f.table==='employee_documents'?'Document renewal':f.table==='attendance'?'Attendance: '+status:first(r,['title','name','task','subject','reportNo','type'])||f.label+' '+text(r.id),status:status||'Status not recorded',priority:first(r,['priority'])||'Normal',due,updated:homeDate(first(r,['updatedAt','updatedDate','submittedDate','submittedAt','createdDate','date'])),next,owner:'',kind:personal&&/returned|correction/i.test(status)?'work':f.kind,personal});
  }
 }
 // Requests are JSON-backed; select by stable account identities before projecting any text.
 const requests=raw.requests;sources.push({name:'Requests',state:modules.includes('requests')?(requests===null||requests===undefined?'unavailable':'available'):'restricted'});
 if(modules.includes('requests'))for(const r of requests||[]){const personal=identity.account.has(text(r.submittedBy)),assigned=identity.account.has(text(r.assignedOfficer));if(!r.id||/^(1|true)$/i.test(String(r.softDeleted))||(!personal&&!assigned))continue;const status=text(r.status);items.push({id:text(r.id),source:'requests',module:'requests',title:text(r.title)||'Request '+text(r.id),status:status||'Status not recorded',priority:text(r.priority)||'Normal',due:homeDate(r.dueDate||r.slaDeadline),updated:homeDate(r.updatedAt||r.updatedDate||r.date),next:/returned|correction/i.test(status)&&personal?'Correct and resubmit':assigned&&!homeClosed(status)?'Review your assigned request':homeClosed(status)?'View the outcome':'Track the current workflow stage',owner:text(r.officerName||r.assignedName||r.managerName||r.targetDept),kind:!homeClosed(status)&&(assigned||personal&&/returned|correction/i.test(status))?'work':'request',personal});}
 return {today,generatedAt,viewerId:user.id,modules,items:[...new Map(items.map(i=>[i.source+':'+i.id,i])).values()].sort((a,b)=>{const score=(i:HomeItem)=>(!homeClosed(i.status)&&i.due&&i.due<today?0:/returned|correction|blocked/i.test(i.status)?1:i.due===today?2:3);return score(a)-score(b)||(a.due||'9999').localeCompare(b.due||'9999')||b.updated.localeCompare(a.updated)||a.id.localeCompare(b.id)}),sources,identityLinked:identity.linked};
}
