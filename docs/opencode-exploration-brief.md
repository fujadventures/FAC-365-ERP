# Exploration department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Exploration section look **exactly** like the approved design and work with real saved data.

**Important: today the Exploration module saves nothing to the database.**
- `src/components/modules/Exploration.tsx` (one file, ~780 lines) keeps its records in the browser (`localStorage`, keys starting `exp_`). Data is lost when the browser is cleared and other users cannot see it.
- The database has `trails`, and Destinations owns `warnings` and `fines`. Reuse those; do not make copies.
- So this department needs new tables and API routes. Move any `exp_` data the owner wants to keep into the new tables once (a one-time import), then stop using localStorage.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/12-Exploration.html, then the sidebar. Built files: `design-mockups/prototype-v2/12-Exploration--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/12-Exploration/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/exploration_more.py` |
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

## Pages: 12 old pages become 11 new (+ My Budget)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/exploration` | `12-Exploration.html` (original, keep) | dashboard |
| 2 | Missions | `/exploration/missions` | `--missions-new` | missions, calendar |
| 3 | Check-ins & Tracking | `/exploration/tracking` | `--checkins-new` | new page |
| 4 | Sites & Trails | `/exploration/sites` | `--sites-new` | sites (uses `trails`) |
| 5 | Heritage Finds | `/exploration/petroglyphs` | `--heritage-new` | petroglyphs |
| 6 | Field Reports & Media | `/exploration/reports` | `--field-new` | field reports, media |
| 7 | Incidents & Fines | `/exploration/incidents` | `--incidents-new` | fines (fines stay in the Destinations `fines` table; show the ones on exploration routes) |
| 8 | Route Conditions | `/exploration/warnings` | `--conditions-new` | warnings (use the Destinations `warnings` table) |
| 9 | Team & Guides | `/exploration/team` | `--team-new` | team |
| 10 | Kit & Devices | `/exploration/kit` | `--kit-new` | new page |
| 11 | Approvals | `/exploration/approvals` | `--approvals-new` | approvals |
| 12 | Analytics | `/exploration/analytics` | `--analytics-new` | analytics |
| + | My Budget | `/exploration/my-budget` | old page, keep | budget |

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Missions**
- Each mission has hazards with controls, an emergency plan, a check-in plan, a satellite device and weather limits. All are required before it can be sent.
- Chain: Risk review → Exploration Manager → Finance (only if it costs money).
- **Go / no-go on the day:** the leader records the weather check before leaving. A "no-go" cancels or delays the mission and records why.
- A mission cannot be approved if a team member is not cleared (see Team) or a kit item is not ready (see Kit).
- Debrief is due within 7 days of return; the mission closes only after the field report is reviewed.
- Calendar and map views.

**Check-ins & Tracking (new)**
- Each team in the field checks in on its plan (e.g. every 3 hours). Start with hand entry by the duty officer; reading the satellite device's feed is a later phase.
- 45 minutes late → turns red and the duty officer is alerted. 90 minutes → Exploration Manager. 2 hours → the drawer shows the call to Police search and rescue (999). The ERP must not call anyone by itself.
- "Back safe" closes the day.

**Sites & Trails**
- GPX track, grade, hazards, max group size, re-survey date. Overdue re-surveys are flagged.
- "Hand over to Destinations" makes the trail usable for guided trips there.

**Heritage Finds**
- Condition (good, weathered, damaged) and the main threat (flood, walkers, graffiti, road works, collectors), with priority and protection actions.
- Regular condition checks; "got worse since last check" is counted.
- "Report to authority" records a letter to the antiquities authority (through Administration outgoing letters).
- English and Arabic description.
- **Exact GPS is visible only to the Exploration team.**

**Field Reports & Media**
- Lessons learned are required. Track which ones were acted on.
- "Send media to Marketing" puts chosen photos and video into the Marketing media library.

**Incidents & Fines**
- Injuries, near misses, overdue teams, equipment failures and fines on routes.
- Each one gets a root cause and corrective actions with owners and due dates. Overdue actions are flagged.
- Near misses are encouraged (shown as a good number).

**Route Conditions**
- Daily weather, heat and flood risk per route, checked before any team leaves.
- Warnings are shared with Destinations using their `warnings` table.

**Team & Guides**
- First aid and rope/cave levels with expiry. Certificates come from the Training department.
- "Can lead" level per person. Leader ratio rule (1 leader per 8 people).
- "Not cleared" blocks a person from being put on a mission.

**Kit & Devices (new)**
- Each item has a check rule (before each mission, every 6 months …). Ropes are retired after 5 years or a big fall.
- Issue to a mission and return. Anything not returned is flagged.

**Analytics**
- Mission, safety, route and heritage reports.
- Incident rate per 1,000 person-hours.
- A yearly safety management review.

## Research behind the new features

| Standard or product | Features taken from it |
|---|---|
| ISO 21101 (adventure tourism safety management) | Risk process for each activity, emergency planning, competence, yearly management review. We have not read the full clauses; check before claiming compliance |
| SAP S/4HANA for EHS | One place for incidents and near misses, investigation, root cause, corrective actions, risk assessment |
| Arches (Getty Conservation Institute and World Monuments Fund) | Heritage inventory with condition, threats, priorities, bilingual records |
| Garmin inReach | Check-in messages and tracking; overdue handling is a human process, so the ERP escalates to people and never calls rescue by itself |

## Phases (stop after each)

0. Read and plan. Write `docs/exploration-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only): new tables for missions, mission members, hazards, check-ins, heritage finds, condition checks, field reports, incidents and actions, kit and kit checks
   - how to move the `exp_` localStorage data in once
   - API routes
   - KPI formulas
   - questions
1. Data and API (everything above), including the one-time import.
2. Routes, sidebar, redirects and the page shell.
3. Missions, Check-ins & Tracking, Route Conditions.
4. Sites & Trails, Heritage Finds, Field Reports & Media.
5. Incidents & Fines, Team & Guides, Kit & Devices, Approvals, Analytics, and the Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.
- No more localStorage for Exploration records.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. Plan a mission without an emergency plan → cannot send. With it → risk review → manager → approved → go on the day → in the field → debrief → closed.
  2. A team member whose first aid expired → mission cannot be approved.
  3. Team misses a check-in by 45 min → red + duty officer alert → 90 min → manager → "Back safe" closes it.
  4. Rope set past its check date → mission that needs it cannot be approved.
  5. Near miss → root cause → action → action done → closed.
  6. Heritage find → condition check shows "Damaged" → protection action → report to authority creates an outgoing letter in Administration.
  7. A user outside Exploration cannot see the exact GPS of a heritage find.
  8. Data from the old browser storage appears after the one-time import, and the same data is seen by a second user.
  9. Every chip's count equals the rows shown when it is clicked.
