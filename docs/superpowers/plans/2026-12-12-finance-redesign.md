# Finance Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Finance one shared page layout and 13 pages that match the approved `-new` prototype, on real server data, while every current Finance view stays reachable and no record is lost.

**Architecture:** One React layout (`PageV2`) renders header, KPI tiles, filter chips, table card and right drawer; each page is a config object (`columns`, `kpis`, `chips`, `actions`, `form`) like `_build/specs_new/finance_*.py`. The layout renders inside a shadow root that holds the prototype's own `base.css` + `v2.css` unchanged, and the markup uses the prototype's own class names — so the design is exact, the app's styles cannot break it, and the two known CSS traps cannot reach it. The shadow root also means no selector translation, which is the main source of design drift. Old components stay in `src/components/modules/`, still reachable at their old URLs; only the sidebar entries change once the replacement page works.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind v4 (existing), sql.js server tables via `use-server-dataset`, vitest + Testing Library, puppeteer screenshots (`scripts/app-shot.mjs`, `scripts/proto-shot.mjs`).

**Spec:** `docs/opencode-finance-brief.md` (mirror of `C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\03-Finance\opencode-finance-brief.md`). Design source of truth: `design-mockups/prototype-v2/` (`03-Finance--*-new.html`, `assets/base.css`, `assets/v2.css`, `assets/v2.js`, `_build/specs_new/finance_new.py`, `finance_more.py`).

## Global Constraints

- Brand colours only: `#A75623`, `#5E5555`, `#4A4A33`, `#004D72`, `#D3D1C5`, `#252525`; critical `#8E2A1F`.
- Text 12px minimum, contrast 4.5:1, SVG icons only (no emoji), visible keyboard focus, `aria-label` on icon-only buttons.
- Light mode only. Arabic/RTL out of scope.
- Money: AED, 2 decimals stored, shown as `AED 12,400`.
- Every approve / reject / pay / post writes an activity record (who, what, when).
- Keep every existing permission check in `src/lib/table-access.ts`. No Finance right means no amounts, no approve, no pay.
- Never change posted ledger entries, payments or VAT figures to make a screen match.
- Show real records only. Sample rows from the spec show shape, not data.
- Do not delete old Finance components, tables or user data. Old views stay reachable by URL.
- Do not `git commit` until the owner reviews.
- Scope the new CSS so two existing traps do not hit it: `#content [class*="card"]` override and the global `button:not(.mng-item)` pill rule. Hide `ModuleHeader` on rebuilt pages.

## File Structure

- Create `scripts/gen-proto-v2-css.mjs` — reads `design-mockups/prototype-v2/assets/base.css` and `v2.css`, rewrites `url(FuturaCyrillic*.ttf)` to `/fonts/FuturaCyrillic*.ttf`, writes `src/components/proto-v2/generated/css.ts`.
- Create `src/components/proto-v2/generated/css.ts` — generated; do not edit.
- Create `src/components/proto-v2/ProtoV2.tsx` — shadow root + `createPortal` children, injects the generated CSS, applies the `FAC` font and page background.
- Create `src/components/proto-v2/PageV2.tsx` — the one layout: header, KPI row, notes slot, table card (chips + filters + buttons), table, drawer, form modal.
- Create `src/components/proto-v2/types.ts` — `PageConfig`, `Column`, `Kpi`, `Chip`, `RowAction`, `FormField`.
- Create `src/components/modules/finance/pages/*.ts` — one config per page (13), typed by `PageConfig`.
- Create `src/components/modules/finance/FinanceV2.tsx` — maps `FinanceView` → config, fetches rows, keeps old views for untouched ids.
- Modify `src/data/finance-navigation.ts` — new 13 entries + Settings, behind the same `FinanceView` union with old ids kept as aliases.
- Modify `src/components/modules/Finance.tsx` — delegate rebuilt ids to `FinanceV2`, keep existing branches as fallback.
- Modify `src/app/ClientApp.tsx` only if routing needs the new ids.
- Test: `src/__tests__/proto-v2.test.tsx`, `src/__tests__/finance-pages.test.tsx`, `src/__tests__/finance-nav.test.ts`, `src/__tests__/finance-drawer.test.tsx`.

## Review Focus

