# Design pages vs the real ERP: final page list per department

Checked on 20 Dec 2026.

**What was compared:**
- The design HTML folder (`Desktop\erp design`, 15 departments)
- The pages each department shows in the ERP sidebar (read from the running build as Super Admin)
- A search of the code for pages that sit inside other screens

**How to read the tables:**
- **Both:** the page is in the design and in the ERP. Nothing to add.
- **Design only:** the page is in the design but not in the ERP. It needs to be built, or dropped from the design.
- **ERP only:** the page is in the ERP but has no design page. It needs a design, or the owner decides to drop it.
- **Partial:** part of the work exists, inside another screen.

Put a mark in the **Decision** column: Keep / Build / Drop / Merge.

---

## Departments that already match (nothing to add)

| Department | Note |
|---|---|
| Finance | All 14 design pages are in the ERP |
| Assets | All 10 design pages are in the ERP |
| Administration | All 10 design pages are in the ERP |
| Training | Design "Compliance & Skills" = ERP "Competencies". Design "Trainees" = ERP "Students". Design "Fees & Budget" = ERP "Finance & invoices" + "Budget & expenses" |

ERP-only pages in Training that still need a design: Batches, Classroom sessions, Practical / Outdoor, Attendance, Digital logbook, Materials, Notifications.

---

## Projects (largest gap)

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Dashboard | yes | yes | Both | |
| Projects & Portfolio (budget by strategic goal, cost/time health) | yes | Projects list only | Partial | |
| Project Requests (scoring, asked for vs money left) | yes | no | Design only | |
| Project Workspace (milestones, critical path, deliverables) | yes | inside project detail | Partial | |
| Schedule & Milestones | yes | Gantt + milestones inside project | Partial | |
| Risks & Issues register | yes | risks inside project only | Partial | |
| Change Requests | yes | server API exists (`/api/projects/change-request`), no screen | Design only | |
| Resources & Timesheets | yes | no | Design only | |
| Site & Quality (snags, site records) | yes | no | Design only | |
| Approvals | yes | yes | Both | |
| Budget | yes | yes | Both | |
| Reports | yes | yes | Both | |
| Settings (approval stages, health rules) | yes | no | Design only | |
| My work / My tasks | no | yes | ERP only | |

## Services (Permits Unit)

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Dashboard | yes | yes | Both | |
| Permits | yes | yes | Both | |
| Tourism Operators | yes | yes ("Tourism companies") | Both | |
| Guides | yes | yes | Both | |
| Government requests | yes | yes | Both | |
| Complaints | yes | yes | Both | |
| My budget | yes | yes | Both | |
| Inspections & Violations | yes | no (only a "Inspection Request" type in Gov requests) | Design only | |
| Fees & Payments (invoices) | yes | no | Design only | |
| Service Performance (happiness meter by channel) | yes | no | Design only | |
| Event permits | no | yes | ERP only | |
| Calendar | no | yes | ERP only | |

## Exploration

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Dashboard | yes | yes | Both | |
| Missions | yes | yes | Both | |
| Sites | yes | yes ("Sites & trails") | Both | |
| Heritage Finds | yes | yes ("Petroglyphs") | Both | |
| Field reports | yes | yes | Both | |
| Team | yes | yes | Both | |
| Approvals | yes | yes | Both | |
| Analytics | yes | yes | Both | |
| My budget | yes | yes | Both | |
| Check-ins & Tracking | yes | no | Design only | |
| Route Conditions | yes | "Warnings" covers part | Partial | |
| Kit & Devices | yes | no | Design only | |
| Incidents & Fines | yes | Fines only | Partial | |
| Media | no | yes | ERP only | |
| Calendar | no | yes | ERP only | |

## Marketing

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Campaigns | yes | yes | Both | |
| Content | yes | yes ("Content calendar", "Social media") | Both | |
| Media | yes | yes ("Gallery & media") | Both | |
| Requests | yes | yes | Both | |
| Spend | yes | yes ("Marketing budget", "Marketing expenses") | Both | |
| Approvals | yes | yes | Both | |
| Reports | yes | yes | Both | |
| Settings | yes | yes | Both | |
| Audiences & Consent | yes | no | Design only | |
| Leads & Groups | yes | CRM Pipeline exists outside Marketing | Partial | |
| Partners & Influencers | yes | "Vendors" only | Partial | |
| Inbox & Reviews | yes | no | Design only | |

