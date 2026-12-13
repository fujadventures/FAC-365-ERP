import {createHash} from 'node:crypto';
import type {Database} from 'sql.js';
import {queryAll,upsert} from '@/lib/db';
import {financeVATTransactions} from '@/lib/finance-vat-source';
import {ensureVATStore,vatAudit} from '@/lib/vat-metadata';
import {vatSettings} from '@/lib/vat-workpapers';
export function vatProviderReadiness(){return {connected:false,liveSendingEnabled:false,status:'Accredited provider not configured',required:['Select an accredited service provider','Confirm registration and invoice classifications','Implement and test the chosen provider’s documented adapter','Configure credentials securely on the server']};}
/** Internal staging only. This is not a PINT-AE document and cannot be transmitted. */
export function stageVATInvoice(db:Database,invoiceId:string,actor:string){
 ensureVATStore(db);const rows=financeVATTransactions(db).filter(t=>t.sourceTable==='customer_invoices'&&t.invoiceId===invoiceId&&!t.id.includes(':REV:'));
 const invoice=queryAll(db,'customer_invoices').find(i=>i.id===invoiceId);
 if(!invoice||['Draft','Cancelled'].includes(String(invoice.status))||!rows.length)throw new Error('Choose a posted, non-cancelled customer invoice.');
 const settings=vatSettings(db);if(!settings.registrationConfirmed||rows.some(t=>t.reviewRequired))throw new Error('Confirm registration and review invoice tax fields before staging.');
 const document={format:'FAC internal invoice preview — not PINT-AE',seller:{legalName:settings.legalName,trn:settings.trn},invoiceNo:invoice.invoiceNo,date:invoice.date,currency:invoice.currency,lines:rows.map(t=>({sourceId:t.sourceId,net:t.taxableAmount,taxCode:t.taxCode,vat:t.vatAmount,total:t.totalAmount,taxDate:t.date,emirate:t.emirate}))};
 const hash=createHash('sha256').update(JSON.stringify(document)).digest('hex'),id='PREVIEW:'+invoiceId+':'+hash;
 if(!upsert(db,'vat_outbox',{id,sourceId:invoiceId,data:JSON.stringify(document),status:'Awaiting accredited provider',createdAt:new Date().toISOString()}))throw new Error('Preview could not be staged.');
 vatAudit(db,actor,'stage-provider-preview',id,'No document transmitted.');return {id,hash,status:'Awaiting accredited provider',document};
}
