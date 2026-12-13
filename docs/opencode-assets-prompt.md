# OpenCode prompts: Assets rebuild (paste one at a time)

Paste PROMPT 0 first. After OpenCode reports, paste the next one. Do not paste them all at once.

---

## PROMPT 0: read and plan (no code)

```
You will rebuild the real ERP Assets department so it looks EXACTLY like the approved design and every part works with real saved data. Today, only read and plan. Write no code.

READ FIRST:
1. docs/opencode-assets-brief.md (the full brief: 11 pages, features, rules).
2. Design files, the source of truth:
   - design-mockups/assets-redesign/*.html: one self-contained file per page, without sidebar.
   - design-mockups/prototype-v2/07-Assets-new.html and 07-Assets--<page>-new.html: same pages with the sidebar (open http://localhost:3491/07-Assets-new.html).
   - design-mockups/prototype-v2/_build/specs_new/assets_more.py: every page's columns, KPI tiles, chips, filters, buttons, form fields, status flow and drawer actions.
   - Template CSS/JS: design-mockups/prototype-v2/assets/base.css, v2.css, v2.js.
3. Current code:
   - src/components/modules/Assets.tsx (the current UI, one big file)
   - src/data/asset-navigation.ts (sidebar views and URLs)
   - src/app/api/assets/* (register, work-orders, warranties, tags, inspection-templates, unified)
   - src/lib/db.ts tables: assets, asset_requests, asset_inspections, asset_history, work_orders, asset_tags, asset_transactions, asset_transaction_steps, asset_audit_log, asset_notifications, inventory_transactions
   - src/lib/table-access.ts
4. The Finance and Administration "-new" pages that were already built in the real ERP from the same template. Reuse their shared components (page header, KPI tiles, table card with chips, drawer) instead of making new ones.
5. node_modules/next/dist/docs/ for any Next.js API you are not sure about (this Next.js version has breaking changes).

THEN WRITE docs/assets-gap-report.md with:
A. A table for each of the 11 pages: every KPI tile, column, chip, filter, button, form field, drawer action and panel in the design. For each: "exists and works", "exists but different" or "missing". Name the file, table and column it will use.
B. The database changes needed: new tables and new columns (additive only; never drop or rename).
C. The API routes needed (method, path, what it does, who can call it).
D. How each KPI number is calculated from real data (formula + tables).
E. Everything the design shows that the ERP cannot do yet, and how you will build it.
F. Any risk or question.

Stop after writing the report. Do not change any other file. Do not commit.
```

---

## PROMPT 1: data and API

```
Read docs/opencode-assets-brief.md and docs/assets-gap-report.md. Do Phase 1 only: data and API.

- Add the tables and columns from the gap report in src/lib/db.ts using the existing additive pattern (addColumnIfMissing / CREATE TABLE IF NOT EXISTS). Never drop, rename or clear existing data.
- Add the API routes under src/app/api/assets/ for every action the design shows: create, edit, change status (with a reason where the design asks), approve, reject, return, issue, quarantine, file a claim, record disposal, print tags, export Excel/PDF, and the KPI numbers.
- Server rules, so the data stays correct:
  - Life-safety gear is quarantined automatically when it reaches its use limit, has a fall/impact, or fails or misses an inspection. Quarantined gear cannot be issued; the API must refuse it.
  - Issue/return updates the asset's custodian, location, status and use counter, and writes asset_history.
  - Returned damaged or failed inspection: a work order is created automatically.
  - Maintenance plans by days, engine hours, km or uses: when due, a work order is created automatically.
  - Booking clash check: refuse two approved requests for the same asset on overlapping dates.
  - Before a repair work order is approved, check the warranty and return "covered".
  - The approval chain stays inside Assets (supervisor, then Assets manager). No Finance or Auditor step.
  - Every change writes asset_audit_log (who, when, old value, new value).
- Add the tables to src/lib/table-access.ts with the right roles.
- Add tests for each rule above.

Run: npx tsc --noEmit and npm test -- --run. Stop and report what you added and the test results. Do not commit.
```

---

## PROMPT 2: routes, sidebar, shared page shell

