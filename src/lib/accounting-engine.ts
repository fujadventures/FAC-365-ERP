import { round2 } from '@/lib/accounting';
import type { JournalLine } from '@/types';

/**
 * Accounting engine for automatic voucher journals.
 *
 * The engine is pure: the UI supplies the selected ledgers and amounts, and it
 * returns a balanced double-entry journal. Every voucher type maps to one
 * deterministic Dr/Cr pattern, so receipts, payments, invoices and contra
 * entries always reach the same ledgers the trial balance and statements read.
 */

export type AutoVoucherKind = 'receipts' | 'payments' | 'purchase-invoice' | 'sales-invoice' | 'contra';

export interface LedgerRef {
  id: string;
  code: string;
  name: string;
}

export interface AutoVoucherInput {
  kind: AutoVoucherKind;
  description: string;
  /** Net amount excluding VAT. */
  amount: number;
  /** VAT percentage, only used by invoices. */
  vatRate?: number;
  /** Cash / bank / receivable ledger. */
  money?: LedgerRef | null;
  /** Expense / revenue / customer ledger. */
  counter?: LedgerRef | null;
  /** Supplier payable ledger (purchase invoice only). */
  payable?: LedgerRef | null;
  /** VAT input / output ledger. */
  vat?: LedgerRef | null;
}

export interface AutoVoucherJournal {
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  balanced: boolean;
  errors: string[];
}

const line = (ledger: LedgerRef, debit: number, credit: number, description: string): JournalLine => ({
  accountId: ledger.id,
  accountCode: ledger.code,
  accountName: ledger.name,
  debit: round2(debit),
  credit: round2(credit),
  description,
});

/** Build the balanced journal for a voucher. */
export function buildVoucherJournal(input: AutoVoucherInput): AutoVoucherJournal {
  const errors: string[] = [];
  const net = round2(Math.max(0, Number(input.amount) || 0));
  const rate = Math.max(0, Number(input.vatRate) || 0);
  const vat = input.kind === 'purchase-invoice' || input.kind === 'sales-invoice'
    ? round2(net * rate / 100)
    : 0;
  const total = round2(net + vat);
  const text = input.description || '';

  if (net <= 0) errors.push('Enter a positive amount.');

  const need = (ledger: LedgerRef | null | undefined, label: string) => {
    if (!ledger) errors.push(`${label} is required.`);
    return ledger;
  };

  let lines: JournalLine[] = [];
  if (input.kind === 'receipts') {
    const money = need(input.money, 'Cash / bank ledger');
    const counter = need(input.counter, 'Credit ledger');
    if (money && counter) lines = [line(money, net, 0, text), line(counter, 0, net, text)];
  } else if (input.kind === 'payments') {
    const money = need(input.money, 'Cash / bank ledger');
    const counter = need(input.counter, 'Debit ledger');
    if (money && counter) lines = [line(counter, net, 0, text), line(money, 0, net, text)];
  } else if (input.kind === 'purchase-invoice') {
    const counter = need(input.counter, 'Expense / inventory ledger');
    const payable = need(input.payable, 'Supplier payable ledger');
    if (vat > 0 && !input.vat) errors.push('VAT input ledger is required when VAT is charged.');
    if (counter && payable) {
      lines = [line(counter, net, 0, text)];
      if (vat > 0 && input.vat) lines.push(line(input.vat, vat, 0, text));
      lines.push(line(payable, 0, total, text));
    }
  } else if (input.kind === 'sales-invoice') {
    const money = need(input.money, 'Receivable ledger');
    const counter = need(input.counter, 'Revenue ledger');
    if (vat > 0 && !input.vat) errors.push('VAT output ledger is required when VAT is charged.');
    if (money && counter) {
      lines = [line(money, total, 0, text), line(counter, 0, net, text)];
      if (vat > 0 && input.vat) lines.push(line(input.vat, 0, vat, text));
    }
  } else if (input.kind === 'contra') {
    const money = need(input.money, 'From ledger');
    const counter = need(input.counter, 'To ledger');
    if (money && counter && money.id === counter.id) errors.push('Choose two different ledgers for a contra entry.');
    if (money && counter && money.id !== counter.id) {
      lines = [line(counter, net, 0, text), line(money, 0, net, text)];
    }
  }

  lines = lines.filter(item => item.debit > 0 || item.credit > 0);
  const totalDebit = round2(lines.reduce((sum, item) => sum + item.debit, 0));
  const totalCredit = round2(lines.reduce((sum, item) => sum + item.credit, 0));
  const balanced = lines.length >= 2 && totalDebit === totalCredit;
  if (!balanced && !errors.length) errors.push('The journal is not balanced.');

  return { lines, totalDebit, totalCredit, balanced, errors };
}
