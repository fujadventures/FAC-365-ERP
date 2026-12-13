import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate} from '@/lib/finance-access';
import { getDb } from '@/lib/db';
import {
  rows, num, str, postingLedgers, type BankAccountRow, type JournalEntryRow,
} from '@/lib/finance-store';

interface CashFlowLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  amount: number; // positive = inflow
}

interface CashFlowStatement {
  periodStart: string;
  periodEnd: string;
  currency: string;
  operating: CashFlowLine[];
  investing: CashFlowLine[];
  financing: CashFlowLine[];
  netOperating: number;
  netInvesting: number;
  netFinancing: number;
  netChange: number;
  openingCash: number;
  closingCash: number;
  balanced: boolean;
}

/**
 * Classify a non-cash account into an activity bucket by its code prefix.
 *  1xxx assets (except cash) → Investing
 *  2xxx liabilities          → Financing (borrowings) unless current operating (2100/2210)
 *  3xxx equity               → Financing
 *  4xxx/5xxx                 → Operating
 */
function bucketFor(code: string): 'operating' | 'investing' | 'financing' {
  const c = parseInt(code, 10);
  if (Number.isNaN(c)) return 'operating';
  if (c >= 4000) return 'operating';
  if (c >= 3000) return 'financing';
  if (c >= 2000) return (c === 2000 || c === 2100) ? 'operating' : 'financing';
  // 1xxx assets
  return 'investing';
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const { searchParams } = new URL(req.url);
  const periodStart = searchParams.get('from') || `${new Date().getFullYear()}-01-01`;
  const periodEnd = searchParams.get('to') || new Date().toISOString().slice(0, 10);

  const accounts = postingLedgers(db);
  const acctById = new Map(accounts.map(a => [str(a.id), a]));
  const linkedBankRefs = new Set(rows<BankAccountRow>(db, 'bank_accounts').map(bank => str(bank.glAccountId)).filter(Boolean));
  const cashAccountIds = new Set(
    accounts
      .filter(a => a.type === 'Asset' && (str(a.code) === '1000' || str(a.name).toLowerCase().includes('cash') ||
        linkedBankRefs.has(str(a.id)) || linkedBankRefs.has(str(a.code))))
      .map(a => str(a.id)),
  );

  const entries = rows<JournalEntryRow>(db, 'journal_entries')
    .filter(e => str(e.status) === 'Posted');

  // Opening cash = all postings before the period start on cash accounts.
  let openingCash = accounts.reduce((total, account) => total + (cashAccountIds.has(account.id) ? num(account.openingBalance) : 0), 0);
  const inPeriod = new Map<string, { debit: number; credit: number }>();
  for (const e of entries) {
    let parsed: { accountId: string; debit: number; credit: number }[] = [];
    try { parsed = JSON.parse(str(e.lines)); } catch { continue; }
    if (!Array.isArray(parsed) || !parsed.some(line => cashAccountIds.has(line.accountId))) continue;
    const date = str(e.date);
    for (const l of parsed) {
      if (date < periodStart) {
        if (cashAccountIds.has(l.accountId)) openingCash += num(l.debit) - num(l.credit);
        continue;
      }
      if (date > periodEnd) continue;
      const cur = inPeriod.get(l.accountId) || { debit: 0, credit: 0 };
      cur.debit += num(l.debit);
      cur.credit += num(l.credit);
      inPeriod.set(l.accountId, cur);
    }
  }

  const buckets: Record<'operating' | 'investing' | 'financing', CashFlowLine[]> = {
    operating: [], investing: [], financing: [],
  };

  for (const [acctId, mv] of inPeriod) {
    if (cashAccountIds.has(acctId)) continue;
    const acct = acctById.get(acctId);
    if (!acct) continue;
    // Effect on cash = credit - debit on this non-cash account (money in when a
    // liability/asset is credited, money out when an asset/expense is debited).
    const amount = Math.round((mv.credit - mv.debit) * 100) / 100;
    if (amount === 0) continue;
    buckets[bucketFor(str(acct.code))].push({
      accountId: acctId,
      accountCode: str(acct.code),
      accountName: str(acct.name),
      amount,
    });
  }

  const sum = (l: CashFlowLine[]) => Math.round(l.reduce((s, x) => s + x.amount, 0) * 100) / 100;
  const netOperating = sum(buckets.operating);
  const netInvesting = sum(buckets.investing);
  const netFinancing = sum(buckets.financing);
  const netChange = Math.round((netOperating + netInvesting + netFinancing) * 100) / 100;

  let closingCash = openingCash;
  for (const id of cashAccountIds) {
    const mv = inPeriod.get(id);
    if (mv) closingCash += mv.debit - mv.credit;
  }
  closingCash = Math.round(closingCash * 100) / 100;

  const statement: CashFlowStatement = {
    periodStart, periodEnd, currency: 'AED',
    operating: buckets.operating.sort((a, b) => a.accountCode.localeCompare(b.accountCode)),
    investing: buckets.investing.sort((a, b) => a.accountCode.localeCompare(b.accountCode)),
    financing: buckets.financing.sort((a, b) => a.accountCode.localeCompare(b.accountCode)),
    netOperating, netInvesting, netFinancing, netChange,
    openingCash: Math.round(openingCash * 100) / 100,
    closingCash,
    balanced: Math.round((openingCash + netChange - closingCash) * 100) / 100 === 0,
  };

  return NextResponse.json(statement);
}
