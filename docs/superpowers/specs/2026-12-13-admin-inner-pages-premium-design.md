# Administration inner pages — premium pass (design)

Date: 13 Dec 2026. Owner: Administration (Halima Al-Kindi). Status: awaiting approval.
Chosen direction: **A — refined institutional** (from three options: A institutional, B editorial, C modern product).

## Intent

The nine rebuilt inner pages already work and hold real data, but they read as a
neutral admin template: a cramped header, flat KPI tiles, two stacked advisory
banners, and a table that wraps letter numbers and clips Arabic subjects.
Make the pages feel like a designed government product — same structure, same
data, same actions, better craft.

## Goals

- One shared change: every rebuilt page improves because they all render through
  `src/components/proto-v2/PageV2.tsx` inside `ProtoV2`'s shadow root.
- Fix the concrete defects visible at 1440px: header balance, KPI hierarchy,
  banner weight, table wrapping/clipping.
- Use the approved palette properly: ocean as the structural accent, sun and
  moss as tone signals, dune for quiet fills.
- Keep every behaviour, status name, record and action exactly as it is.

## Non-goals (this pass)

- Not the Administration dashboard (`AdminOverview`) or My Budget.
- Not the app shell: sidebar, top bar, search, theme toggle stay untouched.
- No dark mode, no Arabic translation, no new data, no new endpoints.
- Not the known functional gaps (multi-facet filters, column sort, paging,
  per-record print, meeting sub-views, document expiry).
- Don't edit `design-mockups/prototype-v2/` — the owner's approved files stay as
  they are. The premium layer lives in the app.

## Anti-goals

- A page that looks richer but reads slower: no extra vertical chrome, no
  decorative charts without a real series, no invented deltas.
- Drifting into a second design language: no new fonts, no new palette, no
  glass-for-glass-sake, no rounded-blob shadows.

## Constraints

- Pages render inside a shadow root (`ProtoV2`), so the prototype stylesheet is
  the only style that applies; the app's `#content [class*="card"]` and
  `button:not(.mng-item)` traps cannot reach in. New CSS must be scoped `:host`.
- Text ≥ 12px, contrast ≥ 4.5:1, focus-visible ring kept, light mode.
- No emoji icons; SVG only (`proto-v2/icons.tsx`).
- `npx tsc --noEmit` clean (ignore existing `(marketing)` errors), full
  `npx vitest run` green — this includes `AdminPagesV2.test.tsx` (24 tests) and
  the Finance Requests page, which shares `PageV2`.

## Approach and why the others lost

- **A. Refined institutional** — keep the signed-off structure, rebuild its
  craft layer: balanced header, real KPI hierarchy, one advisory strip,
  disciplined table typography and cell rules, restrained depth and motion.
  Cheapest, reversible, fixes the real defects. **Chosen.**
- **B. Editorial** — print-like rules, 40px title, much more air. Beautiful in a
  report, wastes vertical space in a working register, and moves away from the
  approved look.
- **C. Modern product** — dune page wash behind raised cards, 12px radii,
  hover elevation, animated tab underline. Trendiest, but changing the page
  background fights the app shell and drifts furthest from the approved design.

## What changes

### 1. Header (`.head`, `.ht`, `.hf`, `.crumb2`)

- Breadcrumb moves **above** the title as a 12px uppercase eyebrow
  (`letter-spacing:.06em`, `#6B6464`); the `home` icon stays, the duplicate
  crumb line below the header goes.
- Title 30px/700, tracking `-.02em`; purpose 14px `#5E5555`, `max-width:58ch`,
  two lines maximum.
- `.ht{flex:1 1 auto;min-width:0}`, `.hf{flex:0 0 auto}` — the title gets the
  space back instead of being squeezed by the controls.
- Selects: `white-space:nowrap` so "This month" stops breaking; 40px height,
  12px labels above (unchanged).
- Header closes with `padding-bottom:18px;border-bottom:1px solid rgba(37,37,37,.08)`
  and 24px to the KPI row.

### 2. KPI tiles (`.k6`)

- Grid: six equal columns, 14px gap, `min-height:112px`, padding `16px 18px`.
- Top row: 32px tone-tinted icon plate (`li` tone: ocean wash / sun wash /
  moss wash / crit wash) + label 11px uppercase, tracked `.06em`, ellipsis.
  The floating corner dot is removed.
- Value: **32px/700**, `font-variant-numeric:tabular-nums`, tracking `-.02em`.
- Note line: 12px `#6B6464`, single line ellipsis, led by a 6px tone dot —
  this keeps the ok/at/cr signal without a stray corner dot.
