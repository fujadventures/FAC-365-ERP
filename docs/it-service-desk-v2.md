# IT service desk v2 (Phase 1, Dec 2026)

Tickets, Requests, Problems and Knowledge now use the approved design template
(`PageV2` + `ProtoV2`), matching `08-IT--tickets.html`, `08-IT--requests.html`,
`08-IT--problems.html` and `08-IT--knowledge.html`.

| Page | Route | Component | Table |
|---|---|---|---|
| Tickets | `/it/tickets` | `src/components/modules/it/TicketsV2.tsx` | `tickets` |
| Requests & Catalogue | `/it/requests` | `src/components/modules/it/RequestsV2.tsx` | `it_requests` |
| Problems | `/it/problems` (new route) | `src/components/modules/it/ProblemsV2.tsx` | `it_problems` |
| Knowledge Base | `/it/knowledge` (new route) | `src/components/modules/it/KnowledgeV2.tsx` | `it_kb_articles` |

Problems and Knowledge were buttons inside the old Tickets page; they are now
their own sidebar pages. The old `TicketsView` keeps `TicketDetail` (work log,
internal notes) and `ChangesPanel`; `RequestsView.tsx` is no longer routed.

## New features

- **Priority matrix**: impact × urgency gives the priority (`priorityFromMatrix`, `src/lib/it-service-desk.ts`).
- **Auto-assign**: a new ticket goes to the technician with the fewest open tickets
  (`pickTechnician`). IT Settings → "New tickets" turns it off (`autoAssign` setting).
- **Help article suggestion** while typing a ticket (`suggestArticles`; Approved counts as Published).
- **SLA pause**: Pending User / Vendor / Change stops the clock; on resume the due
  times move on by the wait (`pausedAt`, `pausedMinutes`, server side).
- **Priority change** restarts the resolution time on the new priority's SLA policy.
- **Major incident**: declare from the toolbar or a ticket; a red note shows while open.
- **Ticket ↔ problem link**: written on both records (`tickets.problemRef`, `it_problems.relatedTickets`).
- **Requester rating** 1–5: the `Rate ticket` workflow action is open only to the
  ticket's requester, once, after it is resolved. Staff cannot set it.
- **Starter / leaver / mover checklist** on requests (`Update checklist` action, IT staff only).
- **Workaround → help article**, **help article from a resolved ticket**, article views and helpful votes
  (one vote per person, kept in `it_kb_articles.voters`).

## Template additions (`src/components/proto-v2`)

- `RowAction.ask`: a small form before an action runs (reason, root cause, rating…).
- `form.hint`: live help under the create form.
- `onOpen`: runs when a record opens in the drawer.
- `titleFirst`: opt-in table layout where the title column comes before the ref (IT pages only;
  other departments keep their widths).
- `tableCss`: a page with one panel shows it full width, as in the design files.

## Added columns (additive, `addColumnIfMissing`)

`tickets`: rating, ratingComment, ratedAt, majorIncident, pausedAt, pausedMinutes.
`it_kb_articles`: audience, views, helpful, notHelpful, sourceTicket, createdDate, viewLog, files, voters.
`it_problems`: system, summary, rootCauseDate, kbRef.
`it_requests`: forEmployee, checklist.

## Known limits

- Request approvals (unchanged server rule): the IT approver must be IT staff and differ from
  the requester and the manager approver. Today only two accounts can open IT (admin and one
  IT employee), so a request cannot reach "Approved" on live until a third IT-capable user exists.
  Tested on the copy database by setting the IT approval directly; the rest of the flow
  (fulfilment ticket, checklist, resolve, Mark done) works.
