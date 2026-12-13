# Sidebar redesign (sand style) — design

Date: 2026-12-11 · Status: draft for approval

## Why

Staff find the ERP hard to use. The sidebar is on every screen, so improving it is the change everyone feels first. It is step 1 of bringing the approved FAC 360 design (clickable prototype in `design-mockups/prototype/`) into the real app. The later steps (dashboards, manager overview, inner pages) are separate projects.

Success: staff find their pages faster and always know which department and page they are in. No link, permission or page changes.

## Goals

- The sidebar looks like prototype option A ("Sand command"). Reference screens: `design-mockups/prototype/04-HR.html` (staff), `01-Organization.html` (admin), `M01-Manager-overview.html` (manager), `design-mockups/sidebars-v2/sb2-A-Sand-command.png`.
- Same structure for everyone, top to bottom:
  1. Logo (FAC360 · Enterprise ERP).
  2. Page search box ("Search pages…"). It is the existing menu search and filters only the sidebar's pages. Ctrl/Cmd+K stays with the existing global search (`GlobalSearch.tsx`); the box shows no Ctrl K hint.
  3. "Ask FAC assistant" button. It opens the existing AI assistant (`openAIModal()` from `ERPContext`).
  4. Three tiles with counts:
     - **Approvals:** for users allowed `approvals-inbox`, the count of items waiting for them (`/api/approvals/inbox`); the tile opens My Approvals. For users without it, the tile becomes **My requests**: a count of their own open requests, opening their requests page. No permission is added.
     - **Tasks:** opens `projects-mytasks` with its open-task count when the user is allowed it; otherwise it opens `planner` (no count if there is no cheap source).
     - **Alerts:** unread notifications for this user, the same number as the header bell (`notifications` in `ERPContext`). Clicking opens the existing notification list (the header bell dropdown); there is no notifications page.
     - A tile must never open a module the user isn't allowed (ClientApp silently falls back to the dashboard).
  5. Department area, which depends on access:
     - **Organization access** (admin, or Manager in Management; `hasOrganizationAccess`): a grid of tiles for every department the user may open, tagged "Admin" or "Manager". The current department is highlighted, and a small dot marks departments with open alerts if that data is available. Clicking a tile selects that department, as the rail does today.
     - **Everyone else:** a "Your department" card showing their own department, with no other departments listed. This is not a permission change: they already only see their allowed modules. If their department maps to no department module (for example Designers, Photographers, KPI, Procurement, Accounting, Customer Experience, or unmapped), the card shows the department name and opens their first allowed module; the Pages card follows the current page as above.
  6. Pages card: the pages of the section the current page belongs to (the current context-panel behaviour), so the active page is always visible and keeps `aria-current`. It stays a **flat list** as today (Strategy keeps its existing section titles, Events keeps its sub-menu); Finance and HR keep their current flat order, which their tests assert. Active page: sunset tint plus left bar; counts where the app has them today. Header shows the section name and "N pages".
  7. "Everyone" section: four two-column tiles, **My workspace** (the user's dashboard/Home), **My requests**, **Letters**, **Calendar**, each shown only if the user may open it, plus a **More tools** tile that loads all the user's other Tools & Services links into the Pages card (the current Tools behaviour). Nothing that is reachable today becomes unreachable.
  8. User card: initials, name and role. The `…` menu has Sign out, Dark mode and Language, using the existing `logout`, `toggleDark` and `toggleLang` from `ERPContext`. No profile page is added.
- Palette: Desert Sunset #A75623, Cave Stone #5E5555, Mountain Green #4A4A33, Ocean Blue #004D72, Dune Mist #D3D1C5, Wadi Midnight #252525. The sand panel has a soft glass effect on a white page.
- **Dark mode:** a dark variant using Wadi Midnight and Cave Stone, following the app's existing `darkMode`.
- **Arabic:** with `dir="rtl"` the sidebar sits on the right and mirrors (icons, active bar, chevrons). Layout only: labels stay as they are today (English where no Arabic label exists). Translating page names is a later, separate step.
- Collapse (narrow icon rail), the mobile drawer and the admin's module on/off (module registry) keep working as today.

## Non-goals

- No change to who can see which module (`getAllowedModules`, `access-policy`, module registry).
- No change to page URLs, page contents, dashboards or the header.
- No new APIs unless a count has no source at all (see Open to the builder).

## Anti-goals (would be a failure even if it looks right)

- Any link that worked before now goes nowhere, or a page becomes unreachable.
- Staff can now see a department they could not see before.
- The sidebar gets slower, or the count requests slow page loads. Counts must load after the sidebar shows and never block it.
- Keyboard and screen-reader use gets worse than today: focus order, `aria-current` and labels must be kept.

## Constraints

- Next.js 16.4 in this repo has breaking changes. Read `node_modules/next/dist/docs/` before relying on framework APIs (see AGENTS.md).
- Styling is plain CSS. The sidebar uses `components/layout/SidebarRail.css` and `app/globals.css`, with no Tailwind. Keep it that way.
- Icons: `lucide-react` (already used).
- Existing tests must keep passing: `ContextNavigation.test.tsx`, `FinanceSidebarGroups.test.tsx`, `HRSidebarGroups.test.tsx` and the rest of the `vitest` suite (120 files). Change a test only when its assertion is about the old look, not behaviour, and say so.
- Work on its own branch. Nothing is committed to `main` without the owner asking.

## Approaches considered

- **A. Restyle the existing `Sidebar.tsx` (chosen).** Keep all its logic (allowed modules, registry, page lists, grouped headings, search, collapse, mobile) and replace the markup and CSS. Lowest risk, and existing tests keep guarding behaviour.
- B. Rewrite from scratch and delete the old one. Cleaner code, but there is a high chance of losing behaviour (Finance/HR groups, Events sub-menu, registry), which means broken links for staff.
- C. Build the new sidebar beside the old one behind a switch. A safe rollout, but two sidebars to maintain.

The owner picked **A**.

## Decided with the owner

- Approach A.
- Everything in Goals, including the tile sources, assistant button, dark mode.
- Arabic: mirroring only, no translation in this step.
- Everyone section: four tiles plus More tools.

## Calls made by Claude (owner can correct)

- Approvals tile becomes My requests for users without approvals access.
- Alerts tile opens the bell's notification list; Tasks falls back to Planner.
- Pages list stays flat; Ctrl K stays with global search.
- User menu: Sign out, Dark mode, Language.
- Pages card follows the current page's section.

## Open to the builder

- How to split `Sidebar.tsx` into smaller pieces (for example `SidebarTiles`, `DepartmentGrid`, `YourDepartmentCard`, `PagesCard`, `UserCard`). Keep the file's public export `Sidebar` unchanged.
- Exact source for the Tasks count. Use whatever "My tasks" already reads. If there is no cheap count, show the tile without a number rather than add a heavy query.
- Whether the department alert dots can use data already loaded. If not, leave the dots out in this step.
- Spacing and type scale, matched to the prototype.
- New tests: the staff view shows the "Your department" card and no department grid; the organization view shows the grid; the tiles render their counts and open the right pages; the assistant button calls `openAIModal`; RTL mirrors.
- Visual check in the running app (`npm run dev`, port 3405) signed in as an admin, a manager in Management and a staff member, in light, dark and Arabic, on desktop and mobile width.
