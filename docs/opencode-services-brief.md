# Services & Permits: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Services & Permits section look **exactly** like the approved design and work with real saved data.

**Important: today the Services module saves nothing to the database.**
- `src/components/modules/Services.tsx` (~1,080 lines) keeps everything in the browser (`localStorage` keys `svc_permits`, `svc_events`, `svc_guides`, `svc_tourism`, `svc_gov`, `svc_complaints`) and fills them with seed data.
- A `permits` table already exists in `src/lib/db.ts` but is not used. `customers` and `customer_invoices` exist for billing.
- Destinations owns the `fines` and `warnings` tables; reuse them.
- Move everything to the database. Do not import the seed data as real records. Ask the owner which browser records are real before a one-time import.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/16-Services--permits-new.html, then the sidebar. Built files: `design-mockups/prototype-v2/16-Services--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/16-Services/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/services_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

Services has **no dashboard page**; Permits is the first page.

The layout is the same template as the other "-new" departments:
1. **Header:** icon tile, title, subtitle, period, year, Customize, Refresh, Excel, PDF.
2. **Breadcrumb.**
3. **6 KPI tiles.**
4. **Panels and note bar.**
5. **Table card:** chips with counts, search, filters, buttons.
6. **Rows** with a › arrow. Long cell text wraps; the table never scrolls sideways at 1440px.
7. **Right drawer:**
   - details
   - "More details", which holds the extra fields in the specs (`more` and `drop=`)
   - status flow
   - actions

**How the chips work:** a chip matches a row when any of these is true:
- the chip is the row's status
- the row's status starts with the chip text
- one of the row's fields equals the chip, or starts with "chip ·"
- for "Mine" and "Waiting for me", the row belongs to the signed-in user

The count on the chip must equal the rows shown when you click it.

## Pages: 8 old pages become 8 new (+ My Budget)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Permits & Licences | `/services/permits` | `--permits-new` | permits, event permits, calendar |
| 2 | Inspections & Violations | `/services/inspections` | `--inspections-new` | new page |
| 3 | Tourism Operators | `/services/tourism` | `--operators-new` | tourism companies |
| 4 | Guide Licences | `/services/guides` | `--guides-new` | guides |
| 5 | Fees & Payments | `/services/fees` | `--fees-new` | new page |
| 6 | Government Requests | `/services/government` | `--government-new` | government requests |
| 7 | Complaints & Feedback | `/services/complaints` | `--complaints-new` | complaints |
| 8 | Service Performance | `/services/performance` | `--performance-new` | new page |
| + | My Budget | `/services/my-budget` | old page, keep | budget |

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Permits & Licences**
- One flow for every type, including events run by others on FAC sites: applied → document check → Services Manager → invoice paid → issued.
- Documents required per type. Scans must keep every page, the same as purchase requests and invoices already do.
- Return for documents, with the reason.
- **Renewals:** notices 60, 30 and 7 days before expiry; a grace period, then "Expired". Renewal re-uses the last application.
- **Certificate with a QR code** that opens a page showing the live status (issued, expired, suspended), so rangers can check it on site.
- Fee schedule by type and category. Expiry calendar view.

**Inspections & Violations (new)**
- Plan inspections, with a checklist per permit type. Inspector's day route.
- Record the result on site with photos as evidence.
- Warning (fix within N days), fine, or suspension review. Two serious violations within 12 months start a suspension review.
- Fines are saved once in the Destinations `fines` table and linked here.
- Choose who to inspect from a risk list (failed before, expired documents, complaints), not only at random.

**Tourism Operators**
- Compliance score = valid documents + inspection results + violations in the last 12 months.
- Document expiry warnings (trade licence, insurance).
- **Blocked** operators cannot apply for permits or book site slots.
- Portal accounts for operators (see Phase 5).

**Guide Licences**
- Languages, first-aid expiry, training hours a year (12 needed), sites allowed.
- The licence pauses by itself when first aid expires and comes back when it is renewed.
- Guide card with a QR code.

**Fees & Payments (new)**
- Permit fees and fines. Every invoice is a customer invoice in Finance › Receivables; do not build a second invoice system.
- Online payment (later phase: show the button with a note until the payment gateway is ready), reminders, refunds.

**Government Requests**
- Authority, incoming letter, owner, due date. The reply letter is made in Administration › Outgoing, then signed off by the General Manager.
- Late requests are flagged.

**Complaints & Feedback**
- Complaints, suggestions and compliments, with a reply deadline (3 working days, sample).
- Link to an operator or guide; a complaint about an operator can start an inspection.
- **One record:** complaints from the Marketing inbox arrive here as the same record, not a copy.
- Happiness meter results (happy, neutral, unhappy) by channel.

**Service Performance (new)**
- Each service has a published standard time (service charter). Show actual time, % on time, happiness and online share.
- Mystery shopper scores entered by hand.

## Research behind the new features

| Product or standard | Features taken from it |
|---|---|
| Salesforce Public Sector Solutions | Applicant portal, pre-screening questions, renewals, mobile inspections with evidence, violations |
| Oracle Permitting and Licensing | Online application with fees, inspection scheduling and automatic assignment |
| Accela Civic Platform | Renewal notices with timing and history, "about to expire" status, grace periods, enforcement and suspension with audit trail |
| UAE Customer Happiness Charter | Happiness meter, suggestion / complaint / compliment, mystery shopper, service standards |

## Design review notes (ui-ux-pro-max)

- The permit application form is long: split it into steps (Applicant, Permit, Documents, Review) with a step indicator.
- Check each field when the user leaves it, and show the error under the field (linked with `aria-describedby`). After a failed submit, show an error summary at the top that links to each field, and move focus to it.
- Show loading, then success or error, after submit.
- Uploads: show the file name, pages and size; keep the space stable while uploading.
- Every list needs an empty state with a short message and the next action.

## Phases (stop after each)

0. Read and plan. Write `docs/services-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only): use `permits`; add inspections, checklists, operators, guides, government requests, feedback, service standards, renewal notices
   - which localStorage records are real (ask the owner) and how to import them once
   - how fees post to Finance receivables and fines to the Destinations `fines` table
   - API routes, KPI formulas, questions
1. Data and API, including renewal notices, QR status page, compliance score and the automatic guide pause.
2. Routes, sidebar, redirects and the page shell.
3. Permits & Licences, Fees & Payments.
4. Inspections & Violations, Tourism Operators, Guide Licences.
5. Government Requests, Complaints & Feedback, Service Performance. Applicant portal for operators: plan only, then stop and ask.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.
- No more localStorage for Services records.
- The QR status page shows only the permit number, holder, type, sites, status and expiry; no personal details.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. New tour operator permit with a missing document → returned → resubmitted → approved → invoice in Finance → paid → issued with QR certificate.
  2. Scan the QR of an expired permit → shows "Expired".
  3. Permit 60 days from expiry → notice sent and logged → renewed → new expiry.
  4. Inspection fails → fine saved in Destinations `fines` and invoiced → second serious violation → suspension review → suspended permit shows "Suspended" on its QR page.
  5. Guide's first aid expires → licence shows "Suspended" → new first aid uploaded → "Licensed" again.
  6. Blocked operator tries to apply for a permit → refused.
  7. Government request → reply letter made in Administration → GM signs → request answered.
  8. Negative review in the Marketing inbox → appears once in Complaints → reply → closed in both places.
  9. Service Performance shows the real average issue time from the permits.
  10. Every chip's count equals the rows shown when it is clicked.
