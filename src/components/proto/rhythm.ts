/**
 * One spacing and type rhythm for every prototype page (shadow DOM).
 * Type scale: 12 caption · 14 body/controls · 16 card title · 20 value · 24 KPI · 28 page title.
 * Spacing on the 4/8 grid: 24 between blocks, 20 between cards, 20/24 inside cards.
 */
export const rhythmCss =
  ':host{line-height:1.5}' +
  '.head{margin:4px 0 24px!important;flex-wrap:wrap;row-gap:12px}' +
  '.head h1,.ht h1{white-space:nowrap;line-height:1.25}' +
  '.ht p{white-space:nowrap}' +
  '.row{gap:20px!important;margin-bottom:24px!important}' +
  '.alert{margin-bottom:24px!important}' +
  '.qa{margin-bottom:24px!important;gap:12px!important}' +
  '.pn{padding:20px 24px!important}' +
  '.act .ah{margin-bottom:16px!important}' +
  '.sel>span,.btn,.dl{white-space:nowrap}' +
  /* KPI labels wrap to two lines instead of being cut ("Open approva…", AR "…nual budget"). */
  '.pn>div:not([class]){white-space:normal!important;text-overflow:clip!important;overflow:visible!important;line-height:1.35}';
