'use client';
import { navigateTo } from '@/lib/erp-routes';
import EmployeeHrUpdates from './hr/EmployeeHrUpdates';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUpRight,CalendarDays,CheckCircle2,Clock3,RefreshCw,AlertCircle,ClipboardList,X} from 'lucide-react';
import {useERP} from '@/context/ERPContext';
import {apiFetch} from '@/lib/api-client';
import {homeClosed,type HomeItem,type HomeSnapshot} from '@/lib/employee-home-model';
import type {ModuleId} from '@/types';
import styles from './EmployeeDashboard.module.css';
type Filter='all'|'today'|'overdue'|'returned';
export default function EmployeeDashboard(){
 const {currentUser,setActiveModule,setFocusRequestId}=useERP();
 const [payload,setData]=useState<HomeSnapshot|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[filter,setFilter]=useState<Filter>('all'),[selected,setSelected]=useState<HomeItem|null>(null),[showSources,setShowSources]=useState(false);
 const data=payload&&(payload.viewerId===currentUser?.id||payload.viewerId===currentUser?.username)?payload:null;
 const [limit,setLimit]=useState(12),[requestLimit,setRequestLimit]=useState(8);
 useEffect(()=>setLimit(12),[filter]);
 const dialog=useRef<HTMLDialogElement>(null),controller=useRef<AbortController|null>(null),version=useRef(0);
const safeClose=()=>{const d=dialog.current as (HTMLDialogElement & { close?: () => void }) | null;if(d&&typeof d.close==='function')d.close();};
const safeShow=()=>{const d=dialog.current as (HTMLDialogElement & { showModal?: () => void }) | null;if(d&&typeof d.showModal==='function')d.showModal();};
 const reload=useCallback(async()=>{controller.current?.abort();const c=new AbortController();controller.current=c;const v=++version.current;setLoading(true);setError('');setSelected(null);safeClose();try{const r=await apiFetch('/api/dashboard/employee',{signal:c.signal});if(!r.ok)throw Error('Your work could not be loaded. Please retry.');const result=await r.json();if(!result||!Array.isArray(result.items)||!Array.isArray(result.sources)||typeof result.viewerId!=='string')throw Error('The workspace returned an invalid response. Please retry.');if(v===version.current)setData(result)}catch(e){if(!c.signal.aborted&&v===version.current)setError(e instanceof Error?e.message:'Unable to load your work.')}finally{if(v===version.current)setLoading(false)}},[]);
 useEffect(()=>{setData(null);setFilter('all');void reload();return()=>{version.current++;controller.current?.abort()}},[currentUser?.id,reload]);
 const today=data?.today||'',items=data?.items||[];
 const work=items.filter(i=>i.kind==='work'&&!homeClosed(i.status)),overdue=work.filter(i=>i.due&&i.due<today),dueToday=work.filter(i=>i.due===today),returned=work.filter(i=>/returned|correction|blocked|on hold/i.test(i.status));
 const queue=work.filter(i=>filter==='all'||filter==='today'&&i.due===today||filter==='overdue'&&!!i.due&&i.due<today||filter==='returned'&&/returned|correction|blocked|on hold/i.test(i.status));
 const requests=items.filter(i=>i.personal).sort((a,b)=>b.updated.localeCompare(a.updated));
 const agenda=items.filter(i=>i.kind==='schedule'&&i.due===today);
 const reminders=items.filter(i=>i.kind==='reminder');
 const upcoming=useMemo(()=>work.filter(i=>!!i.due&&i.due>today).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,6),[data,today]);
 const open=(item:HomeItem)=>{setSelected(item);safeShow()};
 const navigate=(item:HomeItem)=>{if(item.source==='requests')setFocusRequestId(item.id);safeClose();setActiveModule(item.module as ModuleId)};
 const date=(d:string)=>d||'Not recorded';
 const row=(i:HomeItem)=><button type="button" key={i.source+':'+i.id} className={styles.row} onClick={()=>open(i)}><span className={styles.rowMain}><strong>{i.title}</strong><small>{i.id} · {i.module} · {i.next}</small></span><span><b className={styles.status}>{i.status}</b><small>{i.due?'Due '+i.due:'No deadline recorded'}</small></span><ArrowUpRight size={16} aria-hidden="true"/></button>;
 const empty=(text:string)=><p className={styles.empty}><CheckCircle2 size={21} aria-hidden="true"/>{text}</p>;
 return <main className={styles.root} aria-busy={loading}>
  <header className={styles.heading}><div><p className={styles.eyebrow}>YOUR PERSONAL WORKSPACE</p><h1>Welcome, {currentUser?.name||'Employee'}</h1><p>{currentUser?.dept} · Assigned work, requests and your next actions.</p></div><div className={styles.actions}><button onClick={()=>void reload()} disabled={loading}><RefreshCw size={15}/> {loading?'Loading…':'Refresh'}</button><button className={styles.primary} onClick={()=>navigateTo('/requests?new=1')}>New request</button></div></header>
  {error&&<div role="alert" className={styles.error}><AlertCircle size={19}/>{error}{data&&' Previously loaded information remains visible.'}</div>}
  {data&&<><div className={styles.snapshot}><CalendarDays size={14}/>{today} · Asia/Dubai <span>Loaded {new Date(data.generatedAt).toLocaleTimeString('en-GB',{timeZone:'Asia/Dubai',hour:'2-digit',minute:'2-digit'})}</span></div>
  <div className={styles.summary} aria-label="Filter my work">{([{id:'all',title:'Open assigned work',value:work.length},{id:'today',title:'Due today',value:dueToday.length},{id:'overdue',title:'Overdue',value:overdue.length},{id:'returned',title:'Blocked / corrections',value:returned.length}] as const).map(s=><button key={s.id} onClick={()=>setFilter(s.id)} aria-pressed={filter===s.id}><strong>{s.value}</strong><span>{s.title}</span></button>)}</div>
  <div className={styles.grid}>
   <section className={`${styles.panel} ${styles.wide}`}><header><div><h2>My work today</h2><p>Open assigned work · overdue and corrections first</p></div><select aria-label="Work queue filter" value={filter} onChange={e=>setFilter(e.target.value as Filter)}><option value="all">All open work</option><option value="today">Due today</option><option value="overdue">Overdue</option><option value="returned">Blocked / corrections</option></select></header>{queue.length?<div>{queue.slice(0,limit).map(row)}{queue.length>limit&&<button onClick={()=>setLimit(n=>n+12)}>Show more work ({queue.length-limit} remaining)</button>}</div>:empty('No matching assigned work in the connected sources.')}</section>
   <section className={styles.panel}><header><div><h2>Today’s agenda</h2><p>Meetings linked to your account as organizer</p></div><CalendarDays size={18}/></header>{agenda.length?agenda.map(row):empty('No linked meetings recorded for today.')}</section>
   <section className={`${styles.panel} ${styles.wide}`}><header><div><h2>My requests</h2><p>{requests.length} submitted records · latest recorded updates first</p></div><ClipboardList size={18}/></header>{requests.length?requests.slice(0,requestLimit).map(i=><div className={styles.request} key={i.source+':'+i.id}>{row(i)}{i.owner&&<p>Recorded contact / team: {i.owner}</p>}</div>):empty('No personal requests in the connected sources.')}{requests.length>requestLimit&&<button onClick={()=>setRequestLimit(n=>n+8)}>Show more requests ({requests.length-requestLimit} remaining)</button>}</section>
   <section className={styles.panel}><header><div><h2>My reminders</h2><p>Today’s attendance exceptions and document renewal dates</p></div><AlertCircle size={18}/></header>{reminders.length?reminders.slice(0,8).map(row):empty('No personal reminders in the connected sources.')}</section>
   <section className={`${styles.panel} ${styles.full}`}><header><div><h2>Upcoming commitments</h2><p>Your next recorded work deadlines</p></div><Clock3 size={18}/></header>{upcoming.length?upcoming.map(row):empty('No upcoming assigned deadlines recorded.')}</section>
  </div>
  <EmployeeHrUpdates/>
  <footer className={styles.sources}><button aria-expanded={showSources} onClick={()=>setShowSources(s=>!s)}>Connected sources and availability</button>{showSources&&<><p>{data.identityLinked?'Your account is linked to one employee record.':'Your account could not be linked uniquely to an employee record. Personal HR reminders are withheld until that link is resolved.'}</p><p>Only records linked by account or employee identifiers are included. Name-only assignments, private browser-only planner items, KPI evidence, training enrolments are not yet connected here. HR notices and confidential support use their separate protected service below.</p><ul>{data.sources.map(s=><li key={s.name}>{s.name}: {s.state}</li>)}</ul></>}</footer>
  </>}
  {!data&&!error&&loading&&<p role="status" className={styles.empty}>Loading your personal workspace…</p>}
  {!data&&!error&&!loading&&<div role="alert" className={styles.error}><AlertCircle size={19}/>This workspace could not be matched to your signed-in account. Please sign in again.</div>}
  <dialog ref={dialog} className={styles.dialog} onClose={()=>setSelected(null)}><button className={styles.close} aria-label="Close record details" onClick={()=>safeClose()}><X size={19}/></button>{selected&&<><p className={styles.eyebrow}>{selected.module} · {selected.id}</p><h2>{selected.title}</h2><dl>{Object.entries({'Current status':selected.status,'Next action':selected.next,'Priority':selected.priority,'Recorded deadline':date(selected.due),'Last recorded date':date(selected.updated),'Recorded contact / team':selected.owner||'Not recorded'}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{data?.modules.includes(selected.module)?<button className={styles.primary} onClick={()=>navigate(selected)}>{selected.source==='requests'?'Open this request':'Continue in '+selected.module}<ArrowUpRight size={15}/></button>:<p className={styles.note}>Contact the responsible team to continue this personal service.</p>}{selected.source!=='requests'&&<p className={styles.note}>This is the selected record’s summary. Continue in its existing module to make changes.</p>}</>}</dialog>
 </main>;
}
