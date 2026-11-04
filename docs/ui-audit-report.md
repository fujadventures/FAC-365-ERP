# FAC 360 ERP — UI/UX Audit Report

**Date:** 2026-10-10 · **App:** `fujaira-erp` (Next.js 16, React 19, TS, no Tailwind — custom `globals.css` + inline styles) · **Method:** full `src/` code census + 18 rendered module screenshots (desktop 1600px, logged in as Super Admin) + `globals.css` (1164 lines) review.

**Good news first:** the app shell is consistent — one sidebar, one topbar, one content column (`ClientApp.tsx:198-210`). Login, dashboard, HR, Finance, Assets, Administration follow the shared `ModuleHeader` + `module-nav` + stat-tile language and look professional. The problems are *inside* modules, which were built at different times by different hands.

---

## A. Findings (page → issue → correction)

### A1. Page headers — 3 competing patterns
| # | Affected pages | Issue | Correction |
|---|---|---|---|
| H-1 | StrategyPlatform, Requests, KPIModule, Planner, OfficialLetters, FinanceRequestWorkflow, ReportsPanel, LPOManagementSystem, Manager/Employee/ExecutiveDashboard (19 files use no `ModuleHeader`) | Bespoke headers: teal hero banner (Strategy), plain `h2` (Requests, Reports), blue title (KPI), emoji tabs (Planner, Customer Experience) | All modules render shared `ModuleHeader` (icon + title + context line + action slot). Custom heroes become one `ModuleHero` component *only* where a banner is justified |
| H-2 | Marketing, IT, Training | Page has **two headers**: `ModuleHeader` at top + full-bleed gradient hero ("Marketing Dashboard", "IT Operations", "Training Dashboard") restating the same title | Remove in-content hero or fold its CTAs into `ModuleHeader`'s action slot; keep at most one hero per page |
| H-3 | KPI (`KPIModule.tsx`) | Title in bright indigo `#6366F1` — the only module with a colored H1; off-brand | Title uses `--text-main`; module color lives only in the icon box |
| H-4 | Services (`Services.tsx`) | Emoji in heading ("☀️ Services Dashboard"); Planner/Customer Experience emoji tab labels (📊📋➕📄📚🤝📈) | Lucide icons at 15–16px, never emoji, in headings/tabs |

### A2. Stat tiles — 5 anatomies (standardize to 1)
| Variant | Where | Anatomy |
|---|---|---|
| V1 (canonical) | HR, Assets, Admin, Finance | icon-box left, value 20px/800, label 11px, status chip top-right |
| V2 | IT, Projects(header strip) | small label top, big number, no icon |
| V3 | KPI, Work Reports, Exploration, Planner | UPPERCASE label top-left, rounded icon top-right, number |
| V4 | Services, Reports, Customer Experience | colored top-border, centered emoji/icon + label, **colored numbers** (teal/orange/green/red) |
| V5 | Destination | icon left, right-aligned label, number below |
| Extra | IT/Projects header strips | stats crammed into `ModuleHeader`'s action slot (`IT.tsx`, `Projects.tsx`) instead of the tile grid |

**Correction:** one `StatTile` component (V1 anatomy: 34px icon box, 20px/800 value in `--text-main`, 11px label, optional top-right chip). Numbers are never colored except explicit currency/delta semantics. Header action slot holds *actions only*, never stats.

### A3. Buttons — competing CTAs, 3 solid colors in one row
| # | Affected pages | Issue | Correction |
|---|---|---|---|
| B-1 | Planner (`Planner.tsx:~250`) — worst case | One row: "+ New Task" **teal solid** + "📅 New Meeting" **orange solid** + "Export" **green solid**. Three equal-weight solid CTAs + emoji | One primary (dominant action), rest secondary/outline. No emoji in buttons |
| B-2 | Administration (bottom row) | "Create Letter" rust solid + "Receive Letter" white + "Schedule Meeting" rust solid — two primaries compete | Single primary per button group |
| B-3 | Assets `Assets.tsx:285-286`, HR `HR.tsx:230-231` | `btn-primary btn-sm` overridden inline with `borderRadius:20` + brown gradient `linear-gradient(135deg,#A15C2F,#C47A4A)` — off-brand brown, pill shape vs system 10px radius | Use `Button variant="primary" size="sm"`; gradients only from token `--primary-gradient` |
| B-4 | Global | `btn-sm` used 625× as the default button (11px text) — most actions render smaller than the 13px base; `.btn-primary` (12×20, radius 11) vs `.btn-primary-alt` vs `.btn-submit` vs inline styles | One `Button` component, sizes `sm(30px)/md(36px)`; variants primary/secondary/outline/destructive/ghost/icon-only |
| B-5 | `globals.css` v2 layers | 52 `!important` declarations brute-force normalize radii/fonts/shadows *over* inline styles instead of fixing sources — fragile, order-dependent, fights future edits | Tokens + components fix sources; `!important` layer shrinks to a11y/reset only |

