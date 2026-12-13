# Handoff (for OpenCode): rebuild ERP pages in the exact approved design

You are continuing work on a Next.js 16 ERP at `D:\Devloping\erp\next-erp`. Read this file fully before you change anything.

## The job

Rebuild the old inner pages of each department so they look **exactly** like the approved design and still use the **real data and real actions** of the ERP. One page at a time. After each page, run the checks and stop.

## Where things are

| What | Where |
|---|---|
| **Approved design: USE THIS FOLDER** | `C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\<NN-Dept>\<NN-Dept>--<page>.html`. One self-contained HTML file per page, with the sidebar, plus the department's brief in the same folder. This is the owner's copy and the source of truth for how each page must look. Read it only; never write into this folder. |
| Same pages in the repo (only if a file is missing on the Desktop) | `design-mockups/prototype-v2/<NN-Dept>--<page>-new.html`. The Desktop file `X--page.html` is the same as the repo file `X--page-new.html`. |
| Page specs: columns, KPIs, tabs, flow, actions, form fields | `design-mockups/prototype-v2/_build/specs_new/<dept>_more.py` (Admin: `admin_new.py`, Finance: `finance_more.py`, HR: `hr_new.py`) |
| What each department needs (features, rules) | `docs/opencode-<dept>-brief.md` |
| Shared layout (use it, do not copy it) | `src/components/proto-v2/PageV2.tsx`, `ProtoV2.tsx`, `types.ts` (`PageConfig`) |
| **Template to copy** | `src/components/modules/administration/AdminOutgoingV2.tsx` (Administration › Outgoing Letters, done and live) and `src/components/modules/finance/FinanceRequestsV2.tsx` |
| Its test, to copy | `src/__tests__/AdminOutgoingV2.test.tsx` |
| Admin gap report | `docs/administration-gap-report.md` |

## How to build one page (follow exactly)

1. Open the design file and the spec for the page. Note: columns, 6 KPIs, tabs (chips), note bar, panels, flow (stages), drawer actions, "More details" fields.
2. Find the old screen in the module file (for example `src/components/modules/Administration.tsx`, the `view === '<id>'` block). Find where its data comes from (`useServerDataset`, an API, or props) and its existing status changes. **Reuse that data and those functions.**
3. Create `src/components/modules/<dept>/<Page>V2.tsx`, a copy of `AdminOutgoingV2.tsx` changed for this page:
   - `config` = a `PageConfig<Row>`: `title`, `purpose`, `crumb`, `home: { label: '<Dept>', href: '/<dept>' }`, `icon`, `columns`, `kpis` (computed from real rows), `tabs`, `note`, `panels`, `flow`, `actions` (each one really changes the record and writes history), `history`, `more`.
   - Keep the ERP's own status names. Show them as the design's stages with a mapping function, like `stageOf` in Outgoing.
   - Only people allowed to act see an action (`show: row => …`).
   - Wrap in `<ProtoV2 label="…"><PageV2 config={config} rows={rows} /></ProtoV2>`.
4. In the module file, replace the old screen for that view with the new component. Keep editors and forms that already work (open them from "New" / "Open").
5. Copy the test file pattern: at least (a) shows the right rows and tabs, (b) an allowed user's action changes the status and writes history, (c) a user without rights does not see the action.

## Rules

- **Never** invent data. Show real records only. The design's sample rows are only examples.
- **Never** rename statuses, drop or rename database tables or columns. Database changes must be additive only.
- **Never** change anything in `design-mockups/`.
- **Never** delete data, and never run test scripts that write to the live database. Dev (3405) and live (3404) share the same database: `data/erp.db`.
- Colours only #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525, critical #8E2A1F. Text at least 12px. No emoji icons.
- Light mode only for now.
- Before using a Next.js API that this repo does not use yet, read `node_modules/next/dist/docs/` (this Next.js version differs from older ones).
- Do not commit.

## Checks after every page (all must pass)

**1. Design match (required).** It compares the page with its Desktop design file: title, 6 KPI labels, tabs, columns, panels, drawer stages, table width, 12px text and console errors. Run it with the dev server on 3405:

```powershell
node scripts/design-match.mjs "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\<NN-Dept>\<NN-Dept>--<page>.html" /<erp route>
```

