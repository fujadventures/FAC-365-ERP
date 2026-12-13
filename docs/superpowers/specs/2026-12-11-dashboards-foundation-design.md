# Department dashboards and inner pages — Phase 1: foundation and shared blocks

Date: 2026-12-11 · Status: draft for approval

## Why

Staff find the ERP hard to use. The approved prototype (`design-mockups/prototype/`) shows how every department dashboard and inner page should look. The sand sidebar was step 1 (`docs/superpowers/specs/2026-12-11-sidebar-redesign-design.md`). This is step 2: carry the prototype's look into the real dashboards and inner pages, on real data.

The whole job is large: 168 module files, about 72,000 lines and about 11,000 inline `style={{…}}` blocks, guarded by 4,224 tests. It is split into phases, and **this document covers Phase 1 only**:

- **Phase 1 (this doc):** design tokens, the Glassy UI setup, and a new look for the shared building blocks that most pages already use.
- Phase 2 (later, own doc): per-department dashboard content, such as the alert bar and "Needs my action", where a dashboard does not use the shared block.
- Phase 3 (later, own docs): the inline-style long tail, one department at a time, busiest first.
- The manager overview and department overview are a separate project.

Success for Phase 1: about 21 department dashboards and about 35 inner pages change to the prototype look together, with every number, form, approval and link working as before.

## What exists today (facts the builder can rely on)

- **Stack:**
  - Next.js 16.4 and React 19.2.
  - **Tailwind CSS 4.3** is active: `src/app/globals.css` line 1 has `@import "tailwindcss"`, and `postcss.config.mjs` loads it.
  - `components.json` is shadcn "new-york", and the **`@glassyui` registry is already configured**.
  - `clsx` and `tailwind-merge` are installed, and `src/lib/utils.ts` exists.
  - No Glassy UI component is installed yet.
- **Font:** FuturaCyrillic is loaded in `globals.css` (lines 2–6). The prototype uses the same Futura files.
- **Dark mode:** `toggleDark` toggles `body.dark` (`src/context/ERPContext.tsx` ~line 702). **Arabic:** `toggleLang` sets `document.documentElement.dir = 'rtl'`.
- **Shared building blocks:**

  | Component (`src/components/ui/`) | Used by | Role in the prototype |
  |---|---|---|
  | `EnterpriseDashboard.tsx` | 21 dashboards (HR, Assets, Projects, Services, Strategy, Exploration, Events, IT, Destination, Marketing, Training, Procurement, KPI, Planner, …) | Whole dashboard: KPI tiles, alert bar, needs-my-action, quick actions, panels |
  | `DepartmentKpiDeck.tsx` | 12 | KPI tiles and the work-status chart |
  | `ModuleHeader.tsx` | 36 | Page header: icon, title, subtitle, breadcrumb, actions |
  | `PageActionBar.tsx` (+ `ActionSearch`) | 35 | Page toolbar: search, filters, export, primary action |
  | `DataTable.tsx` | 14 | Tables, status pills, pagination |
  | `DashboardPrimitives.tsx` | 4 | Metric, panel and stat surfaces |
- `EnterpriseDashboard` already computes everything the prototype dashboard shows, from real data:
  - KPI metrics: `buildDepartmentMetrics`
  - overdue and pending counts, plus fact and suggestion insights: `buildDepartmentInsights`
  - `pending` items, which become "Needs my action"
  - `quickActions`

  No new data source is needed.

## Goals

1. **Design tokens.** One set of CSS variables, defined in `globals.css` through Tailwind 4 `@theme`, used by every restyled block. No raw hex in components.
   - **Brand:** Desert Sunset `#A75623`, Cave Stone `#5E5555`, Mountain Green `#4A4A33`, Ocean Blue `#004D72`, Dune Mist `#D3D1C5`, Wadi Midnight `#252525`.
   - **Semantic:**
     - page `#FFFFFF`, with a soft sand wash as in the prototype
     - surface: glass white, about 72% opacity
     - text `#252525`, secondary `#5E5555`, muted `#8A817C`
     - border Dune Mist at 70%
     - primary action Ocean Blue, accent Desert Sunset
   - **Status:** ok (Mountain Green), warn (Desert Sunset), bad `#9B2C1F`, info (Ocean Blue).
   - **Dense spacing scale:** 4/8/12/16/20/24/32 px (UI/UX Pro Max "density 8").
   - **Radii:** 10 (controls), 14 (cards), 22 (panels). **Type:** Futura; page title 30/700, card title 15/700, body 13–14, small 11.
   - **Dark values** under `body.dark`, matching the sidebar's dark palette (Wadi Midnight, Cave Stone, text `#ECE8E1`, accent `#E0955F`).
   - **Contrast:** every text/background pair is at least 4.5:1, checked and listed in the plan.