### A4. Colors — shadow palette beside the brand
Brand: primary `#005172` · secondary `#4B471A` · neutral `#DAD7CB` · accent `#A85622`. Found in modules:
- **Two greens:** `#1A6B4A` (435×, hard-coded as *the* green) vs token `--success:#2E8B57`. Same for reds `#B83030` vs `#C53030`/`#DC2626`, oranges `#A85622` vs `#EA580C`.
- **Off-brand hues:** indigo `#6366F1` (124×), blue `#2563EB`, slate `#1E293B/#334155/#64748B`, violet `#7C3AED`, teal variants `#0B6E90/#0F6E92/#2C8FAE`, browns `#8B5E3C/#A67B5B/#4B2E15` (IT `IT.tsx:237` + Marketing `Marketing.tsx:260` heroes), `#8B7355`, `#D4A017`, `#22C55E`, `#EAB308`, `#EF4444`, `#818CF8`, `#14B8A6`.
- **Duplicate `BRAND` constants** (`Planner.tsx:5`, `StrategyPlatform.tsx:21`, identical incl. non-brand `navy/slate/indigo`) + Survey report vars (`--navy/--gold/--line`).
- **91 `linear-gradient` occurrences** in modules; hero banners in 3 styles (brown IT/Marketing, teal-green Training, teal Strategy).
- **Top inline backgrounds:** `#fff`, pastels `#FEE2E2/#FEF3C7/#DBEAFE/#dcfce7/#D1FAE5`, neutrals `#f8fafc/#f1f5f9/#F3F4F6` (gray ramp outside brand neutrals).

**Correction:** `src/styles/tokens.css` canonical scale (brand → semantic: `--success #2E8B57`, `--danger #B4432E`, `--warning #C98A1B`, `--info #005172`); single status-color map in `Badge.tsx`; delete duplicate `BRAND` objects; heroes use module color at fixed gradient stops.

### A5. Badges/status — 4 parallel systems
Shared `ui/Badge.tsx` imported by **1 of 44** modules. The rest use: raw `badge badge-*` spans, `status-tag tag-*` (a *second* class system, `globals.css:733-758`), or local impls (`Training.tsx:62`, `SurveyBuilder.tsx:71`, `IT.tsx:118`, `Services.tsx:190`, `Marketing.tsx:70`, `HR.tsx:827` string-built). Same status ("Approved") renders green in one module, teal in another (`Destination.tsx:91` maps `In Progress→#2563EB`, off-brand blue).

**Correction:** extend `Badge` with the full status map (one entry per status, semantic tokens only); delete local badge fns; remove `status-tag` system (alias to `badge` during migration).

### A6. Navigation — 4 in-module patterns
Shared vertical `module-nav` (HR/Finance/Assets/Admin/…) vs horizontal pill tabs in a card (Projects — with "My Budget" wrapping to row 2 + stray toggle pill) vs text tabs (Work Reports) vs emoji pills (Planner, Customer Experience) vs colored multi-tint pills (Destination: rust/blue/green actives).

**Correction:** `ModuleTabs` component (bar + items, teal active, optional icons); `module-nav` stays the vertical variant. One active-tint (teal), never per-tab colors.

