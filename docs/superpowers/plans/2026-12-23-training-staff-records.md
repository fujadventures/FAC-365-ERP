# Training: records kept by staff

Owner's rule: only employees use Training. They train the students and record it. Students never open anything.
Approved 2026-12-23: 9 features and one change. No new page, no new table: new kinds in `training_records`,
new fields in the `data` JSON of the existing tables.

| # | Feature | Where | Data |
|---|---|---|---|
| 1 | Group / school booking | Enrolments > Groups and schools (window) | kind `booking`: ref TGB-26-001, school, contact, phone, email, courseId, sessionId, status. `bookingId` on enrolment and invoice |
| 2 | Students from Excel | in the group form, and Trainees > Add from Excel | rows checked together, all or none, max 100 |
| 3 | Children | trainee form, Excel, drawer, attendance window | birthDate, guardian, guardianPhone, consentAt/consentBy; scan in `training_files` |
| 4 | Daily report | Sessions, My training (trainer) | kind `daily`, one per class and day |
| 5 | Practical checklist | Courses form (steps), result forms | course.checklist[]; result.steps[] ; score worked out by the server |
| 6 | Injury record | Sessions, My training (trainer) | kind `injury`: ref INJ-26-001, Open > Closed |
| 7 | Trainer leave | checkTrainers, daily job, session drawer | reads leave_requests (Approved) only |
| 8 | Refund | Fees & Budget rows, approvals inbox | kind `refund`: ref TRF-26-001; (Training Manager >) Finance Manager > Paid back |
| 9 | Student report | Reports | three more REPORTS: Students by school and month, Daily training reports, Injury records |
| 10 | Feedback by staff | Sessions and My training (window for a class), Enrolments (one person) | kind `feedback` + `by`; public page and route removed; `/verify` stays |

## Rules

- A group needs a class with room for everybody, else it is refused: a group is never split. One invoice goes to the school
  (fee x students). Seats are kept at once; nobody passes before the invoice is paid.
- Group members never move up or into another class by themselves. When their class is cancelled they wait together
  and Training moves the group.
- Student added or taken out: an unpaid, unsent invoice changes; a sent one is replaced; a paid one stays (new invoice for
  added people, refund for the ones who left).
- Under 18: guardian name and phone are needed, email / mobile / Emirates ID are not. A missing consent form is shown
  everywhere and does not block (the owner did not ask for a block).
- Known student (same Emirates ID, or same name and birth date) is used again, not written twice.
- Checklist: every step needs Pass or Fail; score = passed / steps. Without a pass mark every step must pass.
- Leave: only approved leave refuses a class. The kind of leave is not shown.
- Refund: up to what was paid and not yet returned. The asker cannot approve or pay it. The ERP only records the payment.
- Employees still answer their own feedback in My training.
