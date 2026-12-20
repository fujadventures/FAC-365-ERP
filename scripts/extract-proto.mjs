/**
 * Extracts a prototype page's content + CSS into a TS module, so the app can
 * render the design byte-for-byte instead of re-implementing it.
 *
 *   node scripts/extract-proto.mjs 01-Organization organization
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'C:\\Users\\Arshed\\Downloads\\fac360-prototype';
const [fileArg, slug] = process.argv.slice(2);
if (!fileArg || !slug) {
  console.error('usage: node scripts/extract-proto.mjs <page.html | full path> <slug>');
  process.exit(1);
}
/* A full path (the owner's Desktop design folder) wins over the old prototype
   folder, so a page can be extracted from the approved file itself. */
const srcPath = fs.existsSync(fileArg) ? fileArg : path.join(ROOT, fileArg);
const file = path.basename(srcPath);

const src = fs.readFileSync(srcPath, 'utf8');

const styles = [...src.matchAll(/<style>([\s\S]*?)<\/style>/g)]
  .map(m => m[1])
  .join('\n')
  // The page ships its own @font-face with relative URLs. The app serves the
  // same family under the name FAC from /fonts (ProtoView injects it), so the
  // family name stays exactly as the design writes it.
  .replace(/@font-face\s*\{[^}]*\}/g, '')
  // Inside a shadow root there is no :root element; the token block must hang
  // off the host so every var(--ocean) et al. resolves.
  .replace(/:root\b/g, ':host');
const bodyMatch = /<body[^>]*>([\s\S]*)<\/body>/i.exec(src);
if (!bodyMatch) throw new Error('no body found');
let body = bodyMatch[1];

// Keep only <main>: the app owns the sidebar and top bar.
const mainMatch = /<main[^>]*>([\s\S]*?)<\/main>/i.exec(body);
if (!mainMatch) throw new Error('no <main> found');
let main = mainMatch[1];

// Also keep the page's drawer backdrop (outside <main>) so row-click detail works.
// A drawer contains nested <div>s, so match balanced tags instead of the first </div>.
function extractDivs(html, predicate) {
  const out = [];
  const openRe = /<div\b[^>]*>/gi;
  let m;
  while ((m = openRe.exec(html))) {
    if (!predicate(m[0])) continue;
    let depth = 0;
    const tagRe = /<\/?div\b[^>]*>/gi;
    tagRe.lastIndex = m.index;
    let t;
    while ((t = tagRe.exec(html))) {
      if (t[0][1] === '/') depth--; else depth++;
      if (depth === 0) { out.push(html.slice(m.index, t.index + t[0].length)); break; }
    }
  }
  return out;
}
const drawerHtml = extractDivs(body, tag => /class="[^"]*\bov\b[^"]*\bdr\b[^"]*"/.test(tag)).join('');
// Also keep form overlays (.ov that contain a .mdl form) so the New button can open them.
const formHtml = extractDivs(body, tag => /class="[^"]*\bov\b[^"]*"/.test(tag))
  .filter(h => /class="[^"]*\bmdl\b[^"]*"/.test(h)).join('');

// The prototype's <main> opens with its own top bar; the app renders its own.
main = main.replace(/<header class="top">[\s\S]*?<\/header>/i, '');
// The prototype's router shim and pbar/toast are page chrome, not content.
main = main.replace(/<div id="pbar"[\s\S]*$/i, '');

if (drawerHtml) main = main + '\n' + drawerHtml;
if (formHtml) main = main + '\n' + formHtml;

const outDir = path.join(process.cwd(), 'src/components/proto/generated');
fs.mkdirSync(outDir, { recursive: true });

const fileOut = path.join(outDir, slug + '.ts');
fs.writeFileSync(
  fileOut,
  `// Generated from ${file} — do not edit by hand.\n` +
  `export const css = ${JSON.stringify(styles)};\n` +
  `export const html = ${JSON.stringify(main)};\n`,
  'utf8',
);

console.log(JSON.stringify({ file, slug, cssChars: styles.length, htmlChars: main.length, out: fileOut }));
