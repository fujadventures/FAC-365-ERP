import { NextRequest, NextResponse } from 'next/server';
import { inDepartment } from '@/lib/access-policy';
import { bumpDataStamp } from '@/app/api/sync/store';
import { writeAudit } from '@/lib/audit-store';
import { getDb, saveDb } from '@/lib/db';
import { dubaiDate } from '@/lib/department-kpis';
import { authenticateFinance, authenticateFinanceCsrf } from '@/lib/finance-access';
import { canProcessPurchase } from '@/lib/finance-purchase-posting';
import { postingLedgers } from '@/lib/finance-store';
import { makeRepeatingDrafts, repeatingList, saveRepeating, stopRepeating } from '@/lib/repeating-journals';

/** Journals that repeat every month, and the accounts a line can use. */
export async function GET(req: NextRequest) {
  const auth = await authenticateFinance(req);
  if (auth instanceof NextResponse) return auth;
  const db = await getDb();
  const accounts = postingLedgers(db).filter(account => Number(account.isActive ?? 1) !== 0).map(({ id, code, name }) => ({ id, code, name })).sort((a, b) => a.code.localeCompare(b.code));
  return NextResponse.json({ list: repeatingList(db), accounts, month: dubaiDate().slice(0, 7) });
}

/** { action: 'save', id | operationId, name, description, day, startMonth, endMonth, lines } or { action: 'stop', id }. It makes drafts only. */
export async function POST(req: NextRequest) {
  const auth = await authenticateFinanceCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if (!canProcessPurchase(auth.user) && !inDepartment(auth.user, 'Finance', 'Accounting')) return NextResponse.json({ error: 'Finance access is required.' }, { status: 403 });
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !['save', 'stop'].includes(String(body.action))) return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  const db = await getDb();
  const stop = body.action === 'stop';
  const result = stop ? stopRepeating(db, body.id, auth.username) : saveRepeating(db, body, auth.username, dubaiDate());
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
  const drafts = stop ? 0 : makeRepeatingDrafts(db, dubaiDate());
  saveDb();
  if (drafts) bumpDataStamp('journal_entries');
  await writeAudit({ action: `Repeating Journal ${stop ? 'Stopped' : result.created ? 'Created' : 'Changed'}`, actor: auth.username, module: 'Accounting', target: result.item.name, details: `Day ${result.item.dayOfMonth} from ${result.item.startMonth}${drafts ? ` · ${drafts} draft made` : ''}` });
  return NextResponse.json({ success: true, id: result.item.id, drafts }, { status: result.created ? 201 : 200 });
}
