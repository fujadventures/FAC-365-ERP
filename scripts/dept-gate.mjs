/**
 * Department gate: is EVERY page of a department the exact approved design?
 *
 *   node scripts/dept-gate.mjs 15-Administration
 *   (env ERP_URL=http://127.0.0.1:3406 to check the check server, default http://127.0.0.1:3405)
 *
 * Takes every .html file in the owner's Desktop design folder for that department
 * ("erp design/<NN-Dept>/"), finds its ERP route in docs/routes/<NN-Dept>.json
 * ({ "<file name>": "/route" }), and runs scripts/design-match.mjs on each.
 *
 * A page FAILS when:
 *   - it has no route in the JSON (not built),
 *   - design-match shows any FAIL,
 *   - design-match shows any SKIP (the owner wants no skips: use the check server with test records),
 *   - design-match could not run.
 * Writes docs/gates/<NN-Dept>.md and exits 1 unless every page passes.
 * Read-only for the ERP; it never changes code or data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const dept = process.argv[2];
if (!dept) { console.error('Usage: node scripts/dept-gate.mjs <NN-Dept>   e.g. 15-Administration'); process.exit(2); }
const DESIGN = process.env.DESIGN_DIR || 'C:\\Users\\Arshed\\OneDrive - Fujairah Government\\Desktop\\erp design';
const folder = path.join(DESIGN, dept);
if (!fs.existsSync(folder)) { console.error('Design folder not found: ' + folder); process.exit(2); }
const routesFile = path.join('docs', 'routes', dept + '.json');
const routes = fs.existsSync(routesFile) ? JSON.parse(fs.readFileSync(routesFile, 'utf8')) : {};
const pages = fs.readdirSync(folder).filter(f => f.endsWith('.html')).sort();

const rows = [];
for (const file of pages) {
  const route = routes[file];
  if (!route) { rows.push({ file, route: '—', pass: 0, fail: 1, skip: 0, result: 'FAIL', why: 'No route in ' + routesFile + ' (page not built)' }); continue; }
  const r = spawnSync(process.execPath, ['scripts/design-match.mjs', path.join(folder, file), route], { encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' }, timeout: 300000 });
  const out = (r.stdout || '') + (r.stderr || '');
  fs.mkdirSync(path.join('design-match', 'gate', dept), { recursive: true });
  fs.writeFileSync(path.join('design-match', 'gate', dept, file.replace('.html', '.txt')), out);
  const count = re => (out.match(re) || []).length;
  const pass = count(/^PASS /gm), fail = count(/^FAIL /gm), skip = count(/^SKIP /gm);
  const ran = /FAIL · screenshots/.test(out);
  const firstFails = [...out.matchAll(/^FAIL  (.+)$/gm)].slice(0, 4).map(m => m[1]).join('; ');
  const ok = ran && fail === 0 && skip === 0;
  rows.push({ file, route, pass, fail: ran ? fail : 1, skip, result: ok ? 'PASS' : 'FAIL',
    why: !ran ? 'design-match did not run: ' + out.split('\n').find(l => /Error/.test(l))?.slice(0, 160) : fail ? firstFails : skip ? `${skip} skipped (add records on the check server)` : '' });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${file}  ->  ${route}   (${pass} pass, ${fail} fail, ${skip} skip)`);
}
for (const r of rows.filter(r => r.route === '—')) console.log(`FAIL  ${r.file}  ->  not built`);

const bad = rows.filter(r => r.result !== 'PASS');
const md = [`# Design gate · ${dept}`, '', `Checked ${new Date().toISOString().slice(0, 16).replace('T', ' ')} against ${process.env.ERP_URL || 'http://127.0.0.1:3405'}.`, '',
  `**${bad.length ? 'NOT DONE' : 'DONE'}: ${rows.length - bad.length} of ${rows.length} pages match the design exactly.**`, '',
  '| Design file | ERP route | Pass | Fail | Skip | Result | Why |', '|---|---|---|---|---|---|---|',
  ...rows.map(r => `| ${r.file} | ${r.route} | ${r.pass} | ${r.fail} | ${r.skip} | ${r.result} | ${r.why} |`)].join('\n');
fs.mkdirSync(path.join('docs', 'gates'), { recursive: true });
fs.writeFileSync(path.join('docs', 'gates', dept + '.md'), md + '\n');
console.log(`\n${bad.length ? 'NOT DONE' : 'DONE'}: ${rows.length - bad.length} of ${rows.length} pages match · report: docs/gates/${dept}.md`);
process.exitCode = bad.length ? 1 : 0;
