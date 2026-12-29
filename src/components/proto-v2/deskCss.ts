/*
 * The desk layout (Administration, Dec 2026): a page with its own tab bar, KPI cards with a small
 * trend, panels in a filled grid and glass cards over a soft colour. Everything is under `.v2g`,
 * so the pages of the other departments do not change.
 */
export const deskCss = `
/* Only the head and the tab bar: the page itself follows below, so this part must not fill the screen. */
.app:has(.dk-only){min-height:0}.app:has(.dk-only) main{min-height:0;padding-bottom:0}
.v2g{position:relative;isolation:isolate;display:flex;flex-direction:column;gap:16px;--glass:rgba(255,255,255,.66);--glass2:rgba(255,255,255,.5);--gl:rgba(255,255,255,.85);--mu:#55534c}
.v2g::before{content:"";position:absolute;z-index:-1;inset:0;pointer-events:none;-webkit-mask:linear-gradient(to right,transparent,#000 12%,#000 88%,transparent),linear-gradient(transparent,#000 160px,#000 calc(100% - 200px),transparent);-webkit-mask-composite:source-in;mask:linear-gradient(to right,transparent,#000 12%,#000 88%,transparent) intersect,linear-gradient(transparent,#000 160px,#000 calc(100% - 200px),transparent);background:radial-gradient(620px 420px at 92% 2%,rgba(0,81,114,.20),transparent 70%),radial-gradient(560px 460px at 6% 26%,rgba(168,86,34,.13),transparent 70%),radial-gradient(760px 560px at 78% 62%,rgba(75,71,26,.15),transparent 70%),radial-gradient(620px 520px at 14% 92%,rgba(0,81,114,.15),transparent 70%)}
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
.dk-st svg{flex:none}.dk-st b{display:block;font-size:14px;line-height:1.3}
.v2g .dk-st small{color:#d6e6ec;display:block}
.dk-st>div:first-child>span{width:38px;height:38px;border-radius:12px;background:var(--sun);display:grid;place-items:center;flex:none}
.dk-st a{align-self:center;color:#fff;text-decoration:none;border:1px solid rgba(255,255,255,.5);border-radius:99px;padding:8px 15px;font-size:13px;font-weight:600}
.dk-st a:hover{background:rgba(255,255,255,.14)}
.dk-g{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px;align-items:stretch}
.dk-g>*{min-width:0}
.dk-g>.dk-col{display:flex;flex-direction:column;gap:16px}
.dk-g>.dk-col>*{flex:1 1 auto}.dk-g>.dk-col>.dk-brief{flex:0 0 auto}
.s3{grid-column:span 3}.s4{grid-column:span 4}.s5{grid-column:span 5}.s6{grid-column:span 6}.s7{grid-column:span 7}.s8{grid-column:span 8}.s9{grid-column:span 9}.s12{grid-column:1/-1}
.v2g .dk-c{display:flex;flex-direction:column;padding:17px 18px!important;min-width:0}
.dk-c>header{display:flex;align-items:flex-start;gap:10px;margin-bottom:13px}
.dk-c>header>svg{color:var(--ocean);flex:none;margin-top:1px}
.dk-c>header>div{flex:1;min-width:0}
.dk-c h3{margin:0;font-size:16px;line-height:1.3;font-weight:700}
.dk-c>header p{margin:2px 0 0;font-size:13px;color:var(--mu);line-height:1.4}
.dk-c>header>.btn,.dk-c>header>.pill{flex:none}
.dk-b{flex:1;display:flex;flex-direction:column;gap:10px;min-height:0}
.dk-b.sp{justify-content:space-between}.dk-b.sp>.dk-stack{flex:1;align-content:space-evenly}.dk-fo em{display:table;margin-top:5px}
.dk-l{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;flex:1}
.dk-l li{display:flex;align-items:center;gap:11px;padding:9px 0;border-top:1px solid rgba(39,37,31,.09);flex:1 1 auto;max-height:110px}
.dk-l li:first-child{border-top:0;padding-top:0}
.dk-l li:last-child{padding-bottom:0}
.v2g .tp .t td.dt{white-space:nowrap}.v2g .tp .t th,.v2g .tp .t th.sortable{white-space:nowrap}.v2g .tp .t th .si{margin-inline-start:3px}.v2g .tp .t td.b{white-space:nowrap;max-width:190px;overflow:hidden;text-overflow:ellipsis}.v2g .tp .t td.b .avs{margin-inline:0 8px}.v2g .tp .t td.ref+td{width:auto;min-width:130px}.v2g .tp .t td,.v2g .tp .t th{padding-inline:6px}.v2g .tp .t td.b:has(.avs){unicode-bidi:isolate;white-space:normal;min-width:145px}.v2g .tp .t th:dir(rtl),.v2g .tp .t th.sortable:dir(rtl){white-space:normal}.v2g .ph .pa{margin-inline:auto 0}
.dk-l li>div{flex:1;min-width:0}
.dk-l b{display:block;font-weight:600;font-size:14px;line-height:1.35;overflow-wrap:anywhere}
.dk-l small{display:block;line-height:1.4}
.dk-l .btn,.dk-l .pill{flex:none}
.v2g .dk-tap{all:unset;cursor:pointer;flex:1;min-width:0;border-radius:8px}
.dk-tap:hover b{color:var(--ocean);text-decoration:underline}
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
.dk-3>*,.dk-2>*{min-width:0}.dk-3:has(>.dk-quick){flex:1}.v2g .dk-3>.dk-quick{align-content:center}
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
.dk-b>.dk-hb1{flex:1 1 auto;max-height:76px}.dk-hb1 b{font-size:13px;white-space:nowrap}
.dk-av{width:30px;height:30px;border-radius:50%;background:rgba(0,81,114,.12);color:var(--ocean);font-weight:700;font-size:12px;display:inline-grid;place-items:center;flex:none}
.dk-code{display:flex;gap:14px;align-items:center;border:1.5px solid rgba(0,81,114,.22);background:rgba(255,255,255,.7);border-radius:14px;padding:13px;min-width:0}
.dk-code>div{flex:1;min-width:0}.dk-code b{display:block;font-size:14px;margin:2px 0 7px;overflow-wrap:anywhere}
.dk-code svg.bar{width:100%;height:36px;display:block;margin-bottom:5px}.dk-code img{width:76px;height:76px;flex:none;border-radius:6px;background:#fff}
.dk-pap{position:relative;width:100%;aspect-ratio:210/297;background:#fff center/100% 100% no-repeat;border-radius:6px;box-shadow:0 1px 3px rgba(39,37,31,.2),0 22px 44px -26px rgba(39,37,31,.6);container-type:inline-size;overflow:hidden;color:#222}
.dk-pw{padding:18px;border-radius:14px;background:rgba(39,37,31,.06)}
.dk-pw.m{padding:10px 10px 0;overflow:hidden;max-height:300px}
.v2g .dk-in{width:100%;box-sizing:border-box;border:1px solid rgba(39,37,31,.2);border-radius:11px;padding:10px 12px;font:inherit;font-size:14px;background:rgba(255,255,255,.85);color:var(--ink);min-height:42px}
.v2g .dk-in:focus{outline:none;border-color:var(--ocean);box-shadow:0 0 0 3px rgba(0,81,114,.16)}
.dk-f{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:700}.dk-f.grow{flex:1}.dk-f.grow textarea{flex:1}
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
@media(max-width:1180px){.dk-k{grid-template-columns:repeat(3,minmax(0,1fr))}.s3,.s4{grid-column:span 6}.s5,.s6,.s7,.s8,.s9{grid-column:1/-1}
/* A small card without a neighbour fills its row, so no half row stays empty. */
.dk-g>:is(.s3,.s4):not(:has(+:is(.s3,.s4))):not(:is(.s3,.s4)+*),.dk-g>:is(.s3,.s4)+:is(.s3,.s4)+:is(.s3,.s4):not(:has(+:is(.s3,.s4))):not(:is(.s3,.s4)+:is(.s3,.s4)+:is(.s3,.s4)+*){grid-column:1/-1}
.dk-bd{grid-template-columns:repeat(var(--n),minmax(176px,1fr));overflow-x:auto;padding-bottom:4px}}
@media(max-width:760px){.dk-k{grid-template-columns:repeat(2,minmax(0,1fr))}.dk-g>*{grid-column:1/-1!important}.dk-2,.dk-3,.dk-bd{grid-template-columns:minmax(0,1fr)}.dk-h h1{font-size:22px}.dk-stp{flex-direction:column;gap:8px}.dk-stp li{text-align:start;display:grid;grid-template-columns:30px 1fr;column-gap:10px}.dk-stp li::after{display:none}.dk-stp i{margin:0;grid-row:span 2}}
@media(max-width:760px){.dk-write{grid-template-columns:minmax(0,1fr)!important}}
.dk-sheet{position:relative;overflow:hidden;border-radius:6px;background:#fff;box-shadow:0 1px 3px rgba(39,37,31,.2),0 22px 44px -26px rgba(39,37,31,.6)}
.dk-sheet .lp+.lp{margin-top:14px}
.dk-ask{width:min(520px,calc(100vw - 32px));margin:auto;background:#fff;border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:13px;overflow:auto}
.dk-ask h3{margin:0;font-size:18px}.dk-ask p{margin:0;font-size:14px;color:var(--mu)}.dk-ask .dk-bad{color:var(--crit)}
.dk-ask .dk-in{width:100%;box-sizing:border-box;border:1px solid rgba(39,37,31,.2);border-radius:11px;padding:10px 12px;font:inherit;font-size:14px;min-height:42px;background:#fff}
.dk-say{position:fixed;z-index:90;bottom:26px;left:50%;transform:translateX(-50%);display:flex;gap:9px;align-items:center;background:var(--ink);color:#fff;border-radius:14px;padding:12px 18px;font-size:14px;font-weight:600;box-shadow:0 18px 40px -16px rgba(0,0,0,.6);max-width:min(560px,90vw)}
.dk-say.cr{background:var(--crit)}
.v2g .dk-start{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:10px;align-items:center;width:100%;padding:10px 11px;border-radius:13px;border:1px solid rgba(39,37,31,.12);background:rgba(255,255,255,.6);font-size:14px;font-weight:600}
.v2g .dk-start:hover{background:#fff}.v2g .dk-start.on{border-color:var(--ocean);background:rgba(0,81,114,.09)}.v2g .dk-start:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.dk-start small{display:block;font-weight:400}
.dk-write{display:grid;grid-template-columns:230px minmax(0,1fr) 300px;gap:16px;align-items:stretch}.dk-write>*{min-width:0}
.dk-write>.dk-col{display:flex;flex-direction:column;gap:16px}.dk-write>.dk-col>:last-child{flex:1}
@media(max-width:1280px){.dk-write{grid-template-columns:minmax(0,1fr) 290px}.dk-write>.dk-col:first-child{grid-column:1/-1;flex-direction:row;order:-1}.dk-write>.dk-col:first-child>*{flex:1}}
.dk-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:9px 12px!important}
.v2g .dk-tl1{all:unset;cursor:pointer;min-width:32px;height:34px;padding:0 9px;box-sizing:border-box;border-radius:9px;display:inline-grid;place-items:center;font-size:14px;font-weight:600}
.v2g .dk-tl1:hover{background:rgba(0,81,114,.1);color:var(--ocean)}.v2g .dk-tl1:focus-visible{outline:2px solid var(--ocean)}
.dk-arrow{display:flex;gap:4px;flex:1;align-items:stretch}.dk-arrow>button{all:unset;cursor:pointer;flex:1;box-sizing:border-box;min-width:0;padding:16px 8px 14px 24px;background:rgba(39,37,31,.07);clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,14px 50%)}
[dir=rtl] .dk-arrow>button{clip-path:polygon(100% 0,14px 0,0 50%,14px 100%,100% 100%,calc(100% - 14px) 50%);padding:16px 24px 14px 8px}
.dk-arrow>button:first-child{border-radius:12px}.dk-arrow>.at{background:rgba(168,86,34,.17)}.dk-arrow>.in{background:rgba(0,81,114,.14)}.dk-arrow>.ok{background:rgba(75,71,26,.17)}.dk-arrow>.cr{background:rgba(142,42,34,.14)}
.dk-arrow b{display:block;font-size:23px;line-height:1.1}.dk-arrow span{display:block;font-size:13px;font-weight:600;overflow-wrap:anywhere}.dk-arrow>button:focus-visible{outline:2px solid var(--ocean);outline-offset:-3px}
.v2g .dk-lpv{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;border:1px solid rgba(39,37,31,.1);background:rgba(255,255,255,.55);border-radius:15px;padding:12px;align-items:start;min-width:0}
.dk-lpv b{display:block;font-size:14px;line-height:1.35;overflow-wrap:anywhere;margin:2px 0}
.dk-cal{display:grid;grid-template-columns:54px repeat(var(--n),minmax(0,1fr));gap:0;font-size:12px}
.dk-cal>.h{padding:6px 4px 9px;text-align:center;font-weight:700;font-size:13px;border-bottom:1px solid rgba(39,37,31,.12)}.dk-cal>.h.on{color:var(--ocean)}
.dk-cal>.t{position:relative}.dk-cal>.t span{position:absolute;inset-inline-end:8px;transform:translateY(-50%);color:var(--mu);font-size:12px}
.dk-cal>.d{position:relative;border-inline-start:1px solid rgba(39,37,31,.09);background:repeating-linear-gradient(to bottom,rgba(39,37,31,.09) 0 1px,transparent 1px var(--hh))}
.dk-cal>.d.on{background-color:rgba(0,81,114,.05)}
.v2g .dk-ev{all:unset;box-sizing:border-box;cursor:pointer;position:absolute;overflow:hidden;border-radius:9px;padding:4px 7px;font-size:12px;line-height:1.3;background:#dcebf0;color:#063b52;border-inline-start:3px solid var(--ocean)}
.v2g .dk-ev:hover{z-index:3;box-shadow:0 8px 20px -8px rgba(39,37,31,.5)}.v2g .dk-ev:focus-visible{outline:2px solid var(--ocean)}
.v2g .dk-ev.at{background:#f6e3d6;color:#6e3511;border-color:var(--sun)}.v2g .dk-ev.ok{background:#e8e7da;color:#3a3713;border-color:var(--moss)}.v2g .dk-ev.cr{background:#f5dcd8;color:#6e1f18;border-color:var(--crit)}
.dk-ev b{display:block;font-weight:700;overflow-wrap:anywhere}
.dk-ev.free{background:transparent!important;border:1px dashed rgba(39,37,31,.25)!important;color:var(--mu)!important}
.dk-heat{flex:1;display:grid;gap:7px;grid-template-columns:minmax(110px,1.3fr) repeat(var(--n),minmax(0,1fr));align-items:stretch;font-size:14px}
.dk-heat b,.dk-heat>span{display:flex;align-items:center}.dk-heat>.hh{font-size:12px;color:var(--mu);font-weight:600;justify-content:center;text-align:center}
.v2g .dk-heat button{all:unset;box-sizing:border-box;cursor:pointer;border-radius:11px;min-height:44px;display:grid;place-items:center;font-weight:700;background:rgba(39,37,31,.05);color:#55534c}
.v2g .dk-heat button:hover{box-shadow:0 0 0 2px rgba(0,81,114,.4)}.v2g .dk-heat button:focus-visible{outline:2px solid var(--ocean)}
.v2g .dk-heat button.l1{background:rgba(0,81,114,.15);color:#063b52}.v2g .dk-heat button.l2{background:rgba(0,81,114,.32);color:#04293a}.v2g .dk-heat button.l3{background:var(--ocean);color:#fff}
.v2g .dk-heat button.c1{background:rgba(142,42,34,.14);color:var(--crit)}.v2g .dk-heat button.c2{background:var(--crit);color:#fff}
.dk-pt{display:flex;gap:12px;padding:4px 0 14px;border-bottom:1px solid rgba(39,37,31,.09)}.dk-pt:last-child{border:0;padding-bottom:0}.dk-pt>i{flex:none;width:28px;height:28px;border-radius:50%;background:var(--ocean);color:#fff;font-style:normal;font-weight:700;font-size:13px;display:grid;place-items:center}.dk-pt>div{flex:1;min-width:0}.dk-pt p{margin:3px 0 0;font-size:14px;color:#55534c}
.dk-cal>.all{border-bottom:1px solid rgba(39,37,31,.12);background:none;padding:4px 3px;display:grid;gap:4px;align-content:start}.dk-cal>.t.all{font-size:12px;color:var(--mu)}
.v2g .dk-cal>button.h{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 4px 9px;text-align:center;font-weight:700;font-size:13px;border-bottom:1px solid rgba(39,37,31,.12)}.v2g .dk-cal>button.h.on{color:var(--ocean);border-color:var(--ocean)}.v2g .dk-cal>button.h:focus-visible{outline:2px solid var(--ocean)}
.dk-ev b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dk-ev.wait{border-inline-start-style:dashed;opacity:.86}
.v2g .dk-more{all:unset;cursor:pointer;font-size:12px;font-weight:700;color:var(--ocean);padding:2px 5px}.v2g .dk-more:focus-visible{outline:2px solid var(--ocean)}
.dk-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-inline-end:6px;background:#8b887d}.dk-dot.in{background:var(--ocean)}.dk-dot.at{background:var(--sun)}.dk-dot.ok{background:var(--moss)}.dk-dot.cr{background:var(--crit)}
.dk-month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.dk-month>b{font-size:12px;color:var(--mu);text-align:center}.dk-month>div{min-height:92px;border-radius:12px;padding:5px;background:rgba(255,255,255,.55);display:grid;gap:3px;align-content:start}.dk-month>.off{opacity:.55}.dk-month>.on{outline:2px solid var(--ocean)}
.v2g .dk-month .n{all:unset;cursor:pointer;font-size:12px;font-weight:700;padding:1px 5px;width:max-content}.dk-ev.s{display:flex;gap:6px;align-items:center;white-space:nowrap}.dk-ev.s b{flex:0 0 auto;max-width:100%}.dk-ev.s>:not(b){flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis}.dk-month .dk-ev{position:static;padding:2px 6px;white-space:nowrap;text-overflow:ellipsis}
.dk-pass{display:flex;align-items:center;gap:14px;justify-content:space-between;padding:18px;border-radius:18px;color:#fff;background:linear-gradient(135deg,#005172,#063b52)}.dk-pass b{display:block;font-size:19px;margin:3px 0}.dk-pass span,.dk-pass small{display:block;font-size:13px;color:#dcebf0}.dk-pass img{width:104px;height:104px;border-radius:10px;background:#fff;padding:5px;flex:none}
.dk-fold{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.v2g .dk-fo{display:flex;align-items:center;gap:10px;padding:13px;cursor:pointer;text-align:start;font:inherit;color:inherit;min-width:0;border:1px solid rgba(255,255,255,.8)}.dk-fo>span{flex:1;min-width:0}.dk-fo b,.dk-fo small{display:block}.dk-fo b{font-size:14px}.dk-fo small{font-size:12px;color:var(--mu)}.dk-fo em{font-style:normal}.v2g .dk-fo.on{outline:2px solid var(--ocean);outline-offset:-2px}.v2g .dk-fo:focus-visible{outline:2px solid var(--sun)}
.dk-year{display:grid;grid-template-columns:150px repeat(var(--n),minmax(28px,1fr));gap:9px 0;align-items:center;overflow-x:auto}.dk-year>small{font-size:12px;color:var(--mu);border-inline-start:1px solid rgba(39,37,31,.1);padding-inline-start:4px}.dk-year .r{grid-column:1/-1;display:grid;grid-template-columns:150px 1fr;align-items:center}
.v2g .dk-year .r>button{all:unset;cursor:pointer;font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-inline-end:10px}.v2g .dk-year .r>button[aria-pressed=true]{color:var(--ocean)}.v2g .dk-year .r>button:focus-visible{outline:2px solid var(--ocean)}
.dk-year .r>div{height:30px;border-radius:9px;background:rgba(39,37,31,.05)}.dk-year .r i{position:relative;display:block;height:100%;border-radius:9px;background:var(--moss);font-style:normal}.dk-year .r i.at{background:var(--sun)}.dk-year .r i.cr{background:var(--crit)}.dk-year .r i.in{background:var(--ocean)}.dk-year .r em{position:absolute;inset-inline-start:10px;top:6px;font-style:normal;font-size:12px;font-weight:700;color:#fff;white-space:nowrap;text-shadow:0 0 5px rgba(0,0,0,.6)}
.dk-find{display:flex;align-items:center;gap:12px;padding:0 18px;height:56px;border-radius:17px;background:rgba(255,255,255,.82);border:1px solid rgba(0,81,114,.22)}.dk-find:focus-within{outline:2px solid var(--ocean)}.v2g .dk-find input{all:unset;flex:1;min-width:0;font-size:17px;color:var(--ink)}
.dk-mon{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}.dk-mon>div{display:grid;gap:3px;text-align:center}.dk-mon span{display:flex;gap:2px;align-items:end;justify-content:center;height:110px;border-bottom:1px solid rgba(39,37,31,.16)}.dk-mon i{width:11px;min-height:2px;border-radius:4px 4px 0 0;background:var(--ocean)}.dk-mon i.b{background:var(--sun)}.dk-mon small{font-size:12px;color:var(--mu)}.dk-mon .n{font-weight:700;color:var(--ink)}
.dk-stack{display:grid;gap:13px}.dk-stack>div{display:grid;grid-template-columns:minmax(100px,170px) 1fr auto auto;gap:12px;align-items:center}.dk-stack>div>span:first-child{font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dk-stack>div>i{display:flex;gap:2px;height:16px;border-radius:8px;overflow:hidden;background:#dedbd0}.dk-stack .a{background:var(--ocean)}.dk-stack .b{background:var(--sun)}.dk-stack b{font-size:13px;white-space:nowrap}
.dk-wait{display:grid;gap:10px;flex:1}.dk-wait>small{align-self:center}.v2g .dk-wait>button{align-content:center}.v2g .dk-wait>button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:5px;justify-items:start;padding:12px 14px;border-radius:14px;border:1px solid rgba(39,37,31,.13);background:rgba(255,255,255,.6);width:100%}.v2g .dk-wait>button[aria-pressed=true]{border-color:var(--ocean);background:rgba(0,81,114,.08);box-shadow:inset 4px 0 0 var(--ocean)}[dir=rtl] .dk-wait>button[aria-pressed=true]{box-shadow:inset -4px 0 0 var(--ocean)}.v2g .dk-wait>button:hover{border-color:var(--ocean)}.v2g .dk-wait>button:focus-visible{outline:2px solid var(--ocean)}.dk-wait span{display:flex;justify-content:space-between;gap:10px;width:100%}.dk-wait b{font-size:14px;min-width:0;overflow-wrap:anywhere}.dk-wait small{font-size:12px;color:var(--mu);white-space:nowrap}.dk-wait small.cr{color:var(--crit);font-weight:700}.dk-wait .pill{font-style:normal}
.dk-brief{background:linear-gradient(100deg,rgba(0,81,114,.13),rgba(255,255,255,.72) 65%)!important}.dk-brief ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 20px}.dk-tap b,.dk-tap small{display:block}.dk-brief li{display:flex;gap:11px;align-items:flex-start}
.dk-now{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:13px;flex:1}.dk-now article{display:flex;flex-direction:column;gap:7px;padding:15px;border-radius:16px;background:rgba(255,255,255,.72);border:1px solid rgba(39,37,31,.12);border-top:4px solid var(--ocean)}.dk-now article.at{border-top-color:var(--sun)}.dk-now article.cr{border-top-color:var(--crit)}.dk-now header{display:flex;align-items:center;gap:9px}.dk-now b{font-size:15px;overflow-wrap:anywhere}.dk-now small{font-size:12.5px;color:var(--mu)}.dk-now footer{display:flex;gap:8px;margin-top:auto;padding-top:5px}
.v2g .dk-quick{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:5px;justify-items:start;padding:15px;border-radius:16px;background:rgba(255,255,255,.66);border:1px solid rgba(39,37,31,.12)}.v2g .dk-quick:hover{border-color:var(--ocean)}.v2g .dk-quick:focus-visible{outline:2px solid var(--ocean)}.dk-quick small{font-size:12px;color:var(--mu)}
.dk-hours{display:grid;gap:9px}.dk-hours>div{display:grid;grid-template-columns:48px 1fr;gap:10px;align-items:start}.dk-hours time{font-size:13px;color:var(--mu);padding-top:9px}.v2g .dk-hours button,.dk-hours span{all:unset;box-sizing:border-box;display:block;padding:9px 13px;border-radius:12px;background:rgba(0,81,114,.09);border-inline-start:4px solid var(--ocean);min-width:0}.v2g .dk-hours button{cursor:pointer}.v2g .dk-hours button:focus-visible{outline:2px solid var(--ocean)}.v2g .dk-hours .ok button{background:rgba(75,71,26,.1);border-color:var(--moss)}.dk-hours .f span{background:none;border:1px dashed rgba(39,37,31,.3)}.dk-hours b,.dk-hours small{display:block}.dk-hours b{font-size:14px}.dk-hours small{font-size:12px;color:var(--mu)}
@media(max-width:900px){.dk-now{grid-template-columns:1fr}}
.dk-day{display:grid;gap:9px;overflow-x:auto}.dk-day>div{display:grid;grid-template-columns:128px minmax(420px,1fr);gap:10px;align-items:center}
.dk-day>div>span b{display:block;font-size:14px}.dk-day>div>span small{color:var(--mu);font-size:12px}
.dk-day>div>div{position:relative;display:grid;grid-template-columns:repeat(7,1fr);min-height:42px;border-radius:11px;background:rgba(39,37,31,.04);overflow:hidden}
.dk-day>.h>div{min-height:0;background:none}.dk-day>.h small{font-size:12px;color:var(--mu)}
.v2g .dk-day button{all:unset;cursor:pointer;border-inline-end:1px solid rgba(39,37,31,.08)}.v2g .dk-day button:last-of-type{border:0}.v2g .dk-day button:hover{background:rgba(0,81,114,.12)}.v2g .dk-day button:focus-visible{outline:2px solid var(--ocean);outline-offset:-2px}.v2g .dk-day button:disabled{cursor:default;background:none}
.dk-b.sp>.dk-day{flex:1;align-content:space-evenly}.dk-day em{position:absolute;inset-block:3px;display:block;align-content:center;unicode-bidi:plaintext;padding:0 9px;border-radius:9px;background:var(--ocean);color:#fff;font-style:normal;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dk-day em.at{background:var(--sun)}.dk-day em.ok{background:var(--moss)}
@media(prefers-reduced-motion:reduce){.v2g *{transition:none!important}}
`;
