# FAC ERP - Deployment Runbook

Repo: `D:\Devloping\erp\next-erp` · Production URL: `http://localhost:3404` (LAN) · Stack: Next.js 16.4.3 (App Router, Turbopack build) + sql.js SQLite at `data\erp.db`.

This document is the operational contract for the ERP. Every command below exists in the repo and has been run on this machine. Read section 2 before touching anything: one wrong process can corrupt live data.

---

## 1. Host profile

The ERP must run on **one persistent, always-on Windows node** (the FAC server PC, or a Windows VM/server).

Why this is non-negotiable:

| Fact | Consequence |
| --- | --- |
| sql.js loads the **entire** `data\erp.db` into process memory and rewrites the file on each save | No serverless, no containers-à-cada-request, no scale-out. A cold start = a full DB load; a second instance = two writers on one file. |
| Schema migrations (`ensureProjectSchema`, `ensureEventsSchema`, …) run inside `getDb()`, i.e. **only at process start** | A long-lived server can serve an older SQLite schema than the code expects. After editing `src/lib/db.ts`, the server must restart or new columns look absent. |
| `next start` serves only what `npm run build` produced | A new API route 404s until a rebuild + restart. This is the #1 cause of "the feature is not in my ERP". |
| Everything is one process (no separate API tier, no worker) | One port, one service, one backup target. |

Sizing for the current ~22 staff + growth: 8 GB RAM free for the node, SSD, and ≥ 10 GB free on the data drive. Beyond roughly **25–30 concurrent users**, or if `erp.db` passes ~500 MB, the memory/lock model stops being adequate — see section 11.

## 2. The single-instance rule

**Never let two processes hold `data\erp.db`.** In particular:

- `next dev` and `next start` must never both bind 3404. `npm run dev` is pinned to `127.0.0.1:3405`; the production launcher owns `0.0.0.0:3404`. If a dev server is ever pointed at 3404, `http://localhost:3404` silently serves uncommitted code and both processes fight over the DB file.
- `next dev` and `next build` both write `.next`. Stop dev before building.
- `run-erp-3404.ps1` is safe to run repeatedly (lock file + listener check), but it will not fix a dev server that already stole the port.

To see who actually owns the port, check command lines — `Get-NetTCPConnection`/`netstat` can report pid 0 here:

```powershell
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Select-Object ProcessId, CommandLine | Format-List
```

`deploy-check.ps1` (section 8) does this for you and FAILs if a `next dev` is answering 3404.

## 3. Prerequisites

On a fresh machine:

1. Node.js ≥ 20 LTS (this box: v24.22.1). `node --version`.
2. Git, and the repo at `D:\Devloping\erp\next-erp`. There is **no remote configured** — the only copy of the code is this folder plus whatever you push/clone elsewhere. Treat `data\erp.db` as irreplaceable.
3. `npm install` (installs from `package-lock.json`).
4. `.env.local` (see 4).
5. IIS/other services must not hold 80/443 if you want Caddy HTTPS.

## 4. Environment / secrets

Copy `.env.example` to `.env.local` and fill it in. Never commit `.env.local`, and **never commit `data\erp.db`** — it holds real staff records.

| Variable | Purpose | If missing |
| --- | --- | --- |
| `TOKEN_SECRET` | Signs session tokens | `src/lib/auth.ts` warns and uses a **random ephemeral secret** — every restart logs everyone out and tokens from the previous process are invalid |
| `CSRF_SECRET` | CSRF token signing | Same restart-invalidation problem |
| `SMTP_HOST/PORT/USER/PASSWORD/FROM` | Outgoing notification mail | Notifications are dropped |
| `NEXT_PUBLIC_APP_URL` | The address staff type to open the ERP, for the buttons in emails. Set it before the build | Emails sent by the server have no button |
| `BIOCLOUD_*` | Attendance sync (`scripts/sync-biocloud-attendance.mjs`) | Attendance import is dead |
| `ALLOW_SEED` / `ALLOW_SEED_FORCE` | Re-seeding | Leave **unset** in production |
| `ERP_ADMIN_PASSWORD` | Admin bootstrap password | Falls back to the seeded default |

`deploy-check.ps1` reports only whether `TOKEN_SECRET` and `CSRF_SECRET` are set — it never prints their values.

## 5. First-time setup on a host

