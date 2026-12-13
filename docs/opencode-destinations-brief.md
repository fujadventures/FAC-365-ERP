# Destinations department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Destinations department (`/destination`) look **exactly** like the approved
design and work with real saved data.

Keep and reuse what already exists:
- the `destinations`, `destination_*` tables (zones, facilities, assets, work_orders, budgets, costs,
  invoices, rangers, assignments, documents, approvals, audit_log, notifications, settings)
- `/api/destination`
- the views in `src/components/modules/destination/`

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/11-Destinations.html, then the sidebar. The built files are `design-mockups/prototype-v2/11-Destinations--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/11-Destinations/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer | `design-mockups/prototype-v2/_build/specs_new/destinations_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

The layout is the same template as the Finance, Administration, Assets and Events "-new" pages. From top to bottom:
1. Header: icon tile, title, subtitle, Reporting period, Fiscal year, Customize, Refresh, Excel, PDF.
2. Breadcrumb.
3. 6 KPI tiles.
4. Note bar and panels.
5. Table card: chips, search, filters, buttons.
6. Rows with a › arrow.
7. Right drawer.

Copy it; do not invent new visuals. Reuse the shared components already built for those pages.

## Pages: 16 old pages become 10 (+ Settings)

| # | Page | Route | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/destination` | `11-Destinations.html` (original, keep) | dashboard |
| 2 | Sites & Access | `/destination/sites` | `--sites-new` | destinations, warnings, documents (documents live in the site drawer) |
| 3 | Rangers & Patrols | `/destination/rangers` | `--rangers-new` | rangers |
| 4 | Incidents | `/destination/incidents` | `--incidents-new` | incidents |
| 5 | Fines | `/destination/fines` | `--fines-new` | fines |
| 6 | Site Inspections | `/destination/inspections` | `--inspections-new` | inspections |
| 7 | Maintenance & Works | `/destination/maintenance` | `--maintenance-new` | maintenance, modifications, contractors, calendar (view switch) |
| 8 | Facilities & Stock | `/destination/facilities` | `--facilities-new` | site-assets, inventory |
| 9 | Budget & Costs | `/destination/budget` | `--budget-new` | my-budget, finance |
| 10 | My Approvals | `/destination/approvals` | `--approvals-new` | (new; uses `destination_approvals`), notifications |
| 11 | Reports & Visitors | `/destination/reports` | `--reports-new` | reports |
| — | Settings | `/destination/settings` | keep the current page | settings |

Old URLs redirect to the new page.

## New features the design adds (all must really work)

- **Live visitors against safe capacity** per site:
  - The gate count is entered or imported, and refreshed every 5 minutes.
  - Above 90%, the site goes to "Limited access" automatically and rangers get an alert.
- **Warnings and closures** (heat, flash flood, capacity, repair, wildlife) with dates and a visitor message.
  - **Flash flood rule:** wadi sites close automatically when the flood warning level is amber, and rangers get an alert to clear the pools. The warning level is entered by the manager for now; a weather feed comes later.
- **Rangers:**
  - Shift roster.
  - Patrol checkpoints scanned by QR/NFC on the phone; cover % against plan.
  - **Lone-worker check-in:** a ranger taps "I am OK" every 30 minutes. After 45 minutes without one, the supervisor and the nearest ranger get an alert.
  - First aid certificate expiry; overtime.
- **Incidents:**
  - Severity and response time (report → first response).
  - Photos and location.
  - Link to a fine.
  - Repeat-place alert (same spot 3+ times in 30 days).
- **Fines:**
  - At least one photo is required.
  - Supervisor confirmation within 48 hours.
  - Payment and appeal (decided within 14 days); repeat-offender flag.
  - **Amounts are configurable in Settings.** Do not hard-code amounts or present them as law.
- **Inspections:**
  - Phone checklist with photos.
  - A failed item opens a work order; "Fail and close site" closes the site.
  - Flood-readiness checklist.
- **Maintenance & Works:**
  - Repair, planned or improvement; contractor; cost; "closes the site" flag.
  - Contractor rating and contract end date; calendar and board views.
  - Created from an inspection, a ranger report or feedback.
- **Facilities & Stock:** facility condition and stock levels with a reorder level; low and out-of-stock alerts; "order supplies".
- **Budget:** committed, spent and forecast per line; cost per visitor.
- **Approvals:** fines to confirm, work, overtime, appeals and reopening a site. The chain is Supervisor → Destinations manager.

## Added after research (SMART, EarthRanger, timed-entry visitor systems)

These must also really work:
- **Observations on patrol:** wildlife seen, illegal camping, rubbish, broken fence. Logged on the phone with a photo and GPS.
- **Patrol plan suggestion:** places with repeated problems get extra patrols, based on the last 30 days.
- **Live map:** where rangers are now (last check-in point), shown on the Rangers page.
- **Alert rules:** who is told and how (SMS, WhatsApp, radio prompt, email summary), by incident type and severity. Configurable in Settings.
- **Timed entry booking:** online booked slots per site with places per slot.
  - Show **both** booked entries and the real gate count; they are not the same number.
- **Every limit for a site:** beach, car park, boats and toilets. The smallest limit is the real one. Show each limit with its own bar.

## Phases (stop after each)

0. Read and plan. Write `docs/destinations-gap-report.md`, the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only)
   - API routes
   - KPI formulas
   - what is missing and how to build it
   - questions
1. Data and API.
2. Routes, sidebar, redirects and the page shell.
3. Sites, Rangers, Incidents.
4. Fines, Inspections, Maintenance & Works.
5. Facilities & Stock, Budget, Approvals, Reports, Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before any Next.js API you have not used in this repo.
- Additive database changes only. Do not change `design-mockups/`. Do not commit.
- Design sample rows are examples only. Show real data, and show the standard empty state when there is none.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: list every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. Visitors pass 90% → the site goes to Limited access and rangers are alerted.
  2. Flood level amber → wadi sites close.
  3. A ranger misses a check-in for 45 minutes → alert.
  4. Incident → link a fine → the supervisor confirms → paid.
  5. A failed inspection item → work order; "Fail and close site" closes the site.
  6. Stock below the reorder level → alert → order.
  7. A work order that closes a site → the site reopens only after approval.
