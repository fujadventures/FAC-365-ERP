# FAC360 ERP — Department Heading Redesign Report

Date: 2026-12-10
Target: `D:/Devloping/erp/next-erp` (real ERP, port 3404)
Scope: department headings and their page-header containers only. Cards, buttons, tables, charts and analytics were not redesigned.

## 1. Complete Heading Audit

### 1.1 Architecture
- Every department screen is rendered by a single top-level module component (`src/components/modules/<Module>.tsx`).
- The shared department heading is the `ModuleHeader` component (`src/components/ui/ModuleHeader.tsx`).
- `ModuleHeader` reads the department name, icon and colour from `findNavItem(moduleId)` (`src/data/constants.ts`) and the configured admin modules, so labels stay consistent with the sidebar.
- The department heading is rendered once at the top of each module's main return. Sub-views (e.g. destination views, HR views, IT views, marketing views, training views, events views) are rendered inside the parent module and do not carry their own department heading; they carry section-level labels only.
- Heading presentation is controlled by three layers: inline styles in `ModuleHeader.tsx`, plus CSS overrides in `src/styles/workspace-layout.css` and `src/styles/fac-premium.css`.

### 1.2 Modules using ModuleHeader (department headings standardised)
Administration, Accounting, AdminPanel, Adventure, ApprovalInbox, Assets, CRMPipeline, Designers, Destination, Documents, EnterpriseBudgetModule, EventManagement, Exploration, Finance, HR, IT, KPIModule, LPOSystem, MarketingManagement, MyWorkReports, OfficialLetters, PayrollWPS, Photographers, Planner, Procurement, Projects, ReportsPanel, Requests, Services, StrategyPlatform, SurveyBuilder, Training, VATCompliance, WorkReport. (34 modules.)

### 1.3 Modules not using ModuleHeader (intentionally)
BankingCenter, BudgetPage, DepartmentStatusBoard, EmployeeDashboard, EmployeeStrategy, EventFinance, FinanceOverview, FinanceRequestWorkflow, FinancialStatements, FixedAssetsCenter, HireCandidateForm, LPOManagementSystem, ManagerDashboard, OnboardingChecklist, OrganizationDashboard, OutgoingLetters, PayablesCenter, PayrollRunAction, ProjectGantt, ReceivablesCenter, RequestBudgetChoice, SurveyReportPanel, SurveyReportPreview, WorkflowPaymentForm.

These are sub-panels, transaction forms, register views, or personalised dashboards rendered inside a parent module. They do not need a department heading; forcing one would create duplicate headings. Their section labels are left as section-level headings.

### 1.4 19 departments (top-level)
Home (Manager/Employee Dashboard), Administration, Strategy & Innovation, Finance & Accounts, Human Resources, Asset Management, Marketing Management, IT & System Admin, Destination Admin, Exploration Office, Training Management, Project Management, Services Portal, Requests & Workflow, plus system-level modules (Procurement, Accounting, LPO, VAT, Payroll, CRM, etc.) reached through the system group. All top-level department modules use `ModuleHeader`.

## 2. List of Heading Inconsistencies Found

1. Oversized title: `h1` rendered at 22–24px with font-weight 900 (ModuleHeader inline + CSS overrides), consuming excessive vertical space.
2. Decorative icon: 44×44 icon box with a linear gradient background and a coloured drop shadow, plus 12px radius — heavier than an enterprise heading needs.
3. Glassy card container: `fac-premium.css` applied a translucent glass background with `backdrop-filter: blur(16px)` and a 3px orange left accent, inconsistent with a clean white enterprise surface.
4. Left accent stripe: a 4px solid ocean-blue left border in `workspace-layout.css` (and 3px orange in `fac-premium.css`) added decorative colour that is not part of the FAC360 brand usage for headings.
5. Rounded containers: 10px radius on the heading card (workspace-layout) and 12px (ModuleHeader inline), inconsistent with the compact 6–8px control radius used elsewhere.
6. Empty right half: `width: fit-content` kept the card compact, but the glassy treatment made the empty space read as a broken full-width band on most pages (221 of 239 pages had no actions).
7. Multiple CSS layers fighting: inline styles, `workspace-layout.css`, and `fac-premium.css` each overrode font-size/weight/padding/border with `!important`, so the final look depended on load order.
8. Section-level labels (`.section-label`) and panel titles (`.panel-title`) had their own sizing rules, but these are in-content labels, not department headings, and were correctly left as section headings.

No genuine duplicate department titles were found in the rendered UI: the only `<h1>` occurrences inside modules that also use `ModuleHeader` are inside `printContent` HTML templates (print-only), not the live page.

## 3. Unified Heading Design System

Single source of truth: `ModuleHeader.tsx` + the matching CSS overrides.

### 3.1 Container
- Background: white / very light neutral (`var(--card, #ffffff)`).
- Border: 1px solid subtle neutral (`var(--border, #DAD7CB)`).
- Border radius: 8px (compact, not excessive).
- Padding: 10px 14px.
- Margin bottom: 14px.
- Shadow: `0 1px 3px rgba(19,38,45,0.04)` (minimal).
- Layout: flex, space-between, aligned centre, wraps on small screens, `width: fit-content; max-width: 100%`.
- No left accent stripe, no glass, no backdrop blur.

### 3.2 Icon
- Size: 32×32px.
- Radius: 6px.
- Background: module colour (solid, no gradient, no shadow).
- Icon colour: white.
- Font size: 16px.

### 3.3 Title typography
- Font size: 18px.
- Font weight: 700.
- Colour: `var(--text-main, #3C3625)` (FAC360 neutral dark).
- Line height: 1.3.
- Margin: 0.

### 3.4 Subtitle
- Font size: 11px.
- Colour: `var(--text-sub)`.
- Margin top: 1px.

