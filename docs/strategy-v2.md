# Strategy department (V2)

Date: 2026-12-24 · Branch: pc-backup · Status: **live since 2026-12-24** (commit 32da121)

Designs: folder `13-Strategy` of the approved "erp design" folder. The nine inner pages run on `PageV2`; the dashboard stays.
Pages live in `src/components/modules/strategy/*V2.tsx`; what they share is in `useStrategy.tsx`.

| Page | Route | Changes go to `/api/strategy/` |
|---|---|---|
| Goals & Alignment | `/strategy/goals` | `goals` |
| Initiatives | `/strategy/initiatives` | `initiatives` |
| KPIs & Scorecard | `/strategy/kpis-strategic` | `scorecard` |
| Updates & Readings | `/strategy/kpis-enter-readings` | `updates` |
| Risks & Actions | `/strategy/risks` | `risks` |
| Excellence (GEM) | `/strategy/excellence` | `excellence` |
| Processes & Services | `/strategy/processes` | `processes` |
| Strategy Reviews | `/strategy/reviews` | `reviews` |
| Reports | `/strategy/reports` | `reports` |

`GET /api/strategy/pages` loads one snapshot for every page. Code: rules in `src/lib/strategy-rules.ts`, seats, access and snapshot in
`strategy-server.ts`, commands in `strategy-plan-commands.ts`, `strategy-kpi-commands.ts` and `strategy-office-commands.ts`, automatic
figures in `strategy-auto.ts`, the review pack in `strategy-pack.ts`, reports in `strategy-reports.ts`, the daily job in `strategy-jobs.ts`.
New tables and columns are additive. No table and no record was removed.

## Older addresses

The map is `STRATEGY_OLD_VIEWS` and `STRATEGY_MOVED` in `src/data/strategy-navigation.ts`.

| Old page | Opens now |
|---|---|
| strategic, unit-goals, linkage | Goals & Alignment |
| digital, innovation | Initiatives |
| kpis, kpis-annual-plan, kpis-operational, kpis-struggling, kpis-no-readings, kpis-catalogue | KPIs & Scorecard |
| evidence | Updates & Readings |
| corrective-actions, improvement | Risks & Actions |
| maturity, compliance | Excellence (GEM) |
| services, operations | Processes & Services |
| calendar | Strategy Reviews |
| templates | Reports |
| my-day, requests, my-budget | My Tasks & Daily Work, Requests, My Budget |
| evaluation | HR Performance; people without HR access go to My Job |
| organization | The Strategy dashboard |

## Rules

- A goal passes the Strategy review, then the General Manager. A department or individual goal needs a link to the strategy.
- An initiative passes the Strategy review, Finance when it has a budget, then the General Manager.
- Nobody approves what they sent. The two Strategy officers check each other's work.
- An approved plan or target stays in force while a change to it waits.
- A KPI is typed by its owner with a file as evidence, or fills itself from ERP records and is then never typed.
- A goal's progress comes from its KPIs, its initiatives and the goals under it. Nobody types it. It is achieved only at 100%.
- An initiative at 100% is completed; its benefit is still recorded afterwards.
- A KPI off target asks for a corrective action. A risk closes only when its actions are closed.
- A process is checked by its owner, then by the Strategy review, and reviewed once a year.
- A review pack is a frozen copy, made 7 days before the meeting. The chair or the General Manager approves the minutes.

## Automatic work

The daily job reminds the owner of a KPI reading 7 days before it is due, on the day and 3 days late; then the manager is told as well.
Initiative updates are due on the 5th of the next month. It also writes the automatic figures, makes the review packs and reminds about
late actions, risk reviews, yearly process reviews, assessments and scheduled reports.

Automatic KPIs: visitors, serious incidents, bookings, value of bookings, visitor satisfaction, training hours per employee, event attendance.

## Who sees what

- The Strategy office, the General Manager and administrators see everything.
- An owner in another department gets only the Strategy pages that hold something of theirs, under Tools & Services in the menu, and sees only those rows and files.
- Finance opens Initiatives when an initiative with a budget has passed or will pass Finance.
- These registers are read-only in `/api/data`; they change only through the routes above. The old target, reading and review actions of
  `POST /api/strategy/kpis` are closed, because they had no evidence check.

## Records typed in the old screens

The old screens kept their lists in one browser. When a Strategy officer opens the department there, what they typed moves to the ERP once and
stays readable in Reports. The built-in lists (department KPI framework, KPI evidence links) are two reports there. Nothing is deleted from the browser.

## Known limits

- The five excellence criterion names are our short labels. Check the official manual wording before an assessment.
- Destinations entries carry no payment, so the value of bookings comes from Marketing bookings only.
- "Waiting for your action" on Home counts general requests only. Strategy approvals show in the bell, on Approvals and on their own page.

## Before first use

- 207 of the 208 official KPIs have no target. Each needs a goal, a person as owner, a unit and a target; the job cards name a job title, not a person.
- Goals come first: KPIs, initiatives and risks all link to one that is in force.

## The strategy map (2026-12-28)

- Goals & alignment, view "Strategy map" between Tree and Table: strategic goals in force in four rows (Money, Visitors, How we work, People and systems), set by the pillar.
- "Change the arrows" is for the Strategy office. An arrow points only to a row above, changes no figure and needs no approval; each save writes one audit line.
- "Start here" names the lowest goal that is behind, then at risk. "Print one page" prints the map alone.
- Code: `src/lib/strategy-map.ts`, `src/components/modules/strategy/StrategyMap.tsx`, action `arrows` in `src/lib/strategy-plan-commands.ts`.
