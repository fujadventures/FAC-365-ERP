import { describe, expect, it } from 'vitest';
import { extractInvoiceFields, parseInvoiceDate, parseMoney } from '@/lib/invoice-extract';

const invoiceText = `
Gulf Office Supplies LLC
Tax Invoice
Invoice No: INV-2026-0042
Date: 07/11/2026
TRN: 100123456700003

Description            Amount
A4 Paper               1,000.00

Subtotal AED           1,000.00
VAT 5%                    50.00
Grand Total AED        1,050.00
`;

describe('invoice extraction', () => {
  it('parses amounts with thousands separators and currency', () => {
    expect(parseMoney('AED 1,050.00')).toBe(1050);
    expect(parseMoney('1,000.00')).toBe(1000);
    expect(parseMoney('10,50')).toBe(10.5);
    expect(parseMoney('')).toBeNull();
  });

  it('parses common invoice date formats', () => {
    expect(parseInvoiceDate('07/11/2026')).toBe('2026-11-07');
    expect(parseInvoiceDate('2026-11-07')).toBe('2026-11-07');
    expect(parseInvoiceDate('7 Nov 2026')).toBe('2026-11-07');
    expect(parseInvoiceDate('November 7, 2026')).toBe('2026-11-07');
  });

  it('extracts supplier, invoice number, date, subtotal, VAT and total', () => {
    const result = extractInvoiceFields(invoiceText);
    expect(result.supplierName).toBe('Gulf Office Supplies LLC');
    expect(result.invoiceNumber).toBe('INV-2026-0042');
    expect(result.date).toBe('2026-11-07');
    expect(result.subtotal).toBe(1000);
    expect(result.vatRate).toBe(5);
    expect(result.vatAmount).toBe(50);
    expect(result.total).toBe(1050);
    expect(result.trn).toBe('100123456700003');
    expect(result.currency).toBe('AED');
    expect(result.confidence).toBeGreaterThan(50);
  });

  it('derives VAT and total when only some amounts are printed', () => {
    const result = extractInvoiceFields(`
Acme Trading FZE
Invoice # AC-9001
Date 2026-02-14
Subtotal 2,000.00
VAT 5% 100.00
`);
    expect(result.subtotal).toBe(2000);
    expect(result.vatAmount).toBe(100);
    expect(result.total).toBe(2100);
    expect(result.date).toBe('2026-02-14');
  });

  it('does not read a Total VAT line as the invoice total', () => {
    const result = extractInvoiceFields(`
Gulf Office Supplies LLC
Invoice No: INV-10
Date: 07/11/2026
Subtotal 1,000.00
VAT 5% 50.00
Total Amount 1,050.00
Total VAT 50.00
`);
    expect(result.subtotal).toBe(1000);
    expect(result.vatAmount).toBe(50);
    expect(result.total).toBe(1050);
  });

  it('prefers the inclusive total when both exclusive and inclusive totals exist', () => {
    const result = extractInvoiceFields(`
Gulf Office Supplies LLC
Invoice No: INV-11
Date: 07/11/2026
Total Amount (Excl. VAT) 1,000.00
VAT 5% 50.00
Total Amount (Incl. VAT) 1,050.00
`);
    expect(result.subtotal).toBe(1000);
    expect(result.total).toBe(1050);
  });

  it('pairs stacked labels and amounts correctly', () => {
    const result = extractInvoiceFields(`
Ignite Technologies
Invoice Number
02181
Amount Due (AED)
7,770.00
Subtotal
VAT (5%)
7,400.00
370.00
Total
Amount Paid
7,770.00
0.00
Amount Due (AED)   7,770.00
`);
    expect(result.subtotal).toBe(7400);
    expect(result.vatAmount).toBe(370);
    expect(result.total).toBe(7770);
  });

  it('captures a receipt total when no subtotal is printed', () => {
    const result = extractInvoiceFields(`
ACME TRADING LLC
Receipt
Date: 07/11/2026
Total: 210.00
`);
    expect(result.subtotal).toBeNull();
    expect(result.total).toBe(210);
  });

  it('handles text without a supplier label gracefully', () => {
    const result = extractInvoiceFields('Receipt\nTotal AED 25.00');
    expect(result.total).toBe(25);
    expect(result.supplierName).toBe('');
  });
});
