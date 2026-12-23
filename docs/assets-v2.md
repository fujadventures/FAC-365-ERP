# Assets V2 (built 2026-12-23)

The 10 inner pages of Assets in the approved design template. Not live until the owner says deploy.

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
- Life-safety gear in quarantine cannot be issued until an inspection passes.
- MTBF counts only assets that failed in the last year.
- The daily check runs inside the server. No PC task is registered.
- Data cleanup shows a preview, deletes nothing, keeps old values in the history, and only the Assets manager can save it. It has not been run on the live data.

## Removed
The two older Assets screens (31 files). They remain in git history.

## Also fixed
On a phone the sidebar left an empty column beside every ERP page. It is now a drawer.

## Open points
- Test records in live, waiting for the owner's decision: asset `AST-MXKYKWL8CXZR`; requests `AR-MXKYK6T4RPNZ`, `AR-MXKYKFPKLR9J`; work order `WO-MXKYKQ9RR5VC` (keeps real asset 1454044 "Under repair"); stock count `SC-MXKYQX8X10HZ`.
- 608 look-alike rows are separate items, not duplicates. Never delete them.
- QR codes open `erp.fujairah.gov.ae`; that address must reach the ERP before tags are printed, or another address is typed in the print window.
- No login belongs to the Assets department; Asma works through the job title.
- Finance > Fixed Assets has buttons that do nothing yet; that belongs to the Finance rebuild.
