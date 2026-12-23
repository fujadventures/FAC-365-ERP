# Marketing department (V2)

Date: 2026-12-22 · Branch: pc-backup · Status: **live on 3404 since 2026-12-22** (backup `data/backups/pre-deploy-2026-12-22b`)

Designs: `docs/design/09-Marketing/`. All 12 inner pages run on `PageV2` (Settings has its own form layout).
Pages live in `src/components/modules/marketing/*V2.tsx`; what they share is in `useMarketing.tsx`.

| Page | Route | Changes go to |
|---|---|---|
| Campaigns | `/marketing/campaigns` | `/api/marketing/campaigns` |
| Content & Social | `/marketing/social` | `/api/marketing/content` |
| Inbox & Reviews | `/marketing/inbox` | `/api/marketing/inbox` |
| Audiences & Consent | `/marketing/audiences` | `/api/marketing/audiences` |
| Leads & Groups | `/marketing/leads` | `/api/marketing/leads` |
| Marketing Requests | `/marketing/requests` | `/api/marketing/requests` |
| Media & Brand | `/marketing/gallery` | `/api/marketing/media` |
| Spend & Budget | `/marketing/expenses` | `/api/marketing/spend`, `/transfers` |
| Partners & Influencers | `/marketing/vendors` | `/api/marketing/partners` |
| Approvals | `/marketing/approvals` | the register's own route |
| Reports | `/marketing/reports` | `/api/marketing/reports` |
| Settings | `/marketing/settings` | `/api/marketing/settings` |

`GET /api/marketing` loads one snapshot for every page. Old addresses still open: `/marketing/calendar`
shows Content & Social, `/marketing/budget` shows Spend & Budget.

Rules used by the server and the screens: `src/lib/marketing-rules.ts`. Handlers: `marketing-commands.ts`.
Access, storage and the snapshot: `marketing-server.ts`. Each change is one transaction, one audit line and
one `marketing_activity` line. New tables: `marketing_records` (one JSON row per record) and `marketing_files`.
The older Marketing tables got a `data` column. Nothing was removed from the database.

## Rules

- Money: reserved at approval, committed when Finance issues the LPO, spent when Finance pays the invoice.
- A campaign or expense cannot be approved without free money on its budget line.
- New money comes from the active Marketing budget in Finance, through "Request budget transfer". Finance approves it.
- The Marketing Manager decides first. A campaign above the Settings amount (AED 50,000) then goes to Finance.
- Nobody decides their own record. Only the Super Admin may.
- A post needs both captions, media and its rights before it can be sent for approval.
- An audience goes live only when every contact has proof of consent. Unsubscribing removes a person from all audiences.
- Leads: a quote comes before Won, and Lost needs a reason.
- The generic `/api/data` route can read the Marketing tables but not change them.

## Different from the design

- The campaign form has a "Budget line" field; the money check needs it.
- The ERP is not connected to social or review sites. Ratings and followers are typed in with "Monthly figures",
  and post results are saved by hand.
- The ERP sends no email. "Ask guests for a review" opens the user's own mail program.
- Reports are downloaded, not emailed. A scheduled report shows "Due" until someone runs it.
- An audience in approval is counted under "Needs review".

## Shared fixes

- Row buttons in every V2 table: the icon is now in the centre of its circle (`tableCss.ts`).
- `Bars` (Projects and Marketing panels): bars in one panel start and end at the same place.
- `PageV2` got multi-select fields, file fields in question windows, video upload and pages without an "All" tab.

## Before first use

- Finance must add an active Marketing budget for the year. The live database has none, so no campaign can be approved yet.
- The Marketing Manager is the only Marketing login. Their own records need the Super Admin until a second Marketing user exists.
- Campaign MC-0001 was made before V2. It needs a goal, target, audience, channel, budget line and brief before approval.

## Checks (2026-12-22)

- `npx tsc --noEmit` clean. vitest: 46 failed / 4645 passed, the same 46 names as the baseline.
- Production build passes (separate folder).
- Browser, copy database: every page compared with its design; the main forms and row actions of every register
  run as Super Admin, Marketing Manager and Finance Manager. No text under 12px, no contrast fault, no overflow.
- LPO, invoice and "Paid" are covered by `MarketingApi.test.ts`, not by a browser run.
