# Administration — page check (department 1)

Date: 13 Dec 2026. Design: `design-mockups/prototype-v2/15-Administration--*-new.html`.
Template: `AdminOutgoingV2.tsx`. Layout: shared `PageV2` inside `ProtoV2`.

Every rebuilt page keeps the ERP status names. Old screens are still in
`src/components/modules/Administration.tsx`, unreachable behind
`const LEGACY_VIEWS = false`, until the owner says they can be removed.
No route changed: the view ids are the same, so every old URL still opens.

## Data on the server first

| Data | Before | Now |
|---|---|---|
| Letters (in + out + FAC) | browser `adv_letters` / `admin_letters` | `admin_letters` (done before this work) |
| Meetings | browser `admin_meetings` | `admin_meetings` (done before this work) |
| Documents | browser `admin_docs` | `admin_documents` (done before this work) |
| **Meeting action items** | browser only (`admin_action_items`) | **`admin_action_items`** (new, additive). The hook seeds from the browser copy once, then reads and writes the server. |
| **Records file plan** | did not exist | **`admin_record_classes`** (new, additive). No sample rows: empty until the owner adds classes. |

New columns are additive only (`data TEXT`). No table, column or status was renamed.

## Page by page: old item → where it is now

### Incoming Letters (`/administration/incoming`, view `incoming`)
Files: `administration/AdminIncomingV2.tsx`, test `__tests__/AdminPagesV2.test.tsx`.

| Old item | Now |
|---|---|
| Register table (13 columns incl. sender, sender dept, reference, assignee, due, priority, attachments) | Table: Ref, Subject, From, Department, Assigned to, Reply due, Priority, Status. Sender reference, received date, type, waiting time, comment count in Drawer → More details |
| Filter by status | Status tabs (All + 6 real statuses) |
| Advanced 13-facet filter toolbar | **Gap:** chips (From / Department / Priority) are shown but only the search box filters. Multi-facet filter not rebuilt yet. |
| Sortable columns, page size | **Gap:** one list, no column sort, no paging. |
| Filtered Excel / PDF export | Excel (CSV) and PDF buttons on the page; whole current list, not a filtered subset |
| Per-letter print | **Gap:** print of one letter is not in the drawer yet. Use the old screen (still in code) until added. |
| Confidential letters hidden from staff | Kept: `isConfidential` rows are still filtered for non-managers |
| Approve / Reject / Return / Mark sent | Accept (→ Approved), Return (→ Returned for Correction), Reply (→ Sent), Close (→ Archived). Every one writes `auditTrail` |
| Register / Edit letter form | Kept: "Register letter" and "Open letter" open the existing `IncomingLetterForm` |
| Arabic labels and badges | **Gap:** the new page is English only (light mode, no Arabic yet). |

### FAC Official Letters (`/administration/fac-official`, view `fac-official`)
Files: `administration/AdminFacLettersV2.tsx`.

| Old item | Now |
|---|---|
| Full FAC letter editor (letterhead, templates, signature, QR) | Kept: "New official letter" opens the Compose screen on a blank letterhead at once, as the old ERP did (no form window; `newLetter="fac"`); the drawer's "Edit letter text" opens a letter the same way (`openLetterId`) |
| FAC folder list (letters tagged `FAC`) | Table filtered on the real `FAC` tag |
| Manager review list (`reviewOnly`) | Tabs by the six stages; Sign / Return in the drawer |
| Approve, Sign, Return | Confirm details (→ Pending Manager Approval), Sign (adds a signature), Return (→ Returned for Correction) |
| Management report / export | Excel (CSV), PDF (print) buttons on the page |
| Language field, template name | **Gap:** not shown; the letter record has no language column. Type is shown instead. |

### Pending Approvals (`/administration/approvals`, view `approvals`)
Files: `administration/AdminApprovalsV2.tsx`.

| Old item | Now |
|---|---|
| Pending letters (Pending Manager Approval, Resubmitted) | Rows in the page, with the same rule |
| Approve / Reject / Return for Correction | Same three decisions, written on the letter with history |
| Print All, per-letter print | PDF button prints the page; **Gap:** per-record print is not in the drawer yet |
| Embedded `OfficialLetters reviewOnly` approval list | Removed from the view; the FAC page and the letter editor cover the same letters |
| Pending documents | Added: documents in `Pending`/`Review` appear in the same list and can be approved, returned or rejected |
| Confidential letters | Hidden for non-managers |

