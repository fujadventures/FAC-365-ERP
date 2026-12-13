/** Preserve legacy attachment entries that the current uploader cannot edit. */
export function attachmentParts(value:unknown){
 const rows=value==null?[]:Array.isArray(value)?value:[value];
 const supported=(f:unknown):f is {name:string;size:number;type:string;data?:string}=>!!f&&typeof f==='object'&&typeof (f as Record<string,unknown>).name==='string'&&typeof (f as Record<string,unknown>).size==='number'&&typeof (f as Record<string,unknown>).type==='string';
 return {editable:rows.filter(supported),legacy:rows.filter(f=>!supported(f))};
}
export function todayPresent(rows:{empId:string;date:string;status:string}[],date:string){return new Set(rows.filter(r=>r.date===date&&['Present','Late','Half Day'].includes(r.status)).map(r=>r.empId)).size;}
export function approvedOn(rows:{status:string;hrReview?:{date:string}|null;managerApproval?:{date:string}|null}[],date:string){return rows.filter(r=>['Approved','Completed'].includes(r.status)&&[r.hrReview?.date,r.managerApproval?.date].filter(Boolean).sort().at(-1)===date).length;}
export function expiringVisas<T extends {type:string;expiryDate:string}>(rows:T[],date:string,days=30):T[]{const end=new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);return rows.filter(r=>/visa|residen(?:ce|cy).*permit/i.test(r.type)&&/^\d{4}-\d{2}-\d{2}$/.test(r.expiryDate)&&r.expiryDate>=date&&r.expiryDate<=end);}

export function editedAttachments(original:unknown,edited:unknown[]){const parts=attachmentParts(original);return JSON.stringify(parts.editable)===JSON.stringify(edited)?original??[]:[...parts.legacy,...edited];}