- A Finance user without approve rights opens a page: amounts must be hidden and action buttons absent, not disabled-looking.
- An over-budget request: approve must fail with a clear message until a budget transfer exists.
- A list still cached in `localStorage` (`fin_wf_reqs_v2`, `fin_petty_v3`, `LPOSystem` `WF_KEY`): first load after the change must upload once, with no duplicate and no lost row.
- Empty data: every page shows an empty state, not a blank table and not sample rows.
- Narrow window (1024px) and 1440px: table scrolls inside its card, KPI row wraps, no clipped header button.

---

### Task 1: The shadow-root shell and its CSS

**Files:**
- Create: `scripts/gen-proto-v2-css.mjs`, `src/components/proto-v2/generated/css.ts`, `src/components/proto-v2/ProtoV2.tsx`
- Test: `src/__tests__/proto-v2.test.tsx`

**Interfaces:**
- `ProtoV2({ children, label }: { children: ReactNode; label: string })` renders the children inside the prototype stylesheet scope.
- Produces: `export const protoV2Css: string` from `generated/css.ts`.

- [ ] **Step 1: Write the failing test** — mount `ProtoV2` with a `<div className="head">`, assert the host element has a shadow root, that the root's `<style>` contains `--ocean:#004D72`, and that the child is inside the root, not the light DOM.
- [ ] **Step 2: Run it, expect FAIL** — `npx vitest run src/__tests__/proto-v2.test.tsx` (jsdom supports `attachShadow`).
- [ ] **Step 3: Implement** the generator (`node scripts/gen-proto-v2-css.mjs`) and the shell. Font URLs must point at `/fonts/`, which exists in `public/fonts/`.
- [ ] **Step 4: Run, expect PASS.** Run the generator and commit-free check `git diff --stat src/components/proto-v2/generated/css.ts`.
- [ ] **Step 5: Screenshot baseline** — `node scripts/proto-shot.mjs design-mockups/prototype-v2/03-Finance--payables-new.html /tmp/proto-payables.png`.

### Task 2: Types and the KPI + header slice of the layout

**Files:**
- Create: `src/components/modules/finance/types.ts`, `src/components/modules/finance/FinancePage.tsx`
- Test: `src/__tests__/finance-page.test.tsx`

**Interfaces:**
- Produces: `renderPage(config: FinancePageConfig, data: FinanceData)`; `Column = { key: string; label: string; kind: 'text'|'money'|'date'|'person'|'status'|'num'; hide?: boolean }`; `Kpi = { label: string; value: string; note: string; tone: 'ok'|'at'|'in'|'cr' }`.

- [ ] **Step 1: Failing test** — render with 6 KPIs, assert 6 tiles, title text, and that a `hide: true` column does not appear in the table header.
- [ ] **Step 2: Expect FAIL** (`Cannot find module`).
- [ ] **Step 3: Implement** header (icon tile, h1, purpose line, period + fiscal year selects) and the KPI row from `build_page`/`kpi_row` in `_build/build.py`.
- [ ] **Step 4: Expect PASS.**

### Task 3: Table card, chips, drawer

**Files:**
- Create: `FinanceDrawer.tsx`, extend `FinancePage.tsx`
- Test: `src/__tests__/finance-drawer.test.tsx`

**Interfaces:**
- `Chip = { label: string; count: number; filter: (r) => boolean }`; `RowAction = { label: string; to: string; confirm?: string }`; drawer props `{ row, columns, actions, flow, onAction }`.

- [ ] **Step 1: Failing test** — chip click filters rows by count; row click opens drawer; drawer shows a hidden column's value; an action calls `onAction(row, to)` once.
- [ ] **Step 2: FAIL.**
- [ ] **Step 3: Implement** chips, search, Filters/Export buttons, row cells (`person` → initials avatar, `status` → coloured tag, `money` → `AED 12,400`), `>` arrow, drawer with stage strip and actions.
- [ ] **Step 4: PASS.**

### Task 4: Server-backed lists (Phase 1 of the spec)

**Files:**
- Modify: `src/components/modules/FinanceRequestWorkflow.tsx`, `LPOSystem.tsx`, `Finance.tsx` (petty cash), `src/lib/db.ts` (only if a table is missing), `src/lib/table-access.ts`
- Test: `src/__tests__/finance-persistence.test.tsx`

