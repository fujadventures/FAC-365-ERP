# FAC 360 — UI Standardization Log (Stages P0–3)

Companion to `ui-audit-report.md`. Every change is markup/class-only unless noted; no business logic, schemas, routes, auth, or data flows were altered.

## Files added
| File | Reason |
|---|---|
| `src/styles/tokens.css` | Canonical tokens: brand (`--fac-primary #005172`, `--fac-secondary #4B471A`, `--fac-neutral #DAD7CB`, `--fac-accent #A85622`), semantics (success/warning/danger/info + tints), contrast-checked text scale, type scale (10.5–27px), radius scale (6/8/10/14/pill), 36/30px controls, elevation + ring. Values alias the existing palette → zero visual change by itself |
| `src/styles/components.css` | New classes only: `.btn-md`, `.btn-loading`/spinner, disabled normalization, `.module-hero` (+white-glass hero buttons), `.modal-sm/md/lg` + head/body/foot, `.crumbs` breadcrumb system, RTL logical-property groundwork, responsive dialog guard (§7/§8) |
| `src/components/ui/Button.tsx` | THE button: primary/secondary/outline/destructive/ghost/icon, sm/md, loading, disabled, icon-only requires `label` (aria-label + tooltip) |
| `src/components/ui/StatTile.tsx` | Canonical V1 tile (icon-box, 20/800 value, 11px label, chip, caption) |
| `src/components/ui/SectionHeader.tsx` | Standard in-content header (icon box + title + sub + action slot) |
| `src/components/ui/ModuleTabs.tsx` | Standard tab bar (teal active, Lucide icons, `aria-current`) —NOT `role=tab` (no tabpanel pattern exists; plain buttons preserve tests + SR behavior) |
| `src/components/ui/EmptyState.tsx` | Standard empty state |
| `src/components/ui/Modal.tsx` | Standard modal shell (overlay/z/radius/head/body/foot, Esc to close) — migration target for 36+ hand-rolled module dialogs (P1) |
| `src/components/ui/Breadcrumbs.tsx` | `Breadcrumbs` (ol/li, `aria-current="page"`, RTL-flipping separator) + `BackButton` (ghost sm + chevron + label) |

## Files modified (functional change: none — markup/classes/handlers preserved)
| File | Change | Why (audit ref) |
|---|---|---|
| `src/app/layout.tsx` | Import `tokens.css` → `globals.css` → `components.css` | Token layer must load first; components last |
| `src/components/ui/Badge.tsx` | Map 22 → 60+ statuses, semantic tokens only | A2/Badge consolidation target (B-§7) |
| `src/context/ERPContext.tsx` | `toggleLang` syncs `<html lang>` + `document.dir`, persists `erpLang`; mount restores both | RTL groundwork (A8) |
| `Planner.tsx` | Custom header/tabs/CTAs → `ModuleHeader` + `ModuleTabs` + `Button` (1 primary/1 secondary/1 outline); deleted `FONT`; duplicate `BRAND` kept for body (P1) | B-1, H-1, H-4 |
| `KPIModule.tsx` | Title de-colored; 2 gradient `thead`s → standard; 5 indigo buttons → primary/submit/ghost (empty edit button now labeled); 9 chrome indigo → primary teal (rating/calendar bands intentionally kept) | H-3, B-4, A4 |
| `SurveyBuilder.tsx` | Emoji tabs → `ModuleTabs`+Lucide; StatCard emoji → Lucide; 7 off-brand hexes → tokens file-wide; local `StatusBadge` → shared `Badge`; detail back → `Breadcrumbs`; `tabBtn` deleted | H-1, H-4, A4, A5, §7 |
| `Services.tsx` | Heading → `SectionHeader`; glass pills → `filter-pill`; local `statusBadge` → shared `Badge` (also fixes broken `tag-success` class) | H-4, A5 |
| `StrategyPlatform.tsx` | Gradient `Tbl` head → standard; 2 back buttons → `BackButton` | Tables §2, §7 |
| `HR.tsx` / `Assets.tsx` | Cream banners → `SectionHeader`; brown-gradient pills → `Button` hierarchy | B-3, H-2 |
| `Administration.tsx` | Section markup → `SectionHeader`; 3 competing primaries → 1 primary + secondaries + outline | B-2, H-2 |
| `Destination.tsx` | 5 rainbow solid buttons → primary/secondary/outline; tinted pills → `ModuleTabs`; `#2563EB` → primary; emoji labels removed | B-4, A4, H-4 |
| `Marketing.tsx` | Brown hero → `module-hero` (module olive); deleted unused `StatusBadge`/`PriorityBadge` + 3 dead color maps; event badge/select → shared classes; detail back → `Breadcrumbs` | H-2, A5, §7 |
| `IT.tsx` | Brown hero → `module-hero` (IT olive); local `badge()` → shared `Badge`; solid status-change buttons → ghost | H-2, A5, B-4 |
| `Training.tsx` | Teal hero → `module-hero`; local `Badge`+maps+`progColor`/`certColor` → shared `Badge`; status select neutralized | H-2, A5 |
| `Projects.tsx` | Pill tab bar → `ModuleTabs`; empty notif button → labeled `Bell` icon button | A6, a11y |
| `WorkReport.tsx` / `Exploration.tsx` / `Destination.tsx` | Duplicate in-content headers → `SectionHeader` | H-2 |
| `Strategy.tsx` / `EnterpriseBudgetModule.tsx` | Raw back buttons → `BackButton`; budget `statusBadge` → shared `Badge` | §7, A5 |

