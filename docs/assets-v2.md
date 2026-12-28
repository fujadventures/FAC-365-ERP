# Assets V2 (built 2026-12-23)

The 10 inner pages of Assets in the approved design template. Live on 3404 since 2026-12-23 (backup `data/backups/pre-deploy-2026-12-23d`).

| Page | Address | What it does |
|---|---|---|
| All Assets | `/assets/register` | Register, draft, Excel import, issue, return, move, quarantine, repair, meter readings, QR tags, data cleanup, cards and map |
| Requests & Check-out | `/assets/requests` | Trip kits, clash check, approval, QR handover with signature, part returns, scan to return |
| Faults & Work Orders | `/assets/work-orders` | Fault reports, jobs, parts, downtime, warranty check, board |
| Maintenance Plans | `/assets/maintenance` | Plans by days, km, engine hours or uses; jobs made automatically; calendar |
| Inspections | `/assets/inspections` | Checklists with photo proof; a fail quarantines the asset and opens a job |
| Warranties & Contracts | `/assets/warranties` | Cover, claims, provider answers, renewals |
| Stock Count & Tags | `/assets/stock-count` | Count by site with the phone; found, wrong place, missing |
| Disposal | `/assets/disposal` | Request, Assets manager approval, record |
| My Approvals | `/assets/approvals` | One list for every Assets decision, out of office |
| Reports & Insights | `/assets/reports` | Six reports, run or by email |

## Outside the department
- `/assets/view/<tag>` is the page behind a QR code. Everybody can report a fault; Assets staff also issue, return and count.
- `/assets/report-fault` is in the sidebar of people without Assets.
- Finance > Fixed Assets shows the purchase cost held by the Assets team, read only.

## Rules
- Pages read `/api/assets/pages` and change records only through `/api/assets/command/<area>`. The older routes stay readable and refuse writes.
- Assets staff: the Assets departments, an employee whose job title says asset, or organization access.
- Nobody approves their own request, except the Super Admin.
- A request goes to the line manager first when the account has one. Until 2026-12-23 that manager was never read, so requests went straight to the Assets manager (fixed with Training, live since 2026-12-24).
- Life-safety gear in quarantine cannot be issued until an inspection passes.
- MTBF counts only assets that failed in the last year.
- The daily check runs inside the server. No PC task is registered.
- Data cleanup shows a preview, deletes nothing, keeps old values in the history, and only the Assets manager can save it. It has not been run on the live data.

## Alerts, custody and data score (live since 2026-12-23)
| Feature | Where | Rule |
|---|---|---|
| End dates | Warranties & Contracts | Registration and Insurance are new types. The team and the Assets manager are told 60, 30 and 7 days before an end and once after it. They never count as cover for a repair |
| Safety limit soon | All Assets, filter Check | Same steps for the last day of use and the 12-month check; 80% and 95% of the use limit |
| Late work orders | Work orders, filter Finish by | The Assets manager and the person of the job are told, again every week |
| Leavers | All Assets, Custody | Approved resignation or an inactive employee who still holds assets. HR cannot clear "Resignation Assets" until they are back |
| Custody | All Assets, Custody; `/assets/report-fault` | Each person says "I have it" or "Not with me". A new holder is asked again. Print a custody form |
| Data complete | Drawer, filter Missing, Clean data window | What is needed depends on the category. The imported condition "Good" does not count as checked |
| Fill details | Page behind the QR code (Assets staff) | Photo, condition, serial number, made-on date; an empty line changes nothing |
| Ready plans | Maintenance, New plan | Boat, vehicle, air conditioner, generator. The days are a first suggestion; "Not yet" checked with the maker's manual always pauses the plan, and starting it asks which manual was checked. The same plan for the same assets is refused |

