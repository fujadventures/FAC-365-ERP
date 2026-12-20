'use client';

import {useEffect,useState} from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import {createPortal} from 'react-dom';
import {downloadReportTable} from '@/lib/report-export';
import {readTableReport} from './ViewExport';

let sequence=0;
type Target={table:HTMLTableElement;host:HTMLDivElement;title:string};
function Downloads({table,title}:Pick<Target,'table'|'title'>){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function download(format:'xlsx'|'pdf'){
    setError('');const report=readTableReport(table,title);
    if(!report?.rows.length){setError('No visible rows to export.');return;}
    setBusy(true);try{await downloadReportTable(report,format,'ERP');}catch{setError('Download failed. Please try again.');}finally{setBusy(false);}
  }
  return <div className="fac-native-tools" data-report-downloads aria-label={title+' table downloads'}>
    <button type="button" className="btn-sm btn-excel" disabled={busy} title={'Download visible '+title+' rows as Excel'} onClick={()=>void download('xlsx')}><FileSpreadsheet aria-hidden="true" />Excel</button>
    <button type="button" className="btn-sm btn-pdf" disabled={busy} title={'Download visible '+title+' rows as PDF'} onClick={()=>void download('pdf')}><FileText aria-hidden="true" />PDF</button>
    {error&&<span role="status">{error}</span>}
  </div>;
}

/** Adds bounded, visible-row exports to legacy registers only. It does not
 * alter rows, filtering, record actions, specialist matrices or permissions.
 * Shared DataTable and explicitly managed reports keep their own exports. */
export default function NativeTableExports({scope}:{scope:string}){
  const [targets,setTargets]=useState<Target[]>([]);
  useEffect(()=>{
    const root=document.getElementById('content');if(!root)return;
    const owned=new Map<HTMLTableElement,Target>();let pending=0;
    const scan=()=>{
      const eligible=Array.from(root.querySelectorAll<HTMLTableElement>('table')).filter(table=>
        table.querySelector('thead th')&&!table.closest('[hidden]')&&getComputedStyle(table).display!=='none'&&!table.closest('[data-erp-register],.fac-report-root,form,[role=dialog],.modal,[data-table-design="custom"],.corr-table')&&!table.hasAttribute('data-export-managed')&&!root.querySelector('.fac-primary-reports'));
      for(const [table,target]of owned)if(!eligible.includes(table)){target.host.remove();owned.delete(table);}
      for(const table of eligible){
        if(owned.has(table))continue;
        const host=document.createElement('div');host.dataset.nativeTableTools='true';host.id='fac-native-export-'+(++sequence);
        table.parentElement?.insertBefore(host,table);
        const panel=table.closest('.panel,.card,.table-wrap')?.parentElement;
        const title=table.getAttribute('aria-label')||table.caption?.textContent?.trim()||panel?.querySelector('h2,h3,.panel-title,.card-title')?.textContent?.trim()||root.querySelector('h1')?.textContent?.trim()||'Table';
        owned.set(table,{table,host,title});
      }
      const next=[...owned.values()];setTargets(previous=>previous.length===next.length&&previous.every((t,i)=>t===next[i])?previous:next);
    };
    scan();const observer=new MutationObserver(()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(scan);});observer.observe(root,{childList:true,subtree:true});
    return()=>{observer.disconnect();cancelAnimationFrame(pending);for(const target of owned.values())target.host.remove();};
  },[scope]);
  return <>{targets.filter(t=>t.table.isConnected&&t.host.isConnected).map(t=>createPortal(<Downloads table={t.table} title={t.title}/>,t.host,t.host.id))}</>;
}
