import {NextRequest,NextResponse} from 'next/server';
import {authenticateFinanceCsrf} from '@/lib/finance-access';
import {getDb,saveDb} from '@/lib/db';
import {allocateCustomerReceipt} from '@/lib/receipt-posting';
import {newId} from '@/lib/finance-store';
export async function POST(req:NextRequest){
 const auth=await authenticateFinanceCsrf(req);if(auth instanceof NextResponse)return auth;
 const body=await req.json().catch(()=>null);if(!body)return NextResponse.json({error:'Invalid allocation.'},{status:400});
 const db=await getDb();let open=false;
 try{
  db.run('BEGIN');open=true;
  const status=allocateCustomerReceipt(db,String(body.receiptId||''),String(body.invoiceId||''),Math.round(Number(body.amount)*100)/100,auth.user.username,String(body.allocationId||newId('ALLOC')));
  db.run('COMMIT');open=false;saveDb();
  return NextResponse.json({success:true,invoiceStatus:status});
 }catch(e){if(open)db.run('ROLLBACK');return NextResponse.json({error:e instanceof Error?e.message:'Allocation failed.'},{status:409});}
}
