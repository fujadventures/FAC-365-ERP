import { NextRequest, NextResponse } from 'next/server';
import { authenticateCsrf } from '@/lib/auth';
import { getDb, queryById, tableColumns } from '@/lib/db';
import { createOrUpdate, bumpDataStamp, getAll } from '@/app/api/sync/store';
import { keepCorrection } from '@/lib/biocloud-sync';

// BioCloud attendance sync endpoint.
// Receives attendance records from the ZKTeco BioCloud service and upserts them
// into the shared `attendance` dataset (the same table the HR attendance screen,
// HR analytics and manager dashboards read from). Idempotent by
// id = ATT-{empId}-{date}; re-running a sync updates existing rows only.

interface BioRecord {
  empId: string;
  date: string;          // YYYY-MM-DD
  checkIn?: string;      // HH:mm
  checkOut?: string;     // HH:mm
  totalHours?: number;
  late?: boolean;
  early?: boolean;
  overtime?: number;
  status?: 'Present' | 'Late' | 'Absent' | 'Half Day';
}

interface AttendanceRow {
  id: string;
  empId: string;
  date: string;
  checkIn: string;
  checkOut: string;
  totalHours: number;
  late: boolean;
  early: boolean;
  overtime: number;
  status: AttendanceRowStatus;
}

type AttendanceRowStatus = 'Present' | 'Late' | 'Absent' | 'Half Day';

function computeStatus(rec: BioRecord): AttendanceRowStatus {
  if (rec.status) return rec.status;
  if (!rec.checkIn) return 'Absent';
  if (rec.late) return 'Late';
  return 'Present';
}

const ATTENDANCE_FIELDS = ['id', 'empId', 'date', 'checkIn', 'checkOut', 'totalHours', 'late', 'early', 'overtime', 'status', 'source'];

export async function POST(req: NextRequest) {
  const user = await authenticateCsrf(req, ['Super Admin', 'HR', 'Manager']);
  if (user instanceof NextResponse) return user;

  let body: { records?: BioRecord[]; source?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const records = Array.isArray(body.records) ? body.records : [];
  if (!records.length) return NextResponse.json({ error: 'No records provided' }, { status: 400 });

  const source = String(body.source || 'biocloud').slice(0, 40);
  const db = await getDb();
  const cols = tableColumns(db, 'attendance');
  const fields = cols.includes('id') ? cols : ATTENDANCE_FIELDS;

  let inserted = 0, updated = 0, skipped = 0;

  for (const rec of records) {
    if (!rec.empId || !rec.date) { skipped++; continue; }
    const row: Record<string, unknown> = {
      id: `ATT-${rec.empId}-${rec.date}`,
      empId: rec.empId,
      date: rec.date,
      checkIn: rec.checkIn || '',
      checkOut: rec.checkOut || '',
      totalHours: rec.totalHours || 0,
      late: !!rec.late,
      early: !!rec.early,
      overtime: rec.overtime || 0,
      status: computeStatus(rec),
      source,
    };

    try {
      const clean: Record<string, unknown> = {};
      for (const k of fields) {
        if (k in row) {
          const v = row[k];
          clean[k] = v !== null && typeof v === 'object' ? JSON.stringify(v) : v ?? null;
        }
      }
      const existing = queryById(db, 'attendance', String(clean.id));
      const existed = !!existing;
      const kept = keepCorrection(existing, clean);
      if (!kept) { skipped++; continue; }
      await createOrUpdate('attendance', kept);
      if (existed) updated++; else inserted++;
    } catch {
      skipped++;
    }
  }

  if (inserted + updated > 0) bumpDataStamp('attendance');

  return NextResponse.json({ ok: true, inserted, updated, skipped, total: records.length, source: body.source || 'biocloud' });
}

// GET: current sync status / how many attendance rows exist per source marker.
export async function GET(req: NextRequest) {
  const user = await authenticateCsrf(req);
  if (user instanceof NextResponse) return user;
  const rows = await getAll('attendance');
  const biometric = rows.filter((r: Record<string, unknown>) => String(r.id || '').startsWith('ATT-')).length;
  return NextResponse.json({ totalRecords: rows.length, biometricRecords: biometric, endpoint: '/api/attendance/biometric', method: 'POST' });
}
