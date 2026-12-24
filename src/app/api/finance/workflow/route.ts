import { issueDocumentNumber } from '@/lib/document-number';
import {hasOrganizationAccess,canApproveDepartmentWorkflow} from '@/lib/access-policy';
import {NextRequest,NextResponse} from 'next/server';
import {authenticate,authenticateCsrf} from '@/lib/auth';
import {canReadFinance,isFinanceStaff} from '@/lib/finance-access';
import {pickApprover} from '@/lib/approval-engine';
import {readWorkflow,writeWorkflow,type WorkflowKind,type WorkflowRecord} from '@/lib/finance-workflow-storage';
import {bumpDataStamp} from '@/app/api/sync/store';
import {getDb,upsert,saveDb} from '@/lib/db';
import {POST as supplierBillAction} from '@/app/api/ap/invoices/[id]/route';
import {POST as createSupplierPayment} from '@/app/api/ap/payments/route';
import {POST as allocateSupplierPayment} from '@/app/api/ap/payments/allocate/route';
import {POST as createSupplierBill} from '@/app/api/ap/invoices/route';
import {rows} from '@/lib/finance-store';
import {dubaiToday} from '@/lib/marketing-server';
import {lpoStop} from '@/lib/org-records';

const requestTransitions:Record<string,string[]>={
 Draft:['Draft','Assigned'],Submitted:['Assigned'],Assigned:['Under Finance Review'],
 'Under Finance Review':['Returned for Correction','Pending Manager Approval','Rejected'],
 'Returned for Correction':['Assigned'],'Returned by Manager':['Assigned'],
 'Pending Manager Approval':['Approved','Returned by Manager','Rejected'],
 Approved:['LPO Created','Invoice Submitted'],'LPO Created':['LPO Available for Download'],'LPO Uploaded':['LPO Available for Download'],
 'LPO Available for Download':['LPO Downloaded','Invoice Submitted'],'LPO Downloaded':['Invoice Submitted'],
 'Invoice Submitted':['Invoice Under Review'],'Invoice Under Review':['Invoice Approved','Invoice Returned'],
 'Invoice Returned':['Invoice Submitted'],'Invoice Approved':['Payment Processing'],'Payment Processing':['Payment Completed'],'Payment Completed':['Completed']
};
const procurementTransitions:Record<string,string[]>={
 Draft:['Manager Approval','Quotations Pending'],'Quotations Pending':['Manager Approval'],'Manager Approval':['Finance Review','Rejected'],'Finance Review':['LPO Generated','Rejected','Manager Approval'],
 'LPO Generated':['Goods Received'],'Goods Received':['Invoice Submitted'],'Invoice Submitted':['Invoice Verified','Goods Received'],'Invoice Verified':['Paid'],Paid:['Closed','Completed']
};
function reserveSequence(db:Awaited<ReturnType<typeof getDb>>,key:string,seed:number){
 db.run('CREATE TABLE IF NOT EXISTS finance_sequences (id TEXT PRIMARY KEY,value INTEGER NOT NULL)');
 const value=Math.max(seed,Number(db.exec('SELECT value FROM finance_sequences WHERE id=?',[key])[0]?.values[0]?.[0]||0))+1;
 db.run('INSERT INTO finance_sequences(id,value) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value',[key,value]);saveDb();return value;
}
function kindOf(req:NextRequest):WorkflowKind|null{const k=req.nextUrl.searchParams.get('kind');return k==='requests'||k==='procurement'?k:null}
function ownerOf(r:WorkflowRecord,kind:WorkflowKind){return String(kind==='requests'?r.submittedBy:r.requester)}
export async function GET(req:NextRequest){
 const auth=await authenticate(req);if(auth instanceof NextResponse)return auth;
 const kind=kindOf(req);if(!kind)return NextResponse.json({error:'Invalid workflow.'},{status:400});
 return NextResponse.json((await readWorkflow(kind)).filter(r=>canReadFinance(auth.user)||ownerOf(r,kind)===auth.username||r.assignedTo===auth.username||(kind==='procurement'&&canApproveDepartmentWorkflow(auth.user,r))));
}
export async function POST(req:NextRequest){
 const auth=await authenticateCsrf(req);if(auth instanceof NextResponse)return auth;
 const kind=kindOf(req);if(!kind)return NextResponse.json({error:'Invalid workflow.'},{status:400});
 try{
  const {data,version,migrate}=await req.json() as {data:WorkflowRecord;version:number;migrate?:boolean};
  if(!data?.id||!Number.isInteger(version)||version<0)return NextResponse.json({error:'Record and version required.'},{status:400});
  const all=await readWorkflow(kind);
  let existing=all.find(r=>r.id===data.id);
  if(!migrate&&version===0&&data._clientToken){
    const retry=all.find(r=>r._clientToken===data._clientToken);
    if(retry)return NextResponse.json(retry);
    const db=await getDb();
    data.id = issueDocumentNumber(db, kind === 'requests' ? 'FR' : 'PR', data.date, 'workflow:' + kind + ':' + auth.username + ':' + data._clientToken);
    existing = undefined;
  }
  const isManager=(u:typeof auth.user)=>hasOrganizationAccess(u)||(u.role==='Manager'&&u.dept==='Finance')||(kind==='procurement'&&canApproveDepartmentWorkflow(u,existing||data));
  const owner=existing?ownerOf(existing,kind):ownerOf(data,kind);
  // Out of office (B4b): manager approval may use the authority of the manager
  // being covered for, never on that manager's own request. Finance review and
  // payment are not delegated.
  const managerPick=isManager(auth.user)?{onBehalfOf:null}:existing&&owner!==auth.username?await pickApprover({...auth.user,username:auth.username},isManager,[owner],{module:'Finance',id:existing.id}):null;
  const finance=isFinanceStaff(auth.user),manager=!!managerPick;
  if(!finance&&!manager&&owner!==auth.username)return NextResponse.json({error:'You cannot change another employee’s request.'},{status:403});
  const from=String(existing?.status||''),to=String(data.status||'');
  const transition=kind==='requests'?requestTransitions:procurementTransitions;
  if(existing&&version!==Number(existing._version))return NextResponse.json({error:'Record changed in another session. Refresh first.'},{status:409});
  if(!existing){
   if(owner!==auth.username&&!finance&&!manager)return NextResponse.json({error:'Requester must match your account.'},{status:403});
   if(migrate&&!manager&&!['Draft','Assigned','Submitted','Manager Approval'].includes(to))return NextResponse.json({error:'Ask Finance to import legacy approved records. Recovery copy retained.'},{status:409});
   if(!migrate&&(data.lpoNumber||data.budgetChoice||data.managerApproval==='Approved'||data.mgrApproval==='Approved'||data.finApproval==='Approved'||data.paymentRef||data.paidBy))return NextResponse.json({error:'New records cannot include approval, LPO or payment outcomes.'},{status:403});
   if(!migrate&&!['Draft','Assigned','Manager Approval'].includes(to))return NextResponse.json({error:'New records must start in their existing initial stage.'},{status:409});
  }else if(from!==to&&!transition[from]?.includes(to))return NextResponse.json({error:'Invalid workflow transition.'},{status:409});
  if(existing){
   if(ownerOf(data,kind)!==owner)return NextResponse.json({error:'Requester cannot be changed.'},{status:403});
   const managerAction=kind==='requests'?from==='Pending Manager Approval':from==='Manager Approval';
   if(from!==to&&managerAction&&!manager)return NextResponse.json({error:'Manager approval is required.'},{status:403});
   const employeeTargets=kind==='requests'?['Assigned','Invoice Submitted','LPO Downloaded']:['Manager Approval','Quotations Pending'];
   if(from!==to&&!managerAction&&!finance&&!(owner===auth.username&&employeeTargets.includes(to)))return NextResponse.json({error:'Finance must perform this action.'},{status:403});
   if(from===to&&!finance&&!manager){
     if(!['Draft','Quotations Pending','Returned for Correction','Returned by Manager','Under Finance Review'].includes(from))return NextResponse.json({error:'This record is read-only at the current stage.'},{status:403});
     for(const field of ['budgetChoice','managerApproval','lpoNumber','invoiceApprovedBy','paymentRef','assignedTo']){
       if(JSON.stringify(data[field])!==JSON.stringify(existing[field]))return NextResponse.json({error:'Financial review fields cannot be changed by the requester.'},{status:403});
     }
   }
  }
  if(existing?.lpoNumber && data.lpoNumber!==existing.lpoNumber)return NextResponse.json({error:'An issued LPO number cannot be replaced.'},{status:409});
  if(existing&&!manager){
    for(const key of ['managerApproval','managerApprovedBy','managerApprovalDate','mgrApproval','mgrApprovedBy']){
      if(JSON.stringify(data[key])!==JSON.stringify(existing[key]))return NextResponse.json({error:'Manager approval details cannot be changed by this account.'},{status:403});
    }
  }
  if(!migrate){
    if(kind==='requests'&&(!String(data.title||'').trim()||!Number.isFinite(Number(data.estimatedAmount))||Number(data.estimatedAmount)<0))return NextResponse.json({error:'A request title and valid nonnegative amount are required.'},{status:400});
    if(kind==='procurement'&&(!Array.isArray(data.items)||!data.items.length||(data.items as Record<string,unknown>[]).some(i=>!String(i.name||'').trim()||!Number.isFinite(Number(i.qty))||Number(i.qty)<=0||!Number.isFinite(Number(i.unitPrice))||Number(i.unitPrice)<0)))return NextResponse.json({error:'Requisition items need names, positive quantities and valid prices.'},{status:400});
   if (!data.date) data.date = new Date().toISOString().slice(0, 10);
  }
  if(existing&&!existing.lpoNumber&&!migrate&&['LPO Created','LPO Generated'].includes(to)){
    const db=await getDb();
    const stop = hasOrganizationAccess(auth.user) ? '' : lpoStop(db, data.dept || data.department || data.submittedDept, Number(data.lpoTotal ?? data.estimatedAmount ?? data.totalEstimated) || 0, dubaiToday());
    if (stop) return NextResponse.json({ error: stop }, { status: 409 });
    data.lpoNumber = issueDocumentNumber(db, 'LPO', data.lpoDate || new Date().toISOString(), 'workflow-lpo:' + kind + ':' + data.id);
  }
  const savedData={...data};
  if(existing)savedData.history=[{action:from===to?'Record updated':from+' → '+to,user:auth.username,userName:auth.user.name||auth.username,date:new Date().toISOString(),details:'Saved on the server'},...(Array.isArray(existing.history)?existing.history:[])];
  if(existing?._legacyFinancial)savedData._legacyFinancial=true;
  if(migrate&&!existing)savedData._legacyFinancial=true;
  /* Segregation of duties: the Finance reviewer, the manager approver and
     the payment officer of one request must be three different accounts.
     The stamps below are set by the server so a client cannot forge them. */
  const orgAuthority=hasOrganizationAccess(auth.user);
  const sameActor=(who:unknown)=>{
    const value=String(who||'').trim().toLowerCase();
    return !!value&&(value===auth.username.toLowerCase()||value===String(auth.user.name||auth.username).trim().toLowerCase());
  };
  /* Review/approval/payment stamps are owned by the server: a save may supply
     them ONLY on the transition that authorises that stamp and in the name of
     the acting account — otherwise every save keeps history as it was. The
     SoD block below re-stamps on the real transitions too. */
  const STAMP_KEYS=['financeReviewedBy','financeReviewDate','managerApprovedBy','managerApprovalDate','mgrApprovedBy','mgrApprovedDate','finApprovedBy','finApprovedDate','paidBy'];
  const stampTargets:Record<string,string[]>={
    'Under Finance Review':['financeReviewedBy','financeReviewDate'],
    'Pending Manager Approval':['financeReviewedBy','financeReviewDate'],
    'Approved':['financeReviewedBy','financeReviewDate','managerApprovedBy','managerApprovalDate'],
    'Returned by Manager':['managerApprovedBy','managerApprovalDate'],
    'Rejected':['financeReviewedBy','financeReviewDate','managerApprovedBy','managerApprovalDate'],
    'Finance Review':['mgrApprovedBy','mgrApprovedDate'],
    'LPO Generated':['finApprovedBy','finApprovedDate'],
    'Manager Approval':['finApprovedBy','finApprovedDate'],
    'Payment Completed':['paidBy'],
    'Paid':['paidBy'],
  };
  if(existing){
    const stampingNow=from!==to?(stampTargets[to]||[]):[];
    const named=(who:unknown)=>{
      const value=String(who||'').trim();
      return !!value&&(value.toLowerCase().replace(/\s+/g,'')===auth.username.toLowerCase().replace(/\s+/g,'')||value===String(auth.user.name||auth.username).trim());
    };
    for(const key of STAMP_KEYS){
      if(data[key]===undefined||data[key]===null||String(data[key])===''){
        if(existing[key]!=null&&existing[key]!=='')savedData[key]=existing[key];
        continue;
      }
      if(JSON.stringify(data[key])===JSON.stringify(existing[key]))continue;
      if(!stampingNow.includes(key))
        return NextResponse.json({error:'Review, approval and payment records are set by Finance performing the action, not by editing the form.'},{status:403});
      if(!key.endsWith('Date')&&!named(data[key]))
        return NextResponse.json({error:'Review, approval and payment records must name the acting Finance account.'},{status:403});
    }
  }
  if(existing&&from!==to&&!orgAuthority){
    if(kind==='requests'){
      if(from==='Assigned'&&to==='Under Finance Review'){
        if(owner===auth.username)return NextResponse.json({error:'The requester cannot perform the Finance review of their own request.'},{status:403});
        if(sameActor(existing.managerApprovedBy))return NextResponse.json({error:'Segregation of duties: the approving manager must not review the same request. Ask another Finance officer.'},{status:403});
        savedData.financeReviewedBy=auth.username;
      }
      if(from==='Pending Manager Approval'&&to==='Approved'){
        if(owner===auth.username)return NextResponse.json({error:'The requester cannot approve their own request.'},{status:403});
        if(sameActor(existing.financeReviewedBy))return NextResponse.json({error:'Segregation of duties: the Finance reviewer cannot also give the manager approval. Ask another Finance manager.'},{status:403});
        savedData.managerApprovedBy=auth.username;
        savedData.managerApprovalDate=new Date().toISOString();
      }
      if(from==='Payment Processing'&&to==='Payment Completed'){
        if(sameActor(existing.financeReviewedBy))return NextResponse.json({error:'Segregation of duties: the Finance reviewer cannot also record the payment.'},{status:403});
        if(sameActor(existing.managerApprovedBy))return NextResponse.json({error:'Segregation of duties: the approving manager must not be the one paying. Ask a colleague to record the payment.'},{status:403});
        savedData.paidBy=auth.username;
      }
    }else{
      if(from==='Manager Approval'&&to==='Finance Review'){
        if(owner===auth.username)return NextResponse.json({error:'The requester cannot approve their own requisition.'},{status:403});
        savedData.mgrApprovedBy=auth.username;
      }
      if(from==='Finance Review'&&['LPO Generated','Manager Approval'].includes(to)){
        if(owner===auth.username)return NextResponse.json({error:'The requester cannot perform the Finance review of their own requisition.'},{status:403});
        if(sameActor(existing.mgrApprovedBy))return NextResponse.json({error:'Segregation of duties: the approving manager cannot also perform the Finance review.'},{status:403});
        savedData.finApprovedBy=auth.username;
      }
      if(from==='Invoice Verified'&&to==='Paid'){
        if(sameActor(existing.mgrApprovedBy)||sameActor(existing.finApprovedBy))return NextResponse.json({error:'Segregation of duties: a different Finance officer must record the payment.'},{status:403});
        savedData.paidBy=auth.username;
      }
    }
  }
  const db=await getDb();
  if(existing&&from!==to&&['Invoice Approved','Invoice Verified'].includes(to)){
    const reference='WF:'+kind+':'+data.id;
    let bill=rows<Record<string,unknown>>(db,'supplier_invoices').find(b=>b.reference===reference&&b.status!=='Cancelled');
    if(!bill){
      const name=String(data.vendorName||data.selectedVendor||'').trim().toLowerCase();
      const suppliers=rows<Record<string,unknown>>(db,'suppliers').filter(s=>String(s.name||'').trim().toLowerCase()===name&&s.status!=='Inactive');
      if(suppliers.length!==1)return NextResponse.json({error:'Register one matching supplier in Payables before approving this invoice. Supplier name: '+name},{status:409});
      const amount=Number(data.invoiceAmount||data.estimatedAmount||data.lpoTotal||data.totalEstimated);
      const vat=Number(data.invoiceVat||0);
      const response=await createSupplierBill(new NextRequest(new URL('/api/ap/invoices',req.url),{method:'POST',headers:req.headers,body:JSON.stringify({
        supplierId:suppliers[0].id,reference,supplierInvoiceNo:data.invoiceNumber,date:new Date().toISOString().slice(0,10),dueDate:new Date(Date.now()+30*86400000).toISOString().slice(0,10),
        notes:'Linked to existing '+kind+' workflow '+data.id,
        lines:[{description:String(data.title||data.justification||data.id),quantity:1,unitPrice:amount,vatRate:amount>0?vat/amount*100:0}]
      })}));
      const result=await response.json();
      if(!response.ok)return NextResponse.json({error:result.error||'Supplier bill could not be created.'},{status:409});
      bill=result.invoice;
    }
    for(const action of ['submit','approve']){
      const current=rows<Record<string,unknown>>(db,'supplier_invoices').find(b=>b.id===bill?.id);
      if((action==='submit'&&current?.status==='Draft')||(action==='approve'&&current?.status==='Submitted')){
        const response=await supplierBillAction(new NextRequest(new URL('/api/ap/invoices/'+bill?.id,req.url),{method:'POST',headers:req.headers,body:JSON.stringify({action})}),{params:Promise.resolve({id:String(bill?.id)})});
        if(!response.ok){const result=await response.json();return NextResponse.json({error:result.error||'Supplier bill posting failed.'},{status:409});}
      }
    }
    savedData.linkedInvoiceId=bill?.id;
  }
  if(existing&&from!==to&&['Payment Completed','Paid'].includes(to)){
   const supplierBills=rows<Record<string,unknown>>(db,'supplier_invoices');
   const bill=supplierBills.find(b=>b.reference==='WF:'+kind+':'+data.id);
   if(!bill)return NextResponse.json({error:'The linked supplier bill is missing; reconcile the invoice before recording payment.'},{status:409});
   if(bill.status!=='Paid'){
     if(!['Approved','Partial','Overdue'].includes(String(bill.status)))return NextResponse.json({error:'The linked supplier bill must be posted before payment.'},{status:409});
     const paymentId='WFPAY:'+kind+':'+data.id;
     const method=String(data.paymentMethod||'Bank Transfer');
     const paymentResponse=await createSupplierPayment(new NextRequest(new URL('/api/ap/payments',req.url),{method:'POST',headers:req.headers,body:JSON.stringify({
       paymentId,supplierId:bill.supplierId,date:data.paymentDate||new Date().toISOString().slice(0,10),amount:Number(bill.totalAmount)-Number(bill.paidAmount||0),
       paymentMethod:method,bankAccountId:data.bankAccountId||'',reference:String(data.paymentRef||data.paymentReference||data.id)
     })}));
     const paymentResult=await paymentResponse.json();if(!paymentResponse.ok)return NextResponse.json({error:paymentResult.error},{status:409});
     /* Endorsement carries over: the manager who approved this workflow
        request is the second person behind the auto-created payment, so the
        allocation below never depends on the payer approving their own money
        movement. Falls back to the Finance reviewer stamp. */
     const workflowApprover=String(
      (kind==='requests'
        ?(data.managerApprovedBy??existing?.managerApprovedBy??data.financeReviewedBy??existing?.financeReviewedBy)
        :(data.mgrApprovedBy??existing?.mgrApprovedBy??data.finApprovedBy??existing?.finApprovedBy))||'').trim();
     if(workflowApprover)db.run('UPDATE supplier_payments SET approvedBy=?, approvedAt=? WHERE id=?',[workflowApprover,new Date().toISOString(),paymentId]);
     const allocation=await allocateSupplierPayment(new NextRequest(new URL('/api/ap/payments/allocate',req.url),{method:'POST',headers:req.headers,body:JSON.stringify({paymentId,invoiceId:bill.id,amount:paymentResult.payment.amount,allocationId:'WFALLOC:'+kind+':'+data.id})}));
     if(!allocation.ok){const result=await allocation.json();return NextResponse.json({error:result.error},{status:409});}
   }
   savedData.linkedInvoiceId=bill.id; savedData._legacyFinancial=false;
  }
  if(to==='LPO Created'||to==='LPO Generated'||data.lpoNumber){
    const number=String(data.lpoNumber||'');const id='WF-LPO:'+kind+':'+data.id;
    const prior=rows<Record<string,unknown>>(db,'lpos').find(l=>{try{const d=JSON.parse(String(l.data||'{}'));return d.requestId===data.id||d.lpoNumber===number}catch{return false}});
    const priorDoc=JSON.parse(String(prior?.data||'{}'));
    const doc={attachments:[],files:[],priority:'Medium',category:'Procurement',description:data.title||data.justification||'',invoiceNo:data.invoiceNumber||'',closedDate:'',...priorDoc,id:String(prior?.id||id),requestId:data.id,requestTitle:data.title||data.justification,supplier:data.vendorName||data.selectedVendor||'',amount:data.estimatedAmount||data.lpoTotal||data.totalEstimated||0,lpoNumber:number,date:data.date||data.lpoDate,dept:data.dept,status:'Generated',docStatus:data.lpoAttachment?'Uploaded':'Generated',attachmentData:data.lpoAttachment||'',attachmentName:data.lpoAttachmentName||'',budgetChoice:data.budgetChoice,managerApproval:data.managerApproval||data.mgrApproval||'Approved',financeApproval:priorDoc.financeApproval||data.financeApproval||'Pending',paymentStatus:['Payment Completed','Paid','Completed'].includes(to)?'Paid':priorDoc.paymentStatus||'Pending',createdBy:auth.username,requestSubmittedBy:owner};
    if(number&&!upsert(db,'lpos',{...(prior||{}),id:doc.id,lpoNo:number,desc:String(doc.requestTitle||''),supplier:String(doc.supplier),amount:Number(doc.amount),date:String(doc.date||''),dept:String(doc.dept||''),managerApproval:doc.managerApproval,paymentStatus:doc.paymentStatus,invoiceNo:data.invoiceNumber||'',status:doc.docStatus,data:JSON.stringify({...JSON.parse(String(prior?.data||'{}')),...doc})}))throw new Error('LPO document could not be linked.');
  }
  const saved=await writeWorkflow(kind,savedData,owner,version);saveDb();bumpDataStamp('lpos','finance_workflow_records');
  return NextResponse.json(saved);
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Workflow save failed.'},{status:409});}
}
