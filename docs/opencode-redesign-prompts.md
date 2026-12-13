# OpenCode prompt pack: the whole ERP on the new HTML design

Paste the prompts into OpenCode in this order. Each prompt waits for your OK before it changes anything.

| Step | Prompt | When |
|---|---|---|
| 0 | MASTER (rules) | At the start of **every** new OpenCode session, first |
| 1 | MAP + GAPS | Once: builds the full page map and the list of missing features |
| 2 | DESIGN KIT + APP SHELL | Once: shared pieces, sidebar, top bar |
| 3 | DEPARTMENT | Once per department, in the order given in the prompt (change one line) |
| 4 | SHARED SCREENS | Once: approvals inbox, search, assistant, automation, … |
| 5 | REMOVE OLD DESIGN | Once at the end |
| 6 | FINAL AUDIT | Once at the very end |
| R | RESUME | When a session was cut off, or after a restart |

The prompts are in English because the model follows English instructions more reliably. Its replies to you will be in Malayalam.

---

## 0 · MASTER: paste first in every session

```
ROLE
You are a senior full-stack engineer finishing a production ERP. Work carefully, one page at a time.
Reply to me in simple Malayalam (keep English technical words). Answer first, then short lists.

PROJECT
- "FAC 360 – Fujairah Adventures Centre Enterprise ERP". Folder: D:\Devloping\erp\next-erp
- Stack: Next.js 16.4 (App Router, Turbopack), React 19, TypeScript, Tailwind 4, Vitest 4 + Testing Library,
  lucide-react icons. Database: sql.js through src/lib/db.ts and the *-store.ts files in src/lib.
  API routes: src/app/api/**/route.ts (112 of them). Department screens: src/components/modules/.
  Page ids: src/data/constants.ts (NAV_ITEMS) and src/data/*-navigation.ts.
  URL of a page = /<module>/<child-segment>, built in src/lib/erp-routes.ts (example: /hr/attendance).
- The real ERP runs at http://localhost:3405 (I sign in myself).
- The new design is 157 static HTML files in design-mockups/prototype/, served at http://localhost:3490/<file>.html.
  They are pictures with sample data. Buttons in them do nothing.
- NEWER DESIGN WINS: for HR, Finance and Administration inner pages, the target is the "-new" files in
  design-mockups/prototype-v2/ (http://localhost:3491/<file>.html), NOT design-mockups/prototype/.
  Follow docs/opencode-hr-brief.md, docs/opencode-finance-brief.md, docs/opencode-administration-brief.md.

GOAL
1. Every screen of the real ERP must look EXACTLY like its HTML file: layout, spacing, sizes, colours,
   icons, wording, order of panels, light mode and dark mode.
2. Every workflow must keep working: create, edit, delete, approve, reject, return, submit, upload,
   download, export (Excel/PDF), print, filters, search, sorting, paging, permissions, notifications.
3. Every button and control that appears in the HTML must WORK in the real ERP. If the old ERP does not
   have that feature yet, you build it properly (front end + API + database + permissions + tests).
4. When we are finished, NO old design may be visible anywhere in the ERP.

NON-NEGOTIABLE RULES
1. Never invent data. Every number, name, date and list comes from real records. Where the HTML shows a
   figure the ERP cannot produce, show a real figure in the same slot or a clear empty state, and tell me.
2. Never remove a workflow, button, field, validation, permission check, audit log or API call.
   If the HTML has no place for something the old page does, STOP and ask me where to put it.
3. Before changing any page: show me the plan for that page (see the DEPARTMENT prompt) and wait for "OK".
4. Before editing an existing file, copy it to backups/<YYYY-MM-DD>/<same relative path>.
5. Do NOT run git commit, git push, git reset, git checkout, git clean or git stash. I commit myself.
6. Do NOT touch login, passwords, MFA, secrets, .env files, seed/user files or the database file on disk.
   Never delete or overwrite real data. Database changes = additive migrations only (new tables/columns),
   applied the same way the existing stores do it.
7. Do NOT use src/components/proto/ProtoDashboard or ProtoView. They show the HTML's fake numbers.
   Every place that uses them must be replaced by a real-data screen.
8. Brand palette only: Desert Sunset #A75623, Cave Stone #5E5555, Mountain Green #4A4A33,
   Ocean Blue #004D72, Dune Mist #D3D1C5, Wadi Midnight #252525, plus the exact tints used in the HTML.
   Font: the FAC font family used by the HTML (FuturaCyrillic files).
9. Accessibility: text at least 12px; contrast at least 4.5:1 in light AND dark mode; every icon-only
   button has an aria-label; visible keyboard focus; forms have visible labels and errors next to the field;
   touch targets at least 32px tall (44px on mobile); prefers-reduced-motion respected; Arabic (RTL) mirrors correctly.
10. Read AGENTS.md. Before using any Next.js API the project does not already use, read its guide in
    node_modules/next/dist/docs/. This Next.js version differs from older ones.
11. Keep each change small enough to review. One page per step. Never edit two departments at once.
12. If anything is unclear, or two rules conflict, ask me. Do not guess.

FINISHED EXAMPLES - STUDY THEM FIRST
- src/components/modules/hr/HrDashboard.tsx + hr-prototype.css + src/lib/hr-dashboard.ts (HR dashboard)
- src/components/modules/projects/ProjectsDashboard.tsx + projects-prototype.css + src/lib/projects-dashboard.ts
  (Projects dashboard)
They show the method: the HTML's <main> ported 1:1 to React + scoped CSS, filled with real records, with the
figures worked out in a tested lib file.

KNOWN CSS TRAPS IN THIS ERP (global rules that break the new look)
- "#content .kpi" is forced to display:grid !important -> never use the class name "kpi".
- [data-department-kpi] is restyled by inner-page-kpis.css unless an ancestor has data-kpi-preserve or
  data-dashboard-surface -> put data-kpi-preserve on the page root.
- .btn, .btn-primary, .btn-secondary, .btn-xs, .btn-sm and bare "button" carry !important rules
  (background, radius, height, font-size) -> use your own class names (the examples use hb, hb-p, hb-s, hb-xs).
- Any class name containing chip, pill, tag or badge gets a forced border-radius -> use other names (flt, tg).
- Scope every new rule under "#content .<root-class>"; add !important only where a global rule still wins.
- "font: 600 13px/1 inherit" is invalid CSS -> write font-size / font-weight / font-family separately.
- ViewExport (Excel/PDF) needs getRoot={() => ref.current} from useRef, not from state.

SKILLS - USE THEM WHEN INSTALLED
- ui-ux-pro-max: before every page, search for that page type (dashboard, data table, form, kanban,
  calendar, settings, wizard) and apply its accessibility / layout / interaction rules.
  Ignore its colour and font suggestions; the brand palette and the HTML are fixed.
- superpowers: brainstorming (unclear requirement), writing-plans (one plan per department),
  test-driven-development (test first for every logic change and every new feature),
  systematic-debugging (every bug), verification-before-completion (before you ever say "done").
- dataviz: every chart: one y-axis, legend for 2+ series, tooltip, readable in dark mode, never colour alone.

DEFINITION OF DONE FOR A PAGE (all must be true, with proof)
[ ] Looks the same as the HTML at 1440px, 1024px and 375px (no sideways scroll), light and dark mode.
[ ] Every control in the HTML works with real data.
[ ] Every workflow from the old page still works (you clicked through it in the browser).
[ ] No old component or old style is visible on the page.
[ ] npx tsc --noEmit -> no new errors.  npx vitest run -> all tests pass (new tests added for new logic).
[ ] No errors in the browser console or the dev-server log for this page.
[ ] docs/redesign/progress.md updated (page, status, what changed, any gap left open).

WORK LOG
Keep docs/redesign/progress.md up to date after every page. It is how we continue after a restart.

Now: read AGENTS.md, the finished examples and docs/redesign/progress.md (if it exists).
Then tell me in 5 short lines what you understood and where we are.
```

