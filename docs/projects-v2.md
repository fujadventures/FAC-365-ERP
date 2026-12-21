# Projects V2 (Phase 1, Dec 2026)

Five Projects pages now use the approved design template (`PageV2` + `ProtoV2`),
matching `docs/design/06-Projects/06-Projects--{projects,requests,approvals,tasks,risks}.html`.
Phase 2 (Budget & Cost, Procurement, Contractors, Resources, Timesheets) and
Phase 3 (Site & Quality, Project Workspace, Reports, Settings) are not built yet.

| Page | Route | Component | Tables |
|---|---|---|---|
| Projects & Portfolio | `/projects/projects` | `src/components/modules/projects/v2/PortfolioV2.tsx` | `projects`, `project_tasks`, `project_workspace_records` |
| Project Requests | `/projects/requests` (new) | `v2/RequestsV2.tsx` | `project_requests` (new) |
| Approvals | `/projects/approvals` | `v2/ApprovalsV2.tsx` | `projects` (workflow history), change requests in `project_workspace_records` |
| Tasks | `/projects/tasks` | `v2/TasksV2.tsx` | `project_tasks`, `project_task_checklist` (new), `project_checklist_templates` (new) |
| Risks & Issues | `/projects/risks` (new) | `v2/RisksV2.tsx` | `project_risks` (new) |

`src/components/modules/projects/v2/router.tsx` picks the page from the view id.
Old view ids still work: `myprojects` opens the Mine tab, `mytasks` the My tasks
tab and `board` the Board view of Tasks. Any route with `?project=<id>` keeps the
older one-project workspace until Phase 3.

Projects pages alone use the design's own colours and the FuturaCyrillic font
(`ProtoV2 theme="projects"`, `src/components/proto-v2/projectsTheme.ts`,
fonts in `public/fonts/projects/`). Other departments are unchanged.

## Where each number comes from

- **Portfolio**: CPI and SPI from `computeEvm` / `portfolioEvm` (`src/lib/project-evm.ts`);
  a dash when no earned value is recorded. Status words (On track, At risk, Delayed)
  come from `projectStatus` in `v2/shared.tsx`.
- **Requests**: score = fit + value + risk + urgency, each 0–25, total out of 100
  (`requestScore`, `src/lib/project-requests.ts`). Ranking puts scored and in-approval
  requests by score, ties by the earlier submit time. The cut line is the Projects
  capital fund for this year from `finance_budgets`; with no fund the line is hidden.
- **Approvals**: one row per project at an approval stage, closure, return or change
  request (`inboxItems`, `src/lib/project-approval-inbox.ts`). Due buckets are Overdue,
  Today, Within 4 days, Later. Working days skip Saturday and Sunday (`src/lib/working-days.ts`).
- **Tasks**: checklist % = (OK + N/A) ÷ all lines, weighted (`checklistProgress`,
  `src/lib/task-checklist.ts`). Hours this week come from task time entries.
- **Risks**: score = likelihood × impact with Low 1, Medium 3, High 5; an issue's
  likelihood is Happened (5) (`riskScore`, `src/lib/project-risks.ts`). High = 15 or more.

## Server rules

- Every action checks the expected current status (or stage and history length for
  project approvals) and answers 409 when the record changed. Each save writes one
  `project_activity` line.
- Requests: anyone can draft; only Projects staff (or organisation access) can score,
  send, park, resume or reject. **Send** makes a governed draft project linked both
  ways (`projects.requestId`, `project_requests.projectId`). Once the project is
  approved the request locks its approved budget.
- Approvals go through `/api/projects/review` as before. When the named approver is
  out of office, the covering person can act (`pickApprover`); the record shows
  "X on behalf of Y". A per-project delegation now ends on its `delegatedUntil` date.
- Tasks: `/api/projects/workspace` `time` also takes remaining hours, expected finish
  and progress 0–99. A task cannot reach 100% while a checklist line is Not OK.
- Checklists (`/api/projects/checklist`): Projects staff, the project manager, the
  task's assignee and team members can read a task's checklist; staff, the manager
  and the assignee can change it.
- Risks (`/api/projects/risks`): the project team adds and updates items; escalate,
  log decision, close, reopen, set residual and "happened → issue" are kept in the
  item's decision log. Old `project_workspace_records` risks are imported once as
  `WSR-` items. Projects whose CPI or SPI falls under 0.9, or that run 30 days late,
  get one automatic issue (`AUTO-`) per project and rule (`healthBreaches`).

## Template additions (`src/components/proto-v2`)

- `views`: extra list views (Cards, Timeline, Board, Calendar, Heatmap) with their own render.
- `initialTab`, `initialView`: open a page on a given tab or view.
- `drawerExtra(row)`: extra content under the drawer details (checklist, scores).
- `flowAt(row)`: which flow step a record is on, when the status word is not enough.

## Database (additive only)

`ensureProjectPhase1Schema` in `src/lib/db.ts` creates `project_requests`,
`project_risks`, `project_task_checklist`, `project_checklist_templates` with
`CREATE TABLE IF NOT EXISTS`, and adds `projects.requestId` with `addColumnIfMissing`.
Nothing is dropped or rewritten.

## Known limits

- Payment certificates and timesheets do not show in Approvals yet (Phase 2).
- The PageV2 flow strip still draws a check-mark character (shared template, older code).
- Org-wide dated delegation reuses the existing `approval_delegations` table.
- The 1440px screenshot check was not run in the cloud (no browser there); run it on the PC.
