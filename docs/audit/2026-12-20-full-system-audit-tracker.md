# Fujairah Adventure ERP — Full-System Audit Tracker

Started: 2026-12-20 · Mode: read-only audit, then approved phased fixes (owner's 11-phase plan, section 17).
Reuses the UI/UX audit from the same day: `docs/audit/2026-12-20-ui-ux-audit.md` as the UI/UX layer (sections 3, 5, 6 of the mandate).

## Open decisions (blocking fixes, not the audit)

- [ ] **WIP handling**: verify + commit the uncommitted changes (19 modified, 5 new files) as the audit baseline — recommended — or audit as-is?

## Phase status

| Phase | Scope | Status |
|---|---|---|
| 1 | Complete codebase audit | **done** — all 3 explorers complete, findings consolidated below |
| 2 | Bug + missing-feature registers | in progress — this tracker is the register; owner review next |
| 3 | Critical security / data-integrity fixes | blocked on owner approval (batch proposed) |
| 4 | Consolidate duplicates | pending — 12 duplicate clusters identified (F-D1..F-D12) |
| 5 | Backend & API repairs | pending |
| 6 | Department workflows | pending |
| 7 | UI/UX standardization | pending — same-day UI/UX audit is the input |
| 8 | Missing approved features | pending |
| 9 | Cross-department automation | pending |
| 10 | Testing & optimization | pending |
| 11 | Deployment docs | pending |

## Explorer dispatches (Phase 1)

- Frontend inventory — ses_d6b0c835effeZaFBIxfzratwUC
- Backend & DB inventory — ses_d6b0c835affekP64A93osbg15C
- Security & quality scan — ses_d6b0c8353ffe0OXVc9ZAEsKhDC

## Finding registers (filled as results arrive)

### Backend & DB inventory (explorer 2 — complete, 2026-12-20)

**Architecture facts:** 144 API route handlers. DB = sql.js (SQLite WASM, in-memory), file at `data/erp.db`, whole image re-exported on every write. ~150+ tables, no migration tool (idempotent DDL on every open). Custom HMAC token auth (12h access / 30d refresh), bcrypt-12 passwords, TOTP MFA, per-route `authenticate()`/`authenticateCsrf()` guards with department gating. Background jobs: BioCloud sync (15 min) + approval SLA sweep (30 min).

### P0 — Critical

- **B-P0-1 · Data-loss race (DB):** sql.js last-writer-wins — every write re-exports the whole in-memory image; concurrent route bundles can clobber each other between mtime polls (`src/lib/db.ts:36-79,173`). Financial/inventory transactions can silently vanish. Impact: data integrity, all departments. Fix direction: single-writer process or real embedded DB (better-sqlite3) — needs owner decision, destructive-ish migration.
- **B-P0-2 · No global auth middleware:** auth is per-route `authenticate()` only; no `src/middleware.ts`. Any new route that forgets a guard is wide open (already happened to `api/email/send`). Fix: default-deny middleware with explicit public allowlist.

### P1 — High

- **B-P1-1 · Weak legacy password acceptance:** unsalted SHA-256 hashes still accepted at login (lazy upgrade only).
- **B-P1-2 · MFA secrets stored plaintext** in users table; TOTP secrets readable by any DB read.
- **B-P1-3 · Bootstrap password sharing:** hardcoded bcrypt hashes in `src/lib/legacy-users.ts`; several accounts (e.g. `admin`, `omar.zain`) share the same hash.
- **B-P1-4 · No input validation:** no zod/schema validation anywhere; `/api/data` bridge accepts arbitrary JSON rows; `upsert()` silently swallows errors (`catch { return false }`, `db.ts:1268`) — invalid writes fail without a 400.
- **B-P1-5 · `erp_roles` permission matrix is advisory only** — real enforcement is hard-coded role strings + dept regexes; configurable permissions mislead admins.
- **B-P1-6 · Static demo data as live fallback:** `src/data/*` (USERS, EMPLOYEES, INITIAL_ASSETS…) read directly by routes (seed, work-reports) — matches UI audit A3.

### P2 — Medium

- **B-P2-1 · CSRF coverage partial:** ~40 routes use `authenticateCsrf`; many writes (assets CRUD, ar/customers, receipts/allocate, work-reports actions, projects/workspace, my-tasks) rely on Origin/Referer check only.
- **B-P2-2 · `api/auth/login-users` leaks the full username list pre-auth** (rate-limited; roles stripped).
- **B-P2-3 · In-memory revocation denylist + rate limiter:** restart un-revokes all tokens; state lost across workers.
- **B-P2-4 · 26 components still write localStorage** for register-like state; divergence risk vs server rows.
- **B-P2-5 · Foreign keys only on survey tables;** everything else is loose TEXT ids — no referential integrity.

### P3 — Low

- WAL pragma ineffective for in-memory sql.js; JSON-blob `data` columns duplicating scalar mirrors; no idempotency keys on money-adjacent POSTs.

### Frontend inventory (explorer 1 — complete, 2026-12-20)

**Architecture fact (changes several mandate assumptions):** the app is effectively a **single-page app**. `src/app` has only 3 real routes — `/` (the whole ERP shell via `ClientApp.tsx`), `/survey/[id]` (public survey page), `/assets/view/[assetId]` (QR detail page). All "routes" like `/finance/...` are **virtual client routes** in `src/lib/erp-routes.ts`, with a fallback rewrite in `next.config.js`. Consequences: no per-page server rendering/authorization surface, deep links only work through the client router, and the two real non-`/` pages are localStorage-backed (see F-P2-2).

**Nav structure:** master registry `src/data/constants.ts` (`NAV_ITEMS`) + per-department `*-navigation.ts` files; sidebar dedupes via `DUPLICATE_MODULE_IDS` + `DEPARTMENT_DUPLICATES` (12 departments, ~25 system tools).

**Duplicate register (Phase 4 input):**
- F-D1 · Two LPO modules: `LPOSystem.tsx` vs `LPOManagementSystem.tsx`
- F-D2 · Four letter screens: `OfficialLetters` / `OutgoingLetters` / `FACOfficialLetters` vs `AdminOutgoingV2`+`AdminFacLettersV2`
- F-D3 · Finance V1/V2 split: `FinanceDashboard`+V2, V2 pages delegating to legacy `FinancialStatements.tsx`/`Accounting.tsx` ("Open legacy")
- F-D4 · HR V1/V2 split: two dashboards alongside V2; recruitment V2 defers candidate list to legacy view
- F-D5 · `assets/legacy/AssetsLegacy.tsx` alongside new assets pages
- F-D6 · System-tools doors duplicating department pages (by design, visibility-gated)
- F-D7 · 6 Strategy KPI filter pages duplicating KPI catalogue tabs (routable, off-menu)
- F-D8 · Strategy legacy views (operations, improvement, excellence, digital, innovation, maturity, compliance, evidence) routable, off-menu
- F-D9 · Finance hidden-but-routable screens (petty cash, purchase requests, LPO docs, project budgets)
- F-D10 · HR described twice in `constants.ts` and `hr-navigation.ts` with different id schemes
- F-D11 · Three disabled marketing landing-page files (delete)
- F-D12 · Events under Marketing vs own door (intentional, keep)

**Proto/sample-data architecture:** 29 generated files in `src/components/proto/generated/` (56–85 KB each) contain hardcoded sample data; `ProtoPage`/`AssetsLiveProto` strip figures at render time. `hr-proto/generated/leave.ts` same pattern. `proto-v2/` is the clean new generation (real data, CSS only). UI audit A3 (sample names in HR Employees, asset sample rows) maps to these generated files still being reachable.

### New findings from frontend (added to registers)

- **F-P2-1 · Virtual routing = no real URLs:** every page shares one document; browser back/forward, deep links, and per-route code splitting depend entirely on client router correctness. Not a bug today, but constrains "page-by-page" testing and SEO/per-route auth. P2 (architecture note, owner decision if anything is done).
- **F-P2-2 · `/survey/[id]` and `/assets/view/[assetId]` are localStorage-backed** — the only two real routes outside the SPA shell; data there doesn't live in the server DB. P2.
- **F-P3-1 · Dead marketing files** (`(marketing)/page.tsx.disabled`, `marketing/page.tsx.disabled`, `marketing/page.tsx.landing-off`) — delete (same as S-P3-1).

### Security & quality scan (explorer 3 — complete, 2026-12-20)

Scale: 144 API routes, 424 components, 155 Vitest test files. Overall hygiene unusually strong: env-only secrets, central auth + table policy, structural auth-coverage test (`ApiAuthCoverage.test.ts`), DOMPurify-sanitized rich text by default, disciplined uploads (size cap, MIME, UUID filenames, path-traversal guards).

### P0 — Critical
(none new — B-P0-1 DB race and B-P0-2 no-middleware stand)

### P1 — High
(none new beyond B-P1-* — see new SQL-key injection under P1 below, promoted)

- **S-P1-1 · SQL injection via JSON object KEYS** (upgrades concern level of B-P1-4): user-controlled keys interpolated into SQL — `src/lib/db.ts:1315-1316` (`INSERT INTO "${table}" (${keys…})` from `/api/data` POST body), `api/ap/invoices/[id]/route.ts:324`, `api/ar/invoices/[id]/route.ts:105` (setClause from `Object.keys(updates)`). Tables allowlisted, values bound, but keys wrapped unescaped → break-out possible. **Fix: key regex whitelist `/^[A-Za-z_][A-Za-z0-9_]*$/` — small, non-destructive, do first.**

### P2 — Medium

- **S-P2-1 · Bootstrap accounts share password hash** (`admin` + `omar.zain` identical hash in `legacy-users.ts`) — rotate, de-dup. (Same root as B-P1-3.)
- **S-P2-2 · Unsanitized `dangerouslySetInnerHTML`** at `src/components/modules/administration/AdminConsole.tsx:555` (renders `c.text` raw).
- **S-P2-3 · Duplicated local `requireAuth`** in `api/payroll/route.ts:18` and `api/crm/route.ts:14` — drift risk vs central `lib/auth.ts`; consolidate.
- **S-P2-4 · `login-users` pre-auth username enumeration** (same as B-P2-2).

### P3 — Low

- Dead files `src/app/marketing/page.tsx.disabled` / `.landing-off` inject raw HTML — delete.
- `USE_PROTO_DASHBOARD` flag in `proto/registry.ts:39` would re-expose sample-figure dashboards (currently false) — guard/remove.
- Date-fragment SQL interpolation in it/destination/events routes (server-computed, not user-reachable) — parameterize opportunistically.
- `tls.rejectUnauthorized:false` in `src/lib/email.ts:45` — comment/justify.
- Only 1 real TODO in the whole codebase (`asset-notifications.ts:696`).