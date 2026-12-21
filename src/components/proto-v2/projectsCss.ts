/*
 * Projects V2 (Dec 2026): the few shapes the approved design has no class for,
 * approved by the owner as mocks on 21 Dec 2026: the request cut line, the
 * task timeline (Gantt) bars, checklist lines, before/after risk scores and the
 * risk heatmap. Design tokens only; 12px minimum text.
 */
export const projectsCss = `
.pj-wl td{padding:0!important;border:0!important}
.pj-wl div{border-top:2px dashed var(--crit);margin:8px 0;position:relative}
.pj-wl small{position:absolute;right:0;top:-20px;color:var(--crit);font-size:12px;font-weight:700}
.pj-tg{display:inline-flex;align-items:center;gap:6px;font-size:12px}
.pj-tg input{width:16px;height:16px;accent-color:var(--ocean)}
.pj-gw{display:grid;grid-template-columns:minmax(160px,240px) 1fr;font-size:12px;border:1px solid var(--line);border-radius:14px;overflow:hidden}
.pj-gw>div{border-bottom:1px solid var(--line)}
.pj-gh{padding:8px 10px;font-weight:700;color:var(--mute);background:#F7F5F0}
.pj-wk{display:flex;background:#F7F5F0}.pj-wk i{flex:1;font-style:normal;color:var(--mute);border-left:1px solid var(--line);padding:8px 4px;font-weight:700}
.pj-gl{padding:9px 10px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pj-gl:hover{color:var(--ocean)}
.pj-gt{position:relative;border-left:1px solid var(--line);min-height:34px}
.pj-gb{position:absolute;top:9px;height:16px;border-radius:6px;background:var(--ocean);cursor:pointer;min-width:6px}
.pj-gb.cr{background:var(--crit)}.pj-gb.ok{background:var(--moss)}
.pj-gb.ms{width:12px!important;height:12px;top:11px;transform:rotate(45deg);border-radius:2px;background:var(--sun)}
.pj-sec{margin-top:16px}
.pj-sec h4{margin:0 0 8px;font-size:14px}
.pj-ck{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px}
.pj-ck>span{flex:1}
.pj-ck .seg2 span{font-size:12px}
.pj-add{display:flex;gap:8px;margin-top:8px}.pj-add input,.pj-add select{flex:1;height:32px;border:1px solid var(--line);border-radius:9px;padding:0 10px;font:inherit;font-size:13px}
.pj-sc2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.pj-sc2>div{border:1px solid var(--line);border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:2px}
.pj-sc2 small{font-size:12px;color:var(--mute)}
.pj-sc2 b{font-size:26px}
.pj-hm{display:grid;grid-template-columns:90px repeat(4,1fr);gap:6px;font-size:12px}
.pj-hm>span{color:var(--mute);font-weight:700;display:flex;align-items:center}
.pj-hm>button{all:unset;cursor:pointer;min-height:64px;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:4px;background:#F5F4EE;color:var(--ink)}
.pj-hm>button.at{background:rgba(168,86,34,.14)}.pj-hm>button.cr{background:rgba(142,42,34,.14)}.pj-hm>button.ok{background:rgba(75,71,26,.10)}
.pj-hm>button b{font-size:18px}
.pj-hm>button:focus-visible,.pj-gb:focus-visible,.pj-gl:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
`;
