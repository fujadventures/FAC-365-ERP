# Assets department — design gap report

Date: 2026-12-13  
Scope: rebuild `/assets` (11 pages) exactly like the approved design, with real server data.  
Source of truth: `design-mockups/assets-redesign/*.html`, `design-mockups/prototype-v2/07-Assets-new.html` + `07-Assets--<page>-new.html`, `_build/specs_new/assets_more.py`.

Legend: **✅ works** · **🟡 exists but different** · **❌ missing**

Reference files:
- UI: `src/components/modules/Assets.tsx`
- Nav: `src/data/asset-navigation.ts`
- DB: `src/lib/db.ts`
- APIs: `src/app/api/assets/*`
- Access: `src/lib/table-access.ts`
- Reuse: `src/components/modules/administration/AdminConsole.tsx`, `src/components/modules/finance/finance-prototype.css` (`.fip`), `BudgetManagement.tsx`, `FinanceDashboard.tsx`, `src/components/ui/EnterpriseDashboard.tsx`, `DashboardPrimitives.tsx`, `DataTable.tsx`, `Modal.tsx`, `FAC360Buttons.tsx`, `FileUpload.tsx`, `QRCodeImage.tsx`.

---

## A. Page-by-page gaps

### 1. Dashboard — `07-Assets.html`

Current: `Assets.tsx` renders `ProtoDashboard module="assets"` (generated from the **old** `prototype/07-Assets.html`) when `USE_PROTO_DASHBOARD` is true, or the old `EnterpriseDashboard`. It is **not** `07-Assets-new.html`.

| Design element | Status | Where it will live |
|---|---|---|
| Header: icon, “Assets management”, subtitle, breadcrumb | ❌ | new page header; reuse `.fip` header classes |
| Location / Category / Fiscal year selects | ❌ | `assets.location`, `assets.cat`, fiscal year |
| Customize · Refresh | ❌ | UI state + reload |
| Excel · PDF | 🟡 | `FinanceReportScope`/`financeReport` exist but Finance-linked; replace with Assets report export |
| Register asset (primary) | 🟡 | `AssetForm` exists; move to design header |
| KPI: Total assets | ❌ | `COUNT(assets)` |
| KPI: In service | ❌ | `assets.status` mapped |
| KPI: Under maintenance | ❌ | `assets.status` / `work_orders` |
| KPI: In storage | ❌ | `assets.status` mapped |
| KPI: Utilisation | ❌ | derived (last use / 90 days) |
| KPI: Open work orders | ❌ | `work_orders.status` |
| Alert: “Generator failed inspection … Raise work order” | ❌ | `asset_inspections` Fail + `work_orders` |
| Needs my action: WO-881 · generator (Assign) | ❌ | `work_orders` + `asset_transactions` |
| Needs my action: Disposal · 6 radios (Approve) | ❌ | new `asset_disposals` |
| Needs my action: 12 warranties expire (Review) | ❌ | `warranties.endDate` |
| Needs my action: Harness H-044 (Review) | ❌ | `assets` life-safety / quarantine |
| Quick actions: Register, Schedule maintenance, Move, Record service, Dispose, Report | ❌ | links to pages + `AssetForm`/movement |
| Inventory by category (6 rows) | 🟡 | `assets.cat`; current dashboard has an “Assets by Category” bar list, not this card |
| Utilisation trend (6 months) | ❌ | new derived series |
| Maintenance schedule (5 rows) | ❌ | `work_orders` / `maintenance_plans` |
| Asset status (4 rows + %) | ❌ | `assets.status` |
| Recent asset activity (Date/Activity/Tag/Asset/Location/Status) | 🟡 | `asset_history` + `inventory_transactions`; current History page is a list, not this table |
| Upcoming deadlines (4 rows) | ❌ | `maintenance_plans.nextDue`, `warranties.endDate`, inspections |
| Safety gear readiness (Ready 96%, Quarantined 7, Being checked 10) | ❌ | new life-safety/quarantine fields |
| Footer “Sample figures…” | — | must not be rendered |

### 2. All Assets — `07-Assets--register.html`

