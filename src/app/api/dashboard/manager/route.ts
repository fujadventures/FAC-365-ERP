import { NextRequest, NextResponse } from 'next/server';
import { authenticate, authenticateCsrf } from '@/lib/auth';
import { buildManagerSnapshot, cleanRules, validateFilters } from '@/lib/manager-model';
import { loadManagerSource, managerViewer } from '@/lib/manager-source';
import { setSettings } from '@/lib/settings-store';
import { writeAudit } from '@/lib/audit-store';

export const dynamic='force-dynamic';
const headers={ 'Cache-Control':'private, no-store, max-age=0', Vary:'Cookie, Authorization' };
export async function GET(req:NextRequest){
 const auth=await authenticate(req,['Super Admin','Manager']);if(auth instanceof NextResponse)return auth;
 let filters;try{const q=req.nextUrl.searchParams;filters=validateFilters({period:q.get('period')||undefined,department:q.get('department')||undefined,projectStatus:q.get('projectStatus')||undefined,taskStatus:q.get('taskStatus')||undefined,employeeStatus:q.get('employeeStatus')||undefined})}catch{return NextResponse.json({error:'Invalid dashboard filters'},{status:400,headers})}
 try{const viewer=await managerViewer(auth.user);if(!viewer.modules.includes('dashboard'))return NextResponse.json({error:'Dashboard access denied'},{status:403,headers});const {data,rules,currency}=await loadManagerSource();const snapshot=buildManagerSnapshot(data,filters,viewer,rules,new Date(),currency);return NextResponse.json(snapshot,{headers})}
 catch(e){const message=e instanceof Error?e.message:'';if(message==='Unknown or unauthorized department')return NextResponse.json({error:message},{status:400,headers});console.error('[manager-dashboard] aggregation failed');return NextResponse.json({error:'Dashboard data unavailable. Please retry.'},{status:503,headers})}
}
export async function PUT(req:NextRequest){
 const auth=await authenticateCsrf(req,['Super Admin']);if(auth instanceof NextResponse)return auth;
 let body;try{body=await req.json()}catch{return NextResponse.json({error:'Invalid rules'},{status:400,headers})}
 if(!body||typeof body!=='object'||Array.isArray(body))return NextResponse.json({error:'Invalid rules'},{status:400,headers});
 const rules=cleanRules(body);const ok=await setSettings({managerDashboardRules:JSON.stringify(rules)},auth.username);if(!ok)return NextResponse.json({error:'Could not save dashboard rules'},{status:500,headers});await writeAudit({action:'dashboard.rules.update',actor:auth.username,module:'dashboard',target:'managerDashboardRules',details:JSON.stringify(rules),ip:''});return NextResponse.json({ok:true,rules},{headers});
}
