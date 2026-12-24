# Exploration V2 build plan (2026-12-24)

**Goal:** the 12 inner Exploration pages in the approved design (`erp design/12-Exploration/`), working with real saved data.
**Spec:** `docs/opencode-exploration-brief.md` and `docs/page-registry.md` (12-Exploration). The dashboard stays as it is.
**Pattern:** Destinations and Training V2 (one read snapshot, `POST /api/exploration/<area>` with an `action`, PageV2 pages).

## Rules that bind every task

- Real data only. Exactly 6 KPIs a page. Text 12px or more. No emoji. No dead buttons. A chip's count equals the rows it shows.
- Schema is additive only. Test writes go to a copy of the database. No commit, push or deploy until the owner asks.
- One audit line and one activity line per action; `operationId` makes a repeat harmless.

## Decisions

1. **Exploration Manager seat.** Held by a Manager of the Exploration department, else by an active employee whose HR job title names the "Exploration … Manager", else by the Main Manager. Today that is the Exploration Office Manager by HR title, who sits in Projects. The server works the seats out once and the snapshot carries them. The same person gets the module through the title doors.
2. **Risk review.** Any member of the Exploration team who neither planned nor leads the mission; the manager seat if nobody else is free. The same person may not sign two steps, except a system administrator or when no one else holds the next seat.
3. **Cost.** The approved form has no amount, but the chain needs Finance "only if it costs money". Two optional fields are added: Estimated cost and Budget line. Reported to the owner.
4. **Duty officer.** Asked in Start mission; must not be on the field team.
5. **Storage.** `exploration_missions`, `_sites`, `_petroglyphs`, `_reports`, `_team` keep their tables and gain a `data` column. Everything else (check-ins, checks, incidents, kit, conditions, budget, comments, decisions) is in `exploration_records`; files in `exploration_files`; audit in `exploration_audit_log`. The last three stay out of the `/api/data` bridge.
6. **Exact GPS of a find** is its own record (`find-place`), never in `exploration_petroglyphs`, audit, alerts, letters or map links. Only the Exploration team and the manager by title get it. The Main Manager and Finance do not.
7. **Old browser data.** `import` action: accepts the old rows, skips the sample rows and rows already there, brings missions in as Planning, Completed or Cancelled only.
8. **Safety gates** run at send, at approval and at go / no-go: member cleared with a certificate valid to the mission's last day, leader level, 1 leader per 8, leave, another mission on the same days, kit ready. Go / no-go also needs today's route check and a route that is not closed.
9. **Overdue** is one pure function used by the page and the job: 45 min duty officer, 90 min manager, 120 min 999 shown. Job runs every 2 minutes and stops early when no team is out. SOS and Need help alert at once.
10. **GPX** has its own check (5 MB, no DOCTYPE or ENTITY) and gives km and a start point.
11. **Destinations.** Hand over saves the created `destId` on the site. Sharing a warning needs it. A shared warning never closes a site there; only Destinations closes or reopens.
12. **Fines** of handed-over routes are read-only here, without the person's ID or phone. The form's Kind = Fine is for a fine the centre received on a route; it is saved as our own incident with an amount.
13. **Letter to the authority** is an `admin_letters` draft with the shared number series; it names the place, not the coordinates.
14. **Budget.** Its own page with lines Expeditions, Equipment, Training, Insurance and the chain Department head → Finance → GM.

## Tasks

1. `exploration-rules.ts`: pure rules (stages, overdue, clearance, ratio, kit due, re-survey, condition worse, incident rate, GPX).
2. `db.ts`, `table-access.ts`, `access-policy.ts`, `api/data` read-only lists.
3. `exploration-server.ts`, `exploration-commands.ts`, routes, `exploration-jobs.ts`, `instrumentation.ts`; `ExplorationApi.test.ts`.
4. Navigation, module shell, old-route map, title door, sidebar, inbox, KPIs, dashboard figures.
5. Pages: Missions, Tracking, Conditions; check them in the browser.
6. Pages: Sites, Heritage, Reports, Incidents, Team, Kit, Approvals, Analytics, My Budget.
7. tsc, vitest against the baseline (46 failed), build in `.next-check-projects`, the nine flows of the brief, screenshots against the design, neighbours.
8. Registry, docs, memory, report.
