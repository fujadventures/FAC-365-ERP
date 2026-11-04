import {NextRequest,NextResponse} from 'next/server';
import {authenticate} from '@/lib/auth';
import {getDb,tableColumns} from '@/lib/db';
import {getAllowedModules} from '@/data/constants';
import {getRoleByName} from '@/lib/role-store';
import {listModules} from '@/lib/module-registry';
import {buildEmployeeHome,HOME_FEEDS,HOME_COLUMNS,type HomeRow} from '@/lib/employee-home-model';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie, Authorization'};
export async function GET(req:NextRequest){
 const auth=await authenticate(req);if(auth instanceof NextResponse)return auth;
 try{const user=auth.user;const [db,role,registry]=await Promise.all([getDb(),getRoleByName(user.role),listModules()]);const base=getAllowedModules(user.dept,user.role),perms=role?.permissions||{},explicit=Object.keys(perms).length>0;
 const modules=registry.filter(m=>m.enabled&&base.includes(m.id)&&(user.role==='Super Admin'||((!m.accessRoles.length||m.accessRoles.includes(user.role))&&(!m.accessDepts.length||m.accessDepts.includes(user.dept))&&(!explicit||(perms['*']||[]).includes('view')||(perms[m.id]||[]).includes('view'))))).map(m=>m.id);
 if(!modules.includes('dashboard'))return NextResponse.json({error:'Dashboard access denied'},{status:403,headers});
 const raw:Record<string,HomeRow[]|null>={};
 const read=(table:string,fields:readonly string[])=>{const cols=tableColumns(db,table).filter(c=>fields.includes(c));if(!cols.includes('id'))return null;const result=db.exec(`SELECT ${cols.map(c=>'"'+c+'"').join(',')} FROM "${table}"`);return (result[0]?.values||[]).map(values=>Object.fromEntries(result[0].columns.map((c,i)=>[c,values[i]])))};
 raw.employees=read('employees',['id','email']);
 for(const f of HOME_FEEDS){if(f.module!=='hr'&&!modules.includes(f.module)){raw[f.table]=null;continue}raw[f.table]=read(f.table,HOME_COLUMNS)}
 raw.requests=modules.includes('requests')?read('requests',['id','data']):null;
 raw.requests=raw.requests?.flatMap(row=>{try{const data=typeof row.data==='string'?JSON.parse(row.data):{};return data&&typeof data==='object'&&!Array.isArray(data)?[{...data,id:row.id}]:[]}catch{return []}})??null;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 return NextResponse.json(buildEmployeeHome(raw,user,modules,today,new Date().toISOString()),{headers});
 }catch{console.error('[employee-dashboard] data unavailable');return NextResponse.json({error:'Your work could not be loaded. Please retry.'},{status:503,headers})}
}
