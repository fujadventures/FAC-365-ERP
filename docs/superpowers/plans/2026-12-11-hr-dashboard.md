# HR Dashboard (Phase 2, dept 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox syntax.

**Goal:** `/hr` dashboard matches `design-mockups/prototype/04-HR.html` using only real ERP data.

**Architecture:**
- Pure data functions go in `src/lib/hr-dashboard.ts`.
- One presentational component renders them: `src/components/modules/hr/HrDashboardPanels.tsx` with a CSS module.
- `EnterpriseDashboard` gains an optional `panels` slot.
- HR's KPI rule order is updated.

**Tech Stack:** Next.js 16.4, React 19.2, CSS Modules, lucide-react, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-hr-dashboard-design.md`. It holds the data rules and empty-state texts, verbatim. Parent spec: `2026-12-11-dashboards-foundation-design.md`.

## Global Constraints
- **Tokens:** brand tokens only (`--fac-*`), no raw hex.
- **Readability:** text ≥12px; every text/background pair ≥4.5:1 in light and dark.
- **Data:** no invented numbers. No data, API, route or permission change. Panels use only arrays `HR.tsx` already has.
- **Dates:** use the Dubai date (`today()` in HR.tsx / the `Asia/Dubai` formatter).
- **Libraries and icons:** no new chart library; lucide icons only.
- **Charts:** values are shown as text, not colour alone.
- **Interaction:** cursor:pointer on clickables, 150–300ms transitions, visible focus, reduced motion respected.
- **Layout:** works at 375 / 768 / 1024 / 1440, and in RTL.
- **No commits.**

## Review Focus
1. **Empty data** (0 attendance today, 5 leave records): every panel shows its empty message, never a grid of 0% or an empty chart.
2. **Manager scope:** a manager sees only their team's names in Leave requests and Team on duty, exactly as the arrays passed today. Nothing new is fetched.
3. **Dates at Dubai midnight:** "today" uses the Dubai date, not UTC.
4. **RTL:** the heatmap and rows mirror, and the numbers stay readable.
5. **Long names:** they truncate with an ellipsis and don't break the card layout.

---

### Task 1: HR data rules (`src/lib/hr-dashboard.ts`)
**Files:**
- Create: `src/lib/hr-dashboard.ts`
- Test: `src/__tests__/HrDashboardData.test.ts`

**Interfaces (Produces):**
- `attendanceHeatmap(attendance: readonly AttendanceRecord[], today: string, weeks = 6): { weeks: { label: string; days: { date: string; pct: number | null }[] }[]; hasData: boolean }`
  - Weekdays are Sun–Thu.
  - `pct` is null when no records exist for that day.
  - `label` is the ISO week, e.g. `"W45"`.
- `headcountByMonth(employees: readonly Employee[], today: string, months = 12): { month: string; count: number }[]`
  - Counts active employees with `join` ≤ month end.
  - Months are `YYYY-MM`, oldest first.
- `workforceByDepartment(employees: readonly Employee[], top = 6): { label: string; count: number }[]`
  - Active employees, sorted by count descending, the remainder as `"Other"`.
- `leaveTakenByType(leaves: readonly LeaveRequest[], today: string): { type: string; days: number }[]`
  - Approved leave in the current year, sum of `days`, sorted by days descending.
- `onLeaveToday(leaves, today): LeaveRequest[]`
  - Approved leave with from ≤ today ≤ to.
- `upcomingDeadlines({ employees, leaves, documents }, today: string, days = 14): { date: string; title: string; who: string; daysLeft: number; kind: 'probation' | 'leave' | 'visa' }[]`
  - Sorted by date.
  - `documents` items are `{ type: string; expiryDate: string; empName?: string; empId?: string }`. Reuse `expiringVisas` semantics from `src/lib/hr-editing.ts`.
- `teamOnDuty(attendance, leaves, employees, today): { key: 'present' | 'late' | 'halfDay' | 'onLeave' | 'absent'; label: string; people: { id: string; name: string; initials: string }[] }[]`
  - Group labels are "In office", "Late", "Half day", "On leave", "Absent".
  - Groups with 0 people are omitted.
- Reuse `uniqueAttendance` from `src/lib/hr-analytics.ts` where duplicates matter.

**Steps:**
- [ ] Write failing tests, at least one per function, including:
  - an empty-input case per function
  - Dubai-date edge: today `'2026-12-11'`, a record on `'2026-12-10'` is not today
  - a heatmap day with no records gives `pct: null`
  - unapproved leave is excluded from `leaveTakenByType`
  - a 15-day-away deadline is excluded
  - a name with 3 words gives 2-letter initials
- [ ] Run and watch them fail.
- [ ] Implement.
- [ ] Run them and watch them pass. Then run the full suite.

### Task 2: Panels slot, HR panels, and KPI order
**Files:**
- Modify: `src/components/ui/EnterpriseDashboard.tsx` to add the optional prop `panels?: React.ReactNode`. When it is given, render it instead of the default insights and work-charts panels.
- Create: `src/components/modules/hr/HrDashboardPanels.tsx` and `HrDashboardPanels.module.css`
- Modify: `src/components/modules/HR.tsx`, the `view === 'dashboard'` block only. Pass `panels={<HrDashboardPanels …/>}` with arrays it already has.
- Modify: `src/lib/department-kpis.ts` HR rules (line ~14):
  - The prototype's six go first: Employees (active), Present today, On leave, Open vacancies, Requests waiting, Visas expiring (danger).
  - Keep the total at exactly 10 distinct indicators. `DepartmentKpis.test.tsx` requires this.
  - Add sources in HR.tsx's `sources` object only from arrays it already holds.
- Test: `src/__tests__/HrDashboardPanels.test.tsx`, plus a case in `EnterpriseDashboardLayout.test.tsx`

**Interfaces:**
- Consumes the Task 1 functions.
- `HrDashboardPanels` props: `{ employees: Employee[]; attendance: AttendanceRecord[]; leaves: LeaveRequest[]; documents: { type: string; expiryDate: string; empName?: string; empId?: string }[]; today: string; onOpenLeave?: () => void }`

**Steps:**
- [ ] Write failing tests:
  - `panels` replaces the default insights and charts. Without `panels`, the old behaviour stays.
  - Each panel heading renders: "Attendance by day", "Headcount", "Workforce", "Leave taken this year", "Leave requests", "Upcoming deadlines", "Team on duty today".
  - Each panel shows its spec empty text when given empty arrays.
  - The heatmap shows % as text in its cells.
  - Leave requests shows at most 4 rows, and "View all" calls `onOpenLeave`.
  - The first six HR tile titles are in prototype order.
- [ ] Run and watch them fail.
- [ ] Implement, matching the prototype layout and card style:
  - Panels are white glass cards using `--fac-glass-bg`, `--fac-glass-line` and `--fac-radius-panel`, with a 20px head.
  - The grid rows follow the spec.
  - At 375px, everything goes to one column.
  - The heatmap uses colour bands from `--fac-success` to `--fac-danger` tints, with text always shown.
- [ ] Run the targeted tests, then the full suite and `tsc`.

### Task 3: Check in the ERP
- [ ] Open `/hr` at 1440 in light and dark, at 375, and in Arabic RTL (the "Switch language to Arabic" button).
- [ ] Compare against `04-HR.html` and fix any gaps.
- [ ] Take screenshots for the owner, and wait for their OK before the next department.