### A7. Tables, modals, forms, misc
- **Tables:** consistent teal `th` — keep. But `StrategyPlatform.tsx:88` inlines a gradient `thead`; `Accounting.tsx` uses raw `td` padding overrides. Correction: use `.table-wrap` everywhere incl. Strategy.
- **Modals:** 4 global modals + **every large module embeds its own** `position:fixed inset:0 zIndex:1000` dialog (OfficialLetters 24, Destination 15, Exploration/Requests 14…). Two header styles (`.form-head` vs `.modal-dialog .modal-footer`), two radii (14 vs 18), inline backdrops. Correction: one `Modal` shell (overlay/blur/z + 14px radius + standard head/body/foot); migrate module dialogs to it.
- **Forms:** native v2 restyle exists (`globals.css:1016-1037`) but `.form-window` (420px) vs `.modal-dialog` (1100px) vs inline widths coexist. Correction: sizes `sm(420)/md(640)/lg(960)`.
- **Typography:** v2 already forces Inter everywhere via `!important` (kills Poppins/Futura/Arial inline stacks) — keep the outcome, move to source: type scale `11/12/13/14/16/20/22` only; headings never colored except `--text-main`.
- **Radii census:** inline `borderRadius` 6×156, 8×125, 4×84, 14×82, 10×39, 12×29, 50%×22 — mapped at runtime by v2.2 attribute selectors (`[style*="border-radius: 8px"]`). Fragile (misses `borderRadius:8` numeric form). Correction: token scale `--r-xs 6 / sm 8 / md 10 / lg 14 / pill 999`; numeric values migrated in source.
- **Contrast risks (spot):** `#8C9A9E` 10.5–12px meta text on `#EFEEE7` (~2.6:1); white on `#C98A1B` warning buttons (~2.9:1); emoji-as-icon (no contrast, screen-reader noise). Correction: meta text ≥ `#5C6B70` at ≤12px; warning buttons use dark text `#3C3625` on `#F7EFDD` tint; icons replace emoji.
- **Wrappers, not dead code (verified 2026-10-10):** `BudgetPage` re-exports `EnterpriseBudgetModule`; `FACOfficialLetters`/`OutgoingLetters` render `OfficialLetters` with `mode`; `Documents` is an intentional placeholder page. Do NOT delete. Remaining pair to review in P1: `LPOSystem` vs `LPOManagementSystem`, `Strategy` vs `StrategyPlatform` (only one of each wired in `ClientApp.tsx:157-187`).

### A8. RTL / Arabic — zero support (structural)
`lang` state toggles strings only (`ERPContext.tsx:406-407`); `<html lang="en">` hardcoded (`layout.tsx:31`); **zero** `dir=`, logical properties, or `[dir=rtl]` rules in `src/`; LTR-physical CSS throughout (sidebar left, `border-left` accents, `translateX(4px)` hovers, `left:-4px` indicators); Arabic labels stored (`labelAr`) but never rendered (`Sidebar.tsx:123` uses `item.label`).

**Correction (groundwork):** `document.dir` switching on `toggleLang`, `<html lang>` sync, shell + new components use logical properties (`margin-inline`, `inset-inline-start`, `border-start-start-radius`); migrate physical → logical in `globals.css` shell rules.

---

## B. Priority
- **P0 (done 2026-10-10):** `src/styles/tokens.css` (canonical brand/semantic/type/radius/elevation tokens, zero visual change) + `src/styles/components.css` (button sizes, loading/disabled, modal sizes, hero, RTL logical-property groundwork), wired in `layout.tsx` · new `ui/` primitives: `Button` (primary/secondary/outline/destructive/ghost/icon + loading + a11y), `StatTile` (V1 anatomy), `SectionHeader`, `ModuleTabs`, `EmptyState`, `Modal` · `Badge` map extended to 40+ statuses (consolidation target for local badge fns) · Planner: shared `ModuleHeader` + `ModuleTabs` + single-primary CTA row, emoji removed · KPI: title de-colored, gradient `thead`s → standard teal, indigo buttons → `btn-primary/submit/ghost` (incl. previously empty edit button now labeled) · Customer Experience: `ModuleTabs` + Lucide icons, StatCard emoji→Lucide with off-brand colors mapped to tokens · Services: `SectionHeader` + `filter-pill` classes, heading emoji removed · Strategy: gradient `thead` → standard · `ERPContext.toggleLang` now syncs `<html lang>` + `document.dir` with `erpLang` persistence (RTL groundwork).
- **Verification:** `tsc --noEmit` clean for all touched files (remaining errors pre-existing in `__tests__`); `SurveyAddQuestion` 30/31 (1 remaining proven pre-existing: empty `INITIAL_SURVEYS` seed, fails identically on original code); other suite failures proven pre-existing (mocked-context tests vs others' uncommitted `ClientApp.tsx` changes, e.g. `erpSettings.loginHeading` undefined).
- **P1 (next):** migrate all module dialogs to `Modal` shell · retire `status-tag` system · numeric `borderRadius` migration · hero consolidation (`module-hero`) · dark-theme completion audit per module.
- **P2:** full RTL flip · dead LPO/Strategy pair merge · print styles for letters.
