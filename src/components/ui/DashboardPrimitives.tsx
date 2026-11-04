'use client';

import React, {type HTMLAttributes, type ReactNode} from 'react';
import {Activity,Target,CheckCircle2,Clock,CalendarDays,Send,FileText,Wallet,ClipboardCheck,AlertTriangle,Users,FolderKanban,Package,BarChart3} from 'lucide-react';
import styles from './DashboardPrimitives.module.css';



type SurfaceProps=HTMLAttributes<HTMLElement>&{as?:'div'|'article'|'section'};
function includesIcon(children:ReactNode):boolean{return React.Children.toArray(children).some(child=>{if(!React.isValidElement(child))return false;const p=child.props as {children?:ReactNode;className?:string;dangerouslySetInnerHTML?:{__html:string};'data-metric-icon'?:boolean};return child.type==='svg'||p['data-metric-icon']===true||/kpi-icon|kpi-ic|stat-icon/.test(p.className||'')||/<svg\b/i.test(p.dangerouslySetInnerHTML?.__html||'')||includesIcon(p.children)})}

function metricLabel(children:ReactNode):string{for(const child of React.Children.toArray(children)){if(!React.isValidElement(child))continue;const props=child.props as {children?:ReactNode;'data-metric-label'?:boolean;className?:string};if(props['data-metric-label']||/kpi-label|stat-lbl|kpi-l\b|metric-label/.test(props.className||''))return React.Children.toArray(props.children).filter(c=>typeof c==='string').join(' ');const nested=metricLabel(props.children);if(nested)return nested}return ''}
export function DashboardMetricIcon({label}:{label:string}){
 const name=label.toLowerCase();
 const Icon=/overdue|failed|damaged|alert|lost|priority|critical|incident|breach/.test(name)?AlertTriangle:/budget|spend|expense|cash|value|revenue|cost|balance/.test(name)?Wallet:/approv|request/.test(name)?ClipboardCheck:/complet|done|published|resolved/.test(name)?CheckCircle2:/pending|waiting/.test(name)?Clock:/schedul|calendar|meeting|event|leave/.test(name)?CalendarDays:/campaign|goal|objective|target|strategy/.test(name)?Target:/post|sent|outgoing/.test(name)?Send:/employee|people|staff|attend|user|unassigned/.test(name)?Users:/project|task|work order/.test(name)?FolderKanban:/asset|equipment|stock|inventory/.test(name)?Package:/document|report|letter|ticket/.test(name)?FileText:/kpi|performance/.test(name)?BarChart3:Activity;
 return <Icon size={18} aria-hidden="true"/>;
}


/** Presentation only. Existing records, icons, event handlers and permissions stay with the module. */
export function DashboardMetric({as='div',className='',children,onClick,onKeyDown,role,tabIndex,...props}:SurfaceProps){
 const activate=onClick?(event:React.KeyboardEvent<HTMLElement>)=>{if(onKeyDown){onKeyDown(event);if(event.key==='Enter'||event.key===' ')event.preventDefault();return}if(!event.defaultPrevented&&(event.key==='Enter'||event.key===' ')){event.preventDefault();event.currentTarget.click()}}:onKeyDown;
 return React.createElement(as,{...props,className:`${styles.metric} ${className}`,onClick,onKeyDown:activate,role:role||(onClick?'button':undefined),tabIndex:tabIndex??(onClick?0:undefined),'data-dashboard-metric':true},!includesIcon(children)&&<div data-metric-top><span data-metric-icon><DashboardMetricIcon label={metricLabel(children)}/></span></div>,children);
}
type MetricGridProps=HTMLAttributes<HTMLDivElement>&{primaryLabels?:string[];primaryLimit?:number;detailsLabel?:string};
function metricNodes(children:ReactNode):React.ReactElement[]{return React.Children.toArray(children).flatMap(child=>React.isValidElement(child)?child.type===React.Fragment?metricNodes((child.props as {children?:ReactNode}).children):[child]:[])}
function metricHasLabel(node:React.ReactElement,label:string):boolean{const p=node.props as {label?:string;children?:ReactNode};if(p.label?.trim().toLowerCase()===label.toLowerCase())return true;return React.Children.toArray(p.children).some(c=>typeof c==='string'?c.trim().toLowerCase()===label.toLowerCase():React.isValidElement(c)&&c.type!=='svg'&&metricHasLabel(c,label))}
export function DashboardMetricGrid({className='',children,primaryLabels,primaryLimit=5,detailsLabel='Additional context',...props}:MetricGridProps){
 const nodes=metricNodes(children),limit=Math.max(0,primaryLimit);
 const chosen=primaryLabels?primaryLabels.flatMap(label=>{const node=nodes.find(n=>metricHasLabel(n,label));return node?[node]:[]}):[];
 const primary=primaryLabels?Array.from(new Set(chosen)).slice(0,limit):nodes;
 return <div {...props} className={`${styles.grid} ${className}`} data-dashboard-metric-grid data-primary-count={primary.length}>{primary}</div>;
}
export function DashboardPanel({as='div',className='',children,...props}:SurfaceProps){return React.createElement(as,{...props,className:`${styles.panel} ${className}`,'data-dashboard-panel':true},children)}
export function DashboardSurface({children,className='',...props}:HTMLAttributes<HTMLDivElement>){return <div {...props} className={`${styles.surface} ${className}`} data-dashboard-surface>{children}</div>}
/** Secondary lists live here so they never compete with the KPI cards. */
export function MoreAnalysis({children,className='',summary='More analysis'}:{children:ReactNode;className?:string;summary?:string}){
 return <details className={`${styles.more} ${className}`} data-dashboard-more><summary><span>{summary}</span><small aria-hidden="true"/></summary><div className={styles.moreBody}>{children}</div></details>;
}
/** Canonical composition for modules already exposing a label/value KPI helper. */
export function DashboardStat({label,value,icon,hint,caption,warn,onClick}:{label:string;value:ReactNode;icon?:ReactNode;hint?:string;caption?:ReactNode;warn?:boolean;onClick?:()=>void}){
 return <DashboardMetric onClick={onClick} title={hint} data-warning={warn||undefined}><div data-metric-top><span data-metric-icon>{icon||<DashboardMetricIcon label={label}/>}</span>{warn&&<span data-metric-warning>Needs attention</span>}</div><div data-metric-value>{value}</div><div data-metric-label>{label}</div>{caption&&<div data-metric-caption>{caption}</div>}</DashboardMetric>;
}
