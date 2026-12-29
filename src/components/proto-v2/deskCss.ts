/*
 * The desk layout (Administration, Dec 2026): a page with its own tab bar and panels in a filled grid.
 * Cards, KPI cards and buttons are those of the other ERP pages: white cards, orange for what is
 * chosen, no blue surfaces (owner, 29 Dec 2026). Everything is under `.v2g`, so the pages of the
 * other departments do not change.
 */
export const deskCss = `
/* Only the head and the tab bar: the page itself follows below, so this part must not fill the screen. */
.app:has(.dk-only){min-height:0}.app:has(.dk-only) main{min-height:0;padding-bottom:0}
.v2g{position:relative;isolation:isolate;display:flex;flex-direction:column;gap:16px;--soft:#F7F5F0;--mu:#55534c}
.v2g>*{margin:0!important;min-width:0}
.v2g small{font-size:12px;color:var(--mu)}
.v2g .pn{margin:0!important}
.dk-h{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
.dk-h>i{width:52px;height:52px;border-radius:16px;background:#fff;color:var(--ocean);display:grid;place-items:center;flex:none;box-shadow:0 1px 3px rgba(39,37,31,.12)}
.dk-h h1{margin:0;font-size:27px;line-height:1.2}
.dk-h p{margin:3px 0 0;font-size:14px;color:var(--mu)}
.dk-h>div:first-of-type{flex:1 1 260px;min-width:0}
.dk-hb{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dk-bar{display:flex;gap:4px;padding:0 10px!important;border-radius:16px!important;overflow-x:auto;scrollbar-width:thin}
.dk-bar a{display:flex;align-items:center;gap:8px;padding:15px 12px 12px;border-bottom:3px solid transparent;font-size:14px;font-weight:600;color:#45433c;white-space:nowrap;text-decoration:none;transition:background .18s,color .18s}
.dk-bar a:hover{color:var(--sun-dk)}
.dk-bar a:focus-visible,.v2g .dk-c:focus-visible,.v2g .dk-tap:focus-visible{outline:2px solid var(--ocean);outline-offset:-2px}
.dk-bar b{font-size:12px;font-weight:700;background:rgba(39,37,31,.07);border-radius:99px;padding:2px 8px}
.dk-bar a[aria-current]{color:var(--sun-dk);border-bottom-color:var(--sun)}
.dk-bar a[aria-current] b{background:rgba(168,86,34,.13)}
.v2g .row.k6row{margin:0!important}.v2g .k6.on{outline-color:var(--sun)}.v2g .pill.in,.v2g .li,.v2g .avs{background:#F1EFE9;color:var(--cave)}.v2g .li.ok{background:rgba(75,71,26,.12);color:var(--moss)}.v2g .li.at{background:rgba(168,86,34,.12);color:var(--sun)}.v2g .li.cr{background:rgba(142,42,34,.1);color:var(--crit)}.v2g .seg2 button.on{color:var(--sun-dk)}
.v2g .pg2 b,.v2g .btn .cnt,.v2g .stp.ok i,.v2g .cday.today>span,.v2g .wfs li.cur i,.v2g .pl.on,.v2g .rd.on{background:var(--sun);box-shadow:none}
.v2g .seg .btn.on{background:var(--sun);box-shadow:none}.v2g .pgb i,.v2g .hbar i,.v2g .hist li i,.v2g .lgd i{background:var(--moss)}
.v2g input[type=checkbox],.v2g input[type=radio]{accent-color:var(--sun)}.v2g .pg2 b{width:auto;padding-inline:8px}.v2g .rq-rt,.v2g .rq-bar,.v2g .wfs,.v2g .up{--ocean:var(--sun)}.v2g .wfs li.cur,.v2g .mdl u{color:var(--sun-dk)}.v2g .dk-c u{color:var(--sun-dk)}
.dk-ic{width:34px;height:34px;border-radius:11px;display:grid;place-items:center;flex:none;font-size:12px;font-weight:700;font-style:normal;background:rgba(75,71,26,.12);color:var(--moss)}
.dk-ic.at{background:rgba(168,86,34,.14);color:#8a4216}.dk-ic.cr{background:rgba(142,42,34,.12);color:var(--crit)}.dk-ic.in{background:#F1EFE9;color:var(--cave)}.dk-ic.nu{background:rgba(39,37,31,.07);color:#55534c}
.dk-ring{--s:44px;--w:6px;width:var(--s);height:var(--s);border-radius:50%;flex:none;display:grid;place-items:center;position:relative;font-weight:700;background:conic-gradient(var(--c,var(--moss)) calc(var(--p)*1%),rgba(39,37,31,.1) 0);-webkit-mask:none}
.dk-ring::before{content:"";position:absolute;inset:var(--w);border-radius:50%;background:#fff}
.dk-ring b{position:relative;font-size:17px}
.dk-ring.b{--s:88px;--w:10px}
.dk-st{display:flex;align-items:stretch;gap:0;flex-wrap:wrap;border-radius:20px;background:#fff;border:1px solid #E6E2D6;padding:13px 16px;box-shadow:0 1px 2px rgba(60,54,37,.05)}
.dk-st>div{flex:1 1 150px;display:flex;gap:10px;align-items:center;padding:3px 13px;border-inline-start:1px solid rgba(39,37,31,.1);min-width:0}
.dk-st>div:first-child{border:0;padding-inline-start:0}
.dk-st svg{flex:none;color:var(--sun)}.dk-st b{display:block;font-size:14px;line-height:1.3}
.v2g .dk-st small{display:block}
.dk-st>div:first-child>span{width:38px;height:38px;border-radius:12px;background:rgba(168,86,34,.12);display:grid;place-items:center;flex:none}
.dk-st a{align-self:center;color:var(--ink);text-decoration:none;border:1px solid rgba(39,37,31,.18);border-radius:99px;padding:8px 15px;font-size:13px;font-weight:600}
.dk-st a:hover{background:var(--soft)}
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
.dk-tap:hover b{color:var(--sun);text-decoration:underline}
.dk-r{display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.dk-r .sp{flex:1}
.dk-e{flex:1;display:grid;grid-template-columns:auto 1fr;gap:12px;align-items:center;align-content:center;border:1.5px dashed rgba(90,87,80,.3);border-radius:14px;padding:16px;background:#FCFBF8}
.dk-e b{display:block;font-size:14px}.dk-e small{display:block;line-height:1.45}
.dk-e .btn{margin-top:9px}
.dk-ch{all:unset;box-sizing:border-box;cursor:pointer;border:1px solid rgba(39,37,31,.18);border-radius:99px;padding:8px 13px;font-size:13px;font-weight:600;background:#fff;transition:background .15s}
.dk-ch:hover{background:var(--soft)}.dk-ch.on{background:var(--sun);color:#fff;border-color:var(--sun)}
.dk-ch:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.dk-ch:disabled{opacity:.5;cursor:not-allowed}
.dk-t{border-radius:13px;background:var(--soft);border-inline-start:4px solid var(--moss);padding:11px 13px;display:flex;gap:10px;align-items:center;min-width:0}
.dk-t.at{border-color:var(--sun)}.dk-t.cr{border-color:var(--crit)}.dk-t.in{border-color:var(--cave)}.dk-t.nu{border-color:#b9b5a6}
.dk-t>div{flex:1;min-width:0}.dk-t b{display:block;font-size:14px;line-height:1.35;overflow-wrap:anywhere}.dk-t small{display:block}
.dk-2{display:grid;grid-template-columns:1fr 1fr;gap:10px}.dk-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.dk-3>*,.dk-2>*{min-width:0}.dk-3:has(>.dk-quick){flex:1}.v2g .dk-3>.dk-quick{align-content:center}
.dk-stp{list-style:none;margin:2px 0 4px;padding:0;display:flex}
.dk-stp li{flex:1;text-align:center;position:relative;padding:0 4px;min-width:0}
.dk-stp li:not(:last-child)::after{content:"";position:absolute;top:14px;inset-inline-start:calc(50% + 19px);width:calc(100% - 38px);height:2px;background:#d6d1c2}
.dk-stp li.d:not(:last-child)::after{background:var(--moss)}
.dk-stp i{width:30px;height:30px;border-radius:50%;background:#e9e6dc;color:#55534c;display:grid;place-items:center;margin:0 auto 6px;font-style:normal;font-weight:700;font-size:13px}
.dk-stp .d i{background:var(--moss);color:#fff}.dk-stp .c i{background:var(--sun);color:#fff;box-shadow:0 0 0 4px rgba(168,86,34,.16)}
.dk-stp b{display:block;font-size:13px;line-height:1.3}.dk-stp small{display:block}
.dk-bd{display:grid;gap:11px;grid-template-columns:repeat(var(--n),minmax(0,1fr))}
.dk-bc{background:var(--soft);border-radius:14px;padding:11px;border-top:4px solid #b9b5a6;min-width:0;display:flex;flex-direction:column;gap:9px}
.dk-bc.at{border-color:var(--sun)}.dk-bc.in{border-color:var(--cave)}.dk-bc.ok{border-color:var(--moss)}.dk-bc.cr{border-color:var(--crit)}
.dk-bc h4{margin:0;display:flex;justify-content:space-between;font-size:14px}
.dk-bc>small{text-align:center;padding:12px 4px;margin:auto 0}
.v2g .dk-bk{all:unset;box-sizing:border-box;cursor:pointer;display:block;background:#fff;border-radius:12px;padding:11px;box-shadow:0 1px 3px rgba(39,37,31,.12);min-width:0}
.v2g .dk-bk:hover{box-shadow:0 8px 18px -10px rgba(39,37,31,.5)}
.v2g .dk-bk:focus-visible{outline:2px solid var(--ocean);outline-offset:1px}
.dk-bk b{display:block;font-size:14px;line-height:1.35;margin:2px 0 3px;overflow-wrap:anywhere}
.dk-bk>span{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:8px}
.dk-pb{height:8px;border-radius:9px;background:rgba(39,37,31,.1);overflow:hidden;display:block}
.dk-pb i{display:block;height:100%;border-radius:9px;background:var(--moss)}.dk-pb.at i{background:var(--sun)}.dk-pb.cr i{background:var(--crit)}.dk-pb.in i{background:var(--cave)}
.dk-hb1{display:grid;grid-template-columns:minmax(80px,30%) 1fr auto;gap:12px;align-items:center;font-size:14px}
.dk-b>.dk-hb1{flex:1 1 auto;max-height:76px}.dk-hb1 b{font-size:13px;white-space:nowrap}
.dk-av{width:30px;height:30px;border-radius:50%;background:rgba(90,87,80,.12);color:var(--cave);font-weight:700;font-size:12px;display:inline-grid;place-items:center;flex:none}
.dk-code{display:flex;gap:14px;align-items:center;border:1.5px solid rgba(90,87,80,.22);background:#fff;border-radius:14px;padding:13px;min-width:0}
.dk-code>div{flex:1;min-width:0}.dk-code b{display:block;font-size:14px;margin:2px 0 7px;overflow-wrap:anywhere}
.dk-code svg.bar{width:100%;height:36px;display:block;margin-bottom:5px}.dk-code img{width:76px;height:76px;flex:none;border-radius:6px;background:#fff}
.dk-pap{position:relative;width:100%;aspect-ratio:210/297;background:#fff center/100% 100% no-repeat;border-radius:6px;box-shadow:0 1px 3px rgba(39,37,31,.2),0 22px 44px -26px rgba(39,37,31,.6);container-type:inline-size;overflow:hidden;color:#222}
.dk-pw{padding:18px;border-radius:14px;background:rgba(39,37,31,.06)}
.dk-pw.m{padding:10px 10px 0;overflow:hidden;max-height:300px}
.v2g .dk-in{width:100%;box-sizing:border-box;border:1px solid rgba(39,37,31,.2);border-radius:11px;padding:10px 12px;font:inherit;font-size:14px;background:#fff;color:var(--ink);min-height:42px}
.v2g .dk-in:focus{outline:none;border-color:var(--ocean);box-shadow:0 0 0 3px rgba(0,81,114,.16)}
.dk-f{display:flex;flex-direction:column;gap:5px;font-size:13px;font-weight:700}.dk-f.grow{flex:1}.dk-f.grow textarea{flex:1}
.dk-f .dk-in{font-weight:400}
.dk-sw{all:unset;cursor:pointer;width:38px;height:22px;border-radius:99px;background:#8b8778;position:relative;flex:none;transition:background .15s}
.dk-sw::after{content:"";position:absolute;width:16px;height:16px;top:3px;inset-inline-start:3px;border-radius:50%;background:#fff;transition:inset-inline-start .15s}
.dk-sw[aria-checked=true]{background:var(--moss)}.dk-sw[aria-checked=true]::after{inset-inline-start:19px}
.dk-sw:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}.dk-sw:disabled{opacity:.55;cursor:not-allowed}
.dk-tip{border-radius:14px;background:rgba(168,86,34,.1);padding:13px 15px;font-size:13.5px;line-height:1.5}
.dk-tip b{display:flex;gap:7px;align-items:center;color:#7a3b13;font-size:14px;margin-bottom:4px}
.dk-tip.cr{background:rgba(142,42,34,.1)}.dk-tip.in{background:rgba(90,87,80,.09)}.dk-tip.in b{color:var(--cave)}
.dk-kv2{margin:0;display:grid;gap:9px;font-size:13.5px}.dk-kv2 div{display:flex;justify-content:space-between;gap:12px}.dk-kv2 dt{color:var(--mu)}.dk-kv2 dd{margin:0;font-weight:600;text-align:end;overflow-wrap:anywhere;min-width:0}
.dk-tl{list-style:none;margin:0;padding:0}.dk-tl li{position:relative;padding:0 0 14px;padding-inline-start:24px}
.dk-tl li::before{content:"";position:absolute;inset-inline-start:4px;top:5px;width:10px;height:10px;border-radius:50%;background:var(--moss)}
.dk-tl li.w::before{background:#fff;border:2px solid #8b8778;box-sizing:border-box}
.dk-tl li:not(:last-child)::after{content:"";position:absolute;inset-inline-start:8.5px;top:18px;bottom:-3px;width:1.5px;background:#d6d1c2}
.dk-tl b{display:block;font-size:14px;font-weight:600}.dk-tl small{display:block}
.dk-tb{width:100%;border-collapse:collapse;font-size:13.5px}.dk-tb th{font-size:12px;text-align:start;color:var(--mu);padding:6px 6px;font-weight:600}.dk-tb td{padding:9px 6px;border-top:1px solid rgba(39,37,31,.09)}
.dk-tb .n{text-align:end}
.dk-seg{display:inline-flex;gap:2px;background:rgba(39,37,31,.07);border-radius:11px;padding:3px}
.dk-seg button{all:unset;cursor:pointer;padding:6px 12px;border-radius:9px;font-size:13px;font-weight:600;color:#55534c}.dk-seg button.on{background:#fff;color:var(--sun);box-shadow:0 1px 3px rgba(0,0,0,.12)}
.dk-seg button:focus-visible{outline:2px solid var(--ocean)}
.v2g .tabs2{flex-wrap:wrap}
@media(max-width:1180px){.s3,.s4{grid-column:span 6}.s5,.s6,.s7,.s8,.s9{grid-column:1/-1}
/* A small card without a neighbour fills its row, so no half row stays empty. */
.dk-g>:is(.s3,.s4):not(:has(+:is(.s3,.s4))):not(:is(.s3,.s4)+*),.dk-g>:is(.s3,.s4)+:is(.s3,.s4)+:is(.s3,.s4):not(:has(+:is(.s3,.s4))):not(:is(.s3,.s4)+:is(.s3,.s4)+:is(.s3,.s4)+*){grid-column:1/-1}
.dk-bd{grid-template-columns:repeat(var(--n),minmax(176px,1fr));overflow-x:auto;padding-bottom:4px}}
@media(max-width:760px){.dk-g>*{grid-column:1/-1!important}.dk-2,.dk-3,.dk-bd{grid-template-columns:minmax(0,1fr)}.dk-h h1{font-size:22px}.dk-stp{flex-direction:column;gap:8px}.dk-stp li{text-align:start;display:grid;grid-template-columns:30px 1fr;column-gap:10px}.dk-stp li::after{display:none}.dk-stp i{margin:0;grid-row:span 2}}
@media(max-width:760px){.dk-write{grid-template-columns:minmax(0,1fr)!important}}
.dk-sheet{position:relative;overflow:hidden;border-radius:6px;background:#fff;box-shadow:0 1px 3px rgba(39,37,31,.2),0 22px 44px -26px rgba(39,37,31,.6)}
.dk-sheet .lp+.lp{margin-top:14px}
.dk-ask{width:min(520px,calc(100vw - 32px));margin:auto;background:#fff;border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:13px;overflow:auto}
.dk-ask h3{margin:0;font-size:18px}.dk-ask p{margin:0;font-size:14px;color:var(--mu)}.dk-ask .dk-bad{color:var(--crit)}
.dk-ask .dk-in{width:100%;box-sizing:border-box;border:1px solid rgba(39,37,31,.2);border-radius:11px;padding:10px 12px;font:inherit;font-size:14px;min-height:42px;background:#fff}
.dk-say{position:fixed;z-index:90;bottom:26px;left:50%;transform:translateX(-50%);display:flex;gap:9px;align-items:center;background:var(--ink);color:#fff;border-radius:14px;padding:12px 18px;font-size:14px;font-weight:600;box-shadow:0 18px 40px -16px rgba(0,0,0,.6);max-width:min(560px,90vw)}
.dk-say.cr{background:var(--crit)}
.v2g .dk-start{all:unset;box-sizing:border-box;cursor:pointer;display:flex;gap:10px;align-items:center;width:100%;padding:10px 11px;border-radius:13px;border:1px solid rgba(39,37,31,.12);background:#fff;font-size:14px;font-weight:600}
.v2g .dk-start:hover{background:#fff}.v2g .dk-start.on{border-color:var(--sun);background:rgba(168,86,34,.09)}.v2g .dk-start:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.dk-start small{display:block;font-weight:400}
.dk-write{display:grid;grid-template-columns:230px minmax(0,1fr) 300px;gap:16px;align-items:stretch}.dk-write>*{min-width:0}
.dk-write>.dk-col{display:flex;flex-direction:column;gap:16px}.dk-write>.dk-col>:last-child{flex:1}
@media(max-width:1280px){.dk-write{grid-template-columns:minmax(0,1fr) 290px}.dk-write>.dk-col:first-child{grid-column:1/-1;flex-direction:row;order:-1}.dk-write>.dk-col:first-child>*{flex:1}}
.dk-tools{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:9px 12px!important}
.v2g .dk-tl1{all:unset;cursor:pointer;min-width:32px;height:34px;padding:0 9px;box-sizing:border-box;border-radius:9px;display:inline-grid;place-items:center;font-size:14px;font-weight:600}
.v2g .dk-tl1:hover{background:rgba(168,86,34,.1);color:var(--sun)}.v2g .dk-tl1:focus-visible{outline:2px solid var(--ocean)}
.dk-arrow{display:flex;gap:4px;flex:1;align-items:stretch}.dk-arrow>button{all:unset;cursor:pointer;flex:1;box-sizing:border-box;min-width:0;padding:16px 8px 14px 24px;background:rgba(39,37,31,.07);clip-path:polygon(0 0,calc(100% - 14px) 0,100% 50%,calc(100% - 14px) 100%,0 100%,14px 50%)}
[dir=rtl] .dk-arrow>button{clip-path:polygon(100% 0,14px 0,0 50%,14px 100%,100% 100%,calc(100% - 14px) 50%);padding:16px 24px 14px 8px}
.dk-arrow>button:first-child{border-radius:12px}.dk-arrow>.at{background:rgba(168,86,34,.17)}.dk-arrow>.in{background:rgba(90,87,80,.14)}.dk-arrow>.ok{background:rgba(75,71,26,.17)}.dk-arrow>.cr{background:rgba(142,42,34,.14)}
.dk-arrow b{display:block;font-size:23px;line-height:1.1}.dk-arrow span{display:block;font-size:13px;font-weight:600;overflow-wrap:anywhere}.dk-arrow>button:focus-visible{outline:2px solid var(--ocean);outline-offset:-3px}
.v2g .dk-lpv{display:grid;grid-template-columns:120px minmax(0,1fr);gap:14px;border:1px solid rgba(39,37,31,.1);background:#fff;border-radius:15px;padding:12px;align-items:start;min-width:0}
.dk-lpv b{display:block;font-size:14px;line-height:1.35;overflow-wrap:anywhere;margin:2px 0}
.dk-cal{display:grid;grid-template-columns:54px repeat(var(--n),minmax(0,1fr));gap:0;font-size:12px}
.dk-cal>.h{padding:6px 4px 9px;text-align:center;font-weight:700;font-size:13px;border-bottom:1px solid rgba(39,37,31,.12)}.dk-cal>.h.on{color:var(--sun)}
.dk-cal>.t{position:relative}.dk-cal>.t span{position:absolute;inset-inline-end:8px;transform:translateY(-50%);color:var(--mu);font-size:12px}
.dk-cal>.d{position:relative;border-inline-start:1px solid rgba(39,37,31,.09);background:repeating-linear-gradient(to bottom,rgba(39,37,31,.09) 0 1px,transparent 1px var(--hh))}
.dk-cal>.d.on{background-color:rgba(168,86,34,.05)}
.v2g .dk-ev{all:unset;box-sizing:border-box;cursor:pointer;position:absolute;overflow:hidden;border-radius:9px;padding:4px 7px;font-size:12px;line-height:1.3;background:#F1EFE9;color:var(--ink);border-inline-start:3px solid var(--cave)}
.v2g .dk-ev:hover{z-index:3;box-shadow:0 8px 20px -8px rgba(39,37,31,.5)}.v2g .dk-ev:focus-visible{outline:2px solid var(--ocean)}
.v2g .dk-ev.at{background:#f6e3d6;color:#6e3511;border-color:var(--sun)}.v2g .dk-ev.ok{background:#e8e7da;color:#3a3713;border-color:var(--moss)}.v2g .dk-ev.cr{background:#f5dcd8;color:#6e1f18;border-color:var(--crit)}
.dk-ev b{display:block;font-weight:700;overflow-wrap:anywhere}
.dk-ev.free{background:transparent!important;border:1px dashed rgba(39,37,31,.25)!important;color:var(--mu)!important}
.dk-heat{flex:1;display:grid;gap:7px;grid-template-columns:minmax(110px,1.3fr) repeat(var(--n),minmax(0,1fr));align-items:stretch;font-size:14px}
.dk-heat b,.dk-heat>span{display:flex;align-items:center}.dk-heat>.hh{font-size:12px;color:var(--mu);font-weight:600;justify-content:center;text-align:center}
.v2g .dk-heat button{all:unset;box-sizing:border-box;cursor:pointer;border-radius:11px;min-height:44px;display:grid;place-items:center;font-weight:700;background:rgba(39,37,31,.05);color:#55534c}
.v2g .dk-heat button:hover{box-shadow:0 0 0 2px rgba(75,71,26,.4)}.v2g .dk-heat button:focus-visible{outline:2px solid var(--ocean)}
.v2g .dk-heat button.l1{background:rgba(75,71,26,.15);color:#3a3713}.v2g .dk-heat button.l2{background:rgba(75,71,26,.32);color:#27251F}.v2g .dk-heat button.l3{background:var(--moss);color:#fff}
.v2g .dk-heat button.c1{background:rgba(142,42,34,.14);color:var(--crit)}.v2g .dk-heat button.c2{background:var(--crit);color:#fff}
.dk-pt{display:flex;gap:12px;padding:4px 0 14px;border-bottom:1px solid rgba(39,37,31,.09)}.dk-pt:last-child{border:0;padding-bottom:0}.dk-pt>i{flex:none;width:28px;height:28px;border-radius:50%;background:var(--sun);color:#fff;font-style:normal;font-weight:700;font-size:13px;display:grid;place-items:center}.dk-pt>div{flex:1;min-width:0}.dk-pt p{margin:3px 0 0;font-size:14px;color:#55534c}
.dk-cal>.all{border-bottom:1px solid rgba(39,37,31,.12);background:none;padding:4px 3px;display:grid;gap:4px;align-content:start}.dk-cal>.t.all{font-size:12px;color:var(--mu)}
.v2g .dk-cal>button.h{all:unset;box-sizing:border-box;cursor:pointer;padding:6px 4px 9px;text-align:center;font-weight:700;font-size:13px;border-bottom:1px solid rgba(39,37,31,.12)}.v2g .dk-cal>button.h.on{color:var(--sun);border-color:var(--sun)}.v2g .dk-cal>button.h:focus-visible{outline:2px solid var(--ocean)}
.dk-ev b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.dk-ev.wait{border-inline-start-style:dashed;opacity:.86}
.v2g .dk-more{all:unset;cursor:pointer;font-size:12px;font-weight:700;color:var(--sun);padding:2px 5px}.v2g .dk-more:focus-visible{outline:2px solid var(--ocean)}
.dk-dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-inline-end:6px;background:#8b887d}.dk-dot.in{background:var(--cave)}.dk-dot.at{background:var(--sun)}.dk-dot.ok{background:var(--moss)}.dk-dot.cr{background:var(--crit)}
.dk-month{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.dk-month>b{font-size:12px;color:var(--mu);text-align:center}.dk-month>div{min-height:92px;border-radius:12px;padding:5px;background:var(--soft);display:grid;gap:3px;align-content:start}.dk-month>.off{opacity:.55}.dk-month>.on{outline:2px solid var(--sun)}
.v2g .dk-month .n{all:unset;cursor:pointer;font-size:12px;font-weight:700;padding:1px 5px;width:max-content}.dk-ev.s{display:flex;gap:6px;align-items:center;white-space:nowrap}.dk-ev.s b{flex:0 0 auto;max-width:100%}.dk-ev.s>:not(b){flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis}.dk-month .dk-ev{position:static;padding:2px 6px;white-space:nowrap;text-overflow:ellipsis}
.dk-pass{display:flex;align-items:center;gap:14px;justify-content:space-between;padding:18px;border-radius:18px;border:1px solid #E6E2D6;background:var(--soft)}.dk-pass b{display:block;font-size:19px;margin:3px 0}.dk-pass span,.dk-pass small{display:block;font-size:13px;color:var(--mu)}.dk-pass img{width:104px;height:104px;border-radius:10px;background:#fff;padding:5px;flex:none}
.dk-fold{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.v2g .dk-fo{display:flex;align-items:center;gap:10px;padding:13px;cursor:pointer;text-align:start;font:inherit;color:inherit;min-width:0;border:1px solid #E6E2D6}.dk-fo>span{flex:1;min-width:0}.dk-fo b,.dk-fo small{display:block}.dk-fo b{font-size:14px}.dk-fo small{font-size:12px;color:var(--mu)}.dk-fo em{font-style:normal}.v2g .dk-fo.on{outline:2px solid var(--sun);outline-offset:-2px}.v2g .dk-fo:focus-visible{outline:2px solid var(--sun)}
.dk-year{display:grid;grid-template-columns:150px repeat(var(--n),minmax(28px,1fr));gap:9px 0;align-items:center;overflow-x:auto}.dk-year>small{font-size:12px;color:var(--mu);border-inline-start:1px solid rgba(39,37,31,.1);padding-inline-start:4px}.dk-year .r{grid-column:1/-1;display:grid;grid-template-columns:150px 1fr;align-items:center}
.v2g .dk-year .r>button{all:unset;cursor:pointer;font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-inline-end:10px}.v2g .dk-year .r>button[aria-pressed=true]{color:var(--sun)}.v2g .dk-year .r>button:focus-visible{outline:2px solid var(--ocean)}
.dk-year .r>div{height:30px;border-radius:9px;background:rgba(39,37,31,.05)}.dk-year .r i{position:relative;display:block;height:100%;border-radius:9px;background:var(--moss);font-style:normal}.dk-year .r i.at{background:var(--sun)}.dk-year .r i.cr{background:var(--crit)}.dk-year .r i.in{background:var(--cave)}.dk-year .r em{position:absolute;inset-inline-start:10px;top:6px;font-style:normal;font-size:12px;font-weight:700;color:#fff;white-space:nowrap;text-shadow:0 0 5px rgba(0,0,0,.6)}
.dk-find{display:flex;align-items:center;gap:12px;padding:0 18px;height:56px;border-radius:17px;background:#fff;border:1px solid rgba(90,87,80,.22)}.dk-find:focus-within{outline:2px solid var(--ocean)}.v2g .dk-find input{all:unset;flex:1;min-width:0;font-size:17px;color:var(--ink)}
.dk-mon{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}.dk-mon>div{display:grid;gap:3px;text-align:center}.dk-mon span{display:flex;gap:2px;align-items:end;justify-content:center;height:260px;border-bottom:1px solid rgba(39,37,31,.16)}.dk-mon i{width:min(26px,42%);min-height:2px;border-radius:4px 4px 0 0;background:var(--moss)}.dk-mon i.b{background:var(--sun)}.dk-mon small{font-size:12px;color:var(--mu)}.dk-mon .n{font-weight:700;color:var(--ink)}
.dk-stack{display:grid;gap:12px}.dk-stack>div{display:grid;grid-template-columns:minmax(90px,150px) 1fr 52px;gap:12px;align-items:center}.dk-stack>div>span:first-child{font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dk-stack>div>i{display:flex;gap:2px;height:36px;font-style:normal}.dk-stack>div>i>i{display:grid;place-items:center;min-width:3px;border-radius:8px;overflow:hidden;font-style:normal;font-size:13px;font-weight:700;white-space:nowrap}.dk-stack .a{background:var(--moss);color:#fff}.dk-stack .b{background:var(--sun);color:#fff}.dk-stack .c{background:#dedbd0;color:var(--ink)}.dk-stack .pill{justify-self:end}
.dk-rp{display:grid;grid-template-columns:1fr 1fr;gap:12px;flex:1}.dk-rp>div{border:1px solid #E6E2D6;border-radius:14px;padding:12px 14px}.dk-rp b{display:block;font-size:14px}.dk-rp p{display:flex;gap:6px;justify-content:flex-end;margin:8px 0 0}
.dk-sv{display:inline-flex;align-items:center;border:1px solid rgba(39,37,31,.18);border-radius:99px;background:#fff}.v2g .dk-sv button{all:unset;cursor:pointer;display:inline-flex;gap:6px;align-items:center;font-size:13px;font-weight:600;padding:7px 10px}.v2g .dk-sv button:focus-visible{outline:2px solid var(--ocean);border-radius:99px}
.dk-bk>span{flex-wrap:wrap}.dk-life{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}.dk-life>div{border-radius:14px;padding:14px;background:#F1EFE9}.dk-life .ok{background:#EEEFE0}.dk-life .at{background:#FBEEE5}.dk-life .cr{background:#F9E9E8}.dk-life b{display:block;font-size:22px;line-height:1.3;margin-top:8px}.dk-life span{display:block;font-size:14px;font-weight:600}
@media(max-width:1180px){.dk-life{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:560px){.dk-rp{grid-template-columns:1fr}.dk-life{grid-template-columns:repeat(2,minmax(0,1fr))}}
.dk-wait{display:grid;gap:10px;flex:1}.dk-wait>small{align-self:center}.v2g .dk-wait>button{align-content:center}.v2g .dk-wait>button{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:5px;justify-items:start;padding:12px 14px;border-radius:14px;border:1px solid rgba(39,37,31,.13);background:#fff;width:100%}.v2g .dk-wait>button[aria-pressed=true]{border-color:var(--sun);background:rgba(168,86,34,.08);box-shadow:inset 4px 0 0 var(--sun)}[dir=rtl] .dk-wait>button[aria-pressed=true]{box-shadow:inset -4px 0 0 var(--sun)}.v2g .dk-wait>button:hover{border-color:var(--sun)}.v2g .dk-wait>button:focus-visible{outline:2px solid var(--ocean)}.dk-wait span{display:flex;justify-content:space-between;gap:10px;width:100%}.dk-wait b{font-size:14px;min-width:0;overflow-wrap:anywhere}.dk-wait small{font-size:12px;color:var(--mu);white-space:nowrap}.dk-wait small.cr{color:var(--crit);font-weight:700}.dk-wait .pill{font-style:normal}
.dk-brief ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 20px}.dk-tap b,.dk-tap small{display:block}.dk-brief li{display:flex;gap:11px;align-items:flex-start}
.dk-now{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:13px;flex:1}.dk-now article{display:flex;flex-direction:column;gap:7px;padding:15px;border-radius:16px;background:#fff;border:1px solid rgba(39,37,31,.12);border-top:4px solid var(--moss)}.dk-now article.at{border-top-color:var(--sun)}.dk-now article.cr{border-top-color:var(--crit)}.dk-now header{display:flex;align-items:center;gap:9px}.dk-now b{font-size:15px;overflow-wrap:anywhere}.dk-now small{font-size:12.5px;color:var(--mu)}.dk-now footer{display:flex;gap:8px;margin-top:auto;padding-top:5px}
.v2g .dk-quick{all:unset;box-sizing:border-box;cursor:pointer;display:grid;gap:5px;justify-items:start;padding:15px;border-radius:16px;background:#fff;border:1px solid rgba(39,37,31,.12)}.v2g .dk-quick:hover{border-color:var(--sun)}.v2g .dk-quick:focus-visible{outline:2px solid var(--ocean)}.dk-quick small{font-size:12px;color:var(--mu)}
.dk-hours{display:grid;gap:9px}.dk-hours>div{display:grid;grid-template-columns:48px 1fr;gap:10px;align-items:start}.dk-hours time{font-size:13px;color:var(--mu);padding-top:9px}.v2g .dk-hours button,.dk-hours span{all:unset;box-sizing:border-box;display:block;padding:9px 13px;border-radius:12px;background:rgba(90,87,80,.09);border-inline-start:4px solid var(--cave);min-width:0}.v2g .dk-hours button{cursor:pointer}.v2g .dk-hours button:focus-visible{outline:2px solid var(--ocean)}.v2g .dk-hours .ok button{background:rgba(75,71,26,.1);border-color:var(--moss)}.dk-hours .f span{background:none;border:1px dashed rgba(39,37,31,.3)}.dk-hours b,.dk-hours small{display:block}.dk-hours b{font-size:14px}.dk-hours small{font-size:12px;color:var(--mu)}
@media(max-width:900px){.dk-now{grid-template-columns:1fr}}
.dk-day{display:grid;gap:9px;overflow-x:auto}.dk-day>div{display:grid;grid-template-columns:128px minmax(420px,1fr);gap:10px;align-items:center}
.dk-day>div>span b{display:block;font-size:14px}.dk-day>div>span small{color:var(--mu);font-size:12px}
.dk-day>div>div{position:relative;display:grid;grid-template-columns:repeat(7,1fr);min-height:42px;border-radius:11px;background:rgba(39,37,31,.04);overflow:hidden}
.dk-day>.h>div{min-height:0;background:none}.dk-day>.h small{font-size:12px;color:var(--mu)}
.v2g .dk-day button{all:unset;cursor:pointer;border-inline-end:1px solid rgba(39,37,31,.08)}.v2g .dk-day button:last-of-type{border:0}.v2g .dk-day button:hover{background:rgba(168,86,34,.12)}.v2g .dk-day button:focus-visible{outline:2px solid var(--ocean);outline-offset:-2px}.v2g .dk-day button:disabled{cursor:default;background:none}
.dk-b.sp>.dk-day{flex:1;align-content:space-evenly}.dk-day em{position:absolute;inset-block:3px;display:block;align-content:center;unicode-bidi:plaintext;padding:0 9px;border-radius:9px;background:var(--cave);color:#fff;font-style:normal;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dk-day em.at{background:var(--sun)}.dk-day em.ok{background:var(--moss)}
@media(prefers-reduced-motion:reduce){.v2g *{transition:none!important}}
`;
