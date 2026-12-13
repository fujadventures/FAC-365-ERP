 'use client';
import {useState,useEffect} from 'react';
import DataTable from './HRRegister';
import {apiJson} from '@/lib/api-client';
import type {leaveReconciliation} from '@/lib/hr-leave-reconciliation';
type Row=ReturnType<typeof leaveReconciliation>[number];
export default function LeaveReconciliation(){
 const [year,setYear]=useState(String(new Date().getFullYear())),[rows,setRows]=useState<Row[]>([]),[selected,setSelected]=useState<Row|null>(null),[opening,setOpening]=useState(0),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setError('');try{setRows(await apiJson<Row[]>('/api/hr/leave-reconciliation?year='+year))}catch(e){setRows([]);setError(e instanceof Error?e.message:'Could not load reconciliation')}}
 useEffect(()=>{void load()},[year]);
 return <div><h3>Leave balance reconciliation</h3><p>Compare recorded request usage with each entitlement. Historical used days are entered only after HR verifies the source records. No employee entitlement is created automatically.</p><label>Entitlement year <input className="form-input" type="number" min="2000" max="2200" value={year} onChange={e=>setYear(e.target.value)}/></label>{error&&<p role="alert">{error}</p>}
 <DataTable<Row> title="Leave Reconciliation" rows={rows} ownDownloads defaultDense columns={[
 {key:'employee',label:'Employee'},{key:'bucket',label:'Leave Type'},{key:'total',label:'Entitlement'},{key:'used',label:'Used'},{key:'requestUsed',label:'Approved Requests'},{key:'openingUsed',label:'Historical Used'},{key:'pending',label:'Pending'},{key:'requestPending',label:'Pending Requests'},{key:'mismatch',label:'Check',render:v=>v?'Review required':'Matched'},
 {key:'actions',label:'Actions',sortable:false,render:(_,r)=><button className="btn-sm btn-outline" onClick={()=>{setSelected(r);setOpening(r.openingUsed);setReason('')}}>Review</button>},]}/>
 {selected&&<form className="panel" onSubmit={async e=>{e.preventDefault();setBusy(true);try{await apiJson('/api/hr/leave-reconciliation',{method:'POST',body:JSON.stringify({id:selected.id,year,version:selected.version,openingUsed:opening,reason})});setSelected(null);await load();window.dispatchEvent(new Event('hr-records-changed'))}catch(e){setError(e instanceof Error?e.message:'Save failed')}finally{setBusy(false)}}}><h4>{selected.employee} · {selected.bucket}</h4><p>Approved request days: {selected.requestUsed}. Pending request days: {selected.requestPending}. Saving replaces usage totals with these requests plus your verified historical used days.</p><label>Verified historical days used outside these recorded requests<input required className="form-input" type="number" min="0" step="0.5" value={opening} onChange={e=>setOpening(Number(e.target.value))}/></label><label>Reason and source reference<textarea required className="form-input" value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy} className="btn-primary">Confirm reconciliation</button><button type="button" className="btn-sm" onClick={()=>setSelected(null)}>Cancel</button></form>}
 </div>;
}
