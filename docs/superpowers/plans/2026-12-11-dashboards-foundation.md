# Dashboards Foundation (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the prototype's look into the real ERP through the brand tokens, Glassy UI and six shared blocks, so ~21 dashboards and ~35 inner pages change together with no change in data or behaviour.

**Architecture:**
- **Tokens:** brand values change in the one existing token file (`src/styles/tokens.css`, `--fac-*`).
- **Glassy UI:** installed as new files under the registry's own folder, plus one provider and a theme sync in `ClientApp`.
- **Shared blocks:** each keeps its props and data logic. Only markup and CSS change, plus three small pure helpers that are tested on their own.

**Tech Stack:** Next.js 16.4, React 19.2, Tailwind 4.3, CSS Modules, Glassy UI via `shadcn@4.14.1`, lucide-react, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-dashboards-foundation-design.md`

## Global Constraints

- **Brand values:**

  | Token | Value |
  |---|---|
  | `--fac-primary` (Ocean) | `#004D72` |
  | `--fac-accent` (Desert Sunset) | `#A75623` |
  | `--fac-green` (Mountain Green, brand) | `#4A4A33` |
  | `--fac-ink` (Wadi Midnight) | `#252525` |
  | secondary text (Cave Stone) | `#5E5555` |
  | canvas and lines (Dune Mist) | `#D3D1C5` |

- **Status colours stay readable:**

  | Status | Light | Dark |
  |---|---|---|
  | success | `#1F6E43` | `#6CCB93` |
  | warning | `#7E5200` | `#E3B456` |
  | danger | `#A32A22` | `#F09088` |
  | info | follows `--fac-primary` | `#3E9FC4` |

- Text is never smaller than 12px (existing `tokens.css` rule). Every text/background pair is at least 4.5:1.
- No change to data, APIs, routes, permissions or what a metric counts. No invented numbers. A "vs period" value appears only where `buildDepartmentInsights` already produces one.
- Glass refraction (`glass-panel`, `glass-surface`) is used only on dashboard panels, the alert bar and the toolbar, plus one `glass-button` for the single primary quick action. Tiles, rows, pills and other buttons use plain CSS.
- Glassy UI files are new files only. Decline any CLI overwrite prompt for an existing file.
- Read `node_modules/next/dist/docs/` before any Next API not already in the edited file. Read `https://glassyui.com/components/<item>` before using an item.
- **No commits** (the owner has uncommitted work in these files). Task 0 backs up the files instead.
- Run all tests from the repo root. Baseline: the full suite passes (`npx vitest run`).
- UI/UX Pro Max checklist:
  - lucide SVG icons only
  - `cursor: pointer` on clickables
  - 150–300ms hover transitions
  - visible focus
  - `prefers-reduced-motion` and `prefers-reduced-transparency` honoured
  - layouts work at 375 / 768 / 1024 / 1440

## Review Focus

1. **A department with every metric at 0 or null:** the deck still shows the "No matching activity" hint and 6 tiles. There is no alert bar and no red dot. Test in Task 3 and Task 4.
2. **A dashboard with no `pending` and no `quickActions`:** those sections are absent and leave no empty headings or gaps. Test in Task 4.
3. **`openQueue` missing or returning false:** the alert bar has no button, and clicking a tile still opens the existing detail dialog. Test in Task 4.
4. **A status cell holding a non-string value** (number, null, a React node from `render`): it renders unchanged, with no pill. Test in Task 6.
5. **Dark mode toggled after load:** `data-lg-theme` follows it immediately, not only on reload. Test in Task 2.

---

### Task 0: Backup and baseline

