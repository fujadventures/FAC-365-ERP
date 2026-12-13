import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance as authenticate } from '@/lib/finance-access';
import { getDb } from '@/lib/db';
import { rows, num, str, type SupplierInvoiceRow, type SupplierRow, type SupplierPaymentAllocationRow } from '@/lib/finance-store';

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
  const supplierId = searchParams.get('supplierId');

  let invoices = rows<SupplierInvoiceRow>(db, 'supplier_invoices')
    .filter(i => ['Approved', 'Partial', 'Overdue'].includes(str(i.status)) && str(i.date) <= asOfDate);
  if (supplierId) invoices = invoices.filter(i => str(i.supplierId) === supplierId);

  const suppliers = rows<SupplierRow>(db, 'suppliers');
  const supMap = new Map(suppliers.map(s => [str(s.id), s]));

  const allocations = rows<SupplierPaymentAllocationRow>(db, 'supplier_payment_allocations');
  const allocMap = new Map<string, number>();
  for (const a of allocations) {
    const key = str(a.invoiceId);
    allocMap.set(key, (allocMap.get(key) || 0) + num(a.amount));
  }

  const asOf = new Date(asOfDate);
  const aging = invoices.map(inv => {
    const id = str(inv.id);
    const paid = allocMap.get(id) || num(inv.paidAmount);
    const total = num(inv.totalAmount);
    const balance = Math.round((total - paid) * 100) / 100;
    const dueDate = new Date(str(inv.dueDate));
    const daysOverdue = asOf > dueDate ? Math.floor((asOf.getTime() - dueDate.getTime()) / 86400000) : 0;
    const supplier = supMap.get(str(inv.supplierId));
    return {
      invoiceId: id,
      invoiceNo: str(inv.invoiceNo),
      supplierId: str(inv.supplierId),
      supplierName: str(supplier?.name) || 'Unknown',
      date: str(inv.date),
      dueDate: str(inv.dueDate),
      totalAmount: total,
      paidAmount: paid,
      balance,
      daysOverdue,
      bucket: bucketFor(daysOverdue),
      currency: str(inv.currency),
    };
  }).filter(invoice => invoice.balance > 0);

  const summary = emptySummary();
  for (const a of aging) {
    summary[a.bucket].count++;
    summary[a.bucket].amount += a.balance;
  }

  return NextResponse.json({
    asOf: asOfDate,
    aging,
    summary,
    totals: {
      totalInvoices: aging.length,
      totalBalance: aging.reduce((s, a) => s + a.balance, 0),
      totalOverdue: aging.filter(a => a.daysOverdue > 0).reduce((s, a) => s + a.balance, 0),
    },
  });
}
