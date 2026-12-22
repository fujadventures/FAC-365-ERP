# Projects V2 — Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (native, owner-approved) to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild 5 Projects inner pages (Portfolio, Requests, Approvals, Tasks, Risks & Issues) in the approved PageV2 design template with real data and two new server-governed features (requests+scoring, risks+issues).

**Architecture:** Each page = one `PageV2` config inside `ProtoV2`, rendered by `Projects.tsx` view switch (IT pattern: `src/components/modules/IT.tsx` + `it/TicketsV2.tsx`). New data (requests, risks) gets additive tables + CSRF-guarded API routes that check role, expected status, and write exactly one `project_activity` line.

**Tech Stack:** Next.js 16 (Turbopack), React 19, TypeScript, sql.js WASM DB, Vitest.

**Spec:** `docs/agent-prompt-projects-v2.md`, `docs/opencode-projects-brief.md`, `docs/page-registry.md` § 06-Projects, design HTMLs in `docs/design/06-Projects/` (read-only).

## Global Constraints

- Real data only; empty states with next-step text; "—" for missing numbers. No sample rows.
- Keep approval chain in `src/lib/project-workflow.ts`; `/api/data` governed-project status strip untouched.
- IT projects (`dept`/`category`=IT, `ITP-` codes) filtered out of Projects pages; `it-workflow-store.ts` untouched.
- Additive DB changes only, via `addColumnIfMissing` / `CREATE TABLE IF NOT EXISTS` in `ensureProjectSchema` (`src/lib/db.ts`).
- All writes server-side: `authenticateCsrf` + role check + expected-status check + one `project_activity` line.
- Design: min 12px text, contrast 4.5:1, icons from `@/components/proto-v2/icons`, light mode, token colours only, no dead buttons, one shell.
- Never touch `data/erp.db`; test on copy at port 3406 with `ERP_DATA_DIR`; build with `NEXT_DIST_DIR=.next-check`; no commits (owner reviews).
- Baseline: vitest 46 failed / 4512 passed — no new failures.

## Review Focus

- Request approved → must become a real `projects` row entering the existing chain, and exactly one activity line (pinned in Task 3 tests).
- Concurrent status change (two approvers) → second write rejected by expected-status check (Task 3/4 tests).
- Non-Projects user opening pages/APIs → 403 (Task 3/4 + browser check).
- Blocked task with unfinished dependency cannot move to In progress (Task 8).
- IT projects never appear in Portfolio rows/KPIs (Task 6).

---

### Task 1: Additive schema — `project_requests`, `project_risks`

**Files:** Modify `src/lib/db.ts` (inside `ensureProjectSchema`); Test `src/__tests__/ProjectRequestsRisksSchema.test.ts`

**Interfaces:**
- Produces: table `project_requests (id TEXT PK, ref TEXT, title TEXT, description TEXT, dept TEXT, requestedBy TEXT, estimate REAL, fitScore INTEGER, valueScore INTEGER, riskScore INTEGER, urgencyScore INTEGER, totalScore INTEGER, rank INTEGER, status TEXT, submittedAt TEXT, decidedAt TEXT, decidedBy TEXT, decisionReason TEXT, projectId TEXT, isDeleted INTEGER DEFAULT 0)`
- Produces: table `project_risks (id TEXT PK, ref TEXT, projectId TEXT, type TEXT, title TEXT, description TEXT, likelihood TEXT, impact TEXT, score INTEGER, owner TEXT, plan TEXT, reviewDate TEXT, escalated INTEGER DEFAULT 0, escalatedAt TEXT, escalatedBy TEXT, status TEXT, decisions TEXT, createdBy TEXT, createdDate TEXT, closedDate TEXT, isDeleted INTEGER DEFAULT 0)`

