// Builds three sidebar design options (HTML) and renders each to a PNG at 1440x900.
// node design-previews/sidebar-options/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const root = path.resolve(dir, '../..');
const font = (w, f) => `@font-face{font-family:Almarai;font-weight:${w};src:url(${pathToFileURL(path.join(root, 'public/fonts', f)).href})}`;
const LOGO = pathToFileURL(path.join(root, 'public/brand/fac-logo-arabic.png')).href;

const P = {
  dash: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  inbox: '<path d="M3 13h5l1.5 3h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6z"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12h11L21 7H6.2"/>',
  file: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  truck: '<path d="M2 6h11v10H2zM13 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18"/>',
  folder: '<path d="M3 6a2 2 0 012-2h4l2 2h8a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  book: '<path d="M4 4h12a3 3 0 013 3v13H7a3 3 0 01-3-3z"/><path d="M4 17a3 3 0 013-3h12"/>',
  receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  report: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 17v-3M12 17v-6M15 17v-4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  bell: '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4z"/><path d="M10 21h4"/>',
  tasks: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3 6l1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
  send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
  home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>',
  admin: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  coins: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M16 4a3.5 3.5 0 010 7M18 14c2.4.7 4 2.9 4 6"/>',
  megaphone: '<path d="M3 11v3l12 5V6L3 11z"/><path d="M15 9a4 4 0 010 6M6 14l1 6h3l-1-5"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  grad: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  chevd: '<path d="M6 9l6 6 6-6"/>',
  chevl: '<path d="M15 6l-6 6 6 6"/>',
  out: '<path d="M15 3h5v18h-5M10 17l5-5-5-5M15 12H3"/>',
  star: '<path d="M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.3L12 17.5 6.5 20.4l1-6.3L3 9.7l6.2-.9z"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
};
const ic = (n, s = 18) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

const GROUPS = [
  ['Overview', [['dash', 'Dashboard', 0, true], ['check', 'My approvals', 2], ['inbox', 'Requests', 5]]],
  ['Buying', [['cart', 'Procurement & LPO', 0], ['truck', 'Suppliers'], ['file', 'Payables', 3]]],
  ['Money in & cash', [['chart', 'Receivables'], ['bank', 'Banking & cash']]],
  ['Plan & control', [['folder', 'Budgets'], ['cal', 'Event Finance'], ['book', 'General ledger'], ['receipt', 'VAT & tax'], ['box', 'Fixed assets']]],
  ['Reports & setup', [['report', 'Reports & statements'], ['gear', 'Settings']]],
];
const DEPTS = [['home', 'Home'], ['admin', 'Admin'], ['target', 'Strategy'], ['coins', 'Finance', 1], ['users', 'HR'], ['box', 'Assets'], ['megaphone', 'Marketing'], ['cpu', 'IT'], ['map', 'Destinations'], ['compass', 'Explore'], ['grad', 'Training'], ['layers', 'Projects'], ['shield', 'Services']];

const BASE = `${font(300, 'almarai-latin-300-normal.woff2')}${font(400, 'almarai-latin-400-normal.woff2')}${font(700, 'almarai-latin-700-normal.woff2')}${font(800, 'almarai-latin-800-normal.woff2')}
*{box-sizing:border-box;margin:0;padding:0}
:root{--ocean:#005172;--sun:#A85622;--sun-dk:#8E4619;--moss:#4B471A;--ink:#27251F;--mute:#5D5C56;--crit:#8E2A22;--line:rgba(39,37,31,.09);--fill:#F3F1EB;--bg:#EEEBE3}
body{width:1440px;height:900px;overflow:hidden;font-family:Almarai,system-ui,sans-serif;color:var(--ink);background:linear-gradient(135deg,#F3F0E8 0%,#E9E5DA 100%);display:flex;gap:16px;padding:16px;font-size:14px}
button{font:inherit;color:inherit;border:0;background:none;cursor:pointer}
.content{flex:1;display:flex;flex-direction:column;gap:14px;min-width:0}
.topbar{height:52px;display:flex;align-items:center;gap:10px}
.topbar .sx{flex:0 0 260px;height:44px;border-radius:22px;background:#fff;display:flex;align-items:center;gap:10px;padding:0 16px;color:var(--mute);box-shadow:0 1px 2px rgba(0,0,0,.05)}
.topbar .sp{flex:1}.topbar .nr{height:44px;padding:0 18px;border-radius:22px;background:var(--sun);color:#fff;font-weight:700;display:flex;align-items:center;gap:8px}
.topbar .av{width:40px;height:40px;border-radius:50%;background:var(--sun);color:#fff;display:grid;place-items:center;font-weight:700}
.page{flex:1;background:#fff;border-radius:22px;padding:28px;box-shadow:0 1px 3px rgba(0,0,0,.05);display:flex;flex-direction:column;gap:18px}
.page h1{font-size:28px;font-weight:800;letter-spacing:-.5px}.page .sub{color:var(--mute);margin-top:4px}
.kp{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.kp div{height:92px;border-radius:16px;background:var(--fill)}
.gr{flex:1;display:grid;grid-template-columns:1.4fr 1fr;gap:12px}.gr div{border-radius:16px;background:var(--fill)}
.badge{min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--sun);color:#fff;font-size:12px;font-weight:700;display:inline-grid;place-items:center;line-height:1}
.badge.q{background:#E7E3D8;color:var(--ink)}
.label{position:fixed;right:24px;bottom:20px;background:var(--ink);color:#fff;padding:8px 14px;border-radius:12px;font-size:13px;font-weight:700}`;

