# IT department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP IT section look **exactly** like the approved design and work with real saved data.
The real ERP already has most of the data. Keep it and reuse it:
- **Tables** (`src/lib/db.ts`): `tickets` and the `it_*` tables:
  - tickets and work: ticket_comments, work_logs, sla_policies, sla_events, requests, access_requests, problems
  - changes and services: change_requests, releases, applications, service_items, cmdb_items, cmdb_relations
  - assets and knowledge: licences, kb_articles, certificates
  - security: security_incidents, security_policies, vulnerabilities, access_reviews, backup_records
  - system: events, notifications, settings, audit_log
- **Views:** `src/components/modules/it/*View.tsx`. TicketsView and SecurityView are large; keep their logic and change only how they look.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/08-IT.html, then the sidebar. Built files: `design-mockups/prototype-v2/08-IT--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/08-IT/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/it_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

The layout is the same template as the other "-new" departments:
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

**How the chips work:** a chip matches a row when any of these is true:
- the chip is the row's status
- the row's status starts with the chip text ("Waiting" matches "Waiting on user")
- one of the row's fields equals the chip, or starts with "chip ·"
- for "Mine" and "Waiting for me", the row belongs to the signed-in user

The count on the chip must equal the rows shown when you click it.

## Pages: 13 old pages become 10 new (+ Budget and Settings)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/it` | `08-IT.html` (original, keep) | dashboard |
| 2 | Tickets | `/it/tickets` | `--tickets-new` | tickets, my work |
| 3 | Requests & Catalogue | `/it/requests` | `--requests-new` | requests, access requests |
| 4 | Problems | `/it/problems` | `--problems-new` | new page; the table already exists |
| 5 | Changes & Releases | `/it/changes` | `--changes-new` | changes, releases, calendar |
| 6 | Services & Status | `/it/digital` | `--services-new` | digital, applications, CMDB |
| 7 | Devices & Licences | `/it/assets` | `--assets-new` | it-assets, licences |
| 8 | Security & Compliance | `/it/security` | `--security-new` | security (vulnerabilities, incidents, access reviews, backups, policies) |
| 9 | Knowledge Base | `/it/knowledge` | `--knowledge-new` | new page; the table already exists |
| 10 | IT Projects | `/it/projects` | `--projects-new` | it-projects |
| 11 | Reports | `/it/reports` | `--reports-new` | reports, notifications, responsibilities (on-call) |
| + | My Budget, Settings | `/it/budget`, `/it/settings` | old pages, keep | budget, settings |

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Tickets**
- Priority comes from impact × urgency.
- SLA timer from `it_sla_policies`, shown as time left or "Breached".
- Each ticket shows the asset it affects.
- A help article is suggested from the knowledge base.
- A ticket can be linked to a problem.
- "Declare major incident" shows a red note bar and posts a status update.
- The requester rates the ticket after it is resolved.

**Requests & catalogue**
- A catalogue of items. Each item has its own approval chain (Manager → data owner → IT) and its own checklist.
- New starter and leaver requests are started by HR. A leaver loses access on their last day.
- Licence cost is shown, and a leaver frees their licences.

**Problems**
- Linked tickets, root cause, and a known error with its workaround (from a knowledge article).
- The fix is made through a change request.

**Changes & releases**
- Risk and type (normal, standard, emergency).
- A rollback plan is required.
- "Affects" is filled from CMDB relations.
- CAB approval.
- Calendar view.
- Blackout dates (events, payroll, year end) block scheduling.
- A failed change can be rolled back.

**Services & status**
- Uptime for the last 30 days.
- "Depends on" from the CMDB, plus a dependency map ("if SRV-04 stops, these stop too").
- SSL certificate expiry.
- Integration health (BioCloud sync, payment gateway, bank file).
- A status page for staff.

**Devices & licences**
- Devices found by agent or network scan, with "last seen".
- A device not seen for 30 days is marked missing.
- Patch state and warranty.
- Licences used vs bought, with renewal dates.

**Security & compliance**
- Quarterly access review: each manager confirms their team's access.
- MFA coverage.
- Vulnerabilities and their fixes.
- Nightly backup log with restore tests.
- Phishing incidents.
- Policies with yearly review.
- Every item is mapped to a UAE Information Assurance Standard area. Area names only; we have not checked the clause numbers.

**Knowledge base**
- Each article has an audience and counts views and "helpful" votes.
- Articles are marked out of date after 12 months.
- An article can be made from a ticket.

**Reports**
- SLA, licence, patch and backup, and security reports.
- On-call rota.
- Alerts to the IT team.
- Audit trail.

## Research behind the new features

| Product or standard | Features taken from it |
|---|---|
| ServiceNow ITSM | Incident → problem → change, CMDB dependencies for change impact, service catalogue, knowledge base |
| Freshservice, Jira Service Management | Device discovery, licences, change approval (CAB), on-call |
| UAE Information Assurance Standard (v2.1, Nov 2025) | Periodic access reviews, backups. Check exact clause wording with the IT Manager before claiming compliance |

## Phases (stop after each)

0. Read and plan. Write `docs/it-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only)
   - API routes
   - KPI formulas
   - questions
1. Data and API:
   - catalogue items with their approval chains
   - blackout dates
   - major incident
   - ticket rating
   - device last-seen
   - access review sign-off
2. Routes, sidebar, redirects and the page shell.
3. Tickets, Requests & Catalogue, Problems.
4. Changes & Releases, Services & Status, Devices & Licences.
5. Security & Compliance, Knowledge Base, IT Projects, Reports, and the Dashboard data.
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
  1. Log ticket → SLA timer runs → breach shows red → resolve → requester rates it.
  2. Three tickets linked to a problem → known error with workaround → change → problem solved.
  3. A change inside a blackout date is refused; a failed change can be rolled back.
  4. Access request → manager → data owner → IT → done; the ERP role is really added.
  5. Leaver request from HR → access removed on the last day → licences freed.
  6. Access review: a manager removes a user → the account is disabled.
  7. Every chip's count equals the rows shown when it is clicked.
