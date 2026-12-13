type KpiLike={danger:boolean;value:number|null};
const active=(m:KpiLike)=>m.danger&&(m.value??0)>0;
export function splitKpis<T extends KpiLike>(metrics:T[],primary=6):{primary:T[];more:T[]}{
 const ordered=[...metrics.filter(active),...metrics.filter(m=>!active(m))];
 return {primary:ordered.slice(0,primary),more:ordered.slice(primary)};
}
export function kpiDot(metric:KpiLike):'bad'|'ok'|null{
 if(!metric.danger||metric.value===null)return null;
 return metric.value>0?'bad':'ok';
}
