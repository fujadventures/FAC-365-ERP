# Projects V2 — Phase 2 Implementation Plan (Finish Projects Completely)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, owner-approved) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the Projects department so it matches a premium top-10 ERP: milestones+schedule with baseline vs forecast, job costing + budget page, site & quality (field ops), resources & timesheets, change requests page, reports page, settings page, and PageV2 restyle of the remaining old views.

**Architecture:** Same as Phase 1 — one `PageV2` config per page inside `ProtoV2`, wired through `Projects.tsx` view switch. New server-governed features get additive tables + CSRF-guarded API routes (role check + expected-status check + exactly one `project_activity` line per action). Existing tables (`project_costs`, `project_tasks`, `project_change_requests`, `project_workspace_records`, `project_finance_allocations`) are reused, not duplicated.

**Tech Stack:** Next.js 16 (Turbopack), React 19, TypeScript, sql.js WASM DB, Vitest.

**Spec:** `docs/agent-prompt-projects-v2.md`, `docs/opencode-projects-brief.md`, `docs/page-registry.md` § 06-Projects, design HTMLs in `docs/design/06-Projects/` (read-only).

## Global Constraints (same as Phase 1)

- Real data only; empty states with next-step text; "—" for missing numbers. No sample rows.
- Keep approval chain in `src/lib/project-workflow.ts` untouched; `it-workflow-store.ts` untouched.
- IT projects (`dept`/`category`=IT, `ITP-` codes) filtered from Projects pages.
- Additive DB changes only (`CREATE TABLE IF NOT EXISTS` / `addColumnIfMissing` in `ensureProjectSchema`, `src/lib/db.ts`).
- All writes server-side: `authenticateCsrf` + role check + expected-status check + one `project_activity` line per action; 403 role fail / 400 bad body / 409 status conflict.
- Design: min 12px text, contrast 4.5:1, icons from `@/components/proto-v2/icons`, light mode, token colours only, no dead buttons, one shell.
- Never touch `data/erp.db`; test on copy at port 3406 with `ERP_DATA_DIR`; build with `NEXT_DIST_DIR=.next-check`; no commits (owner reviews); stop only self-started processes; never run `run-erp-3404.ps1`; port 3404 server untouched.
- Baseline: vitest 46 failed / 4555 passed (after Phase 1's +43) — no new failures.

## Rulings (decided 2026-12-22 with owner's "finish projects everything" instruction)

- **Milestones** get their own table (`project_milestones`) — `projects.baselineMilestones` JSON column stays as the baseline snapshot only.
- **Site & Quality** reuses `project_workspace_records` (kind='site') — no new table; the kind/recordId pattern already exists.
- **Timesheets** get their own table (`project_timesheets`) — hours flow to `project_tasks.actualHrs` on submit/approve.
- **Job costing** reads existing `project_costs` (3 real rows exist) + `project_finance_lpos`; no new cost table.
- **Change Requests page** is read+decide over the existing `project_change_requests` table + `/api/projects/change-request` route (decisions stay server-side there).
- **Reports page** is derived (projects+costs+activity+audit) — no new tables; scheduled reports = display-only (no scheduler in Phase 2).
- **Settings page** is read-only over `project-workflow.ts` config (stages/thresholds); no new write path.
- Progress/AIA billing + retainage (gap #3) is **out of scope** for Projects Phase 2 — it belongs to Finance; flagged to owner.

## Review Focus

- Milestone slip = forecast − baseline, server-computed; baseline locked once `baselineLocked`=1 (409 on edit after lock).
- Timesheet submit → task `actualHrs` increases by exactly the submitted hours (one activity line, one audit line).
- Site record create with photo ref → `project_workspace_records` kind='site' + one activity line; close/resolved transitions enforced.
- Change-request decision path unchanged (existing route); new page only reads + links.
- Non-Projects user → 403 on every new API (browser check).
- IT projects never appear on any new page (test).
- Old views keep working; no duplicate pages.

---

### Task 1: Additive schema — `project_milestones`, `project_timesheets`

**Files:** Modify `src/lib/db.ts` (inside `ensureProjectSchema`); Test `src/__tests__/ProjectsPhase2Schema.test.ts`

**Produces:**
- `project_milestones (id TEXT PK, ref TEXT, projectId TEXT, name TEXT, phase TEXT, baselineDate TEXT, forecastDate TEXT, actualDate TEXT, owner TEXT, status TEXT, critical INTEGER DEFAULT 0, isDeleted INTEGER DEFAULT 0)`
- `project_timesheets (id TEXT PK, ref TEXT, projectId TEXT, taskId TEXT, person TEXT, weekStart TEXT, hours REAL, description TEXT, status TEXT, approvedBy TEXT, approvedAt TEXT, isDeleted INTEGER DEFAULT 0)`

- [ ] Step 1: Failing test asserting both tables + columns after `openDatabase()` on temp dir.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: DDL in `ensureProjectSchema` (CREATE TABLE IF NOT EXISTS + indexes on projectId/status).
- [ ] Step 4: Run → PASS.

### Task 2: API route `/api/projects/milestones`

**Files:** Create `src/app/api/projects/milestones/route.ts`; Test `src/__tests__/ProjectMilestonesApi.test.ts`

**Produces:** GET list (per project or all non-IT); POST `{action:'create'|'update'|'forecast'|'complete'|'delete'}`. Rules:
- create: PM/Manager of project; ref `PRJ-MS-NNN`; status Open.
- forecast: sets forecastDate (drives slip KPI); expected status Open/In progress.
- complete: sets actualDate, status Done; project must not be Completed/Cancelled/On Hold (mirror task rule).
- delete: PM/Manager; soft delete.
- **Baseline lock:** if `projects.baselineLocked`=1, update/forecast → 409 'Baseline is locked — raise a change request.'
- Every action: one `project_activity` line; audit via existing helper; idempotency via `operationId` (same pattern as Phase 1).

### Task 3: API route `/api/projects/timesheets`

**Files:** Create `src/app/api/projects/timesheets/route.ts`; Test `src/__tests__/ProjectTimesheetsApi.test.ts`

**Produces:** GET list (my entries for Employee, all for PM/Manager); POST `{action:'create'|'update'|'submit'|'approve'|'reject'}`. Rules:
- create/update: own draft only (person = current user); weekStart Monday of current week.
- submit: Draft → Submitted.
- approve/reject: PM/Manager; Submitted → Approved/Rejected; **approve adds hours to `project_tasks.actualHrs`** (exact delta, one activity line on the task + one audit line); idempotent (second approve of same id → 409, no double-count).
- hours > 24/week per person → 400.

### Task 4: API route `/api/projects/site`

**Files:** Create `src/app/api/projects/site/route.ts`; Test `src/__tests__/ProjectSiteApi.test.ts`

**Produces:** GET list (kind='site' records); POST `{action:'create'|'update'|'resolve'|'reopen'}` over `project_workspace_records` (kind='site', recordId `SITE-NNN`-style). Types: Daily log, Snag, Question to designer, Inspection, Safety. Fields per design `--site.html`: project, type, title, location, raisedBy, due, photos (refs), status Open/In progress/Resolved/Closed. Rules: PM/Manager create/update; resolve/reopen by raisedBy or PM/Manager; one activity line per action.

### Task 5: TDD loop for Tasks 2–4

Follow `src/__tests__/ItWorkflow.test.ts` pattern. Failing tests first: baseline-lock 409, slip computation, timesheet double-approve guard, site status transitions, role denial, IT exclusion. Implement until green.

### Task 6: `MilestonesV2.tsx` (Schedule & Milestones page)

**Design:** `docs/design/06-Projects/06-Projects--schedule.html`. Data: `/api/projects/milestones` + projects. 6 KPIs: Milestones next 90 days, Late, Average slip, Hit on time, Baselines changed, Review meetings (count of milestones with reviewDate in next 14 days — "—" when none). Tabs: All, Upcoming, Due soon, Late, Done. Columns: Milestone, Project, Owner, Baseline, Forecast, Slip (days), Critical, Status. Panels: Plan used so far (progress vs time), Next 30 days. Actions: add milestone, set forecast, complete.

### Task 7: `BudgetV2.tsx` (Budget & Cost page)

**Design:** `docs/design/06-Projects/06-Projects--budget.html`. Data: `/api/data?table=project_costs` + `/api/projects/finance` (allocations/LPOs) + projects. 6 KPIs: Approved budget, Committed (LPOs), Paid, Retention held ("—" until retention column exists), Over budget lines, Forecast overspend. Tabs: All, On track, Near limit, Over budget, Closed. Columns: Cost line, Project, Budget, Committed, Paid, Used, Status. Panels: Budget vs forecast at finish (EVM), Earned value per project, Cost lines. Read-only in Phase 2 (cost lines are created by Finance via existing routes; page shows them). Empty state: "Cost lines appear when Finance raises them."

### Task 8: `SiteV2.tsx` (Site & Quality page)

**Design:** `docs/design/06-Projects/06-Projects--site.html`. Data: `/api/projects/site`. 6 KPIs: Open snags, Questions overdue, Days logged this month, Inspections passed, Safety issues open, Average fix time. Tabs: All, Daily log, Snag, Question to designer, Inspection, Overdue. Columns: Item, Type, Project, Raised by, Due, Status. Panels: Today on site, Open snags by project, Site records. Actions: add record, resolve, reopen.

### Task 9: `ResourcesV2.tsx` (Resources & Timesheets page)

**Design:** `docs/design/06-Projects/06-Projects--resources.html`. Data: `/api/projects/timesheets` + `project_tasks` (assignee hours). 6 KPIs: Team, Over booked (>40h/week), Free capacity, Hours this week, Timesheets to approve, Labour cost ("—" until rates exist). Tabs: All, Over booked, Available, Submitted. Columns: Person, Role, Projects, Booked, Hours this week, Timesheet, Next free, Status. Panels: Booked next 8 weeks, Hours by project this week. Actions: log time (opens timesheet create), approve/reject timesheet (PM/Manager).

### Task 10: `ChangesV2.tsx` (Change Requests page)

**Design:** `docs/design/06-Projects/06-Projects--changes.html`. Data: `/api/data?table=project_change_requests` + projects. 6 KPIs: In review, Approved cost added · 2026, Time added · 2026, Rejected, Average decision time, Baseline versions (count of `project_finance_allocation_versions`). Tabs: All, Draft, In review, Approved, Rejected. Columns: Change, Ref, Project, Type, Cost impact, Time impact, Raised by, Status. Read + link to existing decision path (`/projects/workflow` or workspace) — **no new write path** (decisions stay on the existing change-request route).

### Task 11: `ReportsV2.tsx` (Reports page)

**Design:** `docs/design/06-Projects/06-Projects--reports.html`. Data: derived from projects + project_costs + project_activity + audit. 6 KPIs: Projects closed · 2026, On budget at close, On time at close, Lessons learned (count of projects with lessonsLearned), Scheduled reports ("—" — display only), Audit events · Dec. Tabs: All, Portfolio, Money, Schedule, Closeout, Audit. Panels: Tasks done per month, Latest activity, Reports. Buttons: export PDF/Excel via existing PageV2 export. No new tables.

### Task 12: `SettingsV2.tsx` (Settings page)

**Design:** `docs/design/06-Projects/06-Projects--settings.html`. Read-only over `project-workflow.ts`: approval stages, thresholds, health rules (CPI/SPI bands from `project-evm.ts`). Panels: Approval stages, Health rules. No write path (workflow config edits stay in admin).

### Task 13: Wire `Projects.tsx` + old-view map

- View switch: `gantt`→MilestonesV2, `budget`→BudgetV2, `site`→SiteV2 (new view id), `planning`→ResourcesV2, `workflow`→ChangesV2? No — keep `workflow` as-is (admin config), ChangesV2 gets its own id `changes`. `reports`→ReportsV2, `documents`→keep old (documents module owns it), `audit`→keep old, `calendar`→keep old until Milestones page ships calendar tab (Phase 3), `settings` new id → SettingsV2.
- Update `PROJECT_VIEWS` + `PROJECT_SIDEBAR_VIEWS` + `projectSidebarSection` accordingly.
- Old views that remain (calendar, gantt-old? no — gantt maps to MilestonesV2; board, mytasks, documents, audit, workflow) keep working.

### Task 14: Full check suite (owner's section 6)

- [ ] `npx tsc --noEmit` clean.
- [ ] `npx vitest run` ≤ 46 failed / 4555 passed baseline + new tests.
- [ ] `NEXT_DIST_DIR=.next-check npx next build` exit 0.
- [ ] Copy DB → port 3406; admin + normal user browser checks per new page (6 KPIs, tabs, filters, drawer, action persists, one audit line, cross-dept blocked); screenshots 1440×900 vs design; `python scripts/build-page-registry.py`; duplicate-id/dead-button scan; stop 3406.
- [ ] Malayalam report to owner; update `docs/projects-v2.md` Phase 2 section; then STOP for owner review.

## Known limits (honest)

- Progress/AIA billing + retainage (gap #3) out of scope — Finance domain; flagged.
- "Retention held" KPI shows "—" until a retention column exists.
- Scheduled reports display-only (no scheduler).
- Calendar view stays old-style until Phase 3 (milestone calendar tab).
- Old documents/audit views stay as-is (other modules own them).
