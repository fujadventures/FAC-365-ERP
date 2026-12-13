# ERP Redesign, All Departments — Master Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task, with the department plan it points to. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the body of every department page in the ERP with the approved `-new` prototype design, on real server data, without deleting an old view, a record, a permission check or a test.

**Architecture:** One shared shell (`ProtoV2`, done) puts the prototype's own stylesheet in a shadow root. One shared layout (`PageV2`) draws header, KPI tiles, chips, table card, drawer and form. Each page is a config object, not a new component. The app keeps its own sidebar and top bar. Old components stay in `src/components/modules/` and stay reachable by URL.

**Tech Stack:** Next.js 16, React 19, TypeScript, vitest + Testing Library, sql.js tables through `useServerDataset`, puppeteer screenshots in `scripts/`.

**Specs:** `docs/opencode-<dept>-brief.md` (one per department) and the per-page configs in `design-mockups/prototype-v2/_build/specs_new/*.py`. Design source of truth: `design-mockups/prototype-v2/NN-Dept--page-new.html` plus `assets/base.css`, `assets/v2.css`, `assets/v2.js`.

## Global Constraints

- Brand colours only: `#A75623`, `#5E5555`, `#4A4A33`, `#004D72`, `#D3D1C5`, `#252525`; critical `#8E2A1F`.
- Text 12px minimum, contrast 4.5:1, SVG icons only, visible keyboard focus, `aria-label` on icon-only buttons.
- Light mode only. RTL out of scope.
- Money AED, 2 decimals stored, shown `AED 12,400`.
- Every approve / reject / pay / post writes an activity record.
- Keep every permission check in `src/lib/table-access.ts`.
- Real data only. A feature with no data path gets a manual path and a `coming soon` note, never fake rows.
- Do not delete old components, tables, records or tests. Do not commit until the owner reviews.
- Sidebar changes only after the replacement page works; old ids stay aliased.

## Departments and their pages

| Dept | Prototype pages (`-new`) | Brief | Spec |
|---|---|---|---|
| Finance | 12 + dashboard | `docs/opencode-finance-brief.md` | `finance_new.py`, `finance_more.py` |
| HR | 12 + dashboard | `docs/opencode-hr-brief.md` | `hr_new.py` |
| Projects | 12 + dashboard | `docs/opencode-projects-brief.md` | `projects_more.py` |
| Assets | 10 + dashboard | `docs/opencode-assets-brief.md` | `assets_new.py`, `assets_more.py` |
| IT | 10 + dashboard | `docs/opencode-it-brief.md` | `it_more.py` |
| Marketing | 11 + dashboard | `docs/opencode-marketing-brief.md` | `marketing_more.py` |
| Events | 10 + dashboard | `docs/opencode-events-brief.md` | `events_more.py` |
| Destinations | 10 + dashboard | `docs/opencode-destinations-brief.md` | `destinations_more.py` |
| Exploration | 11 + dashboard | `docs/opencode-exploration-brief.md` | `exploration_more.py` |
| Strategy | 9 + dashboard | `docs/opencode-strategy-brief.md` | `strategy_more.py` |
| Training | 10 + dashboard | `docs/opencode-training-brief.md` | `training_more.py` |
| Administration | 9 + dashboard | `docs/opencode-administration-brief.md` | `admin_new.py` |

127 prototype pages in total. Every one maps to a `PageConfig`.

## Shared foundation (one time)

- [x] `scripts/gen-proto-v2-css.mjs` — regenerate `src/components/proto-v2/generated/css.ts` from the prototype sheets; font URLs point at `/fonts/`.
- [x] `src/components/proto-v2/ProtoV2.tsx` — shadow root + portal; test `src/__tests__/proto-v2.test.tsx` passes.
- [ ] `src/components/proto-v2/types.ts` — `PageConfig`, `Column`, `Kpi`, `Chip`, `RowAction`, `FormField`.
- [ ] `src/components/proto-v2/PageV2.tsx` — header, KPI row, notes, table card, table, drawer, form modal. Behaviour copied from `assets/v2.js`.
- [ ] `src/lib/local-migrate.ts` — one-time `localStorage` → server upload used by every department.
- [ ] One demo page rendered through `PageV2` and screenshot-checked against its prototype.

## Department order and task shape

Do the departments in this order, because each reuses the previous one's config shapes:

1. Finance — full plan already written: `docs/superpowers/plans/2026-12-12-finance-redesign.md`.
2. HR — `src/components/modules/hr/` already uses the design language; move its pages onto `PageV2`.
3. Assets — the biggest page count with existing server tables (`/api/assets/*`).
4. Projects.
5. Administration.
6. IT, Marketing, Events, Destinations, Exploration, Strategy, Training.

Each department gets this task shape:

- **Task A: data.** For every page, name the server table and the API route that already holds the rows. If a list lives only in `localStorage`, move it onto `useServerDataset` with `migrateLocalOnce`.
- **Task B: configs.** One `pages/<dept>/<page>.ts` per prototype page: columns, `hide`, KPIs (6), chips with counts, filters, buttons, `flow`, `acts`, `form` fields — copied from the department's spec `.py`.
- **Task C: wiring.** `Stack[dept]V2` maps view id → config, fetches rows, renders `PageV2`. Old branches in the module component stay as fallback.
- **Task D: sidebar.** New entries only for pages that work; old ids aliased.
- **Task E: checks.** `npx tsc --noEmit`, `npx vitest run`, prototype vs app screenshot at 1440px, empty-state check, permission check for a user without the department right.

## Checks after every task

1. `npx tsc --noEmit` — no new errors.
2. `npx vitest run` — all pass (baseline ~4,349; changing a test needs a stated reason).
3. `node scripts/app-shot.mjs <route> <out.png> 1440 900` against `node scripts/proto-shot.mjs <prototype.html> <proto.png>`.
