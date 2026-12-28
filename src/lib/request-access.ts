import {hasOrganizationAccess,inDepartment,normalizeAccess,type AccessActor} from '@/lib/access-policy';
import {DEPT_TO_MODULE} from '@/data/constants';
import {USERS} from '@/data/users';

/** People copied (CC) on a request can open it. */
function isWatcher(identities:string[],row:Record<string,unknown>):boolean{
 return Array.isArray(row.watchers)&&row.watchers.some(w=>identities.includes(normalizeAccess(w)));
}
export function canAccessDepartmentRequest(actor:AccessActor,row:Record<string,unknown>):boolean{
 if(hasOrganizationAccess(actor))return true;
 const identities=[normalizeAccess(actor.username),normalizeAccess(actor.name)].filter(Boolean);
 return ['submittedBy','submittedName','assignedTo','assignedOfficer'].some(key=>identities.includes(normalizeAccess(row[key])))||isWatcher(identities,row)||!!actor.dept&&['targetDept','submittedDept'].some(key=>inDepartment(actor,String(row[key]||'')));
}
export function requestIdentityDenial(actor:AccessActor,next:Record<string,unknown>,existing?:Record<string,unknown>|null){
 if(hasOrganizationAccess(actor))return null;
 if(existing){for(const key of ['submittedBy','submittedName','submittedDept','submittedId'])if(next[key]!=null&&next[key]!==existing[key])return 'Request ownership cannot be changed.';return null;}
 if(![normalizeAccess(actor.username),normalizeAccess(actor.name)].filter(Boolean).includes(normalizeAccess(next.submittedBy))||!inDepartment(actor,String(next.submittedDept||'')))return 'Create requests using your own account and department.';
 return null;
}

/* ─── Approval integrity ──────────────────────────────────────────────
 * The generic request endpoint is shared by requester, officer, approvers
 * and Finance, so every status/approval/assignment/payment change is
 * validated against the actor's role for THIS request. Without this check
 * any requester or same-department colleague could PUT
 * `status: 'Approved'` / `managerApproval: 'Approved'` directly. */

const APPROVALS:string[] = ['deptHeadApproval','managerApproval'];
const ASSIGNMENTS:string[] = ['assignedTo','assignedOfficer','assignedName','officerName','managerName'];
const PAYMENTS:string[] = ['paymentRef','paymentDate','paymentMethod','paymentBy','paymentVoucher','paymentVoucherDate','paidAmount','paidBy','bankAccountId','paymentJournalId'];

/** The requester may only withdraw (or resubmit after a correction round). */
const REQUESTER_STATUSES = ['Draft','Withdrawn','Reopened','Pending Department Approval'];
/** Assigned officer drives the work, never the approvals. */
const OFFICER_STATUSES = ['Draft','In Progress','On Hold','Under Review','Pending Additional Approval','Pending Final Approval','Pending Department Approval','Closed'];
/** Target-department manager approves, assigns, transfers and rejects. */
const DEPT_MANAGER_STATUSES = ['Pending Department Approval','Assigned','In Progress','On Hold','Under Review','Under Finance Review','Returned for Correction','Pending Additional Approval','Pending Final Approval','Rejected','Closed','Approved'];
/** Line manager of the submitter gives the final approval. */
const LINE_MANAGER_STATUSES = ['Pending Final Approval','In Progress','Completed','Rejected','Approved'];
/** Finance moves its own document states (LPO → invoice → payment). */
const FINANCE_STATUSES = ['Draft','Pending Department Approval','Assigned','In Progress','Pending Final Approval','Under Review','Rejected','Closed','Payment Completed','Under Finance Review','Returned for Correction','Returned by Manager','Pending Manager Approval','Approved','LPO Created','LPO Uploaded','LPO Available for Download','LPO Downloaded','Invoice Submitted','Invoice Under Review','Invoice Verified','Invoice Approved','Invoice Returned','Document Created','Payment Processing'];
/** A withdrawn/finished request cannot simply be reopened by the requester. */
const NON_REOPENABLE = ['Completed','Payment Completed','Closed','Paid'];

const changedKeys=(existing:Record<string,unknown>|null,next:Record<string,unknown>):string[]=>{
 const changed:string[]=[];
 for(const [key,value] of Object.entries(next)){
  if(value===undefined)continue;
  if(!existing||JSON.stringify(existing[key])!==JSON.stringify(value))changed.push(key);
 }
 return changed;
};

