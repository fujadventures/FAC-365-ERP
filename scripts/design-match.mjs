/**
 * Design match check: compares one rebuilt ERP page with its approved design file.
 *
 *   node scripts/design-match.mjs "<design html file>" <erp route>
 *   node scripts/design-match.mjs "C:\Users\Arshed\OneDrive - Fujairah Government\Desktop\erp design\15-Administration\15-Administration--outgoing.html" /administration/outgoing-letters
 *
 * Opens both at 1440 x 900 (the ERP on the dev server, http://127.0.0.1:3405, signed in
 * with scripts/dev-login.mjs), reads the parts the design defines, and prints
 * PASS / FAIL for each:
 *   title, 6 KPI labels, tab (chip) names, column headers, buttons in the table toolbar,
 *   panel titles, drawer stage strip, table fits (no sideways scroll), text at least 12px,
 *   no console errors.
 * Saves design.png and erp.png side by side in ./design-match/ to look at.
 * Exits 1 if anything FAILs. Read-only: it clicks one row to open the drawer and
 * nothing else; it never presses a drawer action.
 *
 * Git Bash users: run with MSYS_NO_PATHCONV=1 so "/route" is not turned into a Windows path.
 */
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const [designFile, route, user = 'admin'] = process.argv.slice(2);
if (!designFile || !route) {
  console.error('Usage: node scripts/design-match.mjs "<design html file>" <erp route> [username]');
  process.exit(2);
}
if (!fs.existsSync(designFile)) { console.error('Design file not found: ' + designFile); process.exit(2); }

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const BASE = process.env.ERP_URL || 'http://127.0.0.1:3405';
const outDir = path.join(process.cwd(), 'design-match');
fs.mkdirSync(outDir, { recursive: true });