- IT stamps are stored as UTC wall-clock text ("YYYY-MM-DD HH:mm", from `nowStr()` and, since this
  change, the server's own SLA times too). SLA business hours (08:00–16:00) are therefore UTC,
  i.e. 12:00–20:00 UAE time. Older behaviour, not changed here.
- The old ticket screen (`TicketDetail`) now saves assignee, priority and escalation through the
  IT workflow; before, those changes vanished on reload.
- The design's Table / Board / Cards switch is not in the template yet.
- Only IT staff can open the IT module, so a requester outside IT cannot rate yet.

# Phase 2: Devices & Licences, Security & Compliance, Services & Status

The same template (`PageV2` in `ProtoV2`) now drives three more IT pages. Routes are unchanged.

| Route | File | Design | Rows come from |
|---|---|---|---|
| `/it/assets` | `it/AssetsV2.tsx` | `08-IT--assets.html` | IT equipment in `assets` (cat 'IT Equipment') + `it_licences` |
| `/it/security` | `it/SecurityV2.tsx` | `08-IT--security.html` | `it_access_reviews`, `it_vulnerabilities`, `it_backup_records`, `it_security_incidents` (server-gated), `it_security_policies` |
| `/it/digital` | `it/ServicesV2.tsx` | `08-IT--services.html` | `it_applications` (+ `it_certificates`, `integrations`, tickets for KPIs) |

The old screens stay reachable from **All registers** on Security and Services
(`SecurityView`, `DigitalView`: releases, integrations, certificates, access requests, incident timeline).

## Where each number comes from

- **Devices:** device type comes from subcategory + name; site is the second part of `location`. "Missing" means not seen for 30+ days.
  Patch state and last seen are recorded by IT with **Record check** (workflow `asset` / `Update IT details`).
  No network scanner is connected, so **Run network scan** is disabled and says why.
  Assign, repair, missing and retire go through `/api/assets/ops`, and only for users with Assets access.
- **Security:** each register keeps its own status words. The page maps them to Open, In progress, Done, Checked (or Overdue).
  **MFA on** and **Leaver accounts open** come from `GET /api/it?action=security-summary`. It returns counts only, for IT/security staff.
  Account rows (passwords, MFA secrets) never reach the browser.
  Compliance % is worked out per area from real records. Areas with no records show "no records".
  The design's "Backups · last 5 nights" shows the last good copy and restore test **per system**: there is no nightly run log yet.
  Phishing click rate shows "—" (no phishing test recorded).
- **Services:** status words map Live/Degraded/Down/Under Maintenance to Working/Slow/Down/Maintenance.
  Uptime is what IT records from the monitoring report (**Post status update**). Nothing is invented when it is missing.
  Incidents are tickets that name the service in their asset or title.
  **Staff status page** is disabled until the owner decides who outside IT may see it.

## Added columns (additive)

`assets`: patchStatus, patchedDate, lastSeen.
`it_vulnerabilities`: title. `it_security_incidents`: title, dueDate.
`it_access_reviews`: severity, evidence. `it_backup_records`, `it_security_policies`: severity.
`it_applications`: dependsOn, usersCount, targetUptime, uptime30, statusNote, statusAt.
`DigitalView` gained the 'Down' service status.

`canAccessAssets` moved to `lib/access-policy.ts` (`lib/asset-api.ts` re-exports it).
- The All registers and Catalogue popups render on document.body (createPortal), so the sidebar no longer covers them. Old screens use vector icons instead of glyphs.

# Phase 3: Changes (CAB), IT projects, My budget, Reports, Settings

The last five IT pages now use the template. Routes are unchanged.

| Route | File | Design | Rows come from |
|---|---|---|---|
| `/it/changes` | `it/ChangesV2.tsx` | `08-IT--changes.html` | `it_change_requests` |
| `/it/projects` | `it/ProjectsV2.tsx` | `08-IT--projects.html` | IT rows of the shared `projects` register, via `GET /api/it?action=projects` |
| `/it/budget` | `finance/DeptBudgetV2.tsx` | `08-IT--my-budget.html` | the IT department's `finance_budgets` rows for this fiscal year |
| `/it/reports` | `it/ReportsV2.tsx` | `08-IT--reports.html` | the IT report centre's reports (`REPORT_GROUPS` in `it/ReportsView.tsx`) |
| `/it/settings` | `it/SettingsV2.tsx` | `08-IT--settings.html` | `it_sla_policies` + `it_settings` |

The old screens stay reachable: **Full change register** (Changes), **Budget plan** (My budget),
**Run now** (Reports opens the old report view for one report), **All IT settings** (Settings).

## Rules the server enforces

- **Blackout dates** (`it_settings` key `changeBlackouts`): CAB cannot schedule a normal or standard change
  inside one. Only an emergency change may run there. Add or remove dates with **Blackout dates** (IT staff).
- **IT projects** go through the IT workflow (`kind: 'project'`): create (`Create IT project`, code `ITP-001`…),
  `Update progress` (0–100 + note), `Set risk`, and `Set status`. Status is refused for a project that is in the
  Projects approval flow (`workflowStage` set): its status belongs to the Projects department.
  The server writes the audit line for every project action.
- **Licence renewal reminders:** opening IT as IT staff calls `PATCH /api/it {kind:'reminders'}`. It adds one
  notification per licence, 30 days before the renewal date and once more after it has passed.
  `it_notifications.dedupeKey` is unique, so a second tab or person cannot add a duplicate.

## Where each number comes from

- **Changes:** Waiting CAB = Pending Approval. Success rate = done ÷ (done + rolled back) this year.
  "Rolled back" is a Failed change, or a closed one whose review starts "Rolled back:".
- **IT projects:** Next milestone = the nearest due date of an active IT project (no milestone table yet).
  "IT staff on projects" = IT staff who lead or sit on an active project ÷ all IT staff.
- **My budget:** approved, spent and committed come from Finance. A plan Finance has not approved shows as
  "Planned" and counts for nothing. **Transfers** have no backend yet, so **Request budget transfer** is disabled
  and says why. `DeptBudgetV2` takes a `department` prop and can serve Exploration and Services later.
- **Reports:** "Last run" comes from `it_audit_log` (`IT report run`). Reports run on demand; there is no scheduler,
  so "Scheduled reports" shows "—" and **New report** is disabled with a reason. Alerts today = today's IT notifications.
  The on-call rota is a list of dates and names in `it_settings` (`onCallRota`), no phone numbers.
  "IT Budget vs Actual" now reads the real `finance_budgets` rows (before: a browser-only copy).
  "IT Audit Log" is a new report.
- **Settings:** the three response hours write `it_sla_policies.responseHours` (Critical, High, Medium = "Normal"),
  which sets new ticket deadlines on the server. Default assignee is the `autoAssign` setting.
  **Auto-close** and **Email the requester** are not built, so they are shown disabled with the reason.

## Added columns (additive)

`projects`: lastNote. Test fixtures gained `it_settings`, `projects`, `it_licences` and a `type` column on changes.

## Known limits

- Finance's own "New budget" form on `/finance/budgets` does not save anything yet (its submit is empty). A
  department budget therefore comes from the department's **Budget plan** after Finance approves it.
- Resolve times and the Low SLA are edited under **All IT settings**, not on the main form.

# IT page for every employee

The owner decided on 28 December 2026 that every employee may see the name, the status and IT's note of each service, and nothing else.

- `/it` for a person of another department has two more cards under the first three (`src/components/ui/ItHelp.tsx`):
  **Is it working now?** and **Solve it yourself**. The data comes with `/api/dashboard/dept/it/mine` from `src/lib/it-staff-help.ts`.
- The status is what IT writes with **Post status update**; the ERP does not measure it. Approved changes (`Scheduled`, `Implementation`)
  that name a service in the next 14 days show as Planned, with the time only.
- Test and retired services are left out. **Staff status page** on Services & Status shows IT the same list.
- Guides are the published Knowledge Base articles for "Everyone". `/api/it/guides` gives them, counts an opening, and takes one
  "Did this solve it?" answer for each person.
- The New request form shows fitting guides when the service belongs to IT (`src/components/ui/GuideBox.tsx`). A guide that did not
  help is written at the end of the details as "Guides tried: ...".
