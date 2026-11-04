# BioCloud Attendance Integration

Live integration between the ZKTeco BioCloud instance (`https://26.biocloud.me:8192`,
device **FAC / Horus E1-FP**, SN `PSS7251600105`) and the ERP attendance module.

## How it works (as of Oct 2026)

**The device itself is the primary source.** BioCloud's device→cloud upload has
been broken with the vendor (punches stay on the device), so the ERP reads the
terminal **directly over TCP 4370** with the classic ZK protocol (pyzk) —
verified working: 6,359 punches since Jul 2025, 19 users on device.

Attendance flows to the ERP automatically through four layers:

1. **Direct device reader (primary data source)** —
   `python scripts/zk-attendance.py` connects to `192.168.60.210:4370`
   read-only, pulls all punches, maps `user_id` (badge) → ERP employee ID and
   pushes aggregate rows (`checkIn` = first punch, `checkOut` = last punch,
   minutes-level total hours) to `POST /api/attendance/biometric`.
   Window: `--days` or `ZK_SYNC_DAYS` (default 30; Task Scheduler runs with 30).
   `--push` uploads; dry run without.
2. **In-server timer** — `src/lib/biocloud-sync.ts`, started from
   `src/instrumentation.ts`. Every 15 minutes while the ERP server runs it
   executes BOTH paths: the BioCloud cloud pull (when punches ever land
   there) and a spawn of the direct device reader. Disable with
   `BIOCLOUD_AUTO_SYNC=0` in `.env.local`.
3. **HR “⟳ Sync BioCloud” button** — manual trigger in the HR Attendance view,
   calling `POST /api/attendance/biocloud/sync` (Super Admin / HR / Manager only).
   The result is shown inline; the table reloads via `useHRDataset(reloadKey)`.
4. **Standalone CLI (backup)** — Task Scheduler task “ERP Biocloud Attendance
   Sync” runs `scripts/run-biocloud-sync.cmd` every 15 minutes: BioCloud pull
   (`node scripts/sync-biocloud-attendance.mjs`) **and** direct device pull
   (`python scripts/zk-attendance.py --days 30 --push`); logs to
   `logs/schedule-run.log` / `logs/zk-sync.log`. Logs live under `logs/`.

## Data flow details

- Device direct reader: `ZK_DEVICE_HOST/PORT/PASSWORD` (defaults
  `192.168.60.210:4370`, comm key 0 = none) and `ERP_URL`, `ERP_USER`,
  `ERP_PASS` in `.env.local`. Communication uses READ-ONLY ZK commands only
  (connect/auth/read) — never clears data or enrolls users.
- BioCloud username/password live in `.env.local` (`BIOCLOUD_URL`, `BIOCLOUD_USER`,
  `BIOCLOUD_PASS`, `BIOCLOUD_SYNC_DAYS` — pull window, default 7 days).
- Rows are upserted into the shared `attendance` table with id
  `ATT-{empId}-{date}` — **idempotent**: re-running a sync updates existing
  rows, never duplicates them.
- Written rows carry: checkIn (first punch), checkOut (last punch),
  totalHours (minutes), late (check-in after 09:00), early, overtime,
  status (Late/Present; Absent when there is no check-in).
- `bumpDataStamp('attendance')` is called after any write so other sessions
  re-pull the changed table.

## Employee ID mapping (critical)

**BioCloud badge numbers do NOT match ERP employee IDs** (badge `1` = E012,
badge `12` = E021, …). The mapping is a reviewed, explicit file:
`scripts/biocloud-employee-map.json`. Unmapped badges are skipped and logged
(never silently mis-assigned). When new hires are enrolled on the device, add
them to that file in the same commit as their ERP employee record.

Known unresolved badges (see the `_unresolved` section of the map file):
badge 8 (Mark Anthony), 10 (Salim Aldhanhani — possibly E022), 14
(Abdelrahman Alodeh), 18 (Amjad Mohammed), 24 (Omar Abdel Aziz — possibly E015).

## Manual ingest API (generic, device-agnostic)

### POST /api/attendance/biometric
Super Admin / HR / Manager only. Body: `{ source, records: [{ empId, date,
checkIn?, checkOut?, totalHours?, late?, early?, overtime?, status? }] }`.
Used by the CLI script (Bearer token via `POST /api/auth/token`) and available
to any future device integration. Response: `{ ok, inserted, updated, skipped }`.
`GET` returns `totalRecords` / `biometricRecords` counts.

### POST /api/attendance/biocloud/sync
Runs one full server-side sync immediately (same code path as the timer).
`GET` returns the last run’s result, even after the ERP restarts (per process).

## BioCloud HTTP surface (reversed-engineered, session-cookie based)

- Login: `POST /Home/Password` (`Username`/`Password` URL-encoded; 302 on success).
- Employees: `POST /webdata_employeerecord` `{ PageNum, PageSize }`.
- Devices: `POST /webdata_devices` `{ PageNum, PageSize }`.
- Daily attendance: `POST /webdata_dailyAttendance` — JSON:
  `{ BadgeNumber, DepartmentId, EmployeeName, punshDateStart, punshDateEnd,
  ReportType, AreaId, PageNum, PageSize }` → `{ code, msg, count, data[] }`
  where the page sends dates as `YYYY-MM-DD`.
- Raw transactions: `POST /webdata_attendancerecord` (same shape + `DeviceName`).
- CSV export: `POST /csvdailyattendance` (same body) → text/csv.
- Pages: `/Attendance/DailyAttendance`, `/Attendance/MonthlyAttendance`,
  `/Attendance/SummaryAttendance`, `/Attendance/Transaction`, `/Employee/Employee`,
  `/Devices/Device` (note the exact casing — most other paths 404).

## Verified state (2026-10-27)

- Sync engine, mapping, ingest endpoint, HR button: implemented and tested
  (unit tests in `src/__tests__/BiocloudSync.test.ts`).
- **Direct device read is live**: TCP 4370 reachable from the ERP host,
  device answers the classic ZK protocol (firmware `Ver 6.60`, serial
  `PSS7251600105`, 19 users). 6,359 punches read; 2,040 aggregated day-rows
  for 13 mapped employees (Sep 2025 → today) are in the ERP `attendance`
  table and visible in HR → Attendance.
- **Known gap (device side, now irrelevant day-to-day): BioCloud’s cloud
  database still shows 0 records — the device does not upload punches.**
  With the direct read in place the ERP no longer depends on it; if the
  vendor ever fixes it, both paths now converge on the same upsert.
- Do not seed fake attendance — the numbers on screen are real device data.

## Troubleshooting

- `logs/zk-sync.log` — direct device runs (in-reader logs). `logs/biocloud-sync.log`
  and `logs/schedule-run.log` — cloud path + Task Scheduler wrapper output.
- “device refused connect: not authorised” — the device needs its comm key;
  set `ZK_DEVICE_PASSWORD` in `.env.local` (currently key 0 = none).
- Badge skipped with “no mapping” — add it to `scripts/biocloud-employee-map.json`
  (the reader logs every skipped badge per run).
- 401 on the ingest endpoint — the CLI uses `POST /api/auth/token` (30-day
  Bearer token); the browser login cookies are Secure-bound and not reusable.
