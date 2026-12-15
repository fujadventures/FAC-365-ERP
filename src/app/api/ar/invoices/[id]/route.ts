import {saveInvoiceVATMeta,readVATMeta,assertVATUnlocked,invoiceVATMeta} from '@/lib/vat-metadata';
import {invoiceVATCode} from '@/lib/vat-codes';
import { issueDocumentNumber } from '@/lib/document-number';
import { NextRequest, NextResponse } from 'next/server';
import { allocateCustomerReceipt } from '@/lib/receipt-posting';
import { creditedFor } from '@/lib/credit-note-posting';
import { isFinancePostingLocked } from '@/lib/finance-close';
import { authenticateFinance as authenticate, authenticateFinanceCsrf as authenticateCsrf } from '@/lib/finance-access';
import { getDb, upsert, remove, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, today, nowIso, findAccountByCode, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type InvoiceRow, type InvoiceLineRow, type ReceiptAllocationRow,
} from '@/lib/finance-store';

function findInvoice(db: SqlJsDatabase, id: string): InvoiceRow | null {
  return rows<InvoiceRow>(db, 'customer_invoices').find(i => str(i.id) === id) || null;
}

/** Receipts allocated plus posted credit notes: everything that has reduced the invoice balance. */
function paidFor(db: SqlJsDatabase, invoiceId: string): number {
  return rows<ReceiptAllocationRow>(db, 'receipt_allocations')
    .filter(a => str(a.invoiceId) === invoiceId)
    .reduce((s, a) => s + num(a.amount), 0) + creditedFor(db, invoiceId);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();

  const invoice = findInvoice(db, id);
  if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

  const lines = rows<InvoiceLineRow>(db, 'invoice_lines').filter(l => str(l.invoiceId) === id);
  const allocations = rows<ReceiptAllocationRow>(db, 'receipt_allocations')
    .filter(a => str(a.invoiceId) === id);
  const paidAmount = allocations.reduce((s, a) => s + num(a.amount), 0);

  return NextResponse.json({
    ...invoice,
    lines: lines.map(line=>invoiceVATMeta(db,'customer_invoices',line as unknown as Record<string,unknown>)),
    allocations,
    paidAmount,
    creditedAmount: creditedFor(db, id),
    balance: Math.round((num(invoice.totalAmount) - paidAmount - creditedFor(db, id)) * 100) / 100,
  });
}

interface LineInput {
  taxCode?: unknown;
  recoverablePercent?: unknown;
  emirate?: unknown;
  taxDate?: unknown;
  evidenceReference?: unknown;
  description?: unknown;
  quantity?: unknown;
  unitPrice?: unknown;
  vatRate?: unknown;
  accountId?: unknown;
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();

