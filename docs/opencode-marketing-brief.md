# Marketing department: rebuild brief (for OpenCode)

Read this whole file before changing anything. Work in phases, in order. After each phase, run the
checks at the bottom, then stop and report. Do not commit.

## Goal

Make the real ERP Marketing section look **exactly** like the approved design and work with real saved data.
The real ERP already has most of the data. Keep it and reuse it:
- **Tables** (`src/lib/db.ts`):
  - campaigns, social_posts, social_accounts
  - marketing_requests, marketing_media, marketing_budgets, marketing_expenses, marketing_approvals, marketing_vendors, marketing_settings, marketing_activity
  - crm_leads, crm_opportunities, crm_quotes
  - surveys and the survey_* tables (visitor survey)
- **Views:** `src/components/modules/marketing/*View.tsx` and `MarketingManagement.tsx`. Keep their logic and change only how they look.
- **Event Management stays under Marketing** as it is now. Do not copy Events pages into Marketing; a campaign only links to an event.

## Approved design: the source of truth

| What | Where |
|---|---|
| Pages with the sidebar | http://localhost:3491/09-Marketing.html, then the sidebar. Built files: `design-mockups/prototype-v2/09-Marketing--<page>-new.html` |
| The same pages, self-contained | Desktop folder `erp design/09-Marketing/` (copy given by the owner) |
| Specs: columns, KPIs, chips, filters, buttons, forms, flows, drawer fields | `design-mockups/prototype-v2/_build/specs_new/marketing_more.py` |
| Template CSS/JS | `design-mockups/prototype-v2/assets/base.css`, `v2.css`, `v2.js` |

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

## Pages: 11 old pages become 11 new (+ Settings)

| # | Page | Route (proposal) | Design file | Replaces |
|---|---|---|---|---|
| 1 | Dashboard | `/marketing` | `09-Marketing.html` (original, keep) | dashboard |
| 2 | Campaigns | `/marketing/campaigns` | `--campaigns-new` | campaigns |
| 3 | Content & Social | `/marketing/social` | `--content-new` | social, content calendar |
| 4 | Inbox & Reviews | `/marketing/inbox` | `--inbox-new` | new page |
| 4b | Audiences & Consent | `/marketing/audiences` | `--audiences-new` | new page; consent table is new |
| 5 | Leads & Groups | `/marketing/leads` | `--leads-new` | new page; crm_leads / crm_quotes already exist |
| 6 | Marketing Requests | `/marketing/requests` | `--requests-new` | requests |
| 7 | Media & Brand | `/marketing/gallery` | `--media-new` | gallery |
| 8 | Spend & Budget | `/marketing/expenses` | `--spend-new` | expenses, budget |
| 9 | Partners & Influencers | `/marketing/vendors` | `--partners-new` | vendors |
| 10 | Approvals | `/marketing/approvals` | `--approvals-new` | approvals |
| 11 | Reports | `/marketing/reports` | `--reports-new` | reports, visitor survey results |
| + | Settings | `/marketing/settings` | old page, keep | settings |

Old routes must redirect to their new page. Read `MERGED` in the specs file for the mapping.

## New features the design adds (all must really work)

**Campaigns**
- Each campaign has a goal (bookings, event sign-ups, leads, awareness) and a target number set at approval.
- A tracking link (UTM) is made when the campaign is approved. Bookings that come in through it are counted against the campaign.
- Cost per booking and return on spend (booking value ÷ spend).
- "Bookings by channel" and "Goal reached" panels.
- Approval: Marketing Manager → Finance when the budget is over AED 50,000 (sample threshold; read it from Settings).
- "Copy last year" makes a draft from an old campaign.
- "Close with report" makes the results report.

**Content & Social**
- One calendar for posts, emails and website items, from idea to published.
- English and Arabic captions are both required.
- Every post needs the Marketing Manager's approval before it is scheduled.
- Media rights must be chosen. A guest photo needs saved permission.
- Reach and engagement are saved after publishing (entered by hand or imported).

**Added after checking enterprise ERP marketing (SAP, Oracle, Microsoft, Salesforce)**
- **Fund check (SAP Marketing Funds Management):** money moves reserved → committed (LPO) → spent. A campaign reserves its budget when planned and cannot be approved if the budget line has no free money. Spend page shows a "Reserved" chip, "Reserved" and "Free to use" KPIs, and a "Money stage" field.
- **Campaign journey (Oracle Eloqua campaign canvas, Dynamics journeys):** each campaign keeps its steps (ad → page → booking; reminder after 2 days to people who did not book). Start with a written list of steps; a drag-and-drop canvas is not needed now.
- **Spend pacing (Salesforce Marketing Cloud Intelligence):** planned vs actual spend to date: "On plan" or "x% ahead of plan".
- **Booking value and attribution model:** booking value per campaign; button to switch the attribution model (last touch, first touch, split). Start with last touch.
- **Lead score (Oracle Eloqua, Dynamics lead scoring):** score 0–100 from how well the lead fits the ideal profile plus what they did (emails opened, pricing page visits). Shown as "Hot · 86", "Warm", "Cold", with a "Hot" chip and a "Why this score" field. Rules are set in Settings; no AI needed.
- **Calendar compare (SAP marketing calendar):** "Compare with last year" on the content calendar.
- **Audiences & Consent (Dynamics 365 Customer Insights):** saved audiences built by rules, refreshed nightly; consent per topic (offers, events, newsletter); unsubscribe removes the person from every audience at once; an imported list without proof of consent is blocked.

