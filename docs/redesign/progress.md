# FAC 360 redesign — progress

Last updated: 2026-12-12

## Method (from the finished examples)

1. Port the prototype page's `<main>` 1:1 into a React component in
   `src/components/modules/<module>/<Module>Dashboard.tsx`.
2. Scoped CSS `<module>-prototype.css`, every rule under `#content .<root>`.
3. Figures in `src/lib/<module>-dashboard.ts` (pure functions, unit tested).
4. Wire the module screen to the component with real state.
5. `ViewExport` with a `useRef` root; no `ProtoDashboard`.

## Status

| Page | Status | Notes |
|---|---|---|
| HR dashboard (04-HR) | DONE | reference implementation |
| Projects dashboard (06-Projects) | DONE | reference implementation |
| Finance dashboard (03-Finance) | IN PROGRESS | 1:1 port in `src/components/modules/finance/FinanceDashboard.tsx` + `finance-prototype.css`, figures from `src/lib/finance-dashboard.ts` (15 unit tests). Real data: budget totals, cash position, receivables aging, supplier/customer queues. Gaps: Reporting-period select is disabled (no period filter yet), Excel/PDF pair appears only when a table is on screen, below-the-fold panes not yet checked at 375px. |
| Finance → Accounting (03-Finance--accounting) | DONE (transactions tab) | Head + 6 KPI cards + prototype table shell; all 9 columns, **+ Add voucher**, type filter, search and row actions kept. Figures: `accountingSummary(mapVouchers(shownVouchers))`, calendar month, real vouchers only. Verified: console clean, `tsc` clean, **4,322 tests pass**, no sideways scroll at 1024px and 375px. Dark mode: KPI cards, pane borders, buttons and empty state fixed (page scope, decision A). Open: table header still light in dark mode (accounting table uses inline styles; selector fix applied, needs one confirmation shot), sidebar/action bar dark theme is global (option B), and COA/ledger/fiscal/reconciliation chrome. |
| Finance -> Budgets (/finance/budget) | DONE (design) | New BudgetManagement.tsx + inance-budget.ts (13 tests). Head, status cards (only statuses the records carry), filter + search, table (Department, FY, Allocated, Committed, Used, Used %, Status) + Total row. Old budget block kept as udget-legacy (unreachable) so no workflow code is lost. Open: Budget transfers + document/comment tabs not wired yet. |
| Administration (15) | DONE | `AdminOverview`, real data |
| Organization (01) | TODO | still `OrganizationDashboard` (old design) |
| Assets, Events, IT, Marketing, Training, Destinations | REVERTED | were on `ProtoDashboard` (fake numbers); restored to their live screens until ported. No `ProtoDashboard`/`ProtoView` use remains anywhere. |
| 125 sub-pages | TODO | none ported yet |
| 13 manager overviews, 13 feature screens | TODO | not started |

## Gaps / decisions open

- Finance: prototype shows six KPI cards; ERP can produce Approved budget, Open
  commitments, Actual spending, Available budget, Cash position, Receivables due.
  Confirmed — all six are real.
- "This month" vs fiscal period on the accounting register — not yet agreed.
- Row click on the accounting register: open modal in place, or navigate? — not yet agreed.

## Next step

Accounting register (`03-Finance--accounting.html`): lib + component done, wiring pending.

- `src/lib/finance-accounting.ts` — merged register (posted entries + purchase rows, decision C),
  summary (this month / pending / records / overdue / average / this year), latest-first sort, filter.
  15 unit tests in `src/__tests__/FinanceAccountingLib.test.ts`.
- `src/components/modules/finance/FinanceAccounting.tsx` — head, six KPI cards, search, register table,
  row click callback. **Not yet mounted** in `Finance.tsx`, so the screen is unchanged.
- Next: the register is **not** in `Finance.tsx` — the accounting view renders
  `<Accounting embedded />` (`src/components/modules/Accounting.tsx`). Mounting
  means mapping that component's posted entries into `AccountingRow[]` and
  keeping its drawer/actions, so it is a step of its own.
- Mount point found (decision A — transactions tab only):
  `Accounting.tsx` line ~506 `<PageActionBar title={tab === 'transactions' ? voucherMeta.label : undefined}>`
  carries the voucher-type filter and the **+ Add voucher** button; the register
  table renders below it. The port must keep that action bar, the type filter,
  the search and the row drawer, and restyle only the KPI + table area.
  `mapVouchers(shownVouchers, voucherMeta.label)` now converts vouchers into
  `AccountingRow[]` (18 lib tests green).
