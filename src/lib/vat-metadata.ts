import type {Database} from 'sql.js';
import {queryAll,queryById,upsert} from '@/lib/db';
import {invoiceVATCode,validVATDate,EMIRATES} from '@/lib/vat-codes';
export type VATMeta={taxCode?:string;emirate?:string;recoverablePercent?:number;taxDate?:string;evidenceReference?:string;reason?:string;reviewedBy?:string;reviewedAt?:string;adjustment?:number;version?:number};
export function ensureVATStore(db:Database){
 db.run('CREATE TABLE IF NOT EXISTS vat_metadata(id TEXT PRIMARY KEY,data TEXT NOT NULL)');
 db.run('CREATE TABLE IF NOT EXISTS vat_configuration(id TEXT PRIMARY KEY,data TEXT NOT NULL)');
 db.run('CREATE TABLE IF NOT EXISTS vat_workpapers(id TEXT PRIMARY KEY,data TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,status TEXT,periodStart TEXT,periodEnd TEXT)');
 db.run('CREATE TABLE IF NOT EXISTS vat_audit(id TEXT PRIMARY KEY,actor TEXT,date TEXT,action TEXT,target TEXT,details TEXT)');
 db.run('CREATE TABLE IF NOT EXISTS vat_outbox(id TEXT PRIMARY KEY,sourceId TEXT,data TEXT NOT NULL,status TEXT,createdAt TEXT)');
}
export function readVATMeta(db:Database,id:string):VATMeta{ensureVATStore(db);const row=queryById(db,'vat_metadata',id);if(!row)return {};try{return JSON.parse(String(row.data))}catch{throw new Error('VAT metadata could not be read: '+id);}}
export function assertVATUnlocked(db:Database,date:string){
 const workpapers=db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='vat_workpapers'").length?queryAll(db,'vat_workpapers'):[];
 const historical=queryAll(db,'vat_returns').filter(r=>r.status==='Filed');
 if([...workpapers,...historical].some(r=>['Approved','Filed'].includes(String(r.status))&&String(r.periodStart)<=date&&String(r.periodEnd)>=date))throw new Error('This tax date belongs to an approved/filed VAT return. Use a reviewed current-period correction.');
}
export function saveInvoiceVATMeta(db:Database,table:'customer_invoices'|'supplier_invoices',lineId:string,line:Record<string,unknown>,actor:string){
 ensureVATStore(db);const id='SOURCE:'+table+':'+lineId;
 const code=invoiceVATCode(line.taxCode,line.vatRate??5);
 if(line.taxDate&&!validVATDate(line.taxDate))throw new Error('Use a valid tax date.');
 if(line.emirate&&!EMIRATES.includes(line.emirate as typeof EMIRATES[number]))throw new Error('Choose a valid Emirate.');
 const percent=line.recoverablePercent==null?undefined:Number(line.recoverablePercent);
 if(percent!=null&&(!Number.isFinite(percent)||percent<0||percent>100))throw new Error('Recoverable VAT percentage must be between 0 and 100.');
 const data:VATMeta={taxCode:code,emirate:String(line.emirate||''),recoverablePercent:percent,taxDate:String(line.taxDate||''),evidenceReference:String(line.evidenceReference||''),version:1,...(line.taxCode?{reviewedBy:actor,reviewedAt:new Date().toISOString()}: {})};
 if(!upsert(db,'vat_metadata',{id,data:JSON.stringify(data)}))throw new Error('Invoice tax classification could not be saved.');
}
export function invoiceVATMeta(db:Database,table:string,line:Record<string,unknown>){return {...line,...readVATMeta(db,'SOURCE:'+table+':'+line.id)};}
export function vatAudit(db:Database,actor:string,action:string,target:string,details:string){ensureVATStore(db);if(!upsert(db,'vat_audit',{id:crypto.randomUUID(),actor,date:new Date().toISOString(),action,target,details}))throw new Error('VAT audit could not be saved.');}

export function assertVATJournalUnlocked(db:Database,date:string,lines:readonly {accountId:string}[]){
 const vatIds=new Set(queryAll(db,'chart_of_accounts').filter(a=>['1310','2210'].includes(String(a.code))).map(a=>String(a.id)));
 if(db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='vat_configuration'").length){const config=queryById(db,'vat_configuration','organization');if(config){const settings=JSON.parse(String(config.data));vatIds.add(settings.inputAccountId);vatIds.add(settings.outputAccountId);}}
 if(lines.some(l=>vatIds.has(l.accountId)))assertVATUnlocked(db,date);
}
