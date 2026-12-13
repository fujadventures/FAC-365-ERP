# Organization (company level): rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP company-level pages look **exactly** like the approved design and work with real saved data.
What exists today (routes in `src/app/ClientApp.tsx`):
- `approvals-inbox` → `ApprovalInbox.tsx` with `/api/approvals/inbox`. **Keep its rule:** the inbox only lists and opens items; the decision is made in the module that owns the item, so there is never a second approve button that could disagree.
- `requests` → `Requests` (table `requests`).
- `budget-management` → `EnterpriseBudgetModule`.
- `kpi` → `KPIModule`, `reports` → `ReportsPanel`, `official-letters` → `OfficialLetters` (~2,100 lines).

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/01-Organization.html, then the sidebar. Built files: `design-mockups/prototype-v2/01-Organization--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/01-Organization/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/organization_more.py` |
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

## Pages: 7 old pages become 7 (2 new, 2 removed as duplicates)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/` | `01-Organization.html` (original, keep) | dashboard |
| 2 | My Approvals | `/approvals-inbox` | `--approvals-inbox-new` | approvals inbox |
| 3 | Out of Office & Delegation | `/delegations` | `--delegations-new` | new page |
| 4 | Service Catalogue | `/services-catalogue` | `--catalogue-new` | new page |
| 5 | Requests | `/requests` | `--requests-new` | requests |
| 6 | Budget Control | `/budget-management` | `--budget-management-new` | budget management |
| 7 | Department Status | `/department-status` | `--department-status-new` | department status + KPI dashboard |
| 8 | Reports | `/reports` | `--reports-new` | reports |

**Removed as duplicates:**
- **KPI Dashboard** → its numbers are in Department Status; KPI detail lives in Strategy › KPIs & Scorecard. Redirect `/kpi` to Department Status.
- **Official Letters** → Administration already has Incoming and Outgoing letters. Redirect `/official-letters` to Administration › Outgoing. Do not delete `OfficialLetters.tsx` until the Administration pages cover everything it does; list any gap in the report.

## New features the design adds (all must really work)

**My Approvals**
- Chips: waiting for me, delegated to me, escalated, waiting for others, approved.
- The drawer shows the whole chain, the attachments, and "Decide in" with a link that opens the item in its module.
- **Escalation:** no decision for 3 working days → the item moves to the next person in the chain and shows "Escalated".
- **Approve selected:** only for items of the same type under AED 5,000. Needs a checkbox column and an action bar that shows how many are selected; show a success message after. Large or mixed items must be opened one by one.
- Reassign (hand the item fully to someone else).

**Out of Office & Delegation (new)**
- Set dates, a delegate, what is covered and a money limit.
- Approved leave in HR sets it up automatically; a sudden absence can be set by HR and the delegate must accept it.
- Delegate vs reassign: with delegation the original person still sees the item.
- A delegate can never approve their own request. Items above the limit go to the next person in the chain.
- Alert when an approver is away with no delegate.
- Delegation report: who decided for whom.

**Service Catalogue (new)**
- One list of every service a department gives others: who can ask, approval steps, service level (working days), form fields, team that does it.
- Service level met % and rating per service.

**Requests**
- Every request is made from a catalogue service, so approval and due date come from the service.
- "Waiting for requester" pauses the clock.
- Late when past the service level. Rating after "Done".

**Budget Control**
- Available = budget − committed (open LPOs) − spent. A purchase is checked against it before approval: warn at 90%, stop at 100% (then the General Manager must approve).
- Year-end forecast per department.
- Transfer rules: inside one department up to AED 20,000 → Finance Manager only; between departments or above AED 20,000 → Finance and General Manager. These amounts are samples; put them in settings.
- Budget history keeps every change (who, when, why).

**Department Status**
- One row per department: budget used, KPIs on target, approvals waiting, late requests, open risks.
- Status is worked out from the numbers, not typed: at risk when over budget or under half the KPIs on target; watch when budget is above 80% or requests are late.

**Reports**
- General Manager summary, budget vs actual, approval times (with escalations), service levels, delegations, headcount.

## Research behind the new features

| Product | Features taken from it |
|---|---|
| SAP Fiori My Inbox | Substitutes (planned and sudden), claim, mass approval only where allowed |
| Oracle Fusion worklist | Vacation rules, delegate vs reassign, escalation path, delegation report |
| ServiceNow Employee Center / Enterprise Service Management | One front door for services from all departments, catalogue, service levels |
| Microsoft Dynamics 365 Finance | Budget control (available funds check), transfer rules, budget register as audit trail |

## Design review notes (ui-ux-pro-max)

- Bulk approve needs a checkbox column + action bar + success message (the design shows only the button; add these).
- Status is shown as text in a coloured pill, never colour alone. Keep it that way.
- Every list needs an empty state with a short message and the next action.

## Phases (stop after each)

0. Read and plan. Write `docs/organization-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - how escalation and delegation fit `/api/approvals/inbox` and each module's approval rules
   - database changes (additive only): delegations, catalogue services, budget history
   - what `OfficialLetters.tsx` does that Administration does not yet
   - API routes, KPI formulas, questions
1. Data and API: delegations, escalation job, catalogue services, request service levels, budget check and transfer rules, budget history.
2. Routes, sidebar, redirects (`/kpi`, `/official-letters`) and the page shell.
3. My Approvals, Out of Office & Delegation.
4. Service Catalogue, Requests.
5. Budget Control, Department Status, Reports, and the Dashboard data.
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
  1. An LPO waits 3 working days → escalates to the next approver → shows "Escalated" in both inboxes.
  2. Manager's leave approved in HR → delegation starts on the first day → their items show "Delegated to me" for the delegate → delegate cannot approve their own request → an item over the limit goes up.
  3. Select 3 small items of the same type → approve together → success message; mixing types is refused.
  4. New request from a catalogue service → approval → assigned → "Waiting for requester" pauses the clock → done → rated; a late one shows red.
  5. LPO that would take a department past 100% → stopped and sent to the General Manager.
  6. Budget transfer between departments → Finance → General Manager → applied → shows in budget history.
  7. Department status changes by itself when its numbers change.
  8. `/kpi` and `/official-letters` open their new places.
  9. Every chip's count equals the rows shown when it is clicked.
