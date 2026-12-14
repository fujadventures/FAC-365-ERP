'use client';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Activity,AlertTriangle,CalendarDays,ClipboardCheck,Wallet,Users,FolderKanban,X,CheckCircle2,Clock,FileText,Undo2,Send,MapPin,ShieldAlert,SearchCheck,GraduationCap} from 'lucide-react';
import {buildDepartmentMetrics,dubaiDate,projectKpiRecord,type KpiRow,type KpiSources} from '@/lib/department-kpis';
import styles from './DepartmentKpiDeck.module.css';
import {splitKpis,kpiDot} from '@/lib/kpi-layout';
import DepartmentWorkCharts from './DepartmentWorkCharts';

/* FAC KPI status rules: 0 → ok (green); values at/over warnAt → warn (amber); at/over badAt → bad (red). */
const STATUS={ok:0,warn:1,bad:2};
function metricState(metric:{value:number|null;danger:boolean}):number{
 if(metric.value===null||metric.value===0)return STATUS.ok;
 if(metric.danger)return STATUS.bad;
 return STATUS.warn;
}
/* Icon by metric title (mirrors the old inline heuristic). */
function metricIcon(title:string,danger:boolean){
 const t=title.toLowerCase();
 if(danger)return <AlertTriangle size={17} aria-hidden="true"/>;
 if(/spend|budget|fund|value|expense|balance|allocation|cost|invoice|payment/.test(t))return <Wallet size={17} aria-hidden="true"/>;
 if(/approv|request|review|returned|rejected/.test(t))return <ClipboardCheck size={17} aria-hidden="true"/>;
 if(/overdue|deadline|urgent|today|next 7 days/.test(t))return <Clock size={17} aria-hidden="true"/>;
 if(/meeting|minutes|session|calendar/.test(t))return <CalendarDays size={17} aria-hidden="true"/>;
 if(/employee|learner|absence|present|attendance|leave|staff|assignee|candidate|vacan/.test(t))return <Users size={17} aria-hidden="true"/>;
 if(/task|action item|assign|project|initiative|objective|milestone/.test(t))return <FolderKanban size={17} aria-hidden="true"/>;
 if(/letter|correspond|mail|sent/.test(t))return <Send size={17} aria-hidden="true"/>;
 if(/returned|correction/.test(t))return <Undo2 size={17} aria-hidden="true"/>;
 if(/completed|published|resolved|approved/.test(t))return <CheckCircle2 size={17} aria-hidden="true"/>;
 if(/document|report|licen|certificate|permit/.test(t))return <FileText size={17} aria-hidden="true"/>;
 /* Destination and Training titles used to fall through to Activity, whose thin pulse line reads as a dash in the small tile. */
 if(/incident|warning|safety/.test(t))return <ShieldAlert size={17} aria-hidden="true"/>;
 if(/inspection/.test(t))return <SearchCheck size={17} aria-hidden="true"/>;
 if(/destination/.test(t))return <MapPin size={17} aria-hidden="true"/>;
 if(/course|training/.test(t))return <GraduationCap size={17} aria-hidden="true"/>;
 return <Activity size={17} aria-hidden="true"/>;
}

