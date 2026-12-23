# Assets: vehicle log, spare parts, fault causes, damage record

**Goal:** the owner approved these four on 2026-12-23 ("തുടങ്ങൂ"). No new page; each goes into an Assets page that exists.

**Global constraints:** exactly 6 KPIs per page stay as approved; additive storage only (`asset_records` kinds, extra JSON fields on `work_orders`); reads through `/api/assets/pages`, changes through `/api/assets/command/<area>`; Assets staff write, nobody else; nothing is written to live by hand; no invented figures; minimum text 12px.

| # | Feature | Where | How |
|---|---|---|---|
| 1 | Vehicle log | All Assets > Vehicle log (button, and in the drawer of a vehicle) | Area `vehicles`: `trip-out`, `trip-in`, `fuel`, `fine`, `fine-paid`, `licence`, `cancel`. Kinds `vehicle-log` (Trip, Fuel, Fine) and `driver`. A trip end or a fuel stop also saves the km reading, so service plans by km keep working |
| 2 | Spare parts | Faults & Work Orders > Spare parts; "Use a part" on a job | Area `parts`: `save`, `receive`, `count`, `stop`; `use-part` and `put-back` are actions of `work-orders`. Kinds `part` and `part-move`. Average cost; the job gets `partsUsed` and `partsCost` |
| 3 | Fault causes | Mark done on a repair; filter Cause; report "Fault causes and repeats" | `symptom`, `cause`, `remedy` on the work order, from fixed lists with "Other" and "Not known" |
| 4 | Damage and accidents | Faults & Work Orders > Damage records; action on a job | Area `damage`: `save`, `claim`, `claim-result`, `close`. Kind `damage`. Opened by itself when something comes back damaged or lost, with the person who had it |

## Rules
- A trip is refused for: not a vehicle, already out, under repair, quarantined, lost, booked for somebody else today, a driver whose licence has ended or was never written down.
- Km never goes below the last reading. A back-dated fuel stop may be lower and then does not touch the meter.
- A fine finds its driver from the trip of that day and time; when no trip fits, the team chooses or leaves it unknown. One fine number once.
- Stock never goes below zero. The stock count is the only way to correct a quantity, and it needs a reason.
- A job with parts from stock: final cost = parts + what is typed as other costs, counted once. The AED 5,000 approval rule reads the total.
- Only the Assets manager closes a damage record, because closing says who pays. The ERP records it; it charges nobody.
- An insurance claim needs an insurance record that covered the asset on the day it happened.
- Mistakes are cancelled with a reason, never deleted.

## Notices (daily job, once each)
Driving licence 60, 30, 7 days and ended (team and driver); part at or below its minimum (once per delivery); vehicle still out the next day.

## Review focus
- Two people start a trip on one vehicle at the same time: the second is refused.
- A part used on a job that is then put back: stock, cost and job agree.
- A job finished with parts: the asset's repair total counts them once.
- A licence renewed: the notice arms again.
- A vehicle returned damaged from a request: one job and one damage record, not two.
