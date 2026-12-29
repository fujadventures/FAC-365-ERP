# Finance inner pages: agreed list and working rules

Read this instead of the old chat. Decided with the owner on 29 Dec 2026. Built so far: Purchasing (29 Dec 2026, see `docs/finance-v2.md`). Next: Suppliers.

## Design first (owner, 29 Dec 2026)
The owner did not like the built Purchasing page: the request button was too low and the page was hard to understand. One design of all Finance pages was made: `docs/design-proposals/finance/finance-all-pages.html` (sources in `src/`, build with `node docs/design-proposals/finance/src/build.mjs`). **It waits for the owner's approval. Do not change ERP pages before that.** Main points: one big button at the top, the cards first and the table at the bottom as in Administration (owner, later the same day), one next step in each row, everything else in the side window.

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

---

# Owner's Finance audit, 29 Dec (pc-backup 989453f) — folded into this plan

Read with the audit file `C:\Users\Arshed\Downloads\finance-plan-additions-for-claude-code.md`.
Every item is placed under its page. Marks: **✅ agree, build as written** · **⚠️ agree, needs a
decision first** · **❓ question for the owner**. Items the owner left out stay out (disputes
and bad debts, rent and leases, salary and gratuity entries).

## 0. The 15 Dec branch `redesign/finance-inner-pages` (audit §1.1) — checked now

Tip `419bd69`. It is ~6,000 lines of Finance work that never reached this branch. I compared it
with this branch (`git diff HEAD origin/redesign/finance-inner-pages`). The two have diverged a
lot: the branch is **missing** most of the work done since (training, workspace, the new
Purchasing page, the new dashboards — that is why the raw diff shows 1324 files), and it **has**
Finance work we do not have.

**Bring over, do not write twice (server + tests apply cleanly):**

| Work | Files on the branch (not here) | Decision |
|---|---|---|
| Credit notes post + reverse VAT | `src/lib/credit-note-posting.ts`, `src/__tests__/CreditNotePosting.test.ts`, `api/ar/credit-notes/route.ts` | ✅ bring over (fills audit §7) |
| Budget transfers | `src/lib/budget-transfers.ts`, `src/__tests__/BudgetTransfers.test.ts`, `api/finance/budgets/transfers/route.ts` | ✅ bring over (fills audit §9) |
| E-invoice PINT AE file + status log | `src/lib/e-invoice.ts`, `api/ar/e-invoice/route.ts` | ✅ bring over, nothing is sent without the owner's yes (audit §11) |

**Rebuild against the current pages, do not merge the old screens:** the branch's screen files
(`FinanceDashboardV2`, `DeptBudgetV2`, `FinanceBankingV2`, `FinanceLedgerV2`,
`FinanceFixedAssetsV2`, supplier form, petty-cash menu) are older versions of screens I have
since replaced. About 19 of them conflict. Also the branch has `FinanceVATV2.tsx` **and**
`FinanceVatV2.tsx` (differ only by case → breaks on Windows); this tree has only
`FinanceVatV2.tsx`, so no collision here. **❓ Question:** shall I cherry-pick only the 3 server
+ test sets above now (before continuing Suppliers), or leave the whole branch and rebuild the
screens by hand as each page comes?

## 1. Before any page — server guards (audit §1). These come first: they are correctness and security, not looks.