```powershell
cd D:\Devloping\erp\next-erp
npm install
npm run build                       # must exit 0
powershell -ExecutionPolicy Bypass -File .\run-erp-3404.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\install-scheduled-tasks.ps1   # Administrator
```

Then restore the real database instead of building one from seeds (section 9), change every password (section 10), and run the checks in section 8.

## 6. Deploying code changes

Normally the ERP Updater does this after one click: [erp-updater.md](erp-updater.md). By hand:

The whole deploy is one command, because the launcher rebuilds, stops the old process, starts the new one, and waits for HTTP health rather than a TCP port:

```powershell
cd D:\Devloping\erp\next-erp
powershell -ExecutionPolicy Bypass -File .\run-erp-3404.ps1 -Rebuild
```

Expected: a 15–25 s window where 3404 refuses connections, then `ERP is healthy on http://localhost:3404` in `logs\erp-3404.launcher.log`. If the build fails the server is **not** started — the previous `.next` is replaced, so fix the build before retrying.

If the log instead says `REFUSED: something still answers /api/health on port 3404 but no server process was identified`, the deploy did **not** happen. This host sometimes hides the listener's PID from PowerShell; starting a second server would die on `EADDRINUSE` while the old bundle keeps serving, which looks like a successful deploy. Find the node process holding 3404 in Task Manager, stop it, re-run.

Post-deploy, always run `deploy-check.ps1`. If you changed `src/lib/db.ts`, additionally confirm the migration landed:

```powershell
node scripts\verify-db.mjs data\erp.db
```

Do not use `setup-target-pc.ps1` / `start-production.ps1` / `start-server.ps1` for the FAC host — `run-erp-3404.ps1` is the supported path (it owns the lock file, log rotation and health gate).

## 7. Network exposure

Default and recommended: **LAN only**.

```powershell
powershell -ExecutionPolicy Bypass -File .\firewall.ps1     # restricts 3404 to the local subnet
```

For remote access over HTTPS, the repo ships a Caddy + DuckDNS setup (auto TLS, keeps 80/443, proxies to `127.0.0.1:3404`):

```powershell
powershell -ExecutionPolicy Bypass -File .\setup-duckdns.ps1
```

Before exposing the ERP to the public internet:

- rotate all staff passwords (section 10) — **the 22 seeded accounts are still on `123`**,
- confirm `TOKEN_SECRET`/`CSRF_SECRET` are set,
- restrict 3404 itself to 127.0.0.1 so only Caddy can reach it,
- put the login behind a VPN (recommended) or at least rate limiting,
- verify the CSP/HSTS headers in `next.config.js` are still active in the response.

## 8. Health checks

Manual, one shot:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-check.ps1
```

It checks, without changing anything: Node version, secrets present, port owner is `next start` (and warns about any `next dev`), build freshness vs `src`, `/api/health`, the app shell, that `/api/projects/finance` refuses anonymous callers with 401/403, unknown paths still 404, `erp.db` size, newest backup age, free disk, and both scheduled tasks. Exit code 1 = at least one FAIL.

The machine-readable endpoint used by the launcher and the watchdog is `GET /api/health` → `{ "ok": true, ... }`.

## 9. Backup and restore

### Backup

```powershell
npm run backup     # = scripts\backup-db.ps1
```

Copies `data\erp.db` to `data\backups\erp-<yyyyMMdd-HHmmss>.db`, zips `data\employee-files`, rotates logs, and keeps 14 database generations + 7 file archives (override with `-KeepDb` / `-KeepFiles`). Registered as the scheduled task **FAC ERP Nightly Backup**, daily 02:00.

Copy at least one generation per week off the machine (the backup folder sits on the same disk as the database — it does not protect against a drive failure).

### Verify a backup (safe — writes nothing)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\restore-db.ps1 -List
powershell -ExecutionPolicy Bypass -File .\scripts\restore-db.ps1 -Verify erp-20261112-020001.db
```

`-Verify` opens the file read-only through sql.js and runs `PRAGMA integrity_check` plus row counts (`scripts\verify-db.mjs`). This is the restore drill; do it monthly.

