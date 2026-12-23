# Events department (V2)

Date: 2026-12-23 · Branch: pc-backup · Status: **live on 3404 since 2026-12-23** (backup `data/backups/pre-deploy-2026-12-23a`)

Designs: `docs/design/10-Events/`. All 11 inner pages run on `PageV2` (Settings has its own form layout).
Pages live in `src/components/modules/events/*V2.tsx`; what they share is in `useEvents.tsx`.

| Page | Route | Changes go to |
|---|---|---|
| All Events | `/events/all` | `/api/events/events`, approval through `/api/events` |
| Event Workspace | `/events/workspace?event=<id>` | `/api/events/tasks`, `/events`, `/notes` |
| Event Requests | `/events/requests` | `/api/events/requests` |
| Registrations & Check-in | `/events/registrations` | `/api/events/registrations` |
| Venues & Bookings | `/events/venues` | `/api/events/venues` |
| Vendors & Purchasing | `/events/vendors` | `/api/events/purchases` |
| Budget & Sponsors | `/events/budget` | `/api/events/budget` |
| Safety, Permits & Risk | `/events/safety` | `/api/events/safety` |
| My Approvals | `/events/approvals` | the register's own route, Event Finance |
| Reports & Feedback | `/events/reports` | `/api/events/reports` |
| Settings | `/events/settings` | `/api/events/settings` |

`GET /api/events/pages` loads one snapshot for every page. Every older address still opens: the map is
`EVENT_OLD_VIEWS` in `src/data/event-workspace-navigation.ts` (for example `/events/planning` opens the workspace).
`/events/budget?event=<id>&finance=1` opens the existing Event Finance screen of one event.

Rules: `src/lib/events-rules.ts`. Handlers: `events-commands.ts`. Access, storage and snapshot: `events-server.ts`.
New tables and columns are additive (`ensureEventsSchema` in `db.ts`). Nothing was removed from the database.

## Rules

- An event passes the Marketing Manager, the Finance Manager (prepares the budget) and the Main Manager (releases it).
- Nobody decides an event, proposal or cash advance they raised themselves, the Super Admin included.
- Preparing a budget and verifying a cash advance belong to a Finance Manager, not to an administrator.
- An event goes live only when every permit is approved, every high risk has a control and the weather check is not No-go.
- A purchase needs three quotes or a reason. Above the Settings amount (AED 50,000) the Main Manager also decides.
- A full event keeps a waitlist. A cancelled place goes to the next guest who fits.
- Check-in needs a paid ticket and a signed waiver, once per ticket.
- A venue cannot be booked twice for the same days, set-up days included.
- Every department can send an event proposal and sees only its own.
- The generic `/api/data` route can read the event tables but not change them.

## Different from the design

- The ERP sends no SMS or email. Reminders, tickets and surveys open the user's own mail program.
- There is no live weather feed. The official forecast is typed in with a Go or No-go.
- Check-in uses a USB or Bluetooth scanner, or typing. The ERP's security policy blocks the camera.
- Ticket and sponsor income is recorded for the event but is not posted to Finance.
- A survey uses an outside link or paper. Staff add the replies.
- Scheduled reports are downloaded by a person; the ERP does not email them.
- The Finance review and amount limit in Settings apply to purchases only, as the page says.

## Shared fixes

- KPI cards on every V2 page: long labels are no longer cut, and greyed-out buttons and fields now look disabled.
- The step line in a detail drawer fits seven steps.
- Finance · Event Finance: every open event was shown as "Settlement". The real stage is shown now, with the event
  number instead of the long internal ID, and a link can open one event (`?legacy&event=<id>`).

## Before first use

- There is one Events login (Employee) and one Marketing Manager. Events the Marketing Manager raises need another approver.

## Checks (2026-12-23)

- `npx tsc --noEmit` clean. vitest: 46 failed / 4649 passed, the same 46 names as the baseline.
- Production build passes (separate folder).
- Browser, copy database: all pages opened as Events employee, Marketing Manager, Main Manager and Super Admin; Finance
  sees Requests and Approvals only. One event was taken from proposal to post-event report through the screens
  (the Finance allocation itself was sent straight to its API). No text under 12px, contrast fault or overflow.
- Paying an LPO in Finance and the "Settled" stage are covered by rule tests, not by a browser run.
