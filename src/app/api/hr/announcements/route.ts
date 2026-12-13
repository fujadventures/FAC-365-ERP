import {NextRequest,NextResponse} from 'next/server';
import {authenticate,authenticateCsrf} from '@/lib/auth';
import {getDb,saveDb,queryAll} from '@/lib/db';
import {hrRelationDirectory} from '@/lib/hr-relations-directory';
import {hasOrganizationAccess} from '@/lib/access-policy';
import {ensureHrRelations,hrAnnouncements,announcementVisible,mayReadAnnouncement,announcementProjection,changeAnnouncement,isHrRelationsStaff} from '@/lib/hr-relations-store';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie, Authorization'};
export async function GET(req:NextRequest){const auth=await authenticate(req);if(auth instanceof NextResponse)return auth;try{
 const actor={...auth.user,username:auth.username},db=await getDb();ensureHrRelations(db);const people=await hrRelationDirectory();
 const items=hrAnnouncements(db).filter(r=>mayReadAnnouncement(actor,r)&&(req.nextUrl.searchParams.get('scope')!=='published'||announcementVisible(actor,r))).map(r=>({...announcementProjection(db,actor,r),eligibleAccounts:people.filter(p=>r.audience==='All Employees'||r.departments.includes(p.dept)).length,files:queryAll(db,'hr_relation_files').filter(f=>f.kind==='announcements'&&f.recordId===r.id).map(({path,...publicFile})=>publicFile)}));
 return NextResponse.json({items,staff:isHrRelationsStaff(actor),management:hasOrganizationAccess(actor),actor:auth.username,approvers:people.filter(hasOrganizationAccess),departments:[...new Set(people.map(p=>p.dept))].filter(Boolean).sort()},{headers});
 }catch{return NextResponse.json({error:'HR notices could not be loaded.'},{status:503,headers});}}
export async function POST(req:NextRequest){const auth=await authenticateCsrf(req);if(auth instanceof NextResponse)return auth;let db:Awaited<ReturnType<typeof getDb>>|undefined;let transaction=false;try{
 const body=await req.json();db=await getDb();ensureHrRelations(db);const people=await hrRelationDirectory();db.run('BEGIN');transaction=true;
 const result=changeAnnouncement(db,{...auth.user,username:auth.username},body,people);db.run('COMMIT');transaction=false;saveDb();return NextResponse.json({id:result.id,version:result.version,status:result.status},{headers});
 }catch(error){if(transaction)db?.run('ROLLBACK');return NextResponse.json({error:error instanceof Error?error.message:'Notice could not be saved.'},{status:409,headers});}}