- [ ] Step 1: Write failing test asserting both tables + columns exist after `openDatabase()` on a temp dir (follow an existing schema test's pattern).
- [ ] Step 2: Run → FAIL (tables missing).
- [ ] Step 3: Add DDL to `ensureProjectSchema` ddl array (CREATE TABLE IF NOT EXISTS + indexes on projectId/status).
- [ ] Step 4: Run → PASS.

### Task 2: API route `/api/projects/requests`

**Files:** Create `src/app/api/projects/requests/route.ts`; Test `src/__tests__/ProjectRequestsApi.test.ts`

**Interfaces:**
- Consumes: `authenticateCsrf` (`src/lib/auth.ts`), `saveDb`/`queryAll`/`upsert` (`src/lib/db.ts`), `nowStr`-style timestamps.
- Produces: GET (list for dept/role), POST `{action:'create'|'score'|'submit'|'approve'|'reject'|'park'}`. Rules:
  - create: any authenticated user; status Draft; ref `PRJ-REQ-NNN`; one activity line per project? No — requests are pre-project: log to `project_activity` only after a project row exists; before that write to `audit_logs` via existing helper used by other routes.
  - score: Manager+; sets 4 scores (0–25 each), totalScore, rank (recomputed across open requests).
  - submit: owner or Manager; Draft/Scoring → In approval.
  - approve: Final approver per `projectApprovalThreshold` chain roles; In approval → Approved; **creates `projects` row** (code `PRJ-NNNN`, approvedBudget=estimate, workflowStage set by existing `project-workflow.ts` entry) and one `project_activity` line.
  - reject/park: Manager+; expected status enforced; wrong status → 409.
  - Every transition validates expected current status; response 403 role fail, 400 bad body, 409 status conflict.

### Task 3: API route `/api/projects/risks`

**Files:** Create `src/app/api/projects/risks/route.ts`; Test `src/__tests__/ProjectRisksApi.test.ts`

**Produces:** GET list; POST `{action:'create'|'update'|'escalate'|'close'|'decision'}`. Score computed server-side = likelihood(1/3/5) × impact(1/3/5) (Happened forces impact 5). create: PM/Manager of the project or any staff assigned as owner. escalate: Manager+. close: owner+Manager. One `project_activity` line per action. Expected-status checks; 409 on conflict.

### Task 4: TDD loop for Tasks 2–3 server rules

**Files:** `src/__tests__/ProjectRequestsApi.test.ts`, `src/__tests__/ProjectRisksApi.test.ts` (pattern: `src/__tests__/ItWorkflow.test.ts`)

- [ ] Failing tests first: role denial, status conflict 409, approve-creates-project + exactly one activity line, score computation, rank recompute, blocked-by-status create.
- [ ] Implement routes until green.

### Task 5: `PortfolioV2.tsx`

**Files:** Create `src/components/modules/projects/PortfolioV2.tsx`; modify `src/components/modules/Projects.tsx` view switch

**Consumes:** `/api/data?table=projects` (existing), `portfolioEvm`/`evmHealth` from `src/lib/project-evm.ts`.
**Design:** `docs/design/06-Projects/06-Projects--portfolio.html`. 6 KPIs: Active projects (status active, non-IT), Portfolio budget (SUM approvedBudget), CPI & SPI (portfolioEvm), Delayed (endDate past, progress<100), Milestones this month (`project_workspace_records` type milestone; "—" when table empty). Tabs: All, Mine, In approval, Planning, On track, At risk, Delayed, Closed. Columns per registry. Panels: cost/time health, budget by strategic goal. Buttons: New project request → opens Requests page.

### Task 6: `RequestsV2.tsx`

**Design:** `--requests.html`. Data: `/api/projects/requests`. 6 KPIs per plan. Score panel explains 4×25. "Asked for vs money left" compares SUM(estimate open) vs capital fund from `finance_budgets` (Projects category; "—" if none). Empty state: "Raise the first request".

### Task 7: `ApprovalsV2.tsx`

**Design:** `--approvals.html`. Unified inbox: `project_approvals` + `project_reviews` pending + `project_change_requests` (In review) + `project_finance_allocations` (Proposed) + `projects` with `currentApprover`=me. Tabs: Waiting for me, With others, Approved, Returned. Actions reuse existing approval APIs (no new write paths except none).

### Task 8: `TasksV2.tsx`

**Design:** `--tasks.html`. Data: `project_tasks`. Views: Table + Board (old `board` view) + My tasks chip (old `mytasks`). Blocked = status Blocked or dependency unfinished → cannot Start (server rule in existing task status path if present, else client guard + activity note). 6 KPIs from status/dueDate/actualHrs.

### Task 9: `RisksV2.tsx`

**Design:** `--risks.html`. Data: `/api/projects/risks`. Tabs All/Risk/Issue/Escalated/Closed. Panel: highest scores, open by project. Actions: add, escalate, close, log decision. Empty state.

### Task 10: Wire `Projects.tsx` + old-view map

- Modify view switch: `projects`→PortfolioV2, `requests`→RequestsV2, `approvals`→ApprovalsV2, `tasks`→TasksV2, `risks`→RisksV2; map `myprojects`→PortfolioV2(Mine), `mytasks`→TasksV2(Mine), `board`→TasksV2(Board), `planning` risk part→RisksV2 (capacity stays old until Phase 2). Update `PROJECT_SIDEBAR_VIEWS` labels minimally; no duplicate pages.

### Task 11: Full check suite (owner's section 6)

- [ ] `npx tsc --noEmit` clean.
- [ ] `npx vitest run` ≤ 46 failed baseline.
- [ ] `NEXT_DIST_DIR=.next-check npx next build` exit 0.
- [ ] Copy DB → port 3406; admin + normal user browser checks per page (6 KPIs, tabs, filters, drawer, action persists, one audit line, cross-dept blocked); screenshots 1440×900 vs design; `python scripts/build-page-registry.py`; duplicate-id/dead-button scan; stop 3406.
- [ ] Malayalam report to owner; "Projects V2" section stub in docs/.

## Known limits (honest)

- Requests & Risks start empty (by design; no fake data).
- "Milestones this month" and time-logged KPIs show "—" until Phase 2/3 tables are populated.
- Design sample rows (Snoopy Island jetty etc.) never rendered.