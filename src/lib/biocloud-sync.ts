import fsSync from 'node:fs';
import path from 'node:path';
import { createOrUpdate, bumpDataStamp, getAll } from '@/app/api/sync/store';
import { todayISO } from '@/lib/attendance';

// Server-side ZKTeco BioCloud -> ERP attendance sync.
// Used by:
//   - the in-server timer (src/instrumentation.ts), which pulls every 15 min
//   - POST /api/attendance/biocloud/sync (manual trigger from the HR screen)
//   - scripts/sync-biocloud-attendance.mjs (standalone CLI alternative)
//
// Records land in the shared `attendance` dataset so the HR attendance screen,
// HR analytics and manager dashboards all see them. Upsert is idempotent by
// ATT-{empId}-{date}: re-running never creates duplicates.

export const SYNC_INTERVAL_MS = 15 * 60 * 1000;

export interface BioCloudSyncResult {
  ok: boolean;
  ranAt: string;
  dateFrom: string;
  dateTo: string;
  fetched: number;
  inserted: number;
  updated: number;
  skipped: number;
  unmappedBadges: string[];
  error?: string;
}

// In-memory last-run state (per server process)
let lastResult: BioCloudSyncResult | null = null;
let lastFinished = 0;

export function getLastSyncResult(): BioCloudSyncResult | null {
  return lastResult;
}

function env(name: string, fallback = ''): string {
  return process.env[name] || fallback;
}

export function computeStatus(rec: {
  status?: string | null;
  checkIn?: string | null;
  late?: boolean;
  early?: boolean;
  totalHours?: number;
}): 'Present' | 'Late' | 'Absent' | 'Half Day' {
  if (rec.status === 'Present' || rec.status === 'Late' || rec.status === 'Absent' || rec.status === 'Half Day') return rec.status;
  if (!rec.checkIn) return 'Absent';
  if (rec.late) return 'Late';
  if (rec.early && (rec.totalHours || 0) < 240) return 'Half Day';
  return 'Present';
}

