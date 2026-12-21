# Projects Phase 1 (PageV2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild Projects & Portfolio, Project Requests, Approvals, Tasks and Risks & Issues in the PageV2 design template on real data, plus the research additions the owner picked (A: inside the design; B: new visuals, built only after the owner approves the mocks).

**Architecture:** One PageV2 config per page under `src/components/modules/projects/`, rendered from `Projects.tsx` by view id, like `IT.tsx`. Rules live in small pure libs under `src/lib/` (unit-tested); every write goes through a server route that checks role, expected status and writes exactly one `project_activity` line. Existing approval chain, workflow (`project-workflow.ts`), task workspace actions and calculations (`project-evm.ts`, `project-cpm.ts`) are reused, not rewritten. Database changes are additive (`CREATE TABLE IF NOT EXISTS`, `addColumnIfMissing`).

**Tech Stack:** Next.js 16, React, TypeScript, sql.js, vitest.

**Spec:** `docs/agent-prompt-projects-v2.md` (brief), `docs/opencode-projects-brief.md` (features), `docs/page-registry.md` § 06-Projects, design `docs/design/06-Projects/06-Projects--{portfolio,requests,approvals,tasks,risks}.html` (read-only), research picks in `/mnt/project-files/projects-phase1/reports/Project ERP feature comparison.md`.

## Global Constraints

