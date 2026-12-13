import type {SalaryStructure} from '@/types';
type Row=Record<string,unknown>;
const day=86400000,amounts=['basic','housing','transport','otherAllowances','deductions'] as const;
export function reviewedMonthlySalary(employee:Row,structures:Row[],leaves:Row[],start:string,end:string,policy:Row){
 const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 if(!valid(start)||!valid(end)||end<start)throw new Error('Invalid payroll period.');
 if(employee.join&&!valid(String(employee.join))||employee.joinDate&&!valid(String(employee.joinDate)))throw new Error('Invalid employee joining date.');
 const count=Math.round((Date.parse(end)-Date.parse(start))/day)+1,join=String(employee.join||employee.joinDate||start),first=join>start?join:start;
 const applicable=structures.filter(s=>s.empId===employee.id&&String(s.effectiveFrom||'')<=end&&(!s.effectiveTo||String(s.effectiveTo)>=first));
 for(const s of applicable)if(!valid(String(s.effectiveFrom))||s.effectiveTo&&!valid(String(s.effectiveTo)))throw new Error('Invalid salary effective dates.');
 const changes=applicable.some(s=>String(s.effectiveFrom)>start)||first>start;
 if(changes&&(policy.prorationPolicy!=='ActualCalendarDays'||!String(policy.adjustmentReason||'').trim()))throw new Error('Mid-month joining or salary changes require a reviewed proration calculation: '+employee.name);
 const sums={basic:0,housing:0,transport:0,otherAllowances:0,deductions:0};let unpaid=0,workedDays=0;const covered=new Set<string>();
 for(let t=Date.parse(first);t<=Date.parse(end);t+=day){const date=new Date(t).toISOString().slice(0,10),eligible=applicable.filter(s=>String(s.effectiveFrom)<=date&&(!s.effectiveTo||String(s.effectiveTo)>=date)).sort((a,b)=>String(b.effectiveFrom).localeCompare(String(a.effectiveFrom)));
 const selected=eligible[0];if(!selected)throw new Error('Missing salary coverage for '+employee.name+' on '+date);if(eligible.length>1&&eligible[0].effectiveFrom===eligible[1].effectiveFrom)throw new Error('Duplicate salary effective dates for '+employee.name);
 if(selected.currency&&selected.currency!=='AED')throw new Error('AED salary structure required.');for(const key of amounts){const n=Number(selected[key]||0);if(!Number.isFinite(n)||n<0)throw new Error('Invalid salary component for '+employee.name);sums[key]+=n/count;}
 if(leaves.some(r=>r.empId===employee.id&&r.type==='Unpaid Leave'&&r.status==='Approved'&&String(r.from)<=date&&String(r.to)>=date)){
 if(!['Basic','Gross'].includes(String(policy.unpaidLeaveBasis))||!String(policy.adjustmentReason||'').trim())throw new Error('Approved unpaid leave requires a reviewed Basic or Gross deduction basis and reason.');
 const basis=policy.unpaidLeaveBasis==='Basic'?Number(selected.basic||0):['basic','housing','transport','otherAllowances'].reduce((n,k)=>n+Number(selected[k]||0),0);unpaid+=basis/count;covered.add(date);
 }workedDays++;
 }
 for(const k of amounts)sums[k]=Math.round(sums[k]*100)/100;
 return {structure:{...sums,empId:employee.id,currency:'AED'} as SalaryStructure,unpaidDeduction:Math.round(unpaid*100)/100,eligibleDays:workedDays,unpaidDays:covered.size,periodDays:count};
}
