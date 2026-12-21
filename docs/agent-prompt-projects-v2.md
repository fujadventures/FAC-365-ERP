# Prompt for the next agent: Projects department (06) in the design template

Copy everything below the line into OpenCode, Freebuff or any other coding agent.

---

You are working on the FAC 360 ERP: Next.js 16, React and TypeScript, in `D:\Devloping\erp\next-erp`, on branch `pc-backup`.

Your job is to rebuild the **Projects department inner pages** in the approved design template, using real data. The work runs in 3 phases. Finish one phase, run every check, then **stop and report**. Do not start the next phase until the owner says so.

## 1. Read these first, in this order

1. `CLAUDE.md` and `AGENTS.md` hold the permanent rules. They override anything below.
   - This Next.js version has breaking changes. Read `node_modules/next/dist/docs/` before you write routing code.
2. `docs/page-registry.md`, section `## 06-Projects`. It lists every page's route, its 6 KPI cards, tabs, filters, table columns, panels and create form.
3. `docs/opencode-projects-brief.md`. It lists the features each page must have and the tables, APIs and calculations that already exist. Reuse them:
   - `project-evm.ts`, `project-cpm.ts`, `project-closeout.ts`, `project-costing.ts`, `project-workflow.ts`
4. The design files. They are **read-only**; never edit them:
   - In the repo: `docs/design/06-Projects/06-Projects--<page>.html` (a read-only copy; cloud agents use this one)
   - `C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\06-Projects\06-Projects--<page>.html`
   - Open each one in a browser, then match it exactly: layout, colours, Almarai font, spacing, buttons.
5. The finished examples. Copy their pattern, not their data:
   - `src/components/modules/it/ProjectsV2.tsx`, `TicketsV2.tsx`, `ChangesV2.tsx` and `ReportsV2.tsx`
   - `src/components/modules/IT.tsx` (how each route renders a V2 page)
   - `src/components/proto-v2/PageV2.tsx` and `types.ts` (the template). Each page is one config with these parts:
     - `kpis` (exactly 6)
     - `tabs`, `filters`, `columns`
     - `actions` (row actions in the drawer)
     - `extraButtons`, `panels`, `form`, `flowNote`
   - `src/components/modules/finance/DeptBudgetV2.tsx` (a shared budget page)
6. `docs/it-service-desk-v2.md` shows how a finished department was documented. Write the same kind of section for Projects.

## 2. Pages and phases

Routes come from `docs/page-registry.md`. Old views in `src/data/project-navigation.ts` (`PROJECT_VIEWS`) must keep working:
- Map each old view to its new page.
- Keep "My projects" as a "Mine" chip and "My tasks" as a chip.
- Show Kanban as the Board view of Tasks, and Calendar and Gantt as views of Schedule.
- Do not create duplicate pages.

| Phase | Pages |
|---|---|
| 1 | Projects & Portfolio, Project Requests, Approvals, Tasks, Risks & Issues |
| 2 | Schedule & Milestones, Budget & Cost, Resources & Timesheets, Change Requests |
| 3 | Site & Quality, Project Workspace, Reports, Settings (approval stages, health rules) |

The dashboard (`/projects`) is already done. Do not touch it.

## 3. Rules you must not break

- **Real data only.** Every KPI, panel and row comes from the database through the existing `/api/projects/*` and `/api/data` routes.
  - No sample numbers.
  - When there is no data, show "—" or an empty state that tells the user what to do next.
- **Keep the approval chain:** Department Manager → Finance Review → Strategic Review → Final Authorized Approval.
  - A project with a `workflowStage` is "governed". Only the workflow may change its status. `/api/data` already strips status changes for governed projects; do not remove that.
  - `erp_settings.projectApprovalThreshold` is the AED limit above which a project needs approval.
- **IT projects live in the same `projects` table:** `dept`/`category` = IT, code `ITP-NNN`, `approvedBudget` 0 until approved. Projects pages must show them correctly and must not break `src/lib/it-workflow-store.ts`.
- **Do all writes on the server.** Status changes, approvals and creates go through an API route that:
  - checks the user's role
  - checks the expected current status
  - writes one `project_activity` / audit line
  Never trust the browser.
- **Do not change or remove working API routes, tables or columns.**
  - You may add a column with `addColumnIfMissing` in `src/lib/db.ts`.
  - You may add a new API action.
- **Design rules:**
  - Minimum text 12px, contrast 4.5:1.
  - Vector icons from `@/components/proto-v2/icons`. No emoji, no ✓ ⚠ ⇩ glyphs.
  - Light mode only.
  - Colours come from tokens (`--ocean`, `--sun`, `--moss`, `--ink`, `--crit`, `--mute`, `--line`). No new hex values.
  - Every button works or is disabled with a reason. No dead buttons.
  - One shell: no second title, menu or button row inside the page.
- **Hint text in forms:** `<p className="fnote"><Icon name="info" size={15}/>…</p>`.
- **PageV2 details:**
  - `panels` is already wrapped in a grid, so return a fragment of `<article>`s.
  - Row actions have no `disabledReason`; only `extraButtons` do.

## 4. Safety

- **Never touch the live database** `data/erp.db`, and never delete or reset any data.
  - To test, copy it: `cp data/erp.db <temp>/copy/erp.db`.
  - Run the copy server: `ERP_DATA_DIR=<temp>/copy NEXT_DIST_DIR=.next-check NODE_ENV=production node node_modules/next/dist/bin/next start -p 3406`
  - Get a test login token with `node scripts/dev-login.mjs`. Never type the owner's passwords.
- **Never run `next build` into `.next`:** the live server on port 3404 uses it. Build with `NEXT_DIST_DIR=.next-check`.
- **Never deploy.** Do not run `run-erp-3404.ps1`.
- **Do not commit or push.** The owner will ask for that.
- Do not edit these:
  - the Desktop design folder
  - `design-mockups/prototype/`
  - `src/components/proto-v2/generated/css.ts` (it is generated)
  - `.env`
- Stop only processes you started.

## 5. Checks after each phase (all must pass)

1. `npx tsc --noEmit` shows no errors.
2. `npx vitest run`: the known baseline is **46 failed / 4512 passed**. You may add no new failures. Add tests for every new server rule in `src/__tests__/` (see `ItWorkflow.test.ts`).
3. `NEXT_DIST_DIR=.next-check npx next build` exits 0.
4. On the copy server, as admin and as a normal Projects user, for **each changed page and its neighbours**:
   - The page opens with no console errors.
   - There are 6 KPI cards, and the tabs and filters work.
   - A row drawer opens.
   - Each action saves, and the change survives a reload.
   - Exactly one audit/activity line is written per action.
5. Take a screenshot at 1440×900 of each page next to its design HTML and list every difference.
6. Run `python scripts/build-page-registry.py` and commit nothing.
7. Check for duplicate HTML ids, duplicate functions and dead buttons.

## 6. Report to the owner after each phase

Write the report in simple **Malayalam**, keeping English tech words. Use short tables.

- What was built, page by page.
- Check results, with numbers: tsc, vitest, build, browser.
- Every difference from the design, and why.
- What is not built yet. Name any button that is disabled.
- End with one question: "Phase N commit ചെയ്യട്ടെ?" ("Shall I commit Phase N?")

Also append a "Projects V2" section to `docs/` the same way as `docs/it-service-desk-v2.md`: routes, server rules, where each number comes from, known limits.
