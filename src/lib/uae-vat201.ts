import type {VATTransaction,VATCode} from '@/types';
import {EMIRATES} from '@/lib/vat-codes';
const round=(n:number)=>Math.round(n*100)/100;
export type VAT201Box={box:number;label:string;amount:number;vat:number;adjustment:number};
export function buildVAT201(transactions:readonly VATTransaction[]){
 const labels=['Standard-rated supplies','Tourist refund scheme','Reverse-charge supplies received','Zero-rated supplies','Exempt supplies','Customs-declared goods','Customs corrections','Output totals','Recoverable standard-rated expenses','Recoverable reverse-charge inputs','Input totals','Output tax due','Input tax recoverable','Net tax payable / recoverable'];
 const boxes:VAT201Box[]=labels.map((label,i)=>({box:i+1,label,amount:0,vat:0,adjustment:0}));
 const emirates=EMIRATES.map(emirate=>({emirate,amount:0,vat:0,adjustment:0}));
 const add=(box:number,amount:number,vat:number,adjustment=0)=>{const row=boxes[box-1];row.amount=round(row.amount+amount);row.vat=round(row.vat+vat);row.adjustment=round(row.adjustment+adjustment)};
 for(const tx of transactions){
  const code:VATCode=tx.taxCode||(tx.vatRate===0?'ZERO':'STANDARD');
  const recover=tx.recoverableVAT??round(tx.vatAmount*(tx.recoverablePercent??100)/100);
  if(code==='OUTSIDE')continue;
  if(tx.type==='Sale'){
   if(code==='STANDARD'){add(1,tx.taxableAmount,tx.vatAmount,tx.adjustment);const e=emirates.find(e=>e.emirate===tx.emirate);if(e){e.amount=round(e.amount+tx.taxableAmount);e.vat=round(e.vat+tx.vatAmount);e.adjustment=round(e.adjustment+(tx.adjustment||0));}}
   if(code==='TOURIST_REFUND')add(2,tx.taxableAmount,tx.vatAmount,tx.adjustment);
   if(code==='ZERO')add(4,tx.taxableAmount,0);
   if(code==='EXEMPT')add(5,tx.taxableAmount,0);
  }else{
   if(code==='STANDARD'&&(recover!==0||tx.adjustment))add(9,tx.taxableAmount,recover,tx.adjustment);
   if(code==='RCM')add(3,tx.taxableAmount,tx.vatAmount);
   if(code==='IMPORT')add(6,tx.taxableAmount,tx.vatAmount);
   if(code==='IMPORT_ADJUSTMENT')add(7,tx.taxableAmount,tx.vatAmount);
   if(['RCM','IMPORT','IMPORT_ADJUSTMENT'].includes(code)&&recover!==0)add(10,tx.taxableAmount,recover,tx.adjustment);
  }
 }
 for(let i=1;i<=7;i++)add(8,boxes[i-1].amount,boxes[i-1].vat,boxes[i-1].adjustment);
 for(let i=9;i<=10;i++)add(11,boxes[i-1].amount,boxes[i-1].vat,boxes[i-1].adjustment);
 add(12,0,round(boxes[7].vat+boxes[7].adjustment));add(13,0,round(boxes[10].vat+boxes[10].adjustment));add(14,0,round(boxes[11].vat-boxes[12].vat));
 return {boxes,emirates,outputVAT:boxes[11].vat,inputVAT:boxes[12].vat,netVAT:boxes[13].vat};
}