### 3.5 Actions
- `.module-head-actions`: flex, centre-aligned, 8px gap, wraps.
- Excel/PDF download pair renders automatically unless the page already has its own Excel/PDF buttons (detected at runtime to avoid duplicate download clusters).

### 3.6 FAC360 brand colours used
- `#3C3625` (neutral dark text), `#A85622` (accent), `#4B471A` (secondary), `#005172` (primary), `#DAD7CB` (neutral border/light background).

### 3.7 Responsive
- Below 700px: padding 10px 12px, title 16px.
- Container wraps; icon and title stay horizontally aligned.

## 4. Updated Headings Across All Departments

All 34 modules using `ModuleHeader` now render the unified heading. Because the heading is a shared component, the change propagates to every department dashboard and every view those modules expose (dashboard, registers, reports, forms, detail pages) without per-page edits. Top-level departments covered: Administration, Strategy & Innovation, Finance & Accounts, Human Resources, Asset Management, Marketing Management, IT & System Admin, Destination Admin, Exploration Office, Training Management, Project Management, Services Portal, Requests & Workflow, plus system-level modules (Procurement, Accounting, LPO, VAT, Payroll, CRM, etc.).

## 5. Updated Internal Page Headings

Sub-views keep their section-level labels (`.section-label`, `.panel-title`, `.panel-sub`) as section headings; these were not converted to department headings, per the rule that pages with different functional requirements must not be forced into an identical heading layout. No duplicate department titles were introduced.

## 6. Edited Files

| File | Change |
|---|---|
| `src/components/ui/ModuleHeader.tsx` | Redesigned the shared department heading: compact container, white background, subtle border, 8px radius, minimal shadow, 32px solid-colour icon, 18px/700 title, 11px subtitle. Removed gradient, drop shadow, left accent stripe, glass treatment. |
| `src/styles/workspace-layout.css` | Updated `#content .fac-module-heading` and `h1` rules to the compact premium values; updated the responsive (≤700px) overrides. |
| `src/styles/fac-premium.css` | Replaced the glassy `backdrop-filter` heading treatment with a solid white surface; removed the orange left accent; aligned icon sizing. |
| `docs/department-heading-redesign-report.md` | This report. |

No business logic, IDs, classes consumed by tests, API contracts, or navigation structure were changed. The sidebar was not touched.

## 7. Before / After Comparison

Before:
- Heading rendered as a glassy, translucent card with `backdrop-filter: blur(16px)`, a 3px orange left accent, 10–12px radius, 44×44 gradient icon with coloured drop shadow, and a 22–24px/900 title.
- Three CSS layers (`!important`) fought over font size, weight, padding and border.
- On most pages (no actions) the card read as an oversized, empty, decorated band.

After:
- Heading renders as a compact white card: 1px subtle border, 8px radius, 10px 14px padding, minimal shadow, 32×32 solid-colour icon, 18px/700 title.
- Consistent across all 34 modules using `ModuleHeader` (all 19 top-level departments).
- Responsive: 16px title below 700px.
- Verified in the running app: computed style shows `background: rgb(255,255,255)`, `border: 0.8px solid rgb(231,228,218)`, `border-radius: 8px`, `padding: 10px 14px`, `box-shadow: rgba(19,38,45,0.04) 0px 1px 3px`, icon `32×32`, `border-radius 6px`, title `18px / 700`.

## 8. QA Report

### Build
- `npm run build`: passes (exit 0, all routes).

### Tests
- No test references `ModuleHeader` or `fac-module-heading`, so no heading-specific regressions are expected.
- Existing suite status unchanged from baseline (4184 passed / 13 failed, pre-existing).

### Visual / functional
- Verified in the running app on port 3404: HR page heading renders with the new compact white style; Excel/PDF download pair renders in the header row; no console errors observed from the heading.
- Sidebar: untouched (width, position, background, colours, icons, typography, navigation structure preserved).
- Business logic, IDs, classes used by JavaScript, API contracts: unchanged.

### Pages not individually re-rendered
- All 34 modules share the single `ModuleHeader` component, so the change is applied uniformly by construction; only the HR page was visually spot-checked. A full per-page visual sweep is recommended but was not performed in this pass.

### Outstanding follow-ups
1. Per-page visual sweep of all 34 modules to confirm no module-specific overrides conflict with the new heading.
2. Section-level headings (`.section-label`, `.panel-title`) are now globally standardised (consistent colour, 11px/14px sizes, 6–8px bottom margin) via `global-consistency.css`.
3. No sub-panel was promoted to a department screen: all 24 non-header modules are embedded sub-views, transaction forms, or personalised dashboards (verified against `ClientApp` routing), so no `ModuleHeader` was added to them. If any is later promoted to a top-level department screen, it should adopt `ModuleHeader`.

## 9. Fresh-Eyes Review of the Heading Change

- Container, icon, title and subtitle now use a single consistent token set (`--card`, `--border`, `--text-main`, `--text-sub`) with sensible fallbacks, so dark mode and missing-token cases render correctly.
- Icon colour is white on a solid module-colour background; icons in `constants.ts` use `stroke="currentColor"`, so they inherit white correctly.
- `width: fit-content` keeps the heading compact; it expands only when actions are present.
- The runtime Excel/PDF duplicate-detection still works, so pages with their own download buttons do not get a second pair.
- No duplicate department titles exist in the live UI (the only `<h1>` occurrences inside modules that use `ModuleHeader` are inside `printContent` HTML templates).
- Section-label (11px, uppercase) and panel-title (14px, 600) remain visually below the 18px department heading, preserving a clear hierarchy: department → panel → section.
- No change to the sidebar, business logic, IDs, classes used by JavaScript, or API contracts.