- It checks the labels, and also the **look**: font, size, weight, colours, corners, padding and height of every shared part (header, KPI tiles, notes, tabs, chips, toolbar buttons, table header and cells, status pills, drawer width and tabs, the New form window and its fields), plus header buttons, toolbar buttons, note count, pager, and that the drawer and form open.
- The shared layout already has everything the designs use. Use it instead of writing your own markup: `notes` (several note bars), `extraButtons` (toolbar buttons; use `disabledReason` for a feature that is not built yet), `comments` + `onComment` (drawer Comments tab), `onEdit` (drawer Edit button), `form` (the New form window), `home` (breadcrumb), and the header Customize button (built in).
- It must end with `0 FAIL`. If anything says FAIL, fix the page and run it again. Never report a page as done with a FAIL.
- "extra (check it is approved)" lines are not failures. List each one in your report so the owner can decide.
- Look at `design-match/design.png` and `design-match/erp.png` side by side.
- Example that passes: Outgoing Letters → `/administration/outgoing-letters`.

**2. Types and tests:**

```powershell
npx tsc --noEmit
```
(ignore errors that mention `(marketing)`)

```powershell
npx vitest run
```
(all tests must pass)

Then open the page on http://localhost:3405 at 1440px wide, next to its design file. It must have the same header, KPIs, panels, chips, columns and drawer. The table must not scroll sideways, and there must be no console errors.

## Deploy to the live ERP (only after the checks pass)

```powershell
.\run-erp-3404.ps1 -Rebuild
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\deploy-check.ps1 -Port 3404
```

The second command must end with `0 FAIL`.

## Do not lose anything (most important)

Before you replace an old screen, make a list of everything it shows and does:
- **Fields:** every field it shows.
- **Buttons and actions:** every button and action (approve, print, export, upload, email, editor).
- **Filters and tabs:** every filter and tab.
- **Lists:** every list it reads.

Each item must still exist after the change:
- as a column, or a "More details" field in the drawer,
- or as a drawer action,
- or as a button in the toolbar,
- or reachable through the old editor that the new page opens.

Write this list in `docs/<dept>-page-check.md` as: old item → where it is now. Do not delete old components. Keep them in the code and reachable until the owner says to remove them; only stop showing them in that view.

If a department keeps data only in the browser (localStorage), its data must first be saved on the server, and existing browser data uploaded once without losing or duplicating anything. These are Exploration (`exp_*`), Services (`svc_*`) and parts of Strategy. Do this before the page work. See that department's brief.

## All departments: where everything is

The owner's saved design files are in `C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\<folder>\` (the same pages as `design-mockups/prototype-v2/`). Each folder also has that department's brief.

| # | Department | Design folder | Specs (`_build/specs_new/`) | Brief (`docs/`) | Current code | Status |
|---|---|---|---|---|---|---|
| 1 | Administration | `15-Administration` | `admin_new.py` | `opencode-administration-brief.md` | `modules/Administration.tsx`, `administration/*`, `OfficialLetters.tsx` | Outgoing done |
| 2 | Finance | `03-Finance` | `finance_more.py`, `finance_new.py` | `opencode-finance-brief.md` | `modules/Finance.tsx`, `modules/finance/*` and the components listed in the brief | Requests done |
| 3 | HR | `04-HR` | `hr_new.py` | `opencode-hr-brief.md` | `modules/HR.tsx`, `modules/hr/*` | Not started |
| 4 | Organization | `01-Organization` | `organization_more.py` | `opencode-organization-brief.md` | `ApprovalInbox.tsx`, `Requests`, `EnterpriseBudgetModule.tsx`, `KPIModule`, `ReportsPanel` | Not started |
| 5 | My Workspace | `02-My-workspace` | `workspace_more.py` | `opencode-workspace-brief.md` | `PlannerView`, `WorkReport`, `MyWorkReports`, HR self-service | Not started |
| 6 | Projects | `06-Projects` | `projects_more.py` | `opencode-projects-brief.md` | `modules/Projects.tsx`, `modules/projects/*` | Not started |
| 7 | Assets | `07-Assets` | — | `opencode-assets-brief.md` | `modules/assets/*` | **Done, do not touch** |
| 8 | IT | `08-IT` | `it_more.py` | `opencode-it-brief.md` | `modules/IT.tsx`, `modules/it/*` | Not started |
| 9 | Marketing | `09-Marketing` | `marketing_more.py` | `opencode-marketing-brief.md` | `modules/MarketingManagement.tsx`, `modules/marketing/*` | Not started |
| 10 | Events | `10-Events` | `events_more.py` | `opencode-events-brief.md` | `modules/EventManagement.tsx`, `modules/events/*` | Not started |
| 11 | Destinations | `11-Destinations` | `destinations_more.py` | `opencode-destinations-brief.md` | `modules/Destination.tsx` | Not started |
| 12 | Exploration | `12-Exploration` | `exploration_more.py` | `opencode-exploration-brief.md` | `modules/Exploration.tsx` (**localStorage, move to server first**) | Not started |
| 13 | Strategy | `13-Strategy` | `strategy_more.py` | `opencode-strategy-brief.md` | `modules/StrategyPlatform.tsx` (part localStorage) | Not started |
| 14 | Training | `14-Training` | `training_more.py` | `opencode-training-brief.md` | `modules/Training.tsx` | Not started |
| 15 | Services | `16-Services` | `services_more.py` | `opencode-services-brief.md` | `modules/Services.tsx` (**localStorage, move to server first**) | Not started |

