# Events department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Event Management section look **exactly** like the approved design and work with
real saved data. Keep what already works:
- the event approval chain (`src/lib/event-finance.ts`: Marketing Manager → Finance Manager →
  Main Manager, plus Finance Operations for cash advances)
- one LPO per purchase, then invoice, then settlement
- the milestone template (`src/lib/event-workflow.ts`)
- the access rules: event staff use Event Management; Marketing reaches it inside Marketing

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar (open in a browser) | http://localhost:3491/10-Events.html, then the sidebar. The built files are `design-mockups/prototype-v2/10-Events--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/10-Events/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer | `design-mockups/prototype-v2/_build/specs_new/events_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

The layout is the same template as the Finance, Administration and Assets "-new" pages. From top to bottom:
1. Header: icon tile, title, subtitle, Reporting period, Fiscal year, Customize, Refresh, Excel, PDF.
2. Breadcrumb.
3. 6 KPI tiles.
4. Note bar and panels.
5. Table card: title, view switch, status chips with counts, search, filter dropdowns, Filters, Export, extra buttons and the primary button.
6. Rows with a › arrow.
7. Right drawer: details, "More details", status flow and actions.

Do not invent new visuals. Reuse the shared components already built for those pages.

## Pages: 17 old pages become 11 (+ Settings)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/events` | `10-Events.html` (original, keep) | dashboard |
| 2 | All Events | `/events/all` | `10-Events--all-events-new.html` | all-events, calendar (view switch: Table / Calendar / Board) |
| 3 | Event Workspace | `/events/[id]` | `10-Events--workspace-new.html` | tasks, documents, planning, logistics, resources (one event: milestones, run sheet, tasks, documents, weather go/no-go) |
| 4 | Requests | `/events/requests` | `10-Events--requests-new.html` | proposals, requests |
| 5 | Registrations & Check-in | `/events/registrations` | `10-Events--registrations-new.html` | attendees |
| 6 | Venues & Bookings | `/events/venues` | `10-Events--venues-new.html` | venues |
| 7 | Vendors & Purchasing | `/events/vendors` | `10-Events--vendors-new.html` | vendors, procurement |
| 8 | Budget & Sponsors | `/events/budget` | `10-Events--budget-new.html` | budget, expenses, sponsorships |
| 9 | Safety, Permits & Risk | `/events/safety` | `10-Events--safety-new.html` | permits, risk, safety |
| 10 | My Approvals | `/events/approvals` | `10-Events--approvals-new.html` | approvals, notifications |
| 11 | Reports & Feedback | `/events/reports` | `10-Events--reports-new.html` | reports, feedback |
| — | Settings | `/events/settings` | keep the current page | settings |

The real ERP today has 6 sidebar sections plus an in-event workspace with groups
(`src/data/event-workspace-navigation.ts`). Keep that idea: pages 2, 4, 10, 11 and Settings are
sidebar sections. Pages 3, 5, 6, 7, 8 and 9 work for "all events" from the sidebar and also
filtered to one event inside the Event Workspace. Old URLs redirect to the new page.

## New features the design adds (all must really work)

- **Milestones with T-minus dates** from the event template. Late milestones turn amber or red.
- **Run sheet:** tasks with a time on the day, a dependency, and a blocked state (for example, waiting on an LPO). The run sheet can be printed.
- **Weather go/no-go:** a note on outdoor events with the decision time. The decision is saved.
- **Duplicate a past event** as a new draft (tasks, vendors, budget lines, milestones).
- **Requests from any department:** approving one creates the event with one click.
- **Registrations:**
  - QR ticket sent on registering, check-in by scanning.
  - Capacity limit.
  - Waitlist that moves up automatically when someone cancels (SMS/email, 24 hours to confirm).
  - Waiver required before check-in; medical notes; unpaid list; no-show rate.
- **Venue booking:** a double booking is refused, owner confirmation is tracked, cost per day.
- **Purchasing:**
  - 3-quote rule: warn when fewer than 3 quotes, and ask for a reason.
  - Quote comparison, then approval, then one LPO, then invoice, then settled (the existing flow).
  - Vendor rating after each event.
- **Budget:**
  - Budget against committed and spent per event.
  - Forecast at completion.
  - Sponsor and ticket income.
  - Cost per person.
  - Sponsor deliverables with due dates.
- **Safety:**
  - Permits with each authority's lead time; the "apply by" date is worked out backwards from the event date.
  - Risk register: likelihood × impact = score, with a control.
  - Incident log on the day.
  - **An event cannot go Live** until all permits are approved and every high risk has a control.
- **Approvals:** one list for event, budget, purchase/LPO and cash advance. Items that block an event within 7 days go to the top. Out of office with a delegate.
- **Feedback and reports:**
  - The survey goes out automatically the day after the event.
  - Satisfaction and "would come again".
  - The post-event report is filled in automatically from feedback, budget and registrations, and is due 7 days after the event.

## Added after research (Cvent, Momentus, Odoo Events)

These must also really work:
- **Badges:** "Print badges" from Registrations, using an A6 badge layout with name, ticket type and QR.
- **Function sheet (BEO):** one printable sheet per event for catering (meals, dietary needs), set-up, security and media. Fill it from the event's tasks and purchases, and send it to those teams.
- **Programme:** the sessions guests see (time, title). The Workspace has a Timeline view.
- **Ticket types:** price, places and sell-out per ticket type (early bird, family, adult, child, VIP invite-only).
- **Time slots:** entry slots with their own capacity, so the gate is not crowded. A slot closes when it is full.
- **Exhibitor booths:** a booth list with fee and paid / not paid (Heritage Night style events).
- **Team on duty:** who is where on the day, shown in the Workspace.

## Phases (stop after each)

0. Read and plan. Write `docs/events-gap-report.md`, the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only)
   - API routes
   - KPI formulas
   - what is missing and how to build it
   - questions
1. Data and API.
2. Routes, sidebar, redirects and the page shell.
3. All Events, Event Workspace, Requests.
4. Registrations, Venues, Vendors & Purchasing, Budget & Sponsors.
5. Safety, Approvals, Reports & Feedback, Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before any Next.js API you have not used in this repo.
- Additive database changes only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- Design sample rows are examples only. Show real data, and show the standard empty state when there is none.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. Proposal → approve → event created → approval chain → approved.
  2. Duplicate a past event.
  3. Register until full → waitlist → cancel one → the waitlist moves up.
  4. Check in by QR; check-in is refused without a waiver.
  5. A double venue booking is refused.
  6. Purchase with 2 quotes shows the warning; with 3 quotes → LPO → invoice → settled.
  7. The event cannot go Live while a permit is missing.
  8. The survey is sent the day after the event; the post-event report fills itself.
