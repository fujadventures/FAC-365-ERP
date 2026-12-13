'use client';
/* =====================================================================
   FAC 360 PREMIUM BUTTON SYSTEM v2 — ported to TSX from FAC360Buttons.jsx
   Usage:
     import { FacButtonStyles, Button, IconButton, Count, SplitButton,
              Segmented, ExportButton, Toolbar, ButtonGroup, Icon } from "@/components/ui/FAC360Buttons";
     <FacButtonStyles />   // render once near the app root
     <Button variant="primary" icon="plus">Create Letter</Button>
   Variants: primary secondary accent soft ghost danger danger-soft success
             dark glass link gold obsidian outline-premium excel pdf
   Sizes: sm | md (default) | lg      Extras: pill, glow, loading
   ===================================================================== */
import React from 'react';

const CSS = `
:root{
  --fac-teal:#005172; --fac-teal-dk:#003347; --fac-teal-lt:#0b7099; --fac-teal-xl:#1b8db8;
  --fac-orange:#a85622; --fac-orange-dk:#7e3a10; --fac-orange-lt:#d07a3f;
  --btn-sand:#dad7cb; --btn-ink:#0f2a36;
  --fac-gold:#b89443; --fac-gold-lt:#ecdca6; --fac-gold-dk:#8a6a22;
  --fac-red:#9f2a25; --fac-red-dk:#731a16; --btn-green:#1e7a52; --fac-green-dk:#124d33;
  --btn-h-sm:32px; --btn-h-md:40px; --btn-h-lg:48px; --btn-radius:11px;
  --ease:cubic-bezier(.22,1,.36,1);
}
.btn{--h:var(--btn-h-md);position:relative;display:inline-flex;align-items:center;justify-content:center;gap:9px;height:var(--h);padding-inline:18px;border-radius:var(--btn-radius);font:600 13px/1 "Jost",system-ui,sans-serif;letter-spacing:.025em;white-space:nowrap;border:1px solid transparent;cursor:pointer;user-select:none;text-decoration:none;isolation:isolate;transition:transform .35s var(--ease),box-shadow .35s var(--ease),background .3s,border-color .3s,color .3s,filter .3s;-webkit-tap-highlight-color:transparent}
.btn svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transition:transform .35s var(--ease)}
.btn:hover{transform:translateY(-2px)}
.btn:hover svg:not(:last-child),.btn:hover svg:only-child{transform:scale(1.1)}
.btn:active{transform:translateY(0) scale(.975);transition-duration:.1s}
.btn:focus-visible{outline:none;box-shadow:0 0 0 2px #fff,0 0 0 4px var(--fac-teal-lt)}
.btn-sm{--h:var(--btn-h-sm);padding-inline:13px;font-size:12px;border-radius:9px}
.btn-lg{--h:var(--btn-h-lg);padding-inline:26px;font-size:14.5px;border-radius:13px}
.btn-pill{border-radius:999px}
.btn-primary,.btn-accent,.btn-danger,.btn-success,.btn-dark,.btn-gold,.btn-obsidian{overflow:hidden;text-shadow:0 1px 1px rgba(0,0,0,.22)}
.btn-primary::before,.btn-accent::before,.btn-danger::before,.btn-success::before,.btn-dark::before,.btn-gold::before,.btn-obsidian::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;pointer-events:none;background:linear-gradient(180deg,rgba(255,255,255,.2),rgba(255,255,255,.04) 48%,rgba(255,255,255,0) 50%,rgba(0,0,0,.1))}
.btn-primary::after,.btn-accent::after,.btn-danger::after,.btn-success::after,.btn-dark::after,.btn-gold::after,.btn-obsidian::after{content:"";position:absolute;top:0;bottom:0;left:0;width:60%;z-index:-1;pointer-events:none;background:linear-gradient(105deg,transparent 20%,rgba(255,255,255,.38) 50%,transparent 80%);transform:translateX(-130%) skewX(-18deg);transition:transform .8s var(--ease)}
.btn-primary:hover::after,.btn-accent:hover::after,.btn-danger:hover::after,.btn-success:hover::after,.btn-dark:hover::after,.btn-gold:hover::after,.btn-obsidian:hover::after{transform:translateX(230%) skewX(-18deg)}
.btn-primary{color:#fff;border-color:#00293b;background:linear-gradient(180deg,var(--fac-teal-xl) 0%,var(--fac-teal-lt) 12%,var(--fac-teal) 55%,var(--fac-teal-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(0,0,0,.25),0 1px 1px rgba(0,30,45,.35),0 4px 8px -2px rgba(0,60,90,.35),0 14px 24px -10px rgba(0,81,114,.7)}
.btn-primary:hover{box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 0 rgba(0,0,0,.25),0 2px 2px rgba(0,30,45,.35),0 8px 14px -3px rgba(0,60,90,.4),0 22px 32px -12px rgba(0,81,114,.8)}
.btn-secondary{color:var(--fac-teal);border-color:rgba(0,81,114,.38);background:linear-gradient(180deg,#fff,#f3f7f9);box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(16,24,32,.06),0 4px 10px -6px rgba(0,81,114,.25)}
.btn-secondary:hover{background:linear-gradient(180deg,#fff,#e9f2f6);border-color:var(--fac-teal);box-shadow:inset 0 1px 0 #fff,0 2px 4px rgba(16,24,32,.07),0 10px 18px -8px rgba(0,81,114,.35)}
.btn-accent{color:#fff;border-color:#6a2f0b;background:linear-gradient(180deg,#e08c52 0%,var(--fac-orange-lt) 12%,var(--fac-orange) 55%,var(--fac-orange-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.38),inset 0 -1px 0 rgba(0,0,0,.22),0 1px 1px rgba(80,30,0,.35),0 4px 8px -2px rgba(168,86,34,.35),0 14px 24px -10px rgba(168,86,34,.75)}
.btn-accent:hover{box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,0,0,.22),0 2px 2px rgba(80,30,0,.35),0 8px 14px -3px rgba(168,86,34,.4),0 22px 32px -12px rgba(168,86,34,.85)}
.btn-soft{color:var(--fac-teal);background:linear-gradient(180deg,rgba(0,81,114,.12),rgba(0,81,114,.07));border-color:rgba(0,81,114,.1);box-shadow:inset 0 1px 0 rgba(255,255,255,.6)}
.btn-soft:hover{background:linear-gradient(180deg,rgba(0,81,114,.2),rgba(0,81,114,.12));border-color:rgba(0,81,114,.2)}
.btn-ghost{color:var(--fac-ink);background:transparent}
.btn-ghost:hover{background:rgba(15,42,54,.07);transform:none}
.btn-danger{color:#fff;border-color:#561210;background:linear-gradient(180deg,#d05a53 0%,#b8403a 12%,var(--fac-red) 55%,var(--fac-red-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(0,0,0,.25),0 1px 1px rgba(80,10,10,.35),0 14px 24px -10px rgba(159,42,37,.7)}
.btn-danger-soft{color:var(--fac-red);background:linear-gradient(180deg,rgba(159,42,37,.12),rgba(159,42,37,.07));border-color:rgba(159,42,37,.1);box-shadow:inset 0 1px 0 rgba(255,255,255,.6)}
.btn-danger-soft:hover{background:linear-gradient(180deg,rgba(159,42,37,.2),rgba(159,42,37,.12));border-color:rgba(159,42,37,.22)}
.btn-success{color:#fff;border-color:#0c3a26;background:linear-gradient(180deg,#3aae7c 0%,#2a9467 12%,var(--btn-green) 55%,var(--fac-green-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),inset 0 -1px 0 rgba(0,0,0,.25),0 1px 1px rgba(0,50,30,.35),0 14px 24px -10px rgba(30,122,82,.7)}
.btn-dark{color:#fff;border-color:#08151c;background:linear-gradient(180deg,#37596a 0%,#27414d 14%,#122a35 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 -1px 0 rgba(0,0,0,.3),0 1px 1px rgba(0,0,0,.3),0 14px 24px -10px rgba(15,42,54,.8)}
.btn-glass{color:var(--btn-ink);background:linear-gradient(180deg,rgba(255,255,255,.75),rgba(255,255,255,.4));border-color:rgba(255,255,255,.9);-webkit-backdrop-filter:blur(14px) saturate(160%);backdrop-filter:blur(14px) saturate(160%);box-shadow:inset 0 1px 0 #fff,inset 0 -1px 0 rgba(255,255,255,.3),0 8px 20px -8px rgba(15,42,54,.35)}
.btn-glass:hover{background:linear-gradient(180deg,rgba(255,255,255,.92),rgba(255,255,255,.6))}
.btn-icon{width:var(--h);padding:0;color:var(--fac-teal);overflow:hidden;background:radial-gradient(120% 120% at 30% 0%,#fff 0%,#eef5f8 70%,#e1edf2 100%);border-color:rgba(0,81,114,.22);box-shadow:inset 0 1px 0 #fff,inset 0 -1px 0 rgba(0,81,114,.08),0 1px 2px rgba(16,24,32,.06),0 6px 12px -8px rgba(0,81,114,.35)}
.btn-icon:hover{color:#fff;border-color:#00293b;background:linear-gradient(180deg,var(--fac-teal-xl) 0%,var(--fac-teal-lt) 14%,var(--fac-teal) 58%,var(--fac-teal-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 2px 2px rgba(0,30,45,.3),0 0 0 4px rgba(11,112,153,.14),0 14px 22px -8px rgba(0,81,114,.75)}
.btn-icon.is-danger{color:var(--fac-red);border-color:rgba(159,42,37,.24);background:radial-gradient(120% 120% at 30% 0%,#fff 0%,#fdf3f2 70%,#f9e3e1 100%);box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(16,24,32,.06),0 6px 12px -8px rgba(159,42,37,.35)}
.btn-icon.is-danger:hover{color:#fff;border-color:#561210;background:linear-gradient(180deg,#d05a53 0%,#b8403a 14%,var(--fac-red) 58%,var(--fac-red-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 2px 2px rgba(80,10,10,.3),0 0 0 4px rgba(159,42,37,.14),0 14px 22px -8px rgba(159,42,37,.75)}
.btn-icon.is-soft{background:linear-gradient(180deg,rgba(0,81,114,.14),rgba(0,81,114,.07));border-color:rgba(0,81,114,.1)}
.btn-icon.is-round{border-radius:50%}
.btn .count{position:relative;min-width:22px;height:22px;padding-inline:7px;border-radius:99px;display:inline-grid;place-items:center;font-size:11px;font-weight:700;letter-spacing:0;font-variant-numeric:tabular-nums;background:linear-gradient(180deg,#f1efe6,var(--fac-sand));color:var(--fac-ink);box-shadow:inset 0 1px 0 rgba(255,255,255,.8),inset 0 0 0 1px rgba(15,42,54,.08),0 1px 2px rgba(15,42,54,.12)}
.btn-primary .count,.btn-accent .count{background:rgba(255,255,255,.2);color:#fff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.28)}
.btn .count.is-alert{color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.2);background:linear-gradient(180deg,#e08c52,var(--fac-orange) 60%,var(--fac-orange-dk));box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 0 0 2px #fff,0 3px 8px -1px rgba(168,86,34,.7)}
.btn .count.is-alert::after{content:"";position:absolute;inset:-2px;border-radius:inherit;border:2px solid var(--fac-orange-lt);opacity:0;animation:cntping 2.2s ease-out infinite;pointer-events:none}
@keyframes cntping{0%{transform:scale(1);opacity:.7}70%,100%{transform:scale(1.7);opacity:0}}
.btn .count.is-ok{color:#fff;background:linear-gradient(180deg,#3aae7c,var(--btn-green) 60%,var(--fac-green-dk));box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 0 0 2px #fff,0 3px 8px -1px rgba(30,122,82,.6)}
.btn-split{display:inline-flex;border-radius:var(--btn-radius)}
.btn-split .btn{border-radius:0}
.btn-split .btn:first-child{border-start-start-radius:var(--btn-radius);border-end-start-radius:var(--btn-radius)}
.btn-split .btn:last-child{border-start-end-radius:var(--btn-radius);border-end-end-radius:var(--btn-radius);padding-inline:11px;border-inline-start:1px solid rgba(255,255,255,.28)}
.btn-split .btn:hover{transform:none}
.btn-dropdown svg:last-child{width:14px;opacity:.7}
.seg{display:inline-flex;padding:4px;gap:3px;border-radius:15px;background:linear-gradient(180deg,rgba(15,42,54,.14),rgba(15,42,54,.06));box-shadow:inset 0 2px 4px rgba(15,42,54,.18),inset 0 0 0 1px rgba(15,42,54,.06),0 1px 0 rgba(255,255,255,.8)}
.seg .btn{height:calc(var(--btn-h-md) - 8px);padding-inline:16px;border-radius:11px;background:transparent;color:#3b5a69;font-weight:500;overflow:hidden}
.seg .btn:hover{transform:none;background:rgba(255,255,255,.55);color:var(--btn-ink)}
.seg .btn:active{transform:scale(.97)}
.seg .btn.is-active{color:#fff;font-weight:700;text-shadow:0 1px 1px rgba(0,0,0,.25);background:linear-gradient(180deg,var(--fac-teal-xl) 0%,var(--fac-teal-lt) 14%,var(--fac-teal) 60%,var(--fac-teal-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(0,0,0,.2),0 1px 2px rgba(0,30,45,.35),0 8px 14px -6px rgba(0,81,114,.7)}
.btn.is-loading{pointer-events:none;opacity:.92}
.btn.is-loading::before{content:"";position:static;inset:auto;z-index:auto;width:14px;height:14px;border-radius:50%;background:none;border:2px solid rgba(255,255,255,.35);border-top-color:#fff;animation:btnspin .7s linear infinite}
@keyframes btnspin{to{transform:rotate(360deg)}}
.btn:disabled,.btn.is-disabled{opacity:.42;cursor:not-allowed;transform:none!important;box-shadow:none!important;filter:saturate(.5)}
.btn:disabled::after,.btn.is-disabled::after{display:none}
.btn-excel,.btn-pdf{padding-inline-start:6px;overflow:hidden}
.btn-excel.btn-sm,.btn-pdf.btn-sm{padding-inline-start:5px}
.btn-excel svg,.btn-pdf svg{width:24px;height:24px;padding:5px;border-radius:8px;color:#fff;stroke-width:2;transition:transform .35s var(--ease),background .3s,color .3s}
.btn-sm.btn-excel svg,.btn-sm.btn-pdf svg{width:22px;height:22px;padding:4.5px;border-radius:7px}
.btn-excel{color:#14633f;border-color:rgba(20,99,63,.28);background:linear-gradient(180deg,#f6fcf8,#e3f4ea);box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(20,99,63,.08),0 6px 12px -8px rgba(20,99,63,.4)}
.btn-excel svg{background:linear-gradient(180deg,#2fa073,var(--btn-green) 55%,var(--fac-green-dk));box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 2px 5px -1px rgba(20,99,63,.6)}
.btn-excel:hover{color:#fff;border-color:#0c3a26;background:linear-gradient(180deg,#3aae7c 0%,#2a9467 14%,var(--btn-green) 58%,var(--fac-green-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 2px 2px rgba(0,50,30,.3),0 14px 22px -8px rgba(30,122,82,.75)}
.btn-excel:hover svg{background:rgba(255,255,255,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)}
.btn-pdf{color:#9f2a25;border-color:rgba(159,42,37,.28);background:linear-gradient(180deg,#fff7f6,#fbe6e4);box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(159,42,37,.08),0 6px 12px -8px rgba(159,42,37,.4)}
.btn-pdf svg{background:linear-gradient(180deg,#d05a53,var(--fac-red) 55%,var(--fac-red-dk));box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 2px 5px -1px rgba(159,42,37,.6)}
.btn-pdf:hover{color:#fff;border-color:#561210;background:linear-gradient(180deg,#d05a53 0%,#b8403a 14%,var(--fac-red) 58%,var(--fac-red-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 2px 2px rgba(80,10,10,.3),0 14px 22px -8px rgba(159,42,37,.75)}
.btn-pdf:hover svg{background:rgba(255,255,255,.22);box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)}
.btn-link{height:auto;padding:4px 2px;border-radius:4px;color:var(--fac-teal);background:transparent;font-weight:600;background-image:linear-gradient(90deg,var(--fac-teal),var(--fac-orange));background-size:0 1.5px;background-repeat:no-repeat;background-position:0 100%;transition:background-size .4s var(--ease)}
.btn-link:hover{transform:none;background-size:100% 1.5px}
.btn-gold{color:#3a2a06;border-color:#7a5a16;text-shadow:0 1px 0 rgba(255,255,255,.45);background:linear-gradient(180deg,#f6ebbd 0%,var(--fac-gold-lt) 12%,var(--fac-gold) 58%,var(--fac-gold-dk) 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),inset 0 -1px 0 rgba(90,60,0,.3),0 1px 1px rgba(80,50,0,.35),0 14px 24px -10px rgba(184,148,67,.8)}
.btn-gold:hover{box-shadow:inset 0 1px 0 rgba(255,255,255,.8),inset 0 -1px 0 rgba(90,60,0,.3),0 2px 2px rgba(80,50,0,.35),0 22px 32px -12px rgba(184,148,67,.95)}
.btn-obsidian{color:var(--fac-gold-lt);border-color:rgba(236,220,166,.45);background:linear-gradient(180deg,#1e3a47 0%,#0f2a36 50%,#071922 100%);box-shadow:inset 0 1px 0 rgba(236,220,166,.3),inset 0 0 0 1px rgba(0,0,0,.4),0 14px 26px -10px rgba(7,25,34,.9)}
.btn-obsidian:hover{border-color:rgba(236,220,166,.8);color:#fff6d6}
.btn-outline-premium{color:var(--btn-ink);border:1.5px solid transparent;background:linear-gradient(#fff,#fff) padding-box,linear-gradient(135deg,var(--fac-teal-lt),var(--fac-orange-lt)) border-box;box-shadow:0 1px 2px rgba(16,24,32,.06),0 8px 16px -10px rgba(0,81,114,.45)}
.btn-outline-premium:hover{background:linear-gradient(#f7fbfc,#f7fbfc) padding-box,linear-gradient(135deg,var(--fac-teal-lt),var(--fac-orange-lt)) border-box;box-shadow:0 2px 4px rgba(16,24,32,.07),0 14px 22px -10px rgba(0,81,114,.55)}
.btn-glow{animation:btnglow 2.8s ease-in-out infinite}
@keyframes btnglow{0%,100%{box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(0,0,0,.25),0 14px 24px -10px rgba(0,81,114,.7),0 0 0 0 rgba(11,112,153,.35)}50%{box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -1px 0 rgba(0,0,0,.25),0 14px 24px -10px rgba(0,81,114,.7),0 0 0 7px rgba(11,112,153,0)}}
.toolbar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:11px 15px;border-radius:18px;background:linear-gradient(180deg,rgba(255,255,255,.85),rgba(255,255,255,.65));border:1px solid rgba(255,255,255,.95);box-shadow:inset 0 1px 0 #fff,0 10px 28px -14px rgba(15,42,54,.35)}
.toolbar .spacer{flex:1}
.btn-group{display:inline-flex;align-items:center;gap:8px}
.btn-group + .btn-group{padding-inline-start:12px;border-inline-start:1px solid rgba(15,42,54,.12)}
@media(max-width:640px){.toolbar{padding:10px}.btn{padding-inline:12px}}
@media(prefers-reduced-motion:reduce){.btn,.btn::after{transition:none!important}.btn-glow,.btn.is-loading::before,.btn .count.is-alert::after{animation:none!important}}
`;

