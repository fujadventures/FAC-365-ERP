import {NextRequest,NextResponse} from 'next/server';
import {authenticateFinance} from '@/lib/finance-access';
import {getDb,queryAll} from '@/lib/db';
import {eventBudgetHold} from '@/lib/event-finance';
import {budgetCodec} from '@/lib/finance-datasets';
import {num,str,rows,postingLedgers,GL_DEFAULTS} from '@/lib/finance-store';
import {readPettyCashLedger} from '@/lib/petty-cash-ledger';
import {readWorkflow} from '@/lib/finance-workflow-storage';
export async function GET(req:NextRequest){
 const auth=await authenticateFinance(req);if(auth instanceof NextResponse)return auth;
 const year=Number(req.nextUrl.searchParams.get('year')||new Date().getFullYear());
 if(!Number.isInteger(year)||year<1900||year>9999)return NextResponse.json({error:'Invalid year'},{status:400});
 const db=await getDb();
 const budgets=queryAll(db,'finance_budgets').filter(r=>!r.isDeleted).map(budgetCodec.fromRow).filter(b=>b.fiscalYear===year);
 for (const budget of budgets) {
   const hold = eventBudgetHold(db, budget.id);
   budget.pendingAmount = Math.round(((budget.pendingAmount || 0) + hold) * 100) / 100;
   budget.remainingAmount = Math.round((budget.remainingAmount - hold) * 100) / 100;
 }
 const accounts=postingLedgers(db);
 const banks=rows<Record<string,unknown>>(db,'bank_accounts');
 const cashIds=new Set(accounts.filter(a=>a.type==='Asset'&&(a.code===GL_DEFAULTS.cash||banks.some(b=>b.glAccountId===a.id))).map(a=>a.id));
 const today=new Date().toISOString().slice(0,10);
 let cash=accounts.filter(a=>cashIds.has(a.id)).reduce((n,a)=>n+num(a.openingBalance),0);
 const monthly=Array.from({length:12},(_,i)=>({month:i+1,expenses:0,revenue:0}));
 for(const entry of rows<Record<string,unknown>>(db,'journal_entries').filter(j=>j.status==='Posted'&&str(j.date)<=today)){
   let lines:Record<string,unknown>[]=[];try{lines=JSON.parse(str(entry.lines))}catch{continue}
   for(const line of lines){
     const account=accounts.find(a=>a.id===str(line.accountId));
     if(cashIds.has(str(line.accountId)))cash+=num(line.debit)-num(line.credit);
     if(str(entry.date).startsWith(String(year)+'-')){
       const index=Number(str(entry.date).slice(5,7))-1;
       if(index>=0&&index<12){if(account?.type==='Expense')monthly[index].expenses+=num(line.debit)-num(line.credit);if(account?.type==='Revenue')monthly[index].revenue+=num(line.credit)-num(line.debit);}
     }
   }
 }
 const workflows=[...await readWorkflow('requests'),...await readWorkflow('procurement')];
 const requests=workflows.filter(r=>!['Completed','Closed','Paid','Payment Completed','Rejected'].includes(String(r.status)));
 const petty=readPettyCashLedger(db).balance;
 const lpos=queryAll(db,'lpos').filter(r=>!r.isDeleted&&r.paymentStatus!=='Paid'&&r.status!=='Rejected');
 const assets=queryAll(db,'fixed_assets').filter(a=>a.status==='Active');
 return NextResponse.json({budgets,cashBalance:Math.round(cash*100)/100,pettyCash:Math.round(petty*100)/100,openLpos:lpos.length,openRequests:requests.length,legacyRecords:workflows.filter(r=>r._legacyFinancial).length,assetBookValue:assets.reduce((n,a)=>n+num(a.purchaseCost)-num(a.accumulatedDepreciation),0),monthly:monthly.map(m=>({...m,expenses:Math.round(m.expenses*100)/100,revenue:Math.round(m.revenue*100)/100})),asOf:today});
}
