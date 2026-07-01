const fs = require('fs');
const content = fs.readFileSync('src/data/asset-seed.ts', 'utf8');
const start = content.indexOf('= ');
const arr = content.slice(start + 2);
const match = arr.match(/^\[[\s\S]*\]/);
if (!match) { console.log('No array found'); process.exit(1); }
const assets = JSON.parse(match[0]);
const seen = {};
let fixed = 0;
assets.forEach((a, i) => {
  if (seen[a.id] !== undefined) {
    const orig = a.id;
    a.id = a.id + '-' + String(i).slice(-4);
    console.log('Duplicate: ' + orig + ' -> ' + a.id + ' (' + (a.name || '').slice(0, 30) + ')');
    fixed++;
  }
  seen[a.id] = i;
});
const output = "import type { Asset } from '@/types';\n\nexport const EXCEL_ASSETS: Asset[] = " + JSON.stringify(assets, null, 2) + ';\n';
fs.writeFileSync('src/data/asset-seed.ts', output, 'utf8');
console.log('\nFixed ' + fixed + ' duplicate IDs');
