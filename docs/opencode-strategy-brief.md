# Strategy department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Strategy section look **exactly** like the approved design and work with real saved data.
What exists today:
- **Tables** (`src/lib/db.ts`): strategy_goals, strategy_initiatives, strategy_kpis, strategy_notifications, risks, biz_processes.
- **Views:** `src/components/modules/StrategyPlatform.tsx` (~2,900 lines, about 30 views) and `EmployeeStrategy.tsx`.
- Some of these views keep data in the browser (`localStorage`). Move all Strategy records to the database; no localStorage for records.
- Keep the logic; change how it looks. Views not in the table below (innovation, digital, maturity, compliance, templates, operations …) are folded into the new pages or hidden from the sidebar. List each one in the gap report with where it went.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/13-Strategy.html, then the sidebar. Built files: `design-mockups/prototype-v2/13-Strategy--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/13-Strategy/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/strategy_more.py` |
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

## Pages: 9 old pages become 9 new

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/strategy` | `13-Strategy.html` (original, keep) | dashboard |
| 2 | Goals & Alignment | `/strategy/goals` | `--goals-new` | strategic goals, unit goals, linkage, strategic planning |
| 3 | Initiatives | `/strategy/initiatives` | `--initiatives-new` | initiatives |
| 4 | KPIs & Scorecard | `/strategy/kpis-strategic` | `--kpis-new` | all KPI views (annual plan, strategic, operational, struggling, no readings) |
| 5 | Updates & Readings | `/strategy/kpis-enter-readings` | `--readings-new` | enter readings, evidence |
| 6 | Risks & Actions | `/strategy/risks` | `--risks-new` | risks, corrective actions, improvement |
| 7 | Excellence (GEM) | `/strategy/excellence` | `--excellence-new` | excellence, maturity, compliance |
| 8 | Processes & Services | `/strategy/processes` | `--processes-new` | processes, services |
| 9 | Strategy Reviews | `/strategy/reviews` | `--reviews-new` | new page; calendar reviews |
| 10 | Reports | `/strategy/reports` | `--reports-new` | reports |

**Performance Evaluation is removed from Strategy.** HR already has Performance. People goals stay in Goals & Alignment (level "Individual"); their scores are done in HR Performance. Redirect `/strategy/evaluation` to the HR Performance page.

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Goals & Alignment**
- One tree with three levels: strategic, department, individual. Every goal has a parent ("serves").
- "Goals with no link" lists goals that serve nothing (shown as a red KPI).
- Alignment map view (tree).
- Pillar progress panel.

**Initiatives**
- Expected benefit and a benefit owner are required.
- "Benefit so far" keeps being measured after the work is done.
- "Create project" makes the project in the Projects department and links it.
- Chain: Strategy review → Finance → General Manager.

**KPIs & Scorecard**
- Each KPI has a source: **automatic from ERP data** (bookings, incidents, visitor survey, training hours) or entered by owner.
- Formula, frequency, higher-is-better, outcome or output.
- Year-end forecast (simple straight-line from the readings so far) and trend.
- "What-if": change one input (for example, online share) and see the effect on the year-end figure. Keep it simple; no AI.
- Balanced scorecard view.

**Updates & Readings**
- Automatic reminders: 7 days before, on the due day, and after 3 days late the owner's manager is told.
- Evidence is required for typed readings.
- Strategy team approves or returns each reading.

**Risks & Actions**
- Score = likelihood × impact (1–5 each). Heat map view.
- Every off-target KPI must have a corrective action with an owner and a due date. Show the ones that do not.
- Escalate to the General Manager.

**Excellence (GEM)**
- Self-assessment against the UAE Government Excellence Model's three pillars, with evidence files, gaps and improvement actions.
- **Use the official GEM 2.1 manual for criterion names and scoring.** The design uses short placeholder names; we have not checked the manual.

**Processes & Services**
- Owner, steps, target service time vs actual, yearly review.

**Strategy Reviews (new)**
- Quarterly, board, deep-dive and annual reviews.
- The pack (scorecard, initiatives, risks) is made automatically from live data 7 days before.
- Decisions and follow-up actions are recorded and tracked.

**Reports**
- Balanced scorecard, board pack, initiatives and benefits, alignment, excellence readiness, audit trail (who changed a target and when).

## Research behind the new features

| Product or standard | Features taken from it |
|---|---|
| Cascade | Alignment map, goals linked to initiatives and KPIs, update reminders to owners |
| ClearPoint Strategy | Balanced scorecard, board packs from the live plan, automatic data instead of chasing owners |
| UAE Government Excellence Model (GEM 2.1) | Three pillars (vision realisation, distinctive value, enablers), outcome measurement, benefits realisation |
| Oracle EPM, SAP Analytics Cloud | Forecast and what-if on targets |

## Phases (stop after each)

0. Read and plan. Write `docs/strategy-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - where each of the ~30 current views goes
   - database changes (additive only) and the localStorage data to move
   - API routes
   - KPI formulas, and which ERP tables feed each automatic KPI
   - questions
1. Data and API: goal parent links, benefits, KPI source and formula, readings with evidence and reminders, risk score, GEM evidence, reviews and decisions.
2. Routes, sidebar, redirects (including evaluation → HR) and the page shell.
3. Goals & Alignment, Initiatives, KPIs & Scorecard.
4. Updates & Readings, Risks & Actions, Excellence.
5. Processes & Services, Strategy Reviews, Reports, and the Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. New department goal without a parent → cannot be sent. With a parent → appears under it in the tree.
  2. An automatic KPI (visitors) updates when a booking is paid, with no typing.
  3. A typed reading is late → reminder on the day → manager told after 3 days → submitted with evidence → approved.
  4. KPI goes off target → shows in "Off-target KPIs with an action" until a corrective action is added.
  5. Initiative approved → "Create project" makes the project in Projects → benefit recorded after it closes.
  6. Review pack is made automatically 7 days before a quarterly review; a decision creates a follow-up action.
  7. Changing a KPI target shows in the audit trail with who and when.
  8. `/strategy/evaluation` opens HR Performance.
  9. Every chip's count equals the rows shown when it is clicked.
