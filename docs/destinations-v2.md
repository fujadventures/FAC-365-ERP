# Destinations department (V2)

Date: 2026-12-23 · Branch: pc-backup · Status: **live on 3404 since 2026-12-23** (backup `data/backups/pre-deploy-2026-12-23c`)

Designs: `docs/design/11-Destinations/`. All 11 inner pages run on `PageV2` (Settings has its own form layout).
Pages live in `src/components/modules/destination/*V2.tsx`; what they share is in `useDestination.tsx`.

| Page | Route | Changes go to `/api/destination/` |
|---|---|---|
| Sites | `/destination/sites` | `sites`, `warnings` |
| Rangers & Patrols | `/destination/rangers` | `rangers` |
| Incidents | `/destination/incidents` | `incidents`, `fines` |
| Fines & Penalties | `/destination/fines` | `fines` |
| Site Inspections | `/destination/inspections` | `inspections` |
| Maintenance & Works | `/destination/maintenance` | `maintenance` |
| Facilities & Stock | `/destination/facilities` | `facilities`, `sites` (water use) |
| Budget & Costs | `/destination/budget` | `budget` |
| My Approvals | `/destination/approvals` | each record's own register, `overtime` |
| Reports & Visitors | `/destination/reports` | `reports` |
| Settings | `/destination/settings` | `settings` |

`GET /api/destination/pages` loads one snapshot for every page. Older addresses still open: the map is
`DESTINATION_OLD_VIEWS` in `src/data/destination-navigation.ts`.

Rules: `src/lib/destination-rules.ts`. Handlers: `destination-commands.ts`. Access, storage and snapshot: `destination-server.ts`.
New tables (`destination_records`, `destination_files`) and columns are additive. Nothing was removed from the database.

## Rules

- Nobody decides a record they raised themselves, except the Super Admin.
- Any Destinations employee can limit or close a site at once. A closure never ends by its date: the Destinations manager reopens it.
- A site stays closed while work that closes it is unfinished.
- A fine needs a photo and a supervisor's confirmation (Settings can switch the confirmation off). Appeals are possible for 14 days, and
  whoever confirmed the fine cannot decide its appeal. Full ID numbers and phones reach supervisors only.
- Work, stock orders, overtime cost and small costs must fit their budget line. Safety work may start before its line has money.
- Contractor work and paid stock orders go to Finance as purchase requests; the paid invoice becomes the cost on the line.
- A budget change passes the Destinations manager, the Finance Manager and the Main Manager, inside what Finance gave the department.
- A ranger checks in every 30 minutes. After 45 minutes without a sign the supervisor and the nearest ranger get a bell alert.
- An inspection needs every check answered and a photo. Each finding opens a job in Maintenance.

## Known limits

- A missed check-in is noticed only when somebody has a Destinations page open. Nothing on the server watches the clock.
- Alerts are in the ERP bell. There is no SMS, WhatsApp or email service. Calls and emails open the user's own program.
- No live weather feed, camera scanning or GPS. Gate counts and checkpoint scans are typed or read by a USB scanner.
- The map places sites by their own coordinates. Google Maps opens in a new tab; the security policy blocks outside map tiles.
- The older `POST /api/destination` approval actions still work for old records and do not follow the new rules. No screen uses them now.
- The 19 older `*View.tsx` screens are still in the folder but nothing opens them.

## Before first use

- There is no Destinations manager or supervisor account. Until there is one, the Main Manager does every confirmation.
  The Main Manager then cannot decide an appeal against a fine they confirmed themselves; only the Super Admin can. A supervisor login solves this.
- Finance has no 2026 budget for the Destination department, so costs cannot be approved yet.
- All Destinations tables are empty. Start with Add site.

## Research used

Patrol systems (Mongabay on SMART, WildLabs, OK Alone), Oracle preventive maintenance, SAP preventive maintenance.

## Shared fixes

- The filter boxes above every V2 table are now as wide as their text, so the toolbar fits on one line on most pages. A page with many buttons (Rangers, Event registrations) still uses two.

## Checks (2026-12-23)

- `npx tsc --noEmit` clean. design-qa finish lint clean. New tests in `src/__tests__/DestinationApi.test.ts`. The full suite has the same 46 known failures as before and no new one.
- Production build passes (separate folder).
- Browser, copy database: all 11 pages and their Board, Calendar, Cards and Map views opened as Super Admin, and main pages as a Destinations
  employee, a ranger, the Main Manager and a Finance Manager. Another department cannot open them. No text under 12px, contrast fault or overflow.
- Real flows through the screens: site, gate count, closing and reopening, shift and checkpoint, incident, fine to appeal to payment, work to
  Finance to checked, stock order, inspection that closes a site, budget change.
- Paying an invoice in Finance, a missed check-in and overtime are covered by API tests, not by a browser run.

## The map of the sites (2026-12-28)

- Sites, view "Map": one drawing of the sites, rangers, open incidents, warnings and exploration teams that are out, with a side card for the chosen site. It reloads every minute.
- It is drawn from the saved coordinates and sends nothing outside. "Real map" opens Google Maps only when it is clicked. A site without coordinates is named under the map.
- A ranger is shown at the site of the running shift, not by live GPS. A warning shows its day, because no hour is saved.
- From Exploration only teams that are out are shared: name, place, next check-in and trail.
- Code: `src/lib/site-map.ts`, `src/components/modules/destination/SiteMap.tsx`.
