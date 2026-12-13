import type { Database } from 'sql.js';
import type { VATTransaction, VATCode } from '@/types';
import { queryAll } from '@/lib/db';
import { readVATMeta,ensureVATStore } from '@/lib/vat-metadata';
import {invoiceVATCode,EMIRATES,VAT_CODES} from '@/lib/vat-codes';
import {round2} from '@/lib/vat';

type Row=Record<string,unknown>;
const referenceKey=(type:string,value:unknown)=>type+'|'+String(value||'').trim().replace(type==='Sale'?/^AR-/:/^AP-/,'').toLowerCase();
/** Posted invoice lines keep their original identity and tax date. A later cancellation adds a separate negative row. */
export function financeVATTransactions(db:Database):VATTransaction[]{
 ensureVATStore(db);const derived:VATTransaction[]=[],references=new Set<string>();
 const journals=queryAll(db,'journal_entries').filter(j=>j.status==='Posted');
 for(const [table,lineTable,type,partyTable,partyField,prefix] of [
 ['customer_invoices','invoice_lines','Sale','customers','customerId','AR-'],['supplier_invoices','supplier_invoice_lines','Purchase','suppliers','supplierId','AP-']
 ] as const){
 const lines=queryAll(db,lineTable),parties=queryAll(db,partyTable);
 for(const invoice of queryAll(db,table)){
  const originals=journals.filter(j=>j.reference===prefix+invoice.invoiceNo);
  if(!originals.length)continue;
  references.add(referenceKey(type,invoice.invoiceNo));
  const party=parties.find(p=>p.id===invoice[partyField]);
  const original=originals[0];
  const invoiceLines=lines.filter(l=>l.invoiceId===invoice.id);
  const netTotal=round2(invoiceLines.reduce((sum,l)=>sum+round2(Number(l.quantity)*Number(l.unitPrice)),0));
  const taxTotal=round2(invoiceLines.reduce((sum,l)=>sum+round2(round2(Number(l.quantity)*Number(l.unitPrice))*Number(l.vatRate??5)/100),0));
  for(const line of invoiceLines){
   const id='SOURCE:'+table+':'+line.id,meta=readVATMeta(db,id),rate=Number(line.vatRate??5),net=round2(Number(line.quantity)*Number(line.unitPrice)),tax=round2(net*rate/100);
   const code=(meta.taxCode||(rate===0?'ZERO':'STANDARD')) as VATCode;
   const issues:string[]=[];
   if(originals.length!==1)issues.push('More than one original posted invoice journal.');
   if(![0,5].includes(rate)||!Number.isFinite(net)||!Number.isFinite(tax))issues.push('Unsupported VAT rate or invalid source line.');
   if(Math.abs(netTotal-Number(invoice.subtotal))>0.01||Math.abs(taxTotal-Number(invoice.vatAmount))>0.01||Math.abs(netTotal+taxTotal-Number(invoice.totalAmount))>0.01)issues.push('Invoice totals do not agree with its tax lines.');
   if(!meta.taxCode||!meta.reviewedBy)issues.push('Tax classification needs review.');
   try{invoiceVATCode(code,rate);}catch{issues.push('Invoice tax code and rate do not agree.');}
   if(meta.emirate&&!EMIRATES.includes(meta.emirate as typeof EMIRATES[number]))issues.push('Invalid Emirate allocation.');
   if(meta.recoverablePercent!=null&&(!Number.isFinite(meta.recoverablePercent)||meta.recoverablePercent<0||meta.recoverablePercent>100))issues.push('Invalid input recovery percentage.');
   if(type==='Sale'&&code==='STANDARD'&&!meta.emirate)issues.push('Standard-rated sale needs an Emirate allocation.');
   if(type==='Purchase'&&tax!==0&&(meta.recoverablePercent==null||!meta.evidenceReference))issues.push('Confirm input VAT recovery percentage and invoice evidence.');
   if(String(invoice.currency||'AED')!=='AED')issues.push('Foreign-currency source requires an evidenced AED conversion before filing.');
   const percent=type==='Purchase'?meta.recoverablePercent??100:0;
   const tx:VATTransaction={id,date:String(meta.taxDate||invoice.date),sourceDate:String(invoice.date),type,reference:String(invoice.invoiceNo),customerSupplier:String(party?.name||''),partyTRN:String(party?.trn||''),taxableAmount:net,vatRate:rate as 0|5,vatAmount:tax,totalAmount:round2(net+tax),taxCode:code,emirate:meta.emirate,recoverablePercent:percent,recoverableVAT:type==='Purchase'?round2(tax*percent/100):0,evidenceReference:meta.evidenceReference,sourceTable:table,sourceId:String(line.id),invoiceId:String(invoice.id),currency:String(invoice.currency||'AED'),journalEntryId:String(original.id),metadataVersion:Number(meta.version||0),reviewRequired:issues.length>0,issues};
   derived.push(tx);
   const reversals=journals.filter(j=>j.reversalOf===original.id||j.reference==='REV-'+prefix+invoice.invoiceNo);
   for(const reversal of reversals)derived.push({...tx,id:id+':REV:'+reversal.id,date:String(reversal.date),journalEntryId:String(reversal.id),reference:'REV-'+tx.reference,taxableAmount:-net,vatAmount:-tax,totalAmount:-round2(net+tax),recoverableVAT:-Number(tx.recoverableVAT||0)});
  }
 }
 }
 const manual=queryAll(db,'vat_transactions').filter(t=>!String(t.id).startsWith('SOURCE:')&&!references.has(referenceKey(String(t.type),t.reference))).map(row=>{
  const meta=readVATMeta(db,String(row.id));const tax=Number(row.vatAmount),percent=Number(meta.recoverablePercent??100);const issues:string[]=[];
  if(!meta.taxCode||!meta.reviewedBy)issues.push('Legacy/manual tax classification needs review.');
  if(!VAT_CODES.some(c=>c.value===meta.taxCode)||![0,5].includes(Number(row.vatRate))||!Number.isFinite(percent)||percent<0||percent>100)issues.push('Invalid manual tax code, rate or recovery percentage.');
  const journal=journals.find(j=>j.id===row.journalEntryId);if(!journal)issues.push('Manual tax entry needs its posted journal.');
  if(!meta.evidenceReference)issues.push('Manual tax entry needs supporting evidence.');
  return {...row,...meta,id:String(row.id),date:String(meta.taxDate||row.date),type:row.type as 'Sale'|'Purchase',reference:String(row.reference),customerSupplier:String(row.customerSupplier||''),taxableAmount:Number(row.taxableAmount),vatRate:Number(row.vatRate) as 0|5,vatAmount:tax,totalAmount:Number(row.totalAmount),taxCode:meta.taxCode as VATCode,recoverablePercent:percent,recoverableVAT:row.type==='Purchase'?round2(tax*percent/100):0,metadataVersion:Number(meta.version||0),reviewRequired:issues.length>0,issues} as VATTransaction;
 });
 return [...manual,...derived].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
