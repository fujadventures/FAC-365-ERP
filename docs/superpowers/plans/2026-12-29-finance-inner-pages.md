# Finance inner pages: agreed list and working rules

Read this instead of the old chat. Decided with the owner on 29 Dec 2026. Built so far: Purchasing (29 Dec 2026, see `docs/finance-v2.md`). Next: Suppliers.

## Design first (owner, 29 Dec 2026)
The owner did not like the built Purchasing page: the request button was too low and the page was hard to understand. One design of all Finance pages was made: `docs/design-proposals/finance/finance-all-pages.html` (sources in `src/`, build with `node docs/design-proposals/finance/src/build.mjs`). **It waits for the owner's approval. Do not change ERP pages before that.** Main points: one big button at the top, the list directly under the numbers, one next step in each row, everything else in the side window.

## Working with the owner
- Reply only in simple Malayalam, short. Honest: never say "saved" or "done" without checking.
- Do not deploy, do not touch port 3404, do not delete, stash, reset or merge. No PR unless asked.
- Push work to the session's feature branch. Push to `pc-backup-llgaxc` only after a clear yes, each time. The ERP Update window on the PC is answered by the owner only.
- Few tokens: no design pictures, no screenshots unless asked. Read only the needed part of a file. Check buttons with a script that prints text. Full test suite once at the end of each page. One page per chat.
- The owner gives the look by reference: same as the Administration department (`src/components/proto-v2/desk.tsx`, `deskCss.ts`, `src/components/modules/administration/desk/`). White cards, no blue fills, no black buttons, no empty space, same KPI cards and Excel/PDF buttons.
- Work order: Finance, one page at a time (Purchasing first), then the other departments.

## Sidebar: 10 entries, tabs inside each page
| Page | Tabs |
|---|---|
| Dashboard | Not changed |
| Approvals | Mine, Covering, Done, Calendar |
| Purchasing | Requests, Quotations, LPO, Goods received |
| Suppliers | List, Documents, Bank changes, Contracts, Guarantees, Rating |
| Bills & payments | Bills, Match, Payment run, Advances, Expense claims, Cards |
| Income | Invoices, Receipts, Customers, Reminders, Credit notes, Department income |
| Bank & cash | Accounts, Matching, Petty cash, Cheques, Forecast |
| Budgets | Departments, Events, Projects, Transfers, Income budget |
| Accounting | Journals, Accounts, Month & year-end, Fixed assets, Prepaid & accruals |
| Tax & reports | VAT, Corporate tax, E-invoicing, Statements, Official KPIs, Audit room, Risk check |

Settings: gear button. Left out by the owner: disputes and bad debts, rent & leases, salary and gratuity entries. The server's write-off action stays, without a button.

## Must be in the pages
- Approvals: approve in bulk without the items that have a warning; ask for more information; out of office.
- Purchasing: the three purchase routes shown together (Finance requests, procurement, department `purchase_requests`); assign to a person; compare quotations; signed LPO upload; LPO email; part deliveries; hold is not cancel.
- Suppliers: expired licence stops a new LPO; same TRN or IBAN flagged; bank change holds payments until a second person approves.
- Bills & payments: match with 2% tolerance; second person approves a payment; hold is not cancel.
- Income: split a receipt over invoices; reminders at 7, 21 and 45 days; customer statement; credit limit warning.
- Bank & cash: undo a match; count petty cash; cheque register with post-dated cheques, given and received (does not exist today).
- Budgets: freeze, history, return for revision; event advances with cash return; project allocate, release, return, verify, link LPO, close.
- Accounting: reverse, reopen a month with a reason, FX, cost centres, disposal approval, asset transfer, link to the yearly count in Assets; a manual journal is checked by a second person.
- Tax & reports: VAT by Emirate, evidenced adjustment, the 20 asset reports, scheduled reports.
- Voucher print for receipts, payments and journals. Every action of the old `?legacy` screens stays available.

## Automation to add
1. Approval waiting 2 days: remind, then tell the person above.
2. One purchase split to stay under a limit: warn.
3. Licence, contract or guarantee ending: tell before.
4. Bill PDF fills the form and is matched to the LPO (`/api/finance/extract-document` exists, unused).
5. Monthly bills as drafts; duplicate bill stopped.
6. Email to the supplier when paid.
7. Suggest the invoice for money received.
8. Year-end budget forecast.
9. Goods received without a bill: draft month-end entry.
10. Unusual payments listed; VAT date reminder.

The ERP never sends money or posts by itself: a person approves.

## Faults found (29 Dec 2026)
(The first three are solved for the Purchasing page; the old files are no longer used there.)
- `useFinanceWorkflow.setRows` hides server errors, so PageV2 says "Saved" when the server refused. It needs a save that returns `{ error }`.
- `FinanceRequestsV2`: new request is sent as `Submitted` with `budgetChoice`; the server refuses both. Start at `Assigned`; choose the budget at Finance review.
- `FinanceProcurementV2`: new LPO uses status `LPO approval`; hold and cancel use statuses that `/api/finance/workflow` does not know.
- `FinanceApprovalsV2`: approving a requisition sends `Approved`, which the server's steps do not have (read in code, not clicked).
- Empty `onSubmit` or `run`: Receivables, Banking, VAT, Fixed assets. Dead Schedule button and an invented "Scheduled" row in Reports.
- Limits in `finance_settings` are saved but not enforced.
- A Finance manager can post their own journal.

## Still to confirm with the owner
- Approval limits: AED 5,000 manager, 50,000 also Finance manager, above that also GM.
- E-invoicing scope of FAC; work Finance does in Excel or on paper.
