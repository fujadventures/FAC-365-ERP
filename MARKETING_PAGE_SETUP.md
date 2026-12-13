# FAC ERP Marketing Page — Taste Skill Setup

## What was created

1. **Skill installed** — Linked `design-taste-frontend` (tasteskill 2.5.1) to `.claude/skills/design-taste-frontend`
2. **Assets copied** — Skill assets copied to `public/assets/`
3. **Marketing page** — Static HTML at `public/marketing.html` (also accessible at `/marketing.html` in dev)

## Page configuration (from deal commands)

| Setting | Value |
|---------|-------|
| Page type | `software` |
| Site kind | `software` |
| Palette | `teal-on-paper` (off-white ground, teal accent — made for SaaS) |
| Font pairing | `instrument` (Instrument Sans + DM Mono) |
| Hero layout | `collage` (UI collage: text left, app frame right with corner card moment) |
| Moments | 1. `line-carries-colour` (section transition) 2. `word-highlight` (statement) |
| Nav | `nav-cards` |
| Footer | `footer-columns` |
| Close | `close-type` |
| Rhythm | `surface-pairs` |
| Buttons | `arrow` |
| Mark | `arc` |
| Radius | `soft` |
| Ground | `sand` |

## Sections (in order)

1. **Hero** — Collage layout with live ERP dashboard mockup (Finance module) + corner card moment loop
2. **Modules** — 2×2 feature cards with real UI fragments (chat, files, kanban, panel)
3. **Integrations** — Microsoft 365 diagram card + self-hosted specs
4. **Security** — Two cards: fixed in codebase / operator actions needed
5. **Deployment** — Build commands + Caddy setup
6. **Proof** — Quote-stat with `word-highlight` moment
7. **Architecture** — Two-app diagram with `line-carries-colour` moment
8. **Footer closing** — CTA + links + credits

## Copy-lint status

```
== public/marketing.html  (516 words)  0 FAIL, 0 WARN
```

## Running the checker (requires Chrome/Chromium/Edge)

The skill's checker runs headless Chrome. On a machine with Chrome installed:

```bash
# From project root
cd /path/to/next-erp

# 1. Build for static export (if using Next.js static export)
# Add to next.config.js: output: 'export'
# npm run build
# Then check the built page:
node .claude/skills/design-taste-frontend/scripts/consistency.mjs out/marketing.html --widths 1440,1024,820,768,390 --rhythm-widths 1440,820,768,390 --profile .taste-skill/chrome-check --page software --category "Enterprise ERP for adventure tourism" --primary "Start free trial"

# 2. Or check the static HTML directly (serves it over HTTP):
node .claude/skills/design-taste-frontend/scripts/consistency.mjs public/marketing.html --widths 1440,1024,820,768,390 --rhythm-widths 1440,820,768,390 --profile .taste-skill/chrome-check --page software --category "Enterprise ERP for adventure tourism" --primary "Start free trial"

# 3. Layout check
node .claude/skills/design-taste-frontend/assets/layout/check.mjs --url public/marketing.html --profile .taste-skill/chrome-check --sizes 1440x900,1024x768,820x1180,768x1024,390x844 --shots shots/layout

# 4. Performance
node .claude/skills/design-taste-frontend/scripts/perf.mjs public/marketing.html --profile .taste-skill/chrome-check

# 5. Screenshots
node .claude/skills/design-taste-frontend/scripts/shoot.mjs --url public/marketing.html --w 1440 --out shots/1440.png --profile .taste-skill/chrome-check

# 6. Gate (runs checker + copy-lint + 320px walk)
node .claude/skills/design-taste-frontend/scripts/gate.mjs public/marketing.html
```

## Gate workflow

Run `gate.mjs` repeatedly until it prints `GATE: PASS` or `GATE: OPEN` (max 3 rounds):

```bash
node .claude/skills/design-taste-frontend/scripts/gate.mjs public/marketing.html
# Fix any FAILs reported
# Run again
```

If you need to stop and ship with open FAILs:
```bash
node .claude/skills/design-taste-frontend/scripts/gate.mjs --done "Shipping as-is per stakeholder request"
```

## Assets needed from client

The following use stand-in photographs (credited in footer):
- Hero dashboard background (sand ground with soft light)
- Survey builder dashboard (menu card in nav)
- Omar Al Zarooni portrait (quote section)

Replace with client's own:
- Real ERP screenshots for hero art
- Real team photos for quote section
- Favicon/logo SVG (currently uses `arc` mark)

## Next.js integration

The static page is accessible at `/marketing.html` in development. For production:

1. Add `output: 'export'` to `next.config.js` (or create a separate config for marketing)
2. Run `npm run build` — outputs to `out/marketing.html`
3. Deploy `out/` to any static host (Vercel, Netlify, Cloudflare Pages, nginx, Caddy)

Or keep as-is and serve `public/marketing.html` directly via a rewrite rule in `next.config.js`:

```js
rewrites() {
  return {
    fallback: [
      { source: '/marketing', destination: '/marketing.html' },
      // ...existing rewrites
    ],
  };
}
```