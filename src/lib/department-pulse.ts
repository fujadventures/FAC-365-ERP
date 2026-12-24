import { matchesDashboardStatus } from '@/lib/manager-filter';
import type { Dataset, Department, RecordLink, Row, Rules, Snapshot, Viewer } from '@/lib/manager-model';

export interface DepartmentPulse {
 id:string; name:string; module:string|null; head:string|null; status:string; reason:string;
 metrics:{label:string;value:number|null}[]; employees:number|null; overdue:number; approvals:number; workflowPending?:number;
 latestAt:string|null; latestSource:string|null; freshness:'Recent'|'Stale'|'Not recorded'; updatedRecords:number;
 reportsSubmitted:number|null; nextDeadline:RecordLink|null; updates:RecordLink[]; actions:RecordLink[];
 coverage:{available:number;total:number;missing:string[]};
}
export interface PulseOverview { departments:number; critical:number; attention:number; onTrack:number; updatesNeeded:number; unavailable:number; updatedRecords:number }
interface Feed {table:string;module:string;label:string;kind:'work'|'register'|'task'|'report';due?:string[]}
/** Each feed belongs to its owning module; requester department is not mistaken for ownership. */
export const PULSE_FEEDS:Feed[]=[
 {table:'admin_letters',module:'administration',label:'Official letters',kind:'work'},
 {table:'admin_meetings',module:'administration',label:'Meetings',kind:'work',due:['date']},
 {table:'admin_tasks',module:'administration',label:'Action items',kind:'task',due:['dueDate']},
 {table:'strategy_goals',module:'strategy',label:'Strategic goals',kind:'work',due:['endDate']},
 {table:'innovations',module:'strategy',label:'Innovation proposals',kind:'work'},
 {table:'leave_requests',module:'hr',label:'Leave requests',kind:'work'},
 {table:'hr_service_requests',module:'hr',label:'HR service requests',kind:'work'},
 {table:'purchase_requests',module:'finance',label:'Purchase requests',kind:'work'},
 {table:'lpos',module:'finance',label:'LPOs',kind:'work'},
 {table:'assets',module:'assets',label:'Registered assets',kind:'register',due:['nextMaint']},
 {table:'work_orders',module:'assets',label:'Maintenance work orders',kind:'task',due:['dueDate']},
 {table:'campaigns',module:'marketing',label:'Campaigns',kind:'work',due:['endDate']},
 {table:'marketing_requests',module:'marketing',label:'Marketing requests',kind:'work',due:['requiredDate']},
 {table:'events',module:'events',label:'Events',kind:'work',due:['endDate','startDate']},
 {table:'event_tasks',module:'events',label:'Event tasks',kind:'task',due:['dueDate']},
 {table:'tickets',module:'it',label:'IT tickets',kind:'work',due:['dueDate','slaDeadline']},
 {table:'it_change_requests',module:'it',label:'IT change requests',kind:'work',due:['plannedEnd']},
 {table:'destinations',module:'destination',label:'Destinations',kind:'register',due:['nextMaintenance']},
 {table:'maintenance_requests',module:'destination',label:'Maintenance requests',kind:'work',due:['requestedCompletionDate']},
 {table:'destination_work_orders',module:'destination',label:'Site works',kind:'work',due:['scheduledEnd']},
 {table:'exploration_missions',module:'exploration',label:'Exploration missions',kind:'work',due:['endDate']},
 {table:'exploration_sites',module:'exploration',label:'Sites and trails',kind:'register'},
 {table:'training_courses',module:'training',label:'Training courses',kind:'work',due:['endDate','registrationDeadline']},
 {table:'training_batches',module:'training',label:'Training sessions',kind:'work',due:['endDate']},
 {table:'projects',module:'projects',label:'Projects',kind:'work',due:['endDate']},
 {table:'project_tasks',module:'projects',label:'Project tasks',kind:'task',due:['dueDate','endDate']},
 {table:'permits',module:'services',label:'Permit applications',kind:'work'},
];
const timestampFields=['updatedAt','updatedDate','updated','decidedAt','forwardedAt','submittedAt','submittedDate','createdAt','createdDate','created','appliedDate','submittedDate','uploadDate','lastMaintained'];
/** Project only operational metadata. Never read bodies, employee files, salaries or private report JSON. */
export const PULSE_FIELDS:Record<string,string[]>={
 admin_meetings:['id','title','date','status','updatedAt','createdAt','dept'],
 admin_tasks:['id','title','dept','status','dueDate','updatedAt','createdAt'],
 innovations:['id','title','dept','status','created'],
 hr_service_requests:['id','requestNo','type','title','dept','empId','status','createdAt','createdDate','submittedDate','updatedAt','managerApproval'],
 campaigns:['id','name','dept','status','startDate','endDate','createdAt','updatedAt'],
 marketing_requests:['id','title','dept','status','requiredDate','createdAt','updatedAt'],
 events:['id','eventNo','title','dept','status','startDate','endDate','createdDate','updatedDate','softDeleted'],
 event_tasks:['id','eventId','title','status','dueDate','createdDate','updatedDate'],
 tickets:['id','title','dept','status','priority','createdDate','updatedDate','resolvedDate','dueDate','slaDeadline'],
 it_change_requests:['id','changeNo','title','status','plannedStart','plannedEnd','createdDate','updatedDate'],
 destinations:['id','name','status','nextMaintenance','createdDate','updatedDate','softDeleted'],
 maintenance_requests:['id','requestNo','destId','status','requestDate','requestedCompletionDate','createdDate','updatedDate'],
 destination_work_orders:['id','workOrderNo','destId','status','scheduledEnd','createdDate','updatedDate','softDeleted'],
 exploration_missions:['id','title','status','startDate','endDate'],
 exploration_sites:['id','name','status','submittedAt'],
 training_courses:['id','name','code','status','startDate','endDate','registrationDeadline','createdDate','updatedDate','softDeleted'],
 training_batches:['id','courseId','name','status','startDate','endDate','createdDate','updatedDate'],
 work_reports:['id','reportNo','empId','dept','status','periodType','periodKey','submittedAt','forwardedAt','decidedAt','updatedAt','managerUsername'],
};
const text=(v:unknown)=>v==null?'':String(v);
const field=(r:Row,keys:string[])=>keys.map(k=>text(r[k])).find(Boolean)||'';
export const departmentModule=(name:string):string=>{
 const key=text(name).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g,'');
 const aliases:Record<string,string>={administration:'administration',admin:'administration',strategy:'strategy',strategyinnovation:'strategy',strategyinnovations:'strategy',finance:'finance',financeaccounts:'finance',hr:'hr',humanresources:'hr',assets:'assets',assetmanagement:'assets',marketing:'marketing',marketingmanagement:'marketing',events:'events',eventmanagement:'events',it:'it',itsystemadmin:'it',destination:'destination',destinationadmin:'destination',training:'training',trainingmanagement:'training',projects:'projects',projectmanagement:'projects',exploration:'exploration',explorationoffice:'exploration',services:'services',servicesportal:'services',permits:'services',designstudio:'designers',designers:'designers',photographyunit:'photographers',photography:'photographers'};
 return aliases[key]||key;
};
const iso=(v:unknown)=>{const s=text(v);if(!s)return null;const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toISOString():null};
const days=(a:string,b:string)=>Math.floor((Date.parse(b)-Date.parse(a))/86400000);
const terminal=(r:Row)=>/^(completed|complete|done|closed|cancelled|canceled|rejected|resolved|archived|issued|checked|achieved)$/i.test(text(r.status));
const open=(r:Row)=>!!text(r.status)&&!terminal(r);
const unique=(rows:Row[])=>[...new Map(rows.map((r,i)=>[text(r.id)||String(i),r])).values()];
export function buildDepartmentPulse(raw:Dataset,snapshot:Snapshot,viewer:Viewer,rules:Rules,now=new Date()):{departmentPulse:DepartmentPulse[];pulseOverview:PulseOverview}{
 const allowed=(m:string)=>viewer.modules.includes(m);const period=snapshot.filters.period;
 const end=period==='all'?now:new Date(Math.min(now.getTime(),new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5)),0,19,59,59)).getTime()));
 const cutoff=end.toISOString();const cutoffDay=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).format(end);const recentStart=new Date(end.getTime()-7*86400000).toISOString();
 const recordAt=(r:Row,table:string)=>{const dates=timestampFields.map(k=>iso(r[k])).filter((x):x is string=>!!x&&x<=cutoff);if(['admin_letters','purchase_requests','lpos','finance_activities'].includes(table)){const d=iso(r.date);if(d&&d<=cutoff)dates.push(d)}return dates.sort().at(-1)||null};
 const beforeCutoff=(r:Row)=>{const created=iso(field(r,['createdAt','createdDate','created','submittedAt','submittedDate']));return !created||created<=cutoff};
 const taskProjects=new Map((allowed('projects')?raw.projects||[]:[]).map(p=>[text(p.id),departmentModule(field(p,['dept','department','departmentId']))]));
 const employeeDepts=new Map((allowed('hr')?raw.employees||[]:[]).map(e=>[text(e.id),departmentModule(field(e,['dept','department']))]));
 const departmentOf=(r:Row)=>departmentModule(field(r,['dept','department','departmentId','ownerDept','submittedDept'])||employeeDepts.get(text(r.empId))||taskProjects.get(text(r.projectId))||'');
 const reportVisible=allowed('work-report')||allowed('my-work-reports');
 const result:DepartmentPulse[]=snapshot.departments.map((d:Department)=>{
  const module=d.module||departmentModule(d.name);const sources=allowed(module)?PULSE_FEEDS.filter(f=>f.module===module):[];
  const coverage={available:sources.filter(f=>Array.isArray(raw[f.table])).length,total:sources.length,missing:sources.filter(f=>!Array.isArray(raw[f.table])).map(f=>f.label)};
  const updates:RecordLink[]=[];const actions:RecordLink[]=[];let updatedRecords=0,overdue=0,rowsCount=0,workflowPending=0;const metrics:{label:string;value:number|null}[]=[];
  for(const f of sources){const rows=raw[f.table];if(!rows){metrics.push({label:f.label,value:null});continue}const records=unique(rows).filter(r=>r.softDeleted!==1&&r.softDeleted!==true&&beforeCutoff(r)&&(f.table!=='projects'||snapshot.filters.projectStatus==='all'||(snapshot.filters.projectStatus==='Delayed'?(!terminal(r)&&!!iso(r.endDate)&&iso(r.endDate)!.slice(0,10)<cutoffDay):matchesDashboardStatus(r.status,snapshot.filters.projectStatus)))&&(f.table!=='project_tasks'||snapshot.filters.taskStatus==='all'||(snapshot.filters.taskStatus==='Overdue'?(!terminal(r)&&!!iso(field(r,['dueDate','endDate']))&&iso(field(r,['dueDate','endDate']))!.slice(0,10)<cutoffDay):matchesDashboardStatus(r.status,snapshot.filters.taskStatus))));rowsCount+=records.length;
   metrics.push({label:f.kind==='register'?f.label:'Open '+f.label.toLowerCase(),value:f.kind==='register'?records.length:records.filter(open).length});
   for(const r of records){const awaitingWorkflow=/pending.*approval|waiting.*approval|under.*review|submitted/i.test(text(r.status));if(awaitingWorkflow)workflowPending++;const at=recordAt(r,f.table);const title=field(r,['title','name','subject','item','requestNo','lpoNo','company','eventNo','changeNo'])||f.label+' '+text(r.id);const item:RecordLink={id:f.table+':'+text(r.id),title,module:f.module,department:d.name,status:text(r.status)||'Status not recorded',date:at||'',owner:undefined};if(at){updates.push(item);if(at>=recentStart)updatedRecords++}if(awaitingWorkflow)actions.push({...item,severity:'Needs Attention'});const due=f.due?iso(field(r,f.due)):null;if(!terminal(r)&&due&&due.slice(0,10)<cutoffDay){overdue++;actions.push({...item,date:due,severity:'Needs Attention'})}else if(!terminal(r)&&due&&days(cutoff,due)>=0&&days(cutoff,due)<=rules.dueDays)actions.push({...item,date:due});}
  }
  // Shared project tasks assigned to a department augment its own operational workload.
  if(allowed('projects')&&module!=='projects'){const assigned=(raw.project_tasks||[]).filter(r=>departmentOf(r)===departmentModule(d.name)&&beforeCutoff(r)&&!terminal(r));overdue+=assigned.filter(r=>{const due=iso(field(r,['dueDate','endDate']));return due&&due.slice(0,10)<cutoffDay}).length;}
  const reports=reportVisible&&Array.isArray(raw.work_reports)?unique(raw.work_reports).filter(r=>departmentOf(r)===departmentModule(d.name)&&beforeCutoff(r)&&(viewer.role==='Super Admin'||text(r.managerUsername)===viewer.username||text(r.empId)===viewer.username)):null;
  if(reports){for(const r of reports){const at=recordAt(r,'work_reports');if(at){updates.push({id:'work_reports:'+text(r.id),title:'Work report '+(text(r.reportNo)||text(r.periodKey)||text(r.id)),module:allowed('my-work-reports')?'my-work-reports':'work-report',department:d.name,status:text(r.status),date:at});if(at>=recentStart)updatedRecords++;}}}
  // Audit logs are dated events, not synthetic notifications. Keep full timestamps.
  if(allowed(module)){for(const r of raw.audit_logs||[]){if(!allowed(departmentModule(text(r.module))))continue;if(departmentModule(text(r.module))!==module&&departmentOf(r)!==departmentModule(d.name))continue;const at=iso(r.date);if(!at||at>cutoff)continue;updates.push({id:'audit_logs:'+text(r.id),title:text(r.action)||'Recorded activity',module,department:d.name,status:'Recorded',date:at});}}
  updates.sort((a,b)=>b.date.localeCompare(a.date));const latestAt=updates[0]?.date||null;const freshness=latestAt?days(latestAt,cutoff)>7?'Stale':'Recent':'Not recorded';
  const relatedApprovals=snapshot.approvals.filter(a=>a.module===module||departmentModule(a.department)===departmentModule(d.name));
  const currentRisk=snapshot.alerts.filter(a=>(a.module===module||departmentModule(a.department)===departmentModule(d.name))&&a.severity==='Critical');
  const hasOperational=rowsCount>0||(reports?.length??0)>0;const missing=coverage.total===0||coverage.available===0;
  let status:string,reason:string;
  if(!allowed(module)&&coverage.total===0){status=reports?.length?'Partial coverage':'Data unavailable';reason=reports?.length?'Authorized work report updates are available; the operational module is not connected.':'This department has no permitted operational source connected.'}
  else if(currentRisk.length||overdue>=rules.overdueCritical){status='Critical';reason=currentRisk.length+' critical alerts · '+overdue+' overdue items.'}
  else if(overdue||relatedApprovals.length||workflowPending||d.status==='Needs Attention'){status='Needs Attention';reason=overdue+' overdue items · '+relatedApprovals.length+' manager decisions · '+workflowPending+' workflow items awaiting review.'}
  else if(missing){status=reports?.length?'Partial coverage':'Data unavailable';reason=reports?.length?'Work report updates are available, but no operational source is connected.':'No readable operational source is connected for this department.'}
  else if(!hasOperational){status='No operational records';reason='Department is configured, but no operational records have been recorded.'}
  else if(!latestAt){status='Update not recorded';reason='Operational records exist, but no reliable update timestamp is recorded.'}
  else if(freshness==='Stale'){status='Update needed';reason='Latest recorded activity is more than seven days before this snapshot.'}
  else if(coverage.available<coverage.total){status='Partial coverage';reason=coverage.available+' of '+coverage.total+' operational sources are readable.'}
  else {status='On Track';reason='No recorded overdue items or critical alerts; recent activity is available.'}
  const nextDeadline=actions.filter(a=>a.date.slice(0,10)>=cutoffDay).sort((a,b)=>a.date.localeCompare(b.date))[0]||null;
  return {id:d.id,name:d.name,module:allowed(module)?module:null,head:d.head,status,reason,employees:d.employees,metrics,overdue,approvals:relatedApprovals.length,workflowPending,latestAt,latestSource:updates[0]?.id.split(':')[0]||null,freshness,updatedRecords,reportsSubmitted:reports?.filter(r=>!/draft/i.test(text(r.status))).length??null,nextDeadline,updates:updates.slice(0,5),actions:[...relatedApprovals,...actions].slice(0,20),coverage};
 });
 const overview:PulseOverview={departments:result.length,critical:result.filter(d=>d.status==='Critical').length,attention:result.filter(d=>d.status==='Needs Attention').length,onTrack:result.filter(d=>d.status==='On Track').length,updatesNeeded:result.filter(d=>['Update needed','Update not recorded','No operational records','Partial coverage'].includes(d.status)).length,unavailable:result.filter(d=>d.status==='Data unavailable').length,updatedRecords:result.reduce((n,d)=>n+d.updatedRecords,0)};
 return {departmentPulse:result,pulseOverview:overview};
}
