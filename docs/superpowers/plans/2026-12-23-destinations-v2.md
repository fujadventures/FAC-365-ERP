# Destinations V2: 11 inner pages in the approved design

Goal: build the pages of `docs/design/11-Destinations/` on `PageV2`, the same way as Events. Dashboard stays.

## Decisions

| Topic | Decision |
|---|---|
| Storage | Existing tables, each with an added `data` column; new `destination_records` (kind) and `destination_files`. Additive only. All tables are empty on live, so the design's status names are used as they are. |
| Reads | `GET /api/destination/pages` (one snapshot, `?file=`) |
| Writes | `POST /api/destination/<area>`; `/api/data` becomes read-only for these tables. The old `/api/destination` route (summary, approve) stays as it is; no new page calls it. |
| Seats | Supervisor (Supervisor or Manager of Destination, Destination Admin, Rangers), Destinations manager (their Manager), Finance Manager, Main Manager. The Main Manager and Super Admin also hold the first two. |
| Own requests | Nobody decides their own record (Super Admin excepted). |
| Budget change | Destinations manager → Finance Manager → Main Manager → the line changes. Without an active Destinations manager account the chain starts at Finance, so one person is never asked twice. |
| Work | Requested → Approved → In progress ↔ Waiting materials → Completed → Checked. The cost is checked against the budget line. Contractor work can go to Finance for its LPO (`purchase_requests`, as Marketing does). |
| Closing a site | Any Destinations staff member, at once, for safety. Reopening by a non-manager waits for the Destinations manager. A site also needs no open closure warning and no unfinished work that closes it. |
| Inspections | Checklist answers give the score. "Raise actions" opens one work request per failed item. "Fail and close site" also closes the site. |
| Fines | A photo is required. Final only after a supervisor confirms (Settings switch). Appeal within 14 days. ID numbers reach non-supervisors masked. |
| Patrol | Shift check-in, "I am OK", checkpoint scans. No sign for 45 minutes = missed check-in, alerted once in the bell when any Destinations page loads. |
| Visitors | Gate counts in and out, typed. Entry bookings per time slot. The smallest limit is the safe capacity. |
| Alerts | The ERP bell (`sync_notifications`). No SMS, email or WhatsApp. |
| Map | Sites placed by their own coordinates, no outside map tiles (security policy). A link opens Google Maps. |

## Files

`src/lib/destination-rules.ts`, `destination-server.ts`, `destination-commands.ts`; `src/app/api/destination/pages/route.ts`, `[area]/route.ts`;
`src/data/destination-navigation.ts`; `src/components/modules/destination/useDestination.tsx` and 11 `*V2.tsx`; `Destination.tsx` host; `src/__tests__/DestinationApi.test.ts`.

Changed: `db.ts`, `access-policy.ts`, `table-access.ts`, `api/data/route.ts`, `constants.ts`, `types/index.ts`, `ClientApp.tsx`, `Sidebar.tsx`, `DeptHome.tsx`, `dept-dash/field.ts`, `department-kpis.ts`, `approvals/inbox/route.ts`.

## Old addresses

destinations, warnings, documents → sites · calendar → inspections · modifications, contractors → maintenance · assets, inventory → facilities · finance → budget · notifications → approvals

## Checks

tsc, vitest against the 46-name baseline, build in a separate folder, every page and action in the browser on a database copy (Destination employee, ranger, Main Manager, Finance Manager, Super Admin), screenshots beside the design, page registry, docs and memory.

## Changed while building

- A planned inspection has no result until it is finished, so it is never counted as passed.
- `destination_records` and `destination_files` are not in `BRIDGE_TABLES`; only the governed route reads them.
- A missed check-in is noticed only while somebody has a Destinations page open. The Rangers page says so.
- Finance reaches My Approvals only; the budget figures it needs are in the drawer.
- The older `POST /api/destination` approval actions stay (existing API) and are listed as a known limit.
- The 19 old `*View.tsx` screens stay in the folder, unused, until the owner agrees to delete them.
