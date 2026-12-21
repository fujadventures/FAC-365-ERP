// Three premium sidebar directions. Each image shows the Admin view (all 13 departments)
// beside the Staff view (own department only). node design-previews/sidebar-premium/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const root = path.resolve(dir, '../..');
const url = f => pathToFileURL(path.join(root, f)).href;
const FONTS = [300, 400, 700, 800].map(w => `@font-face{font-family:Almarai;font-weight:${w};src:url(${url(`public/fonts/almarai-latin-${w}-normal.woff2`)})}`).join('');
const LOGO = url('public/brand/fac-logo-arabic.png');
const LOGO_L = fs.existsSync(path.join(root, 'public/brand/fac-logo-arabic-light.png')) ? url('public/brand/fac-logo-arabic-light.png') : LOGO;

/* Lucide-style 24px line icons, one family, 1.75 stroke. */
const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  landmark: '<path d="M3 21h18M5 21V10M9.5 21V10M14.5 21V10M19 21V10M2 10l10-6 10 6z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3h-4a2 2 0 0 0 0 4h4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.2a3.5 3.5 0 0 1 0 7.6M18 14.3c2.2.8 3.5 2.9 3.5 5.7"/>',
  package: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8M7.5 5.5l9 5"/>',
  megaphone: '<path d="M3 11v3a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12"/>',
  monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  mountain: '<path d="m3 20 6.5-11 4 6.5 2.5-4L21 20z"/><circle cx="17" cy="6" r="1.6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m15.8 8.2-2.3 5.3-5.3 2.3 2.3-5.3z"/>',
  cap: '<path d="M2 9.5 12 4.5l10 5-10 5z"/><path d="M6 11.5v4.5c3.3 2.3 8.7 2.3 12 0v-4.5M22 9.5v5"/>',
  kanban: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v9"/>',
  badge: '<path d="M12 2.5 14.6 5l3.6-.2.6 3.5 3 2-1.6 3.2 1.6 3.2-3 2-.6 3.5-3.6-.2L12 24l-2.6-2.5-3.6.2-.6-3.5-3-2 1.6-3.2L2.2 10l3-2 .6-3.5 3.6.2z" transform="scale(.92) translate(1 0)"/><path d="m8.5 12.5 2.3 2.3 4.7-4.7"/>',
  grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  check: '<path d="M9 12.5 11 14.5l4.5-5"/><circle cx="12" cy="12" r="9"/>',
  inbox: '<path d="M22 13h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 13v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-6z"/>',
  cart: '<circle cx="9" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H6"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3.5V16h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17.5" cy="18" r="1.8"/>',
  invoice: '<path d="M6 2.5h9l4 4V21.5H6z"/><path d="M14.5 2.5v4h4M9 12h7M9 16h5"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  bank: '<path d="M3 21h18M3 10h18M5 10v8M9.5 10v8M14.5 10v8M19 10v8M12 3l9 5H3z"/>',
  pie: '<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>',
  ticket: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M13 6v12" stroke-dasharray="2 2"/>',
  book: '<path d="M4 19.5V5a2 2 0 0 1 2-2h14v15H6a2 2 0 0 0-2 2 2 2 0 0 0 2 2h14"/>',
  percent: '<path d="M19 5 5 19"/><circle cx="7" cy="7" r="2.2"/><circle cx="17" cy="17" r="2.2"/>',
  building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 7h1M12 7h1M16 7h0M8 11h1M12 11h1M16 11h0"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-5M12 17V8M16 17v-8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  idcard: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2.2"/><path d="M5 16c.6-1.6 2-2.5 3.5-2.5s2.9.9 3.5 2.5M14.5 10h4M14.5 13.5h3"/>',
  route: '<circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="5" r="2.2"/><path d="M8.2 19H17a3.5 3.5 0 0 0 0-7H7a3.5 3.5 0 0 1 0-7h8.8"/>',
  scroll: '<path d="M8 21h11a2 2 0 0 0 2-2v-1H10v1a2 2 0 1 1-4 0V5a2 2 0 0 0-2-2 2 2 0 0 0-2 2v2h4"/><path d="M19 17V5a2 2 0 0 0-2-2H4M10 8h6M10 12h6"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h0"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20.5 20.5-4.2-4.2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  tasks: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m7.5 12 2.5 2.5 6.5-6.5"/>',
  send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
  mail: '<rect x="2.5" y="4.5" width="19" height="15" rx="2"/><path d="m3 6.5 9 6 9-6"/>',
  layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  chevd: '<path d="m6 9 6 6 6-6"/>',
  chevr: '<path d="m9 6 6 6-6 6"/>',
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  sparkles: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
};
const ic = (n, s = 18, sw = 1.75) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

