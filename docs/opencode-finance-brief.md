# Finance department: inner pages rebuild brief (for OpenCode)

Read all of this before changing anything. Work in phases. Stop after each phase and
report what you changed, what you checked, and anything you were unsure about.

## Goal

Rebuild the Finance inner pages in the real ERP so they look and work like the
approved prototype, with real data. Today Finance has 19 views with overlapping jobs.
The approved design merges them into a Dashboard plus 12 inner pages. Every page shares
one layout, the same layout as the Administration rebuild
(`docs/opencode-administration-brief.md`). If the Administration shared layout already
exists in the code, REUSE it. Do not build a second one.

## Approved design (the target, open in a browser at http://localhost:3491)

Folder: `design-mockups/prototype-v2/`

| New page | Prototype file | Replaces these current ERP views (`data/finance-navigation.ts`) |
|---|---|---|
| Dashboard | `03-Finance.html` | dashboard (keep the current dashboard) |
| My Approvals | `03-Finance--approvals-new.html` | new: one inbox of everything waiting on me (requests, LPOs, invoices, payment runs, budget changes, journals) |
| Requests | `03-Finance--requests-new.html` | purchases, finreq, petty cash requests |
| Procurement & LPO | `03-Finance--procurement-new.html` | lpos, lpo-mgmt, procurement |
| Payables | `03-Finance--payables-new.html` | payables |
| Receivables | `03-Finance--receivables-new.html` | receivables |
| Banking & Cash | `03-Finance--banking-new.html` | banking, petty cash fund |
| Budgets | `03-Finance--budgets-new.html` | budget, project-budgets |
| Event Finance | `03-Finance--event-finance-new.html` | event-finance |
| General Ledger | `03-Finance--ledger-new.html` | accounting |
| VAT & Tax | `03-Finance--vat-new.html` | vat |
| Fixed Assets | `03-Finance--fixed-assets-new.html` | fixedassets |
| Reports & Statements | `03-Finance--reports-new.html` | statements |

Calendar and Activity Log are not pages any more: due dates show in each page and on
the dashboard, and every record has an Activity tab in its drawer. Keep the old
components in the code and reachable by URL until the owner says to remove them; only
take them out of the sidebar once the new page that replaces them works.

### Latest layout (approved 12 Dec 2026, second version; it replaces the glass layout and anything older in this brief)

The `-new` pages are now built from the prototype's own page template. They are NOT built from
`admin-redesign.css/js` any more. Ignore the `gx-` glass rules, the "show" dropdown, the
stage dropdown, the pinned Actions column and the bulk bar from the older version.

Source of truth (read the files in `design-mockups/prototype-v2/`):
- `assets/base.css` + `assets/v2.css`: all styles. Copy sizes, colours, radius and spacing exactly.
- `assets/v2.js`: behaviour (chips filter the rows, search, row click opens the drawer,
  drawer stage strip, drawer buttons change status + toast, New form modal with validation).
- `_build/build.py`: the HTML template (`build_page`, `kpi_row`, `cell`, `calendar`). It shows
  how every part is put together and how each column kind is drawn.
- `_build/specs_new/finance_more.py` (and `finance_new.py` for Payables): the per-page config (columns, statuses and colours, KPIs, chips,
  filters, buttons, flow, drawer actions, form fields, sample rows). Build ONE shared React layout
  and make each page a config like these specs. Do not copy-paste separate pages.

Top to bottom on every inner page:
1. Page header: icon tile, title, one-line purpose; Reporting period and Fiscal year selects;
   Customize, Refresh, Excel, PDF. The main button (for example "+ New letter") is in the top bar.
2. 6 compact KPI tiles (icon, label, number, short line, colour dot by tone ok / at / in / cr).
3. Page notes and panels where the spec has `top_html` (delegation note, SLA rule note, bars,
   list panels, report cards).
4. Table card: title + "Click a row to open it"; one row of chips with counts (All + each status);
   the page's filter selects; Filters, Export and the page's extra buttons; the main button.
