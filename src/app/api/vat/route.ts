import {createVATAdjustment} from '@/lib/vat-adjustments';
import {NextRequest,NextResponse} from 'next/server';
import {authenticateFinance,authenticateFinanceCsrf} from '@/lib/finance-access';
import {getDb,saveDb,queryAll,upsert} from '@/lib/db';
import {financeVATTransactions} from '@/lib/finance-vat-source';
import {vatSettings,saveVATSettings,vatReport,vatPapers,saveVATPaper} from '@/lib/vat-workpapers';
import {assertVATUnlocked,readVATMeta,vatAudit,ensureVATStore} from '@/lib/vat-metadata';
import {EMIRATES,invoiceVATCode,validVATDate} from '@/lib/vat-codes';
import {stageVATInvoice,vatProviderReadiness} from '@/lib/vat-provider';
const manager=(user:{role?:string;dept?:string})=>['super admin','admin'].includes(String(user.role).toLowerCase())||(user.dept==='Finance'&&String(user.role).toLowerCase()==='manager');
export async function GET(req:NextRequest){
 const auth=await authenticateFinance(req);if(auth instanceof NextResponse)return auth;
 try{
 const db=await getDb();ensureVATStore(db);const p=req.nextUrl.searchParams,action=p.get('action');
 if(action==='compute-return')return NextResponse.json(vatReport(db,p.get('from')||'',p.get('to')||''));
 if(action==='list'&&p.get('table')==='vat_transactions')return NextResponse.json(financeVATTransactions(db));
 if(action==='list'&&p.get('table')==='vat_returns')return NextResponse.json(vatPapers(db));
 return NextResponse.json({settings:vatSettings(db),transactions:financeVATTransactions(db),returns:vatPapers(db),legacyReturns:queryAll(db,'vat_returns'),accounts:queryAll(db,'chart_of_accounts').filter(a=>Number(a.isActive)!==0).map(a=>({id:a.id,code:a.code,name:a.name,type:a.type})),canApprove:manager(auth.user),provider:vatProviderReadiness(),journals:queryAll(db,'journal_entries').filter(j=>j.status==='Posted').map(j=>({id:j.id,date:j.date,reference:j.reference})),audit:queryAll(db,'vat_audit').sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,100)});
 }catch(error){console.error('vat.get',error);return NextResponse.json({error:'VAT data could not be loaded.'},{status:400});}
}
export async function POST(req:NextRequest){
 const auth=await authenticateFinanceCsrf(req);if(auth instanceof NextResponse)return auth;
 let db:Awaited<ReturnType<typeof getDb>>|undefined;
 try{
 const body=await req.json();db=await getDb();ensureVATStore(db);db.run('BEGIN TRANSACTION');let result:unknown;
 if(body.action==='settings'){
  if(!manager(auth.user))throw new Error('Only a finance manager can configure VAT.');
  result=saveVATSettings(db,body.data,auth.username);
 }else if(body.action==='classify'){
  const all=financeVATTransactions(db),tx=all.find(t=>t.id===body.id);if(!tx||tx.id.includes(':REV:'))throw new Error('Select the original VAT entry to review its classification.');
  assertVATUnlocked(db,tx.date);
  // Classification also affects later reversal rows; approved reversal periods are protected.
  for(const reversal of all.filter(t=>t.id.startsWith(tx.id+':REV:')))assertVATUnlocked(db,reversal.date);
  const old=readVATMeta(db,tx.id);if(Number(body.version||0)!==Number(old.version||0))throw new Error('Classification changed. Refresh the register.');
  const data=body.data||{},code=invoiceVATCode(data.taxCode,tx.vatRate),date=data.taxDate||tx.date;
  if(!validVATDate(date))throw new Error('Enter a valid tax date.');assertVATUnlocked(db,date);
  if(data.emirate&&!EMIRATES.includes(data.emirate))throw new Error('Choose a valid Emirate.');
  if(tx.type==='Sale'&&code==='STANDARD'&&!data.emirate)throw new Error('Choose an Emirate for standard-rated supplies.');
  const percent=Number(data.recoverablePercent??100);
  if(!Number.isFinite(percent)||percent<0||percent>100)throw new Error('Input recovery must be between 0 and 100%.');
  if(!String(data.reason||'').trim()||!String(data.evidenceReference||'').trim())throw new Error('Enter supporting evidence and a review reason.');
  result={...old,taxCode:code,taxDate:date,emirate:String(data.emirate||''),recoverablePercent:percent,evidenceReference:String(data.evidenceReference),reason:String(data.reason),reviewedBy:auth.username,reviewedAt:new Date().toISOString(),version:Number(old.version||0)+1};
  if(!upsert(db,'vat_metadata',{id:tx.id,data:JSON.stringify(result)}))throw new Error('Classification could not be saved.');
  vatAudit(db,auth.username,'classify',tx.id,JSON.stringify(result));
 }else if(body.action==='create-adjustment')result=createVATAdjustment(db,body.data||{},auth.username);
 else if(body.action==='stage-invoice')result=stageVATInvoice(db,String(body.invoiceId||''),auth.username);
 else result=saveVATPaper(db,body,auth.username,manager(auth.user));
 db.run('COMMIT');saveDb();return NextResponse.json({success:true,data:result});
 }catch(error){try{db?.run('ROLLBACK')}catch{}console.error('vat.post',error);const msg=error instanceof Error?error.message:'';return NextResponse.json({error:msg&&msg.length<200&&!/(SQL|sqlite|stack|\\bdb\\b|exception)/i.test(msg)?msg:'VAT request failed.'},{status:400});}
}
export async function DELETE(req:NextRequest){const auth=await authenticateFinanceCsrf(req);if(auth instanceof NextResponse)return auth;return NextResponse.json({error:'VAT records are retained for audit. Use a reviewed reversal or reopen an unfiled return.'},{status:409});}