2. **Glassy UI setup.**
   - Install only the components used: `glass-provider`, `glass-panel`, `glass-button`, `glass-badge`, `glass-tabs`, `glass-segmented-control`, `glass-alert`, `glass-input`, `glass-pagination`.
   - Use pinned `shadcn@4.14.1`, `tailwind.cssVariables: true` and the `@/components/ui` alias.
   - Set `data-lg-theme` on `<html>` to match `darkMode`.
   - Wrap the app once in `GlassProvider` in `ClientApp.tsx`.
   - Respect `prefers-reduced-motion` and `prefers-reduced-transparency`.
3. **`EnterpriseDashboard` matches the prototype dashboard** (reference `design-mockups/prototype/04-HR.html`, `10-Events.html`, `03-Finance.html`). Top to bottom:
   - **KPI tiles row:** icon square, label, big value, a status dot (ok/warn/bad from the existing metric state), and the "vs last period" pill only when a real comparison exists (otherwise none).
   - **Alert bar:** shown only when an overdue or danger fact exists. One line of text from the existing insights, plus a button that opens the matching queue through the existing `openQueue`.
   - **"Needs my action" strip:** the existing `pending` items as compact cards (ref, title, owner, due, status pill), with "View all".
   - **Quick actions:** the existing `quickActions` as glass buttons.
   - **Panels:** the existing work-status chart and insight lists inside glass panels.
4. **`DepartmentKpiDeck`** uses the same KPI tile and panel look as goal 3.
5. **`ModuleHeader`** matches the prototype header: icon square in the module colour, title, subtitle, breadcrumb (`Breadcrumbs`), and its existing `children` aligned right. No new controls.
6. **`PageActionBar` and `ActionSearch`** match the prototype toolbar: search field, filter and export buttons, and the primary action in Ocean Blue.
7. **`DataTable`** matches the prototype table:
   - sand-tinted header row
   - 52px rows with a hover tint
   - status values shown as pills (ok/warn/bad/info mapping from the existing status text)
   - the prototype pagination look

   Sorting, resizing and exports keep working.
8. Light, dark and Arabic (RTL mirroring) for everything above; desktop and mobile (375px) layouts.

## Non-goals

- No change to data, APIs, permissions, routes, or what a KPI counts.
- No new metrics. The prototype's health %, budget bars and per-person workload are not built. Their data does not exist (see the manager-overview notes).
- No rewrite of module files. The inline-style long tail is Phase 3.
- No change to the sidebar beyond what tokens touch.

## Anti-goals (a failure even if it looks right)

- Any form, approval, payroll run, export or link that worked before stops working.
- A dashboard shows a number, trend or alert that the data does not support. No invented "+7% vs last year".
- Pages become visibly slower. Glass refraction is costly, so `glass-panel` and `glass-surface` are used only on page-level surfaces (header, KPI tiles, panels, toolbar). Table rows, list items and pills use plain CSS. A dashboard must not have more than about 20 refraction surfaces.
- Half-converted screens where one block is glass and its neighbour is the old teal style, within the shared blocks.
- Worse keyboard or screen-reader use: focus rings, `aria-*` and table semantics are kept.

## Constraints

- Read `node_modules/next/dist/docs/` before using any Next.js API not already used in the file (AGENTS.md).
- Before installing, read each Glassy UI item's public JSON and usage page (`https://glassyui.com/components/<item>`). Use the installed exports as they are.
- Install only into new files. Do not overwrite existing `src/components/ui/*` files; review any CLI prompt to overwrite and decline it.
- All 4,224 existing tests keep passing. A test may change only when it asserts the old look (a class name or colour), not behaviour, and each such change is recorded.
- The working tree holds the owner's uncommitted work in many of these files. No commits unless the owner asks; back up touched files first, as in the sidebar work.
- UI/UX Pro Max pre-delivery checklist applies:
  - SVG icons (lucide) only
  - `cursor-pointer` on clickables
  - 150–300ms hover transitions
  - 4.5:1 contrast
  - visible focus
  - reduced motion
  - checked at 375 / 768 / 1024 / 1440

## Approaches considered

- **A. Shared blocks first (chosen by the owner).** Tokens, then Glassy UI, then the six shared blocks. This gives the widest change for the least risk, and every department moves together.
- B. Department by department. Each department is finished in turn, but departments look different for a long time, and the shared blocks get reworked repeatedly.
- C. Rewrite pages from the prototype. Rejected: too much risk to 72k lines of working forms and approvals.

