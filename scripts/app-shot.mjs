import puppeteer from 'puppeteer-core';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const base = process.env.ERP_URL || 'http://127.0.0.1:3405';
const route = process.argv[2] || '/administration';
const out = process.argv[3] || path.join(process.cwd(), 'shot.png');
const width = Number(process.argv[4] || 1440);
const height = Number(process.argv[5] || 900);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--font-render-hinting=none', '--force-device-scale-factor=1'],
});
const page = await browser.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 300)));
await page.setViewport({ width, height, deviceScaleFactor: 1 });

// Mint a session cookie for the local dev server instead of typing a password.
if (process.env.ERP_AUTH !== '0') {
  const userName = process.env.ERP_USER || 'admin';
  const auth = JSON.parse(execFileSync('node', ['scripts/dev-login.mjs', userName], { encoding: 'utf8' }));
  const cookies = [
    { name: 'erp_token', value: auth.token, domain: '127.0.0.1', path: '/', httpOnly: true },
  ];
  if (auth.csrf) cookies.push({ name: 'erp_csrf', value: auth.csrf, domain: '127.0.0.1', path: '/' });
  await page.setCookie(...cookies);

  // The SPA restores its session from localStorage, so seed it as well.
  const profile = {
    id: userName === 'admin' ? 'U001' : userName,
    username: userName,
    name: process.env.ERP_NAME || (userName === 'admin' ? 'Super Admin' : userName),
    role: process.env.ERP_ROLE || (userName === 'admin' ? 'Super Admin' : 'Employee'),
    dept: process.env.ERP_DEPT || (userName === 'admin' ? 'Management' : ''),
    email: `${userName}@adventures.fujairah.ae`,
    status: 'Active',
    avatar: '',
  };
  await page.evaluateOnNewDocument((data) => {
    try {
      localStorage.setItem('erpUser', data.profile.username);
      localStorage.setItem('erpUserData', JSON.stringify(data.profile));
      localStorage.setItem('erp_api_token', data.token);
      localStorage.setItem('erp_api_csrf', data.csrf || '');
      localStorage.setItem('erpLang', 'en');
    } catch {}
  }, { profile, token: auth.token, csrf: auth.csrf });
}

await page.goto(base + route, { waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
await page.evaluate(async () => { await document.fonts.ready; });

const hasLogin = await page.$('.login-btn-primary');
if (hasLogin) {
  const userSelect = await page.$('.login-card select');
  if (userSelect) {
    const values = await page.$$eval('.login-card select option', (o) => o.map((x) => x.value));
    const pick = values.includes('admin') ? 'admin' : values[0];
    await page.select('.login-card select', pick);
  }
  await page.type('.login-card input[type="password"]', process.env.ERP_PASS || 'admin123');
  await Promise.all([
    hasLogin.click(),
    page.waitForFunction(() => !!document.querySelector('#app'), { timeout: 30000 }).catch(() => {}),
  ]);
}
await new Promise((r) => setTimeout(r, 2500));
await page.evaluate(async () => { await document.fonts.ready; });
if (process.env.ERP_DARK) { const themeBtn = await page.$('button[aria-label="Toggle theme"]'); if (themeBtn) { await themeBtn.click(); await new Promise(r => setTimeout(r, 900)); } }
await page.screenshot({ path: out, type: 'png' });
await page.screenshot({ path: out.replace(/\.png$/, '-full.png'), type: 'png', fullPage: true });
const info = await page.evaluate((probeSel) => {
  const box = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) };
  };
  return {
    url: location.pathname,
    scrollW: document.documentElement.scrollWidth,
    h1: document.querySelector('h1')?.textContent?.trim() || null,
    sidebar: !!document.querySelector('#sidebar'),
    boxes: {
      side: box('#sidebar'),
      panel: box('.sand-panel'),
      grid: box('.sand-dept-grid'),
      tile: box('.sand-dept-tile'),
      pages: box('.sand-pages-card'),
      account: box('.sand-user'),
      search: box('#app .topbar button[aria-label^="Open global search"]'),
    },
    probe: probeSel ? (() => {
      const el = document.querySelector(probeSel);
      if (!el) return { missing: probeSel };
      const cs = getComputedStyle(el);
      return {
        tag: el.tagName,
        cls: el.className?.toString().slice(0, 60),
        text: (el.textContent || '').trim().slice(0, 40),
        font: cs.fontSize + ' / ' + cs.fontFamily.slice(0, 40),
        scrollW: el.scrollWidth, clientW: el.clientWidth,
        borderBottom: cs.borderBottom, borderTop: cs.borderTop,
        boxShadow: cs.boxShadow.slice(0, 120),
        background: cs.backgroundColor,
        padding: cs.padding, margin: cs.margin,
        display: cs.display, width: Math.round(el.getBoundingClientRect().width),
      };
    })() : undefined,
  };
}, process.env.PROBE || null);
await browser.close();
console.log(JSON.stringify({ out, info, errors: errors.slice(0, 8) }));