### Meetings (`/administration/meetings`, view `meetings`)
Files: `administration/AdminMeetingsV2.tsx`.

| Old item | Now |
|---|---|
| Meeting calendar / history / action-items sub-views | One table with status tabs; **Gap:** the three sub-views are not rebuilt |
| New / Edit meeting form | Kept: "New meeting" and "Edit meeting" open the existing `MeetingForm` |
| Minutes of Meeting editor (7 tabs, workflow) | Kept: "Write minutes" opens `MinutesOfMeeting` |
| Status flow (Scheduled → Confirmed → … → Closed) | Send agenda, Write minutes, Approve minutes, Cancel — each writes `history` |
| Action items view (add/edit/done) | "Open action items" panel lists the real server rows with a Done button. **Gap:** full add/edit form for actions is not rebuilt; it lives in `MinutesOfMeeting` |
| Meeting report (print) | **Gap:** the old print report is not on the new page yet |
| Attendance, participants, room, organiser | Column or Drawer → More details |

### Documents (`/administration/documents`, view `documents`)
Files: `administration/AdminDocumentsV2.tsx`.

| Old item | Now |
|---|---|
| Document grid with type, size, folder, uploader, date, tags | Table; all of it in the drawer |
| Upload form | Kept: "Upload document" opens the existing `DocumentForm` |
| Print inventory, per-document print | **Gap:** print is page-level only (PDF button) |
| Download file | Kept: Drawer → Documents |
| Approve / publish | Approve and publish (→ Approved), Return (→ Pending), Archive |
| Valid until / Expiring tab | **Gap:** the document record has no expiry date, so no Expiring tab. Not invented. |

### Search & Reports (`/administration/reports`, view `reports`)
Files: `administration/AdminSearchV2.tsx`.

