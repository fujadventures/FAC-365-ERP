# Assets automation: 7 additions to the live Assets pages

**Goal:** the owner approved features 1, 2, 3, 5, 7, 8 and 11 on 2026-12-23. No new page; each one goes into an Assets page that exists.

**Global constraints:** exactly 6 KPIs per page stay as approved; only additive storage (`asset_records`, extra JSON fields on `assets` and `service_contracts`); reads through `/api/assets/pages`, changes through `/api/assets/command/<area>`; nothing is written to live by hand; no maker facts are invented.

| # | Feature | Where | How |
|---|---|---|---|
| 1 | Alerts 60, 30 and 7 days before an end | Warranties & Contracts | New types Registration and Insurance (service_contracts, `contractType`); they never count as repair cover. `asset-alerts.ts` tells the team once per stage and end date |
| 2 | Early safety warning | All Assets filter, daily job | Same stages for the last day of use and the 12-month check; 80% and 95% of the use limit |
| 3 | Late work orders | Work orders filter and KPI note, daily job | One digest to the Assets manager and to the person of the job; again every 7 days |
| 5 | Leaver list | All Assets > Custody | Leaver = resignation approved by the manager, or an inactive employee. Holder names are linked to employees by hand (`holder-link`), because the register writes them in Arabic. HR clearance reads the same helper and names the assets |
| 7 | Data complete | Filter, drawer, Clean data window, scan page | `completeness()` by category. Imported "Good" is not a check. `register: fill` changes only what was typed |
| 8 | Custody confirmation | Scan page (own assets), All Assets > Custody | `custody` area: confirm, deny (open to everyone, only for assets they hold), ask, handover, link |
| 11 | Starter plans | Maintenance > New plan | `STARTERS`: boat, vehicle, air conditioner, generator. "Not yet" checked with the maker's manual keeps the plan paused |

**Ledger of sent alerts:** one `asset_records` row (`kind = alerts`) keeps the keys, so nothing repeats after a notification is cleaned.

## Review focus
- A holder with the same name typed in Arabic and English.
- Confirming an asset that somebody else holds: refused.
- A renewal must arm the alerts again; the second run on one day sends nothing.
- Taking back an asset that is under repair must not put it back in service.
- An employee without a linked Arabic name cannot be cleared by HR by mistake.