  let editing=false;
  try {
    const body = await req.json();

    const invoice = findInvoice(db, id);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    if (str(invoice.status) !== 'Draft') {
      return NextResponse.json({ error: 'Only Draft invoices can be edited' }, { status: 409 });
    }

    const updateData: Record<string, string | number> = { updatedAt: nowIso() };
    const allowedFields = ['customerId', 'date', 'dueDate', 'currency', 'reference', 'notes'];
    for (const f of allowedFields) {
      if (f in body) updateData[f] = body[f] === undefined || body[f] === null ? '' : String(body[f]);
    }

    const lines: LineInput[] = Array.isArray(body.lines) ? body.lines : [];
    if (body.lines && (!lines.length || lines.some(l => !String(l.description || '').trim() || !Number.isFinite(Number(l.quantity)) || Number(l.quantity) <= 0 || !Number.isFinite(Number(l.unitPrice)) || Number(l.unitPrice) <= 0 || (l.vatRate != null && (!Number.isFinite(Number(l.vatRate)) || Number(l.vatRate) < 0 || Number(l.vatRate) > 100))))) return NextResponse.json({ error: 'Each invoice line requires a description, positive quantity and price, and valid VAT rate.' }, { status: 400 });
    if (lines.length) {
      lines.forEach(l=>invoiceVATCode(l.taxCode,l.vatRate??5));
      const subtotal = lines.reduce((s, l) => s + Math.round(num(l.quantity) * num(l.unitPrice) * 100) / 100, 0);
      const vatAmount = lines.reduce(
        (s, l) => s + Math.round(Math.round(num(l.quantity) * num(l.unitPrice) * 100) / 100 * (l.vatRate == null ? 5 : Number(l.vatRate))) / 100, 0);
      updateData.subtotal = Math.round(subtotal * 100) / 100;
      updateData.vatAmount = Math.round(vatAmount * 100) / 100;
      updateData.totalAmount = Math.round((subtotal + vatAmount) * 100) / 100;
    }

    db.run('BEGIN');editing=true;
    const setClause = Object.keys(updateData).map(k => `"${k}" = ?`).join(', ');
    db.run(
      `UPDATE customer_invoices SET ${setClause} WHERE id = ?`,
      [...Object.values(updateData), id],
    );

    if (lines.length) {
      db.run(`DELETE FROM invoice_lines WHERE invoiceId = ?`, [id]);
      for (const line of lines) {
        const qty = num(line.quantity);
        const price = num(line.unitPrice);
        const vatRate = line.vatRate == null ? 5 : Number(line.vatRate);
        const lineId=newId('LIN');
        db.run(
          `INSERT INTO invoice_lines (id, invoiceId, description, quantity, unitPrice, vatRate, lineTotal, accountId)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            lineId, id, String(line.description || ''), qty, price, vatRate,
            Math.round(qty * price * 100) / 100 + Math.round(Math.round(qty * price * 100) / 100 * vatRate) / 100, String(line.accountId || ''),
          ],
        );
        saveInvoiceVATMeta(db,'customer_invoices',lineId,line as Record<string,unknown>,auth.username);
      }
    }

    db.run('COMMIT');editing=false;saveDb();
    return NextResponse.json({ success: true });
  } catch {
    if(editing)db.run('ROLLBACK');
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;
  const db = await getDb();

  const invoice = findInvoice(db, id);
  if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });

  const status = str(invoice.status);
  if (status !== 'Draft' && status !== 'Cancelled') {
    return NextResponse.json(
      { error: 'Only Draft or Cancelled invoices can be deleted' }, { status: 409 },
    );
  }

  db.run(`DELETE FROM invoice_lines WHERE invoiceId = ?`, [id]);
  db.run(`DELETE FROM receipt_allocations WHERE invoiceId = ?`, [id]);
  remove(db, 'customer_invoices', id);
  saveDb();

  return NextResponse.json({ success: true });
}

const VALID_TRANSITIONS: Record<string, string[]> = {
  send: ['Draft'],
  pay: ['Sent', 'Partial', 'Overdue'],
  cancel: ['Draft', 'Sent', 'Partial', 'Overdue'],
  writeOff: ['Overdue'],
};


/** Atomic invoice posting, receipt settlement and reversal. */
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
 const auth=await authenticateCsrf(req);if(auth instanceof NextResponse)return auth;
 const {id}=await params;const db=await getDb();let transaction=false;
 try{
  const body=await req.json();const action=String(body.action||'');
  const invoice=findInvoice(db,id);if(!invoice)return NextResponse.json({error:'Invoice not found'},{status:404});
  if(!VALID_TRANSITIONS[action]?.includes(str(invoice.status)))return NextResponse.json({error:'Invoice state does not allow this action.'},{status:409});
  const date=action==='send'?str(invoice.date)||today():today();
  if(isFinancePostingLocked(db,date))return NextResponse.json({error:'Posting date is locked.'},{status:409});
  db.run('BEGIN');transaction=true;
  let status=str(invoice.status);
  if(action==='send'){
    assertVATUnlocked(db,str(invoice.date));
    const ar=findAccountByCode(db,GL_DEFAULTS.ar),vat=findAccountByCode(db,GL_DEFAULTS.vatOutput);
    const lines=rows<InvoiceLineRow>(db,'invoice_lines').filter(l=>l.invoiceId===id);
    if(!ar||!lines.length)throw new Error('Configure receivables and invoice lines before posting.');
    const accounts=rows<{id:string;code:string;type:string;isActive:number}>(db,'chart_of_accounts');
    const journal:{accountId:string;debit:number;credit:number;description:string}[]=[];
    let total=0;
    for(const line of lines){
      const rate=line.vatRate==null?5:Number(line.vatRate);
      const meta=readVATMeta(db,'SOURCE:customer_invoices:'+line.id);invoiceVATCode(meta.taxCode,rate);assertVATUnlocked(db,String(meta.taxDate||invoice.date));
      if(!Number.isFinite(rate)||rate<0||rate>100||num(line.quantity)<=0||num(line.unitPrice)<=0)throw new Error('Invalid invoice line.');
      const net=Math.round(num(line.quantity)*num(line.unitPrice)*100)/100;
      const tax=Math.round(net*rate)/100;
      const revenue=accounts.find(a=>(a.id===line.accountId||a.code===line.accountId||(!line.accountId&&a.code===GL_DEFAULTS.salesRevenue))&&a.type==='Revenue'&&Number(a.isActive)===1);
      if(!revenue||(tax&&!vat))throw new Error('Configure the revenue and VAT ledger accounts before posting.');
      journal.push({accountId:revenue.id,debit:0,credit:net,description:str(line.description)});
      if(tax)journal.push({accountId:str(vat!.id),debit:0,credit:tax,description:'Output VAT'});
      total=Math.round((total+net+tax)*100)/100;
    }
    if(Math.abs(total-num(invoice.totalAmount))>0.001)throw new Error('Invoice totals do not match its lines. Review the draft before posting.');
    journal.push({accountId:str(ar.id),debit:total,credit:0,description:'Accounts receivable'});
    if (str(invoice.invoiceNo).startsWith('DRAFT-')) invoice.invoiceNo = issueDocumentNumber(db, 'SI', date, 'sales-invoice:' + id);
    if(!postJournalEntry(db,{date,reference:'AR-'+invoice.invoiceNo,description:'Customer invoice '+invoice.invoiceNo,lines:journal,createdBy:auth.user.username,prefix:'JE-AR'}))throw new Error('Invoice journal could not be posted.');
    status='Sent';
  }else if(action==='pay'){
    const amount=Math.round(Number(body.amount)*100)/100;
    const receiptId=String(body.receiptId||newId('RCT'));
    if(!upsert(db,'receipts',{id:receiptId,receiptNo:issueDocumentNumber(db, 'RV', date, 'receipt:' + receiptId),customerId:invoice.customerId,date,amount,currency:invoice.currency||'AED',paymentMethod:body.paymentMethod||'Cash',bankAccountId:body.bankAccountId||'',reference:body.reference||'',allocatedAmount:0,status:'Unallocated',createdBy:auth.user.username,createdAt:nowIso()}))throw new Error('Receipt could not be saved.');
    status=allocateCustomerReceipt(db,receiptId,id,amount,auth.user.username);
  }else if(action==='writeOff'){
    const expense=rows<{id:string;code:string;type:string;isActive:number}>(db,'chart_of_accounts').find(a=>(a.id===body.accountId||(!body.accountId&&a.code===GL_DEFAULTS.badDebt))&&a.type==='Expense'&&Number(a.isActive)===1);
    const ar=findAccountByCode(db,GL_DEFAULTS.ar),balance=num(invoice.totalAmount)-paidFor(db,id);
    if(!expense||!ar||balance<=0)throw new Error('Configure an active bad-debt expense account and receivables control before writing off.');
    if(!String(body.comment||'').trim())throw new Error('A write-off reason is required.');
    if(!postJournalEntry(db,{date,reference:'WRITEOFF-'+invoice.invoiceNo,description:'Write off '+invoice.invoiceNo+': '+body.comment,lines:[{accountId:expense.id,debit:balance,credit:0},{accountId:ar.id,debit:0,credit:balance}],createdBy:auth.username,prefix:'JE-WO'}))throw new Error('Write-off journal failed.');
    status='Cancelled';
  }else{
    if(paidFor(db,id)>0)throw new Error('Reverse allocated receipts and posted credit notes before cancelling this invoice.');
    if(invoice.status!=='Draft'){
      assertVATUnlocked(db,date);
      const original=rows<{id:string;reference:string;lines:string;status:string}>(db,'journal_entries').find(j=>j.reference==='AR-'+invoice.invoiceNo&&j.status==='Posted');
      if(!original)throw new Error('Original invoice journal is missing; reconcile before cancelling.');
      const lines=JSON.parse(original.lines) as {accountId:string;debit:number;credit:number}[];
      if(!postJournalEntry(db,{date,reference:'REV-AR-'+invoice.invoiceNo,description:'Reverse cancelled invoice '+invoice.invoiceNo,lines:lines.map(l=>({accountId:l.accountId,debit:l.credit,credit:l.debit})),createdBy:auth.user.username,prefix:'JE-AR-REV'}))throw new Error('Invoice reversal failed.');
    }

    status='Cancelled';
  }
  db.run('UPDATE customer_invoices SET status=?,updatedAt=?,invoiceNo=? WHERE id=?',[status,nowIso(),invoice.invoiceNo,id]);
  db.run('COMMIT');transaction=false;saveDb();
  return NextResponse.json({success:true,status});
 }catch(e){if(transaction)db.run('ROLLBACK');return NextResponse.json({error:e instanceof Error?e.message:'Invoice action failed'},{status:409});}
}
