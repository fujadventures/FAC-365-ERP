import { NextRequest, NextResponse } from 'next/server';
import {authenticateFinance as authenticate,authenticateFinanceCsrf as authenticateCsrf} from '@/lib/finance-access';
import { closeChecklist, isMonth, monthDays, monthName, monthToClose, periodOf, type CloseEvidence } from '@/lib/finance-close';
import { accountList } from '@/lib/asset-server';
import { writeAudit } from '@/lib/audit-store';
import { dubaiDate } from '@/lib/department-kpis';
import { financeVATTransactions } from '@/lib/finance-vat-source';
import { makeRepeatingDrafts } from '@/lib/repeating-journals';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { getDb, upsert, saveDb } from '@/lib/db';
import {
  rows, num, str, newId, nowIso, findAccountByCode, postingLedgers, postJournalEntry, GL_DEFAULTS,
  type SqlJsDatabase, type FiscalPeriodRow, type JournalEntryRow,
} from '@/lib/finance-store';

/** VAT entries of the period that still need a look. A database without the VAT registers has none. */
function vatToReview(db: SqlJsDatabase, from: string, to: string): number {
  try { return financeVATTransactions(db).filter(entry => entry.date >= from && entry.date <= to && entry.reviewRequired).length; } catch { return 0; }
}

function closeEvidence(db: SqlJsDatabase, period: Pick<FiscalPeriodRow, 'startDate' | 'endDate'>): CloseEvidence {
  const count = (sql: string, dates: string[]) => Number(db.exec(sql, dates)[0].values[0][0]);
  const dates = [period.startDate, period.endDate];
  return {
    bank: count("SELECT COUNT(*) FROM statement_lines WHERE date <= ? AND COALESCE(reconciled, 0) = 0", [period.endDate]),
    supplierInvoices: count("SELECT COUNT(*) FROM supplier_invoices WHERE date <= ? AND status IN ('Submitted', 'Approved', 'Partial', 'Overdue')", [period.endDate]),
    customerInvoices: count("SELECT COUNT(*) FROM customer_invoices WHERE date <= ? AND status IN ('Sent', 'Partial', 'Overdue')", [period.endDate]),
    depreciationDrafts: count("SELECT COUNT(*) FROM depreciation_runs WHERE periodEnd BETWEEN ? AND ? AND status = 'Draft'", dates),
    depreciationPosted: count("SELECT COUNT(*) FROM depreciation_runs WHERE periodEnd BETWEEN ? AND ? AND status = 'Posted'", dates),
    journalDrafts: count("SELECT COUNT(*) FROM journal_entries WHERE date BETWEEN ? AND ? AND status = 'Draft'", dates),
    repeatingDrafts: count("SELECT COUNT(*) FROM journal_entries WHERE date BETWEEN ? AND ? AND status = 'Draft' AND id LIKE 'JE-REP-%'", dates),
    vat: vatToReview(db, period.startDate, period.endDate),
  };
}

function closeBlocker(evidence: CloseEvidence) {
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
  if (req.nextUrl.searchParams.get('view') === 'close') {
    // The month-end panel: the month to close, even when nobody has started its period yet.
    const names = new Map((await accountList()).map(user => [user.username, user.name]));
    const named = (user: unknown) => names.get(str(user)) || str(user);
    const today = dubaiDate(), days = monthToClose(today, list), period = periodOf(list, days.month);
    const locked = list.filter(item => item.status === 'Closed').sort((a, b) => str(b.endDate).localeCompare(str(a.endDate)))[0];
    return NextResponse.json({
      ...days, today, periodId: period?.id || '', status: period?.status || '', closedAt: period?.closedAt || '', canClose: canProcessPurchase(auth.user),
      checklist: checks.filter(check => check.periodId === period?.id).map(check => ({ ...check, checkedBy: named(check.checkedBy) })),
      evidence: closeEvidence(db, { startDate: days.first, endDate: days.last }),
      locked: locked ? { name: locked.name, closedAt: locked.closedAt, closedBy: named(locked.closedBy) } : null,
    });
  }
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
 *   { action: 'check',  periodId | month, task, checked }   a month that has no period yet starts with its first tick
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
    const audit = (what: string, period: { name: string }, details = '') => writeAudit({ action: `Fiscal Period ${what}`, actor: auth.username, module: 'Accounting', target: str(period.name), details });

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
      await audit('Created', period, `${startDate} to ${endDate}`);
      return NextResponse.json({ success: true, period }, { status: 201 });
    }

    if (action === 'check' && !body.periodId && !isMonth(body.month)) return NextResponse.json({ error: 'Choose a valid month.' }, { status: 400 });
    const wanted = action === 'check' && !body.periodId ? String(body.month) : '';
    const periods = rows<FiscalPeriodRow>(db, 'fiscal_periods');
    let period = wanted ? periodOf(periods, wanted) : periods.find(p => str(p.id) === String(body.periodId || ''));
    if (wanted && !period && closeChecklist.some(item => item.id === body.task) && typeof body.checked === 'boolean') {
      const { first, last } = monthDays(wanted);
      period = { id: newId('FP'), name: monthName(wanted), periodType: 'Month', startDate: first, endDate: last, status: 'Open', closedAt: '', closedBy: '', journalEntryId: '', createdAt: nowIso() };
      if (!upsert(db, 'fiscal_periods', { ...period })) return NextResponse.json({ error: 'Could not start the month.' }, { status: 500 });
    }
    const periodId = str(period?.id);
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
      await audit(body.checked ? 'Checked' : 'Check Removed', period, task.label);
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
      await audit('Reopened', period);
      return NextResponse.json({ success: true, status: 'Open' });
    }

    if (action === 'close') {
      if (str(period.status) !== 'Open') {
        return NextResponse.json({ error: 'Only Open periods can be closed' }, { status: 409 });
      }

      const confirmed = rows<{ periodId: string; task: string }>(db, 'finance_close_checklist')
        .filter(check => check.periodId === periodId);
      if (closeChecklist.some(task => !confirmed.some(check => check.task === task.id))) {
        return NextResponse.json({ error: 'Complete all the month-end checks before closing.' }, { status: 409 });
      }
      // A repeating journal whose day has not come yet would miss a closed month: its draft is made now.
      if (makeRepeatingDrafts(db, str(period.endDate))) saveDb();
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
        await audit('Closed', period);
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
        await audit('Closed', period);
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
      await audit('Closed', period, `Closing journal ${jeId}`);
      return NextResponse.json({ success: true, status: 'Closed', journalEntryId: jeId, netProfit });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}
