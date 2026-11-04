import {describe,it,expect} from 'vitest';
import {buildHrAnalytics,uniqueAttendance,monthWindow} from '@/lib/hr-analytics';
const input:any={employees:[{id:'a',dept:'HR',status:'Active'},{id:'b',dept:'IT',status:'Active'}],attendance:[],leaves:[],candidates:[],performances:[],payroll:[],department:'',month:'2026-10',today:'2026-10-25'};
describe('HR analytics data integrity',()=>{
 it('does not infer absences or payroll from missing records',()=>{const d=buildHrAnalytics(input);expect(d.recordedAttendance).toBeNull();expect(d.payrollTotals).toBeNull();expect(d.trend.every(r=>r.Absent===0)).toBe(true)});
 it('deduplicates employee-day records using the last stored record',()=>{expect(uniqueAttendance([{empId:'a',date:'2026-10-25',status:'Present'},{empId:'a',date:'2026-10-25',status:'Late'}] as any)).toHaveLength(1)});
 it('applies department scope to attendance',()=>{const d=buildHrAnalytics({...input,department:'HR',attendance:[{empId:'a',date:'2026-10-25',status:'Present',totalHours:8},{empId:'b',date:'2026-10-25',status:'Absent',totalHours:0}]});expect(d.daily).toHaveLength(1);expect(d.recordedAttendance).toBe(100)});
 it('clips current month to today and trend to selected month',()=>{expect(monthWindow('2026-10','2026-10-25').to).toBe('2026-10-25');expect(buildHrAnalytics({...input,today:'2026-10-02'}).trend.map(r=>r.date)).toEqual(['2026-10-01','2026-10-02'])});
 it('counts overlapping non-rejected leave requests',()=>{const d=buildHrAnalytics({...input,leaves:[{dept:'HR',type:'Sick Leave',from:'2026-09-30',to:'2026-10-02',status:'Approved'},{dept:'HR',type:'Annual Leave',from:'2026-10-01',to:'2026-10-02',status:'Rejected'}]});expect(d.leaveCount).toBe(1)});
});
