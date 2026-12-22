# Prompt for OpenCode (or any agent): finish every remaining department, one by one

Paste everything below the line into OpenCode, opened in `D:\Devloping\erp\next-erp`.

---

You are working on the FAC 360 ERP: Next.js 16, React and TypeScript, in `D:\Devloping\erp\next-erp`, on branch `pc-backup`.

Your job is to rebuild the **inner pages of every remaining department** in the approved design template, using real data, **one department at a time and one phase at a time**. After each phase, run every check, then **stop and report**. Start the next phase or department only when the owner says "തുടരൂ" or "next".

## 1. Status: what is done, what is left

| # | Department | Design folder | Pages | Status |
|---|---|---|---|---|
| 15 | Administration | `15-Administration` | 11 | Done. Do not touch. |
| 03 | Finance | `03-Finance` | 15 | Done. Do not touch. |
| 04 | HR | `04-HR` | 16 | Done. Do not touch. |
| 08 | IT | `08-IT` | 13 | Done. Do not touch. This is the best example to copy. |
| 07 | Assets | `07-Assets` | 11 | Done. Do not touch. |
| 06 | **Projects** | `06-Projects` | 14 | **Next. Start here.** Use `docs/agent-prompt-projects-v2.md` as the extra brief. |
| 09 | Marketing | `09-Marketing` | 13 | Left |
| 10 | Events | `10-Events` | 12 | Left. Events is Marketing's section, so do it right after Marketing. |
| 11 | Destinations | `11-Destinations` | 12 | Left |
| 12 | Exploration | `12-Exploration` | 13 | Left |
| 13 | Strategy | `13-Strategy` | 10 | Left |
| 14 | Training | `14-Training` | 12 | Left |
| 16 | Services | `16-Services` | 9 | Left |
| 01 | Organization | `01-Organization` | 8 | Left |
| 02 | My workspace | `02-My-workspace` | 8 | Left |

For every department, **the dashboard page is already done. Build only the inner pages.**

Work in the order of the table: Projects, Marketing, Events, Destinations, Exploration, Strategy, Training, Services, Organization, My workspace.

## 2. For each department, read these first

1. `CLAUDE.md` and `AGENTS.md` hold the permanent rules. They override this prompt.
   - This Next.js version has breaking changes. Read `node_modules/next/dist/docs/` before you write routing code.
2. `docs/page-registry.md`, section `## <NN>-<Department>`. It lists every page's route, its 6 KPI cards, tabs, filters, table columns, panels and create form.
3. `docs/opencode-<department>-brief.md`. It lists the features, the existing tables, APIs and calculations, and the old pages to merge. Reuse what exists.
   - The files are: `projects`, `marketing`, `events`, `destinations`, `exploration`, `strategy`, `training`, `services`, `organization`, `workspace`.
