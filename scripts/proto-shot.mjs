import puppeteer from 'puppeteer-core';
import path from 'node:path';

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const [file, outBase, wArg, hArg] = process.argv.slice(2);
const width = Number(wArg || 1440);
const height = Number(hArg || 900);

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  args: ['--allow-file-access-from-files', '--font-render-hinting=none', '--force-device-scale-factor=1'],
});
const page = await browser.newPage();
await page.setViewport({ width, height, deviceScaleFactor: 1 });
await page.goto('file:///' + path.resolve(file).replace(/\\/g, '/'), { waitUntil: 'networkidle0' });
await page.evaluate(async () => { await document.fonts.ready; });
await new Promise((r) => setTimeout(r, 250));

const view = outBase + '.png';
const full = outBase + '-full.png';
await page.screenshot({ path: view, type: 'png' });
await page.screenshot({ path: full, type: 'png', fullPage: true });

const dims = await page.evaluate(() => ({
  scrollW: document.documentElement.scrollWidth,
  scrollH: document.documentElement.scrollHeight,
  clientH: document.documentElement.clientHeight,
}));
await browser.close();
console.log(JSON.stringify({ view, full, ...dims }));