/** Render once near the root of your app. */
export function FacButtonStyles() {
  return <style data-fac-buttons>{CSS}</style>;
}

const PATHS: Record<string, React.ReactNode> = {
  plus: <path d="M12 5v14M5 12h14" />,
  file: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>),
  down: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  up: <path d="M12 16V5M7 9l5-5 5 5M5 20h14" />,
  print: (<><path d="M7 9V4h10v5M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="7" rx="1" /></>),
  eye: (<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  edit: <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />,
  mail: (<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></>),
  cal: (<><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M8 3v4M16 3v4M3.5 10h17" /></>),
  check: <path d="m5 12 5 5 9-10" />,
  cols: (<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" /></>),
  rows: <path d="M4 7h16M4 12h16M4 17h16" />,
  filter: <path d="M3 5h18l-7 8v6l-4-2v-4z" />,
  chev: <path d="m6 9 6 6 6-6" />,
  more: (<><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>),
  search: (<><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>),
  save: (<><path d="M5 4h11l3 3v13H5z" /><path d="M8 4v5h7V4M8 20v-6h8v6" /></>),
  send: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  stamp: <path d="M5 20h14M7 16h10v-3a4 4 0 0 0-2-3.5V7a3 3 0 0 0-6 0v2.5A4 4 0 0 0 7 13z" />,
};

/** <Icon name="plus" /> - any key from PATHS, or pass your own <svg> as a child. */
export function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');
const renderIcon = (i?: string | React.ReactNode) =>
  typeof i === 'string' ? <Icon name={i} /> : i && React.isValidElement(i) && i.type === 'svg'
    ? React.cloneElement(i as React.ReactElement<React.SVGProps<SVGSVGElement>>, { 'aria-hidden': true })
    : i || null;

/** Count badge. tone: "default" | "alert" | "ok" */
export function Count({ children, tone = 'default' }: { children?: React.ReactNode; tone?: 'default' | 'alert' | 'ok' }) {
  return <span className={cx('count', tone === 'alert' && 'is-alert', tone === 'ok' && 'is-ok')}>{children}</span>;
}

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'soft' | 'ghost' | 'danger' | 'danger-soft' | 'success' | 'dark' | 'glass' | 'link' | 'gold' | 'obsidian' | 'outline-premium' | 'excel' | 'pdf';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: string | React.ReactNode;
  iconEnd?: string | React.ReactNode;
  count?: number;
  countTone?: 'default' | 'alert' | 'ok';
  dropdown?: boolean;
  pill?: boolean;
  glow?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, iconEnd, count, countTone, dropdown, pill, glow, loading, className, children, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx('btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, pill && 'btn-pill', glow && 'btn-glow', loading && 'is-loading', dropdown && 'btn-dropdown', className)}
      aria-busy={loading || undefined}
      {...rest}
    >
      {renderIcon(icon)}
      {children}
      {count !== undefined && <Count tone={countTone}>{count}</Count>}
      {renderIcon(iconEnd) || (dropdown ? <Icon name="chev" /> : null)}
    </button>
  );
});

/** Icon-only button. tone: "default" | "soft" | "danger"   round: circular */
export const IconButton = React.forwardRef<HTMLButtonElement, { icon: string | React.ReactNode; label: string; tone?: 'default' | 'soft' | 'danger'; size?: ButtonSize; round?: boolean; className?: string; type?: 'button' | 'submit' } & React.ButtonHTMLAttributes<HTMLButtonElement>>(function IconButton(
  { icon, label, tone = 'default', size = 'md', round, className, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cx('btn btn-icon', size !== 'md' && `btn-${size}`, tone === 'danger' && 'is-danger', tone === 'soft' && 'is-soft', round && 'is-round', className)}
      {...rest}
    >
      {renderIcon(icon)}
    </button>
  );
});

