import {it,expect,vi,afterEach} from 'vitest';
import {NextRequest,NextResponse} from 'next/server';
import {authenticate,generateToken} from '@/lib/auth';
import {getAllowedModules,DEPT_TO_MODULE,NAV_ITEMS} from '@/data/constants';
import {hasOrganizationAccess,departmentApiDenial,canApproveDepartmentWorkflow,hasCrossDepartmentProjectReview} from '@/lib/access-policy';
import {isHrAdmin} from '@/lib/hr-roles';
import {canReadFinance} from '@/lib/finance-access';
import {tableAccessDenial} from '@/lib/table-access';
import {canAccessDepartmentRequest,requestIdentityDenial} from '@/lib/request-access';
import {canManageEmployeeDocs} from '@/lib/employee-docs';
import {USERS} from '@/data/users';
import type {SystemUser} from '@/types';
const state=vi.hoisted(()=>({user:null as SystemUser|null}));
vi.mock('@/lib/user-auth',()=>({resolveSystemUser:async()=>state.user}));
const person=(role='Manager',dept='HR'):SystemUser=>({id:'U007',username:'halima',password:'',name:'Halima Khameis Al-Kaabi',role,dept,email:'',status:'Active',lastLogin:null,avatar:''});
const request=(path:string)=>new NextRequest('http://localhost'+path,{headers:{authorization:'Bearer '+generateToken('halima')}});
afterEach(()=>{state.user=null;});
it('keeps Halima an HR department manager without organisation privileges',()=>{const user=USERS.find(u=>u.username==='halima')!;expect(user.dept).toBe('HR');expect(user.role).toBe('Manager');expect(isHrAdmin(user)).toBe(true);expect(hasOrganizationAccess(user)).toBe(false);expect(canManageEmployeeDocs(user)).toBe(true);expect(canReadFinance(user)).toBe(false);});
it('gives Halima HR navigation and personal workspace, without other department modules',()=>{const allowed=getAllowedModules('HR','Manager');expect(allowed).toContain('hr');expect(allowed).toContain('requests');for(const module of ['finance','it','projects','assets','marketing','administration','events','vat','payroll','reports','admin-panel'])expect(allowed).not.toContain(module);});
it.each(Object.entries(DEPT_TO_MODULE))('limits employee %s to own department %s', (dept,module)=>{const allowed=getAllowedModules(dept,'Employee');expect(allowed).toContain(module);/* Event Management is its own door: no department borrows another one's navigation. */for(const other of NAV_ITEMS.filter(n=>n.group==='main'&&!['dashboard',module].includes(n.id)))expect(allowed).not.toContain(other.id);});

it('gives an event employee Event Management without the Marketing door',()=>{
  const allowed=getAllowedModules('Events','Employee');
  expect(allowed).toContain('events');
  expect(allowed).toContain('events-approvals');
  expect(allowed).not.toContain('marketing');
  expect(allowed).not.toContain('marketing-campaigns');
});

