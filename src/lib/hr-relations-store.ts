import {randomUUID} from 'node:crypto';
import type {Database} from 'sql.js';
import {queryAll,queryById,upsert} from '@/lib/db';
import {inDepartment,hasOrganizationAccess} from '@/lib/access-policy';
import {validVATDate as validDate} from '@/lib/vat-codes';
import {ANNOUNCEMENT_CATEGORIES,GRIEVANCE_CATEGORIES,type HrRelationActor as Actor,type Grievance,type Announcement,type HrRelationKind,type RelationEvent} from '@/lib/hr-relations-types';
export function ensureHrRelations(db:Database){
 for(const table of ['hr_grievance_cases','hr_announcements'])db.run(`CREATE TABLE IF NOT EXISTS ${table}(id TEXT PRIMARY KEY,data TEXT NOT NULL,version INTEGER NOT NULL)`);
 db.run('CREATE TABLE IF NOT EXISTS hr_announcement_receipts(id TEXT PRIMARY KEY,announcementId TEXT,username TEXT,acknowledgedAt TEXT)');
 db.run('CREATE TABLE IF NOT EXISTS hr_relation_files(id TEXT PRIMARY KEY,kind TEXT,recordId TEXT,name TEXT,mime TEXT,size INTEGER,uploadedBy TEXT,createdAt TEXT,path TEXT,internal INTEGER NOT NULL DEFAULT 0)');
 if(!db.exec('PRAGMA table_info(hr_relation_files)')[0]?.values.some(r=>r[1]==='internal'))db.run('ALTER TABLE hr_relation_files ADD COLUMN internal INTEGER NOT NULL DEFAULT 0');
 db.run('CREATE TABLE IF NOT EXISTS hr_relation_audit(id TEXT PRIMARY KEY,kind TEXT,recordId TEXT,actor TEXT,action TEXT,date TEXT)');
 db.run('CREATE TABLE IF NOT EXISTS hr_relation_sequences(id TEXT PRIMARY KEY,value INTEGER NOT NULL)');
}
export const isHrRelationsStaff=(a:Actor)=>hasOrganizationAccess(a)||inDepartment(a,'HR','Human Resources');
const text=(value:unknown,label:string,max:number,required=true)=>{const s=String(value??'').trim();if(required&&!s||s.length>max)throw new Error(label+' is required and must be at most '+max+' characters.');return s;};
const active=(people:Actor[])=>people.filter(p=>p.status!=='Inactive');
function rows<T>(db:Database,kind:HrRelationKind):T[]{ensureHrRelations(db);return queryAll(db,kind==='grievances'?'hr_grievance_cases':'hr_announcements').map(r=>JSON.parse(String(r.data)) as T);}
export const grievanceCases=(db:Database)=>rows<Grievance>(db,'grievances');
export const hrAnnouncements=(db:Database)=>rows<Announcement>(db,'announcements');
function store(db:Database,kind:HrRelationKind,record:Grievance|Announcement,actor:Actor,action:string){
 const table=kind==='grievances'?'hr_grievance_cases':'hr_announcements';
 record.version++;record.updatedAt=new Date().toISOString();record.history.push({actor:actor.username,action,date:record.updatedAt,status:record.status});
 if(!upsert(db,table,{id:record.id,data:JSON.stringify(record),version:record.version}))throw new Error('Could not save HR record.');
 // General audit evidence deliberately excludes the case title, complainant, allegation and messages.
 if(!upsert(db,'hr_relation_audit',{id:randomUUID(),kind,recordId:record.id,actor:actor.username,action,date:record.updatedAt}))throw new Error('Could not save HR audit.');
 return record;
}
function reference(db:Database,kind:HrRelationKind){db.run('INSERT INTO hr_relation_sequences(id,value) VALUES(?,1) ON CONFLICT(id) DO UPDATE SET value=value+1',[kind]);const n=Number(queryById(db,'hr_relation_sequences',kind)?.value);return (kind==='grievances'?'GRV-':'HRN-')+String(n).padStart(6,'0');}
const conflict=(a:Actor,c:Grievance)=>a.username===c.respondent;
export function mayReadCase(a:Actor,c:Grievance){if(!c.submittedAt)return a.username===c.owner;return a.username===c.owner||!conflict(a,c)&&(hasOrganizationAccess(a)||a.username===c.handler&&isHrRelationsStaff(a));}
export function mayHandleCase(a:Actor,c:Grievance){return !(c.status==='Escalated'&&c.appealFrom===a.username)&&!!c.submittedAt&&a.username!==c.owner&&!conflict(a,c)&&isHrRelationsStaff(a)&&(hasOrganizationAccess(a)||c.handler===a.username);}
export function caseProjection(a:Actor,c:Grievance){if(!mayReadCase(a,c))throw new Error('Case access denied.');return mayHandleCase(a,c)?c:{...c,messages:c.messages.filter(m=>!m.internal),history:c.history.filter(e=>!['internal-note','internal-file'].includes(e.action))};}
function routeHandler(people:Actor[],c:Grievance,escalate=false){
 const eligible=active(people).filter(a=>a.username!==c.owner&&a.username!==c.respondent&&a.username!== (escalate?c.handler:''));
 const hr=eligible.filter(a=>inDepartment(a,'HR','Human Resources')).sort((a,b)=>Number(b.role==='Manager')-Number(a.role==='Manager')||a.username.localeCompare(b.username));
 const management=eligible.filter(a=>hasOrganizationAccess(a)).sort((a,b)=>Number(a.role.toLowerCase().includes('admin'))-Number(b.role.toLowerCase().includes('admin'))||a.username.localeCompare(b.username));
 const respondentIsHr=people.some(a=>a.username===c.respondent&&inDepartment(a,'HR','Human Resources'));
 const selected=escalate||respondentIsHr?management[0]:hr[0]||management[0];if(!selected)throw new Error('No independent HR/management reviewer is available. Contact system administration to configure one.');return selected.username;
}
export type RelationCommand={action:string;id?:string;version?:number;data?:Record<string,unknown>};
export function changeGrievance(db:Database,actor:Actor,cmd:RelationCommand,people:Actor[]):Grievance{
 ensureHrRelations(db);const data=cmd.data||{},now=new Date().toISOString();let c=cmd.id?grievanceCases(db).find(r=>r.id===cmd.id):undefined;
 if(cmd.action==='create'){
  if(cmd.id)throw new Error('A new case cannot replace an existing case.');
  c={id:randomUUID(),reference:reference(db,'grievances'),version:0,owner:actor.username,ownerName:actor.name,dept:actor.dept,respondent:'',handler:'',title:'',category:'Other',description:'',status:'Draft',priority:'Normal',dueDate:'',resolution:'',appealed:false,messages:[],history:[],createdAt:now,updatedAt:now};
 }else{
  if(!c||!mayReadCase(actor,c))throw new Error('Case not found or access denied.');
  if(cmd.version!==c.version)throw new Error('Case changed. Refresh before saving.');
 }
 const owner=c.owner===actor.username,handler=mayHandleCase(actor,c);
 if(cmd.action==='create'||cmd.action==='edit'){
  if(!owner||c.status!=='Draft')throw new Error('Only the employee can edit their draft.');
  c.title=text(data.title,'Subject',160);c.description=text(data.description,'Complaint details',12000);c.category=text(data.category,'Category',80);
  if(!(GRIEVANCE_CATEGORIES as readonly string[]).includes(c.category))throw new Error('Choose a grievance category.');
  c.respondent=text(data.respondent,'Person involved',100,false);
  if(c.respondent&&(c.respondent===c.owner||!active(people).some(p=>p.username===c.respondent)))throw new Error('Choose an active person other than yourself.');
  c.priority=data.priority==='Urgent'?'Urgent':'Normal';
 }else if(cmd.action==='submit'){
  if(!owner||c.status!=='Draft')throw new Error('Only a draft can be submitted by its employee.');
  c.handler=routeHandler(people,c);c.status='Submitted';c.submittedAt=now;
 }else if(cmd.action==='withdraw'){
  if(!owner||!['Draft','Submitted'].includes(c.status))throw new Error('Only a draft or unacknowledged case can be withdrawn. Contact the handler after review begins.');
  c.messages.push({id:randomUUID(),author:actor.username,authorName:actor.name,date:now,message:text(data.message,'Withdrawal reason',4000),internal:false});c.status='Withdrawn';
 }else if(cmd.action==='acknowledge'){
  if(!handler||c.status!=='Submitted')throw new Error('Only the assigned independent handler can acknowledge a submitted case.');c.status='Acknowledged';
 }else if(cmd.action==='investigate'){
  if(!handler||!['Acknowledged','Awaiting Employee'].includes(c.status))throw new Error('Acknowledge the case before starting an investigation.');c.status='Investigating';
 }else if(cmd.action==='request-info'){
  if(!handler||!['Acknowledged','Investigating'].includes(c.status))throw new Error('Information can be requested during review/investigation.');
  c.messages.push({id:randomUUID(),author:actor.username,authorName:actor.name,date:now,message:text(data.message,'Information required',6000),internal:false});c.status='Awaiting Employee';
 }else if(cmd.action==='comment'||cmd.action==='internal-note'){
  if(['Closed','Withdrawn'].includes(c.status)||(!owner&&!handler)||cmd.action==='internal-note'&&!handler)throw new Error('This discussion is read-only or you cannot add this note.');
  c.messages.push({id:randomUUID(),author:actor.username,authorName:actor.name,date:now,message:text(data.message,'Message',6000),internal:cmd.action==='internal-note'});
  if(owner&&c.status==='Awaiting Employee')c.status='Investigating';
 }else if(cmd.action==='assign'){
  if(!handler||['Closed','Withdrawn','Draft'].includes(c.status))throw new Error('Only the current handler can reassign an open case.');
  const next=active(people).find(p=>p.username===data.handler);if(!next||!isHrRelationsStaff(next)||next.username===c.owner||next.username===c.respondent)throw new Error('Choose an independent HR or authorised management handler.');
  if(c.status==='Escalated'&&(!hasOrganizationAccess(next)||next.username===c.appealFrom))throw new Error('An appeal requires an independent management reviewer.');
  c.handler=next.username;
 }else if(cmd.action==='set-due'){
  if(!handler||['Draft','Closed','Withdrawn'].includes(c.status)||!validDate(data.dueDate))throw new Error('Choose a valid due date for an open case.');c.dueDate=data.dueDate;
 }else if(cmd.action==='resolve'){
  if(!handler||!['Investigating','Escalated'].includes(c.status))throw new Error('Resolution requires an investigation or management appeal review.');
  c.resolution=text(data.resolution,'Resolution and next steps',6000);c.status=c.status==='Escalated'?'Closed':'Resolution Proposed';
 }else if(cmd.action==='accept'){
  if(!owner||c.status!=='Resolution Proposed')throw new Error('Only the employee can accept a proposed resolution.');c.status='Closed';
 }else if(cmd.action==='appeal'){
  if(!owner||c.status!=='Resolution Proposed'||c.appealed)throw new Error('An appeal is available once against a proposed resolution.');
  const message=text(data.message,'Appeal reason',6000);const next=routeHandler(people,c,true);c.appealFrom=c.handler;c.handler=next;c.status='Escalated';c.appealed=true;
  c.messages.push({id:randomUUID(),author:actor.username,authorName:actor.name,date:now,message,internal:false});
 }else throw new Error('Unsupported grievance action.');
 return store(db,'grievances',c,actor,cmd.action) as Grievance;
}
export function announcementVisible(a:Actor,r:Announcement,now=new Date().toISOString()){
 return r.status==='Published'&&(!r.publishAt||r.publishAt<=now)&&(!r.expiresAt||r.expiresAt>now)&&(r.audience==='All Employees'||r.departments.some(d=>inDepartment(a,d)));
}
export function mayReadAnnouncement(a:Actor,r:Announcement){return isHrRelationsStaff(a)||announcementVisible(a,r);}
export function announcementProjection(db:Database,a:Actor,r:Announcement){
 if(!mayReadAnnouncement(a,r))throw new Error('Notice access denied.');
 const acknowledgedAt=String(queryById(db,'hr_announcement_receipts',r.id+':'+a.username)?.acknowledgedAt||'');
 const {history,reviewNote,...publicFields}=r;
 return {...(isHrRelationsStaff(a)?r:publicFields),acknowledgedAt,canAcknowledge:announcementVisible(a,r)&&r.requiresAcknowledgement&&!acknowledgedAt,acknowledgements:isHrRelationsStaff(a)?queryAll(db,'hr_announcement_receipts').filter(x=>x.announcementId===r.id):undefined};
}
export function changeAnnouncement(db:Database,actor:Actor,cmd:RelationCommand,people:Actor[]):Announcement{
 ensureHrRelations(db);const data=cmd.data||{},now=new Date().toISOString();let r=cmd.id?hrAnnouncements(db).find(n=>n.id===cmd.id):undefined;
 if(cmd.action==='acknowledge'){
  if(!r||!announcementVisible(actor,r)||!r.requiresAcknowledgement)throw new Error('Only a currently published notice addressed to you can be acknowledged.');
  const id=r.id+':'+actor.username;if(!queryById(db,'hr_announcement_receipts',id)){
   if(!upsert(db,'hr_announcement_receipts',{id,announcementId:r.id,username:actor.username,acknowledgedAt:now}))throw new Error('Acknowledgement could not be saved.');
   if(!upsert(db,'hr_relation_audit',{id:randomUUID(),kind:'announcements',recordId:r.id,actor:actor.username,action:'acknowledge',date:now}))throw new Error('Acknowledgement audit could not be saved.');
  }return r;
 }
 if(!isHrRelationsStaff(actor))throw new Error('HR administration manages announcements.');
 if(cmd.action==='create'){
  if(cmd.id)throw new Error('Create a new notice without an existing id.');
  r={id:randomUUID(),reference:reference(db,'announcements'),version:0,author:actor.username,authorName:actor.name,title:'',body:'',category:'Internal Notice',status:'Draft',audience:'All Employees',departments:[],priority:'Normal',requiresAcknowledgement:false,publishAt:'',expiresAt:'',reviewer:'',reviewedBy:'',reviewNote:'',replacesId:'',history:[],createdAt:now,updatedAt:now};
 }else{if(!r)throw new Error('Notice not found.');if(cmd.version!==r.version)throw new Error('Notice changed. Refresh before saving.');}
 if(cmd.action==='create'||cmd.action==='edit'){
  if(r.status!=='Draft')throw new Error('Only a draft can be edited. Revise a published notice through a new draft.');
  r.author=actor.username;r.authorName=actor.name;
  r.title=text(data.title,'Notice title',180);r.body=text(data.body,'Notice content',20000);
  if(!ANNOUNCEMENT_CATEGORIES.includes(String(data.category)))throw new Error('Choose a notice type.');r.category=data.category as Announcement['category'];
  if(!['All Employees','Departments'].includes(String(data.audience)))throw new Error('Choose an audience.');r.audience=data.audience as Announcement['audience'];
  const departments=[...new Set((Array.isArray(data.departments)?data.departments:[]).map(String))];
  const known=new Set(active(people).map(p=>p.dept));if(r.audience==='Departments'&&(!departments.length||departments.some(d=>!known.has(d))))throw new Error('Choose at least one existing department.');r.departments=r.audience==='Departments'?departments:[];
  for(const key of ['publishAt','expiresAt'] as const){const value=String(data[key]||'');if(value&&!Number.isFinite(Date.parse(value)))throw new Error('Use valid publication/expiry dates.');r[key]=value?new Date(value).toISOString():'';}
  if(r.expiresAt&&r.expiresAt<=(r.publishAt||now))throw new Error('Expiry must follow publication.');
  r.priority=data.priority==='Urgent'?'Urgent':'Normal';r.requiresAcknowledgement=data.requiresAcknowledgement===true;
 }else if(cmd.action==='submit'){
  if(r.status!=='Draft')throw new Error('Submit a draft for management review.');
  const reviewer=active(people).find(a=>hasOrganizationAccess(a)&&a.username!==r!.author&&a.username===data.reviewer);if(!reviewer)throw new Error('Choose an active management approver other than the author.');r.reviewer=reviewer.username;r.status='In Review';
 }else if(cmd.action==='approve'||cmd.action==='return'){
  if(r.status!=='In Review'||!hasOrganizationAccess(actor)||actor.username===r.author||r.reviewer!==actor.username)throw new Error('Only the assigned independent management approver can decide.');
  r.reviewNote=text(data.reviewNote,'Review note',4000,cmd.action==='return');r.status=cmd.action==='approve'?'Approved':'Draft';r.reviewedBy=cmd.action==='approve'?actor.username:'';
 }else if(cmd.action==='publish'){
  if(r.status!=='Approved'||!r.reviewedBy)throw new Error('Management must approve the notice before publication.');
  if(r.expiresAt&&r.expiresAt<=now)throw new Error('An expired notice cannot be published. Revise the dates in a new reviewed draft.');
  r.status='Published';r.publishedAt=now;
  if(r.replacesId){const old=hrAnnouncements(db).find(n=>n.id===r!.replacesId);if(old&&old.status==='Published'){
   if(r.publishAt&&r.publishAt>now)throw new Error('Publish a replacement immediately, or archive the previous version separately when the scheduled version becomes active.');
   old.status='Archived';store(db,'announcements',old,actor,'superseded');
  }}
 }else if(cmd.action==='archive'){
  if(!['Approved','Published'].includes(r.status))throw new Error('Only an approved/published notice can be archived.');r.status='Archived';
 }else if(cmd.action==='revise'){
  if(!['Published','Archived'].includes(r.status))throw new Error('Only a published/archived notice can be revised.');
  r={...r,id:randomUUID(),reference:reference(db,'announcements'),version:0,author:actor.username,authorName:actor.name,status:'Draft',reviewer:'',reviewedBy:'',reviewNote:'',replacesId:r.id,history:[],createdAt:now,updatedAt:now,publishedAt:undefined};
 }else throw new Error('Unsupported announcement action.');
 return store(db,'announcements',r,actor,cmd.action) as Announcement;
}

/** Attachment writes participate in the same revision/audit trail as the record. */
export function touchRelationAttachment(db:Database,actor:Actor,kind:HrRelationKind,id:string,version:number,internal:boolean){
 if(kind==='grievances'){
  const c=grievanceCases(db).find(c=>c.id===id);if(!c||c.version!==version)throw new Error('Case changed. Refresh before uploading.');
  if(!mayReadCase(actor,c)||['Closed','Withdrawn'].includes(c.status)||internal&&!mayHandleCase(actor,c))throw new Error('Case evidence access denied.');
  return store(db,kind,c,actor,internal?'internal-file':'attachment');
 }
 const r=hrAnnouncements(db).find(r=>r.id===id);if(!r||r.version!==version||r.status!=='Draft'||!isHrRelationsStaff(actor))throw new Error('Only the latest draft can receive attachments.');
 r.author=actor.username;r.authorName=actor.name;return store(db,kind,r,actor,'attachment');
}