export function mapRecord(r: Record<string, unknown>, badgeToEmpId: Record<string, string>) {
  const badge = String(r.BadgeNumber || '');
  const date = String(r.AttendanceDate || r.VerifyDate || '').slice(0, 10);
  if (!badge || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const empId = badgeToEmpId[badge];
  if (!empId) return { unmapped: badge, record: null };
  const checkIn = String(r.ActualCheckIn || '');
  const checkOut = String(r.ActualCheckOut || '');
  const late = Number(r.TotalLate || r.LateIn || 0) > 0;
  const early = Number(r.EarlyOut || 0) > 0;
  const totalHours = parseFloat(String(r.ActualDuration ?? r.Duration ?? '0')) || 0;
  return {
    unmapped: null,
    record: {
      id: `ATT-${empId}-${date}`,
      empId,
      date,
      checkIn,
      checkOut,
      totalHours,
      late: late ? 1 : 0,
      early: early ? 1 : 0,
      overtime: parseFloat(String(r.TotalOvertime ?? '0')) || 0,
      // status is derived below from the raw BioCloud fields
      status: 'Present' as 'Present' | 'Late' | 'Absent' | 'Half Day',
    },
  };
}

/**
 * A correction made by a person outlives every later sync. The device may only
 * add a check-out that is still missing once the day is over (before that, the
 * last punch may be a lunch break). Returns the row to store, or null
 * when the corrected row stays as it is.
 */
export function keepCorrection(existing: Record<string, unknown> | null | undefined, incoming: Record<string, unknown>): Record<string, unknown> | null {
  if (existing?.source !== 'manual') return incoming;
  const checkIn = String(existing.checkIn || ''), had = String(existing.checkOut || ''), out = String(incoming.checkOut || '');
  if (!(String(incoming.date) < todayISO()) || existing.status === 'Absent' || !checkIn || (had && had !== checkIn) || !(out > checkIn)) return null;
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const { id, empId, date } = incoming;
  return { id, empId, date, checkOut: out, totalHours: Math.round((minutes(out) - minutes(checkIn)) / 60 * 100) / 100 };
}

/** The attendance server or the device may be off; never leave a sync hanging. */
const CLOUD_TIMEOUT_MS = 30_000;
const DEVICE_TIMEOUT_MS = 5 * 60_000;

async function bioCloudLogin(): Promise<string> {
  const base = env('BIOCLOUD_URL', 'https://26.biocloud.me:8192');
  const res = await fetch(`${base}/Home/Password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': 'ERP-BiocloudSync/1.0',
    },
    body: `Username=${encodeURIComponent(env('BIOCLOUD_USER', 'admin'))}&Password=${encodeURIComponent(env('BIOCLOUD_PASS'))}`,
    redirect: 'manual',
    signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS),
  });
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter((c): c is string => Boolean(c));
  const cookies = setCookies.map((c) => c.split(';')[0].trim()).filter(Boolean);
  if ((res.status !== 200 && res.status !== 302) || !cookies.length) {
    throw new Error(`BioCloud login failed (HTTP ${res.status})`);
  }
  return cookies.join('; ');
}

async function fetchDailyAttendance(cookie: string, dateFrom: string, dateTo: string): Promise<Record<string, unknown>[]> {
  const base = env('BIOCLOUD_URL', 'https://26.biocloud.me:8192');
  const res = await fetch(`${base}/webdata_dailyAttendance`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie, 'User-Agent': 'ERP-BiocloudSync/1.0' },
    body: JSON.stringify({
      BadgeNumber: '',
      DepartmentId: '0',
      EmployeeName: '',
      punshDateStart: dateFrom,
      punshDateEnd: dateTo,
      ReportType: null,
      AreaId: '0',
      PageNum: 1,
      PageSize: 1000,
    }),
    signal: AbortSignal.timeout(CLOUD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`BioCloud dailyAttendance HTTP ${res.status}`);
  const json = await res.json() as { code?: number; msg?: string; data?: Record<string, unknown>[] };
  if (json.code !== 0) throw new Error(`BioCloud dailyAttendance error: ${json.msg}`);
  return json.data || [];
}

/**
 * Run one full sync: login to BioCloud, pull the daily-attendance window,
 * translate badges through scripts/biocloud-employee-map.json and upsert into
 * the shared attendance dataset. Never throws — failures are returned.
 */
export async function runBioCloudSync(days = Number(env('BIOCLOUD_SYNC_DAYS', '7'))): Promise<BioCloudSyncResult> {
  const now = new Date();
  const dateTo = now.toISOString().slice(0, 10);
  const dateFrom = new Date(now.getTime() - Math.max(1, days) * 86400000).toISOString().slice(0, 10);

  const result: BioCloudSyncResult = {
    ok: false,
    ranAt: now.toISOString(),
    dateFrom,
    dateTo,
    fetched: 0,
    inserted: 0,
    updated: 0,
    skipped: 0,
    unmappedBadges: [],
  };

  try {
    const mapPath = path.join(process.cwd(), 'scripts', 'biocloud-employee-map.json');
    if (!fsSync.existsSync(mapPath)) throw new Error('the badge list biocloud-employee-map.json is missing');
    const map = JSON.parse(fsSync.readFileSync(mapPath, 'utf-8')) as { badgeToEmpId: Record<string, string> };

    const cookie = await bioCloudLogin();
    const rows = await fetchDailyAttendance(cookie, dateFrom, dateTo);
    result.fetched = rows.length;

    const badgeToEmpId = map.badgeToEmpId || {};
    const unmapped = new Set<string>();
    const onFile = new Map((await getAll('attendance')).map((x: Record<string, unknown>) => [String(x.id), x]));

    for (const row of rows) {
      const mapped = mapRecord(row, badgeToEmpId);
      if (mapped?.unmapped) { unmapped.add(mapped.unmapped); continue; }
      const record = mapped?.record;
      if (!record || !record.empId || !record.date) { result.skipped++; continue; }

      // Re-derive status from the raw BioCloud fields via computeStatus-like rule
      const late = Number(row.TotalLate || row.LateIn || 0) > 0;
      const early = Number(row.EarlyOut || 0) > 0;
      const checkIn = String(row.ActualCheckIn || '');
      const totalHours = parseFloat(String(row.ActualDuration ?? row.Duration ?? '0')) || 0;
      record.status = computeStatus({ checkIn, late, early, totalHours });

      const id = String(record.id);
      const existing = onFile.get(id);
      const kept = keepCorrection(existing, record as unknown as Record<string, unknown>);
      if (!kept) { result.skipped++; continue; }
      await createOrUpdate('attendance', kept);
      if (existing) result.updated++; else result.inserted++;
    }

    result.unmappedBadges = [...unmapped];
    if (result.inserted + result.updated > 0) bumpDataStamp('attendance');
    result.ok = true;
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
  }

  lastResult = result;
  lastFinished = Date.now();
  const line = `[${result.ranAt}] biocloud sync: ${result.ok ? 'ok' : `FAILED: ${result.error}`} fetched=${result.fetched} inserted=${result.inserted} updated=${result.updated} skipped=${result.skipped}`;
  console.log(line);
  try {
    fsSync.mkdirSync(path.join(process.cwd(), 'logs'), { recursive: true });
    fsSync.appendFileSync(path.join(process.cwd(), 'logs', 'biocloud-sync.log'), line + '\n');
  } catch { /* never break a sync over logging */ }

  return result;
}

// Timer guard (one interval per Node server process)
let timerStarted = false;

export interface ZkRunInfo {
  ranAt: string;
  exitCode: number | null;
  ok: boolean;
  rows: number;      // aggregated day-rows the reader prepared
  inserted: number;  // accepted by the ERP
  updated: number;
  failed: string | null;
}

let lastZkRun: ZkRunInfo | null = null;
export function getLastZkRun(): ZkRunInfo | null { return lastZkRun; }

/**
 * Direct-device fallback: spawn the pyzk reader which pulls punches straight
 * off the ZKTeco terminal over TCP 4370 and pushes them to
 * /api/attendance/biometric. Used because BioCloud's device→cloud upload is
 * currently broken; the cloud path stays active as the primary.
 */
export async function runZkDirectSync(): Promise<void> {
  const { spawn } = await import('node:child_process');
  const cwd = process.cwd();
  // The reader pushes back to this same ERP instance; derive the port from
  // this server's own PORT env so the timer works on whatever port the
  // server actually runs on (watchdog runs it on 3404, dev sessions may
  // use 3000). The scheduled-task wrapper passes ERP_URL explicitly.
  const selfBase = `http://localhost:${env('PORT') || '3404'}`;
  if (!fsSync.existsSync(path.join(cwd, 'scripts', 'zk-attendance.py'))) {
    lastZkRun = { ranAt: new Date().toISOString(), exitCode: null, ok: false, rows: 0, inserted: 0, updated: 0, failed: 'the device reader zk-attendance.py is missing' };
    return;
  }
  const proc = spawn('python', ['scripts/zk-attendance.py', '--days', '30', '--push'], {
    cwd,
    env: { ...process.env, ERP_URL: env('ERP_URL', selfBase) },
    timeout: DEVICE_TIMEOUT_MS,
  });
  let out = '';
  proc.stdout?.on('data', (c: Buffer) => { out += String(c); });
  proc.stderr?.on('data', (c: Buffer) => { out += String(c); });
  let timedOut = false;
  const exitCode: number | null = await new Promise((resolve) => {
    proc.on('close', (c, signal) => { timedOut = !!signal; resolve(c); });
    proc.on('error', () => resolve(null)); // python missing etc. — never block the timer
  });

  const rows = /aggregated (\d+) day-rows/.exec(out);
  const pushed = /ERP push: inserted=(\d+) updated=(\d+)/.exec(out);
  const failed = /FAILED: (.*)/.exec(out) || (exitCode ? [/[^\n]*$/] : null);
  lastZkRun = {
    ranAt: new Date().toISOString(),
    exitCode,
    ok: exitCode === 0 && Boolean(pushed),
    rows: rows ? Number(rows[1]) : 0,
    inserted: pushed ? Number(pushed[1]) : 0,
    updated: pushed ? Number(pushed[2]) : 0,
    failed: exitCode === 0 ? null : timedOut ? 'The device did not answer in time.' : (failed ? String(failed[1] || 'direct read failed').slice(0, 300) : 'python unavailable'),
  };
  console.log(`[biocloud] zk-direct pass: exit=${exitCode} rows=${lastZkRun.rows} inserted=${lastZkRun.inserted} updated=${lastZkRun.updated}`);
}

let running: Promise<void> | null = null;
/** Cloud, then device. The button and the timer share one run, so two never write at once. */
export function runAttendanceSync(): Promise<void> {
  running ??= (async () => {
    await runBioCloudSync().catch(() => undefined);  // BioCloud cloud API
    await runZkDirectSync().catch(() => undefined);  // direct ZK device over TCP 4370
  })().finally(() => { running = null; });
  return running;
}

/** Start the 15-minute auto-pull (called once from instrumentation.register). */
export function startBioCloudAutoSync(): void {
  if (timerStarted) return;
  if (env('BIOCLOUD_AUTO_SYNC', '1') === '0') {
    console.log('[biocloud] auto-sync disabled via BIOCLOUD_AUTO_SYNC=0');
    return;
  }
  if (!env('BIOCLOUD_USER', 'admin') || !env('BIOCLOUD_PASS')) {
    console.log('[biocloud] BIOCLOUD_USER/BIOCLOUD_PASS not configured — auto-sync off');
    return;
  }
  timerStarted = true;
  console.log('[biocloud] auto-sync timer started (every 15 minutes: cloud pull + direct-device pull)');
  const pass = runAttendanceSync;
  // First pass shortly after boot so the ERP is current without waiting 15 min.
  setTimeout(() => { void pass(); }, 20_000);
  const timer = setInterval(() => { void pass(); }, SYNC_INTERVAL_MS);
  // Don't hold the process open for the timer
  if (typeof timer.unref === 'function') timer.unref();
  void lastFinished; // state kept for introspection
}