- The register writes holders in Arabic. A name belongs to an employee only when HR wrote the Arabic name in the profile or the Assets team linked it in the Custody window. Nothing is guessed. On 2026-12-23 none of the 79 names was linked: until that is done nobody can confirm, and HR can still clear a leaver who holds assets under an unlinked name.
- What was already told is kept in one `asset_records` row (`kind = alerts`), so no alert repeats.
- Code: `src/lib/asset-alerts.ts`, `src/lib/asset-holders.ts`, `src/components/modules/assets/CustodyWindow.tsx`.
- Later, with a separate OK: draft asset from a received LPO, gear booking from Events.
- **Replacement plan** (a view of All assets, `src/lib/asset-replacement.ts`): what to buy again in the next five years. The earliest
  reason counts: use limit or last day of use, repairs over 60% of the price, health under 40, end of planned life. What is already due
  goes into the first year; from October the first year is the next one. The Assets team can write its own year and price for one line
  (`register` action `replacement`, fields `replaceYear`, `replacePrice`, kept in the asset's history); safety gear cannot go past its
  last day of use. The price is what was paid until a new one is written. "Excel for Finance" is a list: nothing is ordered and no budget changes.

## Vehicle log, spare parts, fault causes, damage records (live since 2026-12-23)
No new page: two windows on Faults & Work Orders, one on All Assets.

| Feature | Where | What it does |
|---|---|---|
| Vehicle log | All Assets > Vehicle log, and in the drawer of a vehicle | Trips with driver and km, fuel with litres per 100 km, fines, driving licence dates |
| Spare parts | Faults & Work Orders > Spare parts, "Use a part" on a job | Stock, average price, minimum to order, every movement |
| Fault causes | "Mark done" on a repair, filter Cause, report "Fault causes and repeats" | What was seen, why, how it was repaired |
| Damage records | Faults & Work Orders > Damage records | Who had it, cost, police and claim number, what the insurance paid, who pays |

- A trip is refused without a valid driving licence, for a vehicle that is broken, booked or already out. It never changes the holder. While it is open the vehicle cannot be issued or disposed of.
- A trip or a fuel stop also saves the km, so service plans by km work. Cancelling the line that set the last km puts the earlier one back.
- The driver of a fine comes from the trip at that time (UAE time). Without a trip the team chooses, or it stays "Not known".
- Final cost of a job = parts from stock + other costs. The AED 5,000 approval rule reads the total.
- Repairs finished before this, or without a cause, count as "Not known".
- A damage record is made by itself when something comes back damaged or lost, also from custody and from a trip. Only the Assets manager closes it, never for something they had themselves. The ERP charges nobody.
- A claim needs an Insurance record that covered the asset on the day it happened. Claims on a damage record do not count in Warranties & Contracts.
- New notices: driving licence (60, 30, 7 days, ended), part to order (once per delivery), vehicle not back, part arrived (to the person of the job that waits for it).
- Storage: `asset_records` kinds `vehicle-log`, `driver`, `part`, `part-move`, `damage`; no new table.
- Code: `src/lib/asset-care-rules.ts`, `asset-care.ts`, `asset-care-commands.ts` (`ASSET_AREAS`), `asset-command-kit.ts`; `VehicleWindow.tsx`, `PartsWindow.tsx`, `DamageWindow.tsx`, `careParts.tsx`.

## Removed
The two older Assets screens (31 files). They remain in git history.

## Also fixed
On a phone the sidebar left an empty column beside every ERP page. It is now a drawer.

## Open points
- The 5 test records in live were deleted on 2026-12-23 with the owner's OK, and asset 1454044 is back to Active at its old place (backup `data/backups/pre-cleanup-2026-12-23a`). Audit lines are kept.
- 608 look-alike rows are separate items, not duplicates. Never delete them.
- QR codes open `erp.fujairah.gov.ae`; that address must reach the ERP before tags are printed, or another address is typed in the print window.
- No login belongs to the Assets department; Asma works through the job title.
- Finance > Fixed Assets has buttons that do nothing yet; that belongs to the Finance rebuild.
