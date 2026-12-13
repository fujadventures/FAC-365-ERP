# HR dashboard like the prototype (Phase 2, department 1)

Approved by the owner on 2026-12-11 ("ശരി, build ചെയ്യൂ") from the section map below. Parent spec: `2026-12-11-dashboards-foundation-design.md` (its Global Constraints still bind: brand tokens, ≥4.5:1, 12px min, no invented numbers, glass budget, no data or permission change).

## Why
The owner wants each real department dashboard to look like its prototype file. Phase 1 changed the shared look; this phase changes the content and layout. HR is first and sets the pattern for the other 12 departments.

Reference: `design-mockups/prototype/04-HR.html`. Real screen: `/hr`, `src/components/modules/HR.tsx` (view `dashboard`), rendered via `EnterpriseDashboard`.

## Layout, top to bottom (prototype order)
1. KPI tiles (6 visible, the rest under "More indicators"). The prototype's six come first in HR's rule list.
2. Alert bar, Needs my action, Quick actions. These are shared and unchanged.
3. Row: **Attendance by day** (heatmap, wide) + **Headcount** (12 months).
4. Row: **Workforce by department** + **Leave taken this year** + **Leave requests**.
5. Row: **Upcoming deadlines (14 days)** + **Team on duty today**.

## Section map and data rules
| Section | Rule | Empty state |
|---|---|---|
| Tile "Employees" | active employees count | — |
| Tile "Present today" | attendance today with status Present or Late, shown as a **count**. A percent needs a shared metric change, so it is deferred. | 0 |
| Tile "On leave" | Approved leave with from ≤ today ≤ to | 0 |
| Tile "Open vacancies" | jobs with an open status | 0 |
| Tile "Requests waiting" | leave Pending + service requests Pending/Manager Approved | 0 |
| Tile "Visas expiring" | `expiringVisas(empDocuments, today, 30)` (already used by HR Analytics); danger | 0 |
| "vs last year" deltas | none, because there is no prior-year data | omitted |
| Attendance by day | last 6 weeks × Sun–Thu; cell = (Present+Late+Half Day) ÷ records that day, using `uniqueAttendance`. Show the % as text in the cell, plus colour bands from the prototype legend. | "No attendance recorded in the last 6 weeks." |
| Headcount | month-end count of employees whose `join` ≤ month end, last 12 months. No plan line. | "No join dates recorded." |
| Workforce | `buildHrAnalytics(...).byDepartment`: count per department, top 6 + "Other". This replaces "by contract type" because there is no contract field. | "No employees." |
| Leave taken this year | Approved leave in the current year, sum of `days` grouped by `type`. No "vs 2025". | "No approved leave this year." |
| Leave requests | latest 4 leave requests: initials, name, type · days · dept, status pill. "View all" opens the leave view. | "No leave requests." |
| Upcoming deadlines | next 14 days: `probationEnd` dates, approved leave start dates, visa expiries. Each shows date, title, who, and days left. | "Nothing due in the next 14 days." |
| Team on duty today | today's attendance grouped: In office (Present), Late, Half day, On leave (approved leave covering today), Absent. Initials of the first few people, then +N. No "In the field" (no data). | "No attendance recorded today." |
| Budget snapshot | omitted: no HR budget source | — |

## Rules
- Panels get only the arrays `HR.tsx` already passes or holds (`hrEmployees`, `attendance`, `leaveRequests`, `serviceRequests`, `jobs`, `empDocuments`). The manager/team scope applies exactly as today, so no new names become visible.
- Charts: no new library; follow `DepartmentWorkCharts`' approach (CSS/SVG). Show values as text, never colour alone. Follow the dataviz skill.
- Panels are plain-CSS cards inside the shared dashboard. Refraction stays within the Phase 1 budget.
- Light, dark, 375px and Arabic RTL must all work.

## Approach
`EnterpriseDashboard` gets one optional `panels?: ReactNode` prop. When given, it replaces the default insights and work-chart block. Everything else stays shared. HR passes `<HrDashboardPanels …/>`. Data rules live as pure functions in `src/lib/hr-dashboard.ts`. The other departments will reuse this pattern.
