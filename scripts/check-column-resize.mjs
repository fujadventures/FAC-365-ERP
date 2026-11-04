import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import ts from 'typescript';

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
try {
  const page = await browser.newPage();
  const css = (await Promise.all(['src/app/globals.css', 'src/styles/erp-tables.css'].map(p => readFile(p, 'utf8')))).join('\n');
  await page.setViewport({ width: 1000, height: 700 });
  await page.setContent(`<style>${css}</style><div id="content"><div class="table-wrap"><table><thead><tr><th>Subject</th><th>Date</th></tr></thead><tbody><tr><td>Department work</td><td>2026-10-26</td></tr></tbody></table></div></div>`);
  const source = await readFile('src/lib/table-column-resize.ts', 'utf8');
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  await page.addScriptTag({ content: `{const exports={};${js};window.cleanupResize=exports.installTableColumnResize(document.getElementById('content'));}` });
  const before = await page.$eval('[role=separator]', e => Number(e.getAttribute('aria-valuenow')));
  const box = await page.$eval('[role=separator]', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(box.x + 70, box.y, { steps: 5 }); await page.mouse.up();
  assert.equal(await page.$eval('[role=separator]', e => Number(e.getAttribute('aria-valuenow'))), before + 70);
  assert.equal(await page.$eval('tbody td:last-child', e => getComputedStyle(e).whiteSpace), 'nowrap');
  assert.equal(await page.$eval('tbody td', e => getComputedStyle(e).padding), '8px 12px');
  await page.focus('[role=separator]'); await page.keyboard.press('Home');
  assert.equal(await page.$eval('[role=separator]', e => Number(e.getAttribute('aria-valuenow'))), before);
  await page.evaluate(() => { document.getElementById('content').insertAdjacentHTML('beforeend', '<table><thead><tr><th>New tab</th></tr></thead><tbody><tr><td>Loaded later</td></tr></tbody></table>'); });
  await page.waitForSelector('table:nth-child(2) [role=separator]');
  assert.equal(await page.$$eval('[role=separator]', elements => elements.length), 3);
  await page.emulateMediaType('print');
  assert.equal(await page.$eval('[role=separator]', e => getComputedStyle(e).display), 'none');
  await page.evaluate(() => window.cleanupResize());
  assert.equal(await page.$$eval('.erp-column-resize-handle,colgroup', elements => elements.length), 0);
  console.log('PASS: 7 Chromium checks: pointer drag, compact rows, non-wrapping values, keyboard reset, dynamic tabs, print and cleanup.');
} finally { await browser.close(); }
