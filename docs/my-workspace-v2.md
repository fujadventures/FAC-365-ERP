# My workspace

Plan: `docs/superpowers/plans/2026-12-25-my-workspace-v2.md`. Stages 1 (My Tasks, My Requests), 2 (My HR & Pay, My Work Reports), 3 (My Calendar, Announcements & Alerts), 4 (My Journeys) and 5 (menu, addresses, search) are built.
They were made from the page registry; the look still has to be compared with the files in `02-My-workspace`.

| Page | Route | File |
|---|---|---|
| My Work (the dashboard) | `/my-work` | `src/components/ui/MyWorkHome.tsx` |
| My Tasks | `/planner` | `src/components/modules/workspace/PlannerV2.tsx` |
| My Requests | `/requests?mine=1` | `RequestsV2` of Organization with `mine` |
| My HR & Pay | `/hr/self-service` | `src/components/modules/workspace/MyHrV2.tsx` |
| My Work Reports | `/my-work-reports` | `src/components/modules/workspace/WorkReportsV2.tsx` |
| My Calendar | `/calendar` | `src/components/modules/workspace/CalendarV2.tsx` |
| Announcements & Alerts | `/notifications` | `src/components/modules/workspace/UpdatesV2.tsx` |
| My Journeys | `/journeys` | `src/components/modules/workspace/JourneysV2.tsx` |
| Journey templates (HR) | `/journeys?templates=1` | `src/components/modules/workspace/JourneyTemplatesV2.tsx` |
| Review of other people's reports (older screen) | `/my-work-reports?legacy=1` | `MyWorkReports.tsx` |
| Daily report, notes, team list (older screen) | `/planner?legacy=1` | `MyTasksDailyWork.tsx` |

## My Work, the Home of every employee (27 Dec 2026)

`GET /api/workspace/pages?page=home` (`src/lib/workspace-home.ts`). An employee gets it on Home; a manager keeps the dashboard on Home and finds this page at `/my-work`.

- One greeting and one sentence for the day; quick buttons for leave, IT help, salary certificate, a fault and an own task. `/hr/self-service?new=leave` and `?new=letter` open the form directly.
- Today: check-in, calendar and tasks due. My work: the list of My Tasks. **Done** (with Undo) only on own to-dos and tasks of My Tasks; other work opens on its own page.
- Leave left, papers that run out within 60 days, notices to read, the month, and where each request is.
- A part without a record says so. No sample numbers.
- The page reads again every 5 minutes while it is open, and when the person comes back to it.

Manager Home (`HomeDashboard.tsx`) counts approvals from the same list as the Approvals badge. More-time questions and older requests are named separately.
`/api/dashboard/home` gives centre-wide figures only to people with organisation access; a department manager gets their own unit.
`EmployeeDashboard.tsx` and `EmployeeHrUpdates.tsx` are no longer shown. They stay in the repository until the owner agrees to remove them.

## My Tasks

`GET /api/workspace/pages?page=planner` reads the work of the signed-in person only (`src/lib/workspace-server.ts`).
Nothing is copied: a line is finished on its own page and is then done here too.

| Comes from | When |
|---|---|
| My Tasks | Own to-dos and tasks given by a manager |
| Approvals inbox | Decisions of this person, not their own records; and requests for more time from their team |
| Requests | Assigned to the person; a question to answer; a correction to send; a finished service to rate |
| Older requests without a service | A manager's yes, or work given by name |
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

## My HR & Pay

`GET /api/workspace/pages?page=hr` always reads the employee record linked to the signed-in account; an `id` in the address is ignored.
Every employee can open the page (before 27 December 2026 only people with HR access could). An account without an employee record is told to ask HR.

- **Leave**: applied for by the person only, with HR's own rules (entitlement, overlap, one year per request). The manager approves first, then HR. The person can withdraw it while it waits for the manager.
- **Payslips**: only months that Payroll released. Drafts are not shown.
- **Change my details**: sent to HR as a Data Update request. The request names the details, never the new values. The record changes only when HR presses "Approve change" on the employee profile. Not even an HR officer can approve their own change.
- **Bank account**: HR must confirm that the bank letter was checked. After the decision the asked values are removed from the change record.
- A Data Update request with an open change cannot be set to Completed on the HR requests page.

## My Work Reports

`GET /api/workspace/pages?page=reports` gives the person's own reports and the periods without a report yet. Saving, sending, files and deleting use the existing `/api/work-reports` routes.

- Finished, open and late tasks come from My Tasks. The person checks them and adds results and notes.
- Hours count approved project timesheets only. "Filled automatically" is the share of finished tasks named in the report.
- Internal notes of Administration are not shown to the person.
- Administration and managers review on the older screen, with "Review reports".

## My Calendar

`GET /api/workspace/pages?page=calendar` (`src/lib/workspace-calendar.ts`) puts together what other departments already hold. The Assets calendar stays at `/assets/calendar`.

