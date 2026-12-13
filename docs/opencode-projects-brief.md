# Projects department: rebuild brief (for OpenCode)

Read this whole file before you change anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Projects section look **exactly** like the approved design and work with real saved
data. Keep what already works:
- **Approval chain** in `src/lib/project-workflow.ts`:
  1. Department Manager
  2. Finance Review (only when money is involved)
  3. Strategic Review (only when the project is strategic)
  4. Final Authorized Approval
- **Calculations already in the codebase. Reuse them and do not write new ones:**
  - Earned value: `src/lib/project-evm.ts` (`computeEvm`, `evmHealth`, `portfolioEvm`)
  - Critical path: `src/lib/project-cpm.ts` (`computeCpm`)
  - Closeout: `src/lib/project-closeout.ts`
  - Costing: `src/lib/project-costing.ts`
- **Existing tables:**
  - `projects`, `project_tasks`, `project_approvals`, `project_change_requests`, `project_costs`
  - `project_finance_allocations` (+ `_versions`), `project_finance_lpos`
  - `project_reviews`, `project_activity`, `project_workspace_records`, `project_workspace_files`
- **Existing APIs:** `/api/projects/*` (budget, change-request, finance, review, workflow-config, workspace).

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar (open in a browser) | http://localhost:3491/06-Projects.html, then the sidebar. Built files: `design-mockups/prototype-v2/06-Projects--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/06-Projects/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/projects_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

The layout is the same template as the Finance, Administration, Assets and Events "-new" pages. From top to bottom:
1. **Header:** icon tile, title, subtitle, Reporting period, Fiscal year, Customize, Refresh, Excel, PDF.
2. **Breadcrumb.**
3. **6 KPI tiles.**
4. **Panels and note bar.**
5. **Table card:**
   - title and view switch
   - status chips with counts
   - search and filter dropdowns
   - Filters, Export, the extra buttons and the primary button
6. **Rows** with a › arrow.
7. **Right drawer:**
   - details
   - "More details", which holds the columns marked `drop=` in the specs
   - status flow
   - actions

Do not invent new visuals. Reuse the shared components that were already built for those pages.

## Pages: 16 old pages become 12 (+ Settings)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/projects` | `06-Projects.html` (original, keep) | dashboard |
| 2 | Projects & Portfolio | `/projects/projects` | `--portfolio-new` | projects, my-projects ("Mine" chip) |
| 3 | Project Requests | `/projects/requests` | `--requests-new` | new |
| 4 | Project Workspace | `/projects/workspace` | `--workspace-new` | documents (+ one project's plan, money, team and files) |
| 5 | Tasks | `/projects/tasks` | `--tasks-new` | tasks, my-tasks ("My tasks" chip), board (Board view) |
| 6 | Schedule & Milestones | `/projects/gantt` | `--schedule-new` | gantt, calendar (views) |
| 7 | Resources & Timesheets | `/projects/planning` | `--resources-new` | capacity part of risks |
| 8 | Budget & Cost | `/projects/budget` | `--budget-new` | budget |
| 9 | Site & Quality | `/projects/site` | `--site-new` | new |
| 10 | Change Requests | `/projects/workflow` | `--changes-new` | change-requests |
| 11 | Risks & Issues | `/projects/risks` | `--risks-new` | risk part of risks |
| 12 | Approvals | `/projects/approvals` | `--approvals-new` | approvals |
| 13 | Reports | `/projects/reports` | `--reports-new` | reports, audit (Audit chip) |
| + | Workflow Config | `/projects/settings` | `--settings` (old, keep) | workflow |

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Portfolio**
- Every project shows CPI, SPI and forecast at finish (EAC) from `project-evm.ts`.
- Health meters.
- Budget by strategic goal.
- A "Mine" chip.
- "Copy from template".

**Project requests**
- Ideas come in with a business case and are scored on 4 questions of 25 points each: strategic fit, value, risk and urgency.
- Requests are ranked, and the "Asked for vs money left" chart compares them with the capital fund.
- A request can be parked.
- When approved, a request becomes a project.

**Workspace (one project)**
- Deliverables are grouped by milestone and need acceptance by a named approver.
- PV, EV, AC and forecast KPIs.
- Milestone timeline.
- Critical path from `project-cpm.ts`.
- A team and files panel.
- "Print status report".

**Tasks**
- Each task shows "Depends on" and the hours logged.
- A blocked task shows its reason.
- "Log time".
- Table, Board and Calendar views.

**Schedule**
- The baseline date and the forecast date are kept separately, along with the slip in days and a critical flag.
- "Save new baseline" must keep the old versions.
- Time-gone vs work-done meters.

**Resources & timesheets**
- Booking % per person; over 100% is shown in red.
- Next free date.
- Weekly timesheets: Draft → Submitted → Project manager → Approved → posted to project cost.
- A rebooking hint.

**Budget & cost**
- Committed amounts from LPOs, paid amounts and retention for each cost line.
- Earned value panel.
- Contractor payment certificate.
- Release retention at handover.
- Overspend is linked to its change request.

**Site & quality**
- One list with these record types: daily log, snag, question to designer, inspection and safety inspection.
- Photos from the phone.
- Flow: Raised → Assigned → Fixed → Checked → Closed.
- An overdue answer is shown in red.

**Change requests**
- Cost and time impact.
- An approved change creates a new baseline version. Keep every version.

**Risks & issues**
- Score = likelihood × impact (Low 1, Medium 3, High 5, Happened 5), for a maximum of 25.
- Plan and review date.
- Escalate.
- Decision log.

**Approvals**
- One inbox for project approvals, stage gates, change requests, payment certificates and timesheets, each showing its approval chain.

**Reports**
- Earned value report.
- Closeout report with lessons learned, searchable when a new project starts.
- Audit trail.

## Research behind the new features

| Product | Features taken from it |
|---|---|
| Oracle Primavera Unifier | Earned value (PV, EV, AC, CPI, SPI, EAC), capital planning and project selection |
| Planview | Request scoring with fixed criteria, demand vs capacity, timesheets that feed cost |
| Procore | Daily log, punch list (snags), questions to the designer (RFIs), photos from the field |

## Phases (stop after each)

0. Read and plan. Write `docs/projects-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only)
   - API routes
   - KPI formulas
   - questions
1. Data and API: requests and scoring, baselines, timesheets, site records, risk score, retention.
2. Routes, sidebar, redirects and the page shell.
3. Portfolio, Requests, Workspace, Tasks.
4. Schedule, Resources & Timesheets, Budget & Cost.
5. Site & Quality, Changes, Risks, Approvals, Reports, and the Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. Request → score → approval chain → becomes a project.
  2. Change request approved → new baseline version; the old version is still readable.
  3. Log time → submit → approve → the project's labour cost goes up.
  4. A task that depends on an unfinished task cannot be started.
  5. Snag raised with a photo → assigned → fixed → checked → closed.
  6. Cost line over budget shows red and links to its change request.
  7. Close a project → closeout report with lessons learned → retention released.