const content = (title = 'Financial Resources') => `<main class="content"><div class="topbar"><div class="sx">${ic('search', 16)}Search ERP…</div><div class="sp"></div><div class="nr">+ New request</div><div class="av">S</div></div>
<section class="page"><div><h1>${title}</h1><p class="sub">Budget, purchasing, payables and cash · FY 2026</p></div><div class="kp"><div></div><div></div><div></div><div></div></div><div class="gr"><div></div><div></div></div></section></main>`;

/* ---------- Option A: two rails (departments rail + pages panel) ---------- */
const A = () => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}
.side{display:flex;gap:0;background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(0,0,0,.06);overflow:hidden}
.rail{width:76px;background:#F7F5EF;border-inline-end:1px solid var(--line);display:flex;flex-direction:column;align-items:center;padding:14px 0 12px;gap:2px}
.rail .lg{width:60px;height:44px;border-radius:14px;background:#fff;display:grid;place-items:center;margin-bottom:8px;box-shadow:0 1px 2px rgba(0,0,0,.06)}.rail .lg img{width:52px}
.rail .d{width:64px;padding:6px 0 5px;border-radius:12px;display:flex;flex-direction:column;align-items:center;gap:3px;font-size:12px;color:var(--mute)}
.rail .d.on{background:#fff;color:var(--sun-dk);font-weight:700;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.rail .d.on svg{color:var(--sun)}.rail .sp{flex:1}
.rail .me{width:40px;height:40px;border-radius:50%;background:var(--ocean);color:#fff;display:grid;place-items:center;font-weight:700}
.panel{width:256px;display:flex;flex-direction:column}
.ph{padding:18px 16px 10px;display:flex;flex-direction:column;gap:10px;border-bottom:1px solid var(--line)}
.ph .t{display:flex;align-items:baseline;justify-content:space-between}.ph h2{font-size:17px;font-weight:800}.ph small{color:var(--mute);font-size:12px}
.ph .s{height:38px;border-radius:12px;background:var(--fill);display:flex;align-items:center;gap:8px;padding:0 12px;color:var(--mute);font-size:13px}
.ph .s kbd{margin-inline-start:auto;font:inherit;font-size:12px;background:#fff;border-radius:6px;padding:1px 6px}
.list{flex:1;overflow:hidden;padding:6px 10px}
.g{font-size:12px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.6px;padding:9px 8px 3px}
.it{height:33px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:10px;color:var(--ink);font-size:14px}
.it svg{color:var(--mute)}.it .badge{margin-inline-start:auto}
.it.on{background:#F6E9DF;color:var(--sun-dk);font-weight:700}.it.on svg{color:var(--sun)}
.pf{border-top:1px solid var(--line);padding:10px 12px 12px;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.pf button{height:52px;border-radius:12px;background:var(--fill);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:12px;position:relative}
.pf .badge{position:absolute;top:4px;right:6px;height:18px;min-width:18px;font-size:12px}
</style></head><body>
<aside class="side"><nav class="rail" aria-label="Departments"><div class="lg"><img src="${LOGO}" alt="FAC"></div>
${DEPTS.map(([i, n, on]) => `<button class="d${on ? ' on' : ''}">${ic(i, 19)}<span>${n}</span></button>`).join('')}
<div class="sp"></div><div class="me">SA</div></nav>
<div class="panel"><div class="ph"><div class="t"><h2>Finance</h2><small>15 pages</small></div><div class="s">${ic('search', 15)}Find a page<kbd>Ctrl K</kbd></div></div>
<div class="list">${GROUPS.map(([g, items]) => `<div class="g">${g}</div>${items.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}">${ic(i, 17)}${n}${c ? `<span class="badge">${c}</span>` : ''}</div>`).join('')}`).join('')}</div>
<div class="pf"><button>${ic('send', 17)}Requests<span class="badge">2</span></button><button>${ic('tasks', 17)}Tasks</button><button>${ic('mail', 17)}Letters</button><button>${ic('bell', 17)}Alerts<span class="badge">4</span></button></div></div></aside>
${content()}<div class="label">Option A · Two rails</div></body></html>`;

/* ---------- Option B: one column, collapsible groups, pinned header and footer ---------- */
const B = () => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}
.side{width:292px;background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(0,0,0,.06);display:flex;flex-direction:column;overflow:hidden}
.hd{padding:16px 16px 12px;display:flex;flex-direction:column;gap:12px;border-bottom:1px solid var(--line)}
.r1{display:flex;align-items:center;gap:10px}.r1 img{height:34px}.r1 .c{margin-inline-start:auto;width:34px;height:34px;border-radius:10px;background:var(--fill);display:grid;place-items:center;color:var(--mute)}
.sw{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:14px;background:linear-gradient(180deg,#F5EDE6,#F1E6DC);border:1px solid rgba(168,86,34,.18)}
.sw .tile{width:36px;height:36px;border-radius:10px;background:var(--sun);color:#fff;display:grid;place-items:center}
.sw b{display:block;font-size:14px}.sw small{font-size:12px;color:var(--mute)}.sw .x{margin-inline-start:auto;color:var(--sun-dk);font-size:12px;font-weight:700;display:flex;align-items:center;gap:4px}
.qs{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px}
.qs button{height:38px;border-radius:12px;background:var(--fill);display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:700}
.qs .badge{height:18px;min-width:18px}
.list{flex:1;overflow:hidden;padding:8px 10px}
.g{display:flex;align-items:center;gap:6px;padding:8px 8px 3px;font-size:12px;font-weight:700;color:var(--mute);letter-spacing:.3px}
.g .n{margin-inline-start:auto;font-weight:400}.g svg{transition:none}
.g.closed svg{transform:rotate(-90deg)}
.it{height:33px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:10px;font-size:14px;position:relative}
.it svg{color:var(--mute)}.it .badge{margin-inline-start:auto}
.it.on{background:#F6E9DF;color:var(--sun-dk);font-weight:700}.it.on::before{content:"";position:absolute;inset-inline-start:-10px;top:8px;bottom:8px;width:3px;border-radius:2px;background:var(--sun)}.it.on svg{color:var(--sun)}
.ft{border-top:1px solid var(--line);padding:10px 12px 12px;display:flex;flex-direction:column;gap:8px}
.mw{display:flex;gap:6px}.mw button{flex:1;height:34px;border-radius:10px;background:var(--fill);font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:5px}
.me{display:flex;align-items:center;gap:10px;padding:4px 4px}.me .a{width:38px;height:38px;border-radius:50%;background:var(--ocean);color:#fff;display:grid;place-items:center;font-weight:700}
.me b{display:block;font-size:14px}.me small{font-size:12px;color:var(--mute)}.me .o{margin-inline-start:auto;color:var(--mute)}
</style></head><body>
<aside class="side"><div class="hd"><div class="r1"><img src="${LOGO}" alt="FAC"><b style="font-size:15px">FAC 360</b><button class="c">${ic('chevl', 16)}</button></div>
<button class="sw"><span class="tile">${ic('coins', 19)}</span><span style="text-align:start"><b>Financial Resources</b><small>15 pages · Switch department</small></span><span class="x">${ic('swap', 15)}</span></button>
<div class="qs"><button>${ic('check', 16)}Approve <span class="badge">2</span></button><button>${ic('tasks', 16)}Tasks</button><button>${ic('bell', 16)}Alerts <span class="badge">4</span></button></div></div>
<div class="list">${GROUPS.map(([g, items], gi) => gi === 4 ? `<div class="g closed">${ic('chevd', 14)}${g}<span class="n">${items.length}</span></div>` : `<div class="g">${ic('chevd', 14)}${g}<span class="n">${items.length}</span></div>${items.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}">${ic(i, 17)}${n}${c ? `<span class="badge${on ? '' : ''}">${c}</span>` : ''}</div>`).join('')}`).join('')}</div>
<div class="ft"><div class="mw"><button>${ic('dash', 14)}My work</button><button>${ic('send', 14)}Requests</button><button>${ic('mail', 14)}Letters</button></div>
<div class="me"><span class="a">SA</span><span><b>Super Admin</b><small>Management</small></span><span class="o">${ic('out', 18)}</span></div></div></aside>
${content()}<div class="label">Option B · One column, grouped</div></body></html>`;

/* ---------- Option C: glass workspace, switcher popover, favourites ---------- */
const C = () => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}
body{background:radial-gradient(1200px 600px at 10% 0%,#E4EEF2 0%,transparent 60%),linear-gradient(135deg,#F4F1EA,#E8E3D7)}
.side{width:268px;border-radius:24px;background:rgba(255,255,255,.72);backdrop-filter:blur(20px);border:1px solid rgba(255,255,255,.9);box-shadow:0 10px 30px rgba(39,37,31,.08),inset 0 1px 0 #fff;display:flex;flex-direction:column;padding:12px;position:relative;z-index:10}
.ws{display:flex;align-items:center;gap:10px;padding:8px;border-radius:16px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.07)}
.ws img{width:36px;height:36px;object-fit:contain}.ws b{display:block;font-size:15px}.ws small{font-size:12px;color:var(--mute)}.ws svg.c{margin-inline-start:auto;color:var(--mute)}
.sr{margin:10px 2px 4px;height:36px;border-radius:12px;background:rgba(118,112,96,.09);display:flex;align-items:center;gap:8px;padding:0 12px;color:var(--mute);font-size:13px}.sr kbd{margin-inline-start:auto;font:inherit;font-size:12px}
.g{font-size:12px;font-weight:700;color:var(--mute);padding:12px 10px 4px;letter-spacing:.3px}
.it{height:32px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:10px;font-size:14px}
.it svg{color:var(--mute)}.it .badge{margin-inline-start:auto}
.it.on{background:var(--ink);color:#fff;font-weight:700}.it.on svg{color:#fff}
.fav svg{color:var(--sun)}
.list{flex:1;overflow:hidden}
.dock{display:flex;justify-content:space-between;padding:8px;border-radius:16px;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.07);margin-top:8px}
.dock button{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;position:relative;color:var(--ink)}
.dock button:hover{background:var(--fill)}.dock .badge{position:absolute;top:0;right:0;height:18px;min-width:18px}
.dock .a{width:44px;height:44px;border-radius:50%;background:var(--ocean);color:#fff;font-weight:700}
.pop{position:absolute;top:66px;left:calc(100% + 10px);width:360px;border-radius:20px;background:#fff;box-shadow:0 18px 50px rgba(39,37,31,.18);padding:14px;z-index:5}
.pop h3{font-size:13px;color:var(--mute);font-weight:700;padding:2px 6px 10px}
.pg{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.pg div{border-radius:14px;padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:6px;font-size:13px;text-align:center}
.pg div:hover,.pg .on{background:#F6E9DF;color:var(--sun-dk);font-weight:700}
.pg .ti{width:40px;height:40px;border-radius:12px;background:var(--fill);display:grid;place-items:center;color:var(--ocean)}.pg .on .ti{background:var(--sun);color:#fff}
.content{opacity:.55}
</style></head><body>
<aside class="side"><button class="ws"><img src="${LOGO}" alt="FAC"><span style="text-align:start"><b>Finance</b><small>FAC 360 · 15 pages</small></span>${ic('chevd', 16).replace('<svg', '<svg class="c"')}</button>
<div class="sr">${ic('search', 15)}Jump to…<kbd>Ctrl K</kbd></div>
<div class="list"><div class="g">Pinned</div>
<div class="it fav">${ic('star', 16)}Procurement & LPO</div><div class="it fav">${ic('star', 16)}Budgets</div>
${GROUPS.map(([g, items]) => `<div class="g">${g}</div>${items.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}">${ic(i, 16)}${n}${c ? `<span class="badge${on ? ' q' : ''}">${c}</span>` : ''}</div>`).join('')}`).slice(0, 4).join('')}</div>
<div class="dock"><button>${ic('home', 19)}</button><button>${ic('check', 19)}<span class="badge">2</span></button><button>${ic('tasks', 19)}</button><button>${ic('bell', 19)}<span class="badge">4</span></button><button class="a">SA</button></div>
<div class="pop"><h3>Switch department</h3><div class="pg">${DEPTS.slice(1).map(([i, n, on]) => `<div class="${on ? 'on' : ''}"><span class="ti">${ic(i, 19)}</span>${n}</div>`).join('')}</div></div></aside>
${content()}<div class="label">Option C · Glass workspace with switcher</div></body></html>`;

const require = createRequire(path.join(root, 'package.json'));
const puppeteer = require('puppeteer-core');
const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: 'new', args: ['--allow-file-access-from-files'] });
for (const [name, html] of [['option-a-two-rails', A()], ['option-b-one-column', B()], ['option-c-glass-switcher', C()]]) {
  const file = path.join(dir, name + '.html');
  fs.writeFileSync(file, html);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(dir, name + '.png') });
  console.log('wrote', name);
}
await browser.close();
