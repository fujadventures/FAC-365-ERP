import { PULSE_FIELDS } from '@/lib/department-pulse';
import type { Database } from 'sql.js';
import { getDb, tableColumns } from '@/lib/db';
import { getAllowedModules, NAV_ITEMS } from '@/data/constants';
import { getRoleByName } from '@/lib/role-store';
import { listModules } from '@/lib/module-registry';
import type { SystemUser } from '@/types';
import { cleanRules, str, type Dataset, type Row, type Viewer } from '@/lib/manager-model';

/** Explicit projection excludes file bodies, credentials, salaries and private notes. */
const FIELDS: Record<string,string[]> = {
 admin_departments:['id','name','label','manager','head','enabled'],
 employees:['id','employeeId','dept','department','status','joinDate','join'],
 attendance:['id','empId','date','status'],
 projects:['id','name','dept','status','startDate','endDate','progress','completion','riskLevel','pm','lead','owner','submittedAt','assignedApprover','currentApprover','approverDueDate'],
 project_tasks:['id','projectId','name','title','task','dept','status','startDate','endDate','dueDate','completedAt','completedDate','assignee'],
 project_milestones:['id','projectId','name','date','dueDate','status'],
 finance_budgets:['id','dept','department','fiscalYear','allocated','totalAllocated','budget','spent','usedAmount','status'],
 finance_activities:['id','dept','department','date','type','amount','status'],
 purchase_requests:['id','item','dept','requester','date','status','estCost','managerApproval','assignedApprover'],
 lpos:['id','lpoNo','dept','reqBy','date','status','amount','managerApproval','assignedApprover'],
 permits:['id','company','type','status','submittedDate','issuedDate','expiryDate','expiry','dept','departmentId','assignedApprover'],
 assets:['id','name','dept','departmentId','status','condition','purchaseDate','createdAt','warrantyEnd','warranty','nextMaint'],
 work_orders:['id','assetId','assetName','title','status','dueDate','actualCost','scheduledDate','completedDate'],
 risks:['id','name','ownerDept','dept','departmentId','level','severity','status'],
 strategy_kpis:['id','name','ownerDept','departmentId','targetValue','currentValue','monthlyValues','months','year','frequency','unit'],
 strategy_goals:['id','ownerDept','departmentId','endDate','status'],
 requests:['id','data'],
 audit_logs:['id','action','user','date','module','dept','department'],
 admin_letters:['id','subject','status','date','dept','managerAssignedTo'],
 leave_requests:['id','empId','empName','dept','status','appliedDate','submittedDate','managerApproval','assignedApprover'],
};
export function readManagerTables(db:Database):Dataset {
 const out:Dataset={};
 const operationalFields={...FIELDS,...PULSE_FIELDS};
 for(const [table,baseFields] of Object.entries(operationalFields)){
  const fields=[...new Set([...baseFields,...(FIELDS[table]||[]),'createdAt','createdDate','updatedAt','updatedDate','submittedAt','submittedDate','softDeleted'])];
  const cols=tableColumns(db,table).filter(c=>fields.includes(c));
  if(!cols.length){out[table]=null;continue}
  try{const result=db.exec(`SELECT ${cols.map(c=>'"'+c+'"').join(',')} FROM "${table}"`);out[table]=result.length?result[0].values.map(values=>Object.fromEntries(result[0].columns.map((c,i)=>[c,values[i]]))):[];}catch{out[table]=null}
 }
 return out;
}
export async function managerViewer(user:SystemUser):Promise<Viewer>{
 const [role,registry]=await Promise.all([getRoleByName(user.role),listModules()]);
 const base=getAllowedModules(user.dept,user.role);const permissions=role?.permissions||{};const explicit=Object.keys(permissions).length>0;
 const has=(id:string,action:string)=>user.role==='Super Admin'||!explicit&&['Manager','admin'].includes(user.role)||(permissions['*']||[]).includes(action as never)||(permissions[id]||[]).includes(action as never);
 const allowed=registry.filter(m=>m.enabled&&m.componentKey&&base.includes(m.id)&&(user.role==='Super Admin'||(!m.accessRoles.length||m.accessRoles.includes(user.role))&&(!m.accessDepts.length||m.accessDepts.includes(user.dept)))&&has(m.id,'view')).map(m=>m.id);
 const parentIds=new Set(NAV_ITEMS.filter(n=>n.group==='main'&&n.id!=='dashboard').map(n=>String(n.id)));
 const departmentModules=registry.filter(m=>allowed.includes(m.id)&&parentIds.has(m.id)).map(m=>({id:m.id,name:m.label}));
 return {username:user.username,name:user.name,role:user.role,dept:user.dept,modules:allowed,approveModules:allowed.filter(m=>has(m,'approve')),departmentModules};
}
export async function loadManagerSource(){const db=await getDb();const data=readManagerTables(db);let rules:unknown={};let currency='AED';try{const result=db.exec("SELECT key,value FROM erp_settings WHERE key IN ('managerDashboardRules','currency')");for(const row of result[0]?.values||[]){if(row[0]==='currency')currency=str(row[1])||'AED';else try{rules=JSON.parse(str(row[1]))}catch{}}}catch{}return {data,rules:cleanRules(rules),currency}}
