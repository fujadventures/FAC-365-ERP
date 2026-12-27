# My workspace

Plan: `docs/superpowers/plans/2026-12-25-my-workspace-v2.md`. Stage 1 (My Tasks and My Requests) is built.
It was made from the page registry; the look still has to be compared with the files in `02-My-workspace`.

| Page | Route | File |
|---|---|---|
| My Tasks | `/planner` | `src/components/modules/workspace/PlannerV2.tsx` |
| My Requests | `/requests?mine=1` | `RequestsV2` of Organization with `mine` |
| Daily report, notes, team list (older screen) | `/planner?legacy=1` | `MyTasksDailyWork.tsx` |

## My Tasks

`GET /api/workspace/pages?page=planner` reads the work of the signed-in person only (`src/lib/workspace-server.ts`).
Nothing is copied: a line is finished on its own page and is then done here too.

| Comes from | When |
|---|---|
| My Tasks | Own to-dos and tasks given by a manager |
| Approvals inbox | Decisions of this person, not their own records; and requests for more time from their team |
| Requests | Assigned to the person; a question to answer; a correction to send; a finished service to rate |
| Projects, Events, IT tickets, Administration tasks and meeting actions | The person is the assignee |
| Services | Government requests and complaints given to the person |
| Strategy | KPI readings and initiative updates, from the day of the first reminder, and returned ones |
| Work reports | Returned to the person |

- Finished lines stay 30 days, and only when the finish date is known.
- Approvals have no due date, so none is shown. "Approvals waiting" can be higher than the number on the menu, because it also counts requests for more time.
- Own to-dos can be edited and deleted. A task from a manager can be started, finished or put on hold, or more time can be asked for.
- Opening the page also sends the reminders of the day, as the older screen does. An alert goes to the bell once; before 27 December 2026 it was added again each time the page was opened.

## My Requests

The same component, records and buttons as Organization · Requests, with only the requests this person sent.
The Requests button at the top of the menu opens it; the Organization menu still opens `/requests`.

Arabic: `src/i18n/workspace-ar.ts`. Tests: `WorkspaceApi.test.ts`, `OrganizationArabic.test.ts`.