5. Table: columns as in the spec; person cells with initials avatar; status as a coloured tag;
   a ">" arrow at the end of each row. Columns listed in `hide=[...]` are not shown in the table
   but appear in the drawer.
6. Row click opens the right drawer: title, status, stage strip (`flow`), "More details" (every
   field of the record, hidden columns included), and the action buttons (`acts`). An action
   changes the status for real and writes the activity log.
7. The calendar page uses the month grid + "Coming up" list (spec `kind='calendar'`).

Show real records only. The sample rows in the spec show the shape of the data, not real data.
Text at least 12px, contrast 4.5:1. Light mode only for now (dark mode later).

## Current ERP code

- `src/components/modules/Finance.tsx` (1,900 lines): module and view switch. Budgets,
  purchases, petty cash, calendar and activity are inline here.
- `src/data/finance-navigation.ts`: the 19 sidebar views.
- Separate components (reuse their data and server calls, replace their screens):
  `LPOSystem.tsx`, `LPOManagementSystem.tsx`, `FinanceRequestWorkflow.tsx`,
  `Accounting.tsx`, `VATCompliance.tsx`, `ReceivablesCenter.tsx`, `PayablesCenter.tsx`,
  `BankingCenter.tsx`, `FixedAssetsCenter.tsx`, `FinancialStatements.tsx`,
  `EventFinance.tsx`, `projects/ProjectFinanceQueue.tsx`.
- Server tables already exist for budgets, activities, LPOs, purchase requests,
  postings, petty cash, reconciliations, calendar, `finance_workflow_records` and the
  close checklist (`src/lib/db.ts` ~line 774-840 and ~2849).
- `src/lib/use-server-dataset.ts`: the hook that syncs a list with a server table.

## Phase 1: make sure every Finance list is saved on the server

Some lists are still kept only in the browser (localStorage), so other users never see
them. Known places:
- `FinanceRequestWorkflow.tsx` key `fin_wf_reqs_v2` (also read by
  `LPOManagementSystem.tsx` line ~219 and `Finance.tsx` line ~780).
- `LPOSystem.tsx` `WF_KEY` (line ~47).
- `Finance.tsx` legacy petty cash `fin_petty_v3` (line ~299).

For each: check whether it already reaches the server (for example through
`finance_workflow_records`). If not, move it onto `useServerDataset` with the matching
table, and upload what is already in the browser once, without losing or duplicating
records. Keep the existing status names. `finwf_dashboard` is only a view preference;
it can stay in the browser. Check `src/lib/table-access.ts` gives the right roles access.

Stop and report.

## Phase 2: Requests page end to end

Build the shared layout (or reuse the Administration one) and the Requests page with
real data: types Purchase / Payment / Petty cash / Expense claim / Asset, the budget
check bar, the approval chain, receipt photo, the drawer and its actions. Approval
chain: up to AED 5,000 line manager; up to AED 50,000 plus Finance Manager; above that
plus General Manager. An over-budget request cannot be approved until a budget
transfer is done.

Stop and report.

## Phase 3: the other pages

In this order: My Approvals, Procurement & LPO, Payables, Receivables, Banking & Cash,
Budgets, Event Finance, General Ledger, VAT & Tax, Fixed Assets, Reports & Statements.
Then update the sidebar to the new 13 entries (plus Settings).

Stop after every 3 pages and report.

## Features in the design (build only these)

1. Budget check on every request, with the approval chain by amount.
2. My Approvals inbox; bulk approve skips items that have a warning.
3. 3-way match (LPO, goods received, invoice) with 2% price tolerance; mismatches go to
   a "Match problems" list and block payment.
4. Invoice scan (OCR) fills the invoice; supplier TRN is checked for a valid format.
5. Payment run: choose due invoices, approve once, pay many.
6. Receivables reminders at 7, 21 and 45 days; customer statements; e-invoice column.
7. 13-week cash forecast and bank reconciliation checklist with auto-match.
8. Budget vs actual bars, budget transfer and freeze.
9. Event Finance close checklist before an event can be closed.
10. Month-end close checklist; recurring journals; nobody can approve their own journal.
11. VAT 201 boxes, Corporate Tax 9% above AED 375,000, e-invoicing readiness.
12. Scheduled reports.

