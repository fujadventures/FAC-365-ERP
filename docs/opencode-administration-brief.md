# Administration department: full rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each
phase run the checks at the bottom and stop to report. Do not commit.

## Goal

Make the real ERP Administration department (dashboard + 9 inner pages) look and work
like the approved prototype, with real data saved on the server.

## Approved design (the target, open in a browser at http://localhost:3491)

Folder: `design-mockups/prototype-v2/`

| Page | Prototype file |
|---|---|
| Dashboard | `15-Administration.html` |
| Outgoing Letters | `15-Administration--outgoing-new.html` |
| Incoming Letters | `15-Administration--incoming-new.html` |
| FAC Official Letter | `15-Administration--fac-official-new.html` |
| Pending Approvals | `15-Administration--approvals-new.html` |
| Meetings | `15-Administration--meetings-new.html` |
| Documents | `15-Administration--documents-new.html` |
| Search & Reports | `15-Administration--search-new.html` |
| Calendar | `15-Administration--calendar-new.html` |
| My Budget | `15-Administration--my-budget-new.html` |
| Public QR verify page | `15-Administration--verify-letter.html` |

### Latest layout (approved 12 Dec 2026, second version; it replaces the glass layout and anything older in this brief)

The `-new` pages are now built from the prototype's own page template. They are NOT built from
`admin-redesign.css/js` any more. Ignore the `gx-` glass rules, the "show" dropdown, the
stage dropdown, the pinned Actions column and the bulk bar from the older version.

Source of truth (read the files in `design-mockups/prototype-v2/`):
- `assets/base.css` + `assets/v2.css`: all styles. Copy sizes, colours, radius and spacing exactly.
- `assets/v2.js`: behaviour (chips filter the rows, search, row click opens the drawer,
  drawer stage strip, drawer buttons change status + toast, New form modal with validation).
- `_build/build.py`: the HTML template (`build_page`, `kpi_row`, `cell`, `calendar`). It shows
  how every part is put together and how each column kind is drawn.
- `_build/specs_new/admin_new.py`: the per-page config (columns, statuses and colours, KPIs, chips,
  filters, buttons, flow, drawer actions, form fields, sample rows). Build ONE shared React layout
  and make each page a config like these specs. Do not copy-paste separate pages.

Top to bottom on every inner page:
1. Page header: icon tile, title, one-line purpose; Reporting period and Fiscal year selects;
   Customize, Refresh, Excel, PDF. The main button (for example "+ New letter") is in the top bar.
2. 6 compact KPI tiles (icon, label, number, short line, colour dot by tone ok / at / in / cr).
3. Page notes and panels where the spec has `top_html` (delegation note, SLA rule note, bars,
   list panels, report cards).
4. Table card: title + "Click a row to open it"; one row of chips with counts (All + each status);
   the page's filter selects; Filters, Export and the page's extra buttons; the main button.
5. Table: columns as in the spec; person cells with initials avatar; status as a coloured tag;
   a ">" arrow at the end of each row. Columns listed in `hide=[...]` are not shown in the table
   but appear in the drawer.
6. Row click opens the right drawer: title, status, stage strip (`flow`), "More details" (every
   field of the record, hidden columns included), and the action buttons (`acts`). An action
   changes the status for real and writes the activity log.
7. The calendar page uses the month grid + "Coming up" list (spec `kind='calendar'`).

Show real records only. The sample rows in the spec show the shape of the data, not real data.
Text at least 12px, contrast 4.5:1. Light mode only for now (dark mode later).

## Current ERP code

- `src/components/modules/Administration.tsx`: the module, view switch (~line 470-780).
  Views: dashboard, outgoing-letters, fac-official, incoming, approvals, meetings,
  documents, reports, calendar, my-budget.
- `src/data/administration-navigation.ts`: sidebar views.
- `src/components/modules/OfficialLetters.tsx` (2,100 lines): letter editor with
  letterhead, templates, mail merge, signatures, QR. KEEP the editor. The new list +
  drawer wraps it; "New letter" and "Edit" open the existing editor.
- `src/components/modules/meetings/MinutesOfMeeting.tsx`, `src/lib/mom.ts`: minutes and
  action items. Reuse.
- `src/components/modules/EnterpriseBudgetModule.tsx`: My Budget data. Reuse.
- Types: `src/types/index.ts` (`AdminLetter`, `AdvancedLetter`, `AdminMeeting`,
  `AdminDocument`).

## Phase 1: save Administration data on the server (do this first)

Problem today: letters, meetings and documents live only in each user's browser
(localStorage keys `adv_letters`, `admin_letters`, `admin_meetings`, `admin_docs`).
Other users never see them, and there are two separate letter stores.

1. `src/lib/db.ts`: add a `data TEXT` column to `admin_letters`, `admin_meetings`,
   `admin_documents` with the existing add-column helper (PRAGMA table_info /
   ALTER TABLE pattern, ~line 380).
2. Use the existing hook `src/lib/use-server-dataset.ts` (see
   `EnterpriseBudgetModule.tsx` ~line 53 for an example). Codec: headline columns
   (id, letterNo, subject, recipient, status, date, createdBy) + `data` = whole record
   as JSON.
