import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { closeChecklist } from '@/lib/finance-close';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, nowIso, findAccountByCode, postingLedgers, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type FiscalPeriodRow, type JournalEntryRow,
} from '@/lib/finance-store';

function closeEvidence(db: SqlJsDatabase, period: FiscalPeriodRow) {
  const count = (sql: string, dates: string[]) => Number(db.exec(sql, dates)[0].values[0][0]);
  const dates = [period.startDate, period.endDate];
  return {
    bank: count("SELECT COUNT(*) FROM statement_lines WHERE date <= ? AND COALESCE(reconciled, 0) = 0", [period.endDate]),
    supplierInvoices: count("SELECT COUNT(*) FROM supplier_invoices WHERE date <= ? AND status IN ('Submitted', 'Approved', 'Partial', 'Overdue')", [period.endDate]),
    customerInvoices: count("SELECT COUNT(*) FROM customer_invoices WHERE date <= ? AND status IN ('Sent', 'Partial', 'Overdue')", [period.endDate]),
    depreciationDrafts: count("SELECT COUNT(*) FROM depreciation_runs WHERE periodEnd BETWEEN ? AND ? AND status = 'Draft'", dates),
    depreciationPosted: count("SELECT COUNT(*) FROM depreciation_runs WHERE periodEnd BETWEEN ? AND ? AND status = 'Posted'", dates),
    journalDrafts: count("SELECT COUNT(*) FROM journal_entries WHERE date BETWEEN ? AND ? AND status = 'Draft'", dates),
  };
}

function closeBlocker(evidence: ReturnType<typeof closeEvidence>) {
  if (evidence.bank) return 'Reconcile the unmatched bank statement lines through this period end before closing.';
  if (evidence.depreciationDrafts) return 'Resolve the draft depreciation runs dated in this period before closing.';
  if (evidence.journalDrafts) return 'Review the draft journals dated in this period before closing.';
  return '';
}

export async function GET(req: NextRequest) {
  const auth = await authenticate(req);
  if (auth instanceof NextResponse) return auth;

  const db = await getDb();
  const list = rows<FiscalPeriodRow>(db, 'fiscal_periods');
  list.sort((a, b) => str(b.startDate).localeCompare(str(a.startDate)));
  const checks = rows<{ periodId: string; task: string; checkedBy: string; checkedAt: string }>(db, 'finance_close_checklist');
  const canViewEvidence = auth.user.dept === 'Finance' || canProcessPurchase(auth.user);
  return NextResponse.json(list.map(period => ({
    ...period,
    checklist: checks.filter(check => check.periodId === period.id),
    evidence: canViewEvidence && period.status === 'Open' ? closeEvidence(db, period) : undefined,
  })));
}

