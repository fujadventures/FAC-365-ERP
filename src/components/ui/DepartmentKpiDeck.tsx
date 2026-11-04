'use client';
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Activity,AlertTriangle,ArrowUpRight,CalendarDays,ClipboardCheck,Wallet,Users,FolderKanban,X} from 'lucide-react';
import {buildDepartmentMetrics,dubaiDate,projectKpiRecord,type KpiRow,type KpiSources} from '@/lib/department-kpis';
import styles from './DepartmentKpiDeck.module.css';
import DepartmentWorkCharts from './DepartmentWorkCharts';

const accents=['#005172','#A85622','#2E6B4F','#C2A96B','#006B97','#7A3B15'];

export default function DepartmentKpiDeck({department,sources,scope='Current module records'}:{department:string;sources:KpiSources;scope?:string}){
 const metrics=buildDepartmentMetrics(department,sources),[selected,setSelected]=useState<string|null>(null),[page,setPage]=useState(0),[record,setRecord]=useState<KpiRow|null>(null);
 const active=metrics.find(m=>m.id===selected),panel=useRef<HTMLDivElement>(null),returnFocus=useRef<HTMLElement|null>(null);
 useEffect(()=>{if(!selected)return;returnFocus.current=document.activeElement as HTMLElement;const previous=document.body.style.overflow;document.body.style.overflow='hidden';panel.current?.querySelector<HTMLButtonElement>('button')?.focus();return()=>{document.body.style.overflow=previous;returnFocus.current?.focus()}},[selected]);
 const currentRecord=record?active?.rows.find(r=>record.id!==undefined?r.id===record.id:r===record):undefined;
 const shownPage=Math.min(page,Math.max(0,Math.ceil((active?.rows.length||0)/25)-1));
 const close=()=>{setSelected(null);setRecord(null);setPage(0)};
 const noData=metrics.length>0&&metrics.every(m=>m.value===null||m.value===0);
 return <section className={styles.root} aria-label={department+' key indicators'} data-department-kpi-deck={department}>
 <header className={styles.head}>
  <h2 className={styles.sectionTitle}>Key indicators</h2>
  <div className={styles.headMeta}><span>{metrics.length} indicators</span><span><CalendarDays size={13} aria-hidden="true"/> Data as of {dubaiDate()}</span></div>
 </header>
 {noData&&<div className={styles.emptyHint} role="status"><Activity size={14} aria-hidden="true"/><span>No {department} records yet — these indicators fill in automatically as activity is logged.</span></div>}
 <div className={styles.grid}>{metrics.map((metric,index)=>{const Icon=metric.danger?AlertTriangle:/spend|budget|fund|value|expense|balance|allocation|cost/.test(metric.title.toLowerCase())?Wallet:/approv|review|request|posting/.test(metric.title.toLowerCase())?ClipboardCheck:/deadline|today|days|meeting/.test(metric.title.toLowerCase())?CalendarDays:/employee|learner|absence|present|assignment/.test(metric.title.toLowerCase())?Users:/project|task|initiative/.test(metric.title.toLowerCase())?FolderKanban:Activity;const accent=metric.danger?'#A32A22':accents[index%accents.length];return <button key={metric.id} type="button" className={styles.card} data-department-kpi={metric.id} data-warning={metric.danger&&metric.value!==null&&metric.value>0||undefined} style={{'--accent':accent,'--tint':accent+'14'} as React.CSSProperties} onClick={()=>{setSelected(metric.id);setPage(0);setRecord(null)}}><span className={styles.icon}><Icon size={18} aria-hidden="true"/></span><ArrowUpRight className={styles.arrow} size={13} aria-hidden="true"/><strong data-money={metric.currency||undefined}>{metric.value===null?'Unavailable':metric.currency?'AED '+metric.value.toLocaleString('en-AE',{maximumFractionDigits:2}):metric.value.toLocaleString('en-AE')}</strong><span className={styles.label}>{metric.title}</span></button>})}</div>
 {active&&createPortal(<div className={`${styles.root} ${styles.backdrop}`} onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="department-kpi-title" ref={panel} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}if(e.key==='Tab'){const nodes=panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),[href],input,select,[tabindex="0"]');if(!nodes?.length)return;const first=nodes[0],last=nodes[nodes.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}}}>
 <header><div><h2 id="department-kpi-title">{active.title}</h2><p>{scope}</p></div><button type="button" aria-label="Close KPI details" onClick={close}><X size={20}/></button></header>
 <div className={styles.explanation}><strong>{active.value===null?'Unavailable':active.currency?'AED '+active.value.toLocaleString('en-AE',{maximumFractionDigits:2}):active.value.toLocaleString('en-AE')}</strong><p>{active.criteria}</p>{!active.reason&&<span>{active.rows.length} matching records · updates with the module’s current data</span>}</div>
 {active.reason?<p role="status">{active.reason}</p>:currentRecord?<><button type="button" className={styles.back} onClick={()=>setRecord(null)}>← Back to matching records</button><dl className={styles.fields}>{Object.entries(projectKpiRecord(currentRecord)).map(([key,value])=><React.Fragment key={key}><dt>{key.replace(/([A-Z])/g,' $1')}</dt><dd>{value||'—'}</dd></React.Fragment>)}</dl></>:active.rows.length===0?<p role="status">No records match this indicator.</p>:<><div className={styles.tableScroll}><table><thead><tr><th>Record</th><th>Status / priority</th><th>Date / deadline</th><th>Details</th></tr></thead><tbody>{active.rows.slice(shownPage*25,shownPage*25+25).map((row,i)=>{const r=projectKpiRecord(row),index=shownPage*25+i;return <tr key={String(r.id||index)}><td>{r.title||r.subject||r.name||r.eventName||r.empName||r.reference||r.code||r.id||'Record '+(index+1)}</td><td>{r.status||r.result||'—'}{r.priority?' · '+r.priority:''}</td><td>{r.dueDate||r.endDate||r.date||r.dateTime||r.startDate||'—'}</td><td><button type="button" aria-label={'View record '+(index+1)} onClick={()=>setRecord(row)}>View details</button></td></tr>})}</tbody></table></div><footer><span>{shownPage*25+1}–{Math.min(shownPage*25+25,active.rows.length)} of {active.rows.length}</span><button type="button" disabled={shownPage===0} onClick={()=>setPage(shownPage-1)}>Previous</button><button type="button" disabled={(shownPage+1)*25>=active.rows.length} onClick={()=>setPage(shownPage+1)}>Next</button></footer></>}
 </div></div>,document.body)}
  <DepartmentWorkCharts department={department} sources={sources}/>
  </section>
}