- Hover: −2px lift, deeper shadow, 2px tone bar along the bottom edge.
- Selected (clicked KPI filters the table): 1px ocean ring + 3% ocean wash,
  replacing the current 2px inset outline.
- **Sparkline (only with a real series):** `PageConfig.dateOf?: (row)=>string`;
  when present, the tile shows a 6-month count sparkline from that page's own
  rows (letters, approvals, meetings, documents, records — all have dates).
  No `dateOf` → no sparkline. No invented numbers, and no delta chips in this
  pass (there is no last-year baseline in the data).

### 3. Advisory strip (`.rnote`)

- One visual type instead of two competing banners: 1px border, 3px tone rule
  on the left, 26px tone icon chip, 13px text, radius 12px.
- `in` = white surface (informational), `at`/`cr` = tone-washed surface.
- Consecutive notes stack with 8px gaps, total height kept under ~90px.

### 4. Panels (`.pn`, `.ph`, `.hbar`)

- Padding 20px, radius 18px, one shadow level
  (`inset 0 1px 0 #fff, 0 1px 2px rgba(37,37,37,.04), 0 18px 34px -28px rgba(0,77,114,.45)`).
- Panel icon 30px in a 8% ocean wash; title 15.5px/600; sub 12px.

### 5. Table card (`.pn.tp`, `.tabs2`, `.tb`, `.t`)

- Card padded at the edges only: header/tabs/toolbar get 20px inner padding,
  the table runs full-bleed to the card edge.
- Tabs: 13.5px, active ocean with 2px underline, count chips 11.5px in dune wash.
- Toolbar: search 40px, selects 40px nowrap, buttons 32px, one 8px rhythm.
- `th`: 11.5px uppercase, tracking `.06em`, `#6B6464`, `#F7F6F1` fill, sticky.
- `td`: 13px, padding `13px 14px` (rows ≈52px), dividers `#ECEAE2`.
- **Cell rules (the defect fix):** `ref`, `num`, `money`, `date`, `status`,
  person-avatar cells are `nowrap`; the subject/text column gets
  `max-width:42ch` with a 2-line clamp and `overflow:hidden`; first column
  `min-width:168px`. `[dir=rtl]` keeps the Arabic subject readable instead of
  clipped.
- Person cell: 28px avatar with an ocean→dune wash, 11.5px/700 initials, 13px/600 name.
- Status pill: 24px, 12px/600, 6px leading dot in currentColor.
- Row hover: `#FAF9F5`, the trailing chevron fades in and shifts 2px.

### 6. Motion

- One curve `cubic-bezier(.22,1,.36,1)`; hover 160ms, drawer 220ms slide,
  entrance 8px rise + fade over 260ms, 20ms row stagger capped at 10.
- `prefers-reduced-motion: reduce` disables all of it inside the shadow root.

## Where it lives

| File | Change |
|---|---|
| `src/components/proto-v2/premium.ts` | **New.** `premiumCss` string — the design layer above the prototype sheet (~250 lines, scoped `:host`). |
| `src/components/proto-v2/ProtoV2.tsx` | Append `premiumCss` after `scoped` in the injected `<style>`. |
| `src/components/proto-v2/PageV2.tsx` | Move the breadcrumb into `.head`; restructure the KPI tile internals (plate + label row, value, note); optional sparkline from `dateOf`; cell class hooks for `ref`/`text`/`status`. |
| `src/components/proto-v2/types.ts` | Add optional `dateOf` to `PageConfig`. |
| `administration/Admin*V2.tsx` | `dateOf` one-liners where a real date exists. |

`css.ts` is generated from the design folder, so it is **not** edited and not
regenerated by this work — the premium layer is additive and can be removed in
one line if the owner dislikes it.

## What is left to the builder

- Exact easing/shadow numbers may be tuned against the screenshots; the
  measurements above are the target, not a contract.
- Whether the sparkline earns its place on every register page — if it reads as
  noise at 1440px, drop it (it is additive, per page).

## Checks

1. `npx tsc --noEmit` — 0 errors (marketing page errors excepted).
2. `npx vitest run` — all green, including `AdminPagesV2.test.tsx` and the
   Finance Requests page that shares the layout.
3. Screenshots at 1440px for Outgoing, Incoming, Approvals, Documents, Records
   and Calendar; plus 1280px and 1920px for Outgoing. No console errors.
4. Contrast spot-check on muted text and tone chips ≥ 4.5:1; nothing below 12px.
5. Reduced-motion pass: no transforms or transitions.
6. Arabic subject in an outgoing row renders fully, unclipped, RTL-correct.
