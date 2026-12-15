import {createHash,randomUUID} from 'node:crypto';
import type {Database} from 'sql.js';
import {queryAll,queryById,upsert} from '@/lib/db';
import {financeVATTransactions} from '@/lib/finance-vat-source';
import {ensureVATStore,vatAudit} from '@/lib/vat-metadata';
import {buildVAT201} from '@/lib/uae-vat201';
import {validVATDate} from '@/lib/vat-codes';
const round=(n:number)=>Math.round(n*100)/100;
export type VATSettings={legalName:string;trn:string;tradeLicence?:string;address?:string;registrationConfirmed:boolean;periodConfirmed:boolean;periodStart:string;periodEnd:string;dueDate:string;outputAccountId:string;inputAccountId:string;version:number};
export type VATChecks={sourceDocuments:boolean;customsAndReverseCharge:boolean;adjustments:boolean};
export type VATPaper={id:string;periodStart:string;periodEnd:string;status:'Draft'|'In Review'|'Approved'|'Filed';version:number;preparedBy:string;approvedBy?:string;filedBy?:string;filingReference?:string;filedDate?:string;notes:string;checks:VATChecks;report:ReturnType<typeof vatReport>;updatedAt:string};
export function vatSettings(db:Database):VATSettings{
 ensureVATStore(db);const row=queryById(db,'vat_configuration','organization');
 if(row)return JSON.parse(String(row.data));
 const accounts=queryAll(db,'chart_of_accounts');
 return {legalName:'Crown Prince office Fujairah Adventures',trn:'100423291200003',registrationConfirmed:false,periodConfirmed:false,periodStart:'',periodEnd:'',dueDate:'',outputAccountId:String(accounts.find(a=>a.code==='2210')?.id||''),inputAccountId:String(accounts.find(a=>a.code==='1310')?.id||''),version:0};
}
export function saveVATSettings(db:Database,input:VATSettings,actor:string){
 const old=vatSettings(db);if(input.version!==old.version)throw new Error('Settings changed. Refresh before saving.');
 if(!String(input.legalName||'').trim()||!/^\d{15}$/.test(input.trn))throw new Error('Legal name and a 15-digit TRN are required.');
 if(input.periodConfirmed&&(!validVATDate(input.periodStart)||!validVATDate(input.periodEnd)||input.periodStart>input.periodEnd||!validVATDate(input.dueDate)||input.dueDate<input.periodEnd))throw new Error('Enter the assigned period and due date.');
 const accounts=queryAll(db,'chart_of_accounts');
 for(const [id,type] of [[input.inputAccountId,'Asset'],[input.outputAccountId,'Liability']])if(id&&!accounts.some(a=>a.id===id&&a.type===type&&Number(a.isActive)!==0))throw new Error('Choose active VAT input/output ledger accounts of the correct type.');
 if(input.inputAccountId&&input.inputAccountId===input.outputAccountId)throw new Error('Input and output accounts must be different.');
 const next:VATSettings={legalName:input.legalName.trim(),trn:input.trn,tradeLicence:String(input.tradeLicence||'').trim(),address:String(input.address||'').trim(),registrationConfirmed:input.registrationConfirmed===true,periodConfirmed:input.periodConfirmed===true,periodStart:input.periodStart||'',periodEnd:input.periodEnd||'',dueDate:input.dueDate||'',inputAccountId:input.inputAccountId||'',outputAccountId:input.outputAccountId||'',version:old.version+1};
 if(!upsert(db,'vat_configuration',{id:'organization',data:JSON.stringify(next)}))throw new Error('Could not save VAT settings.');
 vatAudit(db,actor,'settings','organization','VAT configuration version '+next.version);return next;
}
export function vatReport(db:Database,from:string,to:string){
 if(!validVATDate(from)||!validVATDate(to)||from>to)throw new Error('Choose a valid start and end date.');
 const settings=vatSettings(db),transactions=financeVATTransactions(db).filter(t=>t.date>=from&&t.date<=to),result=buildVAT201(transactions);
 const issues=transactions.flatMap(t=>(t.issues||[]).map(issue=>t.reference+': '+issue));
 for(const table of ['customer_invoices','invoice_lines','supplier_invoices','supplier_invoice_lines','customers','suppliers','journal_entries','chart_of_accounts','vat_transactions'])try{db.exec(`SELECT * FROM "${table}" LIMIT 0`);}catch{issues.push('Required VAT source is unavailable: '+table);}
 for(const tx of financeVATTransactions(db))if(!validVATDate(tx.date)||![tx.taxableAmount,tx.vatAmount,tx.totalAmount,tx.recoverableVAT??0,tx.adjustment??0].every(Number.isFinite))issues.push('Invalid tax date or amount on source: '+tx.reference);

 const accounts=queryAll(db,'chart_of_accounts'),journals=queryAll(db,'journal_entries').filter(j=>j.status==='Posted'&&String(j.date)>=from&&String(j.date)<=to);
 const accountValid=(id:string,type:string)=>accounts.some(a=>a.id===id&&a.type===type&&Number(a.isActive)!==0);
 if(!accountValid(settings.outputAccountId,'Liability')||!accountValid(settings.inputAccountId,'Asset'))issues.push('Configure active VAT output and input ledger accounts.');
 let outputGL=0,inputGL=0;
 for(const journal of journals){
  let lines:Record<string,unknown>[]=[];try{lines=typeof journal.lines==='string'?JSON.parse(journal.lines):journal.lines as typeof lines;if(!Array.isArray(lines))throw Error();}catch{issues.push('Unreadable journal: '+journal.reference);continue;}
  for(const line of lines){if(![Number(line.debit||0),Number(line.credit||0)].every(Number.isFinite)){issues.push('Invalid tax journal amounts: '+journal.reference);continue;}if(line.accountId===settings.outputAccountId)outputGL+=Number(line.credit||0)-Number(line.debit||0);if(line.accountId===settings.inputAccountId)inputGL+=Number(line.debit||0)-Number(line.credit||0);}
 }
 outputGL=round(outputGL);inputGL=round(inputGL);
 const outputDifference=round(result.outputVAT-outputGL),inputDifference=round(result.inputVAT-inputGL);
 if(Math.abs(outputDifference)>0.01)issues.push('Output VAT does not reconcile to posted ledger movements.');
 if(Math.abs(inputDifference)>0.01)issues.push('Recoverable input VAT does not reconcile to posted ledger movements.');
 // A posted-state invoice without a posting must not silently disappear from the register.
 const allJournals=queryAll(db,'journal_entries').filter(j=>j.status==='Posted');
 for(const [table,prefix,states] of [['customer_invoices','AR-',['Sent','Partially Paid','Paid','Overdue','Written Off']],['supplier_invoices','AP-',['Approved','Partially Paid','Paid']]] as const){
  for(const invoice of queryAll(db,table))if(String(invoice.date)>=from&&String(invoice.date)<=to&&(states as readonly string[]).includes(String(invoice.status))&&!allJournals.some(j=>j.reference===prefix+invoice.invoiceNo))issues.push('Invoice missing posted journal: '+invoice.invoiceNo);
 }
 // Existing credit notes need an explicit tax allocation; never infer mixed-rate credits from a gross amount.
 const hasCredits=db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='credit_notes'").length;
 if(hasCredits)for(const credit of queryAll(db,'credit_notes'))if(String(credit.date)>=from&&String(credit.date)<=to&&!['Draft','Cancelled','Rejected'].includes(String(credit.status))){
  const reference=String(credit.creditNo||credit.id),allocations=transactions.filter(t=>!t.sourceTable&&(t.reference===reference||t.reference.startsWith(reference+'/')));
  const allocated=round(allocations.reduce((sum,t)=>sum+t.totalAmount,0));
  if(!allocations.length||allocations.some(t=>t.reviewRequired)||Math.abs(allocated+Number(credit.amount))>0.01)issues.push('Review posted credit-note VAT allocation: '+reference+' (use this reference, or reference/line, on evidenced negative VAT adjustments)');
 }
 if(!settings.registrationConfirmed)issues.push('Confirm the legal registration details against the FTA registration certificate.');
 if(!settings.periodConfirmed||settings.periodStart!==from||settings.periodEnd!==to)issues.push('Confirm this exact FTA-assigned reporting period in Settings.');
 const sourceJournalIds=new Set(transactions.map(t=>t.journalEntryId));
 const taxJournals=journals.filter(j=>{if(sourceJournalIds.has(String(j.id)))return true;try{return (JSON.parse(String(j.lines)) as {accountId:string}[]).some(l=>[settings.outputAccountId,settings.inputAccountId].includes(l.accountId));}catch{return true;}});
 const hash=createHash('sha256').update(JSON.stringify({settings,transactions,journals:taxJournals,issues})).digest('hex');
 return {...result,transactions,reconciliation:{outputGL,inputGL,outputDifference,inputDifference},issues:[...new Set(issues)],hash,settings};
}
export function vatPapers(db:Database):VATPaper[]{ensureVATStore(db);return queryAll(db,'vat_workpapers').map(r=>JSON.parse(String(r.data)) as VATPaper).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));}
export function saveVATPaper(db:Database,body:{action:string;id?:string;version?:number;from?:string;to?:string;notes?:string;checks?:VATChecks;filingReference?:string;filedDate?:string},actor:string,canApprove:boolean){
 ensureVATStore(db);const existing=body.id?vatPapers(db).find(p=>p.id===body.id):undefined;
 if(body.id&&!existing)throw new Error('Return not found.');
 if(existing&&body.version!==existing.version)throw new Error('Return changed. Refresh before trying again.');
 if(existing?.status==='Filed')throw new Error('Filed returns are immutable. Record a reviewed correction separately.');
 let paper:VATPaper;
 if(body.action==='prepare'){
  if(existing)throw new Error('Prepare creates a new workpaper.');
  const from=String(body.from||''),to=String(body.to||'');
  if(queryAll(db,'vat_returns').some(p=>p.status==='Filed'&&String(p.periodStart)<=to&&String(p.periodEnd)>=from))throw new Error('A retained filed VAT return already covers this period.');
  if(vatPapers(db).some(p=>p.periodStart<=to&&p.periodEnd>=from))throw new Error('A workpaper already covers part of this period. Open the existing return.');
  paper={id:randomUUID(),periodStart:from,periodEnd:to,status:'Draft',version:0,preparedBy:actor,notes:String(body.notes||''),checks:{sourceDocuments:false,customsAndReverseCharge:false,adjustments:false},report:vatReport(db,from,to),updatedAt:''};
 }else{
  if(!existing)throw new Error('Select a return.');paper={...existing};
  const report=vatReport(db,paper.periodStart,paper.periodEnd);
  if(body.action==='refresh'){
   if(paper.status!=='Draft')throw new Error('Only a draft can be refreshed.');
   paper.report=report;paper.checks={sourceDocuments:false,customsAndReverseCharge:false,adjustments:false};
  }else if(body.action==='submit'){
   if(paper.status!=='Draft')throw new Error('Only a draft can be submitted.');
   const checks=body.checks;if(!checks||checks.sourceDocuments!==true||checks.customsAndReverseCharge!==true||checks.adjustments!==true)throw new Error('Complete all reconciliation review confirmations.');
   if(report.issues.length)throw new Error('Resolve reconciliation issues before submitting.');
   paper.report=report;paper.checks=checks;paper.preparedBy=actor;paper.status='In Review';
  }else if(body.action==='approve'){
   if(!canApprove)throw new Error('Finance manager approval is required.');
   if(paper.status!=='In Review')throw new Error('Only a submitted return can be approved.');
   if(paper.preparedBy===actor)throw new Error('A different finance manager must approve the preparer’s return.');
   if(report.hash!==paper.report.hash||report.issues.length)throw new Error('Source data changed or reconciliation failed. Return to draft and refresh.');
   paper.status='Approved';paper.approvedBy=actor;
  }else if(body.action==='reopen'){
   if(!canApprove||!String(body.notes||'').trim())throw new Error('A finance manager and a reason are required to reopen.');
   if(paper.status==='Draft')throw new Error('Return is already a draft.');
   paper.status='Draft';paper.approvedBy=undefined;paper.report=report;paper.checks={sourceDocuments:false,customsAndReverseCharge:false,adjustments:false};
  }else if(body.action==='record-filing'){
   if(!canApprove||paper.status!=='Approved')throw new Error('Only a finance manager can record external filing of an approved return.');
   if(report.hash!==paper.report.hash||report.issues.length)throw new Error('Source data changed. Reopen and review before recording filing.');
   if(!String(body.filingReference||'').trim()||!validVATDate(body.filedDate)||body.filedDate>new Date().toISOString().slice(0,10)||body.filedDate<paper.periodEnd)throw new Error('Enter the external filing reference and a valid filing date.');
   paper.status='Filed';paper.filedBy=actor;paper.filingReference=body.filingReference!.trim();paper.filedDate=body.filedDate;
  }else throw new Error('Unsupported return action.');
 }
 paper.version++;paper.updatedAt=new Date().toISOString();if(body.notes)paper.notes=body.notes;
 if(!upsert(db,'vat_workpapers',{id:paper.id,data:JSON.stringify(paper),version:paper.version,status:paper.status,periodStart:paper.periodStart,periodEnd:paper.periodEnd}))throw new Error('Could not save return.');
 vatAudit(db,actor,body.action,paper.id,JSON.stringify({version:paper.version,status:paper.status,notes:body.notes||''}));return paper;
}