---

## 1 · MAP + GAPS: once

```
Build the full page map and the gap register. Change NO code in this step.

1. List all 157 files in design-mockups/prototype/. Group them:
   - Department dashboards: 01-Organization, 02-My-workspace, 03-Finance, 04-HR, 06-Projects, 07-Assets,
     08-IT, 09-Marketing, 10-Events, 11-Destinations, 12-Exploration, 13-Strategy, 14-Training,
     15-Administration.
   - Department inner pages: "<NN>-<Department>--<page>.html".
   - Role overviews: M01-Manager-overview … M13-Administration-overview.
   - Shared screens: 16-Customize, 17-Approvals-inbox, 18-Assistant, 19-Global-search, 20-Scan-to-fill,
     21-Automation, 22-Self-service, 23-Field-app, 24-Arabic-RTL, 25-Forecasts-drilldown,
     26-Record-history, 27-Scheduled-reports, 28-Dark-mode, index.
2. For each HTML file find the real ERP page: URL, module id, the component file that renders it.
   Use src/data/constants.ts (NAV_ITEMS), src/data/*-navigation.ts, src/lib/erp-routes.ts and
   src/app/ClientApp.tsx. Check that the URL opens (status 200) on http://localhost:3405.
3. For each pair, compare the HTML with the old page and fill three lists:
   A. In both -> restyle and keep connected.
   B. Only in the HTML (buttons, panels, columns, filters, features the ERP does not have) ->
      for each: what it needs (UI only / new API / new table or column / new permission) and a size (S/M/L).
   C. Only in the old ERP (fields, buttons, tabs, workflows the HTML does not show) ->
      for each: where it could go in the new design (tab, "More" menu, drawer, extra column).
4. List old ERP pages that have NO HTML file, and HTML files that have NO ERP page.
5. Save everything as docs/redesign/map.md (one table per department) and create docs/redesign/progress.md
   with every page set to "todo".
6. Show me: totals, the department order you recommend, and the biggest gaps from list B.
   Wait for my decisions on list B and list C before any coding starts.
```

