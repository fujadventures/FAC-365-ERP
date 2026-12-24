<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Repo guide (FAC 360 ERP)

Bilingual Next.js 16 + React 19 + TypeScript ERP; SQLite via **sql.js** (WASM, file-backed). Permanent owner rules live in `CLAUDE.md` (it `@AGENTS.md`-includes this file) — read both before any task. Shell is Windows PowerShell.

## Ports & servers (do not guess)

- `npm run dev` → **3405** (not 3000). Production launcher `run-erp-3404.ps1` serves **3404** — never run it, never stop the 3404 server, deploy only with the owner's explicit OK.
- Test/preview instances: copy `data/erp.db` to a temp dir, then run with `ERP_DATA_DIR=<copy>\data` + `NEXT_DIST_DIR=.next-check` + `npx next start -p 3406`. Without `NEXT_DIST_DIR` in the server's own environment it silently serves the old `.next` build.
- `TOKEN_SECRET`/`CSRF_SECRET` are required from `.env.local` (see `.env.example`). `node scripts/dev-login.mjs <username>` mints a test session token (refuses when `NODE_ENV=production`).

## Checks (exact order that matters)

1. `npx tsc --noEmit` — must be clean. There is **no lint script**; don't suggest eslint.
2. `npx vitest run` — suite is scoped to `src/__tests__/**` with `maxWorkers: 6` (unbounded forks silently skip files). **Known baseline: 46 failed / 4620 passed (2026-12-22)** — compare against the baseline; pre-existing failures are not yours.
3. `NEXT_DIST_DIR=.next-check npx next build` — never build into `.next` (that's the live prod build).
4. Browser check on the 3406 copy server, then `python scripts/build-page-registry.py` (regenerates `docs/page-registry.md` after any page/route change).

## Database rules

- **Never write to the live `data/erp.db`** — tests and browser checks run against a copy via `ERP_DATA_DIR`. Vitest makes its own temporary copy for each run (`src/__tests__/global-setup.ts`), and `setup.ts` stops any test file that would open the live folder.
- Schema changes are **additive only** (`CREATE TABLE IF NOT EXISTS` / `addColumnIfMissing`) inside `ensureProjectSchema`/`ensureAdminSchema` in `src/lib/db.ts`, which run on every `openDatabase()`.
- A new table needs **two** registrations in `src/lib/table-access.ts` or `/api/data` answers 400 "Invalid table": the `BRIDGE_TABLES` array *and* the `departmentRules` map.
- sql.js gotcha: the type is `import type { Database as SqlJsDatabase } from 'sql.js'` — `SqlJsDatabase` is not a named export.

## API route conventions

- Mutating routes: `authenticateCsrf` from `@/lib/auth` (GET can use `authenticate`); fail with 403 role / 400 body / 409 status-conflict; write exactly one audit line (`writeAudit`) plus one domain activity line per action; idempotency via a client `operationId` checked against audit `details` (`op:` scan).
- Read routes go through `/api/data?table=<name>` (bridge above); tables not in the bridge (e.g. finance allocations) have their own governed routes like `/api/projects/finance` — don't add them to the bridge reflexively.

## UI / design

- Approved HTML designs (`docs/design/` mirror + the Desktop "erp design" folder) are **read-only** sources of truth; `docs/page-registry.md` lists every page's KPIs/tabs/columns. Never duplicate a page or redesign one without owner permission.
- New pages follow the PageV2 pattern: one config object into `PageV2` inside `ProtoV2` (shadow-root shell); see `src/components/modules/projects/*V2.tsx` and `src/components/modules/it/TicketsV2.tsx` for current examples. `config.onRefresh` is a config field, not a prop; KPI arrays are exactly 6.
- `src/components/proto-v2/generated/css.ts` is generated (`node scripts/gen-proto-v2-css.mjs`) — never hand-edit.

## Work ledger & plans

- Approved plans live in `docs/superpowers/plans/`; per-task progress is appended to `.superpowers/sdd/<plan>/progress.md` (no git commits unless asked).
- Uncommitted WIP often exists in this tree (sidebar rework, sample-data cleanup) — investigate before deleting or overwriting; commit nothing without being asked.