| # | Item | Mark | Note |
|---|---|---|---|
| 1 | Every rule (second person, hold, limits) refused by the **API**, not only hidden in the screen. Admins and GM not exempt. | ✅ | Already the rule for Purchasing; extend to every page |
| 2 | `/api/data` must not go around Finance: no direct write of approved budgets, `purchasePostingVersion`, `createdBy`, `finance_activities`; no delete of purchase requests / issued LPOs / posted petty cash / active budgets; no customer-invoice/customer write by Marketing, Customer Experience or organisation staff. | ✅ | Close `api/data/route.ts` + `lib/table-access.ts` for Finance tables |
| 3 | Audit log: ~50 direct `db.run` writes skip it (incl. `postJournalEntry`); cut at 100,000 rows; errors hidden. Finance writes need before+after values, kept 5 years (UAE tax). | ✅ | Extend `lib/change-log.ts` |
| 4 | One approval-limit table by amount + role, used by requests, LPOs, bills, payment runs, journals, write-offs, credit notes, petty cash, budget transfers. Settings: Finance manager only, known keys only, logged; Cancel restores saved values, not clear-all. | ✅ | Also answers the open "approval limits" item above |
| 5 | PageV2 date format "1 Dec 2026" breaks sort in Finance lists + Excel/PDF; totals print 0 on Receivables/Banking/Event Finance; exports not logged; export gated by view-only? | ✅ | Fix `proto-v2/PageV2.tsx` |
| 6 | Attachments stored as base64 inside workflow records + copied to browser storage → store as files, Finance-only access. | ⚠️ | Part of the one attachment store (cross-department); decide scope here vs global |
| 7 | Repo is public: `lib/vat-workpapers.ts` default legal name + TRN; `src/data/office-assets.json` (1,359 assets) and `src/data/employees.ts` in source. | ⚠️ | Ask the owner before moving any data into the DB |
| 8 | VAT emirate bug: `lib/vat-codes.ts` line 2 says "Almarai" where it should say "Dubai". | ✅ | One-line fix, do immediately |

## 2. Dashboard (plan said "not changed" — the audit says fix) — audit §2

| # | Item | Mark |
|---|---|---|
| 1 | "Requests waiting" and "Needs your decision" read the **old** tables, not the records the Requests/Procurement pages save (`lib/dept-dash/finance.ts`). | ✅ |
| 2 | `FinanceDashboardV2` replaces on-screen text and shows a "Pending" pill that is not real. | ✅ |
| 3 | GM's home shows no revenue, profit or cash (`lib/home-dashboard.ts`). | ✅ |

## 3. Approvals — audit §3

| # | Item | Mark |
|---|---|---|
| 1 | Use `/api/approvals/inbox` + delegations; "Waiting on me" filtered by signed-in person; reason required on every Return/Reject. | ✅ |
| 2 | Approval reminders leave Finance out (`lib/approval-waiting.ts`) — include Finance (automation 1). | ✅ |
| 3 | Approve or return from a phone-width screen. | ✅ |
| 4 | Approval card: budget left, last 3 purchases from that supplier, quotes, warnings, the approver's limit. | ✅ |

## 4. Purchasing (already built — these are follow-ups) — audit §4

| # | Item | Mark |
|---|---|---|
| 1 | Request numbers from the server, never the browser; LPO number not settable by a browser save. | ✅ |
| 2 | Budget held at approval for the main request + LPO workflow, released on cancel/close (today held only for `purchase_requests`, petty cash, events). | ✅ |
| 3 | 3 quotes above a Settings amount, checked server-side before LPO approval; reason for the winner or single source. | ✅ |
| 4 | RFQ document; LPO amendment (today only cancel); supplier returns; price list with last price paid. | ✅ |
| 5 | LPO print in Arabic + English, both TRNs, VAT lines, terms, QR that `/verify` checks. | ✅ |
| 6 | Escape supplier and title text in the LPO email. | ✅ |
| 7 | Goods received for an asset category → create the asset draft in the **fixed-asset** register (today only Assets dept). | ✅ |

## 5. Suppliers (next page) — audit §5

| # | Item | Mark |
|---|---|---|
| 1 | New suppliers saved Active by the server though the screen shows onboarding stages. | ✅ |
| 2 | Bank change: write old+new values to audit, phone call-back, never pay/create bills for a Blocked supplier. | ✅ |
| 3 | Supplier form: email, phone, IBAN, terms, Arabic name, Edit; TRN 15 digits and unique server-side. | ✅ |
| 4 | Supplier credit/debit notes, supplier statement reconciliation, retention on contracts. | ✅ |

## 6. Bills and payments — audit §6

