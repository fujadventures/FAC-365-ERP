import {NextRequest,NextResponse} from 'next/server';
import {authenticate,authenticateCsrf} from '@/lib/auth';
import {checkRateLimit} from '@/lib/rate-limiter';
import {getDb,queryAll,queryById,upsert,saveDb} from '@/lib/db';
import {DATA_DIR} from '@/lib/data-paths';
import {ensureHrRelations,grievanceCases,hrAnnouncements,mayReadCase,mayHandleCase,mayReadAnnouncement,isHrRelationsStaff,touchRelationAttachment} from '@/lib/hr-relations-store';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs/promises';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export const runtime='nodejs';
function access(db:Awaited<ReturnType<typeof getDb>>,actor:Parameters<typeof mayReadCase>[0],kind:string,id:string,write=false){
 if(kind==='grievances'){const c=grievanceCases(db).find(c=>c.id===id);if(!c||!mayReadCase(actor,c))return false;return !write||!['Closed','Withdrawn'].includes(c.status)&&(c.owner===actor.username||mayHandleCase(actor,c));}
 if(kind==='announcements'){const r=hrAnnouncements(db).find(r=>r.id===id);return !!r&&(write?isHrRelationsStaff(actor)&&r.status==='Draft':mayReadAnnouncement(actor,r));}return false;
}
export async function GET(req:NextRequest){const auth=await authenticate(req);if(auth instanceof NextResponse)return auth;try{const db=await getDb();ensureHrRelations(db);const actor={...auth.user,username:auth.username},file=queryById(db,'hr_relation_files',req.nextUrl.searchParams.get('id')||'');
 if(!file||!access(db,actor,String(file.kind),String(file.recordId)))return NextResponse.json({error:'Attachment access denied.'},{status:403,headers});
 if(file.internal){const c=grievanceCases(db).find(c=>c.id===file.recordId);if(!c||!mayHandleCase(actor,c))return NextResponse.json({error:'Attachment access denied.'},{status:403,headers});}
 const root=path.resolve(DATA_DIR,'private','hr-relations'),target=path.resolve(root,String(file.path));if(!target.startsWith(root+path.sep))throw new Error('Invalid private file.');const bytes=await fs.readFile(target);
 return new NextResponse(new Uint8Array(bytes),{headers:{...headers,'Content-Type':String(file.mime),'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(String(file.name))}`}});
 }catch{return NextResponse.json({error:'Attachment could not be read.'},{status:404,headers});}}
export async function POST(req:NextRequest){const auth=await authenticateCsrf(req);if(auth instanceof NextResponse)return auth;const ip=req.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||req.headers.get('x-real-ip')||'unknown';if(!checkRateLimit(`hr-relations-upload:${auth.username.toLowerCase()}:${ip}`,20,60000))return NextResponse.json({error:'Too many upload requests. Try again in 1 minute.'},{status:429,headers});let target='';let transaction=false;let activeDb:Awaited<ReturnType<typeof getDb>>|undefined;try{if(Number(req.headers.get('content-length')||0)>11*1024*1024)return NextResponse.json({error:'Attachment request exceeds the 10 MB file limit.'},{status:413,headers});const form=await req.formData(),kind=String(form.get('kind')),recordId=String(form.get('recordId')),file=form.get('file');
 if(!(file instanceof File)||file.size===0||file.size>10*1024*1024)throw new Error('Choose a PDF, PNG or JPEG up to 10 MB.');
 const db=await getDb();activeDb=db;ensureHrRelations(db);const actor={...auth.user,username:auth.username};if(!access(db,actor,kind,recordId,true))return NextResponse.json({error:'Attachment upload is not allowed for this record.'},{status:403,headers});
 if(queryAll(db,'hr_relation_files').filter(f=>f.kind===kind&&f.recordId===recordId).length>=10)throw new Error('Maximum 10 attachments per record.');
 const bytes=Buffer.from(await file.arrayBuffer());const mime=bytes.subarray(0,5).toString()==='%PDF-'?'application/pdf':bytes[0]===137&&bytes.subarray(1,4).toString()==='PNG'?'image/png':bytes[0]===255&&bytes[1]===216&&bytes[2]===255?'image/jpeg':'';
 if(!mime)throw new Error('Only PDF, PNG and JPEG files are accepted.');const id=randomUUID(),root=path.resolve(DATA_DIR,'private','hr-relations');await fs.mkdir(root,{recursive:true});target=path.join(root,id);await fs.writeFile(target,bytes,{flag:'wx'});
 let internal=0;if(kind==='grievances'&&form.get('internal')==='true'){const c=grievanceCases(db).find(c=>c.id===recordId);if(!c||!mayHandleCase(actor,c))throw new Error('Only the assigned handler can add internal evidence.');internal=1;}
 if(!access(db,actor,kind,recordId,true))throw new Error('Record permissions changed. Refresh before uploading.');
 db.run('BEGIN');transaction=true;touchRelationAttachment(db,actor,kind as 'grievances'|'announcements',recordId,Number(form.get('version')),!!internal);
 const row={id,kind,recordId,name:file.name.replace(/[\r\n]/g,'').slice(0,180),mime,size:file.size,uploadedBy:auth.username,createdAt:new Date().toISOString(),path:id,internal};
 if(!upsert(db,'hr_relation_files',row))throw new Error('Attachment metadata could not be saved.');db.run('COMMIT');transaction=false;saveDb();return NextResponse.json({id},{headers});
 }catch(error){if(transaction)activeDb?.run('ROLLBACK');if(target)await fs.unlink(target).catch(()=>{});return NextResponse.json({error:error instanceof Error?error.message:'Upload failed.'},{status:400,headers});}}
