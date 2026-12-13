# Assets department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase run
the checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Assets department (`/assets`) look and work **exactly** like the approved
design. Real data must be saved on the server. Assets is self-contained: **no links to other
departments** (no Finance review, no budget link, no "Open in Finance", no Auditor step).

## Approved design: the source of truth

| What | Where |
|---|---|
| Self-contained files (copy the CSS, layout and text from these) | `design-mockups/assets-redesign/*.html` |
| Same pages with the sidebar (to see navigation) | http://localhost:3491/07-Assets-new.html |
| Specs the pages were built from (columns, KPIs, forms, flows, sample rows) | `design-mockups/prototype-v2/_build/specs_new/assets_more.py` |

The design is the Assets prototype's own inner-page template, the same one the Finance and
Administration `-new` pages use: `design-mockups/prototype-v2/assets/base.css` + `v2.css` + `v2.js`.
Match it pixel for pixel: header (icon tile, title, subtitle, Reporting period, Fiscal year,
Customize, Refresh, Excel, PDF), breadcrumb, 6 KPI tiles, optional note bar and panels,
table card (title, Table/Cards/Map switch, status chips with counts, search, filter
dropdowns, Filters, Export, extra buttons, primary button), rows with a › arrow, and the right
drawer (details, "More details", status flow, actions). Do not invent new visuals; if
something is unclear, open the HTML file and copy it.

## Pages: 16 old views become 11

| # | Page | Route | Design file | Replaces old views |
|---|---|---|---|---|
| 1 | Dashboard | `/assets` | `07-Assets.html` | dashboard |
| 2 | All Assets | `/assets/register` | `07-Assets--register.html` | assets, adventure, adv-equip, history |
| 3 | Requests & Check-out | `/assets/requests` | `07-Assets--requests.html` | requests |
| 4 | Faults & Work Orders | `/assets/work-orders` | `07-Assets--work-orders.html` | work-orders |
| 5 | Maintenance Plans | `/assets/maintenance` | `07-Assets--maintenance.html` | calendar |
| 6 | Inspections | `/assets/inspections` | `07-Assets--inspections.html` | inspections |
| 7 | Warranties & Contracts | `/assets/warranties` | `07-Assets--warranties.html` | warranties, vendors |
| 8 | Stock Count & Tags | `/assets/stock-count` | `07-Assets--stock-count.html` | tags |
| 9 | Disposal | `/assets/disposal` | `07-Assets--disposal.html` | (new view) |
| 10 | My Approvals | `/assets/approvals` | `07-Assets--approvals.html` | (new view) |
| 11 | Reports & Insights | `/assets/reports` | `07-Assets--reports.html` | advanced, my-budget |

Update `src/data/asset-navigation.ts` (`ASSET_VIEWS`, `assetViewHref`, `assetViewFromPath`) to these
11. Old URLs (`/assets/adventure`, `/assets/adv-equip`, `/assets/history`, `/assets/calendar`,
`/assets/vendors`, `/assets/tags`, `/assets/advanced`, `/assets/my-budget`) must redirect to the
page that replaced them. Keep `/assets/view/[assetId]`.

## Features each page must really do (not only show)

- **All Assets:** health score, criticality A/B/C, parent asset, custodian, use counter or meter
  (engine hours / km / uses), next service, retire-by date, last QR scan. Life-safety gear is
  **quarantined automatically** when it reaches its use limit, has a fall/impact, or misses its
  inspection; quarantined gear cannot be issued.
- **Requests & Check-out:** request → approve → ready → issue (QR scan + signature) → return
  (condition + photo). Booking clash check. Trip kits (issue a whole kit). Overdue returns.
  Returned damaged → work order made automatically.
- **Faults & Work Orders:** anyone reports a fault by scanning the QR (photo). Fault → work
  order. Priority, assignee, downtime, waiting-for-parts. Warranty checked first ("Covered —
  claim, do not pay"). Repeat-fault alert (same asset 3 times in 30 days).
- **Maintenance Plans:** triggers by days, engine hours, km or uses; warn-before; checklist;
  work orders made automatically when due.
- **Inspections:** phone checklist, photo on every item; a fail quarantines the asset and opens a
  work order.
- **Warranties & Contracts:** warranties, service contracts, claims (money saved), provider SLA
  score.
- **Stock Count & Tags:** count by site, missing / wrong place / no tag / tag damaged, print tags.
- **Disposal and My Approvals:** chain stays inside Assets (supervisor → Assets manager), photo
  proof required, life-safety first.
- **Reports:** MTBF, MTTR, availability, utilisation, care cost per asset, repair-or-replace list.

KPI tiles show insight (as in the design), computed from real data, not just status counts.

## Phases (stop after each)

1. **Data:** tables/columns for the fields above (follow the pattern in `src/lib/db.ts`
   `addColumnIfMissing`), API routes under `src/app/api/assets/`, table-access entries.
2. **Shell + navigation:** the 11 routes, redirects, sidebar labels and icons.
3. **Pages 2–4** (All Assets, Requests, Work Orders) exactly like the design.
4. **Pages 5–8** (Maintenance, Inspections, Warranties, Stock Count).
5. **Pages 9–11 + Dashboard** (Disposal, Approvals, Reports; dashboard as `07-Assets.html`).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, no emoji icons (inline SVG).
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API you have not used in this repo.
- Do not change `design-mockups/`. Do not commit.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Open each page at 1440px next to its design file: same header, KPIs, chips, table columns,
  drawer. Report any difference.
- No text under 12px, no horizontal scroll, no console errors.
- Search the Assets code for "Finance", "Auditor", "Open in Finance": none in the UI.
