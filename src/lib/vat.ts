import {buildVAT201} from '@/lib/uae-vat201';
import type { VATReturn, VATTransaction, VATRate, VATCode } from '@/types';

const toCents = (n: number): number => Math.round(Number(n) * 100);
const fromCents = (c: number): number => Math.round(c) / 100;
export const round2 = (n: number): number => fromCents(toCents(n));

export const DEFAULT_VAT_RATE: VATRate = 5;
export const UAE_TNR_PREFIX = 'TRN';

/** Compute VAT amount from a taxable amount at the given rate. */
export function computeVATAmount(taxableAmount: number, vatRate: VATRate): number {
  return round2((round2(taxableAmount) * vatRate) / 100);
}

/** Compute total amount including VAT. */
export function computeTotalWithVAT(taxableAmount: number, vatRate: VATRate): number {
  return round2(taxableAmount + computeVATAmount(taxableAmount, vatRate));
}

/** Build a VAT transaction record from a sale/purchase line. */
export function makeVATTransaction({
  id,
  date,
  type,
  reference,
  customerSupplier,
  taxableAmount,
  vatRate = DEFAULT_VAT_RATE,
  journalEntryId, taxCode, recoverablePercent = 100, emirate,
}: {
  id: string;
  date: string;
  type: 'Sale' | 'Purchase';
  reference: string;
  customerSupplier: string;
  taxableAmount: number;
  vatRate?: VATRate;
  journalEntryId?: string;
  taxCode?: VATCode;
  recoverablePercent?: number;
  emirate?: string;
}): VATTransaction {
  const vatAmount = computeVATAmount(taxableAmount, vatRate);
  return {
    id,
    date,
    type,
    reference,
    customerSupplier,
    taxableAmount: round2(taxableAmount),
    vatRate,
    vatAmount,
    totalAmount: round2(taxableAmount + vatAmount),
    journalEntryId,taxCode:taxCode||(vatRate===0?'ZERO':'STANDARD'),recoverablePercent,emirate,
  };
}

/** Aggregate transactions into a VAT return for a period. */
export function computeVATReturn(
  transactions: VATTransaction[],
  periodStart: string,
  periodEnd: string,
  trn?: string,
): VATReturn {
  const sales = transactions.filter(t => t.type === 'Sale' && t.taxCode !== 'OUTSIDE');
  const purchases = transactions.filter(t => t.type === 'Purchase' && t.taxCode !== 'OUTSIDE');

  const standardRatedSales = round2(
    sales.filter(t => (t.taxCode|| (t.vatRate===0?'ZERO':'STANDARD')) === 'STANDARD').reduce((s, t) => s + t.taxableAmount, 0)
  );
  const zeroRatedSales = round2(
    sales.filter(t => (t.taxCode|| (t.vatRate===0?'ZERO':'STANDARD')) === 'ZERO').reduce((s, t) => s + t.taxableAmount, 0)
  );
  const exemptSales = round2(
    sales.filter(t => t.taxCode === 'EXEMPT').reduce((s, t) => s + t.taxableAmount, 0)
  );
  const totalSales = round2(sales.reduce((s, t) => s + t.totalAmount, 0));

  const standardRatedPurchases = round2(
    purchases.filter(t => (t.taxCode|| (t.vatRate===0?'ZERO':'STANDARD')) === 'STANDARD').reduce((s, t) => s + t.taxableAmount, 0)
  );
  const zeroRatedPurchases = round2(
    purchases.filter(t => (t.taxCode|| (t.vatRate===0?'ZERO':'STANDARD')) === 'ZERO').reduce((s, t) => s + t.taxableAmount, 0)
  );
  const exemptPurchases = round2(
    purchases.filter(t => t.taxCode === 'EXEMPT').reduce((s, t) => s + t.taxableAmount, 0)
  );
  const totalPurchases = round2(purchases.reduce((s, t) => s + t.totalAmount, 0));

  const {outputVAT,inputVAT,netVAT}=buildVAT201(transactions);

  return {
    id: `VAT-${periodStart.replace(/-/g, '')}-${periodEnd.replace(/-/g, '')}`,
    periodStart,
    periodEnd,
    standardRatedSales,
    zeroRatedSales,
    exemptSales,
    totalSales,
    standardRatedPurchases,
    zeroRatedPurchases,
    exemptPurchases,
    totalPurchases,
    outputVAT,
    inputVAT,
    netVAT,
    status: 'Draft',
    trn,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** Format a UAE VAT return summary line. */
export function formatVATSummary(vat: VATReturn): string {
  return `Output VAT: AED ${vat.outputVAT.toLocaleString()} | Input VAT: AED ${vat.inputVAT.toLocaleString()} | Net Payable: AED ${vat.netVAT.toLocaleString()}`;
}
