/*
 * Assets & Gear, Requests & Check-out and the Assets dashboard (31 Dec 2026): the pieces of the
 * approved design (Assets-10-pages-light.html) that the other ERP pages do not have yet. Copied
 * from the design file as they are, only the rules these pages use. Everything else comes from
 * the shared design sheet and the desk layout.
 */
export const assetsDeskCss = `
.zz-fleet .zz-bd{height:auto;max-height:none;width:auto;min-width:0;display:grid;gap:4px;padding:12px 14px;border-radius:0;background:transparent}
@media (max-width:700px){.dk-b>.ax-gd{min-width:560px}}
.zz-fleet{grid-auto-rows:auto!important;align-items:start}
.zz-fleet article{height:auto!important;max-height:none!important;overflow:visible!important}
.zz-fleet .st{border-radius:14px 14px 0 0}
.ax-gt i{white-space:nowrap;text-overflow:ellipsis}
.zz-tsr{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}
.zz-tsr input{flex:1;min-width:180px;max-width:360px;border:1px solid #E6E2D6;border-radius:12px;padding:9px 12px;font:inherit;font-size:13px;background:#fff}
.zz-tsr small{color:var(--mu);font-size:12px}
.zz-sec{margin:22px 4px 10px;font-size:13px;font-weight:800;letter-spacing:.02em;color:#8f4718;text-transform:uppercase;display:flex;align-items:center;gap:10px}
.zz-sec::after{content:"";flex:1;height:1px;background:#E6D9C8}
.zz-sec:first-child{margin-top:4px}
.zz-tvon{background:#27251F!important;color:#fff!important}
.zz-state{display:grid;justify-items:center;text-align:center;gap:8px;padding:28px 16px;border:1px dashed #E0D8CA;border-radius:14px;background:#FBFAF7}
.zz-state i{width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:var(--soft);color:#8f4718}
.zz-state b{font-size:14px}
.zz-state small{color:var(--mu);font-size:12.5px;max-width:420px}
.zz-state.cr i{background:#f5dcd8;color:#6e1f18}
.zz-err{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:12px;align-items:center;border-radius:14px;padding:12px 14px;background:#fbeeec;border:1px solid #efc9c3;color:#6e1f18;font-size:13px}
.zz-err b{display:block}
.zz-rf{width:100%;border-collapse:collapse;font-size:13px}
.zz-rf th,.zz-rf td{padding:9px 10px;border-bottom:1px solid #EFEBE3;text-align:end}
.zz-rf th:first-child,.zz-rf td:first-child{text-align:start}
.zz-rf th{font-size:11.5px;color:var(--mu)}
.zz-rf tr.t td{font-weight:800;border-top:2px solid #27251F}
.zz-ho{display:grid;grid-template-columns:minmax(0,1fr) 60px minmax(0,1fr);gap:14px;align-items:start}
.zz-ho .ar{align-self:center;height:2px;background:#C87A45}
.zz-ho article{border:1px solid #E6E2D6;border-radius:14px;padding:12px;background:#fff}
.zz-ho h4{margin:0 0 8px;font-size:13px}
.zz-mini,.zz-rf{max-width:100%}
.zz-scroll{overflow-x:auto;max-width:100%}
@media (max-width:900px){.zz-ho .ar{display:none}}
.zz-pg{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:12px 4px 2px;font-size:12.5px;color:var(--mu)}
.zz-pg .dk-r{gap:4px}
.zz-pg .btn.on{background:#8f4718;color:#fff;border-color:#8f4718}
.zz-pg select{font:inherit;border:1px solid #E6E2D6;border-radius:8px;padding:3px 6px;background:#fff}
.zz-flt{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid #E6E2D6}
.zz-flt .ts{min-width:220px}
.zz-flt .sp{flex:1}
.zz-cal{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px}
.zz-cal b{font-size:12px;color:var(--mu);text-align:center;padding:4px}
.zz-cal div{min-height:84px;border:1px solid #E6E2D6;border-radius:10px;padding:6px;background:#fff;display:flex;flex-direction:column;gap:4px;font-size:11.5px}
.zz-cal div.o{background:transparent;border-style:dashed;opacity:.5}
.zz-cal div.td{border:2px solid #8f4718}
.zz-cal em{font-style:normal;font-weight:800;font-size:12.5px}
.zz-cal span{border-radius:6px;padding:3px 6px;background:#F1ECE5;color:#6e3511;font-weight:700;line-height:1.3}
.zz-cal span.cr{background:#f5dcd8;color:#6e1f18}
.zz-cal span.ok{background:#e8e7da;color:#3a3713}
.zz-mini{width:100%;border-collapse:collapse;font-size:13px}
.zz-mini th{text-align:start;font-size:12px;color:var(--mu);font-weight:700;padding:8px 6px;border-bottom:1px solid #E6E2D6}
.zz-mini td{padding:9px 6px;border-bottom:1px solid #EFEBE2}
.zz-mini td.n{text-align:end;font-weight:700}
.zz-mini th.n{text-align:end}
.zz-mini tr:hover td{background:#FAF8F4;cursor:pointer}
.zz-note{font-size:12px;color:var(--mu);margin:10px 2px 0}
.zz-cd{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
.zz-cd article{border-radius:14px;padding:14px;background:var(--soft);display:grid;gap:4px;border-top:4px solid #C87A45}
.zz-cd article.cr{border-top-color:var(--crit);background:#fbf1ef}
.zz-cd b.n{font-size:34px;line-height:1}
.zz-cd b.n small{font-size:13px;font-weight:700;color:var(--mu);margin-inline-start:4px}
.zz-cd span{font-size:13.5px;font-weight:700}
.zz-cd small{color:var(--mu);font-size:12px}
.zz-cd .dk-r{margin-top:6px}
.zz-units-wrap{display:grid;gap:10px}
.zz-fleet{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.zz-fleet article{border:1px solid #E6E2D6;border-radius:14px;overflow:hidden;background:#fff;display:grid}
.zz-fleet .st{height:6px;background:#4b471a}
.zz-fleet .st.at{background:var(--sun)}
.zz-fleet .st.cr{background:var(--crit)}
.zz-fleet b{font-size:15px}
.zz-fleet small{color:var(--mu);font-size:12px}
.zz-fleet .rw{display:flex;justify-content:space-between;font-size:12.5px;border-top:1px dashed #E6E2D6;padding-top:6px;margin-top:4px}
.zz-pack{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.zz-pack article{border:1px solid #E6E2D6;border-radius:14px;padding:14px;background:#fff;display:grid;gap:8px}
.zz-pack .top{display:flex;justify-content:space-between;align-items:center}
.zz-pack ul{list-style:none;margin:0;padding:0;display:grid;gap:4px;font-size:13px}
.zz-pack li{display:flex;justify-content:space-between;gap:8px}
.zz-pack li::before{content:"\\2713";color:#4b471a;font-weight:800;margin-inline-end:6px}
.zz-pack li.no::before{content:"\\2715";color:var(--crit)}
.zz-pack li span{margin-inline-start:auto;color:var(--mu)}
.zz-ring{width:74px;height:74px;border-radius:50%;background:conic-gradient(#8f4718 calc(var(--p)*1%),#ECE8DF 0);display:grid;place-items:center;flex:none}
.zz-ring::after{content:attr(data-t);width:56px;height:56px;border-radius:50%;background:#fff;display:grid;place-items:center;font-weight:800;font-size:14px}
.zz-map{position:relative;height:280px;border-radius:14px;background:linear-gradient(160deg,#EFE9DF,#E4DACB);overflow:hidden}
.zz-map::before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 70% 30%,#d7e3e6 0 18%,transparent 19%),radial-gradient(circle at 92% 70%,#d7e3e6 0 25%,transparent 26%)}
.zz-pin{position:absolute;transform:translate(-50%,-100%);display:grid;justify-items:center;gap:2px}
.zz-pin b{background:#fff;border-radius:99px;padding:4px 10px;font-size:12px;box-shadow:0 2px 8px rgba(39,37,31,.18);white-space:nowrap}
.zz-pin i{width:14px;height:14px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#8f4718}
.zz-pin.cr i{background:var(--crit)}
.zz-pin small{font-size:11px;font-weight:700;color:#6e1f18}
.zz-units{display:grid;grid-template-columns:repeat(10,minmax(0,1fr));gap:8px}
.zz-units span{aspect-ratio:1;border-radius:10px;display:grid;place-items:center;font-size:11px;font-weight:700;background:#e8e7da;color:#3a3713}
.zz-units .at{background:#f6e3d6;color:#6e3511}
.zz-units .cr{background:var(--crit);color:#fff}
.zz-units .nu{background:#fff;border:1.5px dashed #b9b5a6;color:#55534c}
.zz-mx{display:grid;gap:4px;font-size:12.5px;overflow-x:auto}
.zz-mx>div{display:grid;gap:4px;grid-template-columns:var(--c);min-width:560px}
.zz-mx b{font-size:12px;color:var(--mu);font-weight:700;padding:6px 4px;text-align:center}
.zz-mx span{border-radius:8px;padding:8px 4px;text-align:center;background:#F4F2EC;color:#55534c}
.zz-mx span.ok{background:#e8e7da;color:#3a3713}
.zz-mx span.at{background:#f6e3d6;color:#6e3511;font-weight:700}
.zz-mx span.cr{background:#f5dcd8;color:#6e1f18;font-weight:700}
.zz-mx .h{text-align:start;background:none;font-weight:700;color:var(--ink)}
.zz-mx .h small{display:block;font-weight:400;color:var(--mu)}
.zz-qr{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px}
.zz-qr>div{border:1px dashed #BBB0A9;border-radius:10px;padding:12px 8px;display:grid;gap:6px;justify-items:center;font-size:11.5px;background:#fff;text-align:center}
.zz-qr i{width:62px;height:62px;border:5px solid #27251F;border-radius:3px;background:conic-gradient(#27251F 25%,#fff 0 50%,#27251F 0 75%,#fff 0) 0 0/var(--q,12px) var(--q,12px)}
.zz-qr b{font:700 12px ui-monospace,monospace}
.zz-qr small{color:var(--mu)}
.zz-rec{display:grid;grid-template-columns:minmax(0,1fr) 92px minmax(0,1fr);gap:8px}
.zz-rec>div{background:var(--soft);border-radius:12px;padding:10px 12px;font-size:13px}
.zz-rec>div b{display:block}
.zz-rec>em{display:grid;place-items:center;font-style:normal;font-weight:800;font-size:12px;border-radius:10px;background:#e8e7da;color:#3a3713;text-align:center;padding:4px}
.zz-rec>em.at{background:#f6e3d6;color:#6e3511}
.zz-rec>em.cr{background:#f5dcd8;color:#6e1f18}
.zz-rec small{display:block;color:var(--mu);font-size:12px}
.zz-rec>.hd{background:none;font-weight:700;font-size:12px;color:var(--mu);padding:0 4px}
.zz-lad{display:grid;gap:12px}
.zz-lad>div{display:grid;grid-template-columns:170px 1fr;gap:14px;align-items:center;padding-bottom:12px;border-bottom:1px solid #E6E2D6}
.zz-lad em{font-style:normal;font-weight:800;font-size:13px}
.zz-lad em small{display:block;font-weight:400;color:var(--mu);font-size:12px}
.zz-lad ol{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.zz-lad li{background:var(--soft);border-radius:99px;padding:6px 12px;font-size:12.5px;font-weight:700}
.zz-lad li.cr{background:#f5dcd8;color:#6e1f18}
.zz-lad li+li::before{content:"\\2192";margin-inline-end:8px;color:#b9b5a6}
.zz-chips{display:flex;flex-wrap:wrap;gap:6px}
.zz-chips span{border:1px solid #E6E2D6;border-radius:99px;padding:5px 11px;font-size:12.5px;background:#fff}
.zz-chips span.on{background:#8f4718;color:#fff;border-color:#8f4718}
.zz-clr{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:18px}
.zz-clr ul{list-style:none;margin:0;padding:0}
.zz-clr li{display:grid;grid-template-columns:18px minmax(0,1fr) auto auto;gap:10px;align-items:center;padding:10px 0;border-bottom:1px solid #E6E2D6;font-size:13.5px}
.zz-clr li>i{width:14px;height:14px;border-radius:4px;border:2px solid #b9b5a6}
.zz-clr li.ok>i{background:#4b471a;border-color:#4b471a}
.zz-clr li.cr>i{background:var(--crit);border-color:var(--crit)}
.zz-clr small{display:block;color:var(--mu);font-size:12px}
.zz-st{background:var(--soft);border-radius:14px;padding:16px;display:grid;gap:8px;align-content:start;font-size:13px}
.zz-st b.big{font-size:26px}
@media (max-width:900px){.zz-units{grid-template-columns:repeat(5,minmax(0,1fr))}.zz-lad>div{grid-template-columns:1fr}}
.hx-c{display:inline-flex;gap:14px;flex-wrap:wrap;font-size:12px;color:var(--mu)}
.hx-k{list-style:none;margin:0;padding:0;display:grid;gap:6px;font-size:13px}
.hx-k li{display:flex;gap:7px;align-items:center}
.hx-k svg{flex:none;color:var(--moss)}
.hx-k li.at svg{color:var(--sun)}
.hx-k li.cr svg{color:var(--crit)}
.hx-dot{width:9px;height:9px;border-radius:50%;background:var(--moss);display:inline-block;margin-inline-end:6px}
.hx-dot.at{background:var(--sun)}
.hx-dot.cr{background:var(--crit)}
.hx-dot.in{background:var(--cave)}
.hx-dot.no{background:#fff;border:1.5px solid #8b8778;box-sizing:border-box}
.ax-f{display:grid;grid-template-columns:1fr auto;gap:0 10px;align-items:center;border-bottom:1px solid #E6E2D6;padding:7px 0}
.ax-f small{grid-column:1/-1}
.ax-f b{font-size:14px}
.ax-lb{background:#E6E0D8;border:1px solid #BBB0A9;border-radius:8px;padding:12px 16px;display:grid;gap:1px;font:13px/1.5 ui-monospace,monospace;color:#27251F}
.ax-lb b{letter-spacing:.12em;font-size:16px}
.ax-sc{display:grid;grid-template-columns:230px 1fr;gap:18px}
.ax-cam{background:#27251F;color:#fff;border-radius:16px;display:grid;place-items:center;align-content:center;gap:8px;padding:24px 14px;text-align:center;position:relative;min-height:200px;box-sizing:border-box}
.v2g .ax-cam small{color:#e9e6dc}
.ax-cam>span{position:absolute;inset:16px;border:2px solid #d98a55;border-radius:12px;clip-path:polygon(0 0,22% 0,22% 100%,78% 100%,78% 0,100% 0,100% 22%,0 22%,0 78%,100% 78%,100% 100%,0 100%)}
.ax-n{display:flex;gap:8px;align-items:center;font-size:14px;font-weight:600}
.ax-n input{width:70px;font:inherit;border:1px solid #8b877c;border-radius:9px;padding:7px 9px;background:#fff;color:inherit}
.ax-need{display:grid;grid-template-columns:1fr 1fr;gap:0 22px}
.ax-need>div{display:flex;gap:10px;align-items:center;border-bottom:1px solid #E6E2D6;padding:9px 0;font-size:14px}
.ax-need b{flex:1}
.ax-gd,.ax-gr{display:grid;grid-template-columns:118px 1fr;gap:10px;align-items:center}
.ax-gd{grid-template-columns:118px repeat(7,1fr);gap:0;font-size:12px;color:var(--mu)}
.ax-gd b{text-align:center;font-weight:600}
.ax-gd span{padding-inline-end:10px}
.ax-gd b.on{color:var(--sun-dk);font-weight:700}
.ax-gr b{display:block;font-size:14px}
.ax-gt{position:relative;height:38px;border-radius:9px;background:repeating-linear-gradient(to right,rgba(39,37,31,.1) 0 1px,transparent 1px calc(100%/var(--d))),#F8F4F0}
.ax-gt i{position:absolute;top:4px;bottom:4px;border-radius:7px;background:var(--moss);color:#fff;font-style:normal;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;overflow:hidden;white-space:nowrap;box-sizing:border-box;border:1px solid #fff}
.ax-gt i.at{background:#f6e3d6;color:#6e3511}
.ax-gt i.fr{background:none;border:1px dashed #8A7F79;color:#55534c}
.ax-sw{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center}
.ax-sw>div{background:#f5dcd8;border-radius:13px;padding:12px;text-align:center}
.ax-sw>div.ok{background:#F1ECE5}
.ax-sw b,.ax-sw small{display:block}
.ax-cl{background:#F1EFE9;border-radius:12px;padding:15px;text-align:center}
.ax-cl b,.ax-cl small{display:block}
@media(max-width:900px){.ax-gd,.ax-gr{grid-template-columns:84px 1fr}.ax-gd{grid-template-columns:94px repeat(7,1fr);font-size:12px}.ax-gd b{overflow:hidden;height:16px}}
.ax-h{margin:6px 0 0;font-size:14px}
.ax-nx{display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap;background:#f6e3d6;border-radius:13px;padding:12px 15px;font-size:14px}
.ax-nx span{flex:1;min-width:200px}
.ax-gw{overflow-x:auto}
.ax-gw>*{min-width:calc(130px + var(--n)*var(--cw))}
.ax-gw .ax-gd{grid-template-columns:var(--w) repeat(var(--n),1fr)!important}
.ax-gw .ax-gr{grid-template-columns:var(--w) 1fr!important;gap:0}
.ax-gw .ax-gr+.ax-gr{margin-top:9px}
.ax-gw .ax-gd{margin-bottom:6px}
.ax-tr,.ax-tr ul{list-style:none;margin:0;padding:0}
.ax-tr li{position:relative;display:grid;grid-template-columns:1fr auto;gap:0 10px;padding:8px 0;font-size:14px}
.ax-tr small{grid-row:2;grid-column:1}
.ax-tr .pill{grid-row:1/3;grid-column:2;align-self:center}
.ax-tr ul{grid-column:1/-1;margin:8px 0 0 9px;padding-inline-start:22px;border-inline-start:2px solid #CDBFB5}
.ax-tr ul li::before{content:"";position:absolute;inset-inline-start:-22px;top:20px;width:15px;border-top:2px solid #CDBFB5}
.ax-ph{border:1px solid #E6E2D6;border-radius:18px;padding:18px;display:grid;gap:14px;background:#FCFAF8}
.ax-ph>b{font-size:18px}
.ax-ph .ax-cl{background:#fff;border:1px solid #E6E2D6;display:grid;gap:4px;justify-items:center}
.ax-gw .ax-gt{cursor:pointer}
.ax-gt i:focus-visible{outline:2px solid #A85622;outline-offset:2px}
.ax-gt i{font-family:inherit}
/* The ERP's own additions: the real QR picture in a tag, and pills that keep their size in a fleet card. */
.zz-qr img{width:62px;height:62px;display:block}
.zz-fleet .zz-bd .pill{justify-self:start}
`;
