'use client';
import {Children,isValidElement,useEffect,useMemo,useState,type ReactNode} from 'react';

function destinations(node:ReactNode):string[]{
  return Children.toArray(node).flatMap(child=>{
    if(!isValidElement<{href?:string;children?:ReactNode}>(child))return [];
    return [...(typeof child.props.href==='string'?[child.props.href]:[]),...destinations(child.props.children)];
  });
}
const route=(href:string)=>{try{const url=new URL(href,window.location.origin);return url.origin===window.location.origin?url.pathname+url.search:href;}catch{return href;}};

/** A local route menu is redundant only when every exact destination already
 * exists in the current sidebar. Unmatched routes and standalone use retain
 * the complete menu; matching labels alone never remove an action. */
export default function ContextNavigation({children}:{children:ReactNode}){
  const links=useMemo(()=>destinations(children),[children]);
  const key=links.join('\n');const [covered,setCovered]=useState(false);
  useEffect(()=>{
    const sidebar=document.getElementById('sidebar');if(!sidebar){setCovered(false);return;}
    const check=()=>{
      const available=new Set(Array.from(sidebar.querySelectorAll<HTMLAnchorElement>('a[href]')).map(a=>route(a.href)));
      // The sidebar shows one page group at a time (Daily work / Requests / Manage); it lists every page of the department here.
      sidebar.querySelectorAll<HTMLElement>('[data-all-hrefs]').forEach(el=>(el.dataset.allHrefs||'').split('\n').filter(Boolean).forEach(h=>available.add(route(h))));
      setCovered(links.length>0&&links.every(link=>available.has(route(link))));
    };
    check();const observer=new MutationObserver(check);observer.observe(sidebar,{subtree:true,childList:true,attributes:true,attributeFilter:['href','data-all-hrefs']});return()=>observer.disconnect();
  },[key]);
  return covered?null:<>{children}</>;
}