Current: `Assets.tsx` `view === 'assets'` is an old dark-header table (QR, Asset #, Description, Category, Qty, Cost, NBV, Location, Purchased, Condition, Status). Not the design.

| Design element | Status | Where it will live |
|---|---|---|
| Header: icon/title/subtitle + Reporting period/Fiscal year/Customize/Refresh/Excel/PDF | ❌ | new header |
| KPI: Purchase value (AED 14.2M) | ❌ | `SUM(assets.purchaseCost)` |
| KPI: Average health (82 / 100) | ❌ | new `assets.healthScore` (formula) |
| KPI: Safety gear ready (96%) | ❌ | life-safety flag + quarantine |
| KPI: Fleet available (91%) | ❌ | `assets.cat` boats/vehicles + status |
| KPI: Not scanned in 90 days (46) | ❌ | `asset_history` / new `lastScannedAt` |
| KPI: Replace soon (23) | ❌ | health/repairs formula |
| Tabs/chips: All · In service · Issued · Under repair · Quarantined · In storage | 🟡 | `assets.status` exists with **different** values (`Active/Available/In Maintenance/On Loan/Retired/Lost`); map + add `Quarantined` |
| Filters: Category · Location · Custodian | 🟡 | `assets.cat`, `assets.location`, `assets.custodian` (custodian exists; not in current filter) |
| Search | ✅ | `assets` name/id/cat/dept/location (register API) |
| New: Register asset | 🟡 | `AssetForm` exists, fields differ |
| Extra: Print QR tags · Import | 🟡 / ❌ | QR print exists in old view; Import missing |
| Views: Table · Cards · Map | 🟡 / ❌ | Table exists; Cards/Map missing |
| Row › arrow | ❌ | add |
| Column Asset | ✅ | `assets.name` |
| Column Tag | ✅ | `assets.assetTag` |
| Column Category | ✅ | `assets.cat` |
| Column Location | ✅ | `assets.location` |
| Column Custodian | 🟡 | `assets.custodian` (exists, not shown/edited) |
| Column Health (progress) | ❌ | `assets.healthScore` |
| Column Use or meter (engine h/km/uses) | 🟡 | `assets.usageCount` only; need meter type/value + limit |
| Column Next service | 🟡 | `assets.nextMaint` (text, not engine h/km) |
| Column Status | 🟡 | `assets.status` (mapping) |
| Drawer details | 🟡 | current `AssetDetail`/modal; must rebuild to design |
| Drawer “More details”: Criticality, Parent asset, Purchase cost, Repairs so far, Retire by, Last scanned, Warranty | 🟡 / ❌ | `criticality` exists; `parentAssetId`, `retireBy`, `lastScannedAt`, `repairs` missing |
| Flow: Registered → In service → Issued → Returned | ❌ | new checkout workflow |
| Actions: Issue · Return · Quarantine · Send to repair | ❌ | new actions + statuses |
| Form: Asset name, Category, Criticality, Parent asset, Location, Custodian | 🟡 | current form has name/cat/subcat/dept/location/qty/unit/value/cost/date/supplier/warranty/status/condition/assigned/maint interval/last maint/desc/notes/files; add criticality/parent/custodian; category options differ |
| Form: Use limit, Retire by, Service every (days/hours/km/uses), Warranty until | ❌ | new columns |
| Form: Purchase date, Purchase cost, Serial number, Photo* | 🟡 | purchase date/cost exist; `serialNo` column exists but not in form; photo not required |

### 3. Requests & Check-out — `07-Assets--requests.html`

Current: `view === 'requests'`, localStorage-driven `AssetRequest[]` with statuses `REQ_SUB/PEND_DEPT/DEPT_REJ/PEND_FINAL/APPROVED/FINAL_REJ/ISSUED/RETURNED`; no server API for requests (the `asset_requests` table exists but is not used).

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (filters, Excel, PDF, Request equipment) | ❌ | new header |
| KPI: Waiting approval | 🟡 | `asset_requests.status` (current matrix exists, different) |
| KPI: Out now (items) | ❌ | issued requests + lines |
| KPI: Overdue returns | ❌ | `returnDate` / new `returnedAt` |
| KPI: Booking clashes | ❌ | new bookings/clash |
| KPI: Returned damaged | ❌ | new condition-on-return |
| KPI: Returned on time % | ❌ | new dates |
| Tabs/chips: All · Submitted · Approved · Issued · Overdue · Returned | 🟡 | statuses exist but different (9 codes) |
| Filters: Requested by · Trip or event | 🟡 | `empName`, `tripName` exist |
| New: Request equipment | 🟡 | `RequestForm` exists; fields differ |
| Extra: Scan to return | ❌ | new QR return |
| Column Request | ✅ | `asset_requests` / `purpose` + `assetType` |
| Column Reference | 🟡 | `id` exists; design uses AR-xxxx |
| Column Requested by | ✅ | `empName` |
| Column Trip or event | 🟡 | `tripName` |
| Column Needed | ✅ | `requiredDate` |
| Column Return by | ✅ | `returnDate` |
| Column Clash check | ❌ | new |
| Column Status | 🟡 | status mapping |
| Panels: Trip kits, Overdue returns | ❌ | new kits/overdue |
| Drawer: Items, Handover | ❌ | new checkout lines/signature |
| Flow: Submitted → Approved → Ready to collect → Issued → Returned (+Rejected) | 🟡 | map old statuses; add Ready/Overdue |
| Actions: Approve · Reject · Issue with QR scan · Return | 🟡 | approve/reject/issue/return exist but no QR/signature/condition |
| Form: Trip/event, Kit, Extra items, Needed from, Return by, People, Notes | 🟡 | tripName/requiredDate/returnDate exist; kit/items/people missing |
| Auto work order when returned damaged | ❌ | new |

### 4. Faults & Work Orders — `07-Assets--work-orders.html`

Current: `WorkOrdersView` (lines 2088–2133) is a **read-only** list of assets with `nextMaint`; it does not use the `work_orders` API. The API exists (`src/app/api/assets/work-orders/route.ts`) with fields type/priority/status/assigned/downtime/costs.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (filters, Excel, PDF, Raise work order, Report a fault) | ❌ | new header |
| KPI: New fault reports | ❌ | new fault rows / work_orders |
| KPI: Open work orders | 🟡 | `work_orders.status` |
| KPI: Time to fix (MTTR) | ❌ | `startedDate/completedDate` |
| KPI: Downtime this month | 🟡 | `work_orders.downtimeHours` |
| KPI: Waiting for parts | ❌ | new status |
| KPI: Repeat faults (3 in 30 days) | ❌ | derived |
| Tabs/chips: All · Fault reported · Open · Waiting for parts · In progress · Done | 🟡 | API statuses differ (Draft/Scheduled/Assigned/In Progress/On Hold/Completed/Cancelled) |
| Filters: Priority · Assigned to · Asset | 🟡 | columns exist |
| New: Raise work order | 🟡 | API exists, no UI |
| Extra: Report a fault | ❌ | new QR/photo flow |
| Views: Table · Board | 🟡 / ❌ | Table exists; Board missing |
| Column Job | 🟡 | `work_orders.title` |
| Column Work order | 🟡 | `woNo` |
| Column Asset | 🟡 | `assetName`/`assetId` |
| Column Priority | 🟡 | `priority` (design adds “Urgent · life-safety”) |
| Column Assigned to | ✅ | `assignedTo` |
| Column Downtime | 🟡 | `downtimeHours` (days vs hours) |
| Column Warranty (“Covered — claim, do not pay”) | ❌ | `warranties` + `warranty_claims` |
| Column Status | 🟡 | mapping |
| Panels: Repeat faults, Downtime by category | ❌ | derived |
| Drawer: Reported by (QR/photo), Cost | ❌ | new fields |
| Flow: Fault reported → Open → Assigned → In progress → Done → Closed | 🟡 | map API statuses |
| Actions: Accept fault · Assign · Waiting for parts · Mark done | 🟡 | API update exists, no UI |
| Form: Asset, Type, Priority, Assign to, Problem, Estimated cost, Photos | 🟡 | API fields exist; UI missing |

### 5. Maintenance Plans — `07-Assets--maintenance.html`

Current: only the generic `CalendarView` (`view === 'calendar'`). No plans, triggers, checklists, auto work orders. No `maintenance_plans` table or route.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions | ❌ | new page |
| KPI: Done on time % | ❌ | new plans + work orders |
| KPI: Due in 7 days | ❌ | `nextDue` |
| KPI: Overdue | ❌ | `nextDue` |
| KPI: Plans running | ❌ | `status` |
| KPI: Made automatically | ❌ | work_orders.source |
| KPI: Planned vs repair (62/38) | ❌ | `work_orders.type` |
| Tabs/chips: All · Due soon · Overdue · On track · Paused | ❌ | new |
| Filters: Applies to · Assigned to | ❌ | new |
| New: New plan; Extra: Calendar view | ❌ / 🟡 | `CalendarView` exists |
| Column Plan, Ref, Applies to, Trigger, Last done, Next due, Assigned to, Status | ❌ | new `maintenance_plans` |
| Panels: Due next 14 days, Plans by trigger | ❌ | derived |
| Drawer: Checklist, Warn before, Work orders made | ❌ | new |
| Flow: Planned → Due → Work order made → Done | ❌ | new |
| Actions: Make work order now · Pause · Edit plan | ❌ | new |
| Form: Plan name, Applies to, Trigger, Every, Warn before, Checklist, Assign to | ❌ | new |

### 6. Inspections — `07-Assets--inspections.html`

Current: `view === 'inspections'` renders an old table (Asset, Inspector, Date, Condition, Status, Next, Findings, Action) and `InspectionForm` (asset/date/inspector/condition/findings/next/status). `asset_inspections`, `inspection_templates`, `inspection_schedules` tables exist; `inspection-templates` API exists. No per-item checklist, photos, quarantine or auto work order.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (New: Start inspection; Extra: Checklist templates) | 🟡 / ❌ | templates API exists; header missing |
| KPI: Due this week | ❌ | `inspection_schedules.nextDueDate` |
| KPI: Passed first time % | ❌ | `asset_inspections` |
| KPI: Failed this month | ❌ | `asset_inspections.status` |
| KPI: Overdue | ❌ | schedules |
| KPI: Photo proof 100% | ❌ | new photos |
| KPI: Average time | ❌ | new |
| Tabs/chips: All · Scheduled · Overdue · Failed · Passed | 🟡 | table statuses Pass/Fail/Requires Repair; add Scheduled/Overdue |
| Filters: Checklist · Inspector | 🟡 / ❌ | inspector exists; checklist missing |
| Column Asset, Inspection, Checklist, Inspector, Date, Result, Next, Status | 🟡 | assetName, inspector, date, nextInspection, status; `inspection`/`checklist`/`result` missing |
| Panels: Checklist templates, Pass rate by checklist | ❌ | `inspection_templates` exists; panel missing |
| Drawer: Findings, Action taken, Photos | 🟡 / ❌ | findings/action exist; photos missing |
| Flow: Scheduled → In progress → Passed/Failed | ❌ | add |
| Actions: Pass · Fail and quarantine | ❌ | new |
| Form: Asset (QR), Checklist, Date, Inspector, Photos*, Findings | 🟡 / ❌ | existing form lacks checklist/photos |
| Fail → quarantine + work order | ❌ | new |

### 7. Warranties & Contracts — `07-Assets--warranties.html`

Current: `WarrantiesView` derives from `assets.warranty` (Asset #, Description, Category, Warranty Until, Status) with 4 mini KPIs. The `warranties`/`service_contracts` tables and `warranties` API exist but the UI does not use them. No claims, provider SLA, renew.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (New: Add warranty; Extra: File a claim) | ❌ | new |
| KPI: Under warranty | 🟡 | `warranties` / `assets.warrantyEnd` |
| KPI: Ending in 60 days | 🟡 | `warranties.endDate` (current 30-day logic) |
| KPI: Saved by claims | ❌ | new `warranty_claims` |
| KPI: Open claims | ❌ | new |
| KPI: Missed claims | ❌ | new |
| KPI: Contracts renewing | ❌ | `service_contracts.renewalDate` |
| Tabs/chips: All · Active · Ending soon · Expired | 🟡 | current active/expired/expiring/claims |
| Filters: Type · Provider | ❌ | `warrantyType`, `provider` |
| Column Asset/group, Provider, Ref, Type, Coverage, Ends, Claims, Status | 🟡 / ❌ | warranties fields exist; group/claims missing |
| Panels: Open claims, Provider SLA score | ❌ | new claims + provider score |
| Drawer: Provider SLA score, Starts | 🟡 / ❌ | dates exist; SLA missing |
| Flow: Added → Active → Ending soon → Renewed/ended | ❌ | add |
| Actions: Renew · File a claim · Let it end | ❌ | new |
| Form: Asset/group, Provider, Type, Starts, Ends, Coverage, Response time, Certificate | 🟡 | warranties fields; response/certificate missing |

### 8. Stock Count & Tags — `07-Assets--stock-count.html`

Current: `TagsView` lists tags derived from `assets.assetTag` (Tag, Assets Tagged, Categories). `asset_tags` table and `tags` API exist. No stock count sessions/lines.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (New: Start count; Extra: Print selected tags) | ❌ / 🟡 | print QR exists |
| KPI: Counted %, Missing, Wrong place, No tag, Tag damaged, Sites finished | ❌ | new stock count tables |
| Tabs/chips: All · Missing · Wrong place · No tag · Found | ❌ | new |
| Filters: Should be at · Counted by | ❌ | new |
| Column Asset, Tag, Should be at, Found at, Last seen, Counted by, Value, Status | ❌ | new lines + `assets` |
| Panels: Count progress by site, Counters today | ❌ | new |
| Drawer: Tag condition | ❌ | new |
| Flow: Not counted → Counted → Checked → Closed | ❌ | new |
| Actions: Found it · Move back · Write off · Print tag | ❌ | new |
| Form: Sites, Counters, Start, Finish by, Notes | ❌ | new |

### 9. Disposal — `07-Assets--disposal.html`

Current: none (`assets.disposalDate/Method/Proceeds` columns exist but no disposal request UI). `fixed-assets/disposal` is Finance, not Assets (and must not be linked per brief).

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (New: Request disposal) | ❌ | new |
| KPI: Waiting my approval, Disposed this year, Recovered by sale, Suggested to replace, Photo proof, Days to close | ❌ | new `asset_disposals` |
| Tabs/chips: All · Requested · Approved · Disposed · Rejected | ❌ | new |
| Filters: Reason · Method | ❌ | new |
| Column Asset, Tag, Reason, Method, Health, Requested by, Sale value, Status | 🟡 / ❌ | `assets` + new disposal fields |
| Drawer: Photo proof, Approval | ❌ | new |
| Flow: Requested → Assets manager → Approved → Disposed | ❌ | `asset_transactions` |
| Actions: Approve · Reject · Record disposal | ❌ | new |
| Form: Asset, Reason, Method, Sale value, Explanation, Photo proof* | ❌ | new |

### 10. My Approvals — `07-Assets--approvals.html`

Current: none. `asset_transactions`, `asset_transaction_steps`, `asset_audit_log`, `asset_notifications` tables exist but no API/UI.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (Extra: Out of office) | ❌ | new |
| KPI: Waiting on me, Life-safety, Repairs over AED 5,000, Transfers, Decided this week, Returned for more info | ❌ | `asset_transactions` |
| Tabs/chips: All · Waiting · Approved · Returned · Rejected | ❌ | `asset_transactions.status` |
| Filters: Type · From | ❌ | `type`, `createdBy` |
| Column Request, Ref, Type, From, Value, Waiting, Status | ❌ | `asset_transactions` |
| Drawer: Approval chain | ❌ | `asset_transaction_steps` |
| Flow: Requested → Supervisor → Assets manager → Approved | ❌ | existing tables |
| Actions: Approve · Return · Reject | ❌ | new API/UI |

### 11. Reports & Insights — `07-Assets--reports.html`

Current: `view === 'advanced'` (`AdvancedView`) and `view === 'my-budget'` (`EnterpriseBudgetModule`, Finance-linked). No MTBF/MTTR/availability/utilisation/care-cost/replace reports.

| Design element | Status | Where it will live |
|---|---|---|
| Header/actions (Extra: Schedule by email) | ❌ | new |
| KPI: MTBF, MTTR, Available, Utilisation, Care cost per asset, Replace not repair | ❌ | derived from work_orders/assets |
| Tabs/chips: All · Ready · Scheduled | ❌ | new report schedules |
| Filters: Schedule · Format | ❌ | new |
| Column Report, Shows, Owner, Last run, Schedule, Format, Status | ❌ | new `asset_report_schedules` |
| Panels: Care cost by category, Repair or replace, Utilisation by type | ❌ | derived |
| Flow/actions: Run now · Download · Schedule | ❌ | new |
| Finance links | 🟡 | remove `FinanceReportScope`/`EnterpriseBudgetModule` from Assets UI (brief: self-contained) |

---

## B. Database changes (additive only — never drop or rename)

### B1. `assets` — add columns
| Column | Type | Purpose |
|---|---|---|
| `parentAssetId` | TEXT | parent asset / kit |
| `healthScore` | INTEGER | 0–100 (computed, stored for sort/KPI) |
| `healthUpdatedAt` | TEXT | when health was recomputed |
| `useLimit` | INTEGER | maker’s use limit |
| `meterType` | TEXT | `uses` / `engine hours` / `km` |
| `meterValue` | REAL | current meter |
| `retireBy` | TEXT | retire-by date |
| `lastScannedAt` | TEXT | last QR scan |
| `isLifeSafety` | INTEGER | 1 = life-safety gear |
| `quarantineStatus` | TEXT | `ready` / `quarantined` / `checking` |
| `quarantineReason` | TEXT | why quarantined |
| `quarantinedAt` | TEXT | when |
| `quarantinedBy` | TEXT | who |
| `repairsCost` | REAL | repairs so far (or derive from work orders) |
| `replaceSuggested` | INTEGER | replace-not-repair flag |

Existing columns already cover: `assetTag`, `criticality`, `custodian`, `usageCount`, `nextMaint`, `lastMaint`, `safetyExpiry`, `serialNo`, `purchaseCost`, `warrantyEnd`, `disposalDate/Method/Proceeds`.

### B2. `asset_requests` — add columns (extend the existing table)
`signature TEXT`, `photos TEXT` (JSON), `conditionOut TEXT`, `conditionIn TEXT`, `issuedBy TEXT`, `issuedAt TEXT`, `returnedCondition TEXT`, `returnedAt TEXT`, `overdueDays INTEGER`, `clashStatus TEXT`, `clashNote TEXT`, `kitId TEXT`, `people INTEGER`, `items TEXT` (JSON), `workOrderId TEXT` (damage), `data TEXT` (whole record JSON, same pattern as letters).

### B3. New tables
| Table | Key columns | Purpose |
|---|---|---|
| `asset_kits` | id, name, description, status | trip kits |
| `asset_kit_items` | id, kitId, assetId, qty | kit contents |
| `asset_bookings` | id, assetId, requestId, fromDate, toDate, status | clash check |
| `asset_meter_readings` | id, assetId, type, value, date, by | engine h/km/uses history |
| `maintenance_plans` | id, name, appliesTo, triggerType, interval, warnBefore, checklistId, assignedTo, status, lastDone, nextDue | maintenance |
| `maintenance_plan_assets` | planId, assetId | plan scope |
| `warranty_claims` | id, warrantyId, assetId, workOrderId, amount, savedAmount, status, filedAt, decidedAt, notes | claims |
| `asset_stock_counts` | id, sites, counters, startDate, finishBy, status, notes | count session |
| `asset_stock_count_lines` | id, countId, assetId, foundAt, status, tagCondition, countedBy, countedAt, photos | count lines |
| `asset_disposals` | id, assetId, reason, method, saleValue, explanation, photos, status, requestedBy, approvedBy, approvedAt, disposedAt | disposal |
| `asset_report_schedules` | id, report, owner, schedule, format, lastRun, status | reports |
| `asset_providers` | id, name, slaScore, responseHours, firstTimeFix, notes | provider SLA |

Reuse existing `asset_transactions`, `asset_transaction_steps`, `asset_audit_log`, `asset_notifications` for approvals, audit and notifications.
Add indexes on `assetId`, `status`, `nextDue`, `assetTag`, `asset_bookings(assetId, fromDate, toDate)`.

---

## C. API routes

### Existing (verified)
| Method | Path | What it does | Who |
|---|---|---|---|
| GET/POST/DELETE | `/api/assets/register` | asset register: list, single save, bulk migrate, history/inspections/inventory includes; DELETE soft-retire | Assets/Asset Management/Maintenance/Finance/Accounting/Administration/org managers (`canAccessAssets`) |
| GET/POST | `/api/assets/unified` | unified operational+financial register read (and save) | same |
| GET/POST/PUT/DELETE | `/api/assets/work-orders` | work orders CRUD (API exists, UI unused) | same (`canAccessWorkOrders`) |
| GET/POST/PUT/DELETE | `/api/assets/warranties` | warranties + service contracts CRUD | same |
| GET/POST/PUT/DELETE | `/api/assets/tags` | asset tags/QR CRUD | same |
| GET/POST/PUT/DELETE | `/api/assets/inspection-templates` | checklist templates CRUD | same |

### Needed
| Method | Path | What it does | Who |
|---|---|---|---|
| GET/POST/PATCH | `/api/assets/requests` | list/create; approve, reject, ready, issue (QR+signature), return (condition+photo) | Assets staff; approvals by supervisor/manager |
| GET | `/api/assets/bookings` | clash check for asset/date range | Assets staff |
| GET/POST | `/api/assets/kits` | trip kits + items | Assets staff |
| GET/POST/PATCH | `/api/assets/maintenance` | plans; run due → create work order | Assets staff/managers |
| GET/POST/PATCH | `/api/assets/inspections` | start/complete inspection; pass/fail; photos; auto quarantine + WO | Assets staff |
| GET/POST/PATCH | `/api/assets/stock-count` | sessions + lines; found/move/write-off | Assets staff |
| GET/POST/PATCH | `/api/assets/disposal` | request/approve/reject/record disposal | Assets staff; manager approves |
| GET/POST/PATCH | `/api/assets/approvals` | list/decide `asset_transactions` (any type) | supervisor → Assets manager |
| GET/POST/PATCH | `/api/assets/claims` | warranty claims | Assets staff; manager approves |
| GET | `/api/assets/reports` | MTBF, MTTR, availability, utilisation, care cost, replace list | Assets/managers |
| POST | `/api/assets/reports/schedule` | save scheduled report | Assets manager |
| POST | `/api/assets/scan` | QR scan → lastScannedAt/history; issue/return | Assets staff |

If any new table is served through the generic `/api/data` bridge, add it to `BRIDGE_TABLES` and `table-access.ts` (department rule `Assets/Asset Management/Maintenance`). Prefer dedicated routes so Assets does not depend on Finance.

---

## D. KPI formulas from real data

| KPI | Formula | Tables |
|---|---|---|
| Total assets | `COUNT(assets)` where status not Retired/Disposed | assets |
| In service / In storage / Under repair / Quarantined / Issued | `COUNT` by mapped `status` | assets |
| Purchase value | `SUM(purchaseCost)` | assets |
| Average health | `AVG(healthScore)` (computed) | assets |
| Safety gear ready | life-safety assets with `quarantineStatus='ready'` / all life-safety | assets |
| Fleet available | boats/vehicles not Under repair/Quarantined / all boats+vehicles | assets.cat, status |
| Not scanned 90 days | `lastScannedAt < today-90` (or max `asset_history.date`) | assets, asset_history |
| Replace soon | `healthScore < 40 OR repairsCost > 0.6*purchaseCost` | assets |
| Waiting approval | `COUNT(asset_requests)` status Submitted/Pending | asset_requests |
| Out now | `SUM(qty)` issued requests | asset_requests |
| Overdue returns | issued where `returnDate < today` and not returned | asset_requests |
| Booking clashes | overlapping `asset_bookings` per asset/date | asset_bookings |
| Returned damaged | returns with condition damaged | asset_requests |
| Returned on time % | returned on/before returnDate / returned | asset_requests |
| New fault reports | work_orders created today with type Fault/Corrective | work_orders |
| Open work orders | status not Done/Closed | work_orders |
| Time to fix (MTTR) | `AVG(completedDate-startedDate)` | work_orders |
| Downtime | `SUM(downtimeHours)` (period) | work_orders |
| Waiting for parts | status = Waiting for parts | work_orders |
| Repeat faults | assets with ≥3 work orders in 30 days | work_orders |
| Done on time % | plans completed by `nextDue` / plans due | maintenance_plans |
| Due in 7 days / Overdue | `nextDue` window | maintenance_plans |
| Made automatically | work_orders with source=plan | work_orders + maintenance_plans |
| Planned vs repair | count by type | work_orders |
| Due this week / Overdue | `inspection_schedules.nextDueDate` | inspection_schedules |
| Passed first time % | Pass / completed inspections | asset_inspections |
| Failed this month | status Fail in month | asset_inspections |
| Photo proof % | inspections with photos / inspections | asset_inspections |
| Under warranty | active warranties | warranties |
| Ending in 60 days | endDate within 60 | warranties |
| Saved by claims | `SUM(savedAmount)` | warranty_claims |
| Open claims | status open | warranty_claims |
| Contracts renewing | renewalDate window | service_contracts |
| Counted % | counted lines / assets | asset_stock_count_lines |
| Missing / Wrong place / No tag / Damaged | line status | asset_stock_count_lines |
| Disposed this year | count + purchase value | asset_disposals, assets |
| Recovered by sale | `SUM(saleValue)` | asset_disposals |
| Waiting my approval | requested disposals | asset_disposals |
| Days to close | `AVG(disposedAt-requestedAt)` | asset_disposals |
| Approvals waiting | `asset_transactions` assigned to me | asset_transactions |
| MTBF | operating hours / failure count | work_orders, assets |
| Availability | uptime / (uptime+downtime) | work_orders |
| Utilisation | assets used ≥1/week / available | asset_history/meter |
| Care cost per asset | (repairs+parts+service)/assets | work_orders |
| Replace not repair | repairs > 60% purchase | assets, work_orders |
| Dashboard utilisation trend | monthly used/available | asset_history |
| Dashboard inventory by category | count by mapped category | assets.cat |

---

## E. What the ERP cannot do yet, and how to build it

1. **Health, meters, quarantine (All Assets).** Add the columns in B1; compute health from age, condition, repairs, downtime, inspection result and use limit; store `healthScore`. Add a `quarantine` action that sets `quarantineStatus/reason` and blocks issue. Add `asset_meter_readings`; update from issue/return/inspection/work order. Build the All Assets page with the design header, 6 KPIs, chips, filters, Table/Cards/Map, row drawer and form.
2. **Requests/check-out.** Build `asset_requests` server workflow (Submitted→Approved→Ready→Issued→Returned/Rejected). Add kits, bookings/clash, QR+signature handover, condition/photo on return, overdue, auto work order on damage. Migrate the current localStorage requests to the server once.
3. **Faults/Work Orders.** Use the existing `work_orders` API; add the design statuses (Fault reported/Waiting for parts/Done) via a mapping, not renames. Add fault reporting by QR+photo, warranty check on raise, repeat-fault detection, downtime/MTTR, board view.
4. **Maintenance plans.** New `maintenance_plans` + assets; triggers by days/hours/km/uses; warn-before; checklist; scheduler that creates work orders when due (cron/route).
5. **Inspections.** Use `inspection_templates`/`inspection_schedules`; add per-item checklist results + photos; fail → quarantine + auto work order; phone checklist UI.
6. **Warranties/claims/providers.** Use `warranties`/`service_contracts`; add `warranty_claims` and `asset_providers` (SLA); UI for renew/claim; “covered — claim, do not pay” check when raising work orders.
7. **Stock count.** New count sessions/lines; scan by site; missing/wrong place/no tag/damaged; print tags; progress panels.
8. **Disposal.** New `asset_disposals`; request/approve/reject/record with photo proof; use `asset_transactions`/steps for the supervisor→manager chain; life-safety first.
9. **Approvals.** Build `/api/assets/approvals` over the existing `asset_transactions`/steps/audit/notifications; a generic decision page for disposal/repair/transfer/request.
10. **Reports.** Add MTBF/MTTR/availability/utilisation/care-cost/replace formulas; report list + run/download/schedule; `asset_report_schedules`; email via existing `/api/email/send`.
11. **Dashboard.** Replace the old `ProtoDashboard module="assets"` (old prototype) with the new `07-Assets-new.html` design: header/controls, 6 KPIs, alert banner, needs-action, quick actions, inventory by category, utilisation trend, maintenance schedule, status split, recent activity, upcoming deadlines, safety readiness.
12. **Navigation.** Rewrite `src/data/asset-navigation.ts` to the 11 views; `assetViewHref`/`assetViewFromPath`; redirect old URLs (`/assets/adventure`, `adv-equip`, `history`, `calendar`, `vendors`, `tags`, `advanced`, `my-budget`) to the replacement pages; keep `/assets/view/[assetId]`.
13. **Remove Finance links** from Assets UI (`FinanceReportScope`, `financeReport` in All Assets, `EnterpriseBudgetModule` My Budget, “Open in Finance”/Auditor text) — Assets must be self-contained.
14. **Reuse shared components.** Generalize `AdminConsole` (header + KPI strip + tabs + table card with chips + drawer) into an Assets page shell, and reuse `finance-prototype.css` `.fip` header/KPI/table tokens and `finance-prototype.css`/`hr-prototype.css` patterns. Use `DataTable`/`StatusChip`, `EnterpriseDashboard`/`DashboardPrimitives` for dashboard panels. Do not build a parallel visual system.

---

## F. Risks and questions

1. **Health score formula** — the design shows a single number. Which inputs/weights? Proposed: age 20, condition 20, repair ratio 20, downtime 20, inspection 20; ask to confirm.
2. **Life-safety flag** — use `cat='Life-safety gear'`, `criticality='A'`, or a new `isLifeSafety`? Needs a decision.
3. **Meter/use source** — `usageCount` is a single counter; engine hours/km need `asset_meter_readings`. Confirm which asset types need which meter.
4. **Status mapping** — old statuses (`Active/Available/In Maintenance/On Loan/Retired/Lost`) vs design (`In service/Issued/In storage/Under repair/Quarantined`). Keep stored values and map in UI (do not rename), or migrate? Recommendation: map + add `Quarantined`, never rename.
5. **Requests** — currently localStorage with a 9-status chain; migrate to `asset_requests` and add the design stages. Confirm who approves (supervisor → Assets manager) and whether the old dept-head/final-manager chain should remain.
6. **Photos/signatures** — `FileUpload` stores data URLs; large photos in SQLite. Need size limits, server storage, and a signature pad. Confirm allowed size.
7. **Finance access** — brief says Assets is self-contained (no Finance UI links), but the existing APIs allow Finance/Accounting/Administration. Keep their read access or restrict to Assets? Confirm.
8. **Dashboard deltas** (“+112 vs last year”) have no historical source. FinanceDashboard already replaced such deltas with real captions. Confirm the same treatment for Assets.
9. **Work-order access conflict** — `work_orders` is in `DESTINATION_DATA_TABLES`, so the generic `/api/data` bridge restricts it to Destination. The Assets UI must use `/api/assets/work-orders` (which allows Assets). Keep this and do not move to the generic bridge.
10. **Approvals engine** — `asset_transactions`/steps/audit/notifications exist but are unused. Confirm they are the source for My Approvals/Disposal, and who the “supervisor” is per department.
11. **Scheduled reports/email** — `/api/email/send` exists; confirm it is allowed for Assets and what “Schedule by email” should send.
12. **Tests** — 4,358 tests currently pass. Replacing the 16 old views will break tests that assert old tables/buttons; plan to update them page by page (and keep the real workflows covered).
13. **Old URLs/redirects** — confirm 301/redirect behaviour and that `/assets/view/[assetId]` keeps working.
14. **Design assets** — the 11 `assets-redesign/*.html` files are self-contained and different from `prototype-v2`; the dashboard (`07-Assets.html`) is the new one, while the current ERP dashboard uses the **old** `prototype/07-Assets.html` generated module. Confirm we replace it.

---

## Summary

- The old views collapse into **11** pages (brief: 16 old views → 11).
- Data model already covers the register, inspections (basic), work orders, warranties/contracts, tags, history, inventory, transactions/steps/audit/notifications.
- Missing: health/meter/quarantine, checkout/kits/bookings, maintenance plans, stock counts, disposal requests, warranty claims/providers, report schedules, and the new dashboard.
- Recommended build: **data + APIs first**, then **shared Asset page shell**, then **pages 2–4**, **pages 5–8**, **pages 9–11 + dashboard**, matching the brief’s phases.
