# Administration: gap report (Phase 0)

Date: 13 Dec 2026. Spec: `docs/opencode-administration-brief.md`. Design: `design-mockups/prototype-v2/15-Administration--*-new.html`, specs `_build/specs_new/admin_new.py`.

## What already exists

| Part | State | Where |
|---|---|---|
| Letters, meetings and documents saved on the server | **Done** | `Administration.tsx` and `OfficialLetters.tsx` use `useServerDataset`. The `data` column exists on `admin_letters`, `admin_meetings` and `admin_documents` (`db.ts` ~996). |
| One letter store shared by both components | **Done** | Both components read the same server rows. |
| Shared page layout for rebuilt pages | **Done** | `src/components/proto-v2/PageV2.tsx`, `ProtoV2.tsx` (shadow root with the prototype CSS) and `types.ts` (`PageConfig`). Finance › Requests already uses it (`FinanceRequestsV2.tsx`). |
| Prototype CSS inside the app | **Out of date** | `proto-v2/generated/css.ts` is made by `scripts/gen-proto-v2-css.mjs`. It was generated before the 12 Dec fixes: 12px minimum, `#6B6464` text, wrapping table cells. It must be regenerated. |
| Delegation and escalation fields | Types only | `src/types/index.ts` ~97–103 has `delegatedTo`, `escalationLevel` and related fields. There is no screen or rule for them. |
| Letter editor (letterhead, templates, mail merge, signatures) | **Keep** | `OfficialLetters.tsx` (2,105 lines). The new list and drawer will open it for New and Edit. |

## Page by page

| Design page | Today | Gap |
|---|---|---|
| Outgoing Letters | Old tabbed screen inside `OfficialLetters` | Needs the new header, KPIs, chips, table and drawer. Map statuses to stages (Draft, Review, Signature, Dispatch, Sent, Returned). Needs the waiting time and the reminder/escalation badge. |
| Incoming Letters | Old screen | Same layout. Needs owner, reply-by date and "linked reply". |
| FAC Official Letter | `FACOfficialLetters` | Same layout. Keep its print. |
| Pending Approvals | Old list | Needs the new layout, the "covering for" note and the waiting badge. |
| Meetings | Old screen + `MinutesOfMeeting` | Needs the new layout. Keep the minutes editor. |
| Documents | Old screen | Needs the new layout. |
| **Records & Retention** | **Missing** | New tables are needed: record classes, holds and disposal steps (see below). |
| Search & Reports | Old screen | Needs the new layout. |
| Calendar | Old calendar | Needs the month grid and "Coming up" list. |
| My Budget | `EnterpriseBudgetModule` | Keep as it is; only the header needs to match. |
| Dashboard | Current dashboard | Last. |

## Features 1–5

1. **QR verify: not real today.** `generateQR` in `OfficialLetters.tsx` (~line 320) draws a 10×10 pattern from the letter text. It is not a real QR code, so a phone cannot read it, and it holds no secret.
   - **Plan:**
     - Store a random `verifyToken` on each signed letter.
     - Draw a real QR code that points to `/verify/<token>`.
     - Add one public route that returns only the number, date, recipient and whether the letter is valid.
   - Before adding the route, I will read the docs in `node_modules/next/dist/docs/`.
   - The app already has a QR library for assets ("QR asset tracking"); I will check it and reuse it rather than add a new one.
2. **Delegation / out of office:** only fields exist today. This will use the company-wide delegation from Organization once that is built. For now, a per-user "covering for" setting on letters.
3. **Reminders and escalation badge:** worked out from `auditTrail` timestamps.
   - Limits: 120 h, or 60 h for High and Urgent.
   - Reminders at 40% and 80%; escalated at 100%.
   - Only the badge for now; real reminder emails come later.
4. **Thread view:** add `threadId` to the letter `data` JSON. No new column is needed.
5. **Comments and @mention:** `comments` already exists. A mention adds a notification.

## Database changes (additive only)

- Letters: nothing new. `verifyToken` and `threadId` go in the `data` JSON. An index for token lookup comes later if needed.
- New `records_classes`: id, code, name, examples, keep_for, then_action, owner, status, data.
- New `records_holds`: id, class_id or item ref, reason, placed_by, placed_at, lifted_by, lifted_at.
- New `records_disposals`: id, class_id, items, step, decided_by, decided_at, certificate.
- Register the new tables in `src/lib/table-access.ts`. Administration and the GM can write; owners can read.

## Order I will build in

1. Regenerate the prototype CSS so the app uses the latest design fixes.
2. **Outgoing Letters** on `PageV2` with real letters. Then stop and show you.
3. The real QR and the public verify page.
4. The other pages, then Records & Retention, then the dashboard.

## Questions for the owner

1. QR verify page: should it be open to anyone with the link? It will show only the number, date, recipient and valid or not valid.
2. UAE PASS signing: does FAC already have a UAE PASS service-provider account? If not, it stays a plan.
3. Retention periods (for example 7 years for finance vouchers) are samples. Who gives the real file plan: Administration or Legal?