export default function DepartmentKpiDeck({department,sources,scope='Current module records',openQueue,showWorkStatus=true,compact=false}:{department:string;sources:KpiSources;scope?:string;openQueue?:(title:string)=>boolean;showWorkStatus?:boolean;/** Prototype look: no visible heading row, a status dot on every tile. */compact?:boolean}){
 const metrics=buildDepartmentMetrics(department,sources),[selected,setSelected]=useState<string|null>(null),[page,setPage]=useState(0),[record,setRecord]=useState<KpiRow|null>(null);
 const KpiNum=({value,currency}:{value:number|null;currency:boolean})=>{const [n,setN]=useState(0);useEffect(()=>{let raf=0,t0=0;if(value===null){setN(0);return}if(typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){setN(value);return}const step=(t:number)=>{t0=t0||t;const p=Math.min((t-t0)/650,1);setN(Math.round(value*(1-Math.pow(1-p,3))));if(p<1)raf=requestAnimationFrame(step)};raf=requestAnimationFrame(step);return()=>cancelAnimationFrame(raf)},[value]);if(value===null)return <span className={styles.num}>Unavailable</span>;return <span className={styles.num}>{currency?'AED '+n.toLocaleString('en-AE',{maximumFractionDigits:2}):n.toLocaleString('en-AE')}</span>};
 const active=metrics.find(m=>m.id===selected),panel=useRef<HTMLDivElement>(null),returnFocus=useRef<HTMLElement|null>(null);
 useEffect(()=>{if(!selected)return;returnFocus.current=document.activeElement as HTMLElement;const previous=document.body.style.overflow;document.body.style.overflow='hidden';panel.current?.querySelector<HTMLButtonElement>('button')?.focus();return()=>{document.body.style.overflow=previous;returnFocus.current?.focus()}},[selected]);
 const currentRecord=record?active?.rows.find(r=>record.id!==undefined?r.id===record.id:r===record):undefined;
 const shownPage=Math.min(page,Math.max(0,Math.ceil((active?.rows.length||0)/25)-1));
 const close=()=>{setSelected(null);setRecord(null);setPage(0)};
 const noData=metrics.length>0&&metrics.every(m=>m.value===null||m.value===0);
 return <section className={styles.root} aria-label={department+' key indicators'} data-department-kpi-deck={department} data-compact={compact||undefined}>
 <header className={compact?styles.srOnly:styles.head} aria-label={department+' indicator context'}>
  <h2 className={styles.sectionTitle}>Key indicators</h2>
  <div className={styles.headMeta}><span><CalendarDays size={13} aria-hidden="true"/> Data as of {dubaiDate()}</span></div>
 </header>
 {noData&&<div className={styles.emptyHint} role="status"><Activity size={14} aria-hidden="true"/><span>No matching activity for these indicators.</span></div>}
 {(()=>{
  const {primary,more}=splitKpis(metrics);
  const tile=(metric:typeof metrics[number])=>{
   const state=metricState(metric),dot=kpiDot(metric)??(compact?((metric.value??0)>0&&/waiting|pending|awaiting/i.test(metric.title)?'warn':'neutral'):null);
   return <button key={metric.id} type="button" className={`${styles.card} ${state===STATUS.bad?styles.bad:state===STATUS.warn?styles.warn:styles.ok}`} data-department-kpi={metric.id} data-state={['ok','warn','bad'][state]} onClick={()=>{if(openQueue?.(metric.title))return;setSelected(metric.id);setPage(0);setRecord(null)}}>
    <span className={styles.icon}>{metricIcon(metric.title,metric.danger)}</span>
    {dot&&<span className={styles.dot} data-dot={dot}><span className={styles.srOnly}>{dot==='bad'?'Needs attention. ':dot==='warn'?'Waiting. ':dot==='neutral'?'':'On track. '}</span></span>}
    <span className={styles.label}>{metric.title}</span>
    <KpiNum value={metric.value} currency={metric.currency}/>
   </button>;
  };
  return <>
   <div className={styles.grid}>{primary.map(tile)}</div>
   {more.length>0&&<details className={styles.more}><summary>More indicators</summary><div className={styles.grid}>{more.map(tile)}</div></details>}
  </>;
 })()}
 {active&&createPortal(<div className={`${styles.root} ${styles.backdrop}`} onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="department-kpi-title" ref={panel} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}if(e.key==='Tab'){const nodes=panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),[href],input,select,[tabindex="0"]');if(!nodes?.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}}>
 <header><div><h2 id="department-kpi-title">{active.title}</h2><p>{scope}</p></div><button type="button" aria-label="Close KPI details" onClick={close}><X size={20}/></button></header>
 <div className={styles.explanation}><strong>{active.value===null?'Unavailable':active.currency?'AED '+active.value.toLocaleString('en-AE',{maximumFractionDigits:2}):active.value.toLocaleString('en-AE')}</strong><p>{active.criteria}</p>{!active.reason&&<span>{active.rows.length} matching records · updates with the module’s current data</span>}</div>
 {active.reason?<p role="status">{active.reason}</p>:currentRecord?<><button type="button" className={styles.back} onClick={()=>setRecord(null)}>← Back to matching records</button><dl className={styles.fields}>{Object.entries(projectKpiRecord(currentRecord)).map(([key,value])=><React.Fragment key={key}><dt>{key.replace(/([A-Z])/g,' $1')}</dt><dd>{value||'—'}</dd></React.Fragment>)}</dl></>:active.rows.length===0?<p role="status">No records match this indicator.</p>:<><div className={styles.tableScroll}><table><thead><tr><th>Record</th><th>Status / priority</th><th>Date / deadline</th><th>Details</th></tr></thead><tbody>{active.rows.slice(shownPage*25,shownPage*25+25).map((row,i)=>{const r=projectKpiRecord(row),index=shownPage*25+i;return <tr key={String(r.id||index)}><td>{r.title||r.subject||r.name||r.eventName||r.empName||r.reference||r.code||r.id||'Record '+(index+1)}</td><td>{r.status||r.result||'—'}{r.priority?' · '+r.priority:''}</td><td>{r.dueDate||r.endDate||r.date||r.dateTime||r.startDate||'—'}</td><td><button type="button" aria-label={'View record '+(index+1)} onClick={()=>setRecord(row)}>View details</button></td></tr>})}</tbody></table></div><footer><span>{shownPage*25+1}–{Math.min(shownPage*25+25,active.rows.length)} of {active.rows.length}</span><button type="button" disabled={shownPage===0} onClick={()=>setPage(shownPage-1)}>Previous</button><button type="button" disabled={(shownPage+1)*25>=active.rows.length} onClick={()=>setPage(shownPage+1)}>Next</button></footer></>}
 </div></div>,document.body)}
  {showWorkStatus && <DepartmentWorkCharts department={department} sources={sources}/>}
  </section>
}
