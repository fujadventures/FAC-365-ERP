// Real Chromium CSS regression checks; no ERP credentials or database writes.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  headless: true,
});
try {
  const page = await browser.newPage();
  const css = (await Promise.all(['src/styles/tokens.css', 'src/app/globals.css', 'src/styles/components.css', 'src/styles/erp-tables.css'].map(p => readFile(p, 'utf8')))).join('\n');
  await page.setViewport({ width: 1280, height: 800 });
  await page.setContent(`<style>${css}</style><div id="content"><div class="table-wrap" data-sticky-header="true"><table id="register" style="border-spacing:0 7px"><thead><tr><th>Reference</th><th style="text-align:right">Amount</th></tr></thead><tbody><tr><td><button>View</button></td><td style="text-align:right">1,250.00</td></tr></tbody></table></div><div class="fac-report-root"><table id="report" style="border-spacing:0 19px"><tbody><tr><td>Official report</td></tr></tbody></table></div><table id="custom" data-table-design="custom" style="border-spacing:0 17px"><tbody><tr><td>Custom</td></tr></tbody></table></div>`);
  const read = () => page.evaluate(() => {
    const style = selector => getComputedStyle(document.querySelector(selector));
    return { spacing: style('#register').borderSpacing, header: style('#register th').backgroundColor,
      cell: style('#register td').backgroundColor, font: style('#register td').fontSize,
      padding: style('#register td').padding, alignment: style('#register td:last-child').textAlign,
      sticky: style('#register th').position, overflow: style('.table-wrap').overflowX,
      report: style('#report').borderSpacing, custom: style('#custom').borderSpacing };
  });
  let result = await read();
  assert.equal(result.spacing, '0px');
  assert.equal(result.header, 'rgb(244, 243, 238)');
  assert.equal(result.cell, 'rgb(255, 255, 255)');
  assert.equal(result.font, '13px');
  assert.equal(result.alignment, 'right');
  assert.equal(result.sticky, 'sticky');
  assert.equal(result.overflow, 'auto');
  assert.equal(result.report, '0px 19px');
  assert.equal(result.custom, '0px 17px');
  await page.addStyleTag({ content: '#content td { transition:none!important }' });
  await page.evaluate(() => document.body.classList.add('dark'));
  result = await read();
  assert.equal(result.cell, 'rgb(17, 35, 41)');
  assert.equal(result.header, 'rgb(23, 48, 56)');
  await page.evaluate(() => { document.body.classList.remove('dark'); document.documentElement.dir = 'rtl'; });
  assert.equal((await read()).alignment, 'right');
  await page.setViewport({ width: 390, height: 844 });
  assert.equal((await read()).padding, '10px 12px');
  await page.emulateMediaType('print');
  assert.equal((await read()).spacing, '0px 7px');
  console.log('PASS: 14 browser CSS checks (brand colours, type, alignment, sticky header, scroll, dark mode, mobile, report/custom exclusions and print).');
} finally {
  await browser.close();
}
