import type {Database} from 'sql.js';
import {queryAll,upsert} from '@/lib/db';
import {assertVATUnlocked,vatAudit} from '@/lib/vat-metadata';
import {VAT_CODES,EMIRATES,validVATDate,invoiceVATCode} from '@/lib/vat-codes';
import type {VATCode} from '@/types';
export function createVATAdjustment(db:Database,data:Record<string,unknown>,actor:string){
 const code=String(data.taxCode) as VATCode,type=String(data.type),date=String(data.date),net=Number(data.taxableAmount),rate=Number(data.vatRate),recovery=Number(data.recoverablePercent),adjustment=Number(data.adjustment||0);
 if(!VAT_CODES.some(c=>c.value===code)||!['Sale','Purchase'].includes(type)||!validVATDate(date))throw new Error('Choose a tax code, type and valid tax date.');
 assertVATUnlocked(db,date);
 if(['RCM','IMPORT','IMPORT_ADJUSTMENT'].includes(code)&&type!=='Purchase'||code==='TOURIST_REFUND'&&type!=='Sale')throw new Error('Tax code does not match the transaction type.');
 if(![net,rate,recovery,adjustment].every(Number.isFinite)||![0,5].includes(rate)||recovery<0||recovery>100)throw new Error('Use finite amounts, VAT 0% or 5%, and recovery 0–100%.');
 if(['STANDARD','ZERO','EXEMPT','OUTSIDE'].includes(code))invoiceVATCode(code,rate);
 const tax=code==='TOURIST_REFUND'?Number(data.vatAmount):Math.round(net*rate)/100;
 if(!Number.isFinite(tax)||code==='TOURIST_REFUND'&&(tax>=0||net>0))throw new Error('Tourist refunds require non-positive net amount and a negative evidenced VAT amount.');
 if(adjustment!==0&&(!['STANDARD'].includes(code)||type==='Sale'&&adjustment>0))throw new Error('Only supported standard-rated adjustment columns are allowed; review the FTA adjustment rules.');
 const reference=String(data.reference||'').trim(),evidence=String(data.evidenceReference||'').trim(),reason=String(data.reason||'').trim(),journalEntryId=String(data.journalEntryId||'');
 if(!reference||!evidence||!reason)throw new Error('Reference, evidence and adjustment reason are required.');
 const journal=queryAll(db,'journal_entries').find(j=>j.id===journalEntryId&&j.status==='Posted');
 if(!journal)throw new Error('Link the posted accounting journal. No ledger journal is created here.');
 const credits=queryAll(db,'credit_notes'),splitCredit=credits.find(c=>String(c.status)!=='Draft'&&reference.startsWith(String(c.creditNo||c.id)+'/'));
 if(queryAll(db,'vat_transactions').some(t=>t.reference===reference||t.journalEntryId===journalEntryId&&!(splitCredit&&String(t.reference).startsWith(String(splitCredit.creditNo||splitCredit.id)+'/'))))throw new Error('This reference or journal already has a manual VAT entry.');
 for(const table of ['customer_invoices','supplier_invoices'])if(queryAll(db,table).some(i=>String(i.invoiceNo).toLowerCase()===reference.replace(/^(AR|AP)-/,'').toLowerCase()))throw new Error('Invoice VAT is already sourced from its invoice. Review the original tax fields instead.');
 if(type==='Sale'&&code==='STANDARD'&&!EMIRATES.includes(data.emirate as typeof EMIRATES[number]))throw new Error('Choose a supply Emirate.');
 const id='VAT-ADJ-'+crypto.randomUUID();
 if(!upsert(db,'vat_transactions',{id,date,type,reference,customerSupplier:String(data.customerSupplier||''),taxableAmount:net,vatRate:rate,vatAmount:tax,totalAmount:Math.round((net+tax)*100)/100,journalEntryId}))throw new Error('Adjustment could not be saved.');
 const meta={taxCode:code,taxDate:date,emirate:String(data.emirate||''),recoverablePercent:recovery,evidenceReference:evidence,reason,adjustment,reviewedBy:actor,reviewedAt:new Date().toISOString(),version:1};
 if(!upsert(db,'vat_metadata',{id,data:JSON.stringify(meta)}))throw new Error('Adjustment evidence could not be saved.');
 vatAudit(db,actor,'create-adjustment',id,JSON.stringify(meta));return {id};
}