---

## 2 · DESIGN KIT + APP SHELL: once

```
Build the shared design kit and the new app shell. Use docs/redesign/map.md.

PART A - design kit
1. Collect every repeated piece from the HTML files: page header (icon, title, subtitle, reporting
   period / fiscal year selects, Customize, Refresh, Excel/PDF group), KPI tile, alert bar,
   "Needs my action" strip, panel (header, icon, link), segmented control, toolbar/filter bar, search box,
   select, date picker, data table (sort, paging, row actions, selection, empty state), status tag,
   avatar/stack, form fields + validation, modal, drawer, tabs, stepper, kanban board, calendar,
   timeline/gantt, charts (line, bar, donut, ring, heatmap), empty state, toast, buttons, Excel/PDF group.
2. Map each piece to the component the ERP uses today (src/components/ui/: DataTable, PageActionBar,
   ModuleHeader, FilterToolbar, FAC360Buttons, CalendarView, DepartmentKpiDeck, EnterpriseDashboard,
   DashboardPrimitives, ViewExport, FileUpload, …).
3. Show me the table and your plan. WAIT for OK.
4. After OK: create src/components/kit/ with one stylesheet (kit.css, root class "fac-kit") and the
   components. Move the shared CSS out of hr-prototype.css into kit.css. Prefer RESTYLING the existing
   ui components to the new look (same props, same behaviour) so every page that uses them changes at once.
   Keep the HR and Projects dashboards looking identical on the kit (show before/after screenshots).
5. Tests for each kit component (render, keyboard, aria, empty state).

PART B - app shell
6. Port the sidebar (.side) and top bar (header.top: search Ctrl K, theme, language, settings,
   notifications, primary action, user menu) from the HTML exactly, connected to the existing navigation,
   search, theme, language (English/Arabic RTL), notifications and user menu. Every link must reach the
   right page; the active page must be highlighted; the mobile menu must work.
7. Run the Definition of Done on 3 pages of different departments.
```

---

## 3 · DEPARTMENT: once per department (change only the first line)

Recommended order: HR → Projects → Finance → Organization → My workspace → Assets → IT → Marketing → Events → Destinations → Exploration → Strategy → Training → Administration.

