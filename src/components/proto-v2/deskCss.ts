/*
 * The desk layout (Administration, Dec 2026): a page with its own tab bar, KPI cards with a small
 * trend, panels in a filled grid and glass cards over a soft colour. Everything is under `.v2g`,
 * so the pages of the other departments do not change.
 */
export const deskCss = `
.v2g{position:relative;isolation:isolate;display:flex;flex-direction:column;gap:16px;--glass:rgba(255,255,255,.66);--glass2:rgba(255,255,255,.5);--gl:rgba(255,255,255,.85);--mu:#55534c}
.v2g::before{content:"";position:absolute;z-index:-1;inset:-30px -24px -40px;pointer-events:none;background:radial-gradient(620px 420px at 92% 2%,rgba(0,81,114,.20),transparent 70%),radial-gradient(560px 460px at 6% 26%,rgba(168,86,34,.13),transparent 70%),radial-gradient(760px 560px at 78% 62%,rgba(75,71,26,.15),transparent 70%),radial-gradient(620px 520px at 14% 92%,rgba(0,81,114,.15),transparent 70%)}
.v2g>*{margin:0!important;min-width:0}
.v2g small{font-size:12px;color:var(--mu)}
.v2g .pn{margin:0!important;background:var(--glass)!important;-webkit-backdrop-filter:blur(20px) saturate(1.35)!important;backdrop-filter:blur(20px) saturate(1.35)!important;border:1px solid var(--gl)!important;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 10px 30px -18px rgba(39,37,31,.35)!important;border-radius:20px!important}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.v2g .pn{background:rgba(255,255,255,.94)!important}}
@media(prefers-reduced-transparency:reduce){.v2g .pn{background:#fff!important}}
.v2g .t thead th{background:rgba(246,244,238,.85)}
.v2g .t tr:hover td{background:rgba(255,255,255,.65)}
.v2g .t tr.sel td{background:rgba(227,238,242,.8)}
.dk-h{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.dk-h>i{width:52px;height:52px;border-radius:16px;background:linear-gradient(145deg,#0a6a92,var(--ocean));color:#fff;display:grid;place-items:center;flex:none;box-shadow:0 10px 20px -10px rgba(0,81,114,.8)}
.dk-h h1{margin:0;font-size:27px;line-height:1.2}
.dk-h p{margin:3px 0 0;font-size:14px;color:var(--mu)}
.dk-h>div:first-of-type{flex:1 1 260px;min-width:0}
.dk-hb{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dk-bar{display:flex;gap:4px;padding:6px!important;border-radius:16px!important;overflow-x:auto;scrollbar-width:thin}
.dk-bar a{display:flex;align-items:center;gap:8px;padding:10px 14px;border-radius:11px;font-size:14px;font-weight:600;color:#45433c;white-space:nowrap;text-decoration:none;transition:background .18s,color .18s}
.dk-bar a:hover{background:rgba(0,81,114,.08);color:var(--ocean)}
.dk-bar a:focus-visible,.v2g .dk-c:focus-visible,.v2g .dk-tap:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.dk-bar b{font-size:12px;font-weight:700;background:rgba(39,37,31,.07);border-radius:99px;padding:2px 8px}
.dk-bar a[aria-current]{background:linear-gradient(145deg,#0a6a92,var(--ocean));color:#fff;box-shadow:0 8px 18px -10px rgba(0,81,114,.9)}
.dk-bar a[aria-current] b{background:rgba(255,255,255,.22);color:#fff}
.dk-k{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
.v2g .dk-kc{all:unset;box-sizing:border-box;position:relative;overflow:hidden;display:flex;flex-direction:column;gap:6px;padding:15px 14px 13px;min-width:0;border-radius:18px!important;transition:transform .18s,box-shadow .18s}
.v2g button.dk-kc{cursor:pointer}
.v2g button.dk-kc:hover{transform:translateY(-2px);box-shadow:0 16px 30px -18px rgba(39,37,31,.5)!important}
.v2g .dk-kc:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.dk-kc::before{content:"";position:absolute;inset:0 0 auto;height:4px;background:var(--moss)}
.dk-kc.at::before{background:var(--sun)}.dk-kc.cr::before{background:var(--crit)}.dk-kc.in::before{background:var(--ocean)}.dk-kc.nu::before{background:#b9b5a6}
.v2g .dk-kc.on{box-shadow:0 0 0 2px var(--ocean)!important}
.dk-kl{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;line-height:1.25;min-height:34px}
.dk-ic{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;flex:none;font-size:12px;font-weight:700;font-style:normal;background:rgba(75,71,26,.12);color:var(--moss)}
.dk-ic.at{background:rgba(168,86,34,.14);color:#8a4216}.dk-ic.cr{background:rgba(142,42,34,.12);color:var(--crit)}.dk-ic.in{background:rgba(0,81,114,.12);color:var(--ocean)}.dk-ic.nu{background:rgba(39,37,31,.07);color:#55534c}
.dk-kl .dk-ic{width:32px;height:32px}
.dk-kv{display:flex;align-items:flex-end;justify-content:space-between;gap:8px;min-height:40px}
.dk-kv strong{font-size:25px;line-height:1.1;white-space:nowrap;letter-spacing:-.01em}
.dk-kv strong.l{font-size:18px;line-height:1.3;white-space:normal}
.dk-kc small{margin-top:auto;line-height:1.35}
.dk-sp{display:flex;align-items:flex-end;gap:3px;height:34px;flex:none}
.dk-sp i{width:7px;border-radius:3px 3px 0 0;background:#d3cebf}.dk-sp i:last-child{background:var(--ocean)}
.dk-ring{--s:44px;--w:6px;width:var(--s);height:var(--s);border-radius:50%;flex:none;display:grid;place-items:center;position:relative;font-weight:700;background:conic-gradient(var(--c,var(--moss)) calc(var(--p)*1%),rgba(39,37,31,.1) 0);-webkit-mask:none}
.dk-ring::before{content:"";position:absolute;inset:var(--w);border-radius:50%;background:#fbfaf7}
.dk-ring b{position:relative;font-size:17px}
.dk-ring.b{--s:88px;--w:10px}
.dk-st{display:flex;align-items:stretch;gap:0;flex-wrap:wrap;border-radius:18px;background:linear-gradient(100deg,rgba(6,56,77,.96),rgba(0,81,114,.92));color:#fff;padding:13px 16px;box-shadow:0 14px 30px -20px rgba(0,81,114,.9)}
.dk-st>div{flex:1 1 150px;display:flex;gap:10px;align-items:center;padding:3px 13px;border-inline-start:1px solid rgba(255,255,255,.2);min-width:0}
.dk-st>div:first-child{border:0;padding-inline-start:0}
.dk-st b{display:block;font-size:14px;line-height:1.3}
.v2g .dk-st small{color:#d6e6ec;display:block}
.dk-st>div:first-child>span{width:38px;height:38px;border-radius:12px;background:var(--sun);display:grid;place-items:center;flex:none}
.dk-st a{align-self:center;color:#fff;text-decoration:none;border:1px solid rgba(255,255,255,.5);border-radius:99px;padding:8px 15px;font-size:13px;font-weight:600}
.dk-st a:hover{background:rgba(255,255,255,.14)}
.dk-g{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;align-items:stretch}
.dk-g>*{min-width:0}
.dk-g>.dk-col{display:flex;flex-direction:column;gap:16px}
.dk-g>.dk-col>*{flex:1 1 auto}
.s3{grid-column:span 3}.s4{grid-column:span 4}.s5{grid-column:span 5}.s6{grid-column:span 6}.s7{grid-column:span 7}.s8{grid-column:span 8}.s9{grid-column:span 9}.s12{grid-column:1/-1}
.v2g .dk-c{display:flex;flex-direction:column;padding:17px 18px!important;min-width:0}
.dk-c>header{display:flex;align-items:flex-start;gap:10px;margin-bottom:13px}
.dk-c>header>svg{color:var(--ocean);flex:none;margin-top:1px}
.dk-c>header>div{flex:1;min-width:0}
.dk-c h3{margin:0;font-size:16px;line-height:1.3;font-weight:700}
.dk-c>header p{margin:2px 0 0;font-size:13px;color:var(--mu);line-height:1.4}
.dk-c>header>.btn,.dk-c>header>.pill{flex:none}
.dk-b{flex:1;display:flex;flex-direction:column;gap:10px;min-height:0}
.dk-b.sp{justify-content:space-between}
.dk-l{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;flex:1}
.dk-l li{display:flex;align-items:center;gap:11px;padding:9px 0;border-top:1px solid rgba(39,37,31,.09);flex:0 1 auto}
.dk-l li:first-child{border-top:0;padding-top:0}
.dk-l li:last-child{padding-bottom:0}
.dk-l li>div{flex:1;min-width:0}
.dk-l b{display:block;font-weight:600;font-size:14px;line-height:1.35;overflow-wrap:anywhere}
.dk-l small{display:block;line-height:1.4}
.dk-l .btn,.dk-l .pill{flex:none}
.dk-l .dk-tap{all:unset;cursor:pointer;flex:1;min-width:0;border-radius:8px}
.dk-l .dk-tap:hover b{color:var(--ocean);text-decoration:underline}
.dk-r{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.dk-r .sp{flex:1}
.dk-e{flex:1;display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center;align-content:center;border:1.5px dashed rgba(0,81,114,.3);border-radius:14px;padding:16px;background:rgba(255,255,255,.4)}
.dk-e b{display:block;font-size:14px}.dk-e small{display:block;line-height:1.45}
.dk-e .btn{margin-top:9px}
.dk-ch{all:unset;box-sizing:border-box;cursor:pointer;border:1px solid rgba(39,37,31,.18);border-radius:99px;padding:8px 13px;font-size:13px;font-weight:600;background:rgba(255,255,255,.75);transition:background .15s}
.dk-ch:hover{background:#fff}.dk-ch.on{background:var(--ocean);color:#fff;border-color:var(--ocean)}
.dk-ch:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.dk-ch:disabled{opacity:.5;cursor:not-allowed}
.dk-t{border-radius:13px;background:rgba(255,255,255,.6);border-inline-start:4px solid var(--moss);padding:11px 13px;display:flex;gap:10px;align-items:center;min-width:0}
.dk-t.at{border-color:var(--sun)}.dk-t.cr{border-color:var(--crit)}.dk-t.in{border-color:var(--ocean)}.dk-t.nu{border-color:#b9b5a6}
.dk-t>div{flex:1;min-width:0}.dk-t b{display:block;font-size:14px;line-height:1.35;overflow-wrap:anywhere}.dk-t small{display:block}
.dk-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.dk-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.dk-3>*,.dk-2>*{min-width:0}
.dk-stp{list-style:none;margin:2px 0 4px;padding:0;display:flex}
.dk-stp li{flex:1;text-align:center;position:relative;padding:0 4px;min-width:0}
.dk-stp li:not(:last-child)::after{content:"";position:absolute;top:14px;inset-inline-start:calc(50% + 19px);width:calc(100% - 38px);height:2px;background:#d6d1c2}
.dk-stp li.d:not(:last-child)::after{background:var(--moss)}
.dk-stp i{width:30px;height:30px;border-radius:50%;background:#e9e6dc;color:#55534c;display:grid;place-items:center;margin:0 auto 6px;font-style:normal;font-weight:700;font-size:13px}
.dk-stp .d i{background:var(--moss);color:#fff}.dk-stp .c i{background:var(--ocean);color:#fff;box-shadow:0 0 0 4px rgba(0,81,114,.16)}
.dk-stp b{display:block;font-size:13px;line-height:1.3}.dk-stp small{display:block}
.dk-bd{display:grid;gap:11px;grid-template-columns:repeat(var(--n),minmax(0,1fr))}
.dk-bc{background:rgba(255,255,255,.42);border-radius:14px;padding:11px;border-top:4px solid #b9b5a6;min-width:0;display:flex;flex-direction:column;gap:9px}
.dk-bc.at{border-color:var(--sun)}.dk-bc.in{border-color:var(--ocean)}.dk-bc.ok{border-color:var(--moss)}.dk-bc.cr{border-color:var(--crit)}
.dk-bc h4{margin:0;display:flex;justify-content:space-between;font-size:14px}
.dk-bc>small{text-align:center;padding:12px 4px;margin:auto 0}
.v2g .dk-bk{all:unset;box-sizing:border-box;cursor:pointer;display:block;background:rgba(255,255,255,.85);border-radius:12px;padding:11px;box-shadow:0 1px 3px rgba(39,37,31,.12);min-width:0}
.v2g .dk-bk:hover{box-shadow:0 8px 18px -10px rgba(39,37,31,.5)}
.v2g .dk-bk:focus-visible{outline:2px solid var(--ocean);outline-offset:1px}
.dk-bk b{display:block;font-size:14px;line-height:1.35;margin:2px 0 3px;overflow-wrap:anywhere}
.dk-bk>span{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px}
.dk-pb{height:8px;border-radius:9px;background:rgba(39,37,31,.1);overflow:hidden;display:block}
.dk-pb i{display:block;height:100%;border-radius:9px;background:var(--moss)}.dk-pb.at i{background:var(--sun)}.dk-pb.cr i{background:var(--crit)}.dk-pb.in i{background:var(--ocean)}
.dk-hb1{display:grid;grid-template-columns:minmax(80px,30%) 1fr auto;gap:12px;align-items:center;font-size:14px}
.dk-hb1 b{font-size:13px;white-space:nowrap}
.dk-av{width:30px;height:30px;border-radius:50%;background:rgba(0,81,114,.12);color:var(--ocean);font-weight:700;font-size:12px;display:inline-grid;place-items:center;flex:none}
.dk-code{display:flex;gap:14px;align-items:center;border:1.5px solid rgba(0,81,114,.22);background:rgba(255,255,255,.7);border-radius:14px;padding:13px;min-width:0}
.dk-code>div{flex:1;min-width:0}.dk-code b{display:block;font-size:14px;margin:2px 0 7px;overflow-wrap:anywhere}
.dk-code svg.bar{width:100%;height:36px;display:block;margin-bottom:5px}.dk-code img{width:76px;height:76px;flex:none;border-radius:6px;background:#fff}
.dk-pap{position:relative;width:100%;aspect-ratio:210/297;background:#fff center/100% 100% no-repeat;border-radius:6px;box-shadow:0 1px 3px rgba(39,37,31,.2),0 22px 44px -26px rgba(39,37,31,.6);container-type:inline-size;overflow:hidden;color:#222}
.dk-pw{padding:18px;border-radius:14px;background:rgba(39,37,31,.06)}
.dk-pw.m{padding:10px 10px 0;overflow:hidden;max-height:300px}
.v2g .dk-in{width:100%;box-sizing:border-box;border:1px solid rgba(39,37,31,.2);border-radius:11px;padding:10px 12px;font:inherit;font-size:14px;background:rgba(255,255,255,.85);color:var(--ink);min-height:42px}
.v2g .dk-in:focus{outline:none;border-color:var(--ocean);box-shadow:0 0 0 3px rgba(0,81,114,.16)}
.dk-f{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:700}
.dk-f .dk-in{font-weight:400}
.dk-sw{all:unset;cursor:pointer;width:38px;height:22px;border-radius:99px;background:#8b8778;position:relative;flex:none;transition:background .15s}
.dk-sw::after{content:"";position:absolute;width:16px;height:16px;top:3px;inset-inline-start:3px;border-radius:50%;background:#fff;transition:inset-inline-start .15s}
.dk-sw[aria-checked=true]{background:var(--moss)}.dk-sw[aria-checked=true]::after{inset-inline-start:19px}
.dk-sw:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}.dk-sw:disabled{opacity:.55;cursor:not-allowed}
.dk-tip{border-radius:14px;background:rgba(168,86,34,.1);padding:13px 15px;font-size:13.5px;line-height:1.5}
.dk-tip b{display:flex;gap:7px;align-items:center;color:#7a3b13;font-size:14px;margin-bottom:4px}
.dk-tip.cr{background:rgba(142,42,34,.1)}.dk-tip.in{background:rgba(0,81,114,.09)}.dk-tip.in b{color:var(--ocean)}
.dk-kv2{margin:0;display:grid;gap:9px;font-size:13.5px}.dk-kv2 div{display:flex;justify-content:space-between;gap:12px}.dk-kv2 dt{color:var(--mu)}.dk-kv2 dd{margin:0;font-weight:600;text-align:end;overflow-wrap:anywhere;min-width:0}
.dk-tl{list-style:none;margin:0;padding:0}.dk-tl li{position:relative;padding:0 0 14px;padding-inline-start:24px}
.dk-tl li::before{content:"";position:absolute;inset-inline-start:4px;top:5px;width:10px;height:10px;border-radius:50%;background:var(--moss)}
.dk-tl li.w::before{background:#fff;border:2px solid #8b8778;box-sizing:border-box}
.dk-tl li:not(:last-child)::after{content:"";position:absolute;inset-inline-start:8.5px;top:18px;bottom:-3px;width:1.5px;background:#d6d1c2}
.dk-tl b{display:block;font-size:14px;font-weight:600}.dk-tl small{display:block}
.dk-tb{width:100%;border-collapse:collapse;font-size:13.5px}.dk-tb th{font-size:12px;text-align:start;color:var(--mu);padding:6px 6px;font-weight:600}.dk-tb td{padding:9px 6px;border-top:1px solid rgba(39,37,31,.09)}
.dk-tb .n{text-align:end}
.dk-seg{display:inline-flex;gap:2px;background:rgba(39,37,31,.07);border-radius:11px;padding:3px}
.dk-seg button{all:unset;cursor:pointer;padding:6px 12px;border-radius:9px;font-size:13px;font-weight:600;color:#55534c}.dk-seg button.on{background:#fff;color:var(--ocean);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.dk-seg button:focus-visible{outline:2px solid var(--ocean)}
.v2g .tabs2{flex-wrap:wrap}
@media(max-width:1180px){.dk-k{grid-template-columns:repeat(3,minmax(0,1fr))}.s3,.s4{grid-column:span 6}.s5,.s6,.s7,.s8,.s9{grid-column:1/-1}}
@media(max-width:760px){.dk-k{grid-template-columns:repeat(2,minmax(0,1fr))}.dk-g>*{grid-column:1/-1!important}.dk-2,.dk-3,.dk-bd{grid-template-columns:minmax(0,1fr)}.dk-h h1{font-size:22px}.dk-stp{flex-direction:column;gap:8px}.dk-stp li{text-align:start;display:grid;grid-template-columns:30px 1fr;column-gap:10px}.dk-stp li::after{display:none}.dk-stp i{margin:0;grid-row:span 2}}
@media(prefers-reduced-motion:reduce){.v2g *{transition:none!important}}
`;
