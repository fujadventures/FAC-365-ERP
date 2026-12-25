// Draws the icons of the Word reports into public/brand/report/ from the ERP's
// own icon set (lucide) and design colours. Run: node scripts/gen-report-icons.mjs
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';
import sharp from 'sharp';

const out = join(process.cwd(), 'public/brand/report');
mkdirSync(out, { recursive: true });
const TONES = { ocean: ['#005172', '#E6EFF3'], sun: ['#A85622', '#F6E9E0'], moss: ['#4B471A', '#EDEDE2'], crit: ['#8E2A22', '#F5E4E2'] };
/* White on ocean: sections and kinds of work. */
const SOLID = {
  tickets: 'Headset', requests: 'Inbox', starters: 'UserPlus', folders: 'FolderOpen', projects: 'FolderKanban', incidents: 'ShieldCheck', licences: 'BadgeCheck', daily: 'ClipboardCheck',
  network: 'Wifi', servers: 'Server', website: 'Globe', field: 'MapPinned', maintenance: 'Wrench', backup: 'DatabaseBackup', verify: 'FileCheck', restore: 'History', count: 'Boxes', purchases: 'ShoppingCart',
  survey: 'MessageSquareText', solutions: 'Lightbulb', adoption: 'Bot', coordination: 'Handshake', needs: 'ListTodo', general: 'Briefcase',
  summary: 'Gauge', results: 'Target', trend: 'TrendingUp', sla: 'Timer', swot: 'LayoutGrid', below: 'TriangleAlert', missing: 'CircleHelp', work: 'ListChecks', risks: 'TriangleAlert', budget: 'Wallet', quiet: 'CalendarClock', next: 'CalendarRange', approval: 'CircleCheck',
};
/* Coloured on a light tile: KPI cards. */
const TINTED = { Gauge: ['ocean'], CircleCheck: ['moss', 'ocean'], TriangleAlert: ['crit', 'moss'], Timer: ['sun', 'crit', 'moss'], ShieldCheck: ['moss', 'crit'], Paperclip: ['ocean', 'crit'], Headset: ['ocean'], Zap: ['moss', 'crit', 'ocean'], ClipboardCheck: ['ocean'] };

const draw = (icon, color, tile, file) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" rx="34" fill="${tile}"/>${renderToStaticMarkup(createElement(icons[icon], { size: 76, color, strokeWidth: 1.9, x: 34, y: 34 }))}</svg>`)).png({ palette: true, colours: 32 }).toFile(join(out, `${file}.png`));
for (const [name, icon] of Object.entries(SOLID)) await draw(icon, '#FFFFFF', TONES.ocean[0], name);
for (const [icon, tones] of Object.entries(TINTED)) for (const tone of tones) await draw(icon, ...TONES[tone], `${icon}-${tone}`);