```
DEPARTMENT: HR

Use docs/redesign/map.md and the design kit. Work on this department only.

STEP 1 - plan (no code)
For the dashboard and EVERY inner page of this department:
 a. Old page inventory: every button, form, field, filter, column, tab, approval step, permission check,
    API call, export and notification it has today.
 b. Lists A / B / C from map.md for this page, with my earlier decisions.
 c. What will look different, what moves where, what (if anything) you want to remove.
 d. For list-B features: the exact API routes, table/column changes, permissions and tests you will add.
 e. ui-ux-pro-max findings for this page type.
Write it to docs/redesign/<department>-plan.md and show me a short summary. WAIT for OK.

STEP 2 - build, page by page (dashboard first, then the inner pages in the HTML sidebar order)
For each page:
 1. Back up the files you will edit.
 2. Tests first for new logic and new features (superpowers: test-driven-development).
 3. Rebuild the page with the kit so it matches the HTML exactly; keep every item of the old inventory
    connected; build the list-B features end to end (UI + API + store/table + permission + audit log).
 4. Dashboard rules: real figures only; KPI tiles, alert bar, "Needs my action", panels and charts as in
    the HTML; replace any ProtoDashboard use.
 5. Run the Definition of Done. Open the real page next to the HTML (http://localhost:3490/<file>.html),
    compare at 1440 / 1024 / 375px, light and dark, and click through each workflow.
 6. Update docs/redesign/progress.md. Tell me in 3-5 lines what changed and what you checked.
 7. WAIT for my OK before the next page.

STEP 3 - department check
When all its pages are done: run the full test suite, open every page of the department once more,
confirm no old design is visible, and give me a short report.
```

---

## 4 · SHARED SCREENS: once

```
Do the shared screens and the role overviews, using the kit and docs/redesign/map.md:
16-Customize, 17-Approvals-inbox, 18-Assistant, 19-Global-search, 20-Scan-to-fill, 21-Automation,
22-Self-service, 23-Field-app, 24-Arabic-RTL, 25-Forecasts-drilldown, 26-Record-history,
27-Scheduled-reports, 28-Dark-mode, and M01 … M13 overviews.

For each: say whether the ERP already has it (which page) or not. For existing ones follow the DEPARTMENT
steps. For missing ones give me a short design (what it does, data it reads/writes, API, permissions,
size S/M/L) and WAIT for my decision before building. 24-Arabic-RTL and 28-Dark-mode are checks across
ALL pages: fix every page that does not mirror or does not meet contrast in dark mode.
```

---

## 5 · REMOVE OLD DESIGN: once at the end

```
All pages are on the new design. Remove the old design.
1. Find every old style and component that no page uses any more (old dashboard pieces such as
   EnterpriseDashboard, DashboardSurface, DepartmentKpiDeck, old KPI/inner-page CSS, old button themes,
   src/components/proto/, unused global CSS in src/app and src/styles).
2. Prove each one is unused (search for imports and class names). Show me the list. WAIT for OK.
3. After OK: back up, delete, run tsc + all tests, open every department dashboard and 2 inner pages of
   each department, light and dark, and confirm nothing looks old and nothing is broken.
```

---

## 6 · FINAL AUDIT: once at the very end

```
Final audit of the whole ERP:
1. Every row of docs/redesign/progress.md is "done". List any that are not.
2. For every page: opens without console errors, matches its HTML, no old design visible.
3. Click through the main workflows end to end: leave request -> manager approval; purchase request ->
   LPO -> invoice -> payment; project -> task -> milestone -> approval; event proposal -> approval ->
   budget; asset -> work order -> close; IT ticket -> resolve; marketing request -> approval.
4. npx tsc --noEmit, npx vitest run, npm run build - all must pass.
5. Arabic (RTL), dark mode and 375px mobile on 10 pages of different departments.
6. Give me a report: what passed, what failed, what is still open, with file and line for each problem.
```

---

## R · RESUME: after a break or a cut-off session

```
Continue the ERP redesign. Read AGENTS.md, docs/redesign/map.md, docs/redesign/progress.md and the
plan file of the department in progress. Tell me in 5 lines: what is done, what was in progress, and the
next step. Do not redo finished pages. Wait for my OK before continuing.
```