| # | Item | Mark |
|---|---|---|
| 1 | Bills may only debit expense accounts; workflow bills always post to 5100 → assets/prepayments/stock never reach the balance sheet. Fix posting account. | ✅ |
| 2 | Bill enterer ≠ approver; payment approver never stamped by itself. | ✅ |
| 3 | Due date from payment terms, not fixed 30 days. | ✅ |
| 4 | Payment run: test-mode bank file, note per supplier, blocked suppliers + held bank changes left out. | ✅ |
| 5 | Expense claims need the employee as a supplier; add receipt photo + allowance rules. | ✅ |
| 6 | Fraud watch: duplicate bills, purchases split under a limit, bank change then payment within 30 days, supplier IBAN = staff IBAN. | ✅ |

## 7. Income — audit §7

| # | Item | Mark |
|---|---|---|
| 1 | Income from Events (tickets/sponsors), Training (invoices/refunds), Destinations (fines) must reach Finance on the **server**, not only a view. | ✅ |
| 2 | Credit notes stay Draft (no approve/post/allocate/VAT) — the 15 Dec branch fixes it; bring it over. | ✅ |
| 3 | Write-off (server-only): approval + limit. | ✅ |
| 4 | Invoice list returns paid amount + balance; paid/cancelled never show Overdue. | ✅ |
| 5 | Tax invoice print Arabic + English, both TRNs; customer TRN checked. | ✅ |
| 6 | Customers with invoices, and cancelled posted invoices, not deletable. | ✅ |
| 7 | Customer deposits/advances as liability; recurring invoices; deferred revenue. | ⚠️ deferred revenue needs the CoA change (audit §10) |

## 8. Bank and cash — audit §8

| # | Item | Mark |
|---|---|---|
| 1 | Statement lines from the API; cash from the ledger (`cashPosition`). | ✅ |
| 2 | Reconciliation marks itself Reconciled when all lines match; add a report signed by a second person. | ✅ |
| 3 | Bank charges/interest; transfers between bank accounts in the new page. | ✅ |
| 4 | Statement import: CSV + JSON only; plan MT940/CAMT once the bank format is known. | ✅ |
| 5 | Petty cash month-end sign-off by a manager who is not the custodian; `submittedBy` from the session; manager cannot approve own petty cash/top-up. | ✅ |
| 6 | 13-week forecast panel (empty today): from bills due, invoices due, payroll, petty cash top-ups, budget releases, with a lowest allowed balance. | ✅ |

## 9. Budgets — audit §9

| # | Item | Mark |
|---|---|---|
| 1 | Budget lines by GL account (today by category), so budget-vs-actual uses the ledger. | ✅ |
| 2 | Each revision kept as a version; multi-year plans. | ✅ |
| 3 | Soft stop beside the hard stop. | ✅ |
| 4 | Kind and Owner from real fields; the approval chain shown as it really is; lines saved as lines; comments saved. | ✅ |
| 5 | Project budget: proposer cannot verify, verifier cannot release; fix the wrong-field compare. | ✅ |
| 6 | Event finance: spent + income from API fields; Department filter works. | ✅ |
| 7 | Admin Budget page writes Finance requests/plans with fixed CC-ADM and says GM approves everything while the server also lets Finance managers approve. | ⚠️ align the rule with the owner |

## 10. Accounting — audit §10