If a feature needs data the ERP does not have (for example real OCR or a bank feed),
build the screen and the manual path, mark the automatic part "coming soon" in the
code, and list it in your report. Do not fake results.

## Money rules

- Never change posted ledger entries, payments or VAT figures to make a screen match.
  Screens read the existing data.
- Amounts are AED with 2 decimals in storage; show them as "AED 12,400".
- Every approve, reject, pay or post action writes an activity record (who, what, when).
- Keep existing permission checks. A user without Finance rights must not see
  amounts, approve or pay.

## Design rules

- Brand colours only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical
  #8E2A1F.
- Text at least 12px, contrast 4.5:1, SVG icons only (no emoji), keyboard focus visible,
  icon-only buttons have `aria-label`.
- Light mode only for now. Do not work on dark mode.
- CSS traps in the ERP: `#content [class*="card"]` overrides card styles; a global
  `button:not(.mng-item)` pill rule restyles buttons. Scope the new styles so neither
  applies. Hide the old ModuleHeader on rebuilt pages.

## Do not

- Do not commit. The owner reviews first.
- Do not change anything in `design-mockups/prototype/`.
- Do not delete user data, drop tables or reset the database.
- Do not remove the old Finance components in this work.

## Checks after every phase

1. `npx tsc --noEmit`: no new errors.
2. `npx vitest run`: all tests pass (about 4,349 today). Update a test only when the
   behaviour change is intended, and say which.
3. Open http://localhost:3405, sign in (the owner signs in, never type their password),
   open each rebuilt page at 1440px width and compare it with the prototype.
4. Two-user test: create a record as one user, see it as another user in a different
   browser.
5. Report: files changed, checks run with results, anything left undone.

## Added after enterprise ERP research (13 Dec 2026)

New page and changes. Design files: `03-Finance--suppliers-new.html`, `03-Finance--vat-new.html`; specs in `_build/specs_new/finance_more.py`.

**Suppliers (new page, `/finance/suppliers`)**
- One supplier list: trade licence, TRN, category, documents with expiry, bank details, e-invoicing (Peppol) ID, spend this year.
- **Bank change control:**
  - A change of bank details holds every payment to that supplier.
  - Someone calls the number already on file (not the number in the email).
  - A second person approves. Then payments start again.
  - The person who entered the change cannot approve it. Keep the full history of old and new bank details.
- Onboarding: documents checked, then bank verified, then active. Expired licence → blocked (no new LPOs or payments).
- Duplicate check: same TRN or same IBAN on two suppliers is flagged.
- Supplier portal invite: plan only; ask the owner before building.

**VAT & Tax: e-invoicing**
- UAE e-invoicing uses PINT AE over Peppol through an accredited service provider.
- Sources give: pilot from July 2026, large businesses from January 2027, government entities from October 2027. Check the dates with the Ministry of Finance before planning.
- Track which suppliers and customers are on Peppol; show each invoice's e-invoice status.

**Design review (ui-ux-pro-max)**
- Approve / reject bank change and Block need a confirmation dialog that says what will happen, then a short success message.

**Research**

| Product | Taken from it |
|---|---|
| Oracle Fusion (25C/25D) | Supplier bank account validation on registration and change; the approver sees the result |
| Microsoft Dynamics 365 (2023 wave 1) | Approval workflow for vendor bank changes |
| SAP (community practice) | Block payments to unconfirmed bank changes until a call-back |
| UAE e-invoicing sources (KPMG, ACCA, Sovos) | PINT AE, Peppol, accredited providers, phased dates |

**Extra checks for Phase 6**
1. Change a supplier's IBAN → payments held → a different user approves after the call-back → payments released. The same user cannot approve their own change.
2. Two suppliers with the same TRN are flagged.
3. A supplier with an expired trade licence cannot get a new LPO.