const DEPTS = [
  ['landmark', 'Administrative Resources', 'Admin', '#5F5B50'],
  ['target', 'Strategy & Performance', 'Strategy', '#0A3E56'],
  ['wallet', 'Financial Resources', 'Finance', '#A85622', 1],
  ['users', 'Human Resources', 'HR', '#2F6B3A'],
  ['package', 'Asset Management', 'Assets', '#7A3B13'],
  ['megaphone', 'Marketing & Events', 'Marketing', '#8E4619'],
  ['monitor', 'Information Technology', 'IT', '#27251F'],
  ['mountain', 'Destination Admin', 'Destinations', '#126B93'],
  ['compass', 'Exploration Unit', 'Explore', '#C46A34'],
  ['cap', 'Technical Training', 'Training', '#126B93'],
  ['kanban', 'Project Management', 'Projects', '#005172'],
  ['badge', 'Permits Unit', 'Services', '#4B471A'],
];
const FIN = [
  ['Overview', [['grid', 'Dashboard', 0, 1], ['check', 'My approvals', 2], ['inbox', 'Requests', 5]]],
  ['Purchasing', [['cart', 'Procurement & LPO'], ['truck', 'Suppliers'], ['invoice', 'Payables', 3]]],
  ['Cash & income', [['trend', 'Receivables'], ['bank', 'Banking & cash']]],
  ['Control', [['pie', 'Budgets'], ['ticket', 'Event finance'], ['book', 'General ledger'], ['percent', 'VAT & tax'], ['building', 'Fixed assets']]],
  ['Reports', [['chart', 'Reports & statements'], ['settings', 'Settings']]],
];
const SVC = [
  ['Overview', [['grid', 'Dashboard', 0, 1], ['calendar', 'Calendar']]],
  ['Permits', [['badge', 'Permits', 4], ['ticket', 'Event permits', 1], ['idcard', 'Guides'], ['building', 'Tourism companies']]],
  ['Cases', [['landmark', 'Gov requests', 2], ['alert', 'Complaints', 1]]],
  ['Money', [['pie', 'My budget']]],
];
const MINE = [['layout', 'My workspace'], ['send', 'My requests', 1], ['mail', 'Letters'], ['tasks', 'My tasks', 3]];

const BASE = `${FONTS}*{box-sizing:border-box;margin:0;padding:0}
body{width:1440px;height:900px;overflow:hidden;font-family:Almarai,system-ui,sans-serif;font-size:14px;color:#27251F;display:flex;gap:18px;padding:16px}
.note{flex:1;display:flex;flex-direction:column;justify-content:center;gap:18px;padding:0 26px}
.note h1{font-size:34px;font-weight:800;letter-spacing:-.8px;line-height:1.1}
.note .tag{display:inline-flex;align-self:flex-start;height:28px;align-items:center;padding:0 12px;border-radius:14px;font-size:12px;font-weight:800;letter-spacing:.8px;text-transform:uppercase}
.note p{font-size:16px;line-height:1.55;max-width:470px}
.note ul{list-style:none;display:flex;flex-direction:column;gap:10px;font-size:15px}
.note li{display:flex;gap:10px;align-items:flex-start}
.note li svg{flex:none;margin-top:1px}
.cap{position:absolute;top:-1px;left:50%;transform:translate(-50%,-50%);font-size:12px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;padding:5px 12px;border-radius:12px;white-space:nowrap;z-index:3}
.col{position:relative;display:flex}
.b{min-width:20px;height:20px;padding:0 6px;border-radius:10px;font-size:12px;font-weight:800;display:inline-grid;place-items:center;line-height:1;margin-inline-start:auto}`;

