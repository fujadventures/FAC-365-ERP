# Dashboard check: design HTML vs the real ERP

Checked on 20 Dec 2026.

**What was compared:** each department dashboard in the design folder (`Desktop\erp design\NN-Dept\NN-Dept.html`) against the same dashboard in the ERP. The ERP side was read from the current build, run on the database copy and opened as Super Admin.

Every dashboard already shares the same frame as the design:
- header with period, Refresh, Excel and PDF
- KPI tiles
- alert bar
- "Needs your decision"
- quick actions
- "Upcoming deadlines" calendar

The tables below list only the **sections and KPI tiles that the design has and the ERP does not**.

The **Data** column says whether the ERP already holds the records the section needs:
- **Yes:** the records exist, so only the panel needs to be built.
- **Partly:** some of the records exist.
- **No:** a new register is needed before the panel can show real figures.

## Update, 26 Dec 2026: what was added

The tables further down are the check of 20 Dec and are kept for reference. These figures were added since, all from records already in the ERP. A panel says so when there is nothing recorded.

| Dashboard | Added |
|---|---|
| All | Budget snapshot, an alert bar with the department's own warnings, "Open" links that lead to the right page |
| IT | Operational plan score and lowest operations, Systems and backups, IT requests, expired licences |
| Finance | Customers owe us, late customer invoices |
| Projects | Milestones, Top risks |
| HR | New joiners, Letters and certificates asked |
| Events | Registrations, Event permits |
| Marketing | Leads by stage, Leads by campaign |
| Assets | Stock count, Safety checks due |
| Services | Inspections planned, Guide licences, Government requests open |
| Destinations | Visitors today against safe capacity, Visitors by month |
| Exploration | Kit readiness, Team not cleared |
| Training | Assessment results |
| Administration | Incoming letters open, Records due for review |

Buttons on Home and on the department dashboards are shown only when the person can open the page (`src/lib/can-open.ts`). A department without a calendar page has no Calendar button.

Still open: month-end close (Finance), Team on duty today, maps, marketing reach and channels, Strategy balanced scorecard, skills coverage (Training).

## Update, 27 Dec 2026: period, comparison and report (all 13 dashboards)

- **Month / Quarter / Year** with a list of recent periods (`src/lib/dept-dash/period.ts`; `GET /api/dashboard/dept/<id>?period=2026-11 | 2026-Q4 | 2026`; anything else or a future period answers 400). Without a choice the running month is shown. Charts by month follow the period.
- **Comparison and small trend** on a card, by two rules only:
  - *flow* (what happened in the period): tickets resolved, permits issued, permit revenue, fines, letters, meetings, events. A running period is compared with the same days of the period before.
  - *level* (open at the end of the period): open tickets, permit applications, complaints, asset work orders, destination and exploration incidents. Only when every closed record has a closing date; otherwise no comparison is shown.
  - The IT plan score uses the monthly results of the plan.
  - Every other card is known for today only. In a past period it carries the mark "Today". Since the daily figures below, those cards are compared too, from the first day kept.
- **Bar** under a figure that is part of a whole or spent of approved; red when a budget is passed.
- Every card opens its page (when the person may open it).
- **Monthly / Quarterly / Yearly report**: one click, PDF in the language on screen (`src/lib/dept-dash/report.ts`). No signatures.
- Panels without records are named in one line at the end; Show opens them.
- Fines and permit revenue now count the period on screen, not the fiscal year.
- `src/lib/pdf-export.ts`: several tables in one report; in Arabic the spaces beside numbers are kept and the header no longer overlaps on an upright page.

### Saved monthly reports (`src/lib/dept-dash/monthly.ts`, table `dept_monthly_reports`)

In the first seven days of a month the ERP makes last month's report of every department, once, as the manager of the department sees it. It is never written again. Managers of the department and organisation accounts read the list on the dashboard and take the PDF (`/api/dashboard/dept/<dept>?saved=YYYY-MM`); other staff get 403. Each manager gets one alert. A server that was off the whole first week leaves that month without a kept report; the "Monthly report" button still works for it.

### Daily figures (`src/lib/dept-dash/daily.ts`, table `dept_daily_figures`)

- The ERP server keeps the cards of all 13 departments by itself: one row a department a day, renewed each hour, so the row holds the last known position of the day. No one has to press anything.
- Only today's row is written. Earlier days are never changed, and days before the first run are never filled in.
- A card is compared with the last day kept in the period before. If that is not the last day of the period, the card names the day ("vs 27 Dec").
- Figures that start again each fiscal year (budgets, spending, reviews) are compared inside one fiscal year only.
- Not kept, because they mean something on the day itself only: present today, on leave today, due today, rangers on duty, teams in the field, late check-ins.
- The table is read only through the dashboard route, with the same access rule; it is not in the `/api/data` bridge.

