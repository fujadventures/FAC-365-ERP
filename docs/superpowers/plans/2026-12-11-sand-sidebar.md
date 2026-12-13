# Sand Sidebar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restyle the existing ERP sidebar into the approved sand design without changing any link, permission or page.

**Architecture:** `Sidebar.tsx` keeps all of its link and permission logic (lines 1–512 today: allowed modules, registry, `departmentViews`, tool groups, `panelLinks`, `active`). Only its returned JSX changes, and it is split into small presentational parts under `src/components/layout/sidebar/`. Styles move into one rewritten `SidebarRail.css`.

**Tech Stack:** Next.js 16.4, React, TypeScript, plain CSS, `lucide-react`, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-sidebar-redesign-design.md`

## Global Constraints

- No change to `getAllowedModules`, `access-policy`, the module registry, page URLs or `departmentViews`.
- Plain CSS only (no Tailwind). Icons from `lucide-react`.
- Palette: Desert Sunset #A75623, Cave Stone #5E5555, Mountain Green #4A4A33, Ocean Blue #004D72, Dune Mist #D3D1C5, Wadi Midnight #252525.
- Counts load after first paint and never block the sidebar. A failed count shows the tile without a number.
- A tile never opens a module the user is not allowed (`visible(id)` must be true).
- Read `node_modules/next/dist/docs/` before using any framework API that isn't already in this file.
- **No commits.** `Sidebar.tsx`, `SidebarRail.css`, `Header.tsx`, `globals.css`, `ERPContext.tsx` and `DepartmentRail.test.tsx` already hold the owner's uncommitted work, so a commit would sweep that in. Task 0 backs them up instead. Commit only if the owner asks.
- Baseline: the 6 sidebar test files pass (447 tests), run from the repo root:
  `npx vitest run src/__tests__/DepartmentRail.test.tsx src/__tests__/FinanceSidebarGroups.test.tsx src/__tests__/HRSidebarGroups.test.tsx src/__tests__/MarketingEventWorkspace.test.tsx src/__tests__/RolePermissions.test.tsx src/__tests__/ContextNavigation.test.tsx`

## Accessibility contract (existing tests depend on it; keep every item)

- `<aside id="sidebar" class="sidebar department-shell">` with `collapsed` and `mobile-open` classes, role complementary.
- Buttons "Open modules", "Close modules", "Collapse sidebar" / "Expand sidebar".
- A `navigation` named **"Department rail"** with class `department-rail`. It contains a button "Home workspace" and one button "`<department label>` workspace" per allowed department.
- Buttons "Tools & Services" and one per tool group label ("Requests & Workflow", "Planning & Performance", …). Clicking one shows that group's links.
- A `navigation` named "`<heading>` menu" holding the page links. The active link has `aria-current="page"`.
- Exactly one `searchbox` in the sidebar (the page filter).

## Review Focus

1. A staff member whose department has no department module (for example Designers): the department card still renders, and the page list still shows the current page highlighted. Test in Task 2.
2. `/api/approvals/inbox` returns 401 or 500, or is slow: the sidebar renders immediately and the tile shows no number. Test in Task 1.
3. A user without `approvals-inbox`: the tile reads "My requests" and links to `requests`, never to `approvals-inbox`. Test in Task 1.
4. Collapsed sidebar: every department is still reachable by icon, and the labels are still read by screen readers via `aria-label`. Test in Task 2.
5. Arabic (`dir="rtl"`): the panel sits on the right, and the mobile drawer opens from the right. Visual check in Task 5.

---

### Task 0: Safety backup

- [ ] Copy the files this plan touches to `C:\Users\Arshed\AppData\Local\Temp\claude\s\717272921128\scratchpad\sidebar-backup\`: `src/components/layout/Sidebar.tsx`, `SidebarRail.css`, `Header.tsx`, `src/app/globals.css`.
- [ ] Run the baseline command. Expected: 6 files, 447 tests passing.

### Task 1: Count tiles (Approvals / Tasks / Alerts)

**Files:**
- Create: `src/components/layout/sidebar/useSidebarCounts.ts`
- Create: `src/components/layout/sidebar/SidebarTiles.tsx`
- Test: `src/__tests__/SandSidebar.test.tsx`

**Interfaces:**
- Produces: `useSidebarCounts(opts: { approvals: boolean }): { approvals: number | null }`. It fetches `/api/approvals/inbox` through `apiFetch` only when `opts.approvals` is true, and reads `waitingOnMe`. Any error gives `null`.
- Produces: `<SidebarTiles canApprove canMyTasks approvals unread onOpen onAlerts />`:
  - `canApprove: boolean`, `canMyTasks: boolean`
  - `approvals: number | null`, `unread: number`
  - `onOpen(moduleId: ModuleId): void`, `onAlerts(): void`
- Tile rules:
  - Approvals → `approvals-inbox` if `canApprove`, otherwise labelled "My requests" → `requests`.
  - Tasks → `projects-mytasks` if `canMyTasks`, otherwise `planner`.
  - Alerts → `onAlerts()`.
- Each tile is a `<button>` with `aria-label` "Approvals, 5 waiting" / "My requests" / "Tasks" / "Alerts, 1 unread". The number shows as a badge only when it is greater than 0.

- [ ] **Step 1: Write failing tests** in `SandSidebar.test.tsx`, rendering `<Sidebar/>` with `createMockERPContext` (as `HRSidebarGroups.test.tsx` does) and mocking `apiFetch`:
  - `shows the approvals count for an approver`: org user, inbox returns `{waitingOnMe: 5}`, so `findByRole('button',{name:'Approvals, 5 waiting'})` exists.
  - `staff without approvals get My requests`: HR staff user, so a button "My requests" exists, no "Approvals" button exists, and `apiFetch` was never called with `/api/approvals/inbox`.
  - `a failed count still renders the tile`: inbox rejects, so the button "Approvals" exists with no badge.
  - `alerts shows the unread count`: two unread notifications for the user, so the button "Alerts, 2 unread" exists.
- [ ] **Step 2:** Run `npx vitest run src/__tests__/SandSidebar.test.tsx`. Expected: FAIL (no such buttons).
- [ ] **Step 3:** Implement both files. In `Sidebar.tsx`, render `<SidebarTiles>` under the assistant button:
  - `canApprove = visible('approvals-inbox')`, `canMyTasks = visible('projects-mytasks')`
  - `unread` is computed like `Header.tsx` line 16
  - `onOpen = id => setActiveModule(id)`
  - `onAlerts = () => window.dispatchEvent(new Event('erp:open-notifications'))`
- [ ] **Step 4:** Run the new test file plus the baseline command. Expected: all pass.

### Task 2: Department area, collapsed rail and the top of the panel

**Files:**
- Create: `src/components/layout/sidebar/DepartmentArea.tsx`
- Modify: `src/components/layout/Sidebar.tsx` (the returned JSX, today lines 513–544)
- Test: `src/__tests__/SandSidebar.test.tsx`

**Interfaces:**
- Consumes: `departments`, `selected`, `choose`, `home`, `toLink`, `hasOrganizationAccess(currentUser)` from `Sidebar.tsx`.
- Produces: `<DepartmentArea departments selected org onChoose onHome compact />`:
  - `departments: SidebarLink[]`, `selected: string`, `org: boolean`, `compact: boolean`
  - `onChoose(id: string, link?: SidebarLink): void`, `onHome(): void`
  - It renders the `navigation` "Department rail" (`.department-rail`) in every mode, so the contract holds.

New panel order, top to bottom:
1. Logo block: "FAC360" plus "Enterprise ERP".
2. Search box: the existing input, placeholder "Search pages…", same `aria-label`.
3. "Ask FAC assistant" button, which calls `openAIModal()`.
4. `SidebarTiles`.
5. `DepartmentArea`:
   - **org = true:** a header "Departments" with a tag ("Admin" if `role` is Super Admin or admin, otherwise "Manager"), then a 3-column grid. "Home workspace" is the first tile, followed by every department button. The selected tile is highlighted.
   - **org = false:** "Your department" card. A single button labelled "`<label>` workspace", showing the "YOUR DEPARTMENT" overline, icon and name, plus a small "Home workspace" button. If `departments` is empty, the card shows `currentUser.dept` and opens `home`.
   - **compact (collapsed):** the vertical icon rail (today's look). Same buttons, icon only, with label kept in `aria-label`/`title`.
6. Pages card: the existing `<nav … aria-label={heading+' menu'}>` with all its current branches (Strategy sections, Marketing → Event Management, empty states, tool group buttons). The header shows `heading` and "`{shown.length}` pages". The old `rail-context-heading` header goes away.
7. Everyone section (Task 3).
8. User card (Task 3).

The "Tools & Services" button and the `quickTools` buttons move out of the rail into the Everyone section (Task 3), keeping their names.

- [ ] **Step 1: Write failing tests:**
  - `staff see their own department card and no grid`: HR staff; inside "Department rail" there is exactly one "… workspace" button ("Human Resources workspace") and no text "Departments".
  - `organization users see the department grid`: admin; "Department rail" has the buttons "Finance & Accounts workspace" and "IT & System Admin workspace", and shows the tag "Admin".
  - `unmapped department still shows a card`: user `{dept:'Designers', role:'Staff'}`; the text "Designers" is inside "Department rail".
  - `assistant button opens the assistant`: click "Ask FAC assistant", and `openAIModal` was called.
  - `collapsed rail keeps every department reachable`: admin with `sidebarOpen:false`; "Department rail" still has "Finance & Accounts workspace", and the aside has class `collapsed`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep all logic above `return` untouched, except new derived values (`org`, `unread`).
- [ ] **Step 4:** Run the new tests plus the baseline. Expected: all pass. If a baseline test fails, fix the code, not the test. The only allowed test edit: `RolePermissions.test.tsx` checks `.department-rail`, which still exists, so it needs none.

### Task 3: Everyone tiles, More tools, user card

**Files:**
- Create: `src/components/layout/sidebar/EveryoneTiles.tsx`
- Create: `src/components/layout/sidebar/UserCard.tsx`
- Modify: `src/components/layout/Sidebar.tsx`
- Test: `src/__tests__/SandSidebar.test.tsx`

**Interfaces:**
- Produces: `<EveryoneTiles items onOpen toolGroups selected onChoose />`:
  - `items: {id: ModuleId; label: string; icon: ReactNode}[]`, filtered by `visible()` in `Sidebar.tsx`
  - The fixed list is: `dashboard` "My workspace", `requests` "My requests", `official-letters` "Letters", `planner` "Calendar".
  - `toolGroups: SidebarLink[]`. It renders a "More tools" tile with `aria-label="Tools & Services"`, which calls `onChoose('tools')`.
  - The `quickTools` buttons ("Requests & Workflow", "Planning & Performance") stay reachable. They render as the existing tool-group buttons in the Pages card when `selected` is 'home' or 'tools', which is the current behaviour at line 541. Keep that block.
- Produces: `<UserCard user onLogout onToggleDark onToggleLang darkMode lang />`:
  - Shows initials (first letters of the first two name words), name and `role`.
  - A `…` button (`aria-label="Account menu"`, `aria-expanded`) opens a small menu with "Sign out", "Dark mode" / "Light mode" and "العربية" / "English".
  - Escape and outside click close it.

- [ ] **Step 1: Write failing tests:**
  - `everyone tiles show only allowed pages`: HR staff, so "My workspace", "My requests" and "Calendar" exist; "Letters" exists only if `official-letters` is allowed for that user (assert against `getAllowedModules`).
  - `more tools opens the tools list`: admin, click "Tools & Services", and the menu shows the "Requests & Workflow" button.
  - `account menu signs out`: click "Account menu", then "Sign out", and `logout` was called.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Remove the old `rail-account` footer.
- [ ] **Step 4:** Run the new tests plus the baseline. Expected: all pass.

### Task 4: Alerts tile opens the bell list

**Files:**
- Modify: `src/components/layout/Header.tsx` (near line 11, `notifOpen`)
- Test: `src/__tests__/SandSidebar.test.tsx`

- [ ] **Step 1:** Write the failing test `header opens notifications on the sidebar event`: render `<Header/>`, dispatch `new Event('erp:open-notifications')` on window, and the "No notifications yet" text (or the list) appears.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Add a `useEffect` in `Header` that listens for `erp:open-notifications`, calls `setNotifOpen(true)`, and cleans up on unmount.
- [ ] **Step 4:** Run. Expected: PASS.

### Task 5: Sand styling, dark mode, Arabic, mobile

**Files:**
- Rewrite: `src/components/layout/SidebarRail.css`. It is the only sidebar stylesheet for the new markup. Scope every rule under `#sidebar.department-shell`, as today.
- Modify: `src/app/globals.css` only where an old `.sidebar` rule fights the new look (lines 30–52, 981, 1196). Note each change.