### Restore (destructive — needs Administrator + explicit `-Apply`)

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\restore-db.ps1 -From erp-20261112-020001.db -Apply
```

The script refuses to run without `-Apply`, verifies the source first, disables the watchdog so it cannot restart the server mid-restore, stops the 3404 listener, writes a safety copy of the live database to `data\erp.before-restore-<stamp>.db`, installs the backup, restarts via `run-erp-3404.ps1`, re-checks `/api/health`, and re-enables the watchdog. It prints the exact command to undo itself.

Expect 20–30 s of downtime. Announce it — the ERP is in daily use.

## 10. Go-live checklist

- [ ] `node --version` ≥ 20, `npm install` clean.
- [ ] `.env.local` present; `TOKEN_SECRET`, `CSRF_SECRET`, SMTP, BIOCLOUD set.
- [ ] `npm run build` exits 0.
- [ ] Real database restored (not seed data); `node scripts\verify-db.mjs data\erp.db` → `integrity=ok`.
- [ ] `ALLOW_SEED` unset.
- [ ] **Every staff password changed from `123`** and the admin password changed from its seeded default. This is currently the blocking item for external hosting.
- [ ] Department/role matrix reviewed (`src/data/constants.ts` → `getAllowedModules`) and spot-checked by logging in as a Finance manager, an HR manager, and one Employee.
- [ ] `deploy-check.ps1` → 0 FAIL.
- [ ] Both scheduled tasks registered: `FAC ERP Watchdog 3404`, `FAC ERP Nightly Backup`.
- [ ] Restore drill passed against the newest generation.
- [ ] Backup copied off-machine.
- [ ] `firewall.ps1` applied; if internet-facing, Caddy/HTTPS is up and 3404 is localhost-only.
- [ ] Notifications actually delivered (task #95 — event-finance notification delivery has open defects; verify before relying on approvals by mail).

## 11. Operations

**Logs** (`logs\`, auto-rotated at 20 MB by the launcher and the backup script):

| File | Contents |
| --- | --- |
| `erp-3404.out.log` | server stdout, including live request lines |
| `erp-3404.err.log` | server stderr / stack traces |
| `erp-3404.launcher.log` | launch decisions, build result, health outcome |
| `backup.log` | each backup generation and pruning |

**Watchdog**: `watchdog-erp-3404.ps1`, every minute as SYSTEM. It calls `/api/health`; if the endpoint fails it restarts through the launcher (which is single-instance safe). If you are doing maintenance and don't want an automatic restart, disable the task rather than killing node.

**Restart without a rebuild** (e.g. after a `src/lib/db.ts` change already built, or to clear memory):

```powershell
powershell -ExecutionPolicy Bypass -File .\run-erp-3404.ps1
```

(the running instance is left alone unless you pass `-Rebuild`; to force a clean restart, stop the listener pid shown by the command in section 2 first).

**Rolling back code**: there is no CI and no remote, so roll back with git locally and rebuild:

```powershell
git log --oneline -15
git stash            # if the tree is dirty - never reset --hard on this box
git checkout <good-sha>
powershell -ExecutionPolicy Bypass -File .\run-erp-3404.ps1 -Rebuild
```

**Rolling back data**: restore the newest pre-incident generation (section 9), or the `erp.before-restore-*.db` safety copy.

## 12. Scaling and known limits

- ~25–30 concurrent users is the practical ceiling for this architecture (whole DB in RAM, file rewrite per save, single process).
- Two instances of the app must never share one `erp.db`. To gain concurrency, replace sql.js with a server-side driver (`better-sqlite3` in WAL mode, or Postgres) behind the same route handlers — that is a code change, not a config change.
- `.next` is build output; do not edit it. `.qoder`, `shots`, ad-hoc `scripts/smoke-*.mjs` are dev tooling, not part of the deployed surface.
- The `next dev` line in `agents.md` is regenerated by the dev server; committing it with your work keeps the tree clean, and removing it only re-creates the change.

## 13. Dev cache cleanup

The Turbopack dev cache (`.next/cache`, about 600 MB) and the design-check build (`.next-check`, about 300 MB) grow while you develop. Clear them when disk space is low.

Rules:

- Stop the dev server on port 3405 first. The script refuses to run while it is up.
- Do not delete `.next` itself, `node_modules`, `src`, `data`, or any other folder.

Run:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\clean-dev-cache.ps1
```

The script removes only `.next/cache` and `.next-check`. The cache rebuilds on the next `npm run dev`, so the first start after cleaning is slower.
