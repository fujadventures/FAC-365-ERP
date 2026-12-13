# FAC 360 ERP — Status Report

**Date:** 2026-11-17
**System:** `D:\Devloping\erp\next-erp` — production on `http://localhost:3404`
**Prepared from:** live server, live database, git history, and a full test run taken today. No figure below is carried over from an earlier report.

---

## 1. Status at a glance

| Check | Result | How it was verified |
|---|---|---|
| Production server | Running, HTTP 200, PID 21100 `next start -H 0.0.0.0 -p 3404` | `netstat` + `curl` |
| Does the live site match the code? | Yes — no source file is newer than the running build | `.next/BUILD_ID` (2026-11-15 19:05) vs `find src -newer` → 0 files |
| Type check | Clean, 0 errors | `npx tsc --noEmit` |
| Automated tests | 113 files / 4,201 tests, all passing, 214s | `npx vitest run --max-workers=2` |
| Database | Opens cleanly, 259 tables, 5.4 MB | read-only inspect of `data/erp.db` |
| Nightly backup | Ran 2026-11-16 23:30, result 0 (success), next run 2026-11-17 23:30 | `Get-ScheduledTaskInfo 'FAC ERP Nightly Backup'` |
| Anonymous API access | Refused | `/api/projects/finance` → 401, `/api/data?table=erp_users` → 401 |
| Dev server clash on 3404 | None right now — only one process listens | `netstat` |

Two things are healthy but need your decision, not mine: the uncommitted work in the tree (section 5) and the test rows still sitting in the live database (section 6).

---

## 2. What staff can actually do today

### Event Management (inside Marketing; its own door for event staff)
- Create an event → it enters the approval chain by itself; the chain shows the current stage, who is holding it, and the reason on any return or rejection.
- Approve / reject / return / withdraw / duplicate, with the Marketing Manager seat enforced on the server — the person who created the event is never offered "Approve".
- Request LPO from inside the event, with up to 5 attachments per request; Finance raises the LPO and attaches the signed copy (up to 3 documents); the vendor receives it by email.
- Upload a supplier invoice against a linked LPO, verified by a second officer; 15-digit TRN, VAT-inside-total and no-future-date rules enforced server-side.
- Cash advances with settlement deadlines, overdue tracking and unproved-cash reporting.
- AED 1,000 LPO threshold (configurable in Events → Settings) plus anti-splitting: several same-person, same-supplier requests inside 7 days that together cross the threshold are blocked with "Raise one LPO instead".
- One financial summary per event: committed, actual, payments made, budget utilisation, variance, outstanding liability, closure blockers — computed by a single service so no two screens disagree.
- 15 documented event reports on the existing export framework.
- Time-driven alerts: events past settlement date and budgets 90% consumed raise notifications and emails; the daily sweep also runs on the first Finance read, so no clock is needed.

### Finance
- Budget plans, LPOs, supplier invoices, AP/AR, petty cash, cash flow, cost centres, fixed assets, VAT compliance and financial statements are live with Finance-scoped server authentication.
- The project budget queue sits inside Finance's own menu (Financial Management → Project Budgets) — no second module to learn.
- Event Finance portfolio: queues for events awaiting review, awaiting allocation and awaiting closure.

### Projects
- Numbering (`PRJ-GEN-2026-001`), draft saving, and a four-gate approval engine: Department Manager → Finance → Strategic (conditional) → Final Authorised, with approve/reject/return/hold/cancel, reasons, current approver and history.
- The budget gate is real: every review decision consults the Finance budget, other projects' holdings, existing purchase commitments and posted costs. A passing check reserves nothing and approves nothing.
- Finance allocate → verify → release → return, with revision history and the Main Manager as the releasing authority.
- Financial closure lists its own blockers (open commitments, unposted LPOs, unpaid LPOs) and refuses while any remain.

