import { NextRequest, NextResponse } from 'next/server';
import { authenticateFinance } from '@/lib/finance-access';
import { getDb, queryAll } from '@/lib/db';
import { num, str } from '@/lib/finance-store';
import { readWorkflow } from '@/lib/finance-workflow-storage';
import type { FinanceActivity } from '@/types';

export async function GET(req: NextRequest) {
  const auth = await authenticateFinance(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const activities: FinanceActivity[] = queryAll(db, 'finance_activities').filter(r => !r.isDeleted).map(r => ({
    id: str(r.id), date: str(r.date), type: (str(r.type) || 'Adjustment') as FinanceActivity['type'],
    description: str(r.description), department: str(r.department), amount: num(r.amount), user: str(r.user), details: str(r.details),
  }));
  for (const journal of queryAll(db, 'journal_entries').filter(j => j.status === 'Posted')) {
    let lines: Record<string, unknown>[] = [];
    try { lines = JSON.parse(str(journal.lines)); } catch { /* Retain journal event even if old line data is unreadable. */ }
    activities.push({ id: 'JOURNAL:' + str(journal.id), date: str(journal.date), type: 'Adjustment',
      description: 'Posted journal · ' + (str(journal.reference) || str(journal.id)), department: 'Finance',
      amount: lines.reduce((sum, line) => sum + num(line.debit), 0), user: str(journal.createdBy),
      details: str(journal.description) || 'Posted accounting entry',
    });
  }
  for (const kind of ['requests', 'procurement'] as const) {
    for (const record of await readWorkflow(kind)) {
      const history = Array.isArray(record.history) ? record.history : [];
      history.forEach((value, index) => {
        const event = value as Record<string, unknown>;
        activities.push({ id: 'WORKFLOW:' + kind + ':' + record.id + ':' + index,
          date: str(event.date), type: 'Adjustment', description: str(record.id) + ' · ' + str(event.action),
          department: str(record.department) || 'Finance', amount: 0,
          user: str(event.userName) || str(event.user), details: str(event.details) || 'Workflow history',
        });
      });
    }
  }
  activities.sort((a, b) => b.date.localeCompare(a.date));
  return NextResponse.json(activities);
}
