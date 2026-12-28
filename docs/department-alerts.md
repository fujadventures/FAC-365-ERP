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
- Dates are looked at once each working day from 07:00. Tickets, new leave requests and visitors are looked at every ten minutes.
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
| Events | Event not ready: approval, permits, tasks, milestones and high risks counted | 14, 7 and 3 days before | Event manager and Marketing manager |
| Destinations | Planned inspection not made | After its day | Inspector and supervisors |
| Destinations | Site without an inspection for 90 days | Once for each last inspection | Supervisors |
| Destinations | Visitors on site against the safe number | 85%, and full | Supervisors |
| Marketing | Content request | 2 days before, and when late | Person of the request; the manager when late |
| Marketing | Planned post not published | After its day | Owner and manager |
| Marketing | Campaign starts without approval | 3 days before | Marketing manager |
| Marketing | Live campaign ends | 7 days before | Owner |
| Marketing | New lead nobody called; lead without contact | After 2 days; after 14 days | Owner |

Already told elsewhere: licences (IT), papers (HR), cash advances and event budgets (Finance), department budgets (Organization),
permits, notices, complaints and visits (Services), and approvals that wait too long.

Not yet: the 85 service levels of Services. The owner has not given the number of days.