### Other areas
HR (22 employee records, leave, attendance, payroll/WPS, recruitment, documents), Official Letters (incoming/outgoing/FAC with print, Arabic data and M365 email), Assets, IT help desk and devices, Destination, Training, CRM, Strategy & KPI, Work Reports, central My Approvals inbox.

---

## 3. Updates shipped in the last two weeks

Taken from `git log`; each line is an outcome, not a file list.

| Date | Outcome |
|---|---|
| 2026-11-15 | A purchase request and an invoice now carry every page of their paper — multiple attachments, not one |
| 2026-11-15 | Keeping advance stage names out of the server module (the client bundle was pulling sql.js in and breaking the build) |
| 2026-11-15 | The nightly database backup is registered as a real Windows scheduled task |
| 2026-11-15 | Creating an event starts the approval chain, and the chain shows itself |
| 2026-11-15 | An event buys through one LPO, invoices it, and settles it |
| 2026-11-15 | Event Management is Marketing's section, and the event team's own door |
| 2026-11-14 | A signed LPO now reaches the requisition, the requester and the vendor |
| 2026-11-14 | Opening an LPO detail shows the record instead of blanking the page |
| 2026-11-14 | Request Management stopped inventing finance records |
| 2026-11-13 | The sign-in page no longer publishes the organisation chart |
| 2026-11-13 | One inbox for every decision waiting on a person |
| 2026-11-13 | Finance can see project budgets without leaving its own module |
| 2026-11-12 | Event approval runs the way the department actually works |
| 2026-11-12 | Every event has one financial summary |
| 2026-11-12 | Department registers served through the data bridge, on one budget register |
| 2026-11-11 | Host setup scripts rebuilt for HTTPS and LAN-only ERP |

---

## 4. What the live data actually holds

| Record | Count |
|---|---|
| Access accounts (`erp_users`) | 22 |
| Employees | 22 |
| Finance budget plans (FY 2026) | 9 — Management, Finance, Events, Permits |
| Events | 8 — 2 Planning, 1 Post-Event Review, 1 Completed, 4 Cancelled |
| Event LPO links | 2 |
| Cash advances | 5 — 4 Settled, 1 Requested |
| Purchase requests | 1 |
| Supplier invoices | 1 |
| Projects | 1 |
| Project budget allocations | 0 |
| Finance purchase postings | 0 |
| Event audit-log entries | 97 |

The reading that matters: **the project money chain has never been run on real data.** There is one project (`fac1`, PRJ-GEN-2026-001), still in `Draft`, and zero allocations against it. Every project-budget capability in section 2 is proven by tests, not by your live workflow yet.

---

## 5. The biggest risk today: work that is not in git

The repository has a remote-less single-disk setup, so anything not committed exists in exactly one place.

- **178 tracked files changed, not committed** — including the Finance authentication hardening (`authenticateFinance` across AP, AR, bank, cash-flow, fixed-assets routes), VAT compliance library, letters, marketing and event views.
- **185 new files, not tracked at all** — including `src/lib/project-finance.ts`, `src/lib/uae-vat201.ts`, `src/lib/vat-*.ts`, `src/app/api/projects/finance/route.ts`, the finance activity/letters/extract routes and the Project/Finance/HR/VAT test suites (`ProjectFinanceGate`, `ProjectWorkflow`, `VATComplianceIntegration`, and others).

Some of these files are what the live server is running. If the disk goes, that work goes with it.

**Recommended action (yours to approve):** commit in scoped groups — Finance authentication, VAT compliance, Project budget engine, tests — and keep `.backups/` (15 files) and `audit-shots/` (10 files) out of the commits. Say the word and I'll prepare the scopes for your review before staging anything.

---

## 6. Test rows still in the production database

These were created to prove the flows and were disclosed when made; they are still there.

- Event **"Test Event - Finance Demo"** (`EV-MW9HNY96-849H`, Completed/Approved) with purchase request **FAC-EPR-2026-00001** (AED 3,000 guest transport), LPO link **FAC-LPO-2026-00003** and a AED 500 settled advance.
- Events named **"fac"**, **"arshed"**, **"final test"**, **"FAC Flag Day"** — all Cancelled, left from workflow checks.

