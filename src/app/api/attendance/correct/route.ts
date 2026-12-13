import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, tableColumns, queryById } from '@/lib/db';
import { createOrUpdate, bumpDataStamp } from '@/app/api/sync/store';
import { policyFromSettings } from '@/lib/attendance';
import { getPublicSettings } from '@/lib/settings-store';
import { resolveHrScope } from '@/lib/hr-access';
import { writeAudit, queryAudit } from '@/lib/audit-store';

/**
 * Attendance corrections with a mandatory reason + complete audit trail.
 * POST  — create/correct one attendance record { empId, date, recordId?,
 *         checkIn?, checkOut?, status?, reason (required). HR/Manager/Super Admin.
 *         Punch-derived fields (totalHours, late/early, status) are recomputed
 *         so the stored row stays consistent; explicit status overrides win.
 * GET   — the audit trail for the attendance module.
 */
const ROLES = ['Super Admin', 'HR', 'Manager'];
const AUDIT_MODULE = 'hr.attendance';
const ALLOWED_STATUS = ['Present', 'Late', 'Absent', 'Half Day'];

const toMin = (s: string): number => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const isHM = (s: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export async function POST(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;

  let body: {
    recordId?: string; empId?: string; date?: string;
    checkIn?: string; checkOut?: string; status?: string; reason?: string;
  };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const reason = String(body.reason || '').trim();
  if (!reason) {
    return NextResponse.json({ error: 'A reason is required for every attendance correction.' }, { status: 400 });
  }

  const empId = String(body.empId || '').trim();
  const date = String(body.date || '').trim();
  const checkIn = String(body.checkIn || '').trim();
  const checkOut = String(body.checkOut || '').trim();
  const status = String(body.status || '').trim();
  if (!empId || !date) return NextResponse.json({ error: 'empId and date are required.' }, { status: 400 });
  if ((checkIn && !isHM(checkIn)) || (checkOut && !isHM(checkOut))) {
    return NextResponse.json({ error: 'Punch times must be HH:mm.' }, { status: 400 });
  }
  if (status && !ALLOWED_STATUS.includes(status)) {
    return NextResponse.json({ error: `Unsupported status (${ALLOWED_STATUS.join(', ')}).` }, { status: 400 });
  }

  const scope = await resolveHrScope({...auth.user,username:auth.username});
  if(!scope.isHrAdmin&&!scope.teamEmpIds.includes(empId))return NextResponse.json({error:'Attendance correction requires HR or assigned team access.'},{status:403});
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)return NextResponse.json({error:'Choose a valid attendance date.'},{status:400});
  if(!queryById(await getDb(),'employees',empId))return NextResponse.json({error:'Employee not found.'},{status:404});
  const policy=policyFromSettings(await getPublicSettings());
  const db = await getDb();
  const cols = tableColumns(db, 'attendance');
  let recordId = String(body.recordId || '').trim() || `ATT-${empId}-${date}`;
  const direct = queryById(db, 'attendance', recordId) as Record<string, unknown> | null;
  if (!direct && cols.includes('empId') && cols.includes('date')) {
    const hit = db.exec(`SELECT id FROM attendance WHERE empId = ? AND date = ? LIMIT 1`, [empId, date]);
    if (hit.length && hit[0].values.length) recordId = String(hit[0].values[0][0]);
  }
  const before = (queryById(db, 'attendance', recordId) || {
    id: recordId, empId, date, checkIn: '', checkOut: '', totalHours: 0, late: 0, early: 0, overtime: 0, status: '',
  }) as Record<string, unknown>;
  const wasNew = !queryById(db,'attendance',recordId);
  if(before.empId!==empId||before.date!==date)return NextResponse.json({error:'Record and employee/date do not match.'},{status:409});

  // Derive punch fields consistently (cross-midnight shifts supported).
  let totalHours = Number(before.totalHours) || 0;
  let late = Number(before.late) || 0;
  let early = Number(before.early) || 0;
  const mergedIn=checkIn||String(before.checkIn||'');
  const mergedOut=checkOut||String(before.checkOut||'');
  const inM = mergedIn ? toMin(mergedIn) : null;
  const outM = mergedOut ? toMin(mergedOut) : null;
  const validPair = inM !== null && outM !== null && mergedIn !== mergedOut;
  if (validPair) {
    const eff = outM! > inM! ? outM! : outM! + 24 * 60; // overnight rollover
    totalHours = Math.round((eff - inM!) / 60 * 100) / 100;
    late = inM! > toMin(policy.workStart)+policy.graceMinutes ? 1 : 0;                       // policy defaults; views recompute from erp_settings
    early = eff < toMin(policy.workEnd) - policy.graceMinutes ? 1 : 0;
  }
  const effStatus = status || (validPair ? (late ? 'Late' : 'Present') : String(before.status || 'Present'));

  const updated: Record<string, unknown> = {
    id: recordId, empId, date,
    checkIn: checkIn || (checkOut ? String(before.checkIn || '') : String(before.checkIn || '')),
    checkOut: checkOut || (checkIn ? String(before.checkOut || '') : String(before.checkOut || '')),
    totalHours,
    late,
    early,
    overtime: validPair ? Math.max(0,totalHours-policy.standardMinutes/60) : Number(before.overtime)||0,
    status: effStatus,
    source: 'manual',
  };
  // Drop fields the table does not carry.
  for (const k of Object.keys(updated)) {
    if (updated[k] === undefined || (k !== 'id' && k !== 'empId' && k !== 'date' && !cols.includes(k))) delete updated[k];
  }

  try {
    if(!await createOrUpdate('attendance', updated))throw new Error('Attendance correction could not be saved.');
    bumpDataStamp('attendance');
  } catch (err) {
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message : 'update failed' }, { status: 500 });
  }

  await writeAudit({
    action: wasNew ? 'attendance.create' : 'attendance.correct',
    actor: auth.username || '',
    module: AUDIT_MODULE,
    target: `${empId} @ ${date} (${recordId})`,
    details: `reason="${reason}"; old=[in=${String(before.checkIn ?? '')} out=${String(before.checkOut ?? '')} status=${String(before.status ?? '')}]`
      + ` new=[in=${updated.checkIn} out=${updated.checkOut} status=${effStatus}]`,
    ip: req.headers.get('x-forwarded-for') || '',
  });

  return NextResponse.json({ ok: true, record: updated });
}

export async function GET(req: NextRequest) {
  const auth = await authenticateCsrf(req);
  if (auth instanceof NextResponse) return auth;
  if(!(await resolveHrScope({...auth.user,username:auth.username})).isHrAdmin)return NextResponse.json({error:'HR audit access required.'},{status:403});
  const { searchParams } = new URL(req.url);
  const res = await queryAudit({ module: AUDIT_MODULE, limit: Number(searchParams.get('limit')) || 100 });
  return NextResponse.json({ ok: true, events: res.rows, total: res.total });
}