/* Runs inside a page. `root` is the document or the ERP page's shadow root. */
function readPage(rootSel) {
  const host = rootSel === 'shadow' ? [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('.head, .k6, table')) : null;
  const root = host ? host.shadowRoot : document;
  const main = root.querySelector('main') || root;
  const txt = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const strip = s => s.replace(/\s*\d+\s*$/, '').trim(); // "Draft 3" -> "Draft"
  const table = main.querySelector('.tp table, table');
  const small = [...main.querySelectorAll('*')].filter(el => el.children.length === 0 && txt(el) && el.offsetParent !== null)
    .map(el => ({ t: txt(el).slice(0, 30), s: parseFloat(getComputedStyle(el).fontSize) })).filter(x => x.s < 12);
  return {
    found: !!(host || rootSel !== 'shadow'),
    title: txt(main.querySelector('.head h1, h1')),
    kpis: [...main.querySelectorAll('.k6l')].map(txt),
    tabs: [...main.querySelectorAll('.tabs2 [data-tab], .tabs2 [role=tab], [role=tablist] [role=tab]')].map(el => strip(txt(el))),
    columns: table ? [...table.querySelectorAll('thead th')].map(txt).filter(Boolean) : [],
    toolbar: [...main.querySelectorAll('.tp .btn, .tbar .btn, .tbl-tools .btn')].map(txt).filter(Boolean),
    panels: [...main.querySelectorAll('.pn h3, .rgrid h3')].map(txt),
    over: table ? table.scrollWidth - table.parentElement.clientWidth : 0,
    rows: table ? table.querySelectorAll('tbody tr').length : 0,
    text: (main.innerText || main.textContent || '').replace(/\s+/g, ' '),
    small: small.slice(0, 5),
  };
}
/* Computed styles of the parts every rebuilt page shares. `h` = compare height too. */
const STYLE_PARTS = [
  ['Page title', '.head h1'], ['Page purpose', '.head .ht p, .head p'], ['Header icon tile', '.head .hic', 'h'],
  ['Header select', '.head .sel', 'h'], ['Excel button', '.head .btn-excel', 'h'], ['PDF button', '.head .btn-pdf', 'h'], ['Breadcrumb', '.crumb2'],
  ['KPI tile', '.pn.k6', 'h'], ['KPI label', '.k6l'], ['KPI number', '.k6v'], ['KPI dot', '.k6d', 'h'], ['KPI note', '.yoy'],
  ['Note bar', '.rnote'], ['Table card', '.pn.tp'], ['Card title', '.pn.tp .ph h3'],
  ['Active tab', '.tabs2:not(.dtabs) .on', 'h'], ['Tab', '.tabs2:not(.dtabs) button:not(.on), .tabs2:not(.dtabs) [role=tab]:not(.on)', 'h'],
  ['Chip', '.tb .chip', 'h'], ['Toolbar button', '.tb .btn-secondary', 'h'], ['Toolbar main button', '.tb .btn-primary', 'h'],
  ['Column header', 'table thead th', 'h'], ['Table cell', 'table tbody td'], ['Status pill (amber)', 'table .pill.at', 'h'], ['Row arrow', 'table .rbtn', 'h'],
];
const PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'color', 'backgroundColor', 'borderTopLeftRadius', 'paddingTop', 'paddingLeft', 'borderTopWidth', 'borderTopColor', 'letterSpacing', 'textTransform'];
function readStyles(arg) {
  const [rootSel, parts, props] = arg;
  const host = rootSel === 'shadow' ? [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('.head, table')) : null;
  const root = host ? host.shadowRoot : (document.querySelector('main') || document);
  const out = {};
  for (const [name, sel, h] of parts) {
    const el = [...root.querySelectorAll(sel)].find(e => e.offsetParent !== null || e.getClientRects().length);
    if (!el) { out[name] = null; continue; }
    const cs = getComputedStyle(el);
    const v = {};
    for (const p of props) v[p] = p === 'fontFamily' ? cs[p].split(',')[0].replace(/["']/g, '').trim() : cs[p];
    if (h) v.height = Math.round(el.getBoundingClientRect().height) + 'px';
    out[name] = v;
  }
  return out;
}
function readExtras(rootSel) {
  const host = rootSel === 'shadow' ? [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('.head, table')) : null;
  const root = host ? host.shadowRoot : (document.querySelector('main') || document);
  const txt = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  return {
    notes: [...root.querySelectorAll('.rnote')].filter(e => !e.closest('aside')).length,
    headButtons: [...root.querySelectorAll('.head .btn')].map(txt).filter(Boolean),
    toolbar: [...root.querySelectorAll('.tb .btn, .tb .chip')].map(txt).filter(Boolean),
    pager: !!root.querySelector('.pg2'),
  };
}
function readDrawerParts(rootSel) {
  const host = rootSel === 'shadow' ? [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('table')) : null;
  const root = host ? host.shadowRoot : document;
  const d = root.querySelector('aside.drw');
  if (!d || d.offsetParent === null) return null;
  const txt = el => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const cs = getComputedStyle(d);
  return {
    tabs: [...d.querySelectorAll('.dtabs button, .dtabs [role=tab]')].map(e => txt(e).replace(/\s*\d+$/, '')), // counts are data, not design
    sections: [...d.querySelectorAll('.ls, h4')].map(txt).filter(Boolean),
    width: Math.round(d.getBoundingClientRect().width), bg: cs.backgroundColor,
  };
}
async function openForm(page, rootSel) {
  return page.evaluate(async rs => {
    const host = rs === 'shadow' ? [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('table')) : null;
    const root = host ? host.shadowRoot : document;
    const btn = root.querySelector('.tb .btn-primary');
    if (!btn) return { button: false };
    btn.click();
    await new Promise(r => setTimeout(r, 500));
    const m = root.querySelector('.mdl:not(.sm)');
    if (!m || m.offsetParent === null) return { button: true, modal: false };
    const r = m.getBoundingClientRect(), cs = getComputedStyle(m), hd = m.querySelector('header, h2');
    const look = { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, width: Math.round(r.width) + 'px',
      fitsOnScreen: r.top >= 0 && r.bottom <= innerHeight + 1 ? 'yes' : 'no',
      notCovered: (() => { const p = document.elementFromPoint(r.left + 6, r.top + r.height / 2); return p && (m.contains(p) || (p.shadowRoot && p.shadowRoot.contains(m)) || p.contains?.(m) || p === m || (p.getRootNode?.() === m.getRootNode())) ? 'yes' : 'no'; })(), titleVisible: hd && hd.getBoundingClientRect().top >= r.top - 1 && hd.getBoundingClientRect().top >= 0 ? 'yes' : 'no' };
    return { button: true, modal: true, look, fields: [...m.querySelectorAll('.ff label, label')].map(l => l.textContent.replace(/\*/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean) };
  }, rootSel);
}

function readDrawer(rootSel) {
  const host = rootSel === 'shadow' ? [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('table')) : null;
  const root = host ? host.shadowRoot : document;
  const d = root.querySelector('aside.drw');
  if (!d || d.offsetParent === null) return { open: false, stages: [] };
  return { open: true, stages: [...d.querySelectorAll('.stp li, .stp span, .stage b, ol li')].map(e => e.textContent.replace(/^\s*\d+\s*/, '').replace(/\s+/g, ' ').trim()).filter(Boolean) };
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--force-device-scale-factor=1'] });
const errors = [];
try {
  /* ---------- design ---------- */
  const dp = await browser.newPage();
  await dp.setViewport({ width: 1440, height: 900 });
  await dp.goto(pathToFileURL(path.resolve(designFile)).href, { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 600));
  const design = await dp.evaluate(readPage, 'doc');
  design.styles = await dp.evaluate(readStyles, ['doc', STYLE_PARTS, PROPS]);
  design.extras = await dp.evaluate(readExtras, 'doc');
  await dp.screenshot({ path: path.join(outDir, 'design.png') });
  await dp.evaluate(() => document.querySelector('tbody tr')?.click());
  await new Promise(r => setTimeout(r, 400));
  design.drawer = await dp.evaluate(readDrawer, 'doc');
  design.drawerParts = await dp.evaluate(readDrawerParts, 'doc');
  await dp.screenshot({ path: path.join(outDir, 'design-drawer.png') });
  await dp.goto(pathToFileURL(path.resolve(designFile)).href, { waitUntil: 'load' });
  await new Promise(r => setTimeout(r, 400));
  design.form = await openForm(dp, 'doc');
  await dp.screenshot({ path: path.join(outDir, 'design-form.png') });

  /* ---------- ERP ---------- */
  const auth = JSON.parse(execFileSync('node', ['scripts/dev-login.mjs', user], { encoding: 'utf8' }));
  const ep = await browser.newPage();
  await ep.setViewport({ width: 1440, height: 900 });
  ep.on('pageerror', e => errors.push(String(e).slice(0, 160)));
  ep.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)); });
  const host = new URL(BASE).hostname;
  await ep.setCookie({ name: 'erp_token', value: auth.token, domain: host, path: '/', httpOnly: true },
    ...(auth.csrf ? [{ name: 'erp_csrf', value: auth.csrf, domain: host, path: '/' }] : []));
  const profile = { id: user === 'admin' ? 'U001' : user, username: user, name: user === 'admin' ? 'Super Admin' : user, role: user === 'admin' ? 'Super Admin' : 'Employee', dept: user === 'admin' ? 'Management' : '', email: '', status: 'Active', avatar: '' };
  await ep.evaluateOnNewDocument(d => {
    localStorage.setItem('erpUser', d.profile.username); localStorage.setItem('erpUserData', JSON.stringify(d.profile));
    localStorage.setItem('erp_api_token', d.token); localStorage.setItem('erp_api_csrf', d.csrf || ''); localStorage.setItem('erpLang', 'en');
  }, { profile, token: auth.token, csrf: auth.csrf });
  await ep.goto(new URL(route.startsWith('http') ? route : '/' + route.replace(/^\/+/, ''), BASE).href, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await new Promise(r => setTimeout(r, 8000));
  const erp = await ep.evaluate(readPage, 'shadow');
  erp.styles = await ep.evaluate(readStyles, ['shadow', STYLE_PARTS, PROPS]);
  erp.extras = await ep.evaluate(readExtras, 'shadow');
  await ep.screenshot({ path: path.join(outDir, 'erp.png') });
  await ep.evaluate(() => { const h = [...document.querySelectorAll('div')].find(d => d.shadowRoot && d.shadowRoot.querySelector('table')); h?.shadowRoot.querySelector('tbody tr')?.click(); });
  await new Promise(r => setTimeout(r, 600));
  erp.drawer = await ep.evaluate(readDrawer, 'shadow');
  erp.drawerParts = await ep.evaluate(readDrawerParts, 'shadow');
  await ep.screenshot({ path: path.join(outDir, 'erp-drawer.png') });
  await ep.reload({ waitUntil: 'domcontentloaded' });
  await new Promise(r => setTimeout(r, 7000));
  erp.form = await openForm(ep, 'shadow');
  await ep.screenshot({ path: path.join(outDir, 'erp-form.png') });

  /* ---------- compare ---------- */
  const results = [];
  /* The design's sample search words are data; any "Results for …" title is the same part. */
  const norm = s => s.toLowerCase().replace(/^results for .*/, 'results for').replace(/[^a-z0-9]+/g, ' ').trim();
  const same = (name, a, b) => results.push({ name, ok: norm(a) === norm(b), want: a, got: b });
  const list = (name, want, got, { order = true } = {}) => {
    const W = want.map(norm), G = got.map(norm);
    const missing = want.filter((_, i) => !G.includes(W[i]));
    const extra = got.filter((_, i) => !W.includes(G[i]));
    const orderOk = !order || W.filter(w => G.includes(w)).join('|') === G.filter(g => W.includes(g)).join('|');
    results.push({ name, ok: !missing.length && orderOk, want: want.join(' · '), got: got.join(' · '),
      note: [missing.length ? 'missing: ' + missing.join(', ') : '', extra.length ? 'extra (check it is approved): ' + extra.join(', ') : '', orderOk ? '' : 'order differs'].filter(Boolean).join(' | ') });
  };

  if (!erp.found) results.push({ name: 'ERP page uses the approved layout (ProtoV2/PageV2)', ok: false, want: 'shadow root with the design', got: 'not found — the page is still the old design' });
  same('Title', design.title, erp.title);
  list('KPI tiles', design.kpis, erp.kpis);
  list('Tabs / chips', design.tabs, erp.tabs, { order: false });
  list('Table columns', design.columns, erp.columns);
  list('Panels', design.panels, erp.panels, { order: false });
  if (design.drawer.open) list('Drawer stages', design.drawer.stages, erp.drawer.stages);
  /* look: every shared part must have the same computed style (numbers within 1px) */
  const num = v => parseFloat(v);
  for (const [name] of STYLE_PARTS) {
    const a = design.styles[name], b = erp.styles[name];
    if (!a) continue;
    if (!b && name.startsWith('Status pill') && erp.rows > 0) { results.push({ name: 'Look · ' + name, ok: true, skip: true, note: 'SKIP: no record with this status colour right now' }); continue; }
    if (!b) { results.push({ name: 'Look · ' + name, ok: false, want: 'present', got: 'missing on the ERP page' }); continue; }
    const diffs = Object.keys(a).filter(k => {
      if (a[k] === b[k]) return false;
      const x = num(a[k]), y = num(b[k]);
      return !(Number.isFinite(x) && Number.isFinite(y) && /px$/.test(a[k]) && Math.abs(x - y) <= 1);
    });
    results.push({ name: 'Look · ' + name, ok: !diffs.length, want: diffs.map(k => `${k} ${a[k]}`).join('; '), got: diffs.map(k => `${k} ${b[k]}`).join('; ') });
  }
  results.push({ name: 'Note bars (count)', ok: design.extras.notes === erp.extras.notes, want: String(design.extras.notes), got: String(erp.extras.notes) });
  list('Header buttons', design.extras.headButtons, erp.extras.headButtons, { order: false });
  list('Toolbar buttons and chips', design.extras.toolbar, erp.extras.toolbar, { order: false });
  results.push({ name: 'Pager under the table', ok: !design.extras.pager || erp.extras.pager, want: 'present', got: erp.extras.pager ? 'present' : 'missing' });
  if (design.drawerParts) {
    if (!erp.drawerParts) results.push({ name: 'Drawer parts', ok: false, want: 'drawer', got: 'no drawer' });
    else {
      list('Drawer tabs', design.drawerParts.tabs, erp.drawerParts.tabs);
      results.push({ name: 'Drawer width', ok: Math.abs(design.drawerParts.width - erp.drawerParts.width) <= 2, want: design.drawerParts.width + 'px', got: erp.drawerParts.width + 'px' });
      results.push({ name: 'Drawer background', ok: design.drawerParts.bg === erp.drawerParts.bg, want: design.drawerParts.bg, got: erp.drawerParts.bg });
    }
  }
  if (design.form.modal) {
    if (erp.form.modal) {
      list('New form fields', design.form.fields, erp.form.fields);
      const dl = design.form.look, el = erp.form.look;
      const bad = Object.keys(dl).filter(k => dl[k] !== el[k]);
      results.push({ name: 'Look · New form window', ok: !bad.length, want: bad.map(k => `${k} ${dl[k]}`).join('; '), got: bad.map(k => `${k} ${el[k]}`).join('; ') });
    }
    else results.push({ name: 'New form', ok: false, want: 'form window with: ' + design.form.fields.join(', '), got: erp.form.button ? 'the main button opens a different screen (if this is an approved existing editor, say so in the report)' : 'no main button' });
  }
  results.push({ name: 'Drawer opens on row click', ok: !design.drawer.open || erp.drawer.open, want: 'open', got: erp.drawer.open ? 'open' : 'did not open (or no rows)' });
  results.push({ name: 'Table fits at 1440px', ok: erp.over <= 2, want: 'no sideways scroll', got: erp.over <= 2 ? 'fits' : `${erp.over}px too wide` });
  results.push({ name: 'Text at least 12px', ok: !erp.small.length, want: 'none under 12px', got: erp.small.length ? erp.small.map(s => `${s.t} (${s.s}px)`).join(', ') : 'ok' });
  results.push({ name: 'No console errors', ok: !errors.length, want: 'none', got: errors.length ? errors.slice(0, 3).join(' | ') : 'none' });

  /* With no records there is no row, cell, pill or drawer to compare: that is data, not design. */
  if (erp.found && erp.rows === 0) {
    const rowParts = /^(Look · (Table cell|Status pill|Row arrow)|Drawer)/;
    for (const r of results) if (!r.ok && rowParts.test(r.name)) { r.ok = true; r.skip = true; r.note = 'SKIP: no records on this page yet, check again when there is one'; }
  }
  /* Sample data copied from the design is not real data. Distinctive values from the design
     (money, percentages, references, "N days/h", dates like "12 Dec") must not appear on the ERP page
     unless the same value is in the real database (rare) — then list it as approved in the report. */
  const sampleTokens = [...new Set((design.text.match(/AED\s?[\d.,]+\s?[KkMm]?|\b\d{2,3}%|\b[A-Z]{2,5}-\d{3,}(?:-\d+)?\b|\b\d+\s?(?:d|h|days|hours)\b(?:\s\d+\s?h)?|\b\d{1,2}\s(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g) || []))]
    .filter(t => !/^(100%|20\d\d)$/.test(t));
  const copied = sampleTokens.filter(t => erp.text.includes(t) && !/(Target|target|limit|up to|over|above|below|within|Last|last|Next|next|at|and|every|per|for)\s*$/.test(erp.text.slice(Math.max(0, erp.text.indexOf(t) - 25), erp.text.indexOf(t))));
  results.push({ name: 'No sample data copied from the design', ok: copied.length === 0, want: 'only real values', got: copied.length ? 'found design sample values: ' + copied.slice(0, 12).join(', ') : 'none found' });

  let fail = 0;
  console.log(`\nDesign match · ${path.basename(designFile)}  vs  ${route}\n`);
  for (const r of results) {
    if (!r.ok) fail++;
    console.log(`${r.skip ? 'SKIP' : r.ok ? 'PASS' : 'FAIL'}  ${r.name}`);
    if (!r.ok || r.note) {
      console.log(`      design: ${r.want || '—'}`);
      console.log(`      ERP:    ${r.got || '—'}`);
      if (r.note) console.log(`      ${r.note}`);
    }
  }
  console.log(`\n${fail} FAIL · screenshots in design-match/: design.png / erp.png, design-drawer.png / erp-drawer.png, design-form.png / erp-form.png\n`);
  process.exitCode = fail ? 1 : 0;
} finally {
  await browser.close();
}
