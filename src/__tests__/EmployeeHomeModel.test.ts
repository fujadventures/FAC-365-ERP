import {describe,it,expect} from 'vitest';
import {buildEmployeeHome,personalIdentities} from '@/lib/employee-home-model';
import {monthlyRecordedPayments} from '@/lib/finance-dashboard-model';
const user={id:'account-1',username:'staff1',email:'staff@example.test'};
const raw={employees:[{id:'emp-1',email:user.email}]};
const build=(data:Record<string,any>,modules=['requests','projects','it'])=>buildEmployeeHome({...raw,...data},user,modules,'2026-10-25','2026-10-25T08:00:00Z');
describe('employee workspace privacy and populations',()=>{
 it('excludes other people and does not grant access by matching display names',()=>{const d=build({project_tasks:[{id:'own',assignee:user.username,title:'Own'},{id:'other',assignee:'someone-else',title:'Private'},{id:'named',assignee:'Staff One'}]});expect(d.items.map(i=>i.id)).toEqual(['own'])});
 it('scopes employee-id HR records to a unique account link',()=>{const d=build({leave_requests:[{id:'mine',empId:'emp-1',type:'Annual Leave'},{id:'other',empId:'emp-2',type:'Sick Leave'}]});expect(d.items.map(i=>i.id)).toEqual(['mine'])});
 it('withholds employee records when the email link is ambiguous',()=>{const d=build({employees:[...raw.employees,{id:'emp-2',email:user.email}],leave_requests:[{id:'a',empId:'emp-1'}]});expect(d.identityLinked).toBe(false);expect(d.items).toEqual([])});
 it('does not treat two empty emails as an identity match',()=>{expect(personalIdentities({...user,email:''},[{id:'other',email:''}]).linked).toBe(false)});
 it('counts all own requests beyond a five-row preview and excludes other submitters',()=>{const requests=Array.from({length:9},(_,i)=>({id:String(i),submittedBy:user.username,status:'Pending GM Approval'}));const d=build({requests:[...requests,{id:'secret',submittedBy:'other'}]});expect(d.items.filter(i=>i.personal)).toHaveLength(9);expect(d.items.some(i=>i.id==='secret')).toBe(false)});
 it('respects module scope even when an assigned record is present',()=>{expect(build({tickets:[{id:'a',assignee:user.username,title:'Hidden'}]},['requests']).items).toEqual([])});
 it('projects no request bodies, attachments, salary or credentials',()=>{const d=build({requests:[{id:'a',submittedBy:user.username,title:'A',password:'SECRET',attachmentData:'SECRET',description:'SECRET',salary:9000}]});expect(JSON.stringify(d)).not.toContain('SECRET');expect(JSON.stringify(d)).not.toContain('9000')});
 it('puts overdue work before future work and preserves recorded due dates',()=>{const d=build({project_tasks:[{id:'future',assignee:user.username,dueDate:'2026-10-30',status:'In Progress'},{id:'late',assignee:user.username,dueDate:'2026-10-24',status:'In Progress'}]});expect(d.items.map(i=>i.id)).toEqual(['late','future'])});
 it('distinguishes unavailable sources from available empty collections',()=>{const d=build({project_tasks:[],tickets:null});expect(d.sources.find(s=>s.name==='Project tasks')?.state).toBe('available');expect(d.sources.find(s=>s.name==='IT tickets')?.state).toBe('unavailable')});
 it('does not infer absence from missing attendance',()=>{expect(build({attendance:[]}).items.filter(i=>i.source==='attendance')).toEqual([])});
});
describe('dated payment activity',()=>{
 it('groups real payment dates, deduplicates ids and excludes other activity types and future entries',()=>{const rows=[{id:'a',date:'2026-09-10',type:'Payment',amount:40},{id:'a',date:'2026-09-10',type:'Payment',amount:40},{id:'b',date:'2026-10-10',type:'Payment',amount:60},{id:'c',date:'2026-10-10',type:'Budget',amount:999},{id:'d',date:'2026-10-26',type:'Payment',amount:100}];const result=monthlyRecordedPayments(rows,'2026-10-25');expect(result.at(-2)?.total).toBe(40);expect(result.at(-1)?.total).toBe(60);expect(result[0].total).toBeNull()});
 it('keeps recorded zero distinct from an absent month',()=>{const result=monthlyRecordedPayments([{id:'z',date:'2026-10-01',type:'Payment',amount:0}],'2026-10-25');expect(result.at(-1)?.total).toBe(0);expect(result.at(-2)?.total).toBeNull()});
});