/** Main action + dropdown chevron. */
export function SplitButton({ children, icon, variant = 'primary', size = 'md', onClick, onMore, disabled }: { children?: React.ReactNode; icon?: string | React.ReactNode; variant?: ButtonVariant; size?: ButtonSize; onClick?: () => void; onMore?: () => void; disabled?: boolean }) {
  return (
    <div className="btn-split">
      <Button variant={variant} size={size} icon={icon} onClick={onClick} disabled={disabled}>{children}</Button>
      <Button variant={variant} size={size} onClick={onMore} disabled={disabled} aria-label="More options" aria-haspopup="menu">
        <Icon name="chev" />
      </Button>
    </div>
  );
}

/** Segmented control. */
export function Segmented({ options, value, onChange, label }: { options: { value: string; label: string; icon?: string }[]; value: string; onChange?: (v: string) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          className={cx('btn', o.value === value && 'is-active')}
          onClick={() => onChange && onChange(o.value)}
        >
          {renderIcon(o.icon)}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Excel / PDF export button. */
export function ExportButton({ type = 'excel', size = 'md', children, ...rest }: { type?: 'excel' | 'pdf'; size?: ButtonSize; children?: React.ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'>) {
  return (
    <Button variant={type as ButtonVariant} size={size} icon="file" {...rest}>
      {children || (type === 'pdf' ? 'PDF' : 'Excel')}
    </Button>
  );
}

export function ButtonGroup({ children }: { children?: React.ReactNode }) {
  return <div className="btn-group">{children}</div>;
}

export function Toolbar({ children, style }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  return <div className="toolbar" style={style}>{children}</div>;
}
export const Spacer = () => <span className="spacer" />;

export default Button;