| Old item | Now |
|---|---|
| Six report cards (Correspondence Log, Approval Summary, Meetings, Documents, Department Performance, Export All) | Same six, in the "Standard reports" panel, same `exportReport` function |
| Search across letters | One search over letters (in and out), meetings and documents |
| Open a record from the list | "Open record" goes to the right screen |
| Saved searches, scheduled reports | **Gap:** not built (needs a server store; not in this department's data today) |

### Admin Calendar (`/administration/calendar`, view `calendar`)
Files: `administration/AdminCalendarV2.tsx`.

| Old item | Now |
|---|---|
| Month calendar with meetings | Month grid from the real meetings |
| Events typed by hand (browser `admin_calendar`) | Still read and shown, so nothing disappears from the view |
| Reply due / decision dates | Reply due dates from real incoming letters |
| New meeting | Opens the existing meeting form |
| Outlook subscription | **Gap:** not built |

### Records & Retention (`/administration/records`, view `records`) — new page
Files: `administration/AdminRecordsV2.tsx`, table `admin_record_classes`.

| Brief item | Now |
|---|---|
| File plan: code, examples, keep for, then, owner, items due | Table + "New record class" form |
| Disposal review (owner → Administration Manager, 14 days) | Approve disposal / Keep longer actions on the class; certificate number written |
| Legal hold | Place / Lift legal hold; a class on hold cannot be approved for disposal |
| Disposal certificate | `certificateNo` on the class, shown in the drawer |
| Items with no class | KPI "Without an owner" |
| 14-day auto-move, scanned paper archive | **Gap:** the 14-day timer and the scan archive are not built |

### My Budget (`/administration/my-budget`, view `my-budget`)
Not rebuilt in this pass. Still the existing `EnterpriseBudgetModule`. Its
design page is `15-Administration--my-budget-new.html`.

### Dashboard (`/administration`, view `dashboard`)
Not rebuilt in this pass. Still `AdminOverview`. The design page is
`15-Administration.html`.

### My Budget (`/administration/my-budget`, view `my-budget`)
Files: `administration/AdminMyBudgetV2.tsx`. Old screen: `EnterpriseBudgetModule` (still reachable at `?legacy`).

| Old item | Now |
|---|---|
| Department budget lines and their totals | Six KPI tiles: Budget 2026 · Spent · Committed · Left · Near the limit · Waiting on me, from the Administration rows in `finance_budgets` |
| Spend by line | "Budget lines · used so far" bars, % of each line spent + committed |
| Spending requests with supplier, amount, status | Table: Ref, Request, Budget line, Amount, Supplier, Waiting on, Waiting, Status |
| Approve / return / reject a request | Drawer actions, written to the request's history in `fin_wf_reqs_v2` |
| New request form | The design's form: Budget line (real active budgets), What, Amount (AED), Supplier, Why, Quotation |
| Budget transfer | Toolbar "Ask for a transfer" shown disabled with the reason (transfers live in Finance › Budgets) |

### Dashboard (`/administration`, view `dashboard`)
Files: `administration/AdminDashboardV2.tsx` on `ProtoDashboard module="administration"`.
Old screen: `AdminOverview` (kept in the code).

| Old item | Now |
|---|---|
| Active users, roles | Real, from `/api/auth/users` |
| Letters this month, letters to sign | Real, from the letters register |
| Access requests, locked accounts | "—" with "Not tracked yet" (no source in the ERP) |
| Needs my action cards | Letters-to-sign card real; the other three "—" with the reason |
| Letters handled chart | Real monthly incoming/outgoing counts, axis rescaled to the data |
| Module usage, daily active users | Subtitle "Not tracked yet" and a short note (no source) |
| Recent system activity | Real rows from the audit log |
| Upcoming deadlines | Real meetings in the next 14 days |
| Budget snapshot | Real Administration budget totals; panel hidden values left as the design's when there are no budget rows |
| Footer "Sample figures for layout review" | Removed — replaced with the product name |

### Checks

Design check (`scripts/design-match.mjs`, check server `127.0.0.1:3405`):

| Page | Result |
|---|---|
| Outgoing | 0 FAIL |
| FAC | 1 FAIL — "New form": the page's main button opens the Compose screen, not a form window (approved change; see the FAC table above) |
| Incoming | 0 FAIL, 7 SKIP — the browser used for the check has no incoming letters, so the table cell, status pill, row arrow, drawer and its parts were not measured |

The letter editor now keeps one stored layout version: `adv_field_pos` holds
`{ v, pos }`, and a saved layout from an older version is replaced by the new
defaults. Bump `FIELD_LAYOUT_VERSION` in `OfficialLetters.tsx` when a default
position changes.

- `npx tsc --noEmit` → 0 errors.
- `npx vitest run` → 4,406 passed (140 files).
- Department gate on the check server (port 3406, copied database with test records): **DONE 11 of 11**, 0 FAIL, 0 SKIP. See `docs/gates/15-Administration.md`.
- The check database and its test rows are made by `scripts/check-db-seed.mjs` into `%TEMP%\opencode\erp-check`; the live `data/erp.db` is never written.

## Letters: who may do what (checked on the server, 2026-12-28)

The rule is in `src/lib/letter-rules.ts`; `src/lib/letter-server.ts` applies it to every save of `admin_letters`.

- **Approve, return, reject, sign:** the approver named on the letter. With no name, a manager of Administration. The General Manager and system administrators always. Somebody covering for the approver may decide, and the letter says so.
- **Own letters:** nobody approves or signs a letter they wrote, except the General Manager.
- **Write, send for approval, register, send out:** Administration.
- **Order:** draft, approval, signature, sent. A letter cannot skip a step. Its text is fixed after approval until the approver returns it.
- **Names, dates and numbers** come from the server. Outgoing letters are `FAC-LTR-OUT-…`, incoming `FAC-LTR-IN-…`. An old incoming letter that got an OUT number shows its own number again.
- **Confidential letters** leave the server only for managers, the writer and the person who decides.
- **Late saves:** each letter has a save count (`rev`). A save made on an older copy is refused and the page shows the latest version.
- **Delete:** letters are archived, never deleted. "Clear All Letters" is gone.
- **Reminders** go to the named approver, never for incoming letters.

## Not done, needs the owner

1. Multi-facet filters, column sort and paging on the letter registers (old toolbar).
2. Per-record print in the drawer.
3. Meetings: the three sub-views and the print report.
4. Documents: expiry date, so the Expiring tab can exist.
5. Records: 14-day auto-move and the scanned paper archive.
6. Access requests, locked accounts, integrations, daily active users and module usage have no data source: the dashboard says "Not tracked yet".
7. Arabic labels in the new pages.