**Interfaces:**
- Consumes: `useServerDataset` from `src/lib/use-server-dataset.ts`.
- Produces: one-time upload helper `migrateLocalOnce(key: string, table: string)` in `src/lib/local-migrate.ts` that marks the key `..._migrated=1` after a successful POST.

- [ ] **Step 1: Failing test** — with 2 local records seeded in `localStorage`, mount, flush, assert one POST of 2 rows and no second POST on remount; assert zero rows lost.
- [ ] **Step 2: FAIL.**
- [ ] **Step 3: Implement** the move for `fin_wf_reqs_v2`, `fin_petty_v3`, `LPOSystem` `WF_KEY`. Keep status names. Leave `finwf_dashboard` in the browser.
- [ ] **Step 4: PASS.** Two-user check by hand: create as user A, see as user B.

### Task 5: Requests page end to end (Phase 2)

**Files:**
- Create: `src/components/modules/finance/pages/requests.ts`; drawer actions; route id `requests`
- Test: `src/__tests__/finance-requests.test.tsx`

**Interfaces:**
- Consumes: Tasks 2-4.
- Produces: `requestConfig: FinancePageConfig` with types `Purchase|Payment|Petty cash|Expense claim|Asset`, budget-check bar, approval chain by amount, and `canApprove(row, user): {ok: boolean; reason?: string}`.

- [ ] **Step 1: Failing test** — chain: 4,000 → 1 step; 40,000 → 2 steps; 60,000 → 3 steps. Over-budget row → `canApprove` false with reason `budget transfer required`.
- [ ] **Step 2: FAIL.**
- [ ] **Step 3: Implement** the page + drawer actions writing activity records.
- [ ] **Step 4: PASS.**

### Task 6: Remaining pages, in the spec's order

**Files:** Create one config per page under `pages/`: `approvals.ts`, `procurement.ts`, `payables.ts`, `receivables.ts`, `banking.ts`, `budgets.ts`, `event-finance.ts`, `ledger.ts`, `vat.ts`, `fixed-assets.ts`, `reports.ts`, `settings.ts`; register in `FinanceRoutes.tsx`.

**Interfaces:** each file exports `const xConfig: FinancePageConfig`.

- [ ] **Step 1:** Copy columns, chips, KPIs, buttons, `flow` and `acts` from `finance_new.py` / `finance_more.py` for each page, keeping the real status strings from the server tables.
- [ ] **Step 2:** After each group of 3 pages run `npx tsc --noEmit` and open the page at 1440px next to its prototype screenshot.
- [ ] **Step 3:** Sidebar swap last: new 13 entries + Settings in `finance-navigation.ts`; old ids stay in the union and in `Finance.tsx` fallback.

### Task 7: Features the spec lists

- [ ] Budget check + chain (Task 5).
- [ ] Approvals inbox, bulk approve skips warned items.
- [ ] 3-way match with 2% tolerance, "Match problems" list blocks payment.
- [ ] Invoice OCR behind a manual path; mark the automatic part `coming soon` if `tesseract.js` is not wired.
- [ ] Payment run: pick due invoices, approve once, pay many.
- [ ] Receivables reminders 7/21/45 days, statements, e-invoice column.
- [ ] 13-week cash forecast, bank reconciliation checklist.
- [ ] Budget vs actual bars, transfer, freeze.
- [ ] Event Finance close checklist.
- [ ] Month-end close, recurring journals, no self-approval.
- [ ] VAT 201, CT 9% above AED 375,000, e-invoicing readiness.
- [ ] Scheduled reports.

Each item gets its own test file, `src/__tests__/finance-<feature>.test.tsx`.

### Task 8: Design QA gate

- [ ] `python .claude/skills/design-qa/scripts/finish_lint.py src/components/modules/finance --output json > /tmp/lint.json` — expect exit 0 or 2 with no inert handlers.
- [ ] Capture each rebuilt page at 320px and 1440px with `node scripts/app-shot.mjs ...`; run `rendered_audit.py`; contrast, target size and reflow must pass.
- [ ] State check: empty, error, long content per page in `states.csv`.
- [ ] `npx tsc --noEmit` and `npx vitest run` clean.

## Checks after every task

1. `npx tsc --noEmit` — no new errors.
2. `npx vitest run` — all pass (baseline ~4,349; update a test only for an intended change, and name it).
3. Prototype vs app screenshot at 1440px for the page just built.
