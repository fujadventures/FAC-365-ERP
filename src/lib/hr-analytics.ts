import { punchesOf } from '@/lib/attendance';
import type {AttendanceRecord,Employee,LeaveRequest,Candidate,PerformanceReview,MonthlyPayroll} from '@/types';
export const HR_ATTENDANCE_SERIES=[{key:'Present',color:'#005172'},{key:'Late',color:'#ce7846'},{key:'Absent',color:'#bf5146'},{key:'Half Day',color:'#699bb8'}] as const;
export function monthWindow(month:string,today:string){const [year,m]=month.split('-').map(Number);const end=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);return {from:month+'-01',to:month===today.slice(0,7)?today:end}}
export function calendarDays(end:string,length:number){return Array.from({length},(_,i)=>{const d=new Date(end+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(length-1-i));return d.toISOString().slice(0,10)})}
export function uniqueAttendance(rows:readonly AttendanceRecord[]){const unique=new Map<string,AttendanceRecord>();for(const row of rows)unique.set(row.empId+'|'+row.date,row);return [...unique.values()]}
export function buildHrAnalytics({employees,attendance,leaves,candidates,performances,payroll,department,month,today,trendDays=7}:{employees:readonly Employee[];attendance:readonly AttendanceRecord[];leaves:readonly LeaveRequest[];candidates:readonly Candidate[];performances:readonly PerformanceReview[];payroll:readonly MonthlyPayroll[];department:string;month:string;today:string;trendDays?:number}){
 const workforce=employees.filter(e=>!department||e.dept===department),ids=new Set(workforce.map(e=>e.id)),window=monthWindow(month,today);
 const inDepartment=(id:string)=>!department||ids.has(id);
 const records=uniqueAttendance(attendance.filter(r=>inDepartment(r.empId))).map(r=>{const p=punchesOf(r);return p.worked===null?{...r,totalHours:0}:{...r,totalHours:p.worked/60}}),daily=records.filter(r=>r.date===today);
 const trend=calendarDays(window.to,trendDays).filter(date=>date>=window.from).map(date=>({date,...Object.fromEntries(HR_ATTENDANCE_SERIES.map(s=>[s.key,records.filter(r=>r.date===date&&r.status===s.key).length]))})) as ({date:string}&Record<typeof HR_ATTENDANCE_SERIES[number]['key'],number>)[];
 const validDate=(d:string)=>/^\d{4}-\d{2}-\d{2}/.test(d);
 const periodLeaves=leaves.filter(r=>(!department||r.dept===department)&&r.status!=='Rejected'&&validDate(r.from)&&validDate(r.to)&&r.from<=window.to&&r.to>=window.from);
 const leaveTypes=['Annual Leave','Sick Leave','Emergency Leave','Unpaid Leave'].map(type=>({label:type,count:periodLeaves.filter(r=>r.type===type).length}));
 const byDepartment=Array.from(new Set(workforce.map(e=>e.dept||'Unassigned'))).map(label=>({label,count:workforce.filter(e=>(e.dept||'Unassigned')===label).length})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
 const byStatus=Array.from(new Set(workforce.map(e=>e.status||'Not recorded'))).map(label=>({label,count:workforce.filter(e=>(e.status||'Not recorded')===label).length}));
 const reviewRows=performances.filter(r=>(!department||r.dept===department)&&r.year===Number(month.slice(0,4))&&Number(r.month)===Number(month.slice(5))&&Number.isFinite(r.kpiScore)).sort((a,b)=>(b.reviewDate||'').localeCompare(a.reviewDate||''));
 // Payroll and performance months are stored one-based (June is 6), and the
 // payroll column is TEXT, so both sides must be compared as numbers.
 const payRows=payroll.filter(r=>(!department||r.dept===department)&&r.year===Number(month.slice(0,4))&&Number(r.month)===Number(month.slice(5)));
 const payrollTotals=payRows.length?{net:payRows.reduce((n,r)=>n+r.netPay,0),basic:payRows.reduce((n,r)=>n+r.basic,0),allowances:payRows.reduce((n,r)=>n+r.allowances,0),overtime:payRows.reduce((n,r)=>n+r.overtime,0),bonus:payRows.reduce((n,r)=>n+r.bonus,0),deductions:payRows.reduce((n,r)=>n+r.deductions,0)}:null;
 const todayRecorded=daily.length,attended=daily.filter(r=>r.status!=='Absent').length;
 const recordedHours=daily.filter(r=>Number.isFinite(r.totalHours)&&r.totalHours>=0);
 return {workforce,ids,window,records,daily,trend,leaveTypes,leaveCount:periodLeaves.length,byDepartment,byStatus,reviewRows,payRows,payrollTotals,todayRecorded,recordedAttendance:todayRecorded?Math.round(attended/todayRecorded*100):null,averageRecordedHours:recordedHours.length?recordedHours.reduce((n,r)=>n+r.totalHours,0)/recordedHours.length:null,lateRows:daily.filter(r=>r.status==='Late'||r.late),candidates};
}
