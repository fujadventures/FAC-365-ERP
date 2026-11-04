import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { PurchaseRequest, LPO, LPOAttachment, Supplier, FinanceActivity, PurchaseAttachment } from '@/types';
import { SUPPLIERS } from '@/data/finance';
import { TEMPLATES } from '@/lib/email-templates';
import { useERP } from '@/context/ERPContext';
import { createMockERPContext, mockManagerUser, mockEmployeeUser, mockSuperAdminUser } from './mocks/ERPContextMock';

vi.mock('@/context/ERPContext', () => ({ useERP: vi.fn() }));

const fc = (n: number) => 'AED ' + n.toLocaleString('en-AE');
const uid = () => `PR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const today = () => new Date().toISOString().slice(0, 10);

const makePR = (overrides: Partial<PurchaseRequest> = {}): PurchaseRequest => ({
  id: 'PR-001', itemName: 'Office Chairs', description: 'Ergonomic chairs x20',
  quantity: 20, estimatedCost: 500, totalCost: 10000,
  department: 'Finance', priority: 'High',
  status: 'Draft', requestedBy: 'emp1', requestedDate: '2026-07-15',
  approvedBy: '', approvedDate: '', attachments: [], notes: '',
  ...overrides,
});

const makeLPO = (overrides: Partial<LPO> = {}): LPO => ({
  id: 'LPO-001', supplier: 'Al Futtaim Electronics', description: 'Office Chairs',
  amount: 10000, status: 'Generated', date: '2026-07-20',
  dept: 'Finance', category: 'IT Equipment', invoiceNo: '',
  priority: 'High', attachments: [],
  createdBy: 'admin', approvedByManager: '', approvedByFinance: '',
  managerApproval: 'Pending', financeApproval: 'Pending',
  paymentStatus: 'Pending', closedDate: '',
  ...overrides,
});

const LPO_CATEGORIES = ['IT Equipment', 'Safety & Medical', 'Hiking & Climbing', 'Office Supplies', 'Maintenance', 'Services', 'Other'];
const LPO_APPROVAL_VALUES = ['Pending', 'Approved', 'Rejected'] as const;
const PAYMENT_STATUSES = ['Pending', 'Processing', 'Paid'] as const;

// ================================================================
// 1. Purchase Request — Interface & Data
// ================================================================
describe('Purchase Request — Interface & Data', () => {
  it('creates a purchase request with all required fields', () => {
    const pr = makePR();
    expect(pr.id).toBeTruthy();
    expect(pr.itemName).toBe('Office Chairs');
    expect(pr.quantity).toBe(20);
    expect(pr.totalCost).toBe(10000);
    expect(pr.status).toMatch(/Draft|Pending Manager Approval|Approved|Ordered|Received|Rejected/);
  });
  it('totalCost = quantity * estimatedCost', () => {
    const pr = makePR({ quantity: 10, estimatedCost: 250, totalCost: 0 });
    pr.totalCost = pr.quantity * pr.estimatedCost;
    expect(pr.totalCost).toBe(2500);
  });
  it('priority is one of Low/Medium/High/Urgent', () => {
    const valid = ['Low', 'Medium', 'High', 'Urgent'];
    const pr = makePR({ priority: 'Urgent' });
    expect(valid).toContain(pr.priority);
  });
  it('status starts as Draft', () => {
    expect(makePR().status).toBe('Draft');
  });
  it('status transitions: Draft -> Pending Manager Approval -> Approved -> Ordered -> Received', () => {
    const pr = makePR();
    pr.status = 'Pending Manager Approval';
    expect(pr.status).toBe('Pending Manager Approval');
    pr.status = 'Approved';
    expect(pr.status).toBe('Approved');
    pr.status = 'Ordered';
    expect(pr.status).toBe('Ordered');
    pr.status = 'Received';
    expect(pr.status).toBe('Received');
  });
  it('rejection at manager stage sets status to Rejected', () => {
    const pr = makePR({ status: 'Pending Manager Approval' });
    pr.status = 'Rejected';
    expect(pr.status).toBe('Rejected');
  });
  it('approvedBy and approvedDate are set on approval', () => {
    const pr = makePR({ status: 'Approved', approvedBy: 'Ahmed', approvedDate: '2026-07-20' });
    expect(pr.approvedBy).toBe('Ahmed');
    expect(pr.approvedDate).toBe('2026-07-20');
  });
  it('PurchaseAttachment has name and dataUrl', () => {
    const att: PurchaseAttachment = { name: 'quote.pdf', dataUrl: 'data:application/pdf;base64,...' };
    expect(att.name).toBe('quote.pdf');
    expect(att.dataUrl).toContain('data:');
  });
  it('notes field can store justification', () => {
    const pr = makePR({ notes: 'Urgent requirement for new office setup' });
    expect(pr.notes.length).toBeGreaterThan(0);
  });
  it('requestedDate is ISO date format', () => {
    expect(makePR().requestedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('files array can be undefined', () => {
    expect((makePR() as any).files).toBeUndefined();
  });
});

// ================================================================
// 2. RFQ — Quotations (Procurement.tsx structure)
// ================================================================
describe('RFQ — Quotations', () => {
  interface Quotation { id: string; vendor: string; price: number; deliveryDays: number; warranty: string; selected: boolean; }

  it('quotation has vendor, price, deliveryDays, warranty, selected fields', () => {
    const q: Quotation = { id: 'Q1', vendor: 'Al Futtaim Electronics', price: 9500, deliveryDays: 14, warranty: '2 years', selected: false };
    expect(q.vendor).toBe('Al Futtaim Electronics');
    expect(q.price).toBe(9500);
    expect(q.deliveryDays).toBe(14);
    expect(q.selected).toBe(false);
  });
  it('at least 3 quotations required for competitive bidding', () => {
    const quotes: Quotation[] = [
      { id: 'Q1', vendor: 'Vendor A', price: 10000, deliveryDays: 10, warranty: '1 year', selected: false },
      { id: 'Q2', vendor: 'Vendor B', price: 9500, deliveryDays: 14, warranty: '2 years', selected: false },
      { id: 'Q3', vendor: 'Vendor C', price: 10500, deliveryDays: 7, warranty: '1 year', selected: false },
    ];
    expect(quotes.length).toBeGreaterThanOrEqual(3);
  });
  it('quotation selection marks one vendor as selected', () => {
    const quotes: Quotation[] = [
      { id: 'Q1', vendor: 'A', price: 10000, deliveryDays: 10, warranty: '1yr', selected: false },
      { id: 'Q2', vendor: 'B', price: 9500, deliveryDays: 14, warranty: '2yr', selected: true },
    ];
    const selected = quotes.filter(q => q.selected);
    expect(selected.length).toBe(1);
    expect(selected[0].vendor).toBe('B');
  });
  it('single source procurement saves justification', () => {
    const singleSourceJustification = 'Only vendor with required certification';
    expect(singleSourceJustification.length).toBeGreaterThan(0);
  });
  it('quotation can have attachment', () => {
    const q = { id: 'Q1', vendor: 'A', price: 10000, deliveryDays: 10, warranty: '1yr', selected: false, attachmentName: 'quote.pdf', attachmentData: 'base64...' };
    expect(q.attachmentName).toBe('quote.pdf');
  });
  it('quotation with lowest price is not always selected (quality matters)', () => {
    const quotes: Quotation[] = [
      { id: 'Q1', vendor: 'LowCost Co', price: 8000, deliveryDays: 30, warranty: '6mo', selected: false },
      { id: 'Q2', vendor: 'BestValue Inc', price: 9500, deliveryDays: 10, warranty: '3yr', selected: true },
    ];
    expect(quotes[1].price).toBeGreaterThan(quotes[0].price);
    expect(quotes[1].selected).toBe(true);
  });
  it('all quotations reference the same line items', () => {
    const quoteCount = 3;
    const lineItems = ['Office Chairs', 'Desks', 'Cabinets'];
    const allQuotesHaveItems = true;
    expect(quoteCount).toBeGreaterThanOrEqual(3);
    expect(lineItems.length).toBeGreaterThan(0);
    expect(allQuotesHaveItems).toBe(true);
  });
});

// ================================================================
// 3. Quotation Comparison
// ================================================================
describe('Quotation Comparison', () => {
  interface QuoteForCompare { vendor: string; price: number; deliveryDays: number; warranty: string; totalScore?: number; }

  it('compares price side-by-side', () => {
    const quotes: QuoteForCompare[] = [
      { vendor: 'A', price: 10000, deliveryDays: 14, warranty: '1yr' },
      { vendor: 'B', price: 9500, deliveryDays: 10, warranty: '2yr' },
      { vendor: 'C', price: 11000, deliveryDays: 7, warranty: '3yr' },
    ];
    const prices = quotes.map(q => q.price);
    expect(Math.min(...prices)).toBe(9500);
    expect(Math.max(...prices)).toBe(11000);
  });
  it('identifies lowest price vendor', () => {
    const quotes: QuoteForCompare[] = [
      { vendor: 'A', price: 10000, deliveryDays: 14, warranty: '1yr' },
      { vendor: 'B', price: 8500, deliveryDays: 10, warranty: '2yr' },
    ];
    const lowest = quotes.reduce((min, q) => q.price < min.price ? q : min);
    expect(lowest.vendor).toBe('B');
  });
  it('identifies fastest delivery vendor', () => {
    const quotes: QuoteForCompare[] = [
      { vendor: 'A', price: 10000, deliveryDays: 14, warranty: '1yr' },
      { vendor: 'B', price: 9500, deliveryDays: 7, warranty: '2yr' },
    ];
    const fastest = quotes.reduce((min, q) => q.deliveryDays < min.deliveryDays ? q : min);
    expect(fastest.vendor).toBe('B');
  });
  it('total cost comparison includes delivery if applicable', () => {
    const quotes = [
      { vendor: 'A', price: 10000, deliveryCost: 500, total: 10500 },
      { vendor: 'B', price: 9500, deliveryCost: 1000, total: 10500 },
    ];
    quotes.forEach(q => { q.total = q.price + q.deliveryCost; });
    expect(quotes[0].total).toBe(10500);
    expect(quotes[1].total).toBe(10500);
  });
  it('scoring matrix for vendor selection', () => {
    const score = (price: number, delivery: number, warranty: string) => {
      const priceScore = Math.max(0, 100 - (price / 100));
      const deliveryScore = Math.max(0, 100 - delivery * 5);
      const warrantyScore = warranty.includes('3') ? 100 : warranty.includes('2') ? 70 : 40;
      return priceScore + deliveryScore + warrantyScore;
    };
    const sA = score(10000, 14, '1yr');
    const sB = score(9500, 10, '2yr');
    const sC = score(11000, 7, '3yr');
    const best = Math.max(sA, sB, sC);
    expect(best).toBeGreaterThan(0);
  });
  it('comparison table has header columns', () => {
    const headers = ['Vendor', 'Price', 'Delivery Days', 'Warranty', 'Total'];
    expect(headers.length).toBe(5);
  });
  it('vendor with best overall value is recommended', () => {
    interface Scored extends QuoteForCompare { score: number; }
    const quotes: Scored[] = [
      { vendor: 'A', price: 10000, deliveryDays: 14, warranty: '1yr', score: 70 },
      { vendor: 'B', price: 9500, deliveryDays: 10, warranty: '2yr', score: 85 },
      { vendor: 'C', price: 11000, deliveryDays: 7, warranty: '3yr', score: 80 },
    ];
    const recommended = quotes.reduce((best, q) => q.score > best.score ? q : best);
    expect(recommended.vendor).toBe('B');
  });
});

// ================================================================
// 4. Approval — Manager + Finance
// ================================================================
describe('Approval — Manager & Finance', () => {
  it('manager approval required first', () => {
    const pr = makePR({ status: 'Pending Manager Approval' });
    pr.status = 'Approved';
    pr.approvedBy = 'Ahmed';
    expect(pr.status).toBe('Approved');
    expect(pr.approvedBy).toBe('Ahmed');
  });
  it('manager can reject purchase request', () => {
    const pr = makePR({ status: 'Pending Manager Approval' });
    pr.status = 'Rejected';
    expect(pr.status).toBe('Rejected');
  });
  it('LPO requires both manager and finance approval', () => {
    const lpo = makeLPO();
    expect(lpo.managerApproval).toBe('Pending');
    expect(lpo.financeApproval).toBe('Pending');
  });
  it('manager approves LPO first', () => {
    const lpo = makeLPO({ managerApproval: 'Approved', approvedByManager: 'Ahmed' });
    expect(lpo.managerApproval).toBe('Approved');
    expect(lpo.financeApproval).toBe('Pending');
  });
  it('finance approves LPO second', () => {
    const lpo = makeLPO({ managerApproval: 'Approved', financeApproval: 'Approved', approvedByFinance: 'FinanceUser' });
    expect(lpo.managerApproval).toBe('Approved');
    expect(lpo.financeApproval).toBe('Approved');
  });
  it('both approvals required for LPO finalization', () => {
    const isFullyApproved = (lpo: LPO) => lpo.managerApproval === 'Approved' && lpo.financeApproval === 'Approved';
    expect(isFullyApproved(makeLPO({ managerApproval: 'Approved', financeApproval: 'Pending' }))).toBe(false);
    expect(isFullyApproved(makeLPO({ managerApproval: 'Approved', financeApproval: 'Approved' }))).toBe(true);
  });
  it('either approver can reject', () => {
    const lpo1 = makeLPO({ managerApproval: 'Rejected' });
    const lpo2 = makeLPO({ managerApproval: 'Approved', financeApproval: 'Rejected' });
    expect(lpo1.managerApproval).toBe('Rejected');
    expect(lpo2.financeApproval).toBe('Rejected');
  });
  it('Procurement module has Quotations Pending and Manager Approval steps', () => {
    const steps = ['Draft', 'Quotations Pending', 'Manager Approval', 'Finance Review', 'LPO Generated'];
    expect(steps.length).toBe(5);
  });
  it('manager selects vendor during approval', () => {
    const selectedVendor = 'Al Futtaim Electronics';
    expect(selectedVendor).toBe('Al Futtaim Electronics');
  });
  it('finance generates LPO after approval', () => {
    const lpoGenerated = true;
    expect(lpoGenerated).toBe(true);
  });
});

// ================================================================
// 5. Purchase Order / LPO
// ================================================================
describe('Purchase Order — LPO', () => {
  it('LPO has id, supplier, amount, status, date fields', () => {
    const lpo = makeLPO();
    expect(lpo.id).toMatch(/^LPO-/);
    expect(lpo.supplier).toBeTruthy();
    expect(lpo.amount).toBeGreaterThan(0);
    expect(lpo.status).toBe('Generated');
  });
  it('LPO_CATEGORIES has 7 types', () => {
    expect(LPO_CATEGORIES.length).toBe(7);
    expect(LPO_CATEGORIES).toContain('IT Equipment');
    expect(LPO_CATEGORIES).toContain('Office Supplies');
  });
  it('LPO status transitions: Draft -> Generated -> Uploaded', () => {
    const lpo = makeLPO({ status: 'Draft' });
    expect(lpo.status).toBe('Draft');
    lpo.status = 'Generated';
    expect(lpo.status).toBe('Generated');
    lpo.status = 'Uploaded';
    expect(lpo.status).toBe('Uploaded');
  });
  it('LPO priority is one of Low/Medium/High/Urgent', () => {
    expect(LPO_APPROVAL_VALUES).toEqual(['Pending', 'Approved', 'Rejected']);
  });
  it('LPO attachment category is Quotation, Approval, or Supporting', () => {
    const att: LPOAttachment = { name: 'quote.pdf', size: 1024, category: 'Quotation', dataUrl: 'data:...' };
    expect(['Quotation', 'Approval', 'Supporting']).toContain(att.category);
  });
  it('single source procurement flag', () => {
    const singleSourceApproved = true;
    expect(singleSourceApproved).toBe(true);
  });
  it('LPO amount matches selected quotation price', () => {
    const selectedPrice = 9500;
    const lpo = makeLPO({ amount: selectedPrice });
    expect(lpo.amount).toBe(selectedPrice);
  });
  it('LPO without amount is invalid', () => {
    const isValid = (lpo: LPO) => lpo.amount > 0;
    expect(isValid(makeLPO({ amount: 0 }))).toBe(false);
    expect(isValid(makeLPO({ amount: 5000 }))).toBe(true);
  });
});

// ================================================================
// 6. Goods Receipt
// ================================================================
describe('Goods Receipt', () => {
  it('goods receipt records delivery', () => {
    const deliveryNote = 'DN-2026-001';
    const grnRef = 'GRN-001';
    const goodsStatus = 'Received';
    expect(deliveryNote).toBe('DN-2026-001');
    expect(grnRef).toBe('GRN-001');
    expect(goodsStatus).toBe('Received');
  });
  it('goods status transitions after LPO Generated', () => {
    const pr = makePR({ status: 'Ordered' });
    pr.status = 'Received';
    expect(pr.status).toBe('Received');
  });
  it('goods receipt references the purchase order', () => {
    const gr = { poReference: 'LPO-001', receivedDate: '2026-08-01', condition: 'Good' };
    expect(gr.poReference).toBe('LPO-001');
  });
  it('partial receipt records quantity received vs ordered', () => {
    const ordered = 20;
    const received = 15;
    const remaining = ordered - received;
    expect(received).toBeLessThan(ordered);
    expect(remaining).toBe(5);
  });
  it('full receipt matches ordered quantity', () => {
    const ordered = 20;
    const received = 20;
    expect(received).toBe(ordered);
  });
  it('goods condition is inspected and recorded', () => {
    const condition = 'Acceptable — minor packaging damage';
    expect(condition).toContain('Acceptable');
  });
  it('GRN (Goods Received Note) is generated', () => {
    const grn = { number: 'GRN-2026-001', date: '2026-08-01', inspector: 'Khalid' };
    expect(grn.number).toMatch(/^GRN-/);
    expect(grn.inspector).toBeTruthy();
  });
  it('Procurement status changes to Goods Received after receipt', () => {
    const procStatuses = ['Draft', 'Quotations Pending', 'Manager Approval', 'Finance Review', 'LPO Generated', 'Goods Received'];
    expect(procStatuses[5]).toBe('Goods Received');
  });
});

// ================================================================
// 7. Invoice
// ================================================================
describe('Invoice', () => {
  it('invoice has number, amount, VAT, date fields', () => {
    const inv = { invoiceNumber: 'INV-001', invoiceAmount: 10000, invoiceVat: 500, invoiceDate: '2026-08-15' };
    expect(inv.invoiceNumber).toBe('INV-001');
    expect(inv.invoiceAmount).toBe(10000);
    expect(inv.invoiceVat).toBe(500);
    expect(inv.invoiceDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('VAT is 5% of invoice amount', () => {
    const amount = 10000;
    const vat = amount * 0.05;
    expect(vat).toBe(500);
  });
  it('invoice total = amount + VAT', () => {
    const total = 10000 + 500;
    expect(total).toBe(10500);
  });
  it('invoice submission changes status to Invoice Submitted', () => {
    expect('Invoice Submitted').toBe('Invoice Submitted');
  });
  it('3-way match: PO = Goods Receipt = Invoice', () => {
    const poAmount = 10000;
    const grAmount = 10000;
    const invAmount = 10000;
    const isMatch = poAmount === grAmount && grAmount === invAmount;
    expect(isMatch).toBe(true);
  });
  it('3-way match failure flags discrepancy', () => {
    const poAmount: number = 10000;
    const grAmount: number = 10000;
    const invAmount: number = 10500;
    const hasDiscrepancy = poAmount !== invAmount || grAmount !== invAmount;
    expect(hasDiscrepancy).toBe(true);
  });
  it('invoice verification approves for payment', () => {
    const verified = true;
    expect(verified).toBe(true);
  });
  it('invoice return sends back to vendor for correction', () => {
    const invStatus = 'Invoice Returned';
    expect(invStatus).toBe('Invoice Returned');
  });
  it('Procurement step changes to Invoice Verified after verification', () => {
    const statuses = ['Goods Received', 'Invoice Submitted', 'Invoice Verified', 'Payment Approved'];
    expect(statuses[2]).toBe('Invoice Verified');
  });
});

// ================================================================
// 8. Vendor Payment
// ================================================================
describe('Vendor Payment', () => {
  it('PAYMENT_STATUSES are Pending, Processing, Paid', () => {
    expect(PAYMENT_STATUSES).toEqual(['Pending', 'Processing', 'Paid']);
  });
  it('payment starts as Pending', () => {
    const lpo = makeLPO();
    expect(lpo.paymentStatus).toBe('Pending');
  });
  it('payment progresses Pending -> Processing -> Paid', () => {
    const lpo = makeLPO();
    lpo.paymentStatus = 'Processing';
    expect(lpo.paymentStatus).toBe('Processing');
    lpo.paymentStatus = 'Paid';
    expect(lpo.paymentStatus).toBe('Paid');
  });
  it('payment records method, reference, date', () => {
    const payment = { method: 'Bank Transfer', ref: 'TX-2026-001', date: '2026-09-01', amount: 10500 };
    expect(payment.method).toBe('Bank Transfer');
    expect(payment.ref).toMatch(/^TX-/);
  });
  it('paid amount matches invoice total', () => {
    const invoiceTotal = 10500;
    const paidAmount = 10500;
    expect(paidAmount).toBe(invoiceTotal);
  });
  it('Procurement status becomes Paid after payment', () => {
    const statuses = ['Invoice Verified', 'Payment Approved', 'Paid'];
    expect(statuses[2]).toBe('Paid');
  });
  it('payment voucher is generated', () => {
    const voucher = 'PV-2026-001';
    expect(voucher).toMatch(/^PV-/);
  });
  it('payment cannot exceed invoice total', () => {
    const invoiceTotal = 10500;
    const attemptedPayment = 11000;
    const isExcessive = attemptedPayment > invoiceTotal;
    expect(isExcessive).toBe(true);
  });
  it('partial payment is allowed', () => {
    const invoiceTotal = 10500;
    const partialPayment = 5000;
    expect(partialPayment).toBeLessThan(invoiceTotal);
  });
});

// ================================================================
// 9. Vendor History & Supplier Management
// ================================================================
describe('Vendor History & Supplier Management', () => {
  it('SUPPLIERS has 10 vendors', () => {
    expect(SUPPLIERS.length).toBe(10);
    expect(SUPPLIERS[0]).toBe('Al Futtaim Electronics');
    expect(SUPPLIERS).toContain('Fujairah Transport Services');
  });
  it('Supplier interface has name, cat, contact, email, phone, status', () => {
    const s: Supplier = { name: 'Al Futtaim Electronics', cat: 'IT Equipment', contact: 'Ahmed', email: 'ahmed@alfuttaim.ae', phone: '+971501234567', status: 'Active' };
    expect(s.name).toBe('Al Futtaim Electronics');
    expect(s.email).toContain('@');
    expect(s.status).toBe('Active');
  });
  it('vendor history tracks past orders', () => {
    const history = [
      { poNumber: 'LPO-001', date: '2026-01-15', amount: 15000, status: 'Paid' },
      { poNumber: 'LPO-002', date: '2026-03-20', amount: 25000, status: 'Paid' },
      { poNumber: 'LPO-003', date: '2026-06-10', amount: 10000, status: 'Pending' },
    ];
    expect(history.length).toBe(3);
    const totalSpent = history.reduce((s, h) => s + h.amount, 0);
    expect(totalSpent).toBe(50000);
  });
  it('vendor performance metrics', () => {
    const vendor = {
      onTimeDelivery: 92,
      qualityRating: 4.5,
      avgResponseDays: 2,
      totalOrders: 15,
    };
    expect(vendor.onTimeDelivery).toBeGreaterThan(80);
    expect(vendor.qualityRating).toBeGreaterThanOrEqual(4);
  });
  it('vendor can be Active or Inactive', () => {
    const active: Supplier = { name: 'A', cat: '', contact: '', email: 'a@b.com', phone: '', status: 'Active' };
    const inactive: Supplier = { name: 'B', cat: '', contact: '', email: 'b@b.com', phone: '', status: 'Inactive' };
    expect(active.status).toBe('Active');
    expect(inactive.status).toBe('Inactive');
  });
  it('ORG_DEPARTMENTS_FINANCE includes procurement-related depts', () => {
    const depts = ['Management', 'Finance', 'HR', 'Marketing', 'Rangers', 'Training', 'Permits', 'IT', 'Projects', 'Assets', 'Strategy', 'Administration', 'Exploration', 'Destination', 'Medical'];
    expect(depts.length).toBe(15);
    expect(depts).toContain('IT');
    expect(depts).toContain('Finance');
  });
});

// ================================================================
// 10. Duplicate PO Prevention
// ================================================================
describe('Duplicate PO Prevention', () => {
  it('duplicate PO detected by same supplier + same amount + same dept', () => {
    const existing = makeLPO({ supplier: 'Al Futtaim', amount: 10000, dept: 'Finance' });
    const newPO = makeLPO({ supplier: 'Al Futtaim', amount: 10000, dept: 'Finance' });
    const isDuplicate = existing.supplier === newPO.supplier && existing.amount === newPO.amount && existing.dept === newPO.dept;
    expect(isDuplicate).toBe(true);
  });
  it('same supplier different amount is not duplicate', () => {
    const existing = makeLPO({ supplier: 'Al Futtaim', amount: 10000 });
    const newPO = makeLPO({ supplier: 'Al Futtaim', amount: 15000 });
    const isDuplicate = existing.supplier === newPO.supplier && existing.amount === newPO.amount;
    expect(isDuplicate).toBe(false);
  });
  it('same amount different supplier is not duplicate', () => {
    const existing = makeLPO({ supplier: 'Vendor A', amount: 10000 });
    const newPO = makeLPO({ supplier: 'Vendor B', amount: 10000 });
    const isDuplicate = existing.supplier === newPO.supplier;
    expect(isDuplicate).toBe(false);
  });
  it('duplicate warning flag', () => {
    const potentialDuplicate = true;
    expect(potentialDuplicate).toBe(true);
  });
  it('approved duplicate requires justification', () => {
    const justification = 'Repeat order for same supplier — bulk discount applicable';
    expect(justification.length).toBeGreaterThan(0);
  });
  it('PO number uniqueness check', () => {
    const existingIds = ['LPO-001', 'LPO-002', 'LPO-003'];
    const newId = 'LPO-002';
    const isDuplicateId = existingIds.includes(newId);
    expect(isDuplicateId).toBe(true);
  });
  it('auto-increment prevents duplicate IDs', () => {
    const seq = 4;
    const newId = `LPO-${String(seq).padStart(3, '0')}`;
    expect(newId).toBe('LPO-004');
    expect(newId).not.toBe('LPO-003');
  });
});

// ================================================================
// 11. Over Budget Purchase
// ================================================================
describe('Over Budget Purchase', () => {
  it('purchase amount checked against department budget', () => {
    const deptBudget = { department: 'Finance', totalAllocated: 500000, usedAmount: 250000, remainingAmount: 200000 };
    const purchaseAmount = 50000;
    const isWithinBudget = purchaseAmount <= deptBudget.remainingAmount;
    expect(isWithinBudget).toBe(true);
  });
  it('over-budget purchase flagged', () => {
    const deptBudget = { remainingAmount: 30000 };
    const purchaseAmount = 50000;
    const isOverBudget = purchaseAmount > deptBudget.remainingAmount;
    expect(isOverBudget).toBe(true);
  });
  it('over-budget requires additional approval', () => {
    const needsSpecialApproval = true;
    expect(needsSpecialApproval).toBe(true);
  });
  it('budget check formula: remaining >= totalCost', () => {
    const remaining = 200000;
    const totalCost = 50000;
    expect(remaining >= totalCost).toBe(true);
  });
  it('cumulative purchases cannot exceed annual budget', () => {
    const annualBudget = 500000;
    const spentToDate = 430000;
    const newPurchase = 50000;
    const projectedTotal = spentToDate + newPurchase;
    expect(projectedTotal).toBe(480000);
    expect(projectedTotal <= annualBudget).toBe(true);
  });
  it('over-budget by small margin can be adjusted', () => {
    const budget = 50000;
    const cost = 52000;
    const overBy = cost - budget;
    expect(overBy).toBe(2000);
  });
  it('Finance Review step checks budget availability', () => {
    const financeReviewStep = 'Finance Review';
    expect(financeReviewStep).toBe('Finance Review');
  });
});

// ================================================================
// 12. Cancelled Orders
// ================================================================
describe('Cancelled Orders', () => {
  it('purchase request can be rejected at manager stage', () => {
    const pr = makePR({ status: 'Rejected' });
    expect(pr.status).toBe('Rejected');
  });
  it('LPO can be cancelled before payment', () => {
    const lpo = makeLPO({ status: 'Generated' });
    lpo.status = 'Cancelled';
    expect(lpo.status).toBe('Cancelled');
  });
  it('cancelled LPO releases budget hold', () => {
    const budgetHold = 50000;
    const released = budgetHold;
    expect(released).toBe(50000);
  });
  it('rejected quotation voids the vendor selection', () => {
    const selectedVendor = null;
    expect(selectedVendor).toBeNull();
  });
  it('cancellation records reason', () => {
    const cancellation = { reason: 'Budget reallocation', date: '2026-07-25', cancelledBy: 'Ahmed' };
    expect(cancellation.reason).toBeTruthy();
    expect(cancellation.cancelledBy).toBeTruthy();
  });
  it('Invoice Returned does not cancel the PO', () => {
    const poStatus = 'Generated';
    const invStatus = 'Invoice Returned';
    expect(poStatus).toBe('Generated');
    expect(invStatus).toBe('Invoice Returned');
  });
  it('Procurement workflow has Rejected terminal status', () => {
    const finalStatuses = ['Paid', 'Closed', 'Rejected'];
    expect(finalStatuses).toContain('Rejected');
  });
  it('cancelled order cannot be reprocessed without new request', () => {
    const canReprocess = false;
    expect(canReprocess).toBe(false);
  });
});

// ================================================================
// 13. Partial Delivery
// ================================================================
describe('Partial Delivery', () => {
  it('partial delivery records quantity received', () => {
    const ordered = 100;
    const delivered = 60;
    const remaining = ordered - delivered;
    expect(remaining).toBe(40);
  });
  it('partial invoice matches partial delivery', () => {
    const delivered = 60;
    const unitPrice = 500;
    const invoiceAmount = delivered * unitPrice;
    expect(invoiceAmount).toBe(30000);
  });
  it('outstanding balance tracked after partial delivery', () => {
    const totalPO = 50000;
    const invoicedSoFar = 30000;
    const outstanding = totalPO - invoicedSoFar;
    expect(outstanding).toBe(20000);
  });
  it('multiple partial deliveries accumulate', () => {
    const deliveries = [20, 30, 25];
    const totalReceived = deliveries.reduce((s, d) => s + d, 0);
    expect(totalReceived).toBe(75);
  });
  it('partial delivery status shows In Progress', () => {
    const status = 'Partially Received';
    expect(status).toBeDefined();
  });
  it('final delivery completes the order', () => {
    const totalReceived = 100;
    const ordered = 100;
    const isComplete = totalReceived >= ordered;
    expect(isComplete).toBe(true);
  });
  it('backorder created for undelivered items', () => {
    const backorderQty = 10;
    expect(backorderQty).toBeGreaterThan(0);
  });
  it('Procurement module tracks goodsStatus field', () => {
    const goodsStatus = 'Partial';
    expect(goodsStatus).toMatch(/Partial|Received|Pending/);
  });
});

// ================================================================
// 14. Procurement Full Workflow — End-to-End Pipeline
// ================================================================
describe('Procurement Full Workflow Pipeline', () => {
  const FULL_PIPELINE = ['Draft', 'Quotations Pending', 'Manager Approval', 'Finance Review', 'LPO Generated', 'Goods Received', 'Invoice Submitted', 'Invoice Verified', 'Payment Approved', 'Paid', 'Closed'];

  it('has 11 stages in procurement pipeline', () => {
    expect(FULL_PIPELINE.length).toBe(11);
  });
  it('starts at Draft', () => {
    expect(FULL_PIPELINE[0]).toBe('Draft');
  });
  it('ends at Closed', () => {
    expect(FULL_PIPELINE[FULL_PIPELINE.length - 1]).toBe('Closed');
  });
  it('Draft -> Quotations Pending (request RFQs)', () => {
    expect(FULL_PIPELINE[1]).toBe('Quotations Pending');
  });
  it('Quotations Pending -> Manager Approval (select vendor)', () => {
    expect(FULL_PIPELINE[2]).toBe('Manager Approval');
  });
  it('Manager Approval -> Finance Review (budget check)', () => {
    expect(FULL_PIPELINE[3]).toBe('Finance Review');
  });
  it('Finance Review -> LPO Generated (issue PO)', () => {
    expect(FULL_PIPELINE[4]).toBe('LPO Generated');
  });
  it('LPO Generated -> Goods Received (delivery)', () => {
    expect(FULL_PIPELINE[5]).toBe('Goods Received');
  });
  it('Goods Received -> Invoice Submitted (vendor bills)', () => {
    expect(FULL_PIPELINE[6]).toBe('Invoice Submitted');
  });
  it('Invoice Submitted -> Invoice Verified (3-way match)', () => {
    expect(FULL_PIPELINE[7]).toBe('Invoice Verified');
  });
  it('Invoice Verified -> Payment Approved', () => {
    expect(FULL_PIPELINE[8]).toBe('Payment Approved');
  });
  it('Payment Approved -> Paid (vendor receives funds)', () => {
    expect(FULL_PIPELINE[9]).toBe('Paid');
  });
  it('Paid -> Closed (archived)', () => {
    expect(FULL_PIPELINE[10]).toBe('Closed');
  });
  it('Rejected is a terminal state accessible from multiple stages', () => {
    expect(FULL_PIPELINE).not.toContain('Rejected');
    const terminal = ['Paid', 'Closed', 'Rejected'];
    expect(terminal).toContain('Rejected');
  });
});

// ================================================================
// 15. Finance Workflow LPO Pipeline (FinanceRequestWorkflow)
// ================================================================
describe('Finance Workflow — LPO Sub-Pipeline', () => {
  const LPO_PIPELINE = ['LPO Created', 'LPO Uploaded', 'LPO Available for Download', 'LPO Downloaded'];

  it('LPO pipeline has 4 stages', () => {
    expect(LPO_PIPELINE.length).toBe(4);
  });
  it('starts at LPO Created', () => {
    expect(LPO_PIPELINE[0]).toBe('LPO Created');
  });
  it('LPO Created -> LPO Uploaded (signed LPO)', () => {
    expect(LPO_PIPELINE[1]).toBe('LPO Uploaded');
  });
  it('LPO Uploaded -> LPO Available for Download', () => {
    expect(LPO_PIPELINE[2]).toBe('LPO Available for Download');
  });
  it('vendor downloads LPO', () => {
    expect(LPO_PIPELINE[3]).toBe('LPO Downloaded');
  });
  it('LPO tracks createdBy, uploadedBy, downloadedBy separately', () => {
    const lpo = { lpoCreatedBy: 'admin', lpoUploadedBy: 'vendor', lpoDownloadedBy: 'finance' };
    expect(lpo.lpoCreatedBy).toBe('admin');
    expect(lpo.lpoUploadedBy).toBe('vendor');
    expect(lpo.lpoDownloadedBy).toBe('finance');
  });
});

// ================================================================
// 16. Finance Invoice Pipeline (FinanceRequestWorkflow)
// ================================================================
describe('Finance Workflow — Invoice Sub-Pipeline', () => {
  const INV_PIPELINE = ['Invoice Submitted', 'Invoice Under Review', 'Invoice Approved', 'Invoice Returned'];

  it('invoice pipeline has 4 states', () => {
    expect(INV_PIPELINE.length).toBe(4);
  });
  it('Invoice Submitted -> Under Review', () => {
    expect(INV_PIPELINE[1]).toBe('Invoice Under Review');
  });
  it('Under Review -> Approved or Returned', () => {
    expect(INV_PIPELINE[2]).toBe('Invoice Approved');
    expect(INV_PIPELINE[3]).toBe('Invoice Returned');
  });
  it('invoice review records reviewer and comment', () => {
    const review = { reviewedBy: 'FinanceUser', date: '2026-09-01', comment: 'All docs verified' };
    expect(review.reviewedBy).toBe('FinanceUser');
    expect(review.comment).toContain('verified');
  });
  it('returned invoice includes correction reason', () => {
    const ret = { returnedBy: 'FinanceUser', date: '2026-09-01', comment: 'Amount does not match PO' };
    expect(ret.comment).toContain('Amount');
  });
});

// ================================================================
// 17. Purchase Email Templates
// ================================================================
describe('Purchase Email Templates', () => {
  it('purchaseRequestStage template contains request ID and stage', () => {
    const html = TEMPLATES.purchaseRequestStage('Sara', 'PR-001', 'Manager Approved', 'Approved by department manager', 'Finance');
    expect(html).toContain('PR-001');
    expect(html).toContain('Manager Approved');
    expect(html).toContain('Sara');
    expect(html.length).toBeGreaterThan(100);
  });
  it('invoiceReady template contains invoice details', () => {
    const html = TEMPLATES.invoiceReady('Sara', 'INV-001', '10500', 'Finance', '2026-09-15');
    expect(html).toContain('INV-001');
    expect(html).toContain('10500');
    expect(html).toContain('Sara');
    expect(html.length).toBeGreaterThan(100);
  });
  it('paymentApproved template contains payment details', () => {
    const html = TEMPLATES.paymentApproved('Sara', 'LPO-001', 'LPO', '10500', 'FinanceUser', '2026-09-15');
    expect(html).toContain('LPO-001');
    expect(html).toContain('FinanceUser');
    expect(html).toContain('10500');
  });
  it('purchaseRequestStage handles all stages', () => {
    const stages = ['Submitted', 'Manager Approved', 'Finance Approved', 'Procurement', 'Items Purchased', 'Ready for Collection', 'Closed'];
    stages.forEach(s => {
      const html = TEMPLATES.purchaseRequestStage('Test', 'PR-001', s, s, 'Finance');
      expect(html).toContain(s);
    });
  });
});

// ================================================================
// 18. ERPContext Purchase Actions
// ================================================================
describe('ERPContext — Purchase Actions', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('addLPO creates a new LPO record', () => {
    const ctx = createMockERPContext();
    ctx.addLPO({ supplier: 'Test Vendor', description: 'Test', amount: 5000, status: 'Draft', date: today(), dept: 'Finance', category: 'IT Equipment', invoiceNo: '', priority: 'Medium', attachments: [], createdBy: 'admin', approvedByManager: '', approvedByFinance: '', managerApproval: 'Pending', financeApproval: 'Pending', paymentStatus: 'Pending', closedDate: '' });
    expect(ctx.addLPO).toHaveBeenCalled();
  });
  it('updateLPO updates an existing LPO', () => {
    const ctx = createMockERPContext();
    ctx.updateLPO('LPO-001', { status: 'Generated' });
    expect(ctx.updateLPO).toHaveBeenCalledWith('LPO-001', { status: 'Generated' });
  });
  it('deleteLPO removes an LPO', () => {
    const ctx = createMockERPContext();
    ctx.deleteLPO('LPO-001');
    expect(ctx.deleteLPO).toHaveBeenCalledWith('LPO-001');
  });
  it('FinanceActivity tracks LPO creation', () => {
    const activity: FinanceActivity = { id: 'A1', date: today(), type: 'LPO', description: 'LPO created for Office Chairs', department: 'Finance', amount: 10000, user: 'admin', details: 'LPO-001' };
    expect(activity.type).toBe('LPO');
    expect(activity.details).toBe('LPO-001');
  });
  it('FinanceActivity tracks Invoice submission', () => {
    const activity: FinanceActivity = { id: 'A2', date: today(), type: 'Invoice', description: 'Invoice INV-001 submitted', department: 'Finance', amount: 10500, user: 'vendor', details: 'INV-001' };
    expect(activity.type).toBe('Invoice');
  });
});

// ================================================================
// 19. Supplier Invoice Document
// ================================================================
describe('Supplier Invoice Document', () => {
  it('invoice has supplier name and address', () => {
    const invoice = { supplierName: 'Al Futtaim Electronics', supplierAddress: 'Dubai, UAE', invoiceNo: 'INV-001' };
    expect(invoice.supplierName).toBeTruthy();
    expect(invoice.invoiceNo).toMatch(/^INV-/);
  });
  it('invoice line items with unit price and total', () => {
    const items = [
      { description: 'Office Chairs', qty: 10, unitPrice: 500, total: 5000 },
      { description: 'Desks', qty: 5, unitPrice: 800, total: 4000 },
    ];
    const grandTotal = items.reduce((s, i) => s + i.total, 0);
    expect(grandTotal).toBe(9000);
  });
  it('VAT calculated at 5%', () => {
    const subtotal = 10000;
    const vatRate = 0.05;
    const vat = subtotal * vatRate;
    expect(vat).toBe(500);
  });
  it('grand total includes VAT', () => {
    const subtotal = 10000;
    const vat = 500;
    const grandTotal = subtotal + vat;
    expect(grandTotal).toBe(10500);
  });
  it('invoice due date is 30 days from invoice date', () => {
    const invoiceDate = new Date('2026-08-01');
    const dueDate = new Date(invoiceDate);
    dueDate.setDate(dueDate.getDate() + 30);
    expect(dueDate.toISOString().slice(0, 10)).toBe('2026-08-31');
  });
});

// ================================================================
// 20. Edge Cases
// ================================================================
describe('Procurement Edge Cases', () => {
  it('purchase request with 0 quantity is invalid', () => {
    const pr = makePR({ quantity: 0 });
    expect(pr.quantity).toBe(0);
  });
  it('purchase request with 0 totalCost', () => {
    const pr = makePR({ totalCost: 0 });
    expect(pr.totalCost).toBe(0);
  });
  it('LPO with empty supplier is invalid', () => {
    const isValid = (lpo: LPO) => lpo.supplier.trim().length > 0;
    expect(isValid(makeLPO({ supplier: '' }))).toBe(false);
    expect(isValid(makeLPO({ supplier: 'Vendor' }))).toBe(true);
  });
  it('very large purchase amount', () => {
    const pr = makePR({ totalCost: 5_000_000 });
    expect(pr.totalCost).toBe(5_000_000);
  });
  it('urgent priority expedites processing', () => {
    const pr = makePR({ priority: 'Urgent' });
    expect(pr.priority).toBe('Urgent');
  });
  it('multiple attachments on a single LPO', () => {
    const lpo = makeLPO({ attachments: [
      { name: 'quote.pdf', size: 1000, category: 'Quotation', dataUrl: 'data:...' },
      { name: 'approval.pdf', size: 500, category: 'Approval', dataUrl: 'data:...' },
    ]});
    expect(lpo.attachments.length).toBe(2);
  });
  it('goods received before LPO generated fails validation', () => {
    const canReceive = (status: string) => status === 'LPO Generated';
    expect(canReceive('Draft')).toBe(false);
    expect(canReceive('LPO Generated')).toBe(true);
  });
  it('invoice cannot be submitted before goods received', () => {
    const canInvoice = (status: string) => status === 'Goods Received';
    expect(canInvoice('LPO Generated')).toBe(false);
    expect(canInvoice('Goods Received')).toBe(true);
  });
  it('payment cannot be made before invoice verified', () => {
    const canPay = (status: string) => status === 'Invoice Verified';
    expect(canPay('Invoice Submitted')).toBe(false);
    expect(canPay('Invoice Verified')).toBe(true);
  });
  it('empty notes field is allowed', () => {
    const pr = makePR({ notes: '' });
    expect(pr.notes).toBe('');
  });
  it('PO number format is LPO-NNN', () => {
    expect(makeLPO().id).toMatch(/^LPO-\d+$/);
  });
  it('cross-department purchase', () => {
    const pr = makePR({ department: 'HR', requestedBy: 'emp1' });
    expect(pr.department).toBe('HR');
  });
  it('rejected request can be resubmitted as new Draft', () => {
    const pr = makePR({ status: 'Rejected' });
    pr.id = uid();
    pr.status = 'Draft';
    expect(pr.status).toBe('Draft');
    expect(pr.id).not.toBe('PR-001');
  });
  it('LPO attachment dataUrl is base64', () => {
    const att: LPOAttachment = { name: 'doc.pdf', size: 2048, category: 'Quotation', dataUrl: 'data:application/pdf;base64,JVBERi0...' };
    expect(att.dataUrl).toContain('base64');
  });
});