const moduleOf=(dept:unknown)=>String(DEPT_TO_MODULE[String(dept||'')]||dept||'').trim().toLowerCase();
const isDeptManagerOfTarget=(actor:AccessActor,row:Record<string,unknown>)=>
 normalizeAccess(actor.role)==='manager'&&moduleOf(actor.dept)===moduleOf(row.targetDept)&&normalizeAccess(actor.dept)!=='management';

const isSubmitterManager=(actor:AccessActor,row:Record<string,unknown>)=>{
 const submitter=USERS.find(user=>normalizeAccess(user.username)===normalizeAccess(row.submittedBy));
 return !!submitter&&!!submitter.managerUsername&&normalizeAccess(submitter.managerUsername)===normalizeAccess(actor.username);
};

const identityIn=(actor:AccessActor,row:Record<string,unknown>,keys:string[])=>{
 const identities=[normalizeAccess(actor.username),normalizeAccess(actor.name)].filter(Boolean);
 return keys.some(key=>identities.includes(normalizeAccess(row[key])));
};

export function requestTransitionDenial(actor:AccessActor,next:Record<string,unknown>,existing?:Record<string,unknown>|null):string|null{
 if(hasOrganizationAccess(actor))return null;
 const changed=changedKeys(existing??null,next);
 if(!changed.length)return null;
 // New drafts only enforce identity through requestIdentityDenial().
 if(!existing)return null;

 if(NON_REOPENABLE.includes(String(existing.status))&&!normalizeAccess(next.status))return 'This request is closed and can no longer be updated.';

 const isRequester=identityIn(actor,existing,['submittedBy','submittedName','submittedId']);
 const isOfficer=!!existing.assignedOfficer&&normalizeAccess(existing.assignedOfficer)===normalizeAccess(actor.username);
 const isDeptManager=isDeptManagerOfTarget(actor,existing);
 const isLineManager=isSubmitterManager(actor,existing);
 const isFinanceStaff=inDepartment(actor,'Finance','Accounting');

 const approvalChanged=changed.some(key=>APPROVALS.includes(key));
 /* Linked official-letter requests keep their own reviewer gate
  * (canReviewOfficialLetter): the assigned manager — from any department —
  * stamps the letter AND the mirrored request in one action. */
 const isLetterFlow=String(existing.notes||'').includes('LINKED_LETTER:');
 const isManagerLevel=['manager','admin','super admin'].includes(normalizeAccess(actor.role));
 if(approvalChanged&&!(isDeptManager||isLineManager||(isLetterFlow&&isManagerLevel)))
  return 'Only the target department manager or the requester’s line manager can record approvals.';

 const assignmentChanged=changed.filter(key=>ASSIGNMENTS.includes(key));
 if(assignmentChanged.length){
  // An assigned officer may only release themselves from the assignment.
  const releasingSelf=assignmentChanged.every(key=>next[key]===null||next[key]==='')&&isOfficer;
  if(!releasingSelf&&!(isDeptManager||isLineManager))
   return 'Only the target department manager can change the assignment or target department.';
 }

 // Transfers change routing: approvers and the officer currently holding
 // the work (the UI's "Transfer to" action) may move it.
 const officerCanTransfer = isOfficer && ['In Progress','Under Review','On Hold'].includes(String(existing.status));
 if(changed.includes('targetDept')&&!(isDeptManager||isLineManager||officerCanTransfer))
  return 'Only request approvers or the assigned officer can transfer a request between departments.';

 if(changed.includes('status')){
  const nextStatus=String(next.status);
  const allowed=
   (isRequester&&REQUESTER_STATUSES.includes(nextStatus)&&!NON_REOPENABLE.includes(String(existing.status)))
   ||(isOfficer&&OFFICER_STATUSES.includes(nextStatus))
   ||(isDeptManager&&DEPT_MANAGER_STATUSES.includes(nextStatus))
   ||(isLineManager&&LINE_MANAGER_STATUSES.includes(nextStatus))
   ||(isFinanceStaff&&FINANCE_STATUSES.includes(nextStatus))
   ||(isLetterFlow&&isManagerLevel&&['Approved','Rejected','Returned for Correction'].includes(nextStatus));
  if(!allowed)return `This account cannot move the request to “${nextStatus}”.`;
 }

 if(changed.some(key=>PAYMENTS.includes(key))){
  if(!isFinanceStaff)return 'Only Finance or Accounting can record payments.';
  const approved=existing.managerApproval==='Approved'||existing.deptHeadApproval==='Approved'
   ||/Payment|Invoice|Downloaded|Completed/.test(String(existing.status));
  if(!approved)return 'The request must be approved before payment details can be recorded.';
 }

 return null;
}
