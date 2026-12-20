// Three Pearl Glass variations (Admin + Staff in each image).
// node design-previews/sidebar-premium/build-pearl.mjs
// Reuses icons, data and base styles from build.mjs (lines from FONTS up to notes).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const root = path.resolve(dir, '../..');
const src = fs.readFileSync(path.join(dir, 'build.mjs'), 'utf8');
const shared = src.slice(src.indexOf('const FONTS'), src.indexOf('const notes'));
const sharedFile = path.join(dir, '_shared.mjs');
fs.writeFileSync(sharedFile, `import fs from 'node:fs';import path from 'node:path';import { pathToFileURL } from 'node:url';
const root = ${JSON.stringify(root)};const url = f => pathToFileURL(path.join(root, f)).href;
${shared}
export { ic, DEPTS, FIN, SVC, MINE, BASE, LOGO };`);
const { ic, DEPTS, FIN, SVC, MINE, BASE, LOGO } = await import(pathToFileURL(sharedFile).href);

const glassBody = 'background:radial-gradient(800px 520px at 15% 8%,#D3E7F0 0%,transparent 60%),radial-gradient(760px 520px at 92% 92%,#F3DFCB 0%,transparent 60%),#EEF1F2';
const GLASS = `background:linear-gradient(180deg,rgba(255,255,255,.84),rgba(255,255,255,.64));backdrop-filter:blur(24px) saturate(1.4);border:1px solid rgba(255,255,255,.95);box-shadow:0 24px 60px rgba(0,60,90,.13),inset 0 1px 0 #fff`;
const items = (groups, cls, skip = () => false) => groups.map(([g, list], gi) => skip(gi) ? '' : `<div class="g">${g}</div>${list.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}">${ic(i, 17)}<span class="nm">${n}</span>${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`).join('');

