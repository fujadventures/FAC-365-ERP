# Fujairah Adventures register design

The approved reference is implemented as a shared **presentation layer** in
`src/styles/erp-tables.css`, imported after the existing styles in the root layout.

## Coverage

- Standard tables under the authenticated workspace's `#content` container.
- White/theme-aware surfaces, sand header bands, Ocean Blue hover/focus states,
  13px body text, 12px headings, comfortable rows and subtle separators.
- Existing status badge classes retain their semantic brand colours; existing
  Desert Sunset primary buttons are not replaced.
- Numeric alignment, RTL alignment, event handlers, permissions and records are
  unchanged. No schema or database changes.
- Existing `.table-wrap` containers scroll horizontally. Sticky headers are
  enabled only for bounded wrappers with `data-sticky-header="true"`.

## Exceptions and limitations

- Official `.fac-report-root` report tables and `.corr-table` correspondence
  registers retain their specialist styles. Rules apply only to screen media.
- Add `data-table-design="custom"` to a table or its ancestor to opt out.
- Portal dialogs outside `#content` are not restyled.
- This does not add search, sorting, saved views, pagination or export to modules
  that lack them. Existing functionality remains with each module.
- This does not claim that every department's individual screen has passed QA.

## Spreadsheet column resizing

`ERPTableColumnResize` mounts once inside the authenticated workspace. It adds
drag handles to standard, single-header tables as departments and tabs mount.
Arrow keys resize by 10px (Shift: 40px); Home or double-click restores the
initial width. Tables have compact, non-wrapping rows and horizontal scrolling.
Existing React cell contents and action handlers are not replaced.

IT Tickets uses the declarative `ResizableTable` component instead and is not
enhanced twice. Official reports, correspondence, merged-header/merged-cell
tables, custom colgroups and explicit opt-outs are excluded. Resize handles are
hidden for printing; spreadsheet widths reset on leaving the screen, not saved
to the database. Portal dialogs outside the workspace remain unchanged.

Use `data-column-resize="off"` on a table or ancestor to disable enhancement.

Run `node scripts/check-column-resize.mjs` for seven real Chromium checks covering
pointer dragging, compact rows, non-wrapping dates, keyboard reset, dynamically
mounted tables, print exclusions and teardown. Unit coverage is in
`src/__tests__/TableColumnResize.test.ts`.

## Manual checks

Automated CSS checks: `node scripts/check-table-design.mjs` runs 14 assertions in
headless Chrome, including light/dark colours, numeric alignment, mobile padding,
scrolling, sticky headers, custom/report exclusions and print behaviour. Set
`CHROME_PATH` if Chrome is installed elsewhere.

Component checks: `npx vitest run src/__tests__/ERPTableDesign.test.tsx`.

Check IT, HR, procurement and finance registers in light/dark modes, at desktop
and phone widths. Verify filters, row actions, right-aligned totals, keyboard
focus and print/report previews. Use the opt-out for specialist document layouts.
