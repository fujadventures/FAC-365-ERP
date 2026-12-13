# Finance inner pages — exact design (plan)

Date: 13 Dec 2026. Spec: `docs/opencode-finance-brief.md`. Designs: `erp design/03-Finance/` and
`design-mockups/prototype-v2/03-Finance--*-new.html`. Acceptance gate: `scripts/design-match.mjs`
must print 0 FAIL for each page (screenshots in `design-match/`).

Rule: the design file wins. Real records replace the sample rows; every other difference
must be closed. Records never change their stored status names — `stageOf` shows the design's
stage label on top.

## P0 — Requests to 0 FAIL (now)

- [x] `PageConfig.stageOf` + `PageV2`: drawer pill and stage strip use it, so the strip reads
      Manager · Finance review · GM approval · Approved · Done while `status` stays ERP-named.
- [x] `PageConfig.extraButtons[].preset`: a toolbar button can open the new form pre-filled
      ("Expense claim from phone").
- [x] `FinanceRequestsV2`: design columns (Ref, Request, Type, Amount, Budget check, Waiting on,
      Waiting, Status), design KPIs computed from real rows, "Requests by type · this month" +
      "Who approves" panels, Comments tab, design form (Type, What do you need, Budget line,
      Amount (AED), Supplier, Why, Quotation or receipt), tabs Manager→Returned.
- [x] Add `expense-claim` request type (additive, no rename).
- [x] `ProtoV2` page width: the app shell inset made every rebuilt page 82px narrower than its
      design; the page now fills the design's content box.
- [x] `node scripts/design-match.mjs "…03-Finance--requests.html" /finance/requests` → **0 FAIL**.
      `npx tsc --noEmit` clean, `npx vitest run` 4,406 passed.

Open question for the owner: the app shell (`body{padding:16px}`) sits 16px right of the design
file's shell, so the page is 16px narrower than the design. Removing that inset app-wide would
make it pixel-identical, but it moves every legacy page and the top bar, so it needs an explicit
yes.

## P1 — Sidebar to the design's 15 pages

Design order: Dashboard, My Approvals, Requests, Procurement & LPO, Payables, Suppliers,
Receivables, Banking & Cash, Budgets, Event Finance, General Ledger, VAT & Tax, Fixed Assets,
Reports & Statements, Settings. Old view ids and URLs keep working (aliases); no page deleted.

- [x] `My Approvals` added as a Finance view (`/finance/approvals`), first entry after the dashboard.
- [ ] Rewrite `FINANCE_VIEW_GROUPS` to the design's 15 entries and move the legacy screens behind
      their old URLs. Needs the Suppliers and Settings pages first, so the menu has no dead links.

## P1a — My Approvals (done)

- Real rows from the requests store and the procurement store; Approve / Return / Reject write to
  the store the row came from and keep the history.
- "Approve all without warnings" skips rows whose Check is over budget.
- Covering: no delegation store exists, so the tile reads 0 and the note says so; "Out of office"
  is shown disabled with the reason.
- Payment runs, journals and budget transfers are **not** in the inbox yet — those stores do not
  exist. Listed here so it is not mistaken for done.
- `node scripts/design-match.mjs "…03-Finance--approvals.html" /finance/approvals` → **0 FAIL**.

## P2 — Pages, brief order

My Approvals, Procurement & LPO, Payables, Suppliers, Receivables, Banking & Cash, Budgets,
Event Finance, General Ledger, VAT & Tax, Fixed Assets, Reports & Statements — one config each on
`PageV2`, real data, actions that write history, then 0 FAIL on design-match.

Status (design-match, dev server):

| Page | Route | Result |
|---|---|---|
| My Approvals | /finance/approvals | 0 FAIL |
| Requests | /finance/requests | 0 FAIL |
| Procurement & LPO | /finance/procurement | 0 FAIL |
| Budgets | /finance/budgets | 0 FAIL (1 SKIP on the check DB: needs a *Submitted* budget row) |
| Suppliers | /finance/suppliers | 0 FAIL |
| Payables | /finance/payables | 0 FAIL |
| Receivables, Banking & Cash, Event Finance, General Ledger, VAT & Tax, Fixed Assets, Reports & Statements, Settings, Dashboard | — | still the old screens |

## Checks per page

`npx tsc --noEmit` · `npx vitest run` · design-match 0 FAIL · screenshots at 1440px.