const notes = (tag, tagStyle, title, para, color) => `<section class="note"><span class="tag" style="${tagStyle}">${tag}</span><h1>${title}</h1><p style="color:#5D5C56">${para}</p><ul>
<li>${ic('check', 18)}<span><b>Admin</b> sees all 12 departments and switches in one click</span></li>
<li>${ic('lock', 18)}<span><b>Staff</b> see only their own department, no department list</span></li>
<li>${ic('layout', 18)}<span>Pages grouped (Overview, Purchasing, Control…), badges never cover text</span></li>
<li>${ic('panel', 18)}<span>Header and account pinned, only the page list scrolls</span></li>
</ul></section>`.replace(/<svg /g, `<svg style="color:${color}" `);

/* ======================= 1. MIDNIGHT INK (dark, gold accent) ======================= */
function ink(view) {
  const admin = view === 'admin';
  const groups = admin ? FIN : SVC;
  const css = `.ink{width:288px;height:868px;border-radius:24px;background:linear-gradient(180deg,#24211C 0%,#1A1814 100%);color:#EDE8DC;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 50px rgba(20,18,14,.35),inset 0 1px 0 rgba(255,255,255,.06)}
.ink .top{padding:18px 18px 12px;display:flex;flex-direction:column;gap:14px}
.ink .brand{display:flex;align-items:center;gap:10px}.ink .brand img{height:30px;filter:brightness(0) invert(1);opacity:.92}
.ink .brand b{font-size:15px;letter-spacing:.2px}.ink .brand small{display:block;font-size:12px;color:#A39C8C;font-weight:400}
.ink .brand .t{margin-inline-start:auto;width:32px;height:32px;border-radius:10px;display:grid;place-items:center;color:#A39C8C;background:rgba(255,255,255,.05)}
.ink .sr{height:38px;border-radius:12px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.07);display:flex;align-items:center;gap:9px;padding:0 12px;color:#A39C8C;font-size:13px}
.ink .sr kbd{margin-inline-start:auto;font:inherit;font-size:12px;padding:1px 7px;border-radius:6px;border:1px solid rgba(255,255,255,.12)}
.ink .dsel{display:flex;align-items:center;gap:11px;padding:10px;border-radius:16px;background:linear-gradient(135deg,rgba(201,140,84,.22),rgba(201,140,84,.08));border:1px solid rgba(214,160,104,.35)}
.ink .dsel .ti{width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#D69A5E,#A85622);color:#fff;display:grid;place-items:center;box-shadow:0 6px 14px rgba(168,86,34,.4)}
.ink .dsel b{font-size:14px;display:block}.ink .dsel small{font-size:12px;color:#C9B9A3}.ink .dsel .c{margin-inline-start:auto;color:#D6A068}
.ink .list{flex:1;overflow:hidden;padding:4px 12px}
.ink .sec{display:flex;align-items:center;justify-content:space-between;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#8F877A;padding:12px 8px 6px}
.ink .dg{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;padding:0 2px 4px}
.ink .dg span{aspect-ratio:1;border-radius:11px;display:grid;place-items:center;color:#CFC7B8;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.06)}
.ink .dg span.on{background:linear-gradient(135deg,#D69A5E,#A85622);color:#fff;border-color:transparent;box-shadow:0 6px 14px rgba(168,86,34,.45)}
.ink .g{font-size:12px;color:#8F877A;padding:10px 10px 4px;font-weight:700}
.ink .it{height:34px;display:flex;align-items:center;gap:11px;padding:0 10px;border-radius:10px;color:#DCD5C7;font-size:14px}
.ink .it svg{color:#9C9483}
.ink .it.on{background:rgba(214,160,104,.14);color:#F6D9B6;font-weight:700;box-shadow:inset 2px 0 0 #D69A5E}.ink .it.on svg{color:#E3AE76}
.ink .it .b{background:#D69A5E;color:#1A1814}
.ink .mine{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:10px 12px;border-top:1px solid rgba(255,255,255,.07)}
.ink .mine span{height:50px;border-radius:12px;background:rgba(255,255,255,.05);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:12px;color:#CFC7B8;position:relative}
.ink .mine .b{position:absolute;top:4px;right:6px;height:17px;min-width:17px;font-size:12px;background:#D69A5E;color:#1A1814}
.ink .me{display:flex;align-items:center;gap:10px;padding:10px 16px 16px}
.ink .me .a{width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#0A6A93,#005172);display:grid;place-items:center;font-weight:800;color:#fff;box-shadow:0 0 0 2px #24211C,0 0 0 3px rgba(214,160,104,.6)}
.ink .me b{display:block;font-size:14px}.ink .me small{font-size:12px;color:#A39C8C}.ink .me .o{margin-inline-start:auto;color:#A39C8C}`;
  const html = `<aside class="ink"><div class="top"><div class="brand"><img src="${LOGO}" alt="FAC"><div><b>FAC 360</b><small>Enterprise ERP</small></div><span class="t">${ic('panel', 16)}</span></div>
<div class="sr">${ic('search', 15)}Search pages<kbd>Ctrl K</kbd></div>
${admin ? `<div class="dsel"><span class="ti">${ic('wallet', 20)}</span><div><b>Financial Resources</b><small>15 pages · switch below</small></div><span class="c">${ic('chevd', 16)}</span></div>`
  : `<div class="dsel"><span class="ti">${ic('badge', 20)}</span><div><b>Permits Unit</b><small>Your department · 9 pages</small></div><span class="c">${ic('lock', 15)}</span></div>`}</div>
<div class="list">${admin ? `<div class="sec">Departments<span style="letter-spacing:0;text-transform:none;font-weight:400">12</span></div><div class="dg">${DEPTS.map(([i, , s, , on]) => `<span class="${on ? 'on' : ''}" title="${s}">${ic(i, 17)}</span>`).join('')}</div>` : ''}
<div class="sec">${admin ? 'Finance pages' : 'Permits Unit'}</div>
${groups.map(([g, items], gi) => (admin && gi === 4) ? '' : `<div class="g">${g}</div>${items.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}">${ic(i, 17)}${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`).join('')}
${admin ? '' : `<div class="sec">My work</div>${MINE.map(([i, n, c]) => `<div class="it">${ic(i, 17)}${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`}</div>
${admin ? `<div class="mine">${[['layout','Workspace'],['send','Requests',1],['mail','Letters'],['tasks','Tasks',3]].map(([i, n, c]) => `<span>${ic(i, 17)}${n}${c ? `<em class="b">${c}</em>` : ''}</span>`).join('')}</div>` : ''}
<div class="me"><span class="a">${admin ? 'SA' : 'MA'}</span><div><b>${admin ? 'Super Admin' : 'Mohammed Abu Bakr'}</b><small>${admin ? 'Management · all departments' : 'Permits Unit · Employee'}</small></div><span class="o">${ic('logout', 17)}</span></div></aside>`;
  return { css, html };
}

/* ======================= 2. IVORY EXECUTIVE (light, ocean rail) ======================= */
function ivory(view) {
  const admin = view === 'admin';
  const groups = admin ? FIN : SVC;
  const css = `.iv{height:868px;border-radius:24px;background:#FFFFFF;display:flex;overflow:hidden;box-shadow:0 18px 44px rgba(39,37,31,.10),0 0 0 1px rgba(39,37,31,.06)}
.iv .rail{width:68px;background:linear-gradient(180deg,#00618A 0%,#004563 100%);display:flex;flex-direction:column;align-items:center;padding:14px 0;gap:6px}
.iv .rail .lg{width:46px;height:46px;border-radius:14px;background:rgba(255,255,255,.12);display:grid;place-items:center;margin-bottom:8px}.iv .rail .lg img{width:38px;filter:brightness(0) invert(1)}
.iv .rail .d{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;color:rgba(255,255,255,.72);position:relative}
.iv .rail .d.on{background:#fff;color:#A85622;box-shadow:0 8px 18px rgba(0,0,0,.18)}
.iv .rail .d.on::before{content:"";position:absolute;left:-12px;top:10px;bottom:10px;width:4px;border-radius:0 4px 4px 0;background:#E3AE76}
.iv .rail .sp{flex:1}.iv .rail .a{width:40px;height:40px;border-radius:50%;background:#E3AE76;color:#27251F;display:grid;place-items:center;font-weight:800}
.iv .pan{width:${admin ? 252 : 288}px;display:flex;flex-direction:column}
.iv .hd{padding:20px 18px 14px;border-bottom:1px solid #EFECE4}
.iv .hd .k{font-size:12px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#A85622}
.iv .hd h2{font-size:20px;font-weight:800;letter-spacing:-.3px;margin-top:4px}
.iv .hd .sr{margin-top:12px;height:38px;border-radius:12px;background:#F6F4EF;border:1px solid #ECE8DF;display:flex;align-items:center;gap:9px;padding:0 12px;color:#6E6A60;font-size:13px}
.iv .hd .sr kbd{margin-inline-start:auto;font:inherit;font-size:12px;background:#fff;border:1px solid #E6E2D8;border-radius:6px;padding:0 6px}
.iv .brand{display:flex;align-items:center;gap:10px;margin-bottom:14px}.iv .brand img{height:30px}.iv .brand b{font-size:15px}
.iv .list{flex:1;overflow:hidden;padding:6px 12px}
.iv .g{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:#8A857A;padding:12px 8px 6px}
.iv .g::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,#E9C7A6,transparent)}
.iv .it{height:35px;display:flex;align-items:center;gap:11px;padding:0 10px;border-radius:11px;font-size:14px;color:#3A3730}
.iv .it .ti{width:26px;height:26px;border-radius:8px;display:grid;place-items:center;background:#F4F1EA;color:#5D5C56}
.iv .it.on{background:linear-gradient(90deg,#FBF1E8,#FFF);color:#8E4619;font-weight:800;box-shadow:inset 0 0 0 1px #F0D9C4}
.iv .it.on .ti{background:#A85622;color:#fff}
.iv .it .b{background:#005172;color:#fff}
.iv .ft{border-top:1px solid #EFECE4;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
.iv .quick{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.iv .quick span{height:48px;border-radius:12px;background:#F6F4EF;border:1px solid #ECE8DF;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;font-size:12px;font-weight:800;color:#3A3730;position:relative}
.iv .quick .b{position:absolute;top:4px;right:8px;margin:0;height:17px;min-width:17px;font-size:12px;background:#A85622;color:#fff}
.iv .me{display:flex;align-items:center;gap:10px}.iv .me .a{width:36px;height:36px;border-radius:50%;background:#005172;color:#fff;display:grid;place-items:center;font-weight:800}
.iv .me b{display:block;font-size:14px}.iv .me small{font-size:12px;color:#6E6A60}.iv .me .o{margin-inline-start:auto;color:#8A857A}`;
  const html = `<aside class="iv">${admin ? `<nav class="rail"><span class="lg"><img src="${LOGO}" alt="FAC"></span><span class="d" title="Home">${ic('home', 20)}</span>${DEPTS.map(([i, , s, , on]) => `<span class="d${on ? ' on' : ''}" title="${s}">${ic(i, 20)}</span>`).join('')}<span class="sp"></span><span class="a">SA</span></nav>` : ''}
<div class="pan"><div class="hd">${admin ? '' : `<div class="brand"><img src="${LOGO}" alt="FAC"><b>FAC 360</b></div>`}<div class="k">${admin ? 'Department' : 'Your department'}</div><h2>${admin ? 'Financial Resources' : 'Permits Unit'}</h2><div class="sr">${ic('search', 15)}Find a page<kbd>Ctrl K</kbd></div></div>
<div class="list">${groups.map(([g, items], gi) => (admin && gi === 4) ? '' : `<div class="g">${g}</div>${items.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}"><span class="ti">${ic(i, 15)}</span>${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`).join('')}
${admin ? '' : `<div class="g">My work</div>${MINE.map(([i, n, c]) => `<div class="it"><span class="ti">${ic(i, 15)}</span>${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`}</div>
<div class="ft">${admin ? `<div class="quick"><span>${ic('send', 15)}Requests<em class="b">1</em></span><span>${ic('tasks', 15)}Tasks<em class="b">3</em></span><span>${ic('bell', 15)}Alerts</span></div>` : ''}
<div class="me"><span class="a">${admin ? 'SA' : 'MA'}</span><div><b>${admin ? 'Super Admin' : 'Mohammed Abu Bakr'}</b><small>${admin ? 'All departments' : 'Employee'}</small></div><span class="o">${ic('logout', 17)}</span></div></div></div></aside>`;
  return { css, html };
}

/* ======================= 3. PEARL GLASS (light glass, department cards) ======================= */
function pearl(view) {
  const admin = view === 'admin';
  const groups = admin ? FIN : SVC;
  const css = `.pl{width:292px;height:868px;border-radius:28px;background:linear-gradient(180deg,rgba(255,255,255,.82),rgba(255,255,255,.62));backdrop-filter:blur(24px) saturate(1.4);border:1px solid rgba(255,255,255,.95);box-shadow:0 24px 60px rgba(0,60,90,.14),inset 0 1px 0 #fff;display:flex;flex-direction:column;overflow:hidden;padding:14px}
.pl .brand{display:flex;align-items:center;gap:10px;padding:4px 4px 12px}.pl .brand img{height:30px}.pl .brand b{font-size:15px}.pl .brand small{display:block;font-size:12px;color:#5D5C56;font-weight:400}
.pl .brand .t{margin-inline-start:auto;width:34px;height:34px;border-radius:12px;background:rgba(255,255,255,.9);box-shadow:0 1px 3px rgba(0,0,0,.08);display:grid;place-items:center;color:#5D5C56}
.pl .hero{border-radius:20px;padding:14px;background:linear-gradient(135deg,#005172 0%,#0B7AA6 100%);color:#fff;box-shadow:0 14px 30px rgba(0,81,114,.3);position:relative;overflow:hidden}
.pl .hero::after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.25),transparent 70%)}
.pl .hero small{font-size:12px;letter-spacing:.8px;text-transform:uppercase;opacity:.85;font-weight:700}.pl .hero b{display:block;font-size:17px;margin-top:3px}
.pl .hero .row{display:flex;align-items:center;gap:10px}.pl .hero .ti{width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.18);display:grid;place-items:center}
.pl .hero .st{display:flex;gap:8px;margin-top:12px}.pl .hero .st span{flex:1;border-radius:12px;background:rgba(255,255,255,.14);padding:7px 9px;font-size:12px;white-space:nowrap}.pl .hero .st b{display:block;font-size:18px;margin:0 0 1px}
.pl .depts{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:10px}
.pl .depts span{aspect-ratio:1;border-radius:12px;display:grid;place-items:center;background:rgba(255,255,255,.95);box-shadow:0 1px 3px rgba(0,0,0,.07);color:var(--c)}
.pl .depts span.on{background:var(--c);color:#fff;box-shadow:0 8px 16px rgba(168,86,34,.35)}
.pl .lbl{display:flex;justify-content:space-between;font-size:12px;font-weight:800;color:#5D5C56;padding:12px 6px 6px;letter-spacing:.3px}
.pl .lbl span{font-weight:400}
.pl .list{flex:1;overflow:hidden;margin-top:6px;border-radius:18px;background:rgba(255,255,255,.7);box-shadow:inset 0 0 0 1px rgba(39,37,31,.05);padding:6px 8px}
.pl .g{font-size:12px;font-weight:700;color:#8A857A;padding:9px 8px 3px}
.pl .it{height:33px;display:flex;align-items:center;gap:10px;padding:0 10px;border-radius:10px;font-size:14px}
.pl .it svg{color:#6E6A60}
.pl .it.on{background:#27251F;color:#fff;font-weight:700;box-shadow:0 6px 14px rgba(39,37,31,.25)}.pl .it.on svg{color:#E3AE76}
.pl .it .b{background:#F1E4D7;color:#8E4619}.pl .it.on .b{background:#E3AE76;color:#27251F}
.pl .dock{margin-top:10px;display:flex;align-items:center;gap:6px;padding:8px;border-radius:18px;background:rgba(255,255,255,.92);box-shadow:0 4px 14px rgba(0,0,0,.07)}
.pl .dock span{width:42px;height:42px;border-radius:13px;display:grid;place-items:center;color:#3A3730;position:relative;background:#F6F4EF}
.pl .dock .b{position:absolute;top:-3px;right:-3px;height:18px;min-width:18px;font-size:12px;background:#A85622;color:#fff;box-shadow:0 0 0 2px #fff}
.pl .dock .a{margin-inline-start:auto;width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#D69A5E,#A85622);color:#fff;font-weight:800;display:grid;place-items:center}`;
  const html = `<aside class="pl"><div class="brand"><img src="${LOGO}" alt="FAC"><div><b>FAC 360</b><small>${admin ? 'Super Admin' : 'Permits Unit'}</small></div><span class="t">${ic('search', 16)}</span></div>
<div class="hero"><div class="row"><span class="ti">${ic(admin ? 'wallet' : 'badge', 20)}</span><div><small>${admin ? 'Viewing' : 'Your department'}</small><b>${admin ? 'Financial Resources' : 'Permits Unit'}</b></div></div>
<div class="st"><span><b>${admin ? '2' : '4'}</b>To approve</span><span><b>${admin ? '5' : '3'}</b>Open</span><span><b>${admin ? '15' : '9'}</b>Pages</span></div></div>
${admin ? `<div class="lbl">All departments<span>12</span></div><div class="depts" style="margin-top:0">${DEPTS.map(([i, , s, c, on]) => `<span class="${on ? 'on' : ''}" title="${s}" style="--c:${c}">${ic(i, 17)}</span>`).join('')}</div>` : ''}
<div class="list">${groups.map(([g, items], gi) => (admin && gi >= 3) ? (gi === 3 ? `<div class="g">Control · Reports</div>${[['pie', 'Budgets'], ['book', 'General ledger'], ['chart', 'Reports & statements']].map(([i, n]) => `<div class="it">${ic(i, 17)}${n}</div>`).join('')}` : '') : `<div class="g">${g}</div>${items.map(([i, n, c, on]) => `<div class="it${on ? ' on' : ''}">${ic(i, 17)}${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`).join('')}
${admin ? '' : `<div class="g">My work</div>${MINE.slice(0, 2).map(([i, n, c]) => `<div class="it">${ic(i, 17)}${n}${c ? `<span class="b">${c}</span>` : ''}</div>`).join('')}`}</div>
<div class="dock"><span>${ic('home', 19)}</span><span>${ic('send', 19)}<em class="b">1</em></span><span>${ic('tasks', 19)}<em class="b">3</em></span><span>${ic('bell', 19)}</span><span class="a">${admin ? 'SA' : 'MA'}</span></div></aside>`;
  return { css, html };
}

const pages = [
  ['1-midnight-ink', ink, 'background:radial-gradient(900px 600px at 80% 20%,#F4E6D6 0%,transparent 60%),#F2EEE6',
    'Direction 1', 'background:#27251F;color:#E3AE76', 'Midnight Ink', 'A deep ink sidebar with warm gold highlights. The department grid sits above the pages for Admin; staff get a locked department card instead.', '#A85622', 'background:#27251F;color:#E3AE76'],
  ['2-ivory-executive', ivory, 'background:linear-gradient(135deg,#F6F3EC,#ECE7DC)',
    'Direction 2', 'background:#005172;color:#fff', 'Ivory Executive', 'Clean ivory pages panel with an ocean department rail for Admin. Each page has its own icon tile; groups are separated by a gold hairline.', '#005172', 'background:#005172;color:#fff'],
  ['3-pearl-glass', pearl, 'background:radial-gradient(800px 500px at 20% 10%,#D7E9F1 0%,transparent 60%),radial-gradient(700px 500px at 90% 90%,#F3E1CF 0%,transparent 60%),#EEF1F2',
    'Direction 3', 'background:#fff;color:#005172;box-shadow:0 1px 3px rgba(0,0,0,.1)', 'Pearl Glass', 'Frosted glass in the Home dashboard style. A blue department card shows live counts; Admin picks a department from colour-coded tiles.', '#005172', 'background:#fff;color:#005172;box-shadow:0 1px 3px rgba(0,0,0,.12)'],
];

const require = createRequire(path.join(root, 'package.json'));
const puppeteer = require('puppeteer-core');
const browser = await puppeteer.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: 'new', args: ['--allow-file-access-from-files'] });
for (const [name, fn, bg, tag, tagStyle, title, para, color, capStyle] of pages) {
  const a = fn('admin'), s = fn('staff');
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}body{${bg}}${a.css}</style></head><body>
<div class="col" style="margin-top:0"><span class="cap" style="${capStyle}">Admin · all departments</span>${a.html}</div>
<div class="col"><span class="cap" style="${capStyle}">Staff · own department only</span>${s.html}</div>
${notes(tag, tagStyle, title, para, color)}</body></html>`;
  const file = path.join(dir, name + '.html');
  fs.writeFileSync(file, html);
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(file).href, { waitUntil: 'networkidle0' });
  await page.screenshot({ path: path.join(dir, name + '.png') });
  console.log('wrote', name);
}
await browser.close();
