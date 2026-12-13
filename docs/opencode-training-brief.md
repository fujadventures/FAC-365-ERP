# Training department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Training section look **exactly** like the approved design and work with real saved
data. Keep what already works:
- **Tables:** all 22 `training_*` tables in `src/lib/db.ts`:
  - people and courses: students, trainers, courses, batches, enrollments
  - attendance and results: attendance, assessments, assessment_results, logbook_entries, practical_sessions, classroom_sessions
  - skills and records: certificates, competencies, student_competencies, materials
  - money: budgets, expenses, invoices, payments
  - system: notifications, settings, audit_log
- **Views:** `src/components/modules/training/*View.tsx`, plus the large LogbookView with its sign-off flow.
- **Outside trainees:** the real ERP trains people from outside companies, who pay through `training_invoices` and `training_payments`. Keep this.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/14-Training.html, then the sidebar. Built files: `design-mockups/prototype-v2/14-Training--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/14-Training/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/training_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

The layout is the same template as the Finance, Administration, Assets, Events and Projects "-new" pages:
1. **Header:** icon tile, title, subtitle, period, year, Customize, Refresh, Excel, PDF.
2. **Breadcrumb.**
3. **6 KPI tiles.**
4. **Panels and note bar.**
5. **Table card:** chips with counts, search, filters, buttons.
6. **Rows** with a › arrow.
7. **Right drawer:**
   - details
   - "More details", which holds the columns marked `drop=` in the specs
   - status flow
   - actions

Do not invent new visuals.

## Pages: 15 old pages become 10 (+ Settings)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/training` | `14-Training.html` (original, keep) | dashboard |
| 2 | Courses | `/training/courses` | `--courses-new` | courses, materials |
| 3 | Sessions & Attendance | `/training/batches` | `--sessions-new` | batches, calendar, attendance, classroom |
| 4 | Enrolments | `/training/enrollments` | `--enrollments-new` | enrollments |
| 5 | Trainees | `/training/students` | `--trainees-new` | students |
| 6 | Assessments & Logbook | `/training/assessments` | `--assessments-new` | assessments, logbook, practical |
| 7 | Certificates | `/training/certificates` | `--certificates-new` | certificates |
| 8 | Compliance & Skills | `/training/competencies` | `--compliance-new` | competencies |
| 9 | Trainers | `/training/trainers` | `--trainers-new` | trainers |
| 10 | Fees & Budget | `/training/budget` | `--fees-new` | budget, finance (invoices, payments, expenses) |
| 11 | Reports & Evaluation | `/training/reports` | `--reports-new` | reports, notifications (into the bell) |
| + | Settings | `/training/settings` | `--settings` (old, keep) | settings |

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Courses**
- "Needs first": a prerequisite course or a test, for example the swim test.
- Certificate validity in months.
- Fee for outside trainees.
- "Who must take it", by role.
- Material versions, with an "out of date" flag.
- Course approval: Draft → Training Manager → Published.

**Sessions**
- Calendar view.
- Seats and waitlist. When someone cancels, the waitlist moves up on its own.
- Check-in by QR.
- Trainer double-booking is refused when the session is saved.
- Outdoor sessions get a weather check. If a session is cancelled for weather, everyone enrolled is told.

**Enrolments**
- Mandatory courses are assigned automatically by role.
- A certificate that expires within 60 days triggers an automatic renewal enrolment.
- Enrolment is refused when the "needs first" course is missing.
- Approval: Manager → Training Manager.
- An outside trainee is enrolled once their invoice is paid.

**Trainees**
- Staff and outside trainees in one list.
- Full learning record and a downloadable transcript.
- Hours this year.
- Next expiry.

**Assessments & logbook**
- Written, practical (checklist) and logbook entries in one list.
- Logbook hours count only after the trainer signs them off. Keep the current LogbookView logic.
- Photos and GPS as evidence.
- Resit booking.
- Pass mark per course.

**Certificates**
- PDF with a QR code that opens a public "is this real?" check page.
- Renewal reminders at 60 days.
- Upload of outside certificates.
- Revoke.
- An expired safety certificate (first aid, lifeguard, rope access) blocks the person from that task on the roster.
  - If the HR roster cannot read this yet, list it as a question in the gap report.

**Compliance & skills**
- Rules for each role: the required course, whether it is needed before the first shift, and how often it must be renewed.
- Coverage % by role.
- Who is missing what.
- A matrix view.
- "Training needs 2027", built from the gaps, the expiries and appraisal requests.

**Trainers**
- Expiry date of the trainer's own qualification.
- Free days.
- Whether the trainer can sign off practicals.
- Day rate and rating.

**Fees & budget**
- Invoices for outside trainees, with part payments and reminders.
- Trainer and equipment costs posted to budget lines.
- Cost per trainee hour.
- Net cost after fees.

**Reports & evaluation**
- Four checks on every course:
  1. Liked it: the feedback form, opened by QR at the end of the session.
  2. Learned it: the test result.
  3. Uses it at work: a manager check 90 days later.
  4. Results: incidents and complaints before and after the course.
- Audit trail.

## Research behind the new features

| Product or practice | Features taken from it |
|---|---|
| Cornerstone Learning, SAP SuccessFactors Learning | Mandatory training assigned automatically, recertification, compliance deadlines, skills matrix |
| Training management systems (Training Orchestra, Arlo, DataOn) | Instructor availability, venues, capacity with waitlists, training needs from gaps and appraisals, feedback evaluation |
| Outdoor guide logbook practice | Verified logbook hours, trainer sign-off, current first aid as a must |

## Phases (stop after each)

0. Read and plan. Write `docs/training-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only)
   - API routes
   - KPI formulas
   - questions
1. Data and API:
   - role rules
   - prerequisites
   - waitlist
   - QR check-in and certificate check
   - weather flag
   - 90-day manager check
2. Routes, sidebar, redirects and the page shell.
3. Courses, Sessions, Enrolments, Trainees.
4. Assessments & Logbook, Certificates, Compliance & Skills.
5. Trainers, Fees & Budget, Reports & Evaluation, and the Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. Nominate → manager approves → Training Manager approves → enrolled.
  2. Fill a session → the next person is waitlisted → cancel one → the waitlisted person is enrolled and told.
  3. Enrolment is refused when the "needs first" course is missing.
  4. Logbook hours → trainer sign-off → pass → certificate with QR → the check page shows it is valid.
  5. Certificate 60 days from expiry → reminder plus automatic renewal enrolment.
  6. Outside trainee → invoice → part payment → paid → enrolled.
  7. The same trainer cannot be booked on two sessions at the same time.