- [ ] Copy these to `C:\Users\Arshed\AppData\Local\Temp\claude\s\717272921128\scratchpad\dash-backup\`, keeping relative paths:
  - `src/styles/tokens.css`, `src/app/globals.css`, `src/app/ClientApp.tsx`
  - `src/components/ui/EnterpriseDashboard.tsx` and `.module.css`
  - `src/components/ui/DepartmentKpiDeck.tsx` and `.module.css`
  - `src/components/ui/ModuleHeader.tsx`, `src/components/ui/PageActionBar.tsx`
  - `src/components/ui/DataTable.tsx` and `.module.css`
  - `components.json`, `package.json`, `package-lock.json`
- [ ] Run `npx vitest run > .superpowers/sdd/2026-12-11-dashboards-foundation/base.log`. Expected: all files pass. Record the counts in the ledger.

### Task 1: Brand tokens

**Files:**
- Modify: `src/styles/tokens.css` (brand core near lines 16–30, `body.dark` near line 111)
- Test: `src/__tests__/BrandTokens.test.ts`

**Interfaces:**
- Produces: `--fac-primary`, `--fac-accent`, `--fac-green`, `--fac-ink`, `--fac-text-2` (new, Cave Stone `#5E5555`), `--fac-canvas` (Dune Mist `#D3D1C5`), and the recomputed `*-deep`, `*-mid` and `*-tint` shades.
- Produces new glass tokens:
  - `--fac-glass-bg: rgba(255,255,255,.72)`
  - `--fac-glass-line: rgba(211,209,197,.7)`
  - `--fac-glass-shadow: 0 8px 24px rgba(37,37,37,.06)`
  - `--fac-radius-control: 10px`, `--fac-radius-card: 14px`, `--fac-radius-panel: 22px`
  - all of the above with dark values under `body.dark`
- Later tasks use only these names.

- [ ] **Step 1: Write the failing test** `BrandTokens.test.ts`. It reads `src/styles/tokens.css` with `fs`, parses `--name: value` pairs separately for the `:root` block and the `body.dark` block, and computes WCAG contrast with a small `contrast(a,b)` helper inside the test.
  - `uses the owner palette`:
    - root `--fac-primary` is `#004D72`
    - `--fac-accent` is `#A75623`
    - `--fac-green` is `#4A4A33`
    - `--fac-ink` is `#252525`
    - `--fac-text-2` is `#5E5555`
    - `--fac-canvas` is `#D3D1C5`
  - `keeps readable status colours`: `--fac-success` is `#1F6E43` and `--fac-danger` is `#A32A22`.
  - `text pairs meet 4.5:1 in light`, each pair at least 4.5:
    - ink, text-2, primary, accent, success, warning and danger on `#FFFFFF`
    - `#FFFFFF` on primary and on accent
  - `text pairs meet 4.5:1 in dark`, each pair at least 4.5:
    - the dark `--fac-ink` and dark `--fac-accent` on `#252525`
- [ ] **Step 2:** Run `npx vitest run src/__tests__/BrandTokens.test.ts`. Expected: FAIL on the palette values.
- [ ] **Step 3:** Change the values in `tokens.css`. Recompute deep/mid/tint shades:
  - deep = mix 25% `#000`
  - mid = mix 15% `#fff`
  - tint = mix 88% `#fff`

  Update the file's header comment to name the new brand. Add the glass and radius tokens. Dark: `--fac-ink: #ECE8E1`, `--fac-accent: #E0955F`, `--fac-primary: #3C8DB4`.
- [ ] **Step 4:** Run the test, then the full suite. Expected: all pass. A test that asserts an old hex value is only a look assertion: update it and record a ruling.

### Task 2: Glassy UI setup and theme sync

**Files:**
- Create (CLI): Glassy UI items, at the paths the registry writes (expected under `src/components/glassyui/`)
- Create: `src/components/layout/GlassThemeSync.tsx`
- Modify: `src/app/ClientApp.tsx` (wrap the shell in `GlassProvider` and render `<GlassThemeSync/>`)
- Test: `src/__tests__/GlassThemeSync.test.tsx`

**Interfaces:**
- Produces: `GlassThemeSync(): null`. It reads `darkMode` from `useERP()` and sets `document.documentElement.dataset.lgTheme` to `'dark'` or `'light'` on every change.
- Produces: the installed exports `GlassProvider`, `GlassPanel`, `GlassButton`, `GlassBadge`, `GlassAlert`, `GlassTabs`, `GlassSegmentedControl`, `GlassInput` and `GlassPagination`. The executor records their real import paths and prop names in the ledger, and later tasks use those.

