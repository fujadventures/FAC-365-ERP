import {NextRequest,NextResponse} from 'next/server';
import {authenticate,authenticateCsrf} from '@/lib/auth';
import {getDb,saveDb,queryAll} from '@/lib/db';
import {hrRelationDirectory} from '@/lib/hr-relations-directory';
import {hasOrganizationAccess} from '@/lib/access-policy';
import {ensureHrRelations,grievanceCases,mayReadCase,mayHandleCase,caseProjection,changeGrievance,isHrRelationsStaff} from '@/lib/hr-relations-store';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'};
export async function GET(req:NextRequest){const auth=await authenticate(req);if(auth instanceof NextResponse)return auth;try{
 const actor={...auth.user,username:auth.username},db=await getDb();ensureHrRelations(db);const people=await hrRelationDirectory();
 const cases=grievanceCases(db).filter(c=>mayReadCase(actor,c)&&(req.nextUrl.searchParams.get('scope')!=='mine'||c.owner===actor.username));
 if(req.nextUrl.searchParams.get('summary')==='1'&&req.nextUrl.searchParams.get('scope')==='mine')return NextResponse.json({actor:auth.username,openCases:cases.filter(c=>!['Draft','Closed','Withdrawn'].includes(c.status)).length,awaitingResponse:cases.filter(c=>['Awaiting Employee','Resolution Proposed'].includes(c.status)).length},{headers});
 const items=cases.map(c=>({...caseProjection(actor,c),canHandle:mayHandleCase(actor,c),files:queryAll(db,'hr_relation_files').filter(f=>f.kind==='grievances'&&f.recordId===c.id&&(!f.internal||mayHandleCase(actor,c))).map(({path,...publicFile})=>publicFile)}));
 return NextResponse.json({items,staff:isHrRelationsStaff(actor),people,handlers:people.filter(isHrRelationsStaff),actor:auth.username,management:hasOrganizationAccess(actor)},{headers});
 }catch{return NextResponse.json({error:'Confidential HR cases could not be loaded.'},{status:503,headers});}}
export async function POST(req:NextRequest){const auth=await authenticateCsrf(req);if(auth instanceof NextResponse)return auth;let db:Awaited<ReturnType<typeof getDb>>|undefined;let transaction=false;try{
 const body=await req.json();db=await getDb();ensureHrRelations(db);const people=await hrRelationDirectory();db.run('BEGIN');transaction=true;
 const result=changeGrievance(db,{...auth.user,username:auth.username},body,people);db.run('COMMIT');transaction=false;saveDb();
 return NextResponse.json({id:result.id,version:result.version,status:result.status},{headers});
 }catch(error){if(transaction)db?.run('ROLLBACK');return NextResponse.json({error:error instanceof Error?error.message:'Case could not be saved.'},{status:409,headers});}}
