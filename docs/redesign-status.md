# ERP redesign — status and remaining work

Source of truth: `C:\Users\Arshed\Downloads\fac360-prototype` (156 HTML pages, one
shared CSS bundle). This file tracks what is ported and what is not.

## Done

| Area | Files | Notes |
|---|---|---|
| Shell (sidebar + top bar + canvas) | `src/styles/fac360.css` | 330px glass sidebar, 5-column module grid, 56px top bar, ambient glows |
| Administration overview | `src/components/modules/administration/AdminOverview.tsx` | Rebuilt against `15-Administration.html`; real data |
| Global page chrome | `src/styles/fac360.css` | Head, action line, in-page nav, tabs, surfaces, tables, form controls |
| Accessibility pass | `src/styles/fac360.css` | `--f360-soft` 3.5:1 → 5.3:1; charts no longer hue-only |
| Events + Marketing page heads | `EventManagement.tsx`, `MarketingManagement.tsx` | Dashboards had no visible title; now show title + subtitle |
| Department heads, all 14 | `src/components/ui/ModuleHeader.tsx` | Any module home with no own title now renders the prototype head (icon tile + 28px title). Suppressed automatically where the page already prints a title, so Finance does not duplicate |
| Screenshot tooling | `scripts/app-shot.mjs`, `scripts/proto-shot.mjs`, `scripts/dev-login.mjs` | Dev-only; `dev-login` refuses to run in production |

## Not done

### Department dashboards (one per module)

| Module | Route | Prototype file | State |
|---|---|---|---|
| Organization | `/` | `01-Organization.html` | **old** — accent-bar header + 20 KPI tiles |
| My workspace | `/` (employee) | `02-My-workspace.html` | not checked |
| Finance | `/finance` | `03-Finance.html` | head + chrome updated; body is the older Finance layout |
| HR | `/hr` | `04-HR.html` | already matches (ported earlier) |
| Projects | `/projects` | `06-Projects.html` | not checked |
| Assets | `/assets` | `07-Assets.html` | not checked |
| IT | `/it` | `08-IT.html` | not checked |
| Marketing | `/marketing` | `09-Marketing.html` | title restored; body is the existing Marketing dashboard |
| Events | `/events` | `10-Events.html` | title restored; body is the existing Events dashboard |
| Destinations | `/destination` | `11-Destinations.html` | not checked |
| Exploration | `/exploration` | `12-Exploration.html` | not checked |
| Strategy | `/strategy` | `13-Strategy.html` | not checked |
| Training | `/training` | `14-Training.html` | not checked |
| Administration | `/administration` | `15-Administration.html` | **done** |

### Feature screens (prototype pages with no app equivalent yet)

`16-Customize` · `17-Approvals-inbox` · `18-Assistant` · `19-Global-search` ·
`20-Scan-to-fill` · `21-Automation` · `22-Self-service` · `23-Field-app` ·
`24-Arabic-RTL` · `25-Forecasts-drilldown` · `26-Record-history` ·
`27-Scheduled-reports` · `28-Dark-mode`

### Manager overviews

`M01-Manager-overview` … `M13-Administration-overview` — not ported.

### Sub-pages

~125 `NN-Module--page.html` files. They inherit the new shell and chrome, but
their internal composition is still the previous design.

### Known gaps in the finished pages

- Administration: dropped *Urgent correspondence* and *Meetings awaiting
  approval* KPIs, the Active/Approved/Overdue/Pending strip, and clickable
  correspondence rows. Restoring these is pending a decision on the KPI row.
- Sidebar page rows have no count badges (prototype shows 7 / 7 / 4 / 1).
- The `EVERYONE` shortcut block is not in the prototype; it costs ~138px of
  sidebar height.
- Dark mode is untouched; the prototype defines one in `28-Dark-mode.html`.
- RTL still uses the old styling; `24-Arabic-RTL.html` defines the target.

## Known issues found while checking all departments

- Destination / Training KPI tiles: the metric icon renders as a small dash
  inside a tinted square instead of the intended glyph.
- Dashboard quick-action rows: the first button renders with a filled
  blue-grey background, which reads as "selected" rather than "primary".
- Department pages still carry their previous body layouts; only the head,
  shell and shared surfaces changed.

## Order of work

1. Organization overview (`/`) — the landing page for managers and admins.
2. Events header (currently has no visible title).
3. Remaining department dashboards, one per commit, each screenshot-checked
   against its prototype page.
4. Sub-pages, grouped by module.
5. Dark mode + RTL tokens.
6. Feature screens.

## Verification

- `npx vitest run` — 4,277 tests / 127 files
- `node scripts/app-shot.mjs <route> <out.png> 1440 900`
- `node scripts/proto-shot.mjs design-mockups/prototype/<page>.html <out.png>`
