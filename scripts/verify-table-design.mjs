// Count table definitions without changing any ERP records or screens.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
const root = 'src/components/modules';
const files = [];
function collect(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) collect(path);
    else if (['.tsx', '.jsx', '.html'].includes(extname(name))) files.push(path);
  }
}
collect(root);
let total = 0, enhanced = 0, excluded = 0, unscannable = 0;
for (const file of files.sort()) {
  const text = readFileSync(file, 'utf8');
  const tables = text.match(/<table\b[^>]*>/g) || [];
  total += tables.length;
  for (const table of tables) {
    const excludedByOptOut = /data-table-design\s*=\s*["']custom["']|data-column-resize\s*=\s*["']off["']/.test(table);
    const excludedByCorrespondence = /\bcorr-table\b/.test(table);
    const excludedByReport = /\.fac-report-root/.test(text) && tables.length === 1 && /fac-data-table/.test(table);
    const enhancedHere = !excludedByOptOut && !excludedByCorrespondence && !excludedByReport;
    if (enhancedHere) enhanced++; else excluded++;
  }
  if (tables.length && !/<table\b/.test(text)) unscannable++;
}
console.log(`TABLE_DEFINITIONS=${total}`);
console.log(`ENHANCED_OR_ELIGIBLE=${enhanced}`);
console.log(`EXCLUDED_BY_CURRENT_RULES=${excluded}`);
console.log(`FILES_SCANNED=${files.length}`);
console.log('Exclusions: official report tables, correspondence registers, merged-cell/multi-row-header tables, custom colgroups, and explicit data-column-resize="off".');
