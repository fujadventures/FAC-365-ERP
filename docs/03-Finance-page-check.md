# 03-Finance — old view → new page mapping

Every old Finance view must remain reachable from a new page (no function lost).

| Old view / function | New approved page (route) | How it is reached now | Status |
|---|---|---|---|
| Dashboard (`dashboard`) | `/finance` (03-Finance.html) | Finance dashboard (still old UI; needs rebuild) | **Not rebuilt** |
| My Approvals (`approvals`) | `/finance/approvals` | My Approvals page (V2) | PASS (layout) |
| Requests / Financial Requests (`finreq`) | `/finance/requests` | Requests page (V2) | PASS (layout) |
| Procurement & LPO (`procurement`) | `/finance/procurement` | Procurement & LPO page (V2) | PASS (layout) |
| Payables (`payables`) | `/finance/payables` | Payables page (V2) | PASS (layout) |
| Suppliers (`suppliers`) | `/finance/suppliers` | Suppliers page (V2) | PASS (layout) |
| Budgets (`budget`) | `/finance/budgets` | Budgets page (V2) | PASS (layout) |
| Receivables (`receivables`) | `/finance/receivables` | Receivables page (old UI) | **Not rebuilt** |
| Banking & Cash (`banking`) | `/finance/banking` | Banking & Cash page (old UI) | **Not rebuilt** |
| Event Finance (`event-finance`) | `/finance/event-finance` | Event Finance page (old UI) | **Not rebuilt** |
| General Ledger / Accounting (`accounting`) | `/finance/ledger` | General Ledger V2 list; **Open in editor / Edit** opens legacy Accounting editor | **V2 built, gate not green** |
| VAT & Tax (`vat`) | `/finance/vat` | VAT & Tax page (old UI) | **Not rebuilt** |
| Fixed Assets (`fixedassets`) | `/finance/fixed-assets` | Fixed Assets page (old UI) | **Not rebuilt** |
| Reports & Statements (`statements`) | `/finance/reports` | Reports & Statements page (old UI) | **Not rebuilt** |
| Settings (`settings`) | `/finance/settings` | Settings page (V2) | **PASS (gate)** |
| **Receipts** (voucher) | `/finance/ledger` (General Ledger) | General Ledger → “New receipt” / Source filter / Open in editor (legacy Accounting entry screen) | Reachable; gate not green |
| **Payments** (voucher) | `/finance/ledger` | General Ledger → “New payment” / Open in editor (legacy Accounting entry screen) | Reachable; gate not green |
| **Purchase Invoice** (voucher) | `/finance/ledger` | General Ledger → “New purchase invoice” / Open in editor (legacy Accounting entry screen) | Reachable; gate not green |
| **Sales Invoice** (voucher) | `/finance/ledger` | General Ledger → Source/voucher rows / Open in editor (legacy Accounting entry screen) | Reachable; gate not green |
| **Journal** (voucher) | `/finance/ledger` | General Ledger → “New journal” / New entry / Open in editor (legacy Accounting entry screen) | Reachable; gate not green |
| **Contra** (voucher) | `/finance/ledger` | General Ledger → Source/voucher rows / Open in editor (legacy Accounting entry screen) | Reachable; gate not green |
| Credit/Debit notes | `/finance/ledger` (Accounting) | Legacy Accounting editor (reachable from ledger) | Reachable via legacy editor |
| Petty Cash (`pettycash`) | (no approved design page) | Old screen still in code; needs approved-style placement/link | **Needs placement** |
| Purchase Requests (`purchases`) | (merged into procurement flow) | Old screen still in code / procurement area | **Needs confirmed placement** |
| LPO docs/ledger (`lpos`, `lpo-mgmt`) | (merged into procurement) | Old screen still in code / procurement area | **Needs confirmed placement** |
| Project Budgets (`project-budgets`) | (no approved design page) | Old screen still in code | **Needs placement** |
| Finance Calendar (`calendar`) | (no approved design page) | Old screen still in code | **Needs placement** |
| Finance Activity (`activity`) | (no approved design page) | Old screen still in code | **Needs placement** |

Notes:
- "Reachable" means the existing function can still be opened/used; it does **not** mean gate-DONE.
- The gate is the authority; this table tracks reachability/parity work.