## Decided with the owner

- Approach A, using Glassy UI components (Tailwind 4 and the `@glassyui` registry are already set up).
- The owner left the choice of skills to Claude. Planned:
  - superpowers: plan, TDD, execution, verification, final review
  - ui-ux-pro-max: tokens, contrast, checklist
  - glassyui and shadcn: install and compose components
  - dataviz: the work-status chart
  - design-qa and web-design-guidelines: final visual and accessibility pass
  - context7: current Next, Tailwind and Glassy docs
  - Claude Octopus: optional second-opinion review at the end

- **Colours (owner, 2026-12-11): the owner's palette replaces the brand values in `src/styles/tokens.css`.** The whole ERP picks up the new colours at once:
  - ocean `#005172` becomes `#004D72`
  - desert sunset `#A85622` becomes `#A75623`
  - mountain green `#2E6B4F` becomes `#4A4A33`
  - ink `#13262D` becomes `#252525`
  - Cave Stone `#5E5555` is the secondary text, and Dune Mist `#D3D1C5` is the canvas and lines.

  Derived tints and deep or mid shades are recomputed from the new bases. **Status "ok/success" keeps a readable green** (the current `#2E6B4F` family, under a status token) so done states stay obvious, while brand "mountain green" is the olive. Every changed pair is contrast-checked (at least 4.5:1) and listed in the plan, and dark-theme values are updated to match the sidebar.

## Calls made by Claude (owner can correct)

- The design system's generated palette and fonts (dark slate and Fira) are discarded. The brand palette and Futura win. Its dense spacing, app-shell pattern and checklist are kept.
- Glass is limited to page-level surfaces for performance.
- The "vs last period" pills appear only where a real comparison exists.

## Calls made after the builder check (owner can correct)

- **Design reference:** the clickable prototype in `design-mockups/prototype/` is the design. Nothing new is invented. Where the prototype shows data the ERP does not have (health %, "vs last year" pills, per-person workload, per-item Approve/Renew buttons), that element is left out rather than faked.
- **Tokens:** there is already one token file, `src/styles/tokens.css` (`--fac-*`, about 1,331 uses), plus a shadcn `@theme inline` block in `globals.css`. Phase 1 extends that file rather than adding a second system.
- **ModuleHeader:** its title is hidden on purpose today (`sr-only`, the owner's recent work), and most pages show their own title through `PageActionBar`. So the visible prototype title, with its icon square, is drawn by `PageActionBar`'s title, and `ModuleHeader` keeps its hidden title. It is restyled only as the breadcrumb plus right-side actions row. No title appears twice.
- **KPI tiles:** show 6 tiles, as in the prototype: danger and overdue metrics first, then the rest in their current order. The other metrics sit behind a "More indicators" disclosure (the existing `DashboardMetricGrid` pattern).
- **Status dot:** shown only on danger or overdue metrics (red when above 0, green when 0). Other tiles get no dot, so good news never looks like a warning. No change to `department-kpis.ts`.
- **Glass budget:** refraction (`glass-panel`, `glass-surface`) is used only on panels, the toolbar and the alert bar. KPI tiles, quick-action buttons, pills and rows use plain CSS with the same look (translucent white, blur only where cheap). `glass-button` is used only for the one primary action per page.
- **"View all" on Needs my action:** it opens `approvals-inbox` when the user may open it, and is hidden otherwise. Per-item action buttons stay out of scope.
- **Glassy UI files:** installed where the registry puts them (`src/components/glassyui/…`), as new files only.
- **Work-status chart:** if `EnterpriseDashboard` renders it twice today (once through `DepartmentKpiDeck` and once directly), it is shown once.
- **Small text:** `tokens.css` sets 12px as the minimum, and that rule wins over the 11px in Goals.

## Open to the builder

- Exact component split inside each shared block, and whether tokens live in `globals.css` or a new `src/app/tokens.css` imported first.
- Status-text → pill mapping table (derive it from the status strings already used in the code).
- New tests:
  - the alert bar shows only with overdue or danger facts, and its button calls `openQueue`
  - KPI tiles render existing metric values unchanged
  - no comparison pill without comparison data
  - `data-lg-theme` follows `darkMode`
  - `DataTable` still sorts and paginates
- Visual check in the running app (`fujaira-erp`, port 3405), signed in by the owner:
  - **Dashboards:** HR, Finance, Events, IT and Assets
  - **Inner pages:** an HR list, a Finance table and a Projects page
  - **Modes:** light, dark, Arabic, mobile

  Compare each against the matching prototype page, then run the design-qa pass.
