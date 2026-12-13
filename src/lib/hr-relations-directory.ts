import {getUsers} from '@/lib/user-store';
import {USERS} from '@/data/users';
import type {HrRelationActor} from '@/lib/hr-relations-types';
export async function hrRelationDirectory():Promise<HrRelationActor[]>{
 const byUsername=new Map<string,HrRelationActor>(USERS.map(u=>[u.username,{username:u.username,name:u.name,role:u.role,dept:u.dept,status:u.status}]));
 // A failed authoritative directory read must not silently route a confidential case using stale privileges.
 for(const u of await getUsers())byUsername.set(u.username,{username:u.username,name:u.name,role:u.role,dept:u.dept,status:u.status});
 return [...byUsername.values()].filter(u=>u.status==='Active').sort((a,b)=>a.name.localeCompare(b.name));
}
