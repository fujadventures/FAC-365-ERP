# My workspace V2: build plan (25 Dec 2026, approved by the owner on 25 Dec 2026)

**Goal:** the seven inner pages of `erp design/02-My-workspace` on real records. Every person sees only their own work.
**Pattern:** the same as Services: one snapshot route, one command route, `PageV2` pages. The dashboard (`/my-work`) is already built and is not redesigned.
**Spec:** the design files, `docs/opencode-workspace-brief.md`, `docs/page-registry.md`.

## Needed before building

| # | Missing here | Why |
|---|---|---|
| 1 | The Organization work (`Organization`, `organization-navigation`, `approval-inbox`, `org-jobs`, `org-records`, `org-rules`) | It changes the same files (ClientApp, Sidebar, constants, module registry, db), owns `/requests`, and moves the approval inbox into a shared function that My Tasks reads |
| 2 | The design files `02-My-workspace--*.html` | Only `docs/design/06-Projects` is in the repository. The registry lists cards, tabs and columns, but not the record window, the steps or the exact look |

## Pages

| Page | Route | What exists | What is built |
|---|---|---|---|
| My Tasks | `/planner` | `MyTasksDailyWork`, `my_tasks`, sticky notes, reminders | One list: own to-dos plus items waiting in other departments |
| My Journeys | `/journeys` | Nothing | Templates and progress |
| My Requests | `/requests` | Organization page | The person's own view of the Organization page. No second page |
| My HR & Pay | `/hr/self-service` | `HrMyHrV2`; its Payslips and Leave Balance tabs always show nothing | One component for HR and My workspace, with leave, payslips, letters and own details |
| My Work Reports | `/my-work-reports` | `MyWorkReports`, `work_reports`, review steps | The approved page on the same records and the same review steps |
| My Calendar | `/calendar` | The address opens Assets today | Read-only view of other registers plus own entries |
| Announcements & Alerts | `/notifications` | HR announcements with receipts, `sync_notifications` | One list of both, with confirm and mute |

## Decisions

| # | Decision |
|---|---|
| 1 | Nothing is copied. A task, approval, request or meeting stays in its own register. My workspace reads it and opens it there. When it is finished there, it is finished here. |
| 2 | My Tasks reads: own `my_tasks`, the approval inbox, project tasks, event tasks, government requests and complaints given to the person, and returned requests or reports. Only own to-dos can be edited or deleted here. |
| 3 | My Requests is the Organization page with "sent by me" chosen. `/requests` keeps one owner. |
| 4 | `/calendar` moves to My Calendar. Assets keeps its calendar inside Assets. The old link is checked first, so that no menu item breaks. |
| 5 | Calendar rows: Administration meetings, training sessions, Services inspections, Exploration trips, approved leave and own entries. A clash is two timed items that overlap, or any item during approved leave. |
| 6 | A colleague's absence shows the name and days only, never the kind of leave or the reason. |
| 7 | Announcements use the HR records and their receipts. No second announcement register. Safety notices cannot be muted. |
| 8 | Journeys: HR writes the templates. A step opens the real page. It ticks itself only when the ERP can see the result; otherwise the person ticks it. No template is invented: the list is empty until HR adds one. |
| 9 | Work reports: finished tasks of the period are filled in. Hours come only from approved project timesheets; without them the card shows "—". |
| 10 | Changes to a person's own bank or ID details are a request that HR approves. The employee record changes only then. |
| 11 | Payslips: a person can open their own only. The server checks this, not the page. |
| 12 | New storage, additive only: `workspace_records` (own calendar entries, journey templates and progress, alert settings) and `workspace_audit_log`. |
| 13 | Outlook sync is a disabled button with the reason. The daily email summary is off until a person turns it on. |
| 14 | Arabic words are written together with the pages this time, and checked by the same test as Services. |

## Tasks

1. Merge the Organization work into this branch and run all tests.
2. Rules, tables, and the shared readers for tasks and calendar. (Rules done on 25 Dec 2026: `src/lib/workspace-rules.ts`. No page uses them yet.)
3. My Tasks and My Requests.
4. My HR & Pay (also in HR) and My Work Reports.
5. My Calendar and Announcements & Alerts.
6. My Journeys.
7. Menu, old addresses, search, table access.
8. Tests, type check, build, browser check in English and Arabic on a copy of the database, page registry, `docs/my-workspace-v2.md`.

## Refusals to prove

Another person's payslip, leave reason, task or calendar entry; a bank change without HR; muting a safety notice; finishing another department's item from My Tasks; confirming an announcement for somebody else.

## Answered by the owner (plan approved as written)

1. HR writes the journeys.
2. HR approves every change to a person's own details.

## Progress

- 2026-12-27: stage 1 built (My Tasks, My Requests, with Arabic). See `docs/my-workspace-v2.md`. The look still has to be compared with the design files.
- 2026-12-27: stage 2 built (My HR & Pay, My Work Reports, with Arabic). HR approves detail changes on the employee profile. The page registry has to be rebuilt on the PC.
- 2026-12-27: stage 3 built (My Calendar, Announcements & Alerts, with Arabic). The daily email needs the mail server settings.
- 2026-12-27: stage 4 built (My Journeys and HR's templates, with Arabic). The list is empty until HR writes the first journey.
- 2026-12-27: stage 5 built (menu, older addresses, search, table access). Left: comparing the look with the design files, and the page registry on the PC.
