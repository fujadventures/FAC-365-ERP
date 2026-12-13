'use client';
import {useEffect,useState} from 'react';
import {useERP} from '@/context/ERPContext';
import {apiJson} from '@/lib/api-client';
import {navigateTo} from '@/lib/erp-routes';
import styles from './HrRelations.module.css';
type Summary={actor:string;openCases:number;awaitingResponse:number};
type Notices={actor:string;items:{id:string;title:string;canAcknowledge:boolean;priority:string}[]};
export default function EmployeeHrUpdates(){
 const {currentUser}=useERP(),[summary,setSummary]=useState<Summary|null>(null),[notices,setNotices]=useState<Notices|null>(null),[error,setError]=useState('');
 useEffect(()=>{let live=true;const load=async()=>{try{const [cases,feed]=await Promise.all([apiJson<Summary>('/api/hr/grievances?scope=mine&summary=1'),apiJson<Notices>('/api/hr/announcements?scope=published')]);if(live){setSummary(cases);setNotices(feed);setError('');}}catch{if(live)setError('HR updates are unavailable. Open the HR service to refresh.');}};void load();const refresh=()=>void load(),timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);};},[currentUser?.username,currentUser?.dept,currentUser?.role]);
 const cases=summary?.actor===currentUser?.username?summary:null,feed=notices?.actor===currentUser?.username?notices:null;
 return <section className={styles.home} aria-label="Personal HR updates"><h2>HR notices & confidential support</h2>{error&&<p role="status">{error}</p>}{feed?.items.length?feed.items.slice(0,3).map(n=><div className={styles.homeItem} key={n.id}><strong>{n.title}</strong>{n.canAcknowledge&&<span className={styles.badge}>Acknowledgement required</span>}</div>):<p>No current HR announcements addressed to you.</p>}<div className={styles.actions}><button className="btn-sm btn-outline" onClick={()=>navigateTo('/hr-announcements')}>Read HR announcements</button><button className="btn-sm btn-outline" onClick={()=>navigateTo('/employee-grievances')}>My confidential grievances{cases?` (${cases.openCases} open)` : ''}</button></div>{!!cases?.awaitingResponse&&<p>{cases.awaitingResponse} confidential case(s) need your response. Case details stay inside the protected HR service.</p>}</section>;
}