- [ ] **Step 1: Write the failing tests:**
  - `sets light by default`: render with `darkMode:false`; `document.documentElement.dataset.lgTheme === 'light'`.
  - `follows dark mode after load`: rerender with `darkMode:true`; the value is `'dark'`.
- [ ] **Step 2:** Run. Expected: FAIL (module missing).
- [ ] **Step 3:** Install:
  `npx shadcn@4.14.1 add @glassyui/glass-provider @glassyui/glass-panel @glassyui/glass-button @glassyui/glass-badge @glassyui/glass-alert @glassyui/glass-tabs @glassyui/glass-segmented-control @glassyui/glass-input @glassyui/glass-pagination`

  Before running it, check `components.json` keeps `tailwind.cssVariables: true`. Answer **no** to any overwrite prompt. Afterwards, list the new files with `git status --short` and record them in the ledger. Write `GlassThemeSync`. In `ClientApp`, wrap the app once with `GlassProvider` (`defaultTheme` from `darkMode`) and render `GlassThemeSync`.
- [ ] **Step 4:** Run the test and `npx tsc --noEmit -p .`. Expected: pass, 0 errors. Then run the full suite. Expected: all pass.

### Task 3: KPI tiles (`DepartmentKpiDeck`)

**Files:**
- Create: `src/lib/kpi-layout.ts`
- Modify: `src/components/ui/DepartmentKpiDeck.tsx` (the tile grid only; the dialog is unchanged) and `DepartmentKpiDeck.module.css`
- Test: `src/__tests__/KpiLayout.test.ts` and an added case in `src/__tests__/DepartmentKpis.test.tsx`

**Interfaces:**
- Produces: `splitKpis<T extends {danger:boolean;value:number|null}>(metrics: T[], primary = 6): { primary: T[]; more: T[] }`. Danger metrics with a value above 0 come first, in their original order. Then the rest, in original order. The first `primary` go in `primary` and the remainder in `more`.
- Produces: `kpiDot(metric:{danger:boolean;value:number|null}): 'bad' | 'ok' | null`:
  - `'bad'` when danger and value > 0
  - `'ok'` when danger and value is 0
  - otherwise `null`

- [ ] **Step 1: Write failing tests:**
  - `KpiLayout.test.ts`:
    - `splitKpis puts active danger metrics first and caps at six`: 10 metrics, where #7 and #9 are danger with value 3. Expect `primary[0]` = #7, `primary[1]` = #9, `primary.length` = 6, `more.length` = 4.
    - `kpiDot only marks danger metrics`: `{danger:false,value:180}` gives null; `{danger:true,value:2}` gives 'bad'; `{danger:true,value:0}` gives 'ok'.
  - In `DepartmentKpis.test.tsx`, `shows six tiles and the rest under More indicators`: render the deck with that file's existing fixture. Exactly 6 `[data-department-kpi]` buttons sit outside the `<details>`, and the `<details>` summary text is "More indicators" holding the rest.
- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3:** Implement the helpers. Render the primary tiles in the grid and `more` inside `<details className={styles.more}><summary>More indicators</summary>…</details>`. Keep every tile a `<button>` with the same `data-department-kpi`, `data-state` and onClick.
  - **Tile layout (prototype `04-HR.html`):**
    - a 36px icon square at top-left
    - a dot at top-right, only when `kpiDot` is not null (`data-dot`)
    - the label in `--fac-text-2` 13px
    - the value 22px/700 in `--fac-ink`
  - **Tile style:** `--fac-glass-bg` background, `--fac-glass-line` border, `--fac-radius-card`, `--fac-glass-shadow`.
  - **Grid:** `repeat(6,1fr)` at ≥1280px, 3 columns at ≥768px, 2 columns below.
- [ ] **Step 4:** Run both test files, then the full suite. Expected: all pass.

### Task 4: Dashboard layout (`EnterpriseDashboard`)

**Files:**
- Create: `src/lib/dashboard-alert.ts`
- Modify: `src/components/ui/EnterpriseDashboard.tsx` and `.module.css`
- Test: `src/__tests__/EnterpriseDashboardLayout.test.tsx`