| # | Item | Mark |
|---|---|---|
| 1 | Period-lock check inside `postJournalEntry`, not only in each route. | ✅ |
| 2 | Depreciation + disposal write journals directly, skip account/VAT-lock/numbering checks → route them through the central posting function, FAC-JV series, period-end date. | ✅ |
| 3 | Declining balance on book value, not cost. | ✅ |
| 4 | Asset disposal: any Assets/Maintenance user can post, accounts from the browser → Finance review + manager approval + server-chosen accounts. Financial asset reports Finance-only. | ✅ |
| 5 | Reopening a period must post a reversing entry, need a reason + second person (today one person closes and reopens). | ✅ |
| 6 | Department, cost centre, project on every journal line; cost centres archived, not deleted. | ✅ |
| 7 | Opening balances: dated, balanced opening journal, not an editable number per account. | ✅ |
| 8 | Chart of accounts: add deferred revenue, customer deposits, prepayments, grants, gratuity provision, payroll liabilities; accumulated depreciation typed properly. | ⚠️ review with the Finance team |
| 9 | FX: currency on journal lines + month-end revaluation; rate deletions logged. | ✅ |
| 10 | Sub-ledger reconciliation (supplier/customer/asset vs control accounts) at month end. | ✅ |
| 11 | Accruals that reverse on the 1st; journal templates; asset categories with default life + method; capital WIP. | ✅ |
| 12 | Inventory: account 1200 exists but nothing posts stock/consumables to it. | ⚠️ tie to Purchasing goods-received |
| 13 | Ledger: Open in editor + New journal open the chosen journal / new form; Second check + Reversed tabs fill from real data. | ✅ |
| 14 | Fixed assets page: read assetNo/purchaseCost/netBookValue; Run depreciation, Print QR, Add asset work. | ✅ |

## 11. Tax and reports — audit §11

| # | Item | Mark |
|---|---|---|
| 1 | VAT due date computed (28th day after period end), not typed; Prepare return + New filing work. | ✅ |
| 2 | Corporate tax tile says "Not tracked" and button does nothing — build it or hide it. | ✅ |
| 3 | E-invoicing: accredited service provider by 31 Mar 2027, go-live 1 Oct 2027 (confirm latest MoF dates). Reuse the 15 Dec PINT AE file; send nothing without the owner's yes. | ⚠️ confirm dates |
| 4 | Trial balance: add a date filter. | ✅ |
| 5 | Missing reports: ledger detail by account, supplier statements, budget-vs-actual, department + project P&L, last-year comparison. | ✅ |
| 6 | Every card and statement line opens the records behind it. | ✅ |
| 7 | Audit room: read-only auditor role (none in `lib/access-policy.ts`) + audit pack for a period in one download. | ✅ |
| 8 | Arabic on every Finance label + RTL + Hijri date beside Gregorian on printed docs (Arabic in only 4 Finance screens today). | ✅ |
| 9 | Remove screen text that is not true ("quotation rule checked", "48/96h reminders", "3-way" that is 2-way). | ✅ |

## 12. Not Finance, but affects Finance — audit §12

| # | Item | Mark |
|---|---|---|
| 1 | Sign-in 12h + 30-day renewal, no idle logout. | ⚠️ security, decide separately |
| 2 | Backup: 14 copies on the same disk, nothing off the PC. | ⚠️ decide separately |
| 3 | DB runs in one process, one file; a second instance corrupts it. | ✅ note, no code |
| 4 | ~100 functions live only on old `?legacy` screens — list each one + its new tab before removing any old screen. | ✅ |
| 5 | Update `docs/03-Finance-page-check.md` + page registry; `/finance/events` has no link. | ✅ |

## Tests to add as I go (audit final)

Bank-change hold + second person · blocked supplier never paid · approved budget cannot change
through `/api/data` · disposal needs Finance approval · preparer cannot post/approve/sign off
their own journal, bill, petty cash, close or payment run · approval limits by amount · period
lock on every posting (incl. depreciation + disposal) · audit entry for every Finance write ·
server numbering, no reuse · match tolerance · each automation creates drafts only.

## Order — ❓ two questions for the owner

1. **Branch first or Suppliers first?** The 3 server + test sets on the 15 Dec branch (credit
   notes, budget transfers, e-invoice) are already written. I suggest bringing them over
   **now**, then continuing Suppliers — so we do not write them twice. OK?
2. **Server guards first?** Audit §1 items 2, 3, 8 (the `/api/data` hole, the audit log, the VAT
   emirate bug) are small, isolated and stop real damage. I suggest doing those three
   **before Suppliers**, then folding the rest of §1 into each page as it is built. OK to
   change the order this way?