None of them touch real suppliers or real payments, but they will appear in reports. I can remove them with the cleanup script and re-verify the report counts — I won't delete production rows without your go.

---

## 7. Not finished

### 7.1 Project budget verification and financial integration (the current brief)
The engine and gates exist. What is missing, in the order I plan to close it:

| Gap | Step in your brief | What it means for you |
|---|---|---|
| The budget check runs but never says the sentence | 3 | No one sees "Budget Available — Pending Finance Confirmation" or "Insufficient Budget — Finance Review Required"; only internal blocker strings |
| No project cash advance | 6 | A project cannot request cash at all — no table, action or screen |
| No "Request LPO" from the project | 6 | Only Finance can link an LPO afterwards; the project manager cannot raise the requisition the way the event team can |
| The AED 1,000 threshold is not applied to projects | 6 | The rule exists for events only |
| Payments Made, Pending Invoices, Variance not computed for projects | 7 | The dashboard is incomplete |
| The PM cannot raise an amendment | 8 | Revisions are Finance-initiated; the Department Manager's review of an amendment isn't wired |
| No notifications on release, rejection or return | 5 | People learn only by opening the screen |
| Rejection doesn't free the reservation | 5 | A Rejected/Returned allocation still counts as held, so its money stays locked away from other projects |
| Scenarios 2, 8, 11, 12 untested | 11 | Insufficient budget, budget exceeded, two projects competing for the same remaining funds, unauthorised budget change |

### 7.2 Other open items
- **Request Management and Official Letters still keep some data in browser storage** rather than the server (planned as P1.1 / P1.2) — cleared on a different machine or a cache wipe.
- **HR phases 3–7**: leave/attendance hardening, payroll ↔ Finance link, recruitment/onboarding/performance/documents, layout and exports, final regression.
- **13 of the documented event tabs** are not yet separate screens (the reports and views built so far cover the substance).
- Table modernisation: the shared `DataTable` plan is agreed; Adventure Gear and Equipment still duplicate each other.
- All 22 accounts still use the password `123`. Fine for LAN pilot, not for go-live.

---

## 8. Verification log for this report

Run on 2026-11-17 against the real system:

```
netstat -ano | grep :340[0-9]                 → 0.0.0.0:3404 LISTENING (PID 21100)
curl http://localhost:3404/                    → 200
task 21100                                     → node next start -H 0.0.0.0 -p 3404
find src -name "*.ts*" -newer .next/BUILD_ID   → 0 files
npx tsc --noEmit                               → clean, exit 0
npx vitest run --max-workers=2                 → Test Files 113 passed (113)
                                                 Tests 4201 passed (4201)
                                                 Duration 214.17s
Get-ScheduledTaskInfo 'FAC ERP Nightly Backup' → LastRunTime 11/16/2026 23:30:01
                                                 LastTaskResult 0
                                                 NextRunTime 11/17/2026 23:30:00
ls data/backups/*.db                           → erp-20261115-184517.db, erp-20261116-092430.db,
                                                 erp-20261116-233001.db (each 5,357,568 bytes)
curl /api/projects/finance                     → 401
curl /api/data?table=erp_users                 → 401
sqlite_master / row counts                     → as listed in sections 4 and 6 (read-only copy)
```

Note on the suite: two files (`HrFormsSafety`, Destination date tests) can report failures when the machine is heavily loaded. They pass in isolation and passed in the run above, which used two workers.

---

## 9. What I need from you

1. **Commit approval** — and which scopes you want kept out (section 5).
2. **Clear the demo rows** — yes or no (section 6).
3. **Project brief order** — I start with the budget-check wording, notifications, and freeing the reservation on rejection, then the project cash advance and project-side Request LPO. Say "go" if that order is right.
