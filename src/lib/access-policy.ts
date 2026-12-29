/** Organisation authority is a role AND department decision. A department manager is not a system administrator. */
export interface AccessActor {role?:string|null;dept?:string|null;username?:string;name?:string}
export const normalizeAccess=(value:unknown)=>String(value||'').trim().toLowerCase();
export const isSystemAdministrator=(user?:AccessActor|null)=>!!user&&['super admin','admin'].includes(normalizeAccess(user.role));
export const isOrganizationManager=(user?:AccessActor|null)=>!!user&&normalizeAccess(user.role)==='manager'&&normalizeAccess(user.dept)==='management';
export const hasOrganizationAccess=(user?:AccessActor|null)=>isSystemAdministrator(user)||isOrganizationManager(user);
/** Assets department access (shared by the asset routes and the IT asset page). */
export const canAccessAssets=(user?:AccessActor|null)=>hasOrganizationAccess(user)||inDepartment(user,'Assets','Asset Management','Maintenance','Finance','Accounting','Administration');
export const inDepartment=(user:AccessActor|undefined|null,...departments:string[])=>!!user&&departments.map(normalizeAccess).includes(normalizeAccess(user.dept));
/** The event chain names the seat that signs, not just any manager. */
export const isMarketingManager=(user?:AccessActor|null)=>!!user&&normalizeAccess(user.role)==='manager'&&inDepartment(user,'Marketing','Marketing Management');
export const isGeneralManager=(user?:AccessActor|null)=>isOrganizationManager(user);
/** Personal HR services retain their own row-level guards; these are department administration routes. */
export const hasCrossDepartmentProjectReview = (actor?: AccessActor | null) =>
  inDepartment(actor, 'Finance', 'Strategy', 'Strategy & Innovation');

export function departmentApiDenial(user:AccessActor,path:string):string|null{
 if(hasOrganizationAccess(user))return null;
 const route=path.replace(/\/$/,'');
 // Shared requisitions retain their existing requester/assigned-officer controls.
 // Purchasing shows a person their own purchases and a manager their department's; the route checks the person and the row.
 if(route==='/api/finance/purchasing')return null;
 if(route==='/api/finance/workflow'||route==='/api/finance/event-finance')return null;
 if(route==='/api/projects/workspace')return null;
 if(route==='/api/projects/budget' && inDepartment(user, 'Finance', 'Accounting'))return null;
 // Checking, verifying and releasing a project budget is a Finance duty, so this
 // Projects route must not be locked to the Projects department.
 if(route==='/api/projects/finance' && inDepartment(user, 'Finance', 'Accounting'))return null;
 if(route==='/api/projects/review')return null;
 // The event chain names the Marketing Manager as a signer, so that one seat
 // reaches the event service without owning the Event workspace.
 if(/^\/api\/events(?:\/|$)/.test(route)&&isMarketingManager(user))return null;
 // Any department may propose an event and Finance signs its money; these
 // registers check the person and the row themselves.
 if(['/api/events/pages','/api/events/requests','/api/events/notes'].includes(route))return null;
 if(['/api/destination/pages','/api/destination/budget','/api/destination/notes'].includes(route)&&inDepartment(user,'Finance','Accounting'))return null;
 // Every employee has a My training page: own requests, a manager's answers and a trainer's class register. The server checks each action.
 if(['/api/training/pages','/api/training/enrolments','/api/training/sessions','/api/training/assessments','/api/training/evaluation','/api/training/budget','/api/training/notes','/api/training/verify'].includes(route))return null;
 // The Exploration Manager may sit in another department and Finance signs its money; the routes check the person themselves.
 if(/^\/api\/exploration(?:\/|$)/.test(route))return null;
 // Finance signs Services money and the permit check is public; the routes check the person themselves.
 if(/^\/api\/services(?:\/|$)/.test(route))return null;
 if(['/api/events/purchases','/api/events/budget'].includes(route)&&inDepartment(user,'Finance','Accounting'))return null;
 // The person who approves an IT plan report may sit in another department; the route shows only the reports sent to them.
 if(route==='/api/it/plan/reports')return null;
 // Every employee reads the guides IT wrote for everybody and says whether one helped.
 if(route==='/api/it/guides')return null;
 // Anybody may report a fault and a line manager may decide a request; these check the person and the row themselves.
 if(route==='/api/assets/pages'||route.startsWith('/api/assets/command/')||route==='/api/assets/jobs/daily')return null;
 const rules:[RegExp,string[]][]=[
  [/^\/api\/(?:finance|ar|ap|bank|accounting|vat)(?:\/|$)/,['Finance','Accounting','Procurement']],
  [/^\/api\/(?:assets|fixed-assets)(?:\/|$)/,['Assets','Asset Management','Maintenance','Finance','Accounting']],
  [/^\/api\/it(?:\/|$)/,['IT','ICT','IT & System Admin']],
  [/^\/api\/events(?:\/|$)/,['Events','Event Management','Event']],
  [/^\/api\/destination(?:\/|$)/,['Destination','Destination Admin','Rangers']],
  [/^\/api\/training(?:\/|$)/,['Training','Training Management']],
  [/^\/api\/projects(?:\/|$)/,['Projects','Project Management']],
  [/^\/api\/crm(?:\/|$)/,['Marketing','Customer Experience']],
  [/^\/api\/hr\/(?:settings|hire|onboarding)(?:\/|$)/,['HR','Human Resources']],
  [/^\/api\/attendance(?:\/|$)/,['HR','Human Resources']],
  [/^\/api\/work-reports\/(?:config|reminders)(?:\/|$)/,['Administration']],
 ];
 if(/^\/api\/(?:admin(?:\/|$)|seed$|dashboard\/manager$)/.test(route))return 'Organisation-wide administration is not available to department accounts.';
 const owner=rules.find(([pattern])=>pattern.test(route));
 return owner&&!inDepartment(user,...owner[1])?'This service is restricted to its department.':null;
}

export function canApproveDepartmentWorkflow(user:AccessActor,row:Record<string,unknown>){
 return normalizeAccess(user.role)==='manager'&&!!user.dept&&inDepartment(user,String(row.dept||row.department||row.submittedDept||''));
}