4. The design files. They are **read-only**; never edit them:
   - `C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\<NN-Department>\`
   - For Projects there is also a copy in the repo: `docs/design/06-Projects/`.
   - Open each page in a browser, then match it exactly: layout, colours, Almarai font, spacing, buttons.
5. The current code for that department:
   - `src/components/modules/<Department>.tsx` and its folder
   - `src/data/<dept>-navigation.ts`
   - `src/app/api/<dept>/*`
6. The finished examples. Copy their pattern, not their data:
   - `src/components/modules/IT.tsx`, and in `src/components/modules/it/`: `TicketsV2.tsx`, `ProjectsV2.tsx`, `ChangesV2.tsx`, `ReportsV2.tsx` and `SettingsV2.tsx`
   - `src/components/proto-v2/PageV2.tsx` and `types.ts` (the template). Each page is one config with these parts:
     - `kpis` (exactly 6)
     - `tabs`, `filters`, `columns`
     - `actions` (row actions in the drawer)
     - `extraButtons`, `panels`, `form`, `flowNote`
   - `src/components/modules/finance/DeptBudgetV2.tsx`: every department's "My budget" page must use this shared component. Do not build a new budget page.
   - `docs/it-service-desk-v2.md` shows how a finished department is documented.

## 3. How to split a department into phases

- Each phase covers 4 or 5 pages.
- Before writing code for a department, send the owner a **short plan**, then wait for OK. The plan lists:
  - the phases
  - for each page: its route and the file you will create
  - where each of the 6 KPI numbers comes from (table and column)
  - the server rules you will add
  - which old pages merge into which new page
  - anything in the design that has no data yet (say so honestly; do not fake it)
- Old routes and views in the navigation file must keep working. Map each old view to its new page. Do not create duplicate pages.

## 4. Rules you must not break

- **Real data only.** Every KPI, panel and row comes from the database through the existing APIs or `/api/data`.
  - No sample numbers, no "Sample figures" footer.
  - When there is no data, show "—" or an empty state that tells the user what to do next.
- **Keep every approval chain and workflow that already works.** Do not remove server checks.
  - Example: `/api/data` strips status changes for governed projects (`workflowStage`). Keep that.
- **Do all writes on the server.** Status changes, approvals and creates go through an API route that:
  - checks the user's role
  - checks the expected current status
  - writes one audit line
  Never trust the browser.
- **Do not change or remove working API routes, tables or columns.**
  - You may add a column with `addColumnIfMissing` in `src/lib/db.ts`.
  - You may add a new API action.
- **Do not break other departments.** Shared tables:
  - `projects` holds IT projects (`ITP-NNN`)
  - `finance_budgets` is read by every "My budget" page
  - events link to Finance
  Read the callers before you change shared code.
- **Design rules:**
  - Minimum text 12px, contrast 4.5:1.
  - Vector icons from `@/components/proto-v2/icons`. No emoji, no ✓ ⚠ ⇩ glyphs.
  - Light mode only.
  - Colours come from tokens (`--ocean`, `--sun`, `--moss`, `--ink`, `--crit`, `--mute`, `--line`). No new hex values.
  - Every button works or is disabled with a reason. No dead buttons.
  - One shell: no second title, menu or button row inside the page.
  - The logo is `public/brand/fac-logo*.png`. Do not add another logo.
- **PageV2 details:**
  - `panels` is already wrapped in a grid, so return a fragment of `<article>`s.
  - Row actions have no `disabledReason`; only `extraButtons` do.
  - Form hint text: `<p className="fnote"><Icon name="info" size={15}/>…</p>`.

## 5. Safety

- **Never touch the live database** `data/erp.db`, and never delete or reset any data.
  - To test, copy it to a temp folder: `cp data/erp.db <temp>/copy/erp.db`.
  - Run the copy server: `ERP_DATA_DIR=<temp>/copy NEXT_DIST_DIR=.next-check NODE_ENV=production node node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3406`
  - Get test login tokens with `node scripts/dev-login.mjs`. Never type the owner's passwords.
- **Never run `next build` into `.next`:** the live server on port 3404 uses it. Always build with `NEXT_DIST_DIR=.next-check`.
- **Never deploy.** Do not run `run-erp-3404.ps1`, and do not stop the 3404 server.
- **Do not commit or push.** The owner and Claude will review first.
- Do not edit these:
  - the Desktop design folder or `docs/design/`
  - `design-mockups/prototype/`
  - `src/components/proto-v2/generated/css.ts` (it is generated)
  - `.env`
  - the old folder `D:\Devloping\next-erp`
- Stop only processes you started.

## 6. Checks after each phase (all must pass, and show the real output)

1. `npx tsc --noEmit` shows no errors.
2. `npx vitest run`: the known baseline is **46 failed / 4512 passed**. There may be no new failures. Add tests for every new server rule in `src/__tests__/` (see `ItWorkflow.test.ts`).
3. `NEXT_DIST_DIR=.next-check npx next build` exits 0.
4. On the copy server, as admin and as a normal user of that department, for **each changed page and its neighbours**:
   - The page opens with no console errors.
   - There are 6 KPI cards, and the tabs and filters work.
   - A row drawer opens.
   - Each action saves, and the change survives a reload.
   - Exactly one audit line is written per action.
   - A user from another department cannot open it.
5. Take a screenshot at 1440×900 of each page next to its design HTML and list every difference.
6. Run `python scripts/build-page-registry.py`.
7. Check for duplicate HTML ids, duplicate functions and dead buttons.
8. Stop the 3406 server you started.

## 7. Report to the owner after each phase

Write the report in simple **Malayalam**, keeping English tech words. Use short tables. ADHD-friendly: the answer first, no long paragraphs.

- What was built, page by page.
- Check results, with numbers: tsc, vitest, build, browser.
- Every difference from the design, and why.
- What is not built yet. Name any disabled button and its reason.
- End with one question: "അടുത്ത phase തുടങ്ങട്ടെ?" ("Shall I start the next phase?")

When a whole department is finished, also add a "<Department> V2" section to `docs/` the same way as `docs/it-service-desk-v2.md`: routes, server rules, where each number comes from, known limits.

## 8. Start now

Start with **06 Projects, Phase 1**: Projects & Portfolio, Project Requests, Approvals, Tasks, Risks & Issues. Read `docs/agent-prompt-projects-v2.md` as well. Send the plan first and wait for OK.
