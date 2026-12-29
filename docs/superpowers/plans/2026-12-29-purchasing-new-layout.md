# Task: new layout and features for the Purchasing page

For the coding assistant (OpenCode or Claude). Read `CLAUDE.md`, `AGENTS.md` and the "Purchasing" part of `docs/finance-v2.md` first.

Picture of the goal: `docs/design-proposals/finance/purchasing-new-features.png` (the page) and `purchasing-one-request.png` (one request open). If you cannot see pictures, this text is enough. All names and amounts in the pictures are invented: never copy them into the code.

## Rules
- Work on branch `claude/affectionate-sagan-h1yg9b`. One assistant at a time on these files.
- Do NOT change: colours, button looks, KPI cards, tabs, sidebar, header, fonts. No new CSS colours. Use only `Card`, `Lines`, `Nothing`, `Board`, the strip and the other pieces of `src/components/proto-v2/desk.tsx`, and the classes already in `deskCss.ts`.
- Real data only. A card with no data shows `Nothing` with one helpful sentence. Never write an invented number or say the ERP did something it did not do.
- Do not remove a step that exists: every action in the `actions` list of `Purchasing.tsx` stays.
- Server rules stay on the server (`actionsFor` in `src/lib/purchasing-server.ts`). The page only shows what `can` allows.
- Never write to the live `data/erp.db`, never touch port 3404 or `run-erp-3404.ps1`, never build into `.next`. No deploy. No push to `pc-backup-llgaxc`.
- Do not delete, stash, reset or merge anything. Do not commit files you did not make.

## Files
- Page: `src/components/modules/finance/purchasing/Purchasing.tsx` (view `finreq`, function `requests()`)
- Rules: `src/lib/purchasing-rules.ts` · Server: `src/lib/purchasing-server.ts`, `src/app/api/finance/purchasing/route.ts`
- Tests: `src/__tests__/**/Purchasing.test.ts`

## Step 1: order of the Requests tab (page only)
From top to bottom:
1. Head: Customise, Refresh, Excel, PDF, then the orange **New request** button. Today that button stands in the toolbar of the table: move it to the head (`buttons` of the `DeskProvider` value, `primary: true`). It must open the same form (use `config.start` with `form` and a new `key` each time).
2. Tabs (no change). 3. The six KPI cards (no change).
4. Strip **"Done by the ERP today"** (`strip` of the `DeskProvider`; see how the Administration pages fill it). Show only what is true, counted from the rows: possible split purchases (`split`), late deliveries (`late`), purchases with 3 prices compared, over budget. Leave out a part that is 0. Reminders and messages to suppliers do not exist yet: do not show them until they are built.
5. Cards, in a `dk-g` grid of 12:
   - Row 1: **Start a request** (`s8`) and **Look at these first** (`s4`, the existing `care` list with a button "Open")
   - Row 2: **Compare the prices** (`s8`) and **Budget left** (`s4`)
   - Row 3: **Who approves**, **Coming this week**, **This year** (`s4` each)
6. **All requests** table, at the BOTTOM. The owner asked for this order.

The board "Where everything is" goes into the table card: a small switch Table / Board (`dk-seg`). Keep the `Board` component and its columns.

## Step 2: the cards
| Card | Content | Data |
|---|---|---|
| Start a request | Six buttons `dk-start` in `dk-3`: Buy something, Pay a bill, Petty cash, Pay me back, Buy an asset, Same as last time | The first five open the New request form with `type` filled in: Purchase, Supplier invoice, Petty cash, Payment request, Asset purchase (labels from `REQUEST_TYPES`). "Same as last time" lets the person choose one of their old requests and fills the form with `valuesOf(row)`. Keep **New requisition** and **Department purchase** reachable, as two small buttons in the head of this card |
| Compare the prices | The open purchase with the most quotations: a small card for each price with Lowest price, Quickest, or "AED … more", supplier, price, days, warranty | `compareQuotes(row.quotes)`. "Choose" only if `row.can` has `quote`; otherwise only show |
| Budget left | A bar (`dk-hb1`, `dk-pb`) for each active budget: name, share used, AED left. Orange from 80%, red from 100% | `budgetsOf(db)` in the route already works out `available`. Send `department`, `total`, `available` too, only to Finance (`finance`). For others hide the card |
| Who approves | The steps: Finance checks, the manager approves, Finance orders | No amounts. The limits 5,000 and 50,000 are not confirmed by the owner and not enforced |
| Coming this week | Orders with a delivery date in the next 7 days, and the late ones in red | `lpo.deliveryDate`, `late` |
| This year | Below the highest price (sum), average days from request to LPO, number of finished purchases | Count from the rows. Leave a line out if it cannot be counted |

## Step 3: table and drawer
- New column **Next step**, last before the eye button: a small button with the first step of this person (`mine(row)`, words from `NEXT`), orange if it is theirs. Without a step: a dash. It opens the row's own action window, so no rule is skipped. If `PageV2` cannot draw a button in a column, add ONE optional field to its config; pages that do not use it must look the same as before.
- Under "What is needed", a small red line for late, over budget or maybe split.
- Drawer, on top of Details (`detailTop`): **What happens next**, one simple sentence made from `stage`; below it **Checked by the ERP**: budget enough, number of prices, supplier active, maybe split, last price paid for the same thing. Only checks that really ran. Send the budget result from the server.
- Keep the buttons Approve, Return, Reject, Assign, Put on hold, Cancel. Add **Copy** (opens New request filled in).
- **Ask a question**: a comment to the person who asked (use the existing `comment` action).

## Step 4: later, not now
- Read a bill: `/api/finance/extract-document` reads PDF text only, not photos. Do it with Bills & payments.
- Reminders after 2 days, messages to late suppliers, calendar view, approval limits. The owner must confirm first.

## Check before you say it is done
1. `npx tsc --noEmit` is clean.
2. `npx vitest run` has no new failures. Last full run on this branch: 5702 passed, 0 failed.
3. Build with `NEXT_DIST_DIR=.next-check`.
4. On a copy of the database, port 3406 (see `AGENTS.md`), with SMTP values empty: open all four tabs, press every new button, make one request, approve one, try one as a person who may not. No errors in the console, nothing cut off at 1440, 1024 and 390 wide.
5. Update `docs/finance-v2.md`, then run `python scripts/build-page-registry.py`.
6. Tell the owner honestly what works, what was not tested, and stop. The owner decides about going live.