## Update, 28 Dec 2026: figures and decisions from one source

- **Budget money, one sum** (`approvedMoney` in `src/lib/dept-dash/budget.ts`): approved lines of the year; spent = posted on the lines + paid orders outside them; committed = held on the lines + open orders outside them. Used by Finance, the budget snapshot of every department, Home and (approved lines only) the Finance Budgets page. The same rule as the Organization budget page.
- **Cash** (`src/lib/finance-cash.ts`): posted journal entries on the ledger of each active bank account. A bank without a ledger is named, not guessed.
- **Payables**: drafts, submitted and rejected bills are not payables; a bill due today is not late.
- **Events**: budget and spending come from Event Finance (released budgets, verified advances).
- **Needs your decision** (`src/lib/dept-dash/decisions.ts`): the same list as Approvals (`inboxFor`), so it shows only what this person may decide. Work items without an approver (faults, licences, tasks) show for managers of the department only.
- **New budget** saves a draft; another Finance manager approves it on the same page. The plan document takes up to 2 MB.
- **Reminders by the server**: papers that end soon (`src/lib/hr-jobs.ts`, once a day; the person for their own paper, HR once for all) and missed ranger check-ins (`src/lib/destination-jobs.ts`, every two minutes). Both no longer need an open page.
- **Audit tables**: written by the server only.
- Daily figures whose meaning changed are kept under a new key, so an old figure is never compared with a corrected one.

## Missing on every dashboard

