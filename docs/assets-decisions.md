# Assets rebuild: decisions (answers to docs/assets-gap-report.md section F)

These are final. Follow them. If something here conflicts with the gap report, this file wins.

## Answers to the questions

1. **Health score (0–100):** five parts, 20 points each:
   - age against expected life
   - condition
   - repair cost against purchase cost
   - downtime in the last 90 days
   - last inspection result (for life-safety gear, use against the use limit instead)

   Store `healthScore` and recompute it whenever one of these changes. Show the formula in the drawer as a small "How is this worked out?" note.
2. **Life-safety:** add `isLifeSafety` (1/0). Set it to 1 for the category "Life-safety gear" (harnesses, ropes, helmets, life jackets, carabiners, auto-belay). The form can change it. Do not base it on criticality.
3. **Meters:**

   | Asset type | Meter |
   |---|---|
   | Boats and generators | engine hours |
   | Vehicles | km |
   | Life-safety gear | uses (with `useLimit`) |
   | Others | none |

   Keep `usageCount` as the uses counter and use `asset_meter_readings` for hours and km.
4. **Statuses:** keep the stored values and map them in the UI. Add the new values (Quarantined, Issued, Waiting for parts, Fault reported, Ready to collect, Overdue). Never rename or migrate old values.
5. **Requests:** move them from localStorage to `asset_requests`, with a one-time import on first load and no duplicates. The new chain is: requester's supervisor → Assets manager. The old department-head and final-manager chain is retired; old requests keep their history.
6. **Photos and signatures:**
   - Use the existing upload/file mechanism the ERP already uses for attachments; do not put new large data URLs in SQLite.
   - Resize images in the browser to at most 1600px and about 500 KB. Allow at most 10 photos per record.
   - The signature is a simple canvas pad saved as a small PNG.
7. **Finance access:** the Assets UI has no Finance links.
   - In the API, Assets staff and managers can read and write. Super Admin can do everything.
   - Before removing any other role, search the code for callers of `/api/assets/*`. If a Finance page (for example `FixedAssetsCenter`) reads them, keep **read-only** access for that role. Never give it write access.
8. **Dashboard "vs last year" deltas:** no fake numbers. Use real captions, the same as FinanceDashboard did. Remove the "Sample figures" footer.
9. **Work orders:** the Assets UI uses only `/api/assets/work-orders`. Do not move it to the generic bridge.
10. **Approvals engine:** use `asset_transactions`, `asset_transaction_steps`, `asset_audit_log` and `asset_notifications`. This one engine serves disposal, repair over AED 5,000, transfer between sites, and equipment requests.
    - "Supervisor" means the requester's line manager from the employee record. If there is none, it goes straight to the Assets manager.
    - "Out of office" lets a manager name a delegate for a date range, saved on the transaction steps.
11. **Scheduled reports:**
    - Use the existing `/api/email/send`. The email carries the report as an Excel or PDF attachment (or a link), sent to the owner.
    - Schedules run from one route, `POST /api/assets/jobs/daily`. Register it with the same Windows scheduled-task method as the nightly database backup (commit 0cd1d9c).
12. **Tests:** update the old Assets tests page by page in the same phase, and add new tests for every rule. The full suite must stay green after each phase.
13. **Old URLs:** redirect them to the new pages (use Next.js redirects; check `node_modules/next/dist/docs/` for this version). `/assets/view/[assetId]` keeps working and opens the same drawer content as a full page.
14. **Design files:** `design-mockups/assets-redesign/*.html` are the same pages as `prototype-v2/07-Assets*-new.html`, only without the sidebar. They are not different designs. Replace the old ProtoDashboard for Assets with the new `07-Assets.html`.

## Missing from the gap report (add these)

- **Daily job, `POST /api/assets/jobs/daily`.** It must be safe to run twice. Every day it:
  - makes work orders for maintenance plans that are due
  - marks overdue returns and sends reminders
  - quarantines gear that is past its retire-by date or past its inspection date
  - recomputes health scores
  - sends scheduled reports
- **Report a fault by QR.** The QR on each asset opens `/assets/report-fault?tag=<assetTag>`.
  - Any signed-in staff member can use it.
  - It shows the asset name and photo, a problem text box, up to 3 photos, and a "Is anyone hurt / is it unsafe?" switch. When that switch is on, life-safety gear is quarantined at once.
  - It creates a work order with status "Fault reported".
- **Map view (All Assets).** No map library and no CDN. Show the location tree (site → area → assets) as grouped cards with counts. Real coordinates come later.
- **Customize button.** Shows and hides KPI tiles and table columns per user, saved the same way the other "-new" pages save it.