**Interfaces:**
- Consumes: `splitKpis`, `kpiDot` (Task 3), Glassy exports (Task 2), and tokens (Task 1).
- Produces: `pickAlert(insights: Insight[], metrics: {title:string;value:number|null}[]): { text: string; queueTitle: string | null } | null`:
  - It takes the first fact with severity `'critical'`, otherwise the first `'warning'` fact whose title matches `/overdue/i`. Otherwise it returns null.
  - `text` = `${title} — ${detail}`.
  - `queueTitle` = the title of the first metric matching `/overdue/i` with value > 0, or null.

New order of the dashboard, top to bottom:
1. Description.
2. **Alert bar** (`GlassAlert`, warn tone), only when `pickAlert` is not null.
   - It has a "Review" button only when `queueTitle && openQueue`. The click calls `openQueue(queueTitle)`.
3. KPI deck, rendered with `showWorkStatus={false}` (removes today's duplicate chart).
4. **"Needs my action"** (heading text changes from "Needs attention"):
   - the existing `pending` items as compact cards: ref, title, owner, due, and a status pill
   - a "View all" button only when the current user may open `approvals-inbox` (`getAllowedModules(currentUser.dept, currentUser.role)` from `@/data/constants`, plus `hasOrganizationAccess`, the same rule as the sidebar). It calls `setActiveModule('approvals-inbox')`.
5. **Quick actions:**
   - The first action with `primary` (or the first action) is a `GlassButton`.
   - The others are plain buttons in the same rounded style. Existing `tone` maps to the brand: teal→primary, orange→accent, green→success, red→danger, ghost→outline.
6. **Panels:** the work charts and the insights list, each inside a `GlassPanel` with the prototype card head (icon, title, subtitle).

- [ ] **Step 1: Write failing tests** in `EnterpriseDashboardLayout.test.tsx`. Mock `useERP`; build `sources` the way `DepartmentKpis.test.tsx` does.
  - `pickAlert returns null with no overdue or critical facts`.
  - `pickAlert prefers a critical fact and names the overdue queue`.
  - `shows the alert bar with Review only when openQueue exists`: overdue sources plus `openQueue = vi.fn(() => true)`. Clicking "Review" calls it with the overdue metric title. Without `openQueue` the bar shows and there is no "Review" button.
  - `renders the work chart once`: exactly one element matching `DepartmentWorkCharts`' root `aria-label`.
  - `hides empty sections`: with no `pending` and no `quickActions`, the texts "Needs my action" and "Quick actions" are absent.
  - `View all only for approvers`: an admin user sees "View all"; an HR employee does not.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `pickAlert` and the new layout. Keep every existing `aria-label` on the sections.
- [ ] **Step 4:** Run this test file, `DepartmentKpis.test.tsx`, `DepartmentWorkCharts.test.tsx` and `DashboardRouting.test.tsx`, then the full suite. Expected: all pass.

### Task 5: Page header and toolbar (`ModuleHeader`, `PageActionBar`)

**Files:**
- Modify: `src/components/ui/PageActionBar.tsx` (title markup only) and the `.page-action-bar`, `.page-action-title`, `.pa-search` and module-header rules in `src/app/globals.css`
- Modify: `src/components/ui/ModuleHeader.tsx` (class names only, if needed)
- Test: `src/__tests__/PageHeaderLook.test.tsx`

**Interfaces:**
- `PageActionBar` keeps its props and slot hooks unchanged.
- The title becomes `<div className="section-label page-action-title"><span className="page-action-icon" aria-hidden="true">{icon}</span><span className="page-action-text">{text}</span></div>`.
- Add an optional prop `icon?: ReactNode`, defaulting to a lucide `LayoutGrid`.

- [ ] **Step 1: Write failing tests:**
  - `title text appears once`: render `<PageActionBar title="Leave" count={9}/>`; `getAllByText('Leave (9)')` has length 1.
  - `title has a decorative icon`: `.page-action-icon` exists with `aria-hidden="true"`.
- [ ] **Step 2:** Run. Expected: FAIL (no icon).
- [ ] **Step 3:** Implement the markup and CSS, matching the prototype inner page (`04-HR--leave.html`):
  - **Title row:** a 44px icon square (glass), then the title at 30/700 `--fac-ink`.
  - **Toolbar:** the line becomes a `--fac-glass-bg` bar, `--fac-radius-panel`, with 10px gaps.
  - **Search** (`.pa-search`): 40px high, `--fac-radius-control`, with a search icon drawn by a background SVG.
  - **Buttons:** `.btn-primary` in Ocean, secondary buttons outlined in Ocean.
  - **`ModuleHeader`:** the breadcrumb row gets 13px text, Ocean links and a `›` separator. Its hidden `h1` stays.
- [ ] **Step 4:** Run this test, `ReportActionLine.test.tsx` and the full suite. Expected: all pass.

### Task 6: Tables (`DataTable`)

**Files:**
- Create: `src/lib/status-tone.ts`
- Modify: `src/components/ui/DataTable.tsx` (cell rendering only) and `DataTable.module.css`
- Test: `src/__tests__/StatusTone.test.ts` and an added case in `src/__tests__/DataTable.test.tsx`

**Interfaces:**
- Produces: `statusTone(text: string): 'ok' | 'warn' | 'bad' | 'info' | 'neutral'`, case-insensitive:

  | Tone | Matches |
  |---|---|
  | ok | approved, paid, posted, done, completed, active, closed, resolved |
  | warn | pending, waiting, in review, submitted, draft, on hold, returned |
  | bad | rejected, overdue, cancelled, failed, expired |
  | info | open, in progress, new, scheduled |
  | neutral | anything else |

- Change to `DataTable`: when a column has no `render`, its `key` matches `/status/i` and the cell value is a string, wrap the value in `<span className={styles.pill} data-tone={statusTone(value)}>`. Everything else renders exactly as before.

- [ ] **Step 1: Write failing tests:**
  - `StatusTone.test.ts`: one assertion per tone, using "Approved", "Pending", "Rejected", "In Progress" and "Archived".
  - In `DataTable.test.tsx`, `wraps string status cells in a pill and leaves others alone`:
    - rows `[{status:'Approved'},{status:3},{status:null}]` with column `{key:'status'}`: the first cell has `[data-tone="ok"]`, and the others have no `[data-tone]`
    - a column with `render` has no pill
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. CSS, matching the prototype tables:
  - header row background `--fac-surface-2`, text 12px/700 `--fac-text-2`
  - rows 52px with a hover tint `--fac-surface-hover`
  - pills 12px/700, radius 999, tinted by tone with the `--fac-*-tint` and `--fac-*` pairs
  - pagination buttons: the current page filled Ocean, the others outlined
- [ ] **Step 4:** Run both test files, `ERPTableDesign.test.tsx` and the full suite. Expected: all pass.

### Task 7: Visual check, design QA and hand-off

- [ ] Run `npx tsc --noEmit -p .` (expected 0 errors) and `npx vitest run` (expected all pass). Record the counts.
- [ ] With the `fujaira-erp` preview (port 3405) and the owner signed in (Claude never types passwords), check:
  - **Dashboards:** HR, Finance, Events, IT and Assets
  - **Inner pages:** an HR list, a Finance table and a Projects page
  - **Modes:** light, dark, Arabic (RTL) and 375px mobile

  Compare each against the matching `design-mockups/prototype/*.html`. Run the design-qa skill and the UI/UX Pro Max §1–§3 pass:
  - contrast
  - focus
  - touch size ≥ 44px on mobile
  - no horizontal scroll
  - no layout shift

  Fix what you find, then re-run the suite.
- [ ] Count refraction surfaces on the HR dashboard with `document.querySelectorAll('[data-glass-surface], .glass-panel')`, or the attribute the installed components set. Expected: 20 or fewer.
- [ ] Final whole-change review (superpowers:requesting-code-review). Optionally get a second opinion with Claude Octopus.
- [ ] Ask the owner about committing.