- Meetings the person is invited to, training (as trainee or trainer), Services inspections, Exploration trips, own approved leave and own entries.
- Colleagues of the same department on approved leave: name and days only, never the kind or the reason. They do not count as a clash or as an item of today.
- Two items at the same time are a clash. A meeting without an end time counts as one hour; the drawer says so.
- Own entries are private: only the person sees them, and the audit log does not hold their titles.
- "Sync with Outlook" is off: the ERP has no connection to Outlook yet.

## Announcements & Alerts

`GET /api/workspace/pages?page=updates` (`src/lib/workspace-updates.ts`) shows published HR notices and the person's own alerts. The bell links to it.

- HR can choose the category "Safety Notice". A notice that must be confirmed uses the existing receipts of HR announcements.
- Muting a source stops its alerts from ringing the bell; they stay on the page. Announcements and safety alerts cannot be muted. A safety alert from a department is recognised by its title.
- The daily email is off until the person turns it on, and needs the mail server of the ERP. It is sent once a day after 07:00 (`src/lib/workspace-jobs.ts`).

## My Journeys

`GET /api/workspace/pages?page=journeys` and, for HR only, `page=journey-templates` (`src/lib/workspace-journeys.ts`).

- HR writes the templates. The ERP brings none of its own, so the list is empty until HR adds one.
- A started journey keeps its own copy of the steps. A change to the template is for the next person. A used template can be closed, not deleted.
- "Open a page" is ticked by the person. The other kinds tick themselves: a course passed in Training, a notice confirmed, personal details on record, a work report sent, a service asked for. They are read from their own registers each time and never stored. If the course, notice or service has closed, the person ticks the step.
- There is no fixed order. A step can be skipped only when the template allows it, and that can be taken back.
- A journey starts by hand, or by itself after 07:00 when somebody joins, becomes a manager, or comes back from 30 days of approved leave or more. Only events after the template was opened count (at most 30 days back). The person needs an employee record with the same email or username as the account.
- A late step gives one alert.
- HR sees the progress of everybody. The person who started a journey, or HR, can stop it; the record stays in the database.

## Summaries the ERP sends by itself

`src/lib/workspace-summaries.ts` (words in `workspace-summary-rules.ts`), started by `workspace-jobs.ts` after 07:00 on working days. Alerts in the bell only, no email of their own. Each alert carries its Arabic words (`messageAr`).

- Morning summary: late work, work due today, decisions waiting, meetings. Not sent to a person on approved leave, with nothing to do, or who muted "Morning summary". Not sent after 12:00. The new one marks the older ones as read.
- Morning report, for the General Manager (a manager of Management) in place of the morning summary: `src/lib/morning-jobs.ts` (when, who), `src/lib/dept-dash/morning.ts` (what, pure), `src/lib/morning-email.ts` (the page). In the bell and by email, once each working day between 07:00 and 12:00. What needs them today, yesterday in figures, every department in a line, the plan of today.
  - The states and problems are those of the dashboard. A figure nobody entered is left out, never 0. Teams have no planned return in the ERP, so the plan says when the next check-in is due. Every meeting of the day comes once, with its time.
  - An email never names who asked for leave. An email that fails is tried again each half hour until 12:00; the alert is not repeated. Without a mail server only the alert goes out.
  - The buttons in the email need `NEXT_PUBLIC_APP_URL`; without it they are left out.
  - Muting "Morning report" stops both, and the short morning summary comes back. The language of the email is chosen on Announcements & Alerts.
  - Super Admins do not get it, but can open it: Home, Download, Morning report (`/api/dashboard/morning`, read only).
- Weekly team summary: on the first working day of the week, to managers with something to tell: finished last week, late now, on leave this week. Private to-dos and the kind of leave are never in it.
- Late work: a task given to somebody else that is three days late is told once to the person who gave it, and again only when a new due date is missed. "On Hold" does not count.
- Monthly report: see `dashboard-design-gap.md`.
- An alert in the bell now opens its page.

## Menu, addresses and search

- "My workspace" is the first group under Tools for every person, with the same eight pages (`src/data/workspace-navigation.ts`). HR Announcements has no door of its own there: everybody reads them in Announcements & Alerts, and HR writes them in the HR menu.
- Older addresses go to the right page (`WORKSPACE_OLD_PATHS`). The approval inbox now opens the screen where work reports are reviewed; its old link ended on the dashboard.
- The search in the header (`src/lib/erp-search.ts`) finds pages, the person's own work, the requests they may see, and the registers of their department. Only the title, number and status are searched. Before this, it showed everybody the titles of all requests.
- `?open=<id>` opens one record on any `PageV2` page.
- `workspace_records` and `workspace_audit_log` are not served by `/api/data`, on purpose.

Own entries and choices are in `workspace_records`, the actions in `workspace_audit_log`; both are written by `POST /api/workspace/records`.

Arabic: `src/i18n/workspace-ar.ts`. Tests: `WorkspaceApi.test.ts`, `WorkspaceMenu.test.tsx`, `WorkspaceRules.test.ts`, `HrEmployeeProfile.test.ts`, `OrganizationArabic.test.ts`.