3. Letters: ONE store. `OfficialLetters.tsx` and `Administration.tsx` must read the same
   server rows. `src/app/api/finance/letters/route.ts` also writes `admin_letters`; keep
   that working.
4. Letters already saved in a browser must be uploaded on first load, never lost.
5. Do NOT rename statuses (Draft, Pending Manager Approval, Approved, Sent, Returned for
   Correction, ...). Dashboards and tests read them. Map prototype stages onto them:
   Draft = Draft; Review = Pending Manager Approval / Resubmitted; Signature = Approved,
   not signed; Dispatch = Approved and signed; Sent = Sent; Returned = Returned for
   Correction. Handle `Urgent` priority (ERP has it, the prototype does not).
6. Check `src/lib/table-access.ts` lets the right roles read and write these tables.

## Phase 2: Outgoing Letters end to end

Build the shared layout + Outgoing Letters only. Compare with the prototype at 1440px.
Stop and report before doing the other pages.

## Phase 3: the other 8 inner pages, then the dashboard

Incoming, FAC Official, Pending Approvals, Meetings, Documents, Search & Reports,
Calendar, My Budget. Then the dashboard.

## Features 1-5 (the only new features approved)

1. QR verify page.
2. Delegation / Out of office.
3. Reminders + escalation. For now only the badge (how long it has waited, from
   `auditTrail` timestamps). Rule: limit 120 h (60 h for High/Urgent), warn at 40%,
   second reminder at 80%, escalated at 100%. Sending real reminder emails is later.
4. Thread view (related letters: add a `threadId` field).
5. Comments + @mention (letters already have `comments`; mentions create a notification).

## Security: the QR verify page

The prototype verify page shows whatever is in the URL (`?no=&date=&to=`). Do NOT copy
that: anyone could make a "genuine" link for a fake letter, and the ERP is reachable from
outside. The real one must:
- look the letter up on the server by a random token stored on the letter (not the
  letter number);
- return only number, date, recipient and valid / not valid;
- be the only route open without login.
Read `node_modules/next/dist/docs/` before adding the route (this Next.js version
differs from older ones, see AGENTS.md).

## Design rules

- Colours: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525, critical #8E2A1F.
- Text at least 12px. Contrast at least 4.5:1. No emoji icons (use SVG).
- Light mode only for now.
- Global CSS traps already seen in this app:
  - `#content [class*="card"]` (ID specificity, !important) overrides any class
    containing "card". Do not use "card", "panel" or "tile" in new class names.
  - The global `button:not(.mng-item)` rule makes every button pill-shaped. Scope
    overrides under `#content`.
  - Hide `ModuleHeader` on these views so there are not two headers.

## Do not

- Do not commit.
- Do not change `design-mockups/prototype/` (the original prototype).
- Do not delete user data or reset the database.
- Do not touch other departments.

## Checks after every phase

- `npx tsc --noEmit` (ignore the existing `(marketing)` page errors)
- `npx vitest run` (all ~4,349 tests must pass)
- Open http://localhost:3405/administration, compare each page with the prototype
  at 1440px, no console errors.
- Two different users in two browsers: a record created by one appears for the other
  after reload.

## Added after enterprise ERP research (13 Dec 2026)

Design files: `15-Administration--records-new.html` (new) and `15-Administration--outgoing-new.html` (new button). Specs: `_build/specs_new/admin_new.py`.

**Records & Retention (new page, `/administration/records`, after Documents in the sidebar)**
- **File plan:** each record class has a code, examples, how long it is kept, what happens after (archive, destroy, review) and an owner.
- **Disposal review:**
  - When items reach the end of their time, the owner reviews them, then the Administration Manager.
  - If nobody answers within 14 days, the item moves to the next step.
  - Nothing is deleted by one person. A disposal certificate is kept.
- **Legal hold:**
  - A class or single items can be put on hold, for example for an insurance claim.
  - Items on hold cannot be deleted or changed by anyone, including admins, until the hold is lifted. Keep a log of who placed and lifted it.
- Records with no class are listed so someone classifies them.
- Paper archive scans keep every page, the same as purchase requests and invoices.

**Outgoing letters: Sign with UAE PASS**
- Add signing through UAE PASS (digital signature with hash signing, so the PDF stays inside FAC). Keep the existing QR check on signed letters.
- This needs a UAE PASS service-provider account. Plan only; ask the owner before building.

**Design review (ui-ux-pro-max)**
- Approve disposal, Place / Lift legal hold: show a confirmation dialog that says exactly what will happen, then a short success message.

**Research**

| Product or source | Taken from it |
|---|---|
| Microsoft Purview records management | Retention labels, file plan, multi-stage disposition review with auto-move after a set number of days, proof of disposal |
| UAE PASS developer docs | Digital signature and eSeal for government entities; hash signing for PDFs; signature verification API |

**Extra checks for Phase 6**
1. A record class reaching its end date → owner review → Administration Manager → destroyed → certificate saved.
2. An item on legal hold cannot be deleted, even by an admin.
3. A disposal step with no answer for 14 days moves on by itself.