/* ---------- A · Pearl Classic: ocean card with live counts, department tiles, icon dock ---------- */
function classic(view) {
  const admin = view === 'admin';
  const css = `.pa{width:292px;height:868px;border-radius:28px;${GLASS};display:flex;flex-direction:column;overflow:hidden;padding:14px}
.pa .brand{display:flex;align-items:center;gap:10px;padding:4px 4px 12px}.pa .brand img{height:30px}.pa .brand b{font-size:15px}.pa .brand small{display:block;font-size:12px;color:#5D5C56}
.pa .brand .t{margin-inline-start:auto;width:34px;height:34px;border-radius:12px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.08);display:grid;place-items:center;color:#5D5C56}
.pa .hero{border-radius:20px;padding:14px;background:linear-gradient(135deg,#005172,#0B7AA6);color:#fff;box-shadow:0 14px 30px rgba(0,81,114,.3);position:relative;overflow:hidden}
.pa .hero::after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.25),transparent 70%)}
.pa .hero .row{display:flex;align-items:center;gap:10px}.pa .hero .ti{width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.18);display:grid;place-items:center}
.pa .hero small{font-size:12px;letter-spacing:.8px;text-transform:uppercase;opacity:.85;font-weight:700}.pa .hero b{display:block;font-size:17px;margin-top:2px}
.pa .st{display:flex;gap:8px;margin-top:12px}.pa .st span{flex:1;border-radius:12px;background:rgba(255,255,255,.14);padding:7px 9px;font-size:12px;white-space:nowrap}.pa .st b{font-size:18px;margin:0 0 1px}
.pa .lbl{display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#5D5C56;padding:12px 6px 6px}.pa .lbl span{font-weight:400}
.pa .depts{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.pa .depts span{aspect-ratio:1;border-radius:12px;display:grid;place-items:center;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.07);color:var(--c)}
.pa .depts span.on{background:var(--c);color:#fff;box-shadow:0 8px 16px rgba(168,86,34,.35)}
.pa .list{flex:1;overflow:hidden;margin-top:10px;border-radius:18px;background:rgba(255,255,255,.7);box-shadow:inset 0 0 0 1px rgba(39,37,31,.05);padding:6px 8px}
.pa .g{font-size:12px;font-weight:700;color:#8A857A;padding:9px 8px 3px}
.pa .it{height:33px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:10px;font-size:14px}.pa .it svg{color:#6E6A60}
.pa .it.on{background:#27251F;color:#fff;font-weight:700;box-shadow:0 6px 14px rgba(39,37,31,.25)}.pa .it.on svg{color:#E3AE76}
.pa .b{background:#F1E4D7;color:#8E4619}
.pa .dock{margin-top:10px;display:flex;gap:6px;padding:8px;border-radius:18px;background:rgba(255,255,255,.92);box-shadow:0 4px 14px rgba(0,0,0,.07)}
.pa .dock span{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;position:relative;background:#F6F4EF}
.pa .dock .b{position:absolute;top:-3px;right:-3px;height:18px;min-width:18px;background:#A85622;color:#fff;box-shadow:0 0 0 2px #fff;margin:0}
.pa .dock .a{margin-inline-start:auto;border-radius:50%;background:linear-gradient(135deg,#D69A5E,#A85622);color:#fff;font-weight:800}`;
  const html = `<aside class="pa"><div class="brand"><img src="${LOGO}" alt="FAC"><div><b>FAC 360</b><small>${admin ? 'Super Admin' : 'Permits Unit'}</small></div><span class="t">${ic('search', 16)}</span></div>
<div class="hero"><div class="row"><span class="ti">${ic(admin ? 'wallet' : 'badge', 20)}</span><div><small>${admin ? 'Viewing' : 'Your department'}</small><b>${admin ? 'Financial Resources' : 'Permits Unit'}</b></div></div>
<div class="st"><span><b>${admin ? 2 : 4}</b>To approve</span><span><b>${admin ? 5 : 3}</b>Open</span><span><b>${admin ? 15 : 9}</b>Pages</span></div></div>
${admin ? `<div class="lbl">All departments<span>12</span></div><div class="depts">${DEPTS.map(([i, , s, c, on]) => `<span class="${on ? 'on' : ''}" style="--c:${c}">${ic(i, 17)}</span>`).join('')}</div>` : ''}
<div class="list">${items(admin ? FIN : SVC, '', gi => admin && gi >= 3)}${admin ? `<div class="g">Control · Reports</div><div class="it">${ic('pie', 17)}Budgets</div><div class="it">${ic('book', 17)}General ledger</div>` : `<div class="g">My work</div><div class="it">${ic('layout', 17)}My workspace</div><div class="it">${ic('send', 17)}My requests<span class="b">1</span></div>`}</div>
<div class="dock"><span>${ic('home', 19)}</span><span>${ic('send', 19)}<em class="b">1</em></span><span>${ic('tasks', 19)}<em class="b">3</em></span><span>${ic('bell', 19)}</span><span class="a">${admin ? 'SA' : 'MA'}</span></div></aside>`;
  return { css, html };
}