| Section | Where in the design | Data |
|---|---|---|
| **Budget snapshot** (the department's own budget: approved, spent, left) | All 13 department dashboards | Yes (finance budgets per department) |
| **Team on duty today** | HR, Events, Destinations, Exploration | Partly (attendance check-ins, rangers) |

## Per department

| Department | Missing sections | Missing KPI tiles | Data |
|---|---|---|---|
| **Organization** (manager) | Budget snapshot. The rest is there: Spend vs budget is the purchase-order chart, Department scorecard is "Departments at a glance" | none | Yes |
| **My workspace** | My tasks list, Time this month, Where my requests are (request tracker), Budget snapshot | Open tasks, Leave days left, Letters to read | Yes |
| **Finance** | Cash flow, Receivables aging, Month-end close checklist | Receivables due, Close on (month-end date) | Partly. Banking and receivables exist. Month-end close has no register |
| **HR** | Attendance by **day** (ERP shows by month), Workforce, Leave taken this year (ERP has "by type"), Team on duty today | Visas expiring | Yes (employees and documents hold expiry dates) |
| **Projects** | Project timeline (Gantt strip), Tasks planned vs done, Next milestones | Milestones, Budget used, Time elapsed | Yes (projects, tasks and milestones exist) |
| **Assets** | Utilisation trend, Safety gear readiness | Utilisation | Partly. Assignments exist; safety gear is only 1 item |
| **IT** | Tickets opened vs resolved (renamed in the ERP), SLA met gauge, Open tickets by **category** (ERP shows by priority), Security panel | **Service status row:** ERP system, Email & Teams, Network & Wi-Fi, Backups, Ticketing portal, Biometric sync | No for the status row: there is no service-status register |
| **Marketing** | Conversion analytics, Channel performance, Campaign activity | Total reach, Leads, Return on spend | Partly. Leads are in CRM; reach and channels have no register |
| **Events** | Registrations, "Today: event prep" checklist, Permits, Attendee satisfaction | (the design uses event cards instead of tiles) | Partly. Attendees and feedback exist in the event workspace |
| **Destinations** | Visitors, Incidents & safety (the ERP has incidents by severity), **Sites map** | Visitors this month | No for visitors and the map. There is no visitor count register |
| **Exploration** | Next expeditions, Risk matrix, Equipment ready, Guides available, Route surveys, **Routes map** | Equipment ready, Guides | Partly. Missions and sites are now in the database; there is no kit register |
| **Strategy** | Balanced scorecard, Pillar maturity, Performance trend | Behind schedule | Yes (goals, KPIs and readings exist, but are empty until Strategy enters them) |
| **Training** | Skills coverage, Training hours | none | Partly (competencies and sessions exist) |
| **Administration** | Needs attention, Module usage, Daily active users | Access requests, Locked accounts | Yes (users and the audit log exist) |
| **Services** | The design folder has **no Services dashboard file**. The ERP dashboard was built without a design | none | none |

## Summary

| Group | Departments |
|---|---|
| Close to the design (1 or 2 panels missing) | Organization, Assets |
| Several panels missing, but the data exists | My workspace, HR, Projects, Strategy, Administration, Training |
| Panels need a new register first | IT (service status), Destinations (visitors, map), Exploration (kit, map), Marketing (reach, channels), Finance (month-end close) |
| No design | Services. A dashboard design is needed |

## Suggested order

1. Add **Budget snapshot** to all 13 dashboards. It is one shared panel, and its data exists.
2. Fill the sections whose data exists: My workspace, Projects, HR, Administration, Strategy, Training.
3. Decide on the sections that need a new register: IT service status, visitor counts, kit list, month-end close, marketing reach. For each one, build the register or drop the section from the design.
4. Make a Services dashboard design.

## Daily use (27 December 2026)

- **Decide on the dashboard.** "Needs your decision" on Home and on every department dashboard opens a small window
  (`DecisionDialog.tsx`) when a yes or a reason is enough. It sends the owning module's own call, the same one the
  Approvals Inbox sends, so the module still checks who may decide. One person decides one item; nothing is automatic.
- **Late work stays visible.** The deadlines panel shows late work first (`due: true` in the builder), then the next 30 days.
- **Rows open the record.** `?open=<id>` works on every `PageV2` page (also `kind:id` rows on approvals pages, and rows that
  load after the page), on Purchase Requests and on LPO Documents.
- **Quick actions open the form.** `?add=1` opens a page's create form for a person who has the button.
- **Changed figures** (kept days start again, see `CORRECTED` in `daily.ts`): projects done, marketing active, budget, spent
  and approvals, HR documents, IT breached tickets, event permits, training certificates.
- `/assets/assets` opened the dashboard instead of the register; links now use `/assets/register` and the old address is sent on.

## Three views by role (28 December 2026)

Approved design: 3 images shown to the owner on 27 December. One address per department, three views.

| Reader | First view | Where it is built |
|---|---|---|
| Manager of the department, organisation manager | The approved dashboard. Lower down, "Team and own work": Late in the unit, Team workload, or My work | `UnitRow`, `OwnWork` in `DeptRoles.tsx` |
| Officer of the department | The approved dashboard. Lower down, "My work here": 4 figures, My jobs in order, Not assigned yet, Waiting for others | `OwnWork` in `DeptRoles.tsx` |
| Everybody else | **My view**: own requests to the department, ways to ask it, notices and guides. No figure of the department | `DeptStaff`, `/api/dashboard/dept/<id>/mine` |

- Owner's decision, 28 December 2026: the first look of the dashboard does not change. Alert, 7 figures, then the olive card, Needs
  your decision and Quick actions. The role view stands after the overview.
- `src/lib/dept-dash/work.ts` turns each register into one list of jobs (`deptJobs`) and cuts it to the reader (`unitWork`).
  Nothing is stored. Names and jobs of other people leave the server only for a manager.
- Take and Remind send the owning module's own command. A job that cannot be taken that way has "Open". A manager gives a job on its own page.
- A private to-do never appears in a unit. A request with an IT ticket is counted once, as the ticket.
- Finance and HR records name no person, so they show as "Not assigned" and open their page.
- After a change the dashboard sends `<dept>-records-changed`, so lists the module keeps loaded are read again.
- "My work" has no period, because it is about today. Its Excel list is in the Download menu.
- Home: "IT help" opens `/it` for people outside IT.

## One row at the top (28 December 2026)

The owner chose design 1 of 3 images. All 13 department dashboards: name, day and "Updated" on one side; the period, Download and Refresh on the other.

- `HeadMenu` in `DeptParts.tsx` opens the longer choices. Period: Month, Quarter, Year and the list. Download: Excel, PDF and the report of the period.
- "Updated" is the time the figures were read, not the clock.
- The greeting, the role words and the department description left the header. The first cards already say what waits.

### Titles

- The name at the top is the official name the sidebar shows. `src/lib/dept-dash/names.ts` holds it once, for the page, the
  reports and the alerts; `DeptNames.test.ts` compares it with the sidebar. Reports kept earlier keep the name they were made with.
- Marketing and Events belong to one office, so each keeps its own title with the office under it.
- 22px between the page header and the title (14px on a phone). A long name wraps; the controls stay beside it.

## My work first (28 December 2026)

The owner approved 3 images. This replaces the order decided earlier the same day ("the first look does not change").

| Reader | Order on the page |
|---|---|
| Officer | Olive card (My work today, own requests, this week), My jobs in order, Quick actions; Not assigned yet, Waiting for others, Coming up; the unit's 7 figures and panels |
| Manager | Alert; olive card, Needs your decision, Quick actions; My team today (Away today, Late in the unit, Team workload) or My work; the 7 figures and panels |
| Reader without a place in the unit | The manager's order without the team |

- The number in the olive card is the length of the list beside it. Before, it counted general requests only and showed 0 beside 4 decisions.
- A request that names the reader as its approver is in "Needs your decision" on every department dashboard they open. An officer sees that card only when something waits.
- `src/lib/dept-dash/today.ts`: `awayToday` (approved leave, never its kind, managers only) and `decidedBy` (approval ledger, this week from Monday, by department).
- "Overdue" in the card follows the ERP's own rule for each item, as the red dots do.
- Phone: the bar at the top starts after the menu button, New Request shows its plus sign only, two boxes of the olive card stand side by side.

## The General Manager's Home (28 December 2026)

The owner refused the first version, a table of departments, and approved 3 pictures with cards and a different graph for each department. Only the organisation accounts see it; department managers and unit heads keep their Home.

| Part | Where it comes from |
|---|---|
| Red bar | Serious incidents, late teams, events of the week without a permit; **Review** lists them |
| Olive card, Needs your decision, Quick actions | The reader's own approvals, the departments by state, six figures of now |
| Meetings | Administration's own register (`centreMeetings`, `src/lib/dept-dash/meetings.ts`): the next one, one day by the hour (a click on a day of the week shows that day), and late actions and meetings without minutes of the last 30 days. Cancelled ones are left out. Without an end time one hour is drawn and only the start is written. Without any meeting the card is one line |
| Department status | One card a department, from the same builders as the department dashboards (`deptData`), so the figures cannot differ. A click opens it under its row: a larger graph, two more graphs, and Now, Problem, Next, Waits for a decision |
| Happening now | Today's visitors, incidents and teams with their own hour, and the ERP's change log |
| Centre figures and seven charts | Destinations, Exploration, Events, `approvedMoney`, the finance ledger, projects |
| Next 7 days (menu), Download | The dates of every department; the morning report, Excel or PDF |
| Requests, budget and orders | The Home of before, closed under **Show**; nothing was removed |

| Department | Graph | Records |
|---|---|---|
| Destinations | Visitors by the hour, today and last week | visitor counts and the time each was entered |
| Events | Steps of the next event | milestones and permits |
| Exploration | Way to the next check-in | teams that are out |
| Marketing | Funnel | leads of this year |
| Assets | Gauge | equipment checks of this month; the line is the part of the month that has passed |
| Finance | Ring | approved budget and spending |
| People | Figures of people | attendance today |
| Training | Squares of places | the next course and its enrolments |
| Permits | Dots by type | permits issued this year |
| Projects | Time bars | start, end and progress; amber when the work is 15 points behind the time |
| IT | Line | tickets open on each of 14 days |
| Admin | Split bar | letters sent and received this month |
| Strategy | Squares | initiatives on track |

- Code: `src/lib/dept-dash/centre.ts` (rules), `centre-graphs.ts` (graphs), `centre-feed.ts` (today), `centre-csv.ts`, `centre-source.ts` (reads), `/api/dashboard/centre`, `src/components/ui/CentreToday.tsx`, `CentreGraphs.tsx`. If the route fails, the older Home is shown.
- States: **Act now** (serious incident, late team, missing permit, system down), **Watch** (an alert, a late date, overspent budget), **No data yet** (no figures at all) or **No new data** (nobody of the department saved anything for more than 3 days), **On track**.
- A graph without records says what to enter, with a button to that page. A figure nobody entered is "—", never 0. A day without a count is a gap in the line.
- The pictures had a goal for the checks and a budget plan for the day. The ERP keeps neither, so the lines show the part of the month and of the year that has passed.
- Happening now never gives names of employees, details or the kind of a leave: only the page, the kind of change, the department and the time. The page reads everything again every 5 minutes.
- "Send message" in the picture is **Official letter**, the page the ERP has.
- Arcs are drawn from points, not turned with `transform`, because the page takes transforms away for readers who asked for less motion.
- Fixed on the way: an event plan "Not Submitted" was counted as waiting for approval on the Events dashboard.
