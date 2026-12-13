# My Workspace: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP "My Workspace" (the personal area every employee sees) look **exactly** like the approved design and work with real saved data.
What exists today (routes in `src/app/ClientApp.tsx`):
- `planner` → `PlannerView`
- `requests` → `Requests`
- HR self-service (leave, payslips)
- `work-report` → `WorkReport`, `my-work-reports` → `MyWorkReports`

**This page set mostly reads from other modules.** Most rows come from other departments: approvals, project tasks, KPI readings, requests, leave, training and kit. Build each list from the owning module's data and rules. Do not copy records into new tables.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/02-My-workspace.html, then the sidebar. Built files: `design-mockups/prototype-v2/02-My-workspace--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/02-My-workspace/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/workspace_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

The layout is the same template as the other "-new" departments:
1. **Header:** icon tile, title, subtitle, period, year, Customize, Refresh, Excel, PDF.
2. **Breadcrumb.**
3. **6 KPI tiles.**
4. **Panels and note bar.**
5. **Table card:** chips with counts, search, filters, buttons.
6. **Rows** with a › arrow. Long cell text wraps; the table never scrolls sideways at 1440px.
7. **Right drawer:**
   - details
   - "More details", which holds the extra fields in the specs (`more` and `drop=`)
   - status flow
   - actions

**How the chips work:** a chip matches a row when any of these is true:
- the chip is the row's status
- the row's status starts with the chip text
- one of the row's fields equals the chip, or starts with "chip ·"
- for "Mine" and "Waiting for me", the row belongs to the signed-in user

The count on the chip must equal the rows shown when you click it.

## Pages: 6 old pages become 7

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/my-work` | `02-My-workspace.html` (original, keep) | dashboard |
| 2 | My Tasks | `/planner` | `--planner-new` | planner |
| 3 | My Journeys | `/journeys` | `--journeys-new` | new page |
| 4 | My Requests | `/requests` (my view) | `--my-requests-new` | my requests |
| 5 | My HR & Pay | `/hr/self-service` | `--my-hr-new` | my leave, payslips |
| 6 | My Work Reports | `/my-work-reports` | `--work-reports-new` | work reports |
| 7 | My Calendar | `/calendar` (personal) | `--calendar-new` | calendar |
| 8 | Announcements & Alerts | `/notifications` | `--updates-new` | new page |

**My HR & Pay is the same page as HR › My HR.** Build one component and use it from both menus. Do not build two copies.

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**My Tasks**
- One list of everything waiting for me, sorted by due date: approvals, project tasks, KPI readings, request feedback, kit to return and my own to-dos.
- Each row's "Open in" goes to the item in its module. Marking it done there marks it done here.
- Daily brief panel for today: meetings, items due, training.
- My own tasks with reminders.
- Quick actions: up to 10 shortcuts I choose (apply for leave, new request …).

**My Journeys (new)**
- HR makes journey templates: welcome to FAC, becoming a manager, back from long leave, year-end checklist.
- Each step opens the real form or training in the ERP and ticks itself when that is done.
- Show progress (a steps bar) and the next step.
- Allow skipping a step that is not required, and going back.
- A journey starts by itself on the event (new hire, promotion to manager, return from leave) or by hand.

**My Requests**
- Everything I sent, from the Organization service catalogue, with "now with" and due date.
- "Waiting for me" when the department needs my feedback.
- Rate after done.

**My HR & Pay**
- Leave balance shown as earned, taken, planned and left, for each leave type.
- Payslips with breakdown and PDF download.
- Ask for a letter (salary certificate …).
- Update my details (Emirates ID, bank, address). HR checks and approves each change.
- Warn before a document expires (Emirates ID, passport, visa).

**My Work Reports**
- Weekly and monthly reports start filled in from the tasks I finished. I only add problems and next plan.
- Returned reports show the reviewer's note.

**My Calendar**
- Meetings, training, site visits, my leave and team absences in one calendar.
- Clashes are flagged, for example a meeting during my approved leave.
- Optional Outlook sync (later phase; show the button disabled with a note until then).

**Announcements & Alerts (new)**
- Company announcements from HR and Administration, alerts from every module, and safety notices (for example a flood watch from Exploration).
- Some announcements must be confirmed as read; the sender sees "read by %".
- Alert settings: email daily summary, mute a kind. Safety notices cannot be muted.

**Dashboard**
- The user can add, hide and move dashboard cards (as in Microsoft Viva Connections). Save the layout per user.

## Research behind the new features

| Product | Features taken from it |
|---|---|
| Workday Home | Daily brief of tasks sorted by due date, announcements, quick actions (up to 10), Journeys |
| Oracle ME / Fusion "Me" tab | Quick actions, Journeys as guided steps for life events |
| SAP SuccessFactors Employee Central | Time-off balance as earned, taken and planned; self-service updates of personal and bank data |
| Microsoft Viva Connections | Dashboard cards for approvals and assigned tasks that update live; user can add, hide and move cards |

## Design review notes (ui-ux-pro-max and design-qa)

- Journeys need a visible progress indicator and must not force a fixed order for optional steps.
- Show dates as "Today", "Tomorrow" or a short date, never an ambiguous format.
- Fixed in the design: the dashboard calendar's grey day numbers failed contrast (1.7:1) and the "next month" arrow had no name. Use `#6B6464` text and `aria-label="Next month"`.
- Every list needs an empty state with a short message and the next action.

## Phases (stop after each)

0. Read and plan. Write `docs/workspace-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - for My Tasks and My Calendar: which module feeds each kind of row, and how "done" is synced back
   - database changes (additive only): personal tasks, journey templates and progress, announcements and read confirmations, alert settings, dashboard layout per user
   - how My HR & Pay is shared with HR › My HR
   - API routes, KPI formulas, questions
1. Data and API: the task feed, journeys, announcements and read receipts, alert settings, details-change requests, dashboard layout.
2. Routes, sidebar, redirects and the page shell.
3. My Tasks, My Journeys, My Requests.
4. My HR & Pay, My Work Reports.
5. My Calendar, Announcements & Alerts, and the Dashboard (with card layout).
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.
- Each person sees only their own items (and their team's absences, not reasons).

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. An LPO waiting for me appears in My Tasks → I approve it in Finance → it leaves My Tasks.
  2. A KPI reading due yesterday shows as Overdue in My Tasks and in Alerts.
  3. New hire → "Welcome to FAC" journey starts → finishing fire-safety training ticks that step.
  4. Apply for leave → balance shows it as planned → manager approves → calendar shows it → a meeting on those days shows "Clash".
  5. Update Emirates ID → HR approves → "Details to update" goes to 0.
  6. HR posts an announcement that must be confirmed → it shows as "Must confirm" → I confirm → HR sees read by %.
  7. Weekly work report starts with this week's finished tasks.
  8. Move a dashboard card, reload → it stays moved.
  9. Another user cannot see my payslips or tasks.
  10. Every chip's count equals the rows shown when it is clicked.