## Events

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| All events | yes | yes | Both | |
| Requests | yes | yes | Both | |
| Approvals | yes | yes | Both | |
| Reports | yes | yes | Both | |
| Settings | yes | yes | Both | |
| Event Workspace (run sheet, function sheet) | yes | event workspace: planning, tasks, documents | Both | |
| Registrations & Check-in | yes | "Attendees" in the workspace | Both | |
| Venues, Vendors, Safety, Budget | yes | inside the event workspace | Both | |
| Proposals, Logistics, Sponsorships, Feedback, Permits, Procurement | no | yes | ERP only | |

## IT

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Tickets, Requests, Assets, Security, Changes, Projects, Reports, Settings, My budget | yes | yes | Both | |
| Knowledge Base | yes | inside Tickets | Partial | |
| Problems | yes | inside Tickets | Partial | |
| Services & Status (uptime, what depends on what) | yes | uptime figures only in Digital / Reports | Partial | |

## Strategy

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Goals, Initiatives, KPIs, Readings, Processes, Risks, Reports | yes | yes | Both | |
| Excellence (GEM criteria and evidence) | yes | no | Design only | |
| Strategy Reviews | yes | no | Design only | |
| My day, Linkage dashboard, Corrective actions, Individual evaluation, Templates | no | yes | ERP only | |

## Destinations

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Sites, Rangers, Maintenance, Inspections, Facilities, Fines, Incidents, Budget, Reports, Settings | yes | yes | Both | |
| Sites & Access: live visitors against safe capacity, timed entry | yes | capacity shown in Destinations | Partial | |
| My Approvals | yes | no own page | Design only | |
| Modifications, Finance & charges, Calendar, Documents, Warnings, Contractors, Inventory, Notifications | no | yes | ERP only | |

## HR

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Employees, Attendance, Leave, Documents, Recruitment, Onboarding, Performance, Payroll, Requests, Approvals, My HR, Settings | yes | yes | Both | |
| Employee Relations | yes | "Employee grievances" + "HR announcements" | Both | |
| Workforce & Pay Planning | yes | Workforce screen exists in code | Partial: check the sidebar | |
| Budget | yes | "My budget" | Both | |
| Users & departments, Doc requests, Payroll & WPS, Executive view, Calendar | no | yes | ERP only | |

## Organization (manager area)

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Approvals Inbox | yes | yes | Both | |
| Requests | yes | yes | Both | |
| Reports | yes | yes | Both | |
| Budget Control | yes | yes (Budget management) | Both | |
| Out of Office & Delegation | yes | yes (approvals / admin) | Both | |
| Department Status | yes | yes (Department status board) | Both | |
| Service Catalogue | yes | only in IT | Design only | |

## My workspace (every employee)

| Page | Design | ERP | Status | Decision |
|---|---|---|---|---|
| Calendar, My requests, My tasks, Work reports, My HR | yes | yes | Both | |
| My Journeys | yes | inside My work home | Partial | |
| Announcements & Alerts | yes | notifications / HR announcements | Partial | |

---

## Count

| | Pages |
|---|---|
| Design only (to build) | about 24 |
| Partial (exists inside another screen) | about 16 |
| ERP only (needs a design) | about 40 |

## Suggested order

1. **Services:** Inspections & Violations, Fees & Payments, Service Performance. Its data is now in the database.
2. **Projects:** Project Requests, Change Requests (the server part already exists), Resources & Timesheets, Site & Quality, Risks register.
3. **Exploration:** Check-ins & Tracking, Kit & Devices, Incidents.
4. **Marketing:** Audiences, Leads, Partners, Inbox & Reviews.
5. **The rest:** Strategy (GEM, Reviews), IT Services & Status, Destination Approvals, Organization Service Catalogue.
6. **ERP-only pages:** for each one, make a design page or agree to drop it.