/* ---------- B · Pearl Copper: warm hero, department switcher sheet, collapsible groups, user card ---------- */
function copper(view) {
  const admin = view === 'admin';
  const css = `.pb{width:292px;height:868px;border-radius:28px;${GLASS};display:flex;flex-direction:column;overflow:hidden;padding:14px;gap:10px}
.pb .brand{display:flex;align-items:center;gap:10px;padding:2px 4px}.pb .brand img{height:30px}.pb .brand b{font-size:15px}
.pb .brand .t{margin-inline-start:auto;display:flex;gap:6px}.pb .brand .t span{width:34px;height:34px;border-radius:12px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.08);display:grid;place-items:center;color:#5D5C56;position:relative}
.pb .brand .t .b{position:absolute;top:-4px;right:-4px;height:17px;min-width:17px;background:#A85622;color:#fff;box-shadow:0 0 0 2px #fff;margin:0}
.pb .hero{border-radius:20px;padding:12px 14px;background:linear-gradient(135deg,#C98146 0%,#A85622 55%,#8E4619 100%);color:#fff;box-shadow:0 14px 28px rgba(168,86,34,.32);position:relative;overflow:hidden}
.pb .hero::before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.22),transparent 45%)}
.pb .hero .row{display:flex;align-items:center;gap:10px;position:relative}.pb .hero .ti{width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.2);display:grid;place-items:center}
.pb .hero small{font-size:12px;opacity:.9}.pb .hero b{display:block;font-size:15px;white-space:nowrap}.pb .hero .c{margin-inline-start:auto;width:32px;height:32px;display:grid;place-items:center;background:rgba(255,255,255,.2);border-radius:10px;flex:none}
.pb .sheet{border-radius:18px;background:rgba(255,255,255,.9);box-shadow:0 4px 14px rgba(0,0,0,.06);padding:8px}
.pb .sheet .h{display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#5D5C56;padding:2px 6px 6px}.pb .sheet .h span{font-weight:400}
.pb .dl{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.pb .dl div{height:32px;display:flex;align-items:center;gap:8px;padding:0 8px;border-radius:10px;font-size:13px;white-space:nowrap}
.pb .dl i{width:22px;height:22px;border-radius:7px;display:grid;place-items:center;background:color-mix(in srgb,var(--c) 14%,#fff);color:var(--c);flex:none}
.pb .dl .on{background:#FBEFE4;color:#8E4619;font-weight:800;box-shadow:inset 0 0 0 1px #F0D2B6}
.pb .list{flex:1;overflow:hidden;border-radius:18px;background:rgba(255,255,255,.72);box-shadow:inset 0 0 0 1px rgba(39,37,31,.05);padding:4px 8px}
.pb .g{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:800;color:#8A857A;padding:9px 6px 3px}
.pb .g::before{content:"";width:6px;height:6px;border-radius:2px;background:#E3AE76}
.pb .it{height:33px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:10px;font-size:14px}.pb .it svg{color:#6E6A60}
.pb .it.on{background:linear-gradient(90deg,#A85622,#C47A44);color:#fff;font-weight:800;box-shadow:0 6px 14px rgba(168,86,34,.3)}.pb .it.on svg{color:#fff}
.pb .b{background:#E5F0F5;color:#005172}.pb .it.on .b{background:#fff;color:#8E4619}
.pb .me{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:18px;background:rgba(255,255,255,.92);box-shadow:0 4px 14px rgba(0,0,0,.06)}
.pb .me .a{width:38px;height:38px;border-radius:50%;background:#005172;color:#fff;display:grid;place-items:center;font-weight:800}
.pb .me b{display:block;font-size:14px}.pb .me small{font-size:12px;color:#5D5C56}.pb .me .o{margin-inline-start:auto;color:#8A857A}`;
  const html = `<aside class="pb"><div class="brand"><img src="${LOGO}" alt="FAC"><b>FAC 360</b><div class="t"><span>${ic('search', 16)}</span><span>${ic('bell', 16)}<em class="b">4</em></span></div></div>
<div class="hero"><div class="row"><span class="ti">${ic(admin ? 'wallet' : 'badge', 19)}</span><div><small>${admin ? 'Department' : 'Your department'}</small><b>${admin ? 'Financial Resources' : 'Permits Unit'}</b></div>${admin ? `<span class="c" title="Switch">${ic('chevd', 16)}</span>` : `<span class="c" title="Only your department">${ic('lock', 15)}</span>`}</div></div>
${admin ? `<div class="sheet"><div class="h">Departments<span>12</span></div><div class="dl">${DEPTS.map(([i, , s, c, on]) => `<div class="${on ? 'on' : ''}" style="--c:${c}"><i>${ic(i, 14)}</i>${s}</div>`).join('')}</div></div>` : ''}
<div class="list">${items(admin ? FIN : SVC, '', gi => admin && gi >= 3)}${admin ? '' : `<div class="g">My work</div>${MINE.map(([i, n, c]) => `<div class="it">${ic(i, 17)}${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`}</div>
<div class="me"><span class="a">${admin ? 'SA' : 'MA'}</span><div><b>${admin ? 'Super Admin' : 'Mohammed Abu Bakr'}</b><small>${admin ? 'All departments' : 'Permits Unit · Employee'}</small></div><span class="o">${ic('logout', 17)}</span></div></aside>`;
  return { css, html };
}

/* ---------- C · Pearl Split: frosted icon rail + glass pages panel ---------- */
function split(view) {
  const admin = view === 'admin';
  const css = `.pc{height:868px;display:flex;gap:10px}
.pc .rail{width:72px;border-radius:26px;${GLASS};display:flex;flex-direction:column;align-items:center;padding:12px 0;gap:5px}
.pc .rail .lg{width:50px;height:50px;border-radius:16px;background:#fff;display:grid;place-items:center;box-shadow:0 2px 6px rgba(0,0,0,.07);margin-bottom:6px}.pc .rail .lg img{width:42px}
.pc .rail .d{width:46px;height:46px;border-radius:15px;display:grid;place-items:center;color:var(--c);position:relative}
.pc .rail .d.on{background:var(--c);color:#fff;box-shadow:0 10px 18px rgba(168,86,34,.35)}
.pc .rail .d.on::after{content:"";position:absolute;right:-13px;width:5px;height:22px;border-radius:3px;background:#A85622}
.pc .rail .sp{flex:1}.pc .rail .a{width:44px;height:44px;border-radius:50%;background:linear-gradient(135deg,#0B7AA6,#005172);color:#fff;display:grid;place-items:center;font-weight:800;box-shadow:0 0 0 3px #fff}
.pc .pan{width:${admin ? 250 : 292}px;border-radius:26px;${GLASS};display:flex;flex-direction:column;overflow:hidden;padding:14px}
.pc .top{display:flex;align-items:center;gap:10px;padding:2px 2px 12px}.pc .top img{height:28px}.pc .top b{font-size:15px}
.pc .hd{border-radius:18px;padding:12px;background:linear-gradient(135deg,rgba(0,81,114,.1),rgba(11,122,166,.04));box-shadow:inset 0 0 0 1px rgba(0,81,114,.12)}
.pc .hd small{font-size:12px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#005172}.pc .hd h2{font-size:18px;font-weight:800;margin-top:3px}
.pc .hd .ch{display:flex;gap:6px;margin-top:10px}.pc .hd .ch span{flex:1;height:30px;border-radius:10px;background:#fff;display:flex;align-items:center;justify-content:center;gap:5px;font-size:12px;font-weight:800;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.pc .hd .ch b{color:#A85622}
.pc .sr{margin-top:10px;height:36px;border-radius:12px;background:rgba(255,255,255,.9);display:flex;align-items:center;gap:8px;padding:0 12px;color:#6E6A60;font-size:13px;box-shadow:inset 0 0 0 1px rgba(39,37,31,.06)}.pc .sr kbd{margin-inline-start:auto;font:inherit;font-size:12px}
.pc .list{flex:1;overflow:hidden;padding:4px 0}
.pc .g{font-size:12px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#8A857A;padding:11px 10px 4px}
.pc .it{height:34px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:11px;font-size:14px}.pc .it svg{color:#6E6A60}
.pc .it.on{background:#fff;color:#8E4619;font-weight:800;box-shadow:0 6px 16px rgba(0,60,90,.12),inset 0 0 0 1px #F0D9C4}.pc .it.on svg{color:#A85622}
.pc .b{background:#005172;color:#fff}
.pc .ft{display:flex;align-items:center;gap:10px;padding:10px 8px 2px;border-top:1px solid rgba(39,37,31,.07)}
.pc .ft .a{width:36px;height:36px;border-radius:50%;background:linear-gradient(135deg,#0B7AA6,#005172);color:#fff;display:grid;place-items:center;font-weight:800}
.pc .ft b{display:block;font-size:14px;white-space:nowrap}.pc .ft small{font-size:12px;color:#5D5C56}.pc .ft .o{margin-inline-start:auto;color:#8A857A}`;
  const html = `<div class="pc">${admin ? `<nav class="rail"><span class="lg"><img src="${LOGO}" alt="FAC"></span><span class="d" style="--c:#27251F">${ic('home', 20)}</span>${DEPTS.map(([i, , s, c, on]) => `<span class="d${on ? ' on' : ''}" style="--c:${c}">${ic(i, 20)}</span>`).join('')}<span class="sp"></span><span class="a">SA</span></nav>` : ''}
<aside class="pan">${admin ? '' : `<div class="top"><img src="${LOGO}" alt="FAC"><b>FAC 360</b></div>`}
<div class="hd"><small>${admin ? 'Department' : 'Your department'}</small><h2>${admin ? 'Financial Resources' : 'Permits Unit'}</h2><div class="ch"><span>${ic('check', 14)}<b>${admin ? 2 : 4}</b> approve</span><span>${ic('inbox', 14)}<b>${admin ? 5 : 3}</b> open</span></div></div>
<div class="sr">${ic('search', 15)}Find a page<kbd>Ctrl K</kbd></div>
<div class="list">${items(admin ? FIN : SVC, '')}${admin ? '' : `<div class="g">My work</div>${MINE.slice(0, 3).map(([i, n, c]) => `<div class="it">${ic(i, 17)}${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`}</div>
${admin ? '' : `<div class="ft"><span class="a">MA</span><div><b>Mohammed Abu Bakr</b><small>Employee</small></div><span class="o">${ic('logout', 17)}</span></div>`}</aside></div>`;
  return { css, html };
}

const NOTE = (n, title, para, points) => `<section class="note"><span class="tag" style="background:#fff;color:#005172;box-shadow:0 1px 3px rgba(0,0,0,.12)">Pearl Glass · Sample ${n}</span><h1>${title}</h1><p style="color:#5D5C56">${para}</p><ul>${points.map(([i, t]) => `<li>${ic(i, 18).replace('<svg ', '<svg style="color:#005172" ')}<span>${t}</span></li>`).join('')}</ul></section>`;
const variants = [
  ['pearl-a-classic', classic, NOTE('A', 'Pearl Classic', 'The original glass look, refined. The ocean card shows live counts for the department; Admin picks a department from colour-coded tiles.',
    [['check', 'Live counts: to approve, open, pages'], ['grid', 'Admin: 12 colour tiles, one click to switch'], ['lock', 'Staff: own department only'], ['panel', 'Icon dock at the bottom: Home, Requests, Tasks, Alerts']])],
  ['pearl-b-copper', copper, NOTE('B', 'Pearl Copper', 'Warm copper card in the FAC sun colour. Admin sees departments by name in a two-column list, so nobody has to guess an icon.',
    [['check', 'Department names written out, not icons only'], ['bell', 'Search and alerts beside the logo'], ['lock', 'Staff card shows a lock, no department list'], ['users', 'Full user card always at the bottom']])],
  ['pearl-c-split', split, NOTE('C', 'Pearl Split', 'Two glass panels: a frosted department rail and a page panel. The page list gets the most room, so 15+ pages fit without scrolling.',
    [['check', 'Most room for pages'], ['grid', 'Admin: department rail, active one lit in its colour'], ['lock', 'Staff: rail hidden, only their page panel'], ['search', 'Find a page (Ctrl K) at the top of the list']])],
];

const require = createRequire(path.join(root, 'package.json'));
const puppeteer = require('puppeteer-core');
const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: 'new', args: ['--allow-file-access-from-files'] });
const cap = 'background:#fff;color:#005172;box-shadow:0 1px 3px rgba(0,0,0,.12)';
for (const [name, fn, note] of variants) {
  const a = fn('admin'), s = fn('staff');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}body{${glassBody}}${a.css}</style></head><body>
<div class="col"><span class="cap" style="${cap}">Admin · all departments</span>${a.html}</div>
<div class="col"><span class="cap" style="${cap}">Staff · own department only</span>${s.html}</div>${note}</body></html>`;
  const file = path.join(dir, name + '.html');
  fs.writeFileSync(file, html);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(dir, name + '.png') });
  console.log('wrote', name);
}
await browser.close();
fs.unlinkSync(sharedFile);
