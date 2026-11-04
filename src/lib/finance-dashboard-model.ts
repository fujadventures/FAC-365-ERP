export function monthlyRecordedPayments(rows:readonly {id:string;type:string;date:string;amount:number}[],today:string){
 const [year,month]=today.slice(0,7).split('-').map(Number);
 const distinct=[...new Map(rows.map(r=>[r.id,r])).values()].filter(r=>r.type==='Payment'&&/^\d{4}-\d{2}-\d{2}/.test(r.date)&&Number.isFinite(Date.parse(r.date.slice(0,10)+'T12:00:00Z'))&&new Date(r.date.slice(0,10)+'T12:00:00Z').toISOString().slice(0,10)===r.date.slice(0,10)&&Number.isFinite(r.amount)&&r.date.slice(0,10)<=today);
 return Array.from({length:6},(_,i)=>{const date=new Date(Date.UTC(year,month-1-(5-i),1));const key=date.toISOString().slice(0,7);const matching=distinct.filter(r=>r.date.slice(0,7)===key);return {key,label:date.toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'}),count:matching.length,total:matching.length?matching.reduce((n,r)=>n+r.amount,0):null}});
}
