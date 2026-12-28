# Department alerts

What the ERP tells the departments by itself. In the bell only, in English and Arabic; no email.
It only reminds. It never approves, posts, pays, closes, suspends or deletes anything.

Code: `src/lib/dept-alerts.ts` (what is found, who hears it, the words) and `src/lib/dept-alert-jobs.ts` (when),
started from `src/instrumentation.ts`. The days and shares are `ALERT_DAYS` and `ALERT_SHARES` at the top of the first file.

## Rules

- One line in the bell for each person and department, with everything new in it: late first, three by name, the others as a number. It opens the most urgent one. A person who may not open that page (an event manager from another department) lands on the own alerts.
- Each thing is told once for each stage (near, late). It is told again when its date is moved. What was told is kept in `workspace_records` (kind `dept-told`), so a restart repeats nothing.
- Near: the person who does it. Late: also the manager of the department. A department without a manager is heard by the General Manager.
- Late project tasks and meeting actions go to the lead or manager only. The person who does them already has them in My Tasks and the morning summary.
- Dates are looked at once each working day from 07:00. Tickets, new leave requests, visitors and the links between departments are looked at every ten minutes.
- A person can mute a department in the alert settings of My workspace.

## What is told

| Department | What | When | Who |
|---|---|---|---|
| Finance | Approved supplier bill to pay | 7 days before, and when late | Finance team |
| Finance | Customer has not paid (after receipts) | 1, 30 and 60 days late | Finance team |
| Finance | Approved purchase order not delivered, no invoice | After the delivery day | Finance team |
| IT | Ticket time (its SLA policy) | 75% used; and over it | Technician; and the IT manager when over or when nobody has it |
| IT | Ticket moved: assigned, started, needs an answer, resolved, cancelled | At once | The person who asked |
| HR | New leave request | Within ten minutes | HR manager |
| HR | Probation ends | 30, 14 and 7 days before | HR manager and the person's manager |
| Projects, IT projects | Late task | After its day | Project lead and manager |
| Projects, IT projects | Milestone | 7 days before, and when late | Owner and lead; the manager when late |
| Projects, IT projects | Approved costs | 90% of the budget, and above it | Project lead and manager |
| Administration | Reply day of an incoming letter | 2 days before, and when late | Person of the letter; the manager when late |
| Administration | Late meeting action | After its day | Administration manager |
| Events | Last day to ask for a permit (by the authority's own time) | 7 days before, and when late | Responsible person and event manager; the manager when late |
| Events | Event not ready: approval, budget, venue, permits, safety, team and tasks | 14, 7 and 3 days before | Event manager and Marketing manager |
| Destinations | Planned inspection not made | After its day | Inspector and supervisors |
| Destinations | Site without an inspection for 90 days | Once for each last inspection | Supervisors |
| Destinations | Visitors on site against the safe number | 85%, and full | Supervisors |
| Marketing | Content request | 2 days before, and when late | Person of the request; the manager when late |
| Marketing | Planned post not published | After its day | Owner and manager |
| Marketing | Campaign starts without approval | 3 days before | Marketing manager |
| Marketing | Live campaign ends | 7 days before | Owner |
| Marketing | New lead nobody called; lead without contact | After 2 days; after 14 days | Owner |

## Links between departments

What one department does and another must know. Looked at every ten minutes, told once. Nothing is moved, cancelled or closed: a person decides.
Code: `awayOnDuty`, `closedSites`, `leavers` and `openAccounts` in the same file; the days are `LINK_DAYS`.

| What happened | What is found | Who |
|---|---|---|
| HR approved a leave | A planned ranger shift on a day of that leave | Destinations supervisors |
| HR approved a leave | A member of a running or planned mission is away on its days | Mission leader and Exploration manager |
| Destinations closed a site | An event there in the next 30 days (its venue or a venue booking has the name of the site) | Event manager and Marketing manager |
| Destinations closed a site | A permit for that site that is open or valid; permits for "All sites" are left out | Permits team, to tell the holder |
| Destinations closed a site | A mission on its route in the next 30 days | Mission leader and Exploration manager |
| Destinations closed a site | A training there in the next 30 days | Trainer and Training manager |
| A manager approved a resignation | Each part HR has not cleared: accounts, assets, advances, documents | Manager of IT, Assets, Finance and HR; HR hears all open parts after 7 days |
| HR marked a person as gone | The ERP account is still open (each working morning) | IT manager |

A closure counts from its first day and holds until somebody reopens the site. A site and a venue are matched by the same name only.
A new ranger shift on a day of approved leave is refused, for later days too (`destination-commands.ts`).
Training already works this way for its trainers (`training-jobs.ts`), and a mission is not approved with a member on leave.

### Goods receipt (Finance, Purchase requests)

"Record what arrived" takes a whole or a part delivery: number, day, delivery note and a file. The order stays Ordered until everything arrived or somebody ticks "Nothing more will come".
Code: `goods-receipt.ts` (server), `finance-purchase-posting.ts` (rules for both sides), `ReceiptDialog.tsx`. Receipts are kept in the purchase record, files in `finance_files`.

- **Bill:** before everything arrived, bills can reach the value of the pieces that arrived, before VAT. Such a bill has the reference `FINANCE-PURCHASE:<id>#1`, `#2`…; the last one has the number alone. Posting a part bill moves only that part from reserved to spent.
- **The rest never comes:** if the last delivery already has its bill, the reserved money goes back to the budget and that bill becomes the last one. Otherwise the last bill is awaited, up to what arrived.
- **Assets to keep:** one draft for each piece in the Asset register, and a message to the Assets manager. Nothing is registered by itself.
- A department sees a purchase as Paid when the last bill and all part bills are paid (`paidPurchases`).

### Exit checklist (HR, Onboarding & Exit)

Everybody whose resignation the manager approved, with the four parts HR clears: documents, accounts, assets, last payment. A part is late after 7 days (`LEAVER_DAYS`). Code: `exitChecklist` in `hr-lifecycle.ts`.

Already told elsewhere: licences (IT), papers (HR), cash advances and event budgets (Finance), department budgets (Organization),
permits, notices, complaints and visits (Services), and approvals that wait too long.

Not yet: the 85 service levels of Services. The owner has not given the number of days.

### Month-end close and repeating journals (Finance, General ledger)

- Five checks: supplier and customer bills, depreciation, bank statements matched, VAT, journals. The month is due on the 5th of the next month.
- A Finance manager ticks each check and closes the month. The ERP never ticks, closes or posts by itself.
- A repeating journal makes one **draft** a month on its day (`src/lib/repeating-journals.ts`, table `finance_repeating_journals`). A person posts it.
- A draft that somebody removed is not made again. A month that was closed when its draft was due is skipped, also when it is reopened later.

### Ready for the day (Events, All events, drawer)

- Six parts, the same weight: approval, budget, venue, permits, safety, team and tasks (`src/lib/event-readiness.ts`). The bell and the drawer use this one calculation.

### Safety work without a certificate (Training, Compliance & skills, Departments)

- The next 14 days: rangers on a shift (first aid), the team of a mission (first aid for leaders, guides and medics; rope for those with a rope card), whoever asked for a vehicle (driving, only while Training has a published driving course). See `src/lib/training-safety.ts`.
- "Book" nominates that one person for the course; the usual approvals follow.
- Mandatory training by department counts people whose role needs at least one course. Under 80% is red.
