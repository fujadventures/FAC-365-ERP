/** Match recorded workflow status spelling without inventing workflow states. */
export function matchesDashboardStatus(actual:unknown,selected:string){
 const key=(value:unknown)=>String(value??'').trim().toLowerCase().replace(/[\s_-]+/g,'');
 const canonical=(value:unknown)=>{const s=key(value);return s==='done'||s==='complete'?'completed':s==='canceled'?'cancelled':s};
 return selected==='all'||canonical(actual)===canonical(selected);
}
