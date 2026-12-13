# Design map — prototype HTML ↔ real ERP

Generated from the authoritative page map (http://localhost:3491/index.html).

- Departments: **15**
- Inner pages: **193**
- Screens to port (dashboards + inner): **208**

Status legend: `todo` = not ported yet, `done` = 1:1 port with real data.

## Organization — dashboard: `/` (7 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | My Approvals | `01-Organization--approvals-inbox.html` | `/approvals-inbox` | todo |
| 2 | Request Management | `01-Organization--requests.html` | `/requests` | todo |
| 3 | Budget Management | `01-Organization--budget-management.html` | `/budget-management` | todo |
| 4 | KPI Dashboard | `01-Organization--kpis.html` | `/kpi` | todo |
| 5 | Department Status | `01-Organization--department-status.html` | `/department-status` | todo |
| 6 | Official Letters | `01-Organization--letters.html` | `/official-letters` | todo |
| 7 | Reports | `01-Organization--reports.html` | `/reports` | todo |

## My Workspace — dashboard: `/my-work` (6 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | My To-Do | `02-My-workspace--planner.html` | `/planner` | todo |
| 2 | My Requests | `02-My-workspace--my-requests.html` | `/requests` | todo |
| 3 | My Leave | `02-My-workspace--my-leave.html` | `/hr/self-service` | todo |
| 4 | My Work Reports | `02-My-workspace--work-reports.html` | `/my-work-reports` | todo |
| 5 | My Payslips | `02-My-workspace--payslips.html` | `/hr/self-service` | todo |
| 6 | My Calendar | `02-My-workspace--calendar.html` | `/calendar` | todo |

## Finance — dashboard: `/finance` (21 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Budgets | `03-Finance--budgets.html` | `/finance/budget` | todo |
| 2 | Purchase Requests | `03-Finance--purchase-requests.html` | `/finance/purchases` | todo |
| 3 | LPO Documents | `03-Finance--lpo-documents.html` | `/finance/lpos` | todo |
| 4 | LPO Ledger | `03-Finance--lpo-ledger.html` | `/finance/lpo-mgmt` | todo |
| 5 | Finance Requests | `03-Finance--finance-requests.html` | `/finance/finreq` | todo |
| 6 | Procurement | `03-Finance--procurement.html` | `/finance/procurement` | todo |
| 7 | Petty Cash | `03-Finance--petty-cash.html` | `/finance/pettycash` | todo |
| 8 | Receivables | `03-Finance--receivables.html` | `/finance/receivables` | todo |
| 9 | Payables | `03-Finance--payables.html` | `/finance/payables` | todo |
| 10 | Banking | `03-Finance--banking.html` | `/finance/banking` | todo |
| 11 | Statements | `03-Finance--statements.html` | `/finance/statements` | todo |
| 12 | VAT Compliance | `03-Finance--vat.html` | `/finance/vat` | todo |
| 13 | Accounting | `03-Finance--accounting.html` | `/finance/accounting` | todo |
| 14 | Fixed Assets | `03-Finance--fixed-assets.html` | `/finance/fixedassets` | todo |
| 15 | Event Finance | `03-Finance--event-finance.html` | `/finance/event-finance` | todo |
| 16 | Project Budgets | `03-Finance--project-budgets.html` | `/finance/project-budgets` | todo |
| 17 | Activity Log | `03-Finance--activity.html` | `/finance/activity` | todo |
| 18 | Finance Calendar | `03-Finance--calendar.html` | `/finance/calendar` | todo |
| 19 | Approvals | `03-Finance--approvals.html` | `/finance/finreq` | todo |
| 20 | Reports | `03-Finance--reports.html` | `/finance/statements` | todo |
| 21 | Settings | `03-Finance--settings.html` | `/finance/settings` | todo |

## Human Resources — dashboard: `/hr` (20 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Employees | `04-HR--employees.html` | `/hr/employees` | todo |
| 2 | Grievances | `04-HR--grievances.html` | `/hr/grievances` | todo |
| 3 | Announcements | `04-HR--announcements.html` | `/hr/announcements` | todo |
| 4 | Documents | `04-HR--documents.html` | `/hr/documents` | todo |
| 5 | Attendance | `04-HR--attendance.html` | `/hr/attendance` | todo |
| 6 | Leave | `04-HR--leave.html` | `/hr/leave` | todo |
| 7 | HR Calendar | `04-HR--calendar.html` | `/hr/calendar` | todo |
| 8 | Recruitment | `04-HR--recruitment.html` | `/hr/recruitment` | todo |
| 9 | Onboarding | `04-HR--onboarding.html` | `/hr/onboarding` | todo |
| 10 | Performance | `04-HR--performance.html` | `/hr/performance` | todo |
| 11 | Service Requests | `04-HR--service-requests.html` | `/hr/requests` | todo |
| 12 | Doc Requests | `04-HR--doc-requests.html` | `/hr/hr-requests` | todo |
| 13 | Approvals | `04-HR--approvals.html` | `/hr/approvals` | todo |
| 14 | Self-Service | `04-HR--self-service.html` | `/hr/self-service` | todo |
| 15 | Payroll | `04-HR--payroll.html` | `/hr/payroll` | todo |
| 16 | Payroll &amp; WPS | `04-HR--wps.html` | `/hr/wps` | todo |
| 17 | Users &amp; Departments | `04-HR--users.html` | `/hr/users` | todo |
| 18 | My Budget | `04-HR--my-budget.html` | `/hr/my-budget` | todo |
| 19 | Reports | `04-HR--reports.html` | `/hr/exec-dashboard` | todo |
| 20 | Settings | `04-HR--settings.html` | `/hr/settings` | todo |

## Projects — dashboard: `/projects` (15 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Projects | `06-Projects--projects.html` | `/projects/projects` | todo |
| 2 | My Projects | `06-Projects--my-projects.html` | `/projects/myprojects` | todo |
| 3 | Tasks | `06-Projects--tasks.html` | `/projects/tasks` | todo |
| 4 | My Tasks | `06-Projects--my-tasks.html` | `/projects/mytasks` | todo |
| 5 | Kanban | `06-Projects--board.html` | `/projects/board` | todo |
| 6 | Gantt | `06-Projects--gantt.html` | `/projects/gantt` | todo |
| 7 | Project Calendar | `06-Projects--calendar.html` | `/projects/calendar` | todo |
| 8 | Approvals | `06-Projects--approvals.html` | `/projects/approvals` | todo |
| 9 | Change Requests | `06-Projects--change-requests.html` | `/projects/workflow` | todo |
| 10 | Risks &amp; Capacity | `06-Projects--risks.html` | `/projects/planning` | todo |
| 11 | Budget | `06-Projects--budget.html` | `/projects/budget` | todo |
| 12 | Documents | `06-Projects--documents.html` | `/projects/documents` | todo |
| 13 | Activity &amp; Audit | `06-Projects--audit.html` | `/projects/audit` | todo |
| 14 | Reports | `06-Projects--reports.html` | `/projects/reports` | todo |
| 15 | Workflow Config | `06-Projects--settings.html` | `/projects/workflow` | todo |

## Assets — dashboard: `/assets` (15 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | All Assets | `07-Assets--register.html` | `/assets/assets` | todo |
| 2 | Requests | `07-Assets--requests.html` | `/assets/requests` | todo |
| 3 | Adventure Gear | `07-Assets--adventure-gear.html` | `/assets/adventure` | todo |
| 4 | Adventure Equipment | `07-Assets--adventure-equipment.html` | `/assets/adv-equip` | todo |
| 5 | Inspections | `07-Assets--inspections.html` | `/assets/inspections` | todo |
| 6 | Work Orders | `07-Assets--work-orders.html` | `/assets/work-orders` | todo |
| 7 | Warranties | `07-Assets--warranties.html` | `/assets/warranties` | todo |
| 8 | Vendors | `07-Assets--vendors.html` | `/assets/vendors` | todo |
| 9 | Tags | `07-Assets--tags.html` | `/assets/tags` | todo |
| 10 | History | `07-Assets--history.html` | `/assets/history` | todo |
| 11 | Disposal | `07-Assets--disposal.html` | `/assets/advanced` | todo |
| 12 | Calendar | `07-Assets--calendar.html` | `/assets/calendar` | todo |
| 13 | Approvals | `07-Assets--approvals.html` | `/assets/requests` | todo |
| 14 | My Budget | `07-Assets--my-budget.html` | `/assets/my-budget` | todo |
| 15 | Reports | `07-Assets--reports.html` | `/assets/advanced` | todo |

## IT — dashboard: `/it` (12 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Tickets | `08-IT--tickets.html` | `/it/tickets` | todo |
| 2 | Requests | `08-IT--requests.html` | `/it/requests` | todo |
| 3 | Change Requests | `08-IT--changes.html` | `/it/projects` | todo |
| 4 | Projects | `08-IT--it-projects.html` | `/it/projects` | todo |
| 5 | Digital | `08-IT--digital.html` | `/it/digital` | todo |
| 6 | Assets | `08-IT--it-assets.html` | `/it/assets` | todo |
| 7 | Security | `08-IT--security.html` | `/it/security` | todo |
| 8 | Calendar | `08-IT--calendar.html` | `/it/calendar` | todo |
| 9 | Notifications | `08-IT--notifications.html` | `/it/notifications` | todo |
| 10 | My Budget | `08-IT--my-budget.html` | `/it/budget` | todo |
| 11 | Reports | `08-IT--reports.html` | `/it/reports` | todo |
| 12 | Settings | `08-IT--settings.html` | `/it/settings` | todo |

## Marketing — dashboard: `/marketing` (11 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Campaigns | `09-Marketing--campaigns.html` | `/marketing/campaigns` | todo |
| 2 | Social Media | `09-Marketing--social.html` | `/marketing/social` | todo |
| 3 | Content Calendar | `09-Marketing--calendar.html` | `/marketing/calendar` | todo |
| 4 | Marketing Requests | `09-Marketing--requests.html` | `/marketing/requests` | todo |
| 5 | Gallery &amp; Media | `09-Marketing--gallery.html` | `/marketing/gallery` | todo |
| 6 | My Budget | `09-Marketing--my-budget.html` | `/marketing/budget` | todo |
| 7 | Expenses | `09-Marketing--expenses.html` | `/marketing/expenses` | todo |
| 8 | Approvals | `09-Marketing--approvals.html` | `/marketing/approvals` | todo |
| 9 | Vendors | `09-Marketing--vendors.html` | `/marketing/vendors` | todo |
| 10 | Reports | `09-Marketing--reports.html` | `/marketing/reports` | todo |
| 11 | Settings | `09-Marketing--settings.html` | `/marketing/settings` | todo |

## Events — dashboard: `/events` (17 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | All Events | `10-Events--all-events.html` | `/events/all` | todo |
| 2 | Event Proposals | `10-Events--proposals.html` | `/events/proposals` | todo |
| 3 | Event Calendar | `10-Events--calendar.html` | `/events/calendar` | todo |
| 4 | Attendees | `10-Events--attendees.html` | `/events/attendees` | todo |
| 5 | Venues | `10-Events--venues.html` | `/events/venues` | todo |
| 6 | Tasks | `10-Events--tasks.html` | `/events/tasks` | todo |
| 7 | Vendors | `10-Events--vendors.html` | `/events/vendors` | todo |
| 8 | Budget | `10-Events--budget.html` | `/events/budget` | todo |
| 9 | Procurement | `10-Events--procurement.html` | `/events/procurement` | todo |
| 10 | Sponsorships | `10-Events--sponsorships.html` | `/events/sponsorships` | todo |
| 11 | Permits | `10-Events--permits.html` | `/events/permits` | todo |
| 12 | Risk | `10-Events--risk.html` | `/events/risk` | todo |
| 13 | Feedback | `10-Events--feedback.html` | `/events/feedback` | todo |
| 14 | Documents | `10-Events--documents.html` | `/events/documents` | todo |
| 15 | Approvals | `10-Events--approvals.html` | `/events/approvals` | todo |
| 16 | Reports | `10-Events--reports.html` | `/events/reports` | todo |
| 17 | Settings | `10-Events--settings.html` | `/events/settings` | todo |

## Destinations — dashboard: `/destination` (16 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Destinations | `11-Destinations--destinations.html` | `/destination/destinations` | todo |
| 2 | Rangers | `11-Destinations--rangers.html` | `/destination/rangers` | todo |
| 3 | Maintenance | `11-Destinations--maintenance.html` | `/destination/maintenance` | todo |
| 4 | Modifications | `11-Destinations--modifications.html` | `/destination/modifications` | todo |
| 5 | Inspections | `11-Destinations--inspections.html` | `/destination/inspections` | todo |
| 6 | Assets | `11-Destinations--site-assets.html` | `/destination/assets` | todo |
| 7 | Warnings | `11-Destinations--warnings.html` | `/destination/warnings` | todo |
| 8 | Fines | `11-Destinations--fines.html` | `/destination/fines` | todo |
| 9 | Incidents | `11-Destinations--incidents.html` | `/destination/incidents` | todo |
| 10 | Contractors | `11-Destinations--contractors.html` | `/destination/contractors` | todo |
| 11 | Inventory | `11-Destinations--inventory.html` | `/destination/inventory` | todo |
| 12 | Documents | `11-Destinations--documents.html` | `/destination/documents` | todo |
| 13 | Calendar | `11-Destinations--calendar.html` | `/destination/calendar` | todo |
| 14 | My Budget | `11-Destinations--my-budget.html` | `/destination/budget` | todo |
| 15 | Reports | `11-Destinations--reports.html` | `/destination/reports` | todo |
| 16 | Settings | `11-Destinations--settings.html` | `/destination/settings` | todo |

## Exploration — dashboard: `/exploration` (12 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Missions | `12-Exploration--missions.html` | `/exploration/missions` | todo |
| 2 | Sites &amp; Trails | `12-Exploration--sites.html` | `/exploration/sites` | todo |
| 3 | Petroglyphs | `12-Exploration--petroglyphs.html` | `/exploration/petroglyphs` | todo |
| 4 | Field Reports | `12-Exploration--field-reports.html` | `/exploration/reports` | todo |
| 5 | Media | `12-Exploration--media.html` | `/exploration/media` | todo |
| 6 | Team | `12-Exploration--team.html` | `/exploration/team` | todo |
| 7 | Approvals | `12-Exploration--approvals.html` | `/exploration/approvals` | todo |
| 8 | Warnings | `12-Exploration--warnings.html` | `/exploration/warnings` | todo |
| 9 | Fines | `12-Exploration--fines.html` | `/exploration/fines` | todo |
| 10 | Calendar | `12-Exploration--calendar.html` | `/exploration/calendar` | todo |
| 11 | My Budget | `12-Exploration--my-budget.html` | `/exploration/my-budget` | todo |
| 12 | Analytics | `12-Exploration--reports.html` | `/exploration/analytics` | todo |

## Strategy — dashboard: `/strategy` (9 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Strategic Goals | `13-Strategy--goals.html` | `/strategy/goals` | todo |
| 2 | Unit Goals | `13-Strategy--unit-goals.html` | `/strategy/unit-goals` | todo |
| 3 | Initiatives | `13-Strategy--initiatives.html` | `/strategy/initiatives` | todo |
| 4 | KPIs | `13-Strategy--kpis.html` | `/strategy/kpis-strategic` | todo |
| 5 | Enter Readings | `13-Strategy--enter-readings.html` | `/strategy/kpis-enter-readings` | todo |
| 6 | Processes &amp; Services | `13-Strategy--processes.html` | `/strategy/processes` | todo |
| 7 | Risks | `13-Strategy--risks.html` | `/strategy/risks` | todo |
| 8 | Performance Evaluation | `13-Strategy--evaluation.html` | `/strategy/evaluation` | todo |
| 9 | Reports | `13-Strategy--reports.html` | `/strategy/reports` | todo |

## Training — dashboard: `/training` (15 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Courses | `14-Training--courses.html` | `/training/courses` | todo |
| 2 | Batches &amp; Sessions | `14-Training--batches.html` | `/training/batches` | todo |
| 3 | Enrollments | `14-Training--enrollments.html` | `/training/enrollments` | todo |
| 4 | Trainees | `14-Training--students.html` | `/training/students` | todo |
| 5 | Attendance | `14-Training--attendance.html` | `/training/attendance` | todo |
| 6 | Assessments | `14-Training--assessments.html` | `/training/assessments` | todo |
| 7 | Certificates | `14-Training--certificates.html` | `/training/certificates` | todo |
| 8 | Trainers | `14-Training--trainers.html` | `/training/trainers` | todo |
| 9 | Competencies | `14-Training--competencies.html` | `/training/competencies` | todo |
| 10 | Materials | `14-Training--materials.html` | `/training/materials` | todo |
| 11 | Logbook | `14-Training--logbook.html` | `/training/logbook` | todo |
| 12 | Calendar | `14-Training--calendar.html` | `/training/calendar` | todo |
| 13 | My Budget | `14-Training--my-budget.html` | `/training/budget` | todo |
| 14 | Reports | `14-Training--reports.html` | `/training/reports` | todo |
| 15 | Settings | `14-Training--settings.html` | `/training/settings` | todo |

## Administration — dashboard: `/administration` (9 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Outgoing Letters | `15-Administration--outgoing.html` | `/administration/outgoing-letters` | todo |
| 2 | Incoming Letters | `15-Administration--incoming.html` | `/administration/incoming` | todo |
| 3 | FAC Official Letter | `15-Administration--fac-official.html` | `/administration/fac-official` | todo |
| 4 | Pending Approvals | `15-Administration--approvals.html` | `/administration/approvals` | todo |
| 5 | Meetings | `15-Administration--meetings.html` | `/administration/meetings` | todo |
| 6 | Documents | `15-Administration--documents.html` | `/administration/documents` | todo |
| 7 | Search &amp; Reports | `15-Administration--search.html` | `/administration/reports` | todo |
| 8 | Calendar | `15-Administration--calendar.html` | `/administration/calendar` | todo |
| 9 | My Budget | `15-Administration--my-budget.html` | `/administration/my-budget` | todo |

## Services &amp; Permits — dashboard: `/services` (8 inner pages)

| # | Inner page | HTML file | ERP route | Status |
|---|---|---|---|---|
| 1 | Permits | `16-Services--permits.html` | `/services/permits` | todo |
| 2 | Event Permits | `16-Services--event-permits.html` | `/services/events` | todo |
| 3 | Guides | `16-Services--guides.html` | `/services/guides` | todo |
| 4 | Tourism Companies | `16-Services--tourism.html` | `/services/tourism` | todo |
| 5 | Gov Requests | `16-Services--government.html` | `/services/government` | todo |
| 6 | Complaints | `16-Services--complaints.html` | `/services/complaints` | todo |
| 7 | Calendar | `16-Services--calendar.html` | `/services/calendar` | todo |
| 8 | My Budget | `16-Services--my-budget.html` | `/services/my-budget` | todo |

## Already ported

| Page | Route | Status |
|---|---|---|
| Finance dashboard | /finance | 1:1 port, real data |
| Finance → Accounting (transactions tab) | /finance/accounting | new KPI + table shell |
| HR dashboard | /hr | 1:1 port (reference) |
| Projects dashboard | /projects | 1:1 port (reference) |
| Administration dashboard | /administration | new composition, real data |
