import { postedCreditsByInvoice } from '@/lib/credit-note-posting';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate } from '@/lib/finance-access';
import { getDb } from '@/lib/db';
import { rows, num, str, type InvoiceRow, type CustomerRow, type ReceiptAllocationRow } from '@/lib/finance-store';

type Bucket = 'Current' | '1-30' | '31-60' | '61-90' | '90+';
type BucketSummary = Record<Bucket, { count: number; amount: number }>;

function emptySummary(): BucketSummary {
  return {
    Current: { count: 0, amount: 0 },
    '1-30': { count: 0, amount: 0 },
    '31-60': { count: 0, amount: 0 },
    '61-90': { count: 0, amount: 0 },
    '90+': { count: 0, amount: 0 },
  };
}

function bucketFor(daysOverdue: number): Bucket {
  if (daysOverdue > 90) return '90+';
  if (daysOverdue > 60) return '61-90';
  if (daysOverdue > 30) return '31-60';
  if (daysOverdue > 0) return '1-30';
  return 'Current';
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);

  const asOfDate = searchParams.get('asOf') || new Date().toISOString().slice(0, 10);
  const customerId = searchParams.get('customerId');

  // Invoices that are outstanding or were outstanding as of the as-of date.
  let invoices = rows<InvoiceRow>(db, 'customer_invoices')
    .filter(i => ['Sent', 'Partial', 'Paid', 'Overdue'].includes(str(i.status)))
    .filter(i => str(i.dueDate) <= asOfDate || str(i.status) !== 'Paid');

  if (customerId) {
    invoices = invoices.filter(i => str(i.customerId) === customerId);
  }

  const customers = rows<CustomerRow>(db, 'customers');
  const custMap = new Map(customers.map(c => [str(c.id), c]));

  const allocations = rows<ReceiptAllocationRow>(db, 'receipt_allocations');
  const allocMap = new Map<string, number>();
  for (const a of allocations) {
    const key = str(a.invoiceId);
    allocMap.set(key, (allocMap.get(key) || 0) + num(a.amount));
  }
  for (const [key, credit] of postedCreditsByInvoice(db)) allocMap.set(key, (allocMap.get(key) || 0) + credit);

  const asOf = new Date(asOfDate);
  const aging = invoices.map(inv => {
    const id = str(inv.id);
    const paid = allocMap.get(id) || 0;
    const total = num(inv.totalAmount);
    const balance = Math.round((total - paid) * 100) / 100;
    const dueDate = new Date(str(inv.dueDate));
    const daysOverdue = asOf > dueDate ? Math.floor((asOf.getTime() - dueDate.getTime()) / 86400000) : 0;
    const customer = custMap.get(str(inv.customerId));

    return {
      invoiceId: id,
      invoiceNo: str(inv.invoiceNo),
      customerId: str(inv.customerId),
      customerName: str(customer?.name) || 'Unknown',
      date: str(inv.date),
      dueDate: str(inv.dueDate),
      totalAmount: total,
      paidAmount: paid,
      balance,
      daysOverdue,
      bucket: bucketFor(daysOverdue),
      currency: str(inv.currency),
    };
  });

  const summary = emptySummary();
  for (const a of aging) {
    summary[a.bucket].count++;
    summary[a.bucket].amount += a.balance;
  }

  // Roll up per customer.
  const byCustomer = new Map<string, { name: string; buckets: BucketSummary; total: number }>();
  for (const a of aging) {
    const key = a.customerId;
    if (!byCustomer.has(key)) {
      byCustomer.set(key, { name: a.customerName, buckets: emptySummary(), total: 0 });
    }
    const c = byCustomer.get(key)!;
    c.buckets[a.bucket].count++;
    c.buckets[a.bucket].amount += a.balance;
    c.total += a.balance;
  }

  return NextResponse.json({
    asOf: asOfDate,
    aging,
    summary,
    byCustomer: Array.from(byCustomer.entries()).map(([id, v]) => ({ customerId: id, ...v })),
    totals: {
      totalInvoices: aging.length,
      totalBalance: aging.reduce((s, a) => s + a.balance, 0),
      totalOverdue: aging.filter(a => a.daysOverdue > 0).reduce((s, a) => s + a.balance, 0),
    },
  });
}
