# Finance department (inner pages)

Plan and list agreed with the owner: `docs/superpowers/plans/2026-12-29-finance-inner-pages.md`. One page at a time.

## Purchasing (2026-12-29, built and checked on a copy, not live yet)

One sidebar entry with four tabs. Page: `src/components/modules/finance/purchasing/Purchasing.tsx`.

| Tab | Address | What it shows |
|---|---|---|
| Requests | `/finance/requests` | All three ways of buying on one board and in one list |
| Quotations | `/finance/quotations` | Prices side by side, what still has to be collected |
| LPO | `/finance/lpos` | To make, not signed, not sent, cancelled |
| Goods received | `/finance/goods-received` | On the way, late, part deliveries |

- Older addresses (`procurement`, `purchases`, `purchase-requests`, `lpo-mgmt`) open the tab that replaced them. With `?legacy` each older screen still opens.
- The bill and payment steps of a purchase stay on the older screens and Payables until **Bills & payments** is built. The drawer button "Bill and payment" goes there.
- `FinanceRequestsV2.tsx` and `FinanceProcurementV2.tsx` are no longer used. They stay in the code until the owner says they can go.

### The three ways

| Way | Register | Steps |
|---|---|---|
| Finance request | `finance_workflow_records`, kind `requests` | Assigned, Finance review (budget chosen here), manager, LPO, goods, bill |
| Requisition | the same table, kind `procurement` | Draft, three quotations or a written reason, department manager, LPO, goods, bill |
| Department purchase | `purchase_requests` | Manager (department budget is reserved), order with or without an LPO, goods |

### Server

- `src/lib/purchasing-rules.ts`: the steps, the shared stages, quotation comparison, split hint. Used by the server and the page.
- `src/lib/purchasing-server.ts`: reads the three registers and the LPO documents as one list; `actionsFor` says what a person may do with a row. The page only shows those buttons.
- `/api/finance/purchasing`: every step passes through the route that owns the record (`/api/finance/workflow`, `/api/finance/purchase-requests`), so the rules about who may approve are in one place. A refusal always reaches the page.
- **Hold** is a field (`hold`), not a status: the stage stays and every step is refused until release. **Cancelled** is a final status for requests and requisitions before goods arrive. It cancels the LPO too, only for the Finance manager, and is refused while the LPO is linked to a project or an event.
- An LPO needs exactly one active supplier with that name in Suppliers. The LPO of a department purchase and of a request cannot cost more than was approved (a department purchase is approved without VAT, so 5% is added).
- Part deliveries are kept in `receipts` for all three ways.

### Open points

- A department purchase cannot be cancelled after the manager approved it, because its reserved budget would have to be released. The owner decides.
- The split warning works only after a manager limit is saved in Finance settings. The limits (5,000 / 50,000) are not confirmed and are not enforced.
- People outside Finance do not see this page (same as before). Their managers approve or reject on the Approvals page. The button there calls `/api/finance/purchasing`, and only the manager of that department (or Finance, or the management) sees the item.
- The ERP does not print an LPO paper to sign (the older screens did not either). Finance signs its own form and uploads it.
- A successful LPO email was never tested: the test server had no email settings and the test supplier had no address.
- The Arabic words of this page are not written yet.
