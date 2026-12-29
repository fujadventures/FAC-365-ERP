# Administration department (V2)

Date: 2026-12-29 · Branch: claude/affectionate-sagan-h1yg9b · Status: **built and checked, not live yet**

The owner approved this layout on 2026-12-28 (23 images): seven pages in the sidebar, every page with a tab bar, six KPI cards,
working panels and the table. The General Manager approves and signs every letter. The plan is
`docs/superpowers/plans/2026-12-28-administration-seven-pages.md`. The older HTML designs in folder `15-Administration` stay the
reference for the tables and KPI cards.

| Page | Tabs and addresses under `/administration` |
|---|---|
| Manager's desk | Today `/desk`, Approvals `/approvals`, My directives `/my-directives`, Dashboard (the front page, unchanged) |
| Letters | All `/letters`, Incoming `/incoming`, Outgoing `/outgoing`, FAC official `/fac-official`, Write `/write`, Templates and contacts `/templates`, Codes and automation `/codes` |
| Meetings & committees | Meetings `/meetings`, Meeting record `/meeting-record`, Actions `/actions`, Committees `/committees`, Rooms `/rooms` |
| Directives & decisions | Follow-up `/directives`, Decisions `/decisions`, Circulars `/circulars`, By department `/by-department` |
| Calendar & visitors | Calendar `/calendar`, Appointments and visitors `/visitors`, Rooms `/room-plan`, Travel and invitations `/travel` |
| Documents & records | Library `/documents`, Contracts and licences `/contracts`, Records and retention `/records`, Search and reports `/reports` |
| Budget | Overview `/my-budget`, Requests `/budget-requests`, Transfers `/transfers`, Next year `/budget-plan` |

Older addresses still open. The pages are in `src/components/modules/administration/desk/`; the shared layout is
`src/components/proto-v2/desk.tsx` with `deskCss.ts`. `PageV2` still draws every table, form, filter and drawer.
The older `Admin*V2.tsx` pages stay in the code until the owner says they can go.

## Data

- `GET` and `POST /api/office`: one snapshot, one change at a time (`office-server.ts`, `office-commands.ts`, rules in `office-rules.ts`).
  Tables `office_records`, `office_files` and `office_reads` are new; nothing was removed.
- Letters, meetings and documents stay in their old tables behind `/api/data`; the letter rules are in `letter-rules.ts`.
- Every record has a code from one yearly series: `FAC-LTR-OUT-2026-00001`, `FAC-DIR-…`, `FAC-CIR-…`, `FAC-DEC-…` and so on.
- `office-jobs.ts` runs the automation. Each rule can be switched off on Codes and automation.

## Rules

- Only the General Manager approves, signs or returns an outgoing letter, a circular or a decision. During an absence the chosen cover does it,
  never for a letter that person wrote.
- The General Manager or the Administration manager writes the instruction of an incoming letter, with copies to other departments.
- Signature, stamp and QR code are put on a letter by the server when it is signed, and each use is in the log.
- A directive is closed only by the person who gave it. A room is given once. Records are destroyed only by two people and never on legal hold.
- Search, lists and the room plan hide confidential letters and meetings from people who may not read them.
- The budget figures are for managers. Staff can ask for money and see their requests; the page says so.
- Finance checks a spending request, the General Manager approves it, Finance orders and pays.
- People of other departments see circulars, work asked from them, visitors to answer and published documents on
  **My approvals** (`/approvals-inbox`, `organization/FromAdministration.tsx`).

## Left out, on purpose

Sending e-mail, reading scans, AI help, UAE PASS and scheduled reports. The QR check works inside the centre's network only.

Arabic: `src/i18n/administration-ar.ts`. Tests: `OfficeApi`, `LettersApi`, `AdministrationArabic`, `AdminPagesV2`, `AdminOutgoingV2`.

## Look (owner, 29 December 2026)

- KPI cards are the same component as on every other page (`src/components/proto-v2/KpiRow.tsx`): icon, label,
  figure, note and dot. No small charts in them.
- Cards are solid white. Buttons, Excel and PDF are the ones of the other pages.
- No blue surfaces inside the page: orange marks what is chosen or pressed, green and grey the rest. Thin line
  icons keep the colour they have on every page. The sidebar is not changed.
- Records: "Life of a record" in six coloured tiles. Budget: "Where the money is" in thick bars with the amounts.
  Search and reports: the standard reports in tiles, saved searches under the search box.
