import { describe, it, expect } from 'vitest';
import { buildVoucherJournal } from '@/lib/accounting-engine';

const cash = { id: 'l-cash', code: '1000', name: 'Cash' };
const bank = { id: 'l-bank', code: '1010', name: 'Bank' };
const ar = { id: 'l-ar', code: '1100', name: 'Accounts Receivable' };
const ap = { id: 'l-ap', code: '2000', name: 'Accounts Payable' };
const revenue = { id: 'l-sales', code: '4000', name: 'Sales Revenue' };
const expense = { id: 'l-expense', code: '5100', name: 'Office Supplies' };
const vatInput = { id: 'l-vat-in', code: '1310', name: 'VAT Input' };
const vatOutput = { id: 'l-vat-out', code: '2210', name: 'VAT Output' };

describe('accounting engine — automatic voucher journals', () => {
  it('posts a receipt as Dr cash / Cr receivable', () => {
    const journal = buildVoucherJournal({
      kind: 'receipts', description: 'Customer receipt', amount: 1000,
      money: cash, counter: ar,
    });
    expect(journal.balanced).toBe(true);
    expect(journal.errors).toEqual([]);
    expect(journal.lines.map(line => [line.accountId, line.debit, line.credit])).toEqual([
      ['l-cash', 1000, 0],
      ['l-ar', 0, 1000],
    ]);
  });

  it('posts a payment as Dr expense / Cr bank', () => {
    const journal = buildVoucherJournal({
      kind: 'payments', description: 'Supplier payment', amount: 250,
      money: bank, counter: expense,
    });
    expect(journal.balanced).toBe(true);
    expect(journal.lines.map(line => [line.accountId, line.debit, line.credit])).toEqual([
      ['l-expense', 250, 0],
      ['l-bank', 0, 250],
    ]);
  });

  it('posts a purchase invoice with VAT input and a supplier payable', () => {
    const journal = buildVoucherJournal({
      kind: 'purchase-invoice', description: 'Office supplies', amount: 7400, vatRate: 5,
      counter: expense, payable: ap, vat: vatInput,
    });
    expect(journal.balanced).toBe(true);
    expect(journal.totalDebit).toBe(7770);
    expect(journal.totalCredit).toBe(7770);
    expect(journal.lines.map(line => [line.accountId, line.debit, line.credit])).toEqual([
      ['l-expense', 7400, 0],
      ['l-vat-in', 370, 0],
      ['l-ap', 0, 7770],
    ]);
  });

  it('posts a sales invoice with VAT output against the receivable', () => {
    const journal = buildVoucherJournal({
      kind: 'sales-invoice', description: 'Adventure trip', amount: 1000, vatRate: 5,
      money: ar, counter: revenue, vat: vatOutput,
    });
    expect(journal.balanced).toBe(true);
    expect(journal.lines.map(line => [line.accountId, line.debit, line.credit])).toEqual([
      ['l-ar', 1050, 0],
      ['l-sales', 0, 1000],
      ['l-vat-out', 0, 50],
    ]);
  });

  it('posts a contra entry between two cash ledgers', () => {
    const journal = buildVoucherJournal({
      kind: 'contra', description: 'Cash to bank', amount: 500,
      money: cash, counter: bank,
    });
    expect(journal.balanced).toBe(true);
    expect(journal.lines.map(line => [line.accountId, line.debit, line.credit])).toEqual([
      ['l-bank', 500, 0],
      ['l-cash', 0, 500],
    ]);
  });

  it('rejects a positive amount without any ledger selected', () => {
    const journal = buildVoucherJournal({ kind: 'receipts', description: 'x', amount: 100 });
    expect(journal.balanced).toBe(false);
    expect(journal.errors.length).toBeGreaterThan(0);
  });

  it('requires a VAT ledger when an invoice charges VAT', () => {
    const journal = buildVoucherJournal({
      kind: 'purchase-invoice', description: 'x', amount: 100, vatRate: 5,
      counter: expense, payable: ap,
    });
    expect(journal.errors).toContain('VAT input ledger is required when VAT is charged.');
  });

  it('rejects a contra entry that uses the same ledger twice', () => {
    const journal = buildVoucherJournal({
      kind: 'contra', description: 'x', amount: 10, money: cash, counter: cash,
    });
    expect(journal.errors).toContain('Choose two different ledgers for a contra entry.');
    expect(journal.balanced).toBe(false);
  });

  it('rejects zero amounts', () => {
    const journal = buildVoucherJournal({
      kind: 'receipts', description: 'x', amount: 0, money: cash, counter: ar,
    });
    expect(journal.errors).toContain('Enter a positive amount.');
    expect(journal.balanced).toBe(false);
  });
});
