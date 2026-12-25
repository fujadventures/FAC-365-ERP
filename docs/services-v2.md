# Services department (V2)

Date: 2026-12-24 · Branch: pc-backup · Status: **live since 2026-12-24** (commit e906623)

Designs: folder `16-Services` of the approved "erp design" folder. The 9 inner pages run on `PageV2`.
Pages live in `src/components/modules/services/*V2.tsx`; what they share is in `useServices.tsx` and `parts.tsx`.

| Page | Route | Changes go to `/api/services/` |
|---|---|---|
| Permits & Licences | `/services/permits` | `permits` |
| Inspections & Violations | `/services/inspections` | `inspections` |
| Tourism Operators | `/services/tourism` | `operators` |
| Guide Licences | `/services/guides` | `guides` |
| Fees & Payments | `/services/fees` | `fees` |
| Government Requests | `/services/government` | `government` |
| Complaints & Feedback | `/services/complaints` | `complaints` |
| Service Performance | `/services/performance` | `performance` |
| My Budget | `/services/my-budget`; Finance opens it from its own menu (module `services-my-budget`) | `budget` |

`GET /api/services/pages` loads one snapshot for every page. Older addresses still open: the map is `SERVICE_OLD_VIEWS` in
`src/data/services-navigation.ts`. `/permit/<code>` is public: it answers only for the random code of one certificate or guide card,
through `GET /api/services/verify`, and never shows a phone number, an email or an ID number.

Code: rules in `src/lib/services-rules.ts`, seats, access and snapshot in `services-server.ts`, permits and fees in `services-permits.ts`,
operators and guides in `services-holders.ts`, government and complaints in `services-desk.ts`, daily alerts in `services-jobs.ts`.
New tables and columns are additive. No table and no record was removed.

## Rules

- A permit goes: application, document check, Services Manager, invoice paid, issued. It is not issued before Finance records the receipt.
- Services asks for a draft invoice. Finance posts it and records the money. A fee of 0 issues the permit without an invoice.
- Nobody approves what they sent. While there is no Services Manager login, the organisation manager holds that seat.
- A site fine is one record, in Destinations. A second person confirms it there before Services asks for its invoice.
- Two serious violations in 12 months open a suspension review; the manager decides.
- A blocked operator cannot apply or renew. A guide licence pauses by itself when first aid or the licence ends.
- A complaint from the Marketing inbox is the same record on both pages. The reply is due in 3 working days.
- A government reply is a letter in Administration, and the request is answered when that letter is sent.
- A renewal is a new permit linked to the old one. Notices are due 60, 30 and 7 days before the end.
- A refund is asked by Services and confirmed by Finance, which gets a draft credit note. A permit whose fee is refunded is suspended and cannot be made valid again.
- A budget change passes the Services Manager, Finance and the General Manager.
- Old rows are never guessed: what was not written shows "Not recorded", "Not measured" or "—".

## Also changed outside Services

- **Every table (shared):** a delete was lost when the browser page was closed or reloaded within the 8 seconds of Undo. It is now saved.
- **Finance:** the code that makes a draft invoice and a customer code moved to `ar-draft.ts`, so Services uses the same one. A receipt also marks the site fine of that invoice as paid.
- **Destinations:** a site fine can come from a Services inspection and be paid through its invoice (`destination-fines.ts`).
- **Marketing:** a message sent to the Services team opens there as the same record; closing it there closes it in the inbox.
- **Approvals inbox:** permits, guide licences, suspension reviews, budget transfers and refunds of Services appear there.
- **Training:** the certificate drawing also accepts the words of a permit.
- **Letters:** a letter drafted from Services or Exploration took two numbers, so the message and the register differed. It now keeps one.
- **Names:** companies and guides on Services pages keep their capitals; the brand's sentence case no longer changes them.
- `/api/data` refuses direct writes to the Services registers, so every change passes the rules above.

## Open points for the owner

| Point | Effect until it is decided |
|---|---|
| Fee schedule and VAT treatment | The manager types the fee and VAT at each approval |
| Grace period after expiry | 0 days |
| Documents for each permit type, and service times | The lists and times from the approved design are used |
| Destinations has no sites yet | Sites are typed by hand and the map stays empty |
| No Services Manager login | The organisation manager approves |
| No web address that a phone can open | Certificates and guide cards print without a QR code |
| No operator portal and no online payment | Invite to portal is disabled, and online shares show "—" |
| No Finance budget for Services | My Budget shows AED 0 |
| 18 old permits have no type, sites or permit number | They show "Not recorded"; the team can complete them at renewal |

## Checked

- Type check, a separate production build, and the full test suite: 4936 passed, the same 46 known failures, none new.
- On a copy of the database, in the browser: all 9 pages next to the design files, and these flows from start to end: permit to
  certificate with the real Finance posting and receipt, inspection to fine to invoice, suspension, operator, guide, government letter,
  complaint from Marketing, happiness meter, budget transfer, refund, fee schedule, renewal and renewal notice of an old permit, delete.
- The public check page without a login, at phone width.
- 25 Dec 2026, on an empty test database with made-up records: filming, event and draft permits, the event certificate, every Reject button
  (permit, guide, budget transfer, refund), and all 9 pages in Arabic. Fixed: in Arabic the form window went under the sidebar and dates read
  "Dec 2026 31" (both in the shared `ProtoV2.tsx`, so in every department), and returning or rejecting a permit or a guide showed no message.
- 25 Dec 2026, in the browser on a temporary database: operators (add, check, new documents, block), inspections (plan, pass, fail, warning, fine, suspension review, follow-up), complaints (log, investigate, link, reply, pass on, close, happiness meter), government requests (assign, reply letter, answered) and the printed inspector route.
- Arabic: the words of the nine Services pages are in `src/i18n/services-ar.ts`. `SERVICES_AR` is used only on `/services` pages; `TEMPLATE_AR` (page template and menu) is used everywhere. Names, notes and history lines stay as they were typed or saved. **Open: a person who reads Arabic must check the wording before it goes live.**
- Not run in the browser: the printed inspector route.
