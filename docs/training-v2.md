# Training department (V2)

Date: 2026-12-23 · Branch: pc-backup · Status: built and tested on a copy (staff records added 2026-12-24), **not live yet**

Designs: `docs/design/14-Training/`. The 10 inner pages run on `PageV2`; Settings has its own form layout.
Pages live in `src/components/modules/training/*V2.tsx`; what they share is in `useTraining.tsx` and `parts.tsx`.

| Page | Route | Changes go to `/api/training/` |
|---|---|---|
| Courses | `/training/courses` | `courses` |
| Sessions & Attendance | `/training/batches` | `sessions` |
| Enrolments | `/training/enrollments` | `enrolments`, `groups` |
| Trainees | `/training/students` | `trainees` |
| Trainers | `/training/trainers` | `trainers` |
| Assessments & Logbook | `/training/assessments` | `assessments` |
| Certificates | `/training/certificates` | `certificates` |
| Compliance & Skills | `/training/competencies` | `skills` |
| Fees & Budget | `/training/budget`; Finance opens `/training-budget` | `budget` |
| Reports & Evaluation | `/training/reports` | `reports`, `evaluation` |
| Settings | `/training/settings` | `settings` |
| My training (every employee) | `/my-training` | `enrolments`, `sessions`, `assessments`, `evaluation` |

Only employees use Training. Students never log in and never open a page: staff write everything about them.

Pages a phone opens from a QR code: `/verify/<code>` (certificate check, no login)
and `/training/check-in/<code>` (employees, login needed, one day only).

`GET /api/training/pages` loads one snapshot for every page; `?view=mine` gives an employee only their own records and those of
the people they manage or teach. Older addresses still open: the map is `TRAINING_OLD_VIEWS` in `src/data/training-navigation.ts`.

Code: rules in `src/lib/training-rules.ts`, seats and approvals in `training-flow.ts`, handlers in `training-commands.ts`,
money in `training-money.ts`, schools in `training-groups.ts`, HR leave in `leave-days.ts`, access and snapshot in `training-server.ts`, links to other departments in `training-links.ts`,
the daily work in `training-jobs.ts`. New tables and columns are additive. The 19 older screens were removed from the code
(they are in git); no table and no record was removed.

## Rules

- A request goes to the line manager, then to the Training Manager. Without a line manager it goes straight to Training.
  Nobody approves their own request.
- A full class puts people on the waiting list. When a seat frees, the first one moves up by itself.
- A trainer cannot teach two classes on the same days, and their qualification must be valid until the class ends.
- The number of trainees per trainer is checked only when it is filled in, in Settings or on the course.
- Outdoor classes need a weather decision for the day. With No-go nobody can check in.
- A person passes with enough attendance (90% unless Settings says otherwise), every test passed, signed logbook hours and the fee paid.
  Certificates take the real attendance; earlier screens always wrote 100%.
- Every day of a class must be marked, or written as "No class on this day" (a No-go counts as that). Until then nobody gets a result.
- The class closes itself the day after. The trainer can also press Finish class on the last day once every day is marked.
- Certificates are issued by the Training Manager. Within 60 days of the end the holder is enrolled again by itself.
- A course can stand for a duty. With an expired first aid certificate the person cannot go on patrol in Destinations or take an Events task.
- An outside trainee gets an invoice with part payments. A cost needs room on its budget line and then goes to Finance.
- A budget change passes the Training Manager, the Finance Manager and the Main Manager.

## Records staff keep about students

- **School or company:** Enrolments > Book a group. One Excel file, one class, one invoice for the school. Groups and schools adds
  students, moves or cancels the group and stores consent forms. While nothing is paid the invoice is made again when the number changes;
  a paid invoice stays and the new students get their own.
- **Excel list:** Trainees > Import from Excel, or in the group form. "Download empty file" gives the columns. A wrong row stops the whole
  file and names the row. The same person is not added twice.
- **Children (under 18):** birth date, guardian and guardian phone. A missing consent form does not stop the class; it shows on the
  attendance list, the trainee and the group.
- **Daily report:** one per class day: time, place, what was taught, problems, photos.
- **Practical checklist:** steps are written on the course. The trainer marks Pass or Fail on each; the score is counted by the ERP.
- **Injury record:** Training is told at once without the name or the injury. It stays open until somebody writes how it ended.
- **Trainer leave:** a class cannot be planned on approved HR leave. Leave approved later sends an alert. The kind of leave is never shown.
- **Refund:** Return money on a paid invoice, then the Training Manager approves, then the Finance Manager pays back. While Training has no
  manager, or when the manager asks for it, it goes straight to the Finance Manager. The asker can never approve it. It lowers the fee income.
- **Student feedback:** staff ask and write it from the last class day. Reports show it without names.
- **Reports:** Students by school and month, Daily training reports, Injury records.
- Class hours count only for the days already marked.

## Links to other departments

- HR: finished courses and certificates show on the employee profile.
- Destinations and Events: the first aid check above.
- Assets: the vehicle log looks at the driving certificate, and a class can book an equipment kit.

## Known limits

- Certificate and check-in codes need the ERP web address in Settings. People outside can check a certificate only when that
  address can be reached from the internet.
- The Results check (the fourth evaluation) shows no figure until a measure is agreed for each course.
- No live weather feed. The trainer writes the decision.
- An alert in the bell stays there after somebody else has decided, as in the other departments. The approvals list is always right.

## Before first use

- Training has one employee and no manager account, so the Main Manager gives the final approval.
- Almost no login has a line manager set. Until that is filled in, requests skip the manager.
- Finance has no 2026 budget for Training, so costs cannot be approved yet.
- The Training team has to enter the courses, what each role needs, and the trainees per trainer.
- All Training tables are empty. Start with New course.