/**
 * POST — create a period, or close one with a retained-earnings roll-forward.
 *   { action: 'create', name, periodType, startDate, endDate }
 *   { action: 'close',  periodId }
 *   { action: 'reopen', periodId }
 */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canProcessPurchase(auth.user)) return NextResponse.json({ error: 'Only a Finance manager or administrator can manage period close.' }, { status: 403 });

  try {
    const body = await req.json();
    const action = String(body.action || 'create');
    const db = await getDb();

    if (action === 'create') {
      const name = String(body.name || '');
      const startDate = String(body.startDate || '');
      const endDate = String(body.endDate || '');
      if (!name || !startDate || !endDate || endDate < startDate) {
        return NextResponse.json({ error: 'name, startDate and a valid endDate are required' }, { status: 400 });
      }
      const period: FiscalPeriodRow = {
        id: newId('FP'),
        name,
        periodType: String(body.periodType || 'Month'),
        startDate,
        endDate,
        status: 'Open',
        closedAt: '',
        closedBy: '',
        journalEntryId: '',
        createdAt: nowIso(),
      };
      upsert(db, 'fiscal_periods', { ...period });
      saveDb();
      return NextResponse.json({ success: true, period }, { status: 201 });
    }

    const periodId = String(body.periodId || '');
    const period = rows<FiscalPeriodRow>(db, 'fiscal_periods').find(p => str(p.id) === periodId);
    if (!period) return NextResponse.json({ error: 'Period not found' }, { status: 404 });

    if (action === 'check') {
      const task = closeChecklist.find(item => item.id === body.task);
      if (!task || typeof body.checked !== 'boolean') return NextResponse.json({ error: 'Invalid checklist change.' }, { status: 400 });
      if (period.status !== 'Open') return NextResponse.json({ error: 'Only open periods can be reviewed.' }, { status: 409 });
      const id = periodId + ':' + task.id;
      if (body.checked) {
        if (!upsert(db, 'finance_close_checklist', { id, periodId, task: task.id, checkedBy: auth.username, checkedAt: nowIso() })) {
          return NextResponse.json({ error: 'Could not save the checklist.' }, { status: 500 });
        }
      } else db.run('DELETE FROM finance_close_checklist WHERE id = ?', [id]);
      saveDb();
      return NextResponse.json({ success: true });
    }

    if (action === 'reopen') {
      if (str(period.status) !== 'Closed') {
        return NextResponse.json({ error: 'Only Closed periods can be reopened' }, { status: 409 });
      }
      // Reverse the system-generated closing entry so revenue/expense balances
      // are restored and a subsequent close re-posts a fresh roll-forward.
      const closingJe = str(period.journalEntryId);
      if (closingJe) {
        db.run(`UPDATE journal_entries SET status = 'Reversed' WHERE id = ?`, [closingJe]);
      }
      db.run(`UPDATE fiscal_periods SET status = 'Open', closedAt = '', closedBy = '', journalEntryId = '' WHERE id = ?`, [periodId]);
      db.run('DELETE FROM finance_close_checklist WHERE periodId = ?', [periodId]);
      saveDb();
      return NextResponse.json({ success: true, status: 'Open' });
    }

    if (action === 'close') {
      if (str(period.status) !== 'Open') {
        return NextResponse.json({ error: 'Only Open periods can be closed' }, { status: 409 });
      }

      const confirmed = rows<{ periodId: string; task: string }>(db, 'finance_close_checklist')
        .filter(check => check.periodId === periodId);
      if (closeChecklist.some(task => !confirmed.some(check => check.task === task.id))) {
        return NextResponse.json({ error: 'Complete all four month-end checks before closing.' }, { status: 409 });
      }
      const blocker = closeBlocker(closeEvidence(db, period));
      if (blocker) return NextResponse.json({ error: blocker }, { status: 409 });
      const lock = () => db.run(
        "UPDATE fiscal_periods SET status = 'Closed', closedAt = ?, closedBy = ? WHERE id = ?",
        [nowIso(), auth.username, periodId],
      );
      // Month and quarter close lock posting. Only year-end rolls income into retained earnings.
      if (!/year|annual/i.test(period.periodType)) {
        lock();
        saveDb();
        return NextResponse.json({ success: true, status: 'Closed' });
      }

      // Build a retained-earnings roll-forward: Dr every Revenue account for the
      // period's net credit; Cr every Expense account; plug the net profit/loss
      // to retained earnings (or reverse if it is a loss).
      const reAcct = findAccountByCode(db, GL_DEFAULTS.retainedEarnings);
      if (!reAcct) {
        return NextResponse.json(
          { error: `Retained earnings account ${GL_DEFAULTS.retainedEarnings} not found in CoA` },
          { status: 400 });
      }

      const accounts = postingLedgers(db);
      const entries = rows<JournalEntryRow>(db, 'journal_entries')
        .filter(e => str(e.status) === 'Posted')
        // Skip prior closing entries: re-closing after a reopen must see the
        // original revenue/expense movements, not the zeroed roll-forward.
        .filter(e => !str(e.reference).startsWith('CLOSE-'))
        .filter(e => str(e.date) >= str(period.startDate) && str(e.date) <= str(period.endDate));

      // Summarise each account's net movement for the period.
      const movement = new Map<string, { debit: number; credit: number }>();
      for (const e of entries) {
        let parsed: { accountId: string; debit: number; credit: number }[] = [];
        try { parsed = JSON.parse(str(e.lines)); } catch { continue; }
        for (const l of parsed) {
          const cur = movement.get(l.accountId) || { debit: 0, credit: 0 };
          cur.debit += num(l.debit);
          cur.credit += num(l.credit);
          movement.set(l.accountId, cur);
        }
      }

      const jeLines: { accountId: string; debit: number; credit: number; description: string }[] = [];
      let totalRevenue = 0;
      let totalExpense = 0;
      for (const [acctId, mv] of movement) {
        const acct = accounts.find(a => str(a.id) === acctId);
        if (!acct) continue;
        const type = str(acct.type);
        const net = Math.round((mv.credit - mv.debit) * 100) / 100; // credit-positive
        if (type === 'Revenue' && net !== 0) {
          totalRevenue = Math.round((totalRevenue + net) * 100) / 100;
          jeLines.push({ accountId: acctId, debit: Math.max(0, net), credit: Math.max(0, -net), description: `Close revenue ${str(acct.code)}` });
        }
        if (type === 'Expense' && net !== 0) {
          totalExpense = Math.round((totalExpense - net) * 100) / 100; // expense net is debit-positive
          jeLines.push({ accountId: acctId, debit: Math.max(0, net), credit: Math.max(0, -net), description: `Close expense ${str(acct.code)}` });
        }
      }

      if (!jeLines.length) {
        lock(); saveDb();
        return NextResponse.json({ success: true, status: 'Closed', netProfit: 0 });
      }

      const netProfit = Math.round((totalRevenue - totalExpense) * 100) / 100;
      if (netProfit >= 0) {
        jeLines.push({ accountId: str(reAcct.id), debit: 0, credit: netProfit, description: `Net profit to retained earnings` });
      } else {
        jeLines.push({ accountId: str(reAcct.id), debit: -netProfit, credit: 0, description: `Net loss to retained earnings` });
      }

      const jeId = postJournalEntry(db, {
        date: str(period.endDate),
        reference: `CLOSE-${str(period.name)}`,
        description: `Period close: ${str(period.name)}`,
        lines: jeLines,
        createdBy: auth.user.username,
        prefix: 'JE-CLOSE',
      });
      if (!jeId) {
        return NextResponse.json({ error: 'Failed to post closing journal (unbalanced?)' }, { status: 500 });
      }

      db.run(
        `UPDATE fiscal_periods SET status = 'Closed', closedAt = ?, closedBy = ?, journalEntryId = ? WHERE id = ?`,
        [nowIso(), auth.user.username, jeId, periodId],
      );
      saveDb();
      return NextResponse.json({ success: true, status: 'Closed', journalEntryId: jeId, netProfit });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