it('keeps Marketing in Marketing, with the event screens only for the approval seat',()=>{
  expect(getAllowedModules('Marketing','Employee')).not.toContain('events');
  const manager=getAllowedModules('Marketing','Manager');
  expect(manager).toContain('marketing');
  /* The event chain names the Marketing Manager as a signer, so that one role
     reaches the event approvals - an ordinary marketing employee does not. */
  expect(manager).toContain('events');
});
it.each(['HR','IT','Marketing','Projects','Administration','Finance'])('does not give %s department managers company-wide access',dept=>{expect(hasOrganizationAccess(person('Manager',dept))).toBe(false);if(dept!=='Finance')expect(getAllowedModules(dept,'Manager')).not.toContain('finance');});
it.each([['Super Admin','Management'],['admin','IT'],['Manager','Management']])('retains organisation-wide access for %s in %s',(role,dept)=>{const user=person(role,dept);expect(hasOrganizationAccess(user)).toBe(true);expect(getAllowedModules(dept,role)).toContain('finance');expect(getAllowedModules(dept,role)).toContain('hr');expect(departmentApiDenial(user,'/api/it')).toBeNull();});
it.each(['/api/accounting','/api/finance/overview','/api/ar/invoices','/api/ap/invoices','/api/bank/accounts','/api/vat','/api/it','/api/events','/api/destination','/api/assets/register','/api/fixed-assets','/api/crm','/api/dashboard/manager','/api/admin/users','/api/seed'])('enforces Halima department scope on direct server call %s',async path=>{state.user=person();const result=await authenticate(request(path));expect(result).toBeInstanceOf(NextResponse);expect((result as NextResponse).status).toBe(403);});
it('lets Halima reach the project review queue only as an HR-department reviewer',()=>{state.user=person();expect(hasCrossDepartmentProjectReview(state.user)).toBe(false);expect(departmentApiDenial(state.user,'/api/projects/review')).toBeNull();expect(departmentApiDenial(state.user,'/api/projects/workflow-config')).toBeTruthy();});
it.each(['/api/hr/settings','/api/hr/hire','/api/hr/onboarding','/api/hr/documents','/api/hr/scope','/api/attendance/correct','/api/payroll'])('retains HR management endpoints %s',async path=>{state.user=person();const result=await authenticate(request(path));expect(result).not.toBeInstanceOf(NextResponse);});
it.each(['/api/hr/settings','/api/hr/hire','/api/hr/onboarding','/api/attendance/correct'])('does not let IT manager reach HR administration %s',async path=>{state.user=person('Manager','IT');expect((await authenticate(request(path)) as NextResponse).status).toBe(403);});
it.each(['campaigns','projects','project_tasks','assets','tickets','admin_letters','strategy_kpis','courses','bank_accounts','vat_returns','finance_costs'])('blocks HR manager generic-table bypass for %s',table=>{for(const action of ['read','write','delete'] as const)expect(tableAccessDenial({...person(),username:'halima'},table,action)).not.toBeNull();});
it.each(['employees','leave_requests','attendance','performance_reviews','job_postings','candidates','hr_activities','hr_calendar_events'])('allows HR department management of %s',table=>{expect(tableAccessDenial({...person(),username:'halima'},table,'write')).toBeNull();});
it('does not let the Manager title bypass financial table access',()=>{expect(tableAccessDenial({...person('Manager','IT'),username:'lead'},'bank_accounts','read')).not.toBeNull();expect(tableAccessDenial({...person('Manager','Management'),username:'manager'},'bank_accounts','read')).toBeNull();});
it('shares requests only with the requester, assigned officer and participating departments',()=>{const row={submittedBy:'finance.user',submittedName:'Finance User',submittedDept:'Finance',targetDept:'IT',assignedTo:'officer'};expect(canAccessDepartmentRequest(person(),row)).toBe(false);expect(canAccessDepartmentRequest(person('Employee','IT'),row)).toBe(true);expect(canAccessDepartmentRequest({...person('Employee','Marketing'),username:'officer'},row)).toBe(true);expect(canAccessDepartmentRequest(person('Manager','Management'),row)).toBe(true);});
it('prevents forged request ownership while preserving cross-department submission',()=>{expect(requestIdentityDenial(person(),{submittedBy:'halima',submittedDept:'HR',targetDept:'Finance'})).toBeNull();expect(requestIdentityDenial(person(),{submittedBy:'admin',submittedDept:'Management'})).not.toBeNull();expect(requestIdentityDenial(person(),{submittedDept:'Finance'},{submittedBy:'halima',submittedDept:'HR'})).not.toBeNull();});

it('lets Finance gate a project budget without owning the Projects department', () => {
  expect(departmentApiDenial(person('Manager', 'Finance'), '/api/projects/finance')).toBeNull();
  expect(departmentApiDenial(person('Manager', 'HR'), '/api/projects/finance')).toBeTruthy();
});

it('opens the event service to the Marketing Manager seat, not to Marketing staff', async () => {
  state.user = person('Employee', 'Marketing');
  expect((await authenticate(request('/api/events')) as NextResponse).status).toBe(403);
  state.user = person('Manager', 'Marketing');
  expect(await authenticate(request('/api/events'))).not.toBeInstanceOf(NextResponse);
});

it('retains shared requisitions without giving HR Finance-module access',async()=>{state.user=person();expect(await authenticate(request('/api/finance/workflow?kind=requests'))).not.toBeInstanceOf(NextResponse);expect(canApproveDepartmentWorkflow(person(),{dept:'HR'})).toBe(true);expect(canApproveDepartmentWorkflow(person(),{dept:'Finance'})).toBe(false);expect(canReadFinance(person())).toBe(false);});


it.each(['Finance', 'Strategy'])('opens only the dedicated review route for %s', async dept => {
  state.user = person('Manager', dept);
  // Finance is scoped to its own module; Strategy keeps the joint review module.
  const allowed = getAllowedModules(dept, 'Manager');
  if (dept === 'Finance') expect(allowed).not.toContain('projects-approvals');
  else expect(allowed).toContain('projects-approvals');
  expect(allowed).not.toContain('projects');
  // Money gating happens on the standalone Project Budget screen, which Finance
  // must be able to open without owning the Projects workspace.
  if (dept === 'Finance') expect(allowed).toContain('projects-budget');
  expect(await authenticate(request('/api/projects/review'))).not.toBeInstanceOf(NextResponse);
  expect(departmentApiDenial(state.user, '/api/projects/workflow-config')).toBeTruthy();
  expect(tableAccessDenial(state.user, 'projects', 'write')).toBeTruthy();
});