Values:
- Expanded width 300px, collapsed 76px.
- Panel: background `linear-gradient(180deg,#F3EEE6,#ECE5DA)` with `backdrop-filter: blur(14px)`, radius 22px, a 12px gap from the window edge, border `1px solid rgba(211,209,197,.7)`.
- Cards (search, tiles, department card, pages card, user card): `rgba(255,255,255,.72)`, radius 14px, soft shadow `0 8px 24px rgba(37,37,37,.06)`.
- "Your department" card: tinted Ocean Blue `rgba(0,77,114,.08)`, with a 40px Ocean Blue icon square.
- Count badges: Desert Sunset background, white text.
- Active page: background `rgba(167,86,35,.10)`, text #A75623, a 3px left bar #A75623 (right bar in RTL).
- Text: Wadi Midnight #252525; secondary text Cave Stone #5E5555.
- Focus: a visible 2px Ocean Blue outline on every button and link.
- **Dark mode** (whatever class or attribute `toggleDark` sets on the root; check `ERPContext.tsx` line 702): panel #252525 to #2E2B2A, cards `rgba(255,255,255,.06)`, text #ECE8E1, secondary #B9B2AA, active text #E0955F.
- **RTL** `[dir="rtl"]`: panel on the right, active bar on the right, the drawer slides from the right (keep the existing rule on line 10).
- **Mobile** (≤900px): the drawer is full height, 300px wide, with the existing overlay and close button.
- Honour `prefers-reduced-motion` (no slide animation) and `prefers-reduced-transparency` (no blur, solid #F3EEE6).

- [ ] **Step 1:** Write the CSS.
- [ ] **Step 2:** Run the full suite with `npx vitest run`. Expected: everything that passed before still passes.
- [ ] **Step 3: Visual check** in the running app (`fujaira-erp` preview, port 3405). The owner signs in; Claude never types passwords. Check:
  - **Admin:** light, dark, Arabic.
  - **Staff:** HR, light, at desktop 1440px and mobile 375px.
  - **Collapsed** sidebar.

  On each, compare against `design-mockups/prototype/04-HR.html` and `01-Organization.html`. Confirm:
  - nothing is clipped
  - the active page is highlighted
  - every tile opens the right page
  - the console has no errors

  Share screenshots.
- [ ] **Step 4:** Fix anything found, then re-run the full suite.

### Task 6: Hand-off

- [ ] Run the full `npx vitest run` and `npx tsc --noEmit`. Report the exact counts.
- [ ] Ask the owner whether to commit and how. Their own uncommitted changes live in the same files, so this is their call.
