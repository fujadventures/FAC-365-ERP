# Fujairah Adventures — ERP & Survey Management Platform

A bilingual (English / Arabic) enterprise ERP for **Fujairah Adventures** (Fujairah's adventure-tourism authority). It bundles department management (Finance, HR, IT, Assets, Destination, Exploration, Training, Services, Administration, Projects, Procurement, Marketing, Strategy, Official Letters, Budget, Work Reports), a request/approval workflow, Microsoft 365 integration, and — the newest addition — a complete **Survey & Customer Experience Management** system with a builder, public survey pages and PDF report generation.

Built with **Next.js 15 (App Router)**, **React 19**, **TypeScript**, **sql.js** (SQLite-in-browser compiled to a local file), and **jsPDF** for PDF reports.

---

## Quick start

```bash
npm install
npm run dev          # development server on http://127.0.0.1:3405
npm run build
npm run start        # production server on http://0.0.0.0:3404
```

Your own `.env.local` is required for secrets (see [Environment variables](#environment-variables)).

### Demo accounts

| Username     | Password   | Role        |
| ------------ | ---------- | ----------- |
| `admin`      | `admin123` | Super Admin |
| `omar.zain`  | `123456`   | Manager     |

All seed users share password `123456`. Passwords are **not** stored in source: `src/data/users.ts` is a public profile list, and bcrypt hashes live in the server-only `src/lib/legacy-users.ts`. Set `ERP_ADMIN_PASSWORD` (min 8 chars) to rotate the bootstrap admin password without editing code. **Change every account password before real use.**

---

## How data flows

```
┌─────────────────────────────┐        ┌──────────────────────────────┐
│ /api/admin/* routes         │        │ /api/auth/* + /api/sync/*    │
│ Super-Admin console (SQLite │        │ Main ERP app    (SQLite      │
│  admin_users, menus, etc.)  │        │  erp.db via src/lib/db.ts)   │
└─────────────┬───────────────┘        └──────────────┬───────────────┘
              │ fetch(A)                                │ fetch(B)
┌─────────────▼──────────────┐        ┌─────────────── ▼─────────────┐
│ /super-admin               │        │ Main SPA                    │
│ SuperAdminApp.tsx          │        │ page.tsx → ClientApp.tsx    │
└────────────────────────────┘        │ modules/*.tsx → ERPContext  │
                                      └──────────────┬───────────────┘
                                                     │ localStorage keys:
                                                     │ cx_surveys, cx_responses,
                                                     │ erpUser, erp_audit, ...
```

**Two app surfaces, one browser:**

1. **Main ERP** (`/`) — single-page app driven by `src/context/ERPContext.tsx`. Login hits `POST /api/auth/check-creds` (validates against the Super-Admin DB table, falling back to static users). Sidebar shows only the modules your role/department is allowed, per `src/data/constants.ts` + `src/components/layout/Sidebar.tsx`.
2. **Super-Admin console** (`/super-admin`) — separate session (`sessionStorage`), server-authenticated via `/api/admin/auth/*`. Manages users, roles, menus, modules, departments, settings, workflows.

**Persistence is two-tier:**

- **Server-side** — a SQLite file `data/erp.db` (`src/lib/db.ts`, via sql.js). Used for admin console data, dashboard stats, `/api/data` and `src/app/api/sync/*` tables.
- **Browser-side (localStorage)** — many modules keep operational/UX data locally: surveys & responses (`cx_surveys`, `cx_responses` in `src/data/survey-data.ts`), marketing, training, work reports, asset ledger, exploration reports. **This data is per-browser and editable by whoever uses that browser.**

### Survey system data flow (end to end)

```
SurveyBuilder.tsx (Admin)                    SurveyReportPanel.tsx (Admin)
  create survey + questions   ─────────────▶  filters → buildReportData()
  save / publish                            (src/lib/survey-report.ts)
        │                                          │
        ▼                                          ▼
  localStorage: cx_surveys  ─────────────▶  SurveyReportPreview.tsx
        │                                   + reportToPdf() → jsPDF A4 PDF
        ▼
  /survey/[id] (public page)
        │  user visits live survey (status must be Published/Scheduled)
        ▼
  user answers → submit → response saved
        │   localStorage: cx_responses
        ▼
  Admin: Responses / Analytics / Dashboard tabs in SurveyBuilder
     (all stats computed from the same cx_responses data)
```

**Survey data lives entirely in localStorage.** The public page writes responses to the same browser that runs the admin panel — so what the admin sees in Analytics/Reports/PDF is exactly what users submitted *on that machine*. There is no cross-device survey sync yet.

---

## Architecture notes

- **`src/app/api/`** — Route Handlers. `admin/*` = Super-Admin console (server-authenticated), `auth/*` = login/session, `sync/*` = audit / notifications / requests, `email/send` = SMTP relay, `seed` = developer-only DB seeding. **`sync/*` and `email/send` currently have no auth guard — see Security.**
- **`src/components/modules/`** — one file per ERP module (Finance, HR, IT, …). Rendered by `ClientApp.tsx`'s module switch.
- **`src/components/modules/SurveyBuilder.tsx`** — full survey platform: dashboard, builder wizard (Basic Info → Questions → Logic → Appearance → Settings → Preview → Publish), responses, analytics, AI insights, departments, and the new **PDF Reports** tab.
- **`src/lib/`** — auth / CSRF / rate-limiter / admin-auth, `db.ts` (sql.js), email + M365, survey-report engine, pattern generator.
- **`src/types/survey.ts`** — shared survey/response analytics types.
- **`src/__tests__/`** — Vitest + Testing Library suite (run with `npx vitest`).

## Environment variables

Copy `.env.example` to `.env.local` and set real values:

| Variable       | Purpose                                   |
| -------------- | ----------------------------------------- |
| `SMTP_*`       | Outbound email (Office 365 SMTP works)    |
| `TOKEN_SECRET` | Signs session/CSRF tokens (HMAC-SHA256)   |
| `CSRF_SECRET`  | Signs client CSRF tokens                  |

`TOKEN_SECRET`/`CSRF_SECRET` fall back to random per-process values in dev — set them explicitly in production so sessions survive restarts.

## Running in production

The production server is the **compiled** app (`next start`), never `next dev`:
no stack traces, source maps, HMR websocket or file watcher are exposed.

```powershell
.\run-erp-3404.ps1              # build if needed, start, wait for /api/health
.\run-erp-3404.ps1 -Rebuild     # stop, rebuild, restart (deploy code changes)
.\start-production.ps1          # same, kept as the familiar entry point
```

- Listens on `0.0.0.0:3404`; its single-instance lock lives in `logs\erp-3404.launch.lock`.
- `watchdog-erp-3404.ps1` runs every minute and restarts on a dead port or three
  failed `/api/health` probes (registered as the scheduled task **FAC ERP Watchdog 3404**).
- `logs\erp-3404.launch.log` (launcher), `logs\erp-3404.out.log` / `.err.log`
  (server, rotated at 20 MB), `logs\app.log` (structured JSON errors).
- `/api/health` reports process uptime and a real `SELECT 1` against the database.

### Public access (HTTPS only)

`setup-duckdns.ps1` (run once, elevated) installs Caddy as a TLS reverse proxy on
80/443 in front of `127.0.0.1:3404`, refreshes the DuckDNS record every 5 minutes,
and scopes port 3404 to the local subnet. Do not expose 3404 directly to the
internet: passwords and bearer tokens would travel in clear text and `Secure`
cookies would be dropped.

### Backups

```powershell
npm run backup                  # data\backups\erp-YYYYMMDD-HHMMSS.db + employee-files zip
```

Keeps 14 database copies, 7 file archives, and rotates runtime logs above 20 MB.
`scripts\install-scheduled-tasks.ps1` (elevated) registers the nightly 02:00 run
together with the watchdog. `saveDb()` also writes atomically (temp file + fsync +
rename) and keeps a 10-minute `.bak`, so a crash cannot truncate `data\erp.db`.

## Testing

```bash
npx vitest run        # or npx vitest for watch mode
```

Coverage includes login/CSRF/MFA, notifications, email, documents, employee management, approval workflow, dashboard integration, and inventory/QR.

## Security posture

Fixed in the current codebase:

- No credentials in client code — passwords are bcrypt hashes in a server-only
  module, and `admin123` no longer appears in any client bundle.
- `/api/auth/users` (staff directory) requires a valid session; the sign-in screen
  is a free-text username field instead of a public employee dropdown.
- `/api/data` enforces per-table RBAC (payroll, finance, users, HR documents,
  audit evidence) and refuses credential columns in both directions.
- `/api/seed` is disabled unless `ALLOW_SEED=1`, and refuses to overwrite a
  populated database without `ALLOW_SEED_FORCE=1`.
- Access tokens last 12 hours (refresh 30 days), are bound to the account, and
  are revoked server-side on logout. CSRF tokens are bound to the same account.
- `/api/sync/*` calls are only made after sign-in and require a bearer token.
- Rich text is sanitised with DOMPurify before every `innerHTML` sink.
- `data\`, `*.db` and `logs\` are git-ignored; the live database is no longer tracked.

Still requiring operator action:

- Default passwords (`admin123` / `123456`) are known and should be rotated.
- Many modules keep operational data in `localStorage`, which is per-browser and
  editable by anyone with access to that browser profile.
- `npm audit` still reports dev-only advisories (vitest/vite/puppeteer chain);
  none ship in the production bundle.

A historical analysis lives in `docs/security-audit-report.md`. See the AGENTS.md system prompt for model-specific build guidance.

Running it in production — deploy, backup, restore drill, health checks and the
go-live checklist — is documented in `docs/erp-deployment-runbook.md`.