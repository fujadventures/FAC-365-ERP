import { NextResponse, type NextRequest } from 'next/server';
import { bumpDataStamp } from '@/app/api/sync/store';
import { authenticateCsrf } from '@/lib/auth';
import { markOnBehalfOf } from '@/lib/change-log';
import { getDb, queryById, saveDb } from '@/lib/db';
import { coverHrScopes, hrWriteDenial, isOwnHrRow, logHrWrite, resolveHrScope, stampGmApproval, type HrScope } from '@/lib/hr-access';
import { hrVersion, saveHrRecord } from '@/lib/hr-record-store';
import { isPeakLeave, waitsForGm } from '@/lib/leave-policy';
import { dubaiToday } from '@/lib/marketing-server';
import { forgetWaiting } from '@/lib/org-ledger';
import { text } from '@/lib/org-rules';

const TABLE = 'leave_requests';
const deny = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** The leave decision from My Approvals: POST { id, action: approve | reject, reason }. The rules and the ledger are HR's own. */
export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const action = text(body?.action);
  const reason = text(body?.reason).slice(0, 1000);
  if (!['approve', 'reject'].includes(action)) return deny('Unknown action.');
  if (action === 'reject' && !reason) return deny('Enter the reason.');
  const scope = await resolveHrScope({ ...auth.user, username: auth.username });
  const covers = await coverHrScopes(auth.username, TABLE);
  // Nothing is awaited between reading the request and saving it.
  const db = await getDb();
  const existing = queryById(db, TABLE, text(body?.id)) as Record<string, unknown> | null;
  if (!existing) return deny('Leave request not found.', 404);
  if (isOwnHrRow(scope, TABLE, existing)) return deny('You cannot decide your own leave.', 403);
  const stamp = JSON.stringify({ by: auth.user.name || auth.username, date: dubaiToday(), ...(reason ? { note: reason } : {}) });
  const atGm = waitsForGm(existing);
  // The manager, then HR, and in the peak season the General Manager last.
  const status = action === 'reject' ? 'Rejected' : text(existing.status) === 'Pending' ? 'Manager Approved' : isPeakLeave(existing) && !atGm ? 'HR Reviewed' : 'Approved';
  const row: Record<string, unknown> = { id: existing.id, status, ...(status === 'Manager Approved' || (status === 'Rejected' && existing.status === 'Pending') ? { managerApproval: stamp } : atGm ? {} : { hrReview: stamp }), _version: hrVersion(db, TABLE, text(existing.id)) };
  stampGmApproval(row, existing, auth.user.name || auth.username, dubaiToday(), reason);
  let used: HrScope = scope;
  markOnBehalfOf(null);
  let blocked = hrWriteDenial({ table: TABLE, incoming: row, existing, scope });
  if (blocked) for (const cover of covers) if (!hrWriteDenial({ table: TABLE, incoming: row, existing, scope: cover.scope })) { used = cover.scope; blocked = null; markOnBehalfOf(cover.name); break; }
  if (blocked) return deny(blocked, 403);
  db.run('BEGIN');
  try {
    saveHrRecord(db, TABLE, row, existing, used.isHrAdmin);
    db.run('COMMIT');
  } catch (cause) {
    db.run('ROLLBACK');
    return deny(cause instanceof Error ? cause.message : 'Could not save this decision.', 409);
  }
  saveDb();
  await logHrWrite(TABLE, row, existing, auth.username, 'update');
  bumpDataStamp(TABLE);
  forgetWaiting();
  return NextResponse.json({ ok: true, status });
}
