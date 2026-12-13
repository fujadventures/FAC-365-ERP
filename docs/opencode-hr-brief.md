# HR department: inner pages rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase run
the checks at the bottom and stop to report. Do not commit.

## Goal

Make the real ERP HR inner pages look and work like the approved prototype, with real data
saved on the server. Keep the current HR dashboard (`HrDashboard.tsx`), which is already done.

## Approved design (open in a browser at http://localhost:3491)

Folder: `design-mockups/prototype-v2/`. Sidebar groups and pages, in this order:

| Group | Page | Prototype file |
|---|---|---|
| Self-Service | My HR | `04-HR--my-hr-new.html` |
| Self-Service | Requests | `04-HR--requests-new.html` |
| Self-Service | Approvals | `04-HR--approvals-new.html` |
| People & Organization | Employees | `04-HR--employees-new.html` |
| People & Organization | Documents | `04-HR--documents-new.html` |
| Time & Attendance | Attendance | `04-HR--attendance-new.html` |
| Time & Attendance | Leave | `04-HR--leave-new.html` |
| Talent | Recruitment | `04-HR--recruitment-new.html` |
| Talent | Onboarding & Leaving | `04-HR--onboarding-new.html` |
| Talent | Performance | `04-HR--performance-new.html` |
| Payroll | Payroll | `04-HR--payroll-new.html` |
| Management | Employee Relations | `04-HR--relations-new.html` |
| Management | Budget, Settings | keep the current pages |

Source of truth:
- `assets/base.css` + `assets/v2.css`: all styles. Copy sizes, colours and spacing exactly.
- `assets/real.js`: behaviour of HR pages (tabs, chips, search, per-status row buttons that
  change the status, reason box for Reject / Return, details drawer, folders, toast).
- `_build/real.py` (`render_page`): the HTML template and its blocks: `table`, `kpis`, `tabs`,
  `note`, `bars`, `panel`, `grid`, `folders`, `cal`, checklist (`.rchk`).
- `_build/specs_new/hr_new.py`: the per-page config (tabs, tables, columns, statuses, row
  actions, hidden columns, notes, checklists, sample rows). Build ONE shared React layout and
  make each page a config like these. Do not copy-paste separate pages.

Main features shown in the design:
- Approvals: one "All waiting" list plus Leave / Service Requests / Document Requests tabs.
- Leave: Clash Check (who else is away) and Balance After on every request; Team Calendar;
  UAE leave rules note.
- Attendance: Shift Roster tab.
- Payroll: "Before the run" checklist, Payroll, WPS file, End of Service (gratuity + leave pay).
- Documents: Expiring list (passport, visa, Emirates ID, labour card) with days left.
- Onboarding & Leaving: joining and exit checklists.

UAE law figures (gratuity, leave days) are sample values. An HR/PRO person must check the rules
before they go live. Put the rule values in one settings file, not inside the pages.

## Phases

1. Map: for each page above, find the current ERP view (`src/data/hr-navigation.ts`,
   `src/components/modules/`), list what it has today and what the design adds. Write
   `docs/redesign/hr-plan.md`. Stop and wait for OK.
2. Build the shared layout + Leave page end to end (real data, row actions that save, drawer,
   tests). Stop and show it.
3. The other pages, one at a time, in the sidebar order. Stop after each.

## Rules

- Real records only; empty state where there is no data. Never remove an old workflow, field,
  permission check or API call; if the design has no place for it, ask.
- Back up a file before editing it (`backups/<date>/<path>`). No git commit / push / reset.
- Text at least 12px, contrast 4.5:1, icon buttons have aria-label, no emoji icons.
- Brand palette: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Light mode only for now.

## Checks after every phase

- `npx tsc --noEmit`: no new errors. `npx vitest run`: all pass.
- Open the real page at http://localhost:3405 next to the prototype file at 1440px: same layout.
- Click through every row action and the drawer; no console errors.
- Update `docs/redesign/progress.md`.

## Added after enterprise ERP research (13 Dec 2026)

Design files: `04-HR--workforce-new.html` (new), `04-HR--payroll-new.html` (new tab), `04-HR--relations-new.html` (new tab). Specs: `_build/specs_new/hr_new.py`.

**Workforce & Pay Planning (new page, `/hr/workforce`, sidebar group "People & Organization")**
- **Positions:**
  - Every job is an approved position with a grade, budget line and reporting line.
  - A person can only be hired into an approved, vacant position.
  - A new position needs department head, HR and Finance approval.
  - Vacant → start recruitment or freeze.
- **Salary review:**
  - A yearly pool (for example 3% of basic pay) and a merit guide by rating (Exceeds / Meets / Needs to improve).
  - Each proposal shows where the person sits in the grade's pay range.
  - More than 1 point above or below the guide goes to HR.
  - The General Manager signs off; raises start 1 January. Uses ratings from Performance.
- **Succession:**
  - Key roles, the holder, risk of leaving, successors ready now and ready in 1–2 years.
  - A key role with no successor is red.

**Payroll & WPS: Pension (GPSSA) tab**
- Emirati staff only. Employee share and FAC share per month, paid by the 15th of the next month.
- Rates depend on when the person joined the scheme (before or after 31 Oct 2023) and on covered pay above or below AED 20,000.
- **The rates in the design are samples.** Put rates in settings and confirm them with GPSSA before payroll uses them.

**Employee Relations: Pulse survey tab**
- Short monthly survey (5 questions), anonymous.
- Results are shown only for groups of 5 or more.
- Teams with low scores get an owner and an action.

**Research**

| Product or source | Taken from it |
|---|---|
| SAP SuccessFactors (Succession, Position Management, Compensation) | Position-based succession, talent pools, merit guidelines and budget pools, compa-ratio by rating |
| Workday Peakon Employee Voice | Short recurring pulse surveys, anonymous comments, follow-up by team |
| GPSSA / PwC / WTW (Federal Law No. 57 of 2023) | Emirati pension contributions depend on join date and covered pay; check current rates |

**Extra checks for Phase 6**
1. Hiring into a position that is not approved or not vacant is refused.
2. A raise above the guide goes to HR; after GM sign-off the new basic shows in January payroll.
3. A key role whose holder resigns with no successor shows red.
4. Pension rows appear only for Emirati staff, and a missing covered pay shows "Check".
5. A pulse result for a team of fewer than 5 people is not shown.
