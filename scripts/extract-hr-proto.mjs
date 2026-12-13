/**
 * Extracts a prototype-v2 HR page's real markup + CSS so the ERP can render it
 * byte-for-byte in a shadow root (same approach as components/proto).
 *
 *   node scripts/extract-hr-proto.mjs 04-HR--leave-new.html leave
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:/Devloping/erp/next-erp/design-mockups/prototype-v2';
const OUT = 'D:/Devloping/erp/next-erp/src/components/hr-proto/generated';
const [file, slug] = process.argv.slice(2);
if (!file || !slug) { console.error('usage: node scripts/extract-hr-proto.mjs <page.html> <slug>'); process.exit(1); }

const base = fs.readFileSync(path.join(ROOT, 'assets/base.css'), 'utf8');
const v2 = fs.readFileSync(path.join(ROOT, 'assets/v2.css'), 'utf8');
const src = fs.readFileSync(path.join(ROOT, file), 'utf8');

const inline = [...src.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n');
const body = /<body[^>]*>([\s\S]*)<\/body>/i.exec(src)?.[1] ?? '';
const main = /<main[^>]*>([\s\S]*?)<\/main>/i.exec(body)?.[1] ?? '';

// The app owns the sidebar and top bar; drop the prototype's top header and the
// "sample figures" footer.
const html = main
  .replace(/<header class="top">[\s\S]*?<\/header>/i, '')
  .replace(/<p class="foot">[\s\S]*?<\/p>/i, '');

function transform(css) {
  return css
    .replace(/@font-face\s*\{[^}]*\}/g, '')
    .replace(/\bFAC\b(?!\d)/g, '"FuturaCyrillic"')
    .replace(/:root\b/g, ':host')
    .replace(/html\s*,\s*body/g, ':host')
    .replace(/(^|[}\n])\s*body(?=\s*\{)/g, '$1:host')
    .replace(/(^|[}\n])\s*body(?=:\w)/g, '$1:host');
}

const baseCss = transform(base + '\n' + v2);
const pageCss = transform(inline);

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'base-css.ts'), `// Generated from prototype-v2 assets/base.css + assets/v2.css — do not edit.\nexport const baseCss = ${JSON.stringify(baseCss)};\n`);
fs.writeFileSync(path.join(OUT, `${slug}.ts`), `// Generated from ${file} — do not edit.\nexport const html = ${JSON.stringify(html)};\nexport const pageCss = ${JSON.stringify(pageCss)};\n`);
console.log(JSON.stringify({ file, slug, htmlChars: html.length, cssChars: (baseCss + pageCss).length }));