- CLAUDE.md rules 1–15 and AGENTS.md apply; read `node_modules/next/dist/docs/` before any routing API not already used in the repo.
- Approval chain unchanged: Department Manager → Finance Review → Strategic Review → Final Authorized Approval. Governed projects (`workflowStage` set) change status only through the workflow; keep `/api/data` stripping.
- `erp_settings.projectApprovalThreshold` stays the AED limit for approval.
- IT projects (`dept`/`category` IT, code `ITP-NNN`, `approvedBudget` 0 until approved) show correctly; `src/lib/it-workflow-store.ts` keeps working.
- Real data only; empty state or "—" when none. Design sample rows are never shipped.
- 12px minimum text, contrast 4.5:1, icons from `@/components/proto-v2/icons`, no emoji/glyphs, light mode, tokens only (`--ocean --sun --moss --ink --crit --mute --line`), no new hex.
- Every button works or is disabled with a reason (`extraButtons.disabledReason`). Row actions have no `disabledReason`; hide with `show`.
- Form hints: `<p className="fnote"><Icon name="info" size={15}/>…</p>`. `panels` returns a fragment of `<article>`s.
- Never touch live `data/erp.db`; tests on a scratch copy with `ERP_DATA_DIR`. Build only with `NEXT_DIST_DIR=.next-check`. No deploy, commit or push without the owner's yes.
- Do not edit `docs/design/`, `design-mockups/prototype/`, `src/components/proto-v2/generated/css.ts`, `.env`.
- Vitest baseline 46 failed / 4512 passed (owner's PC); record this machine's own baseline in Task 0 and allow no new failures.

## Review Focus

- A user who is not the current approver (and not an active delegate) calls an approval action through the API: must get 403, nothing written.
- A delegation whose end date has passed: the delegate must lose the right to act the next day (date compared in Asia/Dubai).
- A request or risk edited while "In approval"/"Closed" via `/api/data`: key fields must not change.
- Starting a task whose predecessor is not done: refused with "Complete the predecessor tasks first." (existing rule) from the new page too.
- Empty database: every page renders 6 KPI cards with "—", empty table text and no console error; no division by zero in CPI/SPI or waterline.

---

### Task 0: Workspace and baseline

**Files:** none committed.

- [ ] **Step 1:** `npm ci` (owner's yes required: installs what `package-lock.json` lists).
- [ ] **Step 2:** Make scratch DB dir `$SCRATCH/copy/`; if the owner supplies an `erp.db` copy put it there, else start empty (schema is created by `db.ts`).
- [ ] **Step 3:** Run `npx tsc --noEmit` and `npx vitest run`; write counts to the working notes as this machine's baseline.

### Task 1: PageV2 view switch (design-required)

The design has a `seg2` switch: Portfolio Table/Cards/Timeline, Requests Table/Cards, Tasks Table/Board/Calendar, Risks Table/Heatmap.

**Files:**
- Modify: `src/components/proto-v2/types.ts`, `src/components/proto-v2/PageV2.tsx`
- Test: `src/__tests__/PageV2Views.test.tsx`

**Interfaces:**
- Produces: `PageConfig.views?: { label: string; render: (rows: T[], open: (row: T) => void) => ReactNode }[]` — the first entry is the table itself when `label === 'Table'` and `render` is omitted (make `render` optional for 'Table').

- [ ] **Step 1: Failing test** `renders a seg2 switch with the configured labels and shows the chosen view` — config with views `[{label:'Table'},{label:'Board', render:()=> <div>board-view</div>}]`; expect buttons "Table","Board" inside `.seg2`; click Board → text `board-view` shown and table hidden; tabs/search still filter the rows passed to `render`.
- [ ] **Step 2:** Run `npx vitest run src/__tests__/PageV2Views.test.tsx` → FAIL.
- [ ] **Step 3:** Implement in the list card header (`.pa .seg2`, design markup `<span class="seg2"><span class="on">…`); rows given to `render` are the filtered rows; selection persists in the saved view state.
- [ ] **Step 4:** Run the test → PASS; run all PageV2 tests → no new failures.

### Task 2: Additive schema

**Files:**
- Modify: `src/lib/db.ts`
- Test: `src/__tests__/ProjectsPhase1Schema.test.ts`

**Interfaces (tables, all `TEXT` unless noted):**
- `project_requests(id PK, ref, title, dept, requestedBy, problem, benefit, estimate REAL, months INTEGER, team, businessCase, fit INTEGER, value INTEGER, risk INTEGER, urgency INTEGER, status, projectId, relatedIds, lockedBudget REAL, parkedReason, rejectedReason, submittedAt, createdBy, createdAt, version INTEGER)`
- `project_risks(id PK, projectId, type /*Risk|Issue*/, title, likelihood, impact, score INTEGER, owner, plan, reviewDate, status, escalated INTEGER, costImpact REAL, delayDays INTEGER, resolutionDate, linkedTaskIds, decisions /*JSON*/, residualLikelihood, residualImpact, responses /*JSON*/, sourceRiskId, sourceRule, raisedBy, createdAt, version INTEGER)`
- `project_approval_delegates(id PK, fromUser, toUser, startDate, endDate, scope, createdBy, createdAt, active INTEGER)`
- `project_task_checklist(id PK, taskId, item, result /*''|OK|Not OK|N/A*/, weight INTEGER, sort INTEGER, templateId)`; `project_checklist_templates(id PK, name, items /*JSON*/, createdBy, createdAt)` — B, only after mock approval.

- [ ] **Step 1: Failing test** `creates the five Phase 1 tables on an empty database and keeps existing tables` — open a fresh DB through the test helper used by `ProjectWorkspaceIntegration.test.ts`; `PRAGMA table_info` returns the listed columns; `projects`, `project_tasks`, `project_approvals` unchanged.
- [ ] **Step 2–4:** fail → add `CREATE TABLE IF NOT EXISTS` + indexes on `projectId`/`taskId` → pass.
- [ ] **Step 5:** Add the new tables to `src/lib/table-access.ts` only as server-only (not writable through `/api/data`).

### Task 3: Request rules

**Files:** Create `src/lib/project-requests.ts`; Test `src/__tests__/ProjectRequests.test.ts`

**Interfaces:**
- `requestScore(r): number` — fit+value+risk+urgency, each clamped 0–25.
- `rankRequests(rs): (R & { rank: number })[]` — open requests (Scoring, In approval) by score desc, ties by earlier `submittedAt`.
- `waterline(ranked, available: number | null): { id: string; cumulative: number; aboveLine: boolean }[]` — `aboveLine` while cumulative ≤ available; all false when `available` null.
- `whatIf(ranked, excluded: string[], shiftYear: Record<string, number>)` — B; same shape, no writes.
- `requestTransition(status, action, actorRoles): { ok: true; next: string } | { ok: false; error: string }` — Draft→Scoring (`score`), Scoring→In approval (`send`), Draft|Scoring→Parked (`park`, reason), any open→Rejected (`reject`, reason), Parked→Scoring (`resume`).

- [ ] Tests: `scores 4×25 to 100 and clamps`, `ranks by score then submitted date`, `waterline marks rows until the money left is used`, `waterline with no fund marks none`, `send needs all four scores`, `park and reject need a reason`.
- [ ] Fail → implement → pass.

### Task 4: Requests API

**Files:** Create `src/app/api/projects/requests/route.ts`; Test `src/__tests__/ProjectRequestsApi.test.ts`

- GET: requests visible to the user (Projects dept + org access see all; others their own), each with `rank`, `aboveLine`; `fund` = money left from `finance_budgets` rows for department Projects whose category is capital (null if none — panel shows "—" and note).
- POST `{ action, id?, expected?, fields }`: `create`, `score`, `send`, `park`, `resume`, `reject`, `relate`. Role check via `projectRolesForUser`; `expected` must equal stored status (409 otherwise); exactly one `project_activity` row.
- `send` creates a governed project via the existing submit path in `review/route.ts` (extract the shared function, do not copy), sets `projects.requestId`(new column) and `project_requests.projectId` (two-way link), status In approval.
- GET derives Approved when the linked project left approval stages, writing `lockedBudget = approvedBudget` once; Rejected when the project was rejected.
- Requests In approval / Approved: `score`/edit refused (lock).
- [ ] Tests: `send creates one governed project and links both ways`, `wrong expected status returns 409 and writes nothing`, `non-Projects user cannot score`, `approved request locks budget once`.

### Task 5: Risk and issue rules + API

**Files:** Create `src/lib/project-risks.ts`, `src/app/api/projects/risks/route.ts`; Tests `src/__tests__/ProjectRisks.test.ts`, `ProjectRisksApi.test.ts`

**Interfaces:**
- `LEVEL = { Low: 1, Medium: 3, High: 5, Happened: 5 }`; `riskScore(l, i): number` (max 25); `isHigh(score) = score >= 15`.
- `riskTransition(status, action)`: Open→Watching (`update-plan`, needs plan + reviewDate), any open→Escalated (`escalate`, reason), any→Closed (`close`, reason), `log-decision` keeps status and appends `{who, when, text}` to `decisions`.
- `occurToIssue(risk, actual: { cost, days }): Issue` — new row type Issue, `sourceRiskId`, `costImpact`, `delayDays`; risk set Closed with decision "Happened".
- `reviewOverdue(r, today)`.
- `healthIssues(projects, evmById, rules)` — B: one Issue per project+rule (`sourceRule` key `cpi<0.9` etc.), deduped against open rows.
- `residualScore(r)` — B.
- API GET: rows for projects the user can see; first GET copies existing `project_workspace_records` risk records into `project_risks` once (marker in `erp_settings.projectRisksImported`), deleting nothing.
- POST actions as above + `create`, `link-task`; same role/expected/activity rules.
- [ ] Tests: `score Low×High = 5, High×High = 25`, `update plan needs a review date`, `occur creates one linked issue and closes the risk`, `import runs once and keeps the workspace records`, `closed risk cannot be edited`.

### Task 6: Approval inbox + delegation

**Files:** Create `src/lib/project-approval-inbox.ts`, `src/app/api/projects/approvals/route.ts`; Modify `src/app/api/projects/review/route.ts` (delegate check only); Test `src/__tests__/ProjectApprovalInbox.test.ts`

**Interfaces:**
- `dueBucket(due: string | undefined, today: string): 'Overdue' | 'Today' | 'Within 4 days' | 'Later' | 'No due date'` (Asia/Dubai dates).
- `activeDelegation(delegates, user, today)` → the `fromUser`s this user may act for.
- `inboxItems({ projects, changeRequests, user, delegations, config })` → `{ id, kind: 'Project'|'Stage gate'|'Change request'|'Payment certificate'|'Timesheet', ref, project, amount, requestedBy, status: 'Waiting for me'|'With others'|'Approved'|'Returned', waiting, due, bucket, chain }`. Payment certificates and timesheets return none until Phase 2 (tab note says so).
- Review route: an actor who is an active delegate of the current approver may act; the step and activity line read "X on behalf of Y". Reject/Return already require a reason (`actionRequiresReason`).
- Delegate action: POST `/api/projects/approvals { action: 'delegate', toUser, startDate, endDate }`, end ≥ start, max 90 days.
- [ ] Tests: `bucket Overdue/Today/Within 4 days/Later/None`, `expired delegation gives no right`, `delegate approve writes on-behalf-of`, `non-approver 403`.

### Task 7: Task rules for the new page

**Files:** Modify `src/lib/project-workspace.ts` (`ProjectTaskUpdate` gets `remainingHours?: number; expectedFinish?: string`), `src/app/api/projects/workspace/route.ts` (`time` action accepts them); Create `src/lib/working-days.ts`; Tests `src/__tests__/WorkingDays.test.ts`, extend `ProjectWorkspaceIntegration.test.ts`

- `addWorkingDays(date, n, holidays: string[])` — Saturday/Sunday off (UAE), holidays from `project calendar` records of type Holiday.
- "In review": assignee "Mark done" → existing completion review (`completionApproved=false`); reviewer approve → Done; return → In progress with note.
- B (after mock OK): checklist actions `checklist-set`, `checklist-from-template`; % complete = weighted OK+N/A share when a checklist exists.
- [ ] Tests: `Friday + 1 working day = Monday`, `log time saves remaining hours and % complete`, `start with unfinished predecessor is refused`.

### Task 8–12: Pages

Each page: `src/components/modules/projects/<Page>V2.tsx`, shared loader `projects/shared.tsx` (`useProjectsData()` → projects, tasks, workspace, currentUser, reload). Columns, KPIs, tabs, filters, panels, flow, actions and form exactly as in the design `__META`/`__ROWS` and page registry. Tests: one render test per page in `src/__tests__/ProjectsV2Pages.test.tsx` (6 KPIs, tab labels, empty state).

- **8 PortfolioV2** (`/projects/projects`): KPIs Active projects, Portfolio budget, CPI, SPI (`portfolioEvm`), Delayed, Milestones this month; tabs All/Mine/In approval/Planning/On track/At risk/Delayed/Closed; panels Cost and time health, Budget by strategic goal; views Table/Cards/Timeline; actions Submit for approval, Open workspace, Put on hold, Close project (review route); more: Phase, Code, Approval chain, Spent so far, EAC, Portfolio score, Strategic goal + A: open tasks overdue, open risks, pending approvals; "Copy from template" uses workspace templates.
- **9 RequestsV2** (`/projects/requests`): panels How a request is scored, Asked for vs money left (waterline line; B: what-if toggles); actions Score, Send for approval, Park, Reject; form New request; more: Score breakdown, Team needed, linked project.
- **10 ApprovalsV2** (`/projects/approvals`): tabs Waiting for me/With others/Approved/Returned; filters Type, Project, Amount; actions Approve, Return, Reject, Delegate; Waiting shows bucket chip text; panel Waiting.
- **11 TasksV2** (`/projects/tasks`): tabs All/My tasks/To do/In progress/In review/Blocked/Done; views Table/Board/Calendar (B: Timeline/Gantt); actions Start, Log time (hours, remaining, %), Mark blocked (reason), Mark done; more: Hours, Depends on, Blocked because, Time logged this week; B: checklist section.
- **12 RisksV2** (`/projects/risks`): tabs All/Risk/Issue/Escalated/Closed; views Table/Heatmap; actions Update plan, Escalate, Log decision, Close + A: Risk happened (→ issue), link task; more: Impact, Likelihood, Plan, Decision log, cost impact, delay; B: residual score + response actions, auto-issues from health rules.

### Task 13: Routing, sidebar, old views

**Files:** Modify `src/data/project-navigation.ts` (add `requests`, `risks`), `src/components/modules/Projects.tsx`, `src/components/layout/Sidebar.tsx` if it lists project links.

- `projects`, `requests`, `approvals`, `tasks`, `risks` render the V2 pages; `myprojects` → `/projects/projects?tab=Mine`; `mytasks` → `/projects/tasks?tab=My tasks`; `board` → `/projects/tasks?view=Board`; `dashboard`, `planning`, `budget`, `gantt`, `calendar`, `reports`, `audit`, `documents`, `workflow` unchanged until Phases 2–3.
- [ ] Test: `old view ids land on the new page with the right tab`.

### Task 14: Docs, registry, checks, report

- [ ] Append "Projects V2" to `docs/` like `docs/it-service-desk-v2.md` (routes, server rules, number sources, limits).
- [ ] `python scripts/build-page-registry.py`.
- [ ] `npx tsc --noEmit`; `npx vitest run` vs baseline; `NEXT_DIST_DIR=.next-check npx next build`.
- [ ] Copy server: `ERP_DATA_DIR=$SCRATCH/copy NEXT_DIST_DIR=.next-check NODE_ENV=production node node_modules/next/dist/bin/next start -p 3406`; token via `node scripts/dev-login.mjs`; per page as admin and a Projects user, call every action through the API, re-read, count exactly one `project_activity` row each.
- [ ] Browser screenshots at 1440×900 against the design (brief check 5): this cloud session has no browser; run `scripts/proto-shot.mjs`/`design-match.mjs` on the owner's PC or a session with Chrome.
- [ ] Duplicate ids/functions/dead-button scan; design-superpowers:design-review (code vs design HTML); code-review; superpowers:verification-before-completion.
- [ ] Report in Malayalam; end with "Phase 1 commit ചെയ്യട്ടെ?".