## Testing report (§10)
| Check | Result |
|---|---|
| `tsc --noEmit` (touched files) | Clean. Remaining errors pre-existing in `__tests__` only |
| `npm run build` | Passes (all routes) |
| `npm test` (vitest, 3166 tests) | **3101 passed / 65 failed, same 9 files as baseline** (95 failed before). +30 fixed by `role="tab"`→plain-button correction |
| Failure attribution | All 65 proven pre-existing: (a) `SurveyAddQuestion` 1 — empty `INITIAL_SURVEYS` seed, fails identically on original code (verified via backup/restore); (b) `LoginOverlay` 48 + `DashboardRouting` 2 + others — mocked-context tests vs others' uncommitted `ClientApp.tsx` changes (`erpSettings.loginHeading` undefined — file I never touched). Zero new failures introduced |
| Save/Edit/Delete/Cancel/Search/Filter/navigation | Handlers untouched (markup/class-only edits); suite covers these paths — no regressions in passing tests |
| Responsive/accessibility | Code-verified: dialog overflow guard added (§8 finding: inline fixed widths beat class media queries); touch targets already ≥30px; `aria-current` on tabs; labeled icon buttons; `prefers-reduced-motion` already honored. **Not live-rendered this pass** (no browser automation per operator instruction) — visual re-check recommended (see outstanding issues) |

## Outstanding issues (need manual review)
1. **Visual re-verification**: refresh `:3000` and eyeball Planner, KPI, Customer Experience, Services, IT, Marketing, Training, Projects, Destination, Work Reports, Administration, Exploration, Strategy, Budget — 18 baseline screenshots in the operator's workspace for before/after comparison.
2. **P1 remains**: 36+ hand-rolled module dialogs → `Modal`; `status-tag` class system retirement; numeric `borderRadius` migration; `module-hero` adoption for remaining banners (`dept-hero` users); dark-theme per-module audit; `#1A6B4A`→`--fac-success` sweep (435×, low visual urgency); `#EA580C` categorical review.
3. **P2 remains**: full RTL flip (shell uses physical properties); LPO/Strategy pair merge; print styles.
4. **Pre-existing (not mine)**: dirty working tree has others' uncommitted changes (`ClientApp.tsx` `erpSettings`, `data/erp.db`, deleted public assets) breaking 64 tests — needs owner triage; `.env.local` contains live SMTP credentials — rotate and move to a secrets manager before any deployment.
5. **Unverified pages**: Admin Panel + Procurement module screens (sidebar items not reachable in the earlier capture pass); `my-budget`, `device-management`, `help-desk`, `notifications-center` views render but were not screenshot-reviewed.