```
Do Phase 2 only.

- Change src/data/asset-navigation.ts to exactly these 11 pages, in this order:
  Dashboard (/assets), All Assets (/assets/register), Requests (/assets/requests), Work Orders (/assets/work-orders), Maintenance (/assets/maintenance), Inspections (/assets/inspections), Warranties (/assets/warranties), Stock Count (/assets/stock-count), Disposal (/assets/disposal), Approvals (/assets/approvals), Reports (/assets/reports).
  Use the same labels and icons as the sidebar in design-mockups/prototype-v2/07-Assets--register-new.html.
- Old URLs redirect: /assets/adventure, /assets/adv-equip, /assets/history -> /assets/register; /assets/calendar -> /assets/maintenance; /assets/vendors -> /assets/warranties; /assets/tags -> /assets/stock-count; /assets/advanced, /assets/my-budget -> /assets/reports. Keep /assets/view/[assetId].
- Split src/components/modules/Assets.tsx into one file per page under src/components/modules/assets/. Do not delete working logic; move it.
- Build the page shell exactly as in the design: header (icon tile, title, subtitle, Reporting period, Fiscal year, Customize, Refresh, Excel, PDF), breadcrumb, 6 KPI tiles, table card (title, view switch, status chips with counts, search, filter dropdowns, Filters, Export, extra buttons, primary button), rows with a › arrow, the right drawer. Reuse the components the Finance/Administration "-new" pages already use.

Run the checks. Open /assets/register at 1440px next to design-mockups/assets-redesign/07-Assets--register.html and list every visual difference. Stop and report. Do not commit.
```

---

## PROMPT 3, 4, 5: pages (one prompt per group)

Use this prompt three times, changing only the PAGES line:
- Prompt 3: All Assets, Requests, Work Orders
- Prompt 4: Maintenance, Inspections, Warranties, Stock Count
- Prompt 5: Disposal, Approvals, Reports, Dashboard

```
PAGES: All Assets, Requests, Work Orders

Build these pages so they look EXACTLY like their design file in design-mockups/assets-redesign/ (07-Assets--<page>.html; the dashboard is 07-Assets.html) and work with real data.

For every page:
- Copy the layout, order, text, KPI tiles, panels, note bar, chips, filters, buttons, columns and drawer from the HTML file. Do not redesign. If unsure, open the HTML and copy it.
- The design's sample rows are examples. Show real rows from the database. If the database is empty, show the same empty state the other "-new" pages use. Do not hard-code the sample data.
- Every KPI tile is calculated from real data (formulas in docs/assets-gap-report.md). Clicking a tile filters the table.
- Every button works: the form opens with the fields in the design and saves through the API; drawer actions change the status through the API and the row updates without a reload; chips and filters filter; search searches; Excel and PDF export the filtered rows.
- Show a clear message on success and on error. Disable buttons the user's role cannot use.
- No link to any other department.

Then, for each page: open it at 1440px next to its design file and list every difference; fix them all; do the main action end to end (for example: create a request, approve it, issue it, return it damaged and check the work order was created); run npx tsc --noEmit and npm test -- --run. Stop and report. Do not commit.
```

---

## PROMPT 6: final check

```
Final check of the whole Assets department.

1. For each of the 11 pages: screenshot at 1440px next to its design file. List any difference and fix it.
2. Run these flows end to end with real data and report each result:
   - Register an asset; print its QR tag.
   - Request a trip kit; approve; issue with scan; return one item damaged; the work order is created.
   - A harness reaches its use limit; it is quarantined; issuing it is refused.
   - A maintenance plan becomes due; a work order is created.
   - An inspection fails; the asset is quarantined and a work order opens.
   - A repair on an asset under warranty shows "covered".
   - Stock count: mark one item missing and one in the wrong place.
   - Request a disposal; the Assets manager approves; the asset leaves the register.
   - Every KPI tile matches a manual count from the database.
3. No text under 12px, no horizontal scroll, no console errors, no "Finance", "Auditor" or "Open in Finance" in the Assets UI.
4. npx tsc --noEmit and npm test -- --run pass.

Report the results. Do not commit.
```
