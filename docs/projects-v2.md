# Projects department (V2)

Date: 2026-12-22 · Branch: pc-backup · Status: **built and tested on a copy database, not deployed**

Designs: `docs/design/06-Projects/`. All 13 inner pages run on `PageV2` (Settings has its own form layout).
Pages live in `src/components/modules/projects/*V2.tsx`; what they share is in `shared.tsx`.

| Page | Route | Data |
|---|---|---|
| Projects & Portfolio | `/projects/projects` | `/api/projects/register`, `/review` |
| Project Requests | `/projects/requests` | `/api/projects/requests` |
| Workspace | `/projects/workspace?project=` | `/api/projects/deliverables` |
| Tasks | `/projects/tasks` | `/api/projects/workspace` |
| Schedule & Milestones | `/projects/gantt` | `/api/projects/milestones` |
| Resources & Timesheets | `/projects/planning` | `/api/projects/timesheets` (bookings too) |
| Budget & Cost | `/projects/budget` | `/api/projects/costs` |
| Site & Quality | `/projects/site` | `/api/projects/site` |
| Change Requests | `/projects/changes` | `/api/projects/change-request` |
| Risks & Issues | `/projects/risks` | `/api/projects/risks` |
| Approvals | `/projects/approvals` | review queue, changes, requests, timesheets |
| Reports | `/projects/reports` | `/api/projects/reports` |
| Settings | `/projects/settings` | `/api/projects/settings` (Super Admin saves) |

Every new route uses `src/lib/project-records.ts`: one transaction, one audit line with the operation id,
one activity line. `/api/projects/records` holds the drawer's documents, comments and history.
Project health (CPI, SPI, At risk, Delayed) has one rule: `src/lib/project-health.ts`.

## Rules

- An approved request becomes a **draft** project. Only the approval chain approves its money.
- After submission, dates, money, case and department are frozen. A change request moves dates and money.
- Milestones can be planned until work starts (`projects.scheduleSetAt`). An approved scope or schedule change opens them again.
- Nobody approves their own request, timesheet, deliverable or site fix (a Super Admin may approve a request they raised).
- A change is saved as an impact (+AED, +days) and added to the values on the day it is approved.
- At the Finance stage, Finance decides on its own Project budget page (`AssignedProjectApprovals embedded`), after allocating a budget. The approvals inbox lists a project only for the person who may decide it.
- IT projects are left out everywhere except Approvals.

## Different from the design

- Site has no Map view: records hold no coordinates.
- Labour cost shows "—": the ERP has no hourly rates.
- Reports are downloaded, not emailed. A scheduled report shows "Due" until someone runs it.
- LPOs and invoices here are the project's own control figures. Finance still issues the real ones, so payments are not in Approvals.
- The alert strip is above the panels (shared `PageV2`), below them in the design.
- The full project record, the documents page and the workflow editor keep the old look.

## Shared fix

`ERPContext` no longer uploads a cached table the user may not read. Before, one Projects user sent about
1,360 refused saves in under a minute and was then blocked by the request limit.

## Checks (2026-12-22)

- `npx tsc --noEmit` clean. vitest: 46 failed / 4620 passed, the same 46 names as the baseline.
- Production build passes (into a separate folder, because the 3406 server uses `.next-check`).
- Browser, copy database: every page opened as admin and as a Projects employee; every create form and the main row actions run; Finance and Marketing screens opened.
