# Exploration department (V2)

Date: 2026-12-24 · Branch: pc-backup · Status: **live since 2026-12-24** (commit aab05d5)

Designs: folder `12-Exploration` of the approved "erp design" folder. The 12 inner pages run on `PageV2`.
Pages live in `src/components/modules/exploration/*V2.tsx`; what they share is in `useExploration.tsx`.

| Page | Route | Changes go to `/api/exploration/` |
|---|---|---|
| Missions | `/exploration/missions` | `missions` |
| Check-ins & tracking | `/exploration/tracking` | `tracking` |
| Sites & trails | `/exploration/sites` | `sites` |
| Heritage Finds | `/exploration/petroglyphs` | `heritage` |
| Field reports & media | `/exploration/reports` | `reports` |
| Incidents & fines | `/exploration/incidents` | `incidents` |
| Route conditions | `/exploration/warnings` | `conditions` |
| Team & guides | `/exploration/team` | `team` |
| Kit & devices | `/exploration/kit` | `kit` |
| Approvals | `/exploration/approvals`; Finance opens `/exploration-approvals` | the area of each request |
| Analytics | `/exploration/analytics` | `analytics` |
| My budget | `/exploration/my-budget` | `budget` |

`GET /api/exploration/pages` loads one snapshot for every page. Older addresses still open: the map is `EXPLORATION_OLD_VIEWS` in
`src/data/exploration-navigation.ts`.

Code: rules in `src/lib/exploration-rules.ts`, seats, access and snapshot in `exploration-server.ts`, missions and check-ins in
`exploration-missions.ts`, everything else in `exploration-commands.ts`, reports in `exploration-reports.ts`, the alerts in `exploration-jobs.ts`.
New tables and columns are additive. No table and no record was removed.

## Rules

- A plan goes: risk review by a team member who neither planned nor leads it, then the Exploration Manager, then Finance only when it costs money.
- A plan is stopped when it has no emergency plan, when somebody is not cleared or a certificate ends before the last day, when the leader
  may not lead that grade, when there is less than 1 leader for 8 people, when somebody is on leave or on another mission, or when kit is not ready.
- Go / no-go also needs today's route check, and the route may not be closed.
- The duty officer is chosen at the start and may not be in the field team.
- Missed check-in: 45 minutes, the duty officer, and an incident is written; 90 minutes, the manager; 120 minutes, the page says to call 999.
  **The ERP never calls anybody by itself.** SOS and Need help alert at once.
- A mission closes only after everybody is back safe, the kit is returned and the field report is reviewed.
- The exact place of a heritage find is shown only to the Exploration team and its manager. The Main Manager and Finance do not see it.
- Photos of a find lose their place, device and time when they are saved. Photos of a field report keep them for the team; anybody
  else, and Marketing, gets a copy without them.
- An incident closes only with a cause. High flood risk or a storm closes the route for that day; 40 °C or more gives a caution.
- A rope is retired after 5 years or after a big fall.
- The first GPX track of a route and a survey in the same year count its kilometres once; so do two surveys on one day.
- A budget change passes the Exploration Manager, the Finance Manager and the Main Manager.

## Added to the approved forms

Estimated cost and budget line on a mission (Finance needs them), kit to take, and the duty officer in Start mission.

## Links to other departments

- Destinations: a surveyed route is handed over and becomes a site there; a warning can be shared. Only Destinations closes a site for visitors.
- Marketing: photos and video go to the media library with the place taken out of the pictures, and wait there for approval.
- Administration: a letter to an authority is made as a draft in Outgoing.
- Training: Book training sends the request there. HR: leave stops a person from being planned.
- Finance: approved equipment becomes a purchase request.

## Records typed in the old screens

The old screens kept missions and sites only in one browser. When that person opens Exploration, those records move to the
database once and everybody can see them. The old sample rows are left out.

## Known limits

- No live weather or satellite feed. The team writes the check and the check-in.
- "Waiting for your action" on Home counts general requests only (a department dashboard counts its approvals too). Exploration approvals show in
  the bell, on Approvals and under "Needs your decision" on the department dashboard.
- An alert in the bell stays there after somebody else has decided, as in the other departments. The approvals list is always right.

## Before first use

- Nobody has the Manager role in Exploration. The seat follows the HR job title, today the Exploration Office Manager.
- Finance has no 2026 budget for Exploration. Missions and equipment that cost money cannot be approved until then.
- The team has to add its members with certificates, the kit with a first check, and the routes with a GPX track.