Each brief has a "Pages" table. Use it for: which old views merge into which new page, routes, redirects for old links, and new features. Follow it page by page. Every old route must redirect to its new page.

## Order of work

1. **Administration** (Outgoing done): Incoming, FAC Official, Pending Approvals, Meetings, Documents, Records & Retention (new, see brief), Search & Reports, Calendar.
2. Finance (Requests done): the other 13 pages.
3. HR, then Organization, My Workspace, then the rest (Projects, IT, Marketing, Events, Destinations, Exploration, Strategy, Training, Services).

For each department:
1. Read its brief.
2. If it has browser-only data, move that data to the server first.
3. Build its pages one by one.
4. Write `docs/<dept>-page-check.md`.
5. Run the checks.
6. Deploy.
7. Then go to the next department.

## After each page, report

- the files changed
- the test results
- what is different from the design
- anything you were unsure about

Then stop and wait.

## The department gate (the only proof of "done")

A department is done only when this passes for EVERY page in its Desktop folder:

```powershell
node scripts/dept-gate.mjs <NN-Dept>
```

1. For every page you build, add the line `"<design file>": "/route"` to `docs/routes/<NN-Dept>.json`. Administration is the example.
2. Run the gate. With `ERP_URL=http://127.0.0.1:3406` it runs against the check server with test records, so nothing is skipped.
3. The gate fails a page that is not built (no route), that has any FAIL, or that has any SKIP.
4. It writes `docs/gates/<NN-Dept>.md`. Paste that table in your report.
5. Never report a department as done unless the gate says `DONE: N of N pages`. The owner runs the same command to check.

## The gate also catches copied sample data

`design-match` fails a page with "No sample data copied from the design" when a value from the design file shows on the ERP page. It looks for money (AED …), percentages, references (LPO-2291) and "N days" or dates. Replace each listed value with the real one, or with "—" and an honest note. Never change the design file or the check to make this pass.

## Mistakes already made once (do not repeat)

- **No placeholder or sample text in the ERP.** No "—" KPI values standing in for numbers, and no sample sentences copied from the design (for example "You are covering for Mohammed Diab"). Every number and note comes from real data. If the data does not exist yet, say so honestly in the note (for example "Starts with company-wide delegation").
- **No dead buttons.** `run: () => {}` is not allowed. A feature that is not built yet uses `disabledReason`.
- **Do not add a department's pages as `children` in `NAV_ITEMS` (`src/data/constants.ts`).** That made `/administration/calendar` open Assets. Sidebar links for a department page are `/<dept>/<page>`.
- **Do not edit `scripts/design-match.mjs`.** If you think it is wrong, say so in your report.
- **The New form must not lose fields the old editor had.** Example: approver, date, signatory. Add them to the form; the full editor stays reachable from the drawer's Edit button.
- **No extra panels, tabs or columns that the design does not have.** Use `hidden: true` for a column that only goes in the drawer.
- **Tests must use the new behaviour.** Update old tests; never delete a test to make the suite pass.

## Department dashboards

The dashboard (first sidebar item) must also be the approved design: `<NN-Dept>.html` in the Desktop folder.
- Show it the same way as the other departments do: `src/components/proto/ProtoDashboard.tsx`, with the registry in `src/components/proto/registry.ts`.
- Then put **real values** into it after it renders: KPI numbers, "Needs my action" counts, lists, budget snapshot. Use the same data the inner pages use.
- Anything with no data source yet shows "—" with a short honest note, never a sample number.
- **Administration's dashboard** is the next one to do. Its old screen is `src/components/modules/administration/AdminOverview.tsx`, which already computes real letter, meeting and task numbers; reuse them.

## No skipped checks (owner's rule)

A page with no records makes the design check SKIP its row, pill and drawer checks. The owner wants **no skips**. Never add test records to the live database. Instead:
1. Copy `data/erp.db` to a folder outside the project. Add test records to the copy only.
2. Build a check copy, which does not touch the live `.next` folder:
   ```powershell
   $env:NEXT_DIST_DIR='.next-check'; node node_modules/next/dist/bin/next build
   ```
3. Start it on port 3406 with the copied database:
   ```powershell
   $env:NEXT_DIST_DIR='.next-check'; $env:ERP_DATA_DIR='<copy folder>'; node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3406
   ```
4. Run every check with `ERP_URL=http://127.0.0.1:3406`. It must show `0 FAIL` and `0 skip`.
5. Stop the check server.