**Inbox & Reviews (new)**
- Messages, comments and reviews from every channel in one list. Start with hand entry and import; live channel connections are a later phase.
- Each message has a feeling (positive, negative, question), an owner and a waiting time.
- "Send to team" makes a ticket for the department that can fix it (Destinations, IT, Admin).
- Saved replies.
- Goal: answer every negative review and about half of the positive ones. Show the answered rate per feeling.
- Google and TripAdvisor rating entered monthly.

**Leads & Groups (new)**
- School, corporate, club and hotel partner enquiries: New → Contacted → Quote sent → Won or Lost.
- Lost needs a reason.
- "Create booking" makes the booking when a lead is won.
- Where the lead came from (campaign or channel).

**Marketing Requests**
- Work for other departments with versions (v1, v2 …) and feedback in one thread.
- Hours spent and designer load.

**Media & Brand**
- Rights type and rights end date for each asset.
- A warning 60 days before rights end, and a red note when an expired asset is still used.
- People in the photo: model release or staff consent.
- Brand kit (logos, colours) for other departments to download.

**Spend & Budget**
- Budget lines with spent, committed (open LPOs) and left.
- Each expense is linked to a campaign and a budget line.
- Chain: Marketing Manager → Finance → LPO → paid. Use the existing Finance LPO flow; do not build a new one.

**Partners & Influencers**
- Agencies, media, printers, production and influencers.
- Results of each job (reach, bookings by code) and a rating.
- Influencer posts must show "#ad"; record it.
- Contract end warning.

**Approvals**
- Campaigns, posts, media, expenses and event proposals in one list, with the full chain shown in the drawer.

**Reports**
- Campaign results, channel performance, spend vs budget, reviews and feeling, visitor survey (would you recommend us, 0–10), and audit trail.
- Scheduled reports by email.

## Research behind the new features

| Product or practice | Features taken from it |
|---|---|
| HubSpot Marketing Hub | Campaigns with results in one place, multi-touch attribution, one social inbox |
| Hootsuite, Sprinklr | Unified inbox, saved replies, approval steps for posts, rights for guest content |
| SAP Marketing (funds management, marketing calendar, spend planning) | Reserved → committed → spent, fund check before approval, calendar compare |
| Oracle Eloqua / Fusion | Campaign canvas (journey steps), lead scoring against an ideal profile, revenue back to campaigns |
| Microsoft Dynamics 365 Customer Insights – Journeys | Segments, consent by topic, lead scoring, journeys |
| Salesforce Marketing Cloud Intelligence | Planned vs delivered spend (pacing), attribution models |
| Review-response research (Cornell / Revinate, hotels) | Answer every negative review and about half of the positive ones; reply fast. Evidence is from hotels; check it fits attractions |

## Phases (stop after each)

0. Read and plan. Write `docs/marketing-gap-report.md` in the same format as the Assets gap report:
   - for every design element: works, different, or missing
   - database changes (additive only)
   - API routes
   - KPI formulas (cost per booking, return on spend, answered rate, win rate)
   - questions (for example: where booking value comes from, which threshold Finance wants)
1. Data and API:
   - campaign goal, target and tracking link
   - inbox messages and saved replies
   - lead stages, lost reason, create booking
   - media rights end and consent
   - request versions
   - partner job results
   - fund reservation and money stage
   - lead score rules
   - audiences (rules, refresh) and consent per topic, unsubscribe list
2. Routes, sidebar, redirects and the page shell.
3. Campaigns, Content & Social, Inbox & Reviews.
4. Audiences & Consent, Leads & Groups, Marketing Requests, Media & Brand.
5. Spend & Budget, Partners & Influencers, Approvals, Reports, and the Dashboard data.
6. Final check (end-to-end flows below).

## Rules

- Brand palette only: #A75623, #5E5555, #4A4A33, #004D72, #D3D1C5, #252525; critical #8E2A1F.
- Minimum text 12px, contrast 4.5:1, inline SVG icons, no emoji.
- Light mode first; do not work on dark mode now.
- Read `node_modules/next/dist/docs/` before using any Next.js API that this repo has not used yet.
- Database changes must be additive only; never drop or rename. Do not change `design-mockups/`. Do not commit.
- The design's sample rows are examples only. Show real data, and show the standard empty state when there is none.
- Do not connect to real social media or review sites in this work. Hand entry and import only.

## Checks after each phase

- `npx tsc --noEmit` and `npm test -- --run` pass.
- Each page at 1440px next to its design file: same header, KPIs, panels, chips, columns and drawer. List every difference and fix it.
- No text under 12px, no horizontal scroll, no console errors.
- End-to-end flows (Phase 6):
  1. New campaign over AED 50,000 → Marketing Manager → Finance → Live → tracking link → a booking through it is counted → close with report.
  2. Post without Arabic caption cannot be sent; with both → approval → scheduled → published → reach saved.
  3. Negative Google review → send to Destinations → ticket made → reply → answered rate goes up.
  4. School lead → quote → won → booking created; a lost lead needs a reason.
  5. Media asset whose rights ended → red note → renew or archive.
  6. Expense → Marketing Manager → Finance → LPO → paid → budget line "left" goes down.
  7. Campaign asks for more money than the budget line has free → cannot be approved; after approval the money shows as reserved, then committed, then spent.
  8. A guest unsubscribes → removed from every audience → the next campaign does not send to them.
  9. Lead opens emails and visits the pricing page → score goes up → shows under "Hot".
  10. Every chip's count equals the rows shown when it is clicked.
