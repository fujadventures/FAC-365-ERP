/*
 * The new Assets pages (31 Dec 2026): the pieces of the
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
/* Work Orders, Maintenance and Inspections (Phase 2), from the same design file. */
.zz-fleet .zz-bd,.zz-howto .zz-bd{height:auto;max-height:none;width:auto;min-width:0;display:grid;gap:4px;padding:12px 14px;border-radius:0;background:transparent}
.zz-howto .zz-ph{aspect-ratio:16/9;border-radius:13px 13px 0 0;background:repeating-linear-gradient(135deg,#F1ECE5 0 10px,#EAE3D8 10px 20px);display:grid;place-items:center;color:#8f4718;font-weight:800;font-size:28px}
.zz-howto .zz-ph::before{content:counter(h)}
@media (max-width:700px){.ax-gw,.ax-y{min-width:640px}.dk-b>.ax-gd{min-width:560px}}
.zz-fleet,.zz-howto{grid-auto-rows:auto!important;align-items:start}
.zz-fleet article,.zz-howto article{height:auto!important;max-height:none!important;overflow:visible!important}
.zz-meter .nx>*{max-width:100%}
.zz-mv{display:grid}
.zz-mv>div{display:grid;grid-template-columns:90px minmax(0,1fr) 90px 80px;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid #EFEBE3;font-size:13px}
.zz-mv time{color:var(--mu);font-size:12px}
.zz-mv .in{color:#3a3713;font-weight:800}
.zz-mv .out{color:#6e1f18;font-weight:800}
.zz-mv small{display:block;color:var(--mu);font-size:12px}
@media (max-width:900px){.zz-ho .ar{display:none}.zz-mv>div{grid-template-columns:70px 1fr 60px}.zz-mv>div>:last-child{display:none}}
.zz-pack li::before{content:"\\2713";color:#4b471a;font-weight:800;margin-inline-end:6px}
.zz-pack li.no::before{content:"\\2715";color:var(--crit)}
.zz-cap{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.zz-cap article{display:flex;gap:14px;align-items:center;border:1px solid #E6E2D6;border-radius:14px;padding:14px;background:#fff}
.zz-cap b{display:block;font-size:14px}
.zz-cap small{color:var(--mu);font-size:12px;display:block}
.zz-bins{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px}
.zz-bins article{border:1px solid #E6E2D6;border-radius:12px;padding:12px;background:#fff;display:grid;gap:8px;justify-items:center;text-align:center}
.zz-bin{width:46px;height:70px;border:2px solid #b9b5a6;border-top:0;border-radius:0 0 8px 8px;position:relative;overflow:hidden}
.zz-bin i{position:absolute;left:0;right:0;bottom:0;background:#C87A45}
.zz-bin.cr i{background:var(--crit)}
.zz-bin::after{content:"";position:absolute;left:0;right:0;bottom:var(--min);border-top:2px dashed #27251F}
.zz-bins b{font-size:13px}
.zz-bins small{color:var(--mu);font-size:11.5px}
.zz-stack{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:14px;align-items:end}
.zz-stack article{display:grid;gap:6px;justify-items:center;font-size:12.5px;text-align:center}
.zz-stack .col{width:64px;display:flex;flex-direction:column-reverse;border-radius:8px;overflow:hidden}
.zz-stack .col i{display:block}
.zz-stack .p{background:#C87A45}
.zz-stack .l{background:#8f4718}
.zz-stack .o{background:#d9d4c7}
.zz-stack b{font-size:15px}
.zz-stack small{color:var(--mu)}
.zz-meter{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px}
.zz-meter article{border-radius:14px;background:#27251F;color:#fff;padding:14px;display:grid;gap:8px}
.zz-meter .dg{display:flex;gap:3px}
.zz-meter .dg span{background:#3a3730;border-radius:4px;padding:4px 6px;font:800 20px ui-monospace,monospace}
.zz-meter small{color:#cfc8bb;font-size:12px}
.zz-meter .nx{height:6px;border-radius:9px;background:#3a3730;overflow:hidden}
.zz-meter .nx i{display:block;height:100%;background:#E09A5C}
.zz-meter .nx.cr i{background:#e35d4f}
.zz-howto{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;counter-reset:h}
.zz-howto article{border:1px solid #E6E2D6;border-radius:14px;overflow:hidden;background:#fff;counter-increment:h}
.zz-howto .ph{aspect-ratio:16/9;background:repeating-linear-gradient(135deg,#F1ECE5 0 10px,#EAE3D8 10px 20px);display:grid;place-items:center;color:#8f4718;font-weight:800;font-size:28px}
.zz-howto .ph::before{content:counter(h)}
.zz-howto b{font-size:14px}
.zz-howto small{color:var(--crit);font-weight:700}
.zz-cage{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.zz-cage article{border:2px solid #efd2cc;border-radius:14px;padding:14px;background:#fbf6f4;display:grid;gap:8px}
.zz-cage .hd{display:flex;gap:10px;align-items:center}
.zz-cage .lk{width:34px;height:34px;border-radius:10px;background:var(--crit);color:#fff;display:grid;place-items:center;flex:none}
.zz-cage b{font-size:14px}
.zz-cage small{color:var(--mu);font-size:12px;display:block}
.zz-sig{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.zz-sig span{border:1px dashed #BBB0A9;border-radius:8px;padding:6px 8px;font-size:11.5px;background:#fff}
.zz-sig span.ok{border-style:solid;border-color:#b9b07f;background:#f1efe3}
.zz-cert{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}
.zz-cert article{border:1px solid #E6E2D6;border-radius:14px;padding:16px 14px;background:#fff;display:grid;gap:6px;justify-items:center;text-align:center;position:relative}
.zz-seal{width:58px;height:58px;border-radius:50%;border:3px double #8f4718;display:grid;place-items:center;font-weight:800;font-size:12px;color:#8f4718;line-height:1.1}
.zz-cert article.cr .zz-seal{border-color:var(--crit);color:var(--crit)}
.zz-cert b{font-size:14px}
.zz-cert small{color:var(--mu);font-size:12px}
.zz-lad li+li::before{content:"\\2192";margin-inline-end:8px;color:#b9b5a6}
.zz-job{display:grid;grid-template-columns:210px minmax(0,1fr);gap:18px}
.zz-tm{background:#27251F;color:#fff;border-radius:16px;display:grid;place-items:center;align-content:center;gap:8px;padding:20px;text-align:center}
.zz-tm b{font:800 34px ui-monospace,monospace}
.zz-tm small{color:#cfc8bb;font-size:12px}
.zz-gk{display:flex;gap:14px;font-size:12px;color:var(--mu);flex-wrap:wrap}
.zz-gk i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-inline-end:5px;vertical-align:-1px}
.ax-car{width:100%;height:auto;max-height:230px;display:block}
.ax-gd b.on,.ax-y>b.on{color:var(--sun-dk);font-weight:700}
.ax-v{display:flex;gap:12px;align-items:center;background:#f6e3d6;color:#6e3511;border-radius:99px;padding:10px 18px}
.ax-v i{flex:1;height:20px;background:repeating-linear-gradient(to right,#a85622 0 3px,transparent 3px 7px);clip-path:polygon(0 40%,8% 10%,14% 45%,22% 0,30% 40%,38% 15%,46% 42%,54% 5%,62% 40%,70% 20%,80% 42%,90% 12%,100% 45%,100% 60%,90% 85%,80% 60%,70% 80%,62% 62%,54% 95%,46% 60%,38% 85%,30% 62%,22% 100%,14% 60%,8% 90%,0 60%)}
.ax-q{margin:0;font-size:15px;line-height:1.6}
.ax-y{display:grid;grid-template-columns:minmax(120px,1.8fr) repeat(12,minmax(0,1fr));align-items:center;font-size:14px}
.ax-y>b{font-size:12px;text-align:center;color:var(--mu);padding-bottom:6px}
.ax-y>div{padding:8px 8px 8px 0;border-top:1px solid #E6E2D6;height:100%;box-sizing:border-box}
.ax-y>div b,.ax-y>div small{display:block}
.ax-y .c{border-top:1px solid #E6E2D6;border-inline-start:1px solid #F1EFE9;height:100%;display:grid;place-items:center}
.ax-y button{font:inherit;font-size:13px;font-weight:700;border:0;border-radius:9px;min-width:32px;height:32px;padding:0 5px;background:var(--moss);color:#fff;cursor:pointer}
.ax-y button.at{background:var(--sun)}
.ax-y button.cr{background:var(--crit)}
.ax-d{display:grid;grid-template-columns:repeat(6,1fr);gap:7px}
.ax-d button{font:inherit;border:1px solid #E6E2D6;background:#fff;border-radius:12px;padding:10px 4px;cursor:pointer;color:inherit}
.ax-d b,.ax-d small{display:block;font-size:13px}
.ax-d .ok{background:#F1ECE5}
.ax-d .cr{background:#f5dcd8}
.ax-d .at{background:#f6e3d6}
.ax-d .bs{background:var(--sun);color:#fff}
.v2g .ax-d .bs small{color:#fff}
.ax-ck{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.ax-ck li{display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px solid #E6E2D6;border-radius:13px;padding:9px 12px;font-size:14px;min-height:40px}
.ax-ck li.now{border:2px solid var(--sun)}
.ax-ck span{display:flex;gap:6px}
.ax-ck button{font:inherit;font-size:13px;font-weight:600;display:flex;gap:5px;align-items:center;border:1px solid #BBB0A9;border-radius:10px;background:#fff;color:inherit;min-height:38px;padding:0 11px;cursor:pointer}
.ax-ck button.on{background:var(--moss);color:#fff;border-color:var(--moss)}
.ax-ck button.bad{background:var(--crit);color:#fff;border-color:var(--crit)}
.ax-ba{display:grid;grid-template-columns:130px 130px 1fr;gap:12px;align-items:center}
.ax-ba>div{background:#F1EFE9;border-radius:12px;padding:12px;text-align:center}
.ax-ba>div.n{background:#f5dcd8}
.ax-ba b,.ax-ba small{display:block}
.ax-ba p{margin:0;font-size:14px}
.ax-big{display:flex;gap:10px;align-items:baseline}
.ax-big b{font-size:34px;line-height:1}
.ax-sum{display:flex;justify-content:space-between;align-items:baseline;gap:8px;border-top:1px solid #E6E2D6;padding-top:9px;margin-top:auto}
@media(max-width:900px){.ax-ba{grid-template-columns:1fr 1fr}.ax-ba p{grid-column:1/-1}.ax-d{grid-template-columns:repeat(3,1fr)}.ax-y{overflow-x:auto;grid-template-columns:120px repeat(12,38px)}.ax-gd,.ax-gr{grid-template-columns:84px 1fr}.ax-gd{grid-template-columns:94px repeat(7,1fr);font-size:12px}.ax-gd b{overflow:hidden;height:16px}.ax-ck li{flex-wrap:wrap}}
.ax-y .c{gap:3px}
.ax-tt{font-size:21px}
.ax-ba.two{grid-template-columns:1fr 1fr 1.3fr}
.ax-hm{display:grid;grid-template-columns:repeat(10,1fr);gap:8px}
.ax-hm button{font:inherit;color:#27251F;border:1px solid #CDBFB5;background:#F8F4F0;border-radius:12px;padding:9px 2px;cursor:pointer;min-height:56px}
.ax-hm b,.ax-hm small{display:block}
.ax-hm b{font-size:16px}
.ax-hm .bad{background:var(--crit);border-color:var(--crit);color:#fff}
.v2g .ax-hm .bad small{color:#fff}
.ax-hm button:focus-visible{outline:2px solid #A85622;outline-offset:2px}
.ax-cl2{margin:0;padding:0;list-style:none;counter-reset:a}
.ax-cl2 li{counter-increment:a;display:flex;gap:12px;align-items:center;border-bottom:1px solid #E6E2D6;padding:9px 0;font-size:14px}
.ax-cl2 li::before{content:counter(a);width:26px;height:26px;border-radius:50%;background:#F1ECE5;display:grid;place-items:center;font-size:13px;font-weight:700;flex:none}
.ax-cl2 b{flex:1}
.ax-cl2 span{display:flex;gap:6px}
@media(max-width:900px){.ax-hm{grid-template-columns:repeat(5,1fr)}.ax-ba.two{grid-template-columns:1fr 1fr}}
/* Warranties, Stock Count, Disposal, Approvals and Reports (Phase 3), from the same design file. */
.zz-rfq{display:grid;gap:10px}
.zz-rfq article{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,2fr) auto;gap:14px;align-items:center;border:1px solid #E6E2D6;border-radius:14px;padding:12px 14px;background:#fff}
.zz-rfq .sp{display:flex;flex-wrap:wrap;gap:6px}
.zz-rfq small{display:block;color:var(--mu);font-size:12px}
.zz-kb{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.zz-kb>div{background:#F6F3EE;border-radius:14px;padding:10px;display:grid;gap:8px;align-content:start}
.zz-kb h4{margin:0;font-size:12.5px;display:flex;justify-content:space-between}
.zz-kb article{background:#fff;border:1px solid #E6E2D6;border-radius:12px;padding:10px;font-size:12.5px}
.zz-kb article small{display:block;color:var(--mu)}
.zz-kb article b{display:block}
.zz-grn{width:100%;border-collapse:collapse;font-size:13px}
.zz-grn th{text-align:start;font-size:11.5px;color:var(--mu);font-weight:700;padding:8px;border-bottom:1px solid #E6E2D6}
.zz-grn td{padding:8px;border-bottom:1px solid #EFEBE3}
.zz-grn input{width:64px;border:1px solid #E6E2D6;border-radius:8px;padding:5px 8px;font:inherit}
.zz-asg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.zz-asg article{border:1px solid #E6E2D6;border-radius:14px;padding:12px;background:#fff;display:grid;gap:8px}
.zz-asg small{color:var(--mu);font-size:12px}
.zz-asg .pill{justify-self:start}
.zz-mini,.zz-cmp,.zz-gt,.zz-rf,.zz-grn,.zz-steprows,.zz-heat{max-width:100%}
@media (max-width:900px){.zz-ho .ar{display:none}.zz-kb,.zz-asg{grid-template-columns:1fr 1fr}.zz-mv>div{grid-template-columns:70px 1fr 60px}.zz-mv>div>:last-child{display:none}}
@media (max-width:560px){.zz-kb,.zz-asg{grid-template-columns:1fr}}
.zz-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}
.zz-form label{display:grid;gap:4px;font-size:12px;color:var(--mu)}
.zz-form input,.zz-form select,.zz-form textarea{font:inherit;font-size:14px;border:1px solid #E6E2D6;border-radius:10px;padding:8px 10px;background:#fff;color:var(--ink)}
.zz-form .w{grid-column:1/-1}
.zz-pack li::before{content:"\\2713";color:#4b471a;font-weight:800;margin-inline-end:6px}
.zz-pack li.no::before{content:"\\2715";color:var(--crit)}
.zz-track{display:grid;gap:14px}
.zz-track article{display:grid;gap:8px;border-bottom:1px solid #E6E2D6;padding-bottom:12px}
.zz-track .hd{display:flex;justify-content:space-between;gap:10px;align-items:center}
.zz-track b{font-size:14px}
.zz-track small{color:var(--mu);font-size:12px;display:block}
.zz-line{position:relative;height:6px;border-radius:9px;background:#ECE8DF}
.zz-line i{position:absolute;inset-inline-start:0;top:0;bottom:0;border-radius:9px;background:#C87A45}
.zz-line em{position:absolute;top:50%;width:16px;height:16px;border-radius:50%;background:#fff;border:4px solid #8f4718;transform:translate(-50%,-50%)}
.zz-lab{display:flex;justify-content:space-between;font-size:11.5px;color:var(--mu)}
.zz-score{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.zz-score article{border:1px solid #E6E2D6;border-radius:14px;padding:14px;background:#fff;display:grid;grid-template-columns:auto 1fr;gap:6px 14px;align-items:center}
.zz-score .big{grid-row:span 3;font-size:34px;font-weight:800;color:#8f4718;line-height:1}
.zz-score .big small{display:block;font-size:11px;color:var(--mu);font-weight:400}
.zz-score .m{display:grid;grid-template-columns:70px 1fr;gap:6px;align-items:center;font-size:11.5px;color:var(--mu)}
.zz-score .m i{height:5px;border-radius:9px;background:#ECE8DF;overflow:hidden;display:block}
.zz-score .m i b{display:block;height:100%;background:#C87A45}
.zz-score h4{grid-column:1/-1;margin:0;font-size:14px}
.zz-visits{display:grid;gap:10px}
.zz-visits>div{display:grid;grid-template-columns:200px 1fr auto;gap:12px;align-items:center;font-size:13px}
.zz-visits small{display:block;color:var(--mu);font-size:12px}
.zz-dots{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:4px}
.zz-dots i{aspect-ratio:1;border-radius:50%;background:#4b471a;max-width:18px}
.zz-dots i.x{background:var(--crit)}
.zz-dots i.f{background:#E6E2D6}
.zz-miss{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px}
.zz-miss article{border:1px solid #E6E2D6;border-radius:14px;padding:14px;background:#fff;display:grid;gap:6px}
.zz-miss .q{width:42px;height:42px;border-radius:50%;background:#f5dcd8;color:var(--crit);display:grid;place-items:center;font-weight:800;font-size:20px}
.zz-miss b{font-size:14px}
.zz-miss small{color:var(--mu);font-size:12px}
.zz-miss .ls{font-size:12.5px;background:var(--soft);border-radius:8px;padding:6px 8px}
.zz-steprows{display:grid;gap:10px}
.zz-steprows>div{display:grid;grid-template-columns:190px repeat(5,minmax(0,1fr));gap:4px;align-items:center;font-size:12.5px}
.zz-steprows b{font-size:13px}
.zz-steprows small{display:block;color:var(--mu);font-size:11.5px}
.zz-steprows span{height:30px;border-radius:6px;background:#ECE8DF;display:grid;place-items:center;font-size:11px;color:#7a766a}
.zz-steprows span.d{background:#C87A45;color:#fff}
.zz-steprows span.c{background:#fff;border:2px solid #8f4718;color:#8f4718;font-weight:700}
.zz-steprows .hd span{background:none;height:auto;font-weight:700;color:var(--mu)}
.zz-rcpt{max-width:380px;margin:0 auto;background:#fff;border:1px solid #E6E2D6;border-radius:6px;padding:18px 20px;font:13px/1.7 ui-monospace,monospace;box-shadow:0 10px 24px -18px rgba(39,37,31,.6)}
.zz-rcpt h4{text-align:center;margin:0 0 8px;font:800 14px Almarai,sans-serif}
.zz-rcpt p{margin:0;display:flex;justify-content:space-between;gap:10px}
.zz-rcpt hr{border:0;border-top:1px dashed #b9b5a6;margin:8px 0}
.zz-rcpt .t{font-weight:800;font-size:15px}
.zz-proof{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:10px}
.zz-proof article{border:1px solid #E6E2D6;border-radius:12px;padding:12px;background:#fff;display:grid;gap:6px;justify-items:center;text-align:center;font-size:12.5px}
.zz-proof .doc{width:42px;height:52px;border-radius:4px;background:#F1ECE5;border:2px solid #C87A45;position:relative}
.zz-proof .doc::after{content:"\\2713";position:absolute;right:-8px;bottom:-8px;width:20px;height:20px;border-radius:50%;background:#4b471a;color:#fff;font-size:12px;display:grid;place-items:center}
.zz-proof article.no .doc{border-style:dashed;border-color:var(--crit);background:#fff}
.zz-proof article.no .doc::after{content:"!";background:var(--crit)}
.zz-heat{display:grid;grid-template-columns:120px repeat(26,minmax(0,1fr));gap:3px;font-size:12px;align-items:center}
.zz-heat i{aspect-ratio:1;border-radius:3px;background:#ECE8DF}
.zz-heat i.a{background:#ecc9ae}
.zz-heat i.b{background:#d99a6a}
.zz-heat i.c{background:#8f4718}
.zz-heat span{font-weight:700}
.zz-folders{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:14px}
.zz-folders article{position:relative;background:#F1ECE5;border-radius:0 12px 12px 12px;padding:16px 14px 12px;display:grid;gap:4px;margin-top:12px}
.zz-folders article::before{content:"";position:absolute;top:-12px;left:0;width:46%;height:14px;background:#F1ECE5;border-radius:10px 10px 0 0}
.zz-folders article.at,.zz-folders article.at::before{background:#f6e3d6}
.zz-folders b{font-size:14px}
.zz-folders small{color:var(--mu);font-size:12px}
.zz-dec{display:grid;grid-template-columns:minmax(0,1fr) 260px;gap:16px}
.zz-dec>*{min-width:0}
.zz-dec .zz-side{background:var(--soft);border-radius:14px;padding:14px;display:grid;gap:8px;align-content:start}
@media (max-width:900px){.zz-visits>div{grid-template-columns:1fr}.zz-steprows>div{grid-template-columns:120px repeat(5,minmax(0,1fr))}.zz-heat{grid-template-columns:80px repeat(26,minmax(0,1fr))}}
.zz-diff{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:12px}
.zz-diff article{border:1px solid #E6E2D6;border-radius:14px;padding:14px;display:grid;gap:10px;background:#fff}
.zz-diff .n{display:grid;grid-template-columns:1fr 1fr 1fr;text-align:center;background:var(--soft);border-radius:10px;padding:8px}
.zz-diff .n b{display:block;font-size:22px}
.zz-diff .n small{font-size:11px;color:var(--mu)}
.zz-diff .n .m b{color:var(--crit)}
.zz-diff .n .p b{color:#4b471a}
.zz-diff h4{margin:0;font-size:14px}
.zz-diff p{margin:0;font-size:12.5px;color:var(--mu)}
.zz-tl{list-style:none;margin:0;padding:0;position:relative}
.zz-tl::before{content:"";position:absolute;inset-inline-start:75px;top:8px;bottom:8px;width:2px;background:#E6E2D6}
.zz-tl li{display:grid;grid-template-columns:64px 24px 1fr auto;align-items:start;padding:0 0 16px;font-size:13.5px}
.zz-tl time{font-size:12px;color:var(--mu);padding-top:1px;font-weight:700}
.zz-tl i{width:12px;height:12px;border-radius:50%;background:#C87A45;margin:3px 0 0 6px;position:relative;box-shadow:0 0 0 3px #fff}
.zz-tl li.cr i{background:var(--crit)}
.zz-tl li.nu i{background:#b9b5a6}
.zz-tl small{display:block;color:var(--mu);font-size:12px}
.zz-tree,.zz-tree ul{list-style:none;margin:0;padding:0;font-size:13.5px}
.zz-tree ul{padding-inline-start:20px;border-inline-start:2px solid #E6E2D6;margin-inline-start:10px}
.zz-tree li>div{display:flex;align-items:center;gap:10px;padding:7px 8px;border-radius:9px}
.zz-tree li>div.on{background:#F1ECE5}
.zz-tree b{flex:1;font-weight:600}
.zz-tree .c{font-size:12px;color:var(--mu)}
.zz-tree .lv{font-size:11px;font-weight:700;border-radius:6px;padding:2px 7px;background:#F1ECE5;color:#8f4718}
.zz-sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
.zz-sw article{border:1px solid #E6E2D6;border-radius:14px;padding:14px;display:grid;gap:8px;background:#fff;align-content:start}
.zz-sw .hd{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.zz-sw .hd b{font-size:14px}
.zz-tg{width:42px;height:24px;border-radius:99px;background:#d6d1c4;position:relative;flex:none;border:0;cursor:pointer;padding:0}
.zz-tg::after{content:"";position:absolute;top:3px;inset-inline-start:3px;width:18px;height:18px;border-radius:50%;background:#fff}
.zz-tg.on{background:#8f4718}
.zz-tg.on::after{inset-inline-start:21px}
.zz-sw small{color:var(--mu);font-size:12px}
.zz-sw .ft{font-size:12px;color:#8f4718;font-weight:700}
.zz-lad li+li::before{content:"\\2192";margin-inline-end:8px;color:#b9b5a6}
.zz-bld{display:grid;grid-template-columns:250px minmax(0,1fr);gap:16px}
.zz-bld aside{display:grid;gap:14px;align-content:start}
.zz-bld h5{margin:0 0 6px;font-size:12px;color:var(--mu)}
.zz-pv{border:1px dashed #BBB0A9;border-radius:12px;padding:14px;background:#fff;display:grid;gap:10px}
.zz-cmp{display:grid;grid-template-columns:140px repeat(3,minmax(0,1fr));font-size:13px;border:1px solid #E6E2D6;border-radius:14px;overflow:hidden}
.zz-cmp>*{padding:10px 12px;border-bottom:1px solid #E6E2D6}
.zz-cmp .h{font-weight:700;background:var(--soft)}
.zz-cmp .k{color:var(--mu);font-size:12px}
.zz-cmp .best{background:#f3ece3;font-weight:700}
.zz-route{display:grid;gap:10px}
.zz-route article{display:grid;grid-template-columns:minmax(0,1fr) 70px minmax(0,1fr) auto;gap:12px;align-items:center;border:1px solid #E6E2D6;border-radius:14px;padding:12px 14px;background:#fff}
.zz-route .ar{height:2px;background:#C87A45;position:relative}
.zz-route .ar::after{content:"";position:absolute;inset-inline-end:-3px;top:-4px;border:5px solid transparent;border-inline-start-color:#C87A45}
.zz-route b{display:block;font-size:13.5px}
.zz-route small{display:block;color:var(--mu);font-size:12px}
.zz-route .it{grid-column:1/-1;font-size:12.5px;color:var(--mu);border-top:1px dashed #E6E2D6;padding-top:8px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap}
.zz-gt{display:grid;gap:9px}
.zz-gt>div{display:grid;grid-template-columns:160px minmax(0,1fr) 70px;gap:12px;align-items:center;font-size:13px}
.zz-gt p{margin:0;display:flex;height:22px;border-radius:6px;overflow:hidden;background:#F4F2EC}
.zz-gt p i{display:block;height:100%}
.zz-gt .u{background:#C87A45}
.zz-gt .r{background:var(--crit)}
.zz-gt .w{background:#d9d4c7}
.zz-gt .s{background:#e8e7da}
.zz-gt em{font-style:normal;font-weight:700;text-align:end}
@media (max-width:900px){.zz-bld,.zz-job,.zz-clr{grid-template-columns:1fr}.zz-units{grid-template-columns:repeat(5,minmax(0,1fr))}.zz-route article{grid-template-columns:1fr 30px 1fr}.zz-lad>div{grid-template-columns:1fr}.zz-gt>div{grid-template-columns:110px 1fr 50px}.zz-cmp{grid-template-columns:100px repeat(3,minmax(0,1fr))}}
.hx-d{border:1px solid #E6E2D6;border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:9px;border-top:4px solid var(--sun);background:#fff}
.hx-d.cr{border-top-color:var(--crit)}
.hx-d.ok{border-top-color:var(--moss)}
.hx-d b{font-size:15px}
.hx-p{background:#fff;border-radius:6px;box-shadow:0 1px 3px rgba(39,37,31,.2),0 18px 34px -24px rgba(39,37,31,.6);padding:20px 22px;font-size:12.5px;line-height:1.6}
.hx-p img.l{height:36px}
.hx-p h4{text-align:center;margin:10px 0 8px;font-size:15px}
.ax-as{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:center}
.ax-w{list-style:none;margin:0;padding:0}
.ax-w li{display:flex;gap:12px;padding-bottom:15px;position:relative}
.ax-w li:not(:last-child)::before{content:"";position:absolute;top:28px;bottom:0;inset-inline-start:14px;border-inline-start:2px dashed #BBB0A9}
.ax-w i{width:30px;height:30px;border-radius:50%;background:#F1ECE5;display:grid;place-items:center;font-style:normal;font-weight:700;font-size:13px;flex:none}
.ax-w .c i{background:var(--sun);color:#fff}
.ax-w b,.ax-w small{display:block}
.ax-10{display:grid;grid-template-columns:repeat(10,1fr);gap:7px}
.ax-10 span{aspect-ratio:1;border-radius:11px;border:1px dashed #8A7F79;display:grid;place-items:center;font-weight:700;font-size:14px}
.ax-10 .ok{background:var(--moss);color:#fff;border:0}
.ax-10 .cr{background:var(--crit);color:#fff;border:0}
.hx-d .ax-sum b{font-size:21px}
.ax-if{background:#f6e3d6;border-radius:14px;padding:13px 15px}
.ax-if h4{display:flex;gap:8px;align-items:center;margin:0 0 9px;font-size:15px;color:#6e3511}
.ax-if b,.ax-if small{display:block}
.v2g .ax-if small{color:#5b3216}
.ax-if .dk-3 b{font-size:17px}
.ax-rg{display:grid;grid-template-columns:1fr auto;gap:8px;font-size:15px;align-items:baseline}
.ax-rg b{font-size:24px}
.ax-rg input{grid-column:1/-1;width:100%;accent-color:var(--sun);height:26px}
.ax-o{background:#F8F4F0;border-radius:13px;padding:13px}
.ax-o b{display:block;font-size:23px}
.ax-buy{list-style:none;margin:0;padding:0;display:flex;gap:8px;flex-wrap:wrap}
.ax-buy li{border-radius:99px;padding:7px 13px;font-size:13px;font-weight:600;border:1px dashed #8A7F79}
.ax-buy .on{background:var(--moss);color:#fff;border:1px solid var(--moss)}
.ax-qs{display:grid;gap:9px}
.ax-qs .btn{justify-content:flex-start;text-align:start;white-space:normal;height:auto;padding:10px 14px}
@media(max-width:900px){.ax-as,.ax-sc,.ax-vs,.ax-need{grid-template-columns:1fr!important}.ax-ba{grid-template-columns:1fr 1fr}.ax-ba p{grid-column:1/-1}.ax-d{grid-template-columns:repeat(3,1fr)}.ax-y{overflow-x:auto;grid-template-columns:120px repeat(12,38px)}.ax-gd,.ax-gr{grid-template-columns:84px 1fr}.ax-gd{grid-template-columns:94px repeat(7,1fr);font-size:12px}.ax-gd b{overflow:hidden;height:16px}.ax-10{grid-template-columns:repeat(5,1fr)}.ax-ck li{flex-wrap:wrap}}
.ax-two>div{background:#F8F4F0;border-radius:12px;padding:12px 16px}
.ax-two .on{background:#F1ECE5}
.ax-two small{display:block;font-size:12px;color:#55534c}
.ax-two b{font-size:22px}
.ax-qs .on{background:#A85622;color:#fff;border-color:#A85622}
.ax-qs .btn.btn-secondary.on{background:#A85622;color:#fff;border-color:#A85622}
.px-cards .hx-d{font:inherit;text-align:start;cursor:pointer}
/* A row in a narrow card keeps room for its name and puts its buttons on the next line, so no word breaks in the middle. */
.v2g .dk-l li{flex-wrap:wrap;max-height:none}.v2g .dk-l li>div{flex:1 1 150px}
/* Settings & Automation (the twelfth page). */
.zz-flow{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.zz-flow>div{border:1px solid #E6E2D6;background:#fff;border-radius:12px;padding:10px 12px;font-size:12.5px;min-width:130px}
.zz-flow>div b{display:block;font-size:13px}
.zz-flow>div small{color:var(--mu)}
.zz-flow>div.if{background:#FBF4EC;border-color:#e7cdb2}
.zz-flow>span{width:26px;height:2px;background:#C87A45;position:relative}
.zz-flow>span::after{content:"";position:absolute;inset-inline-end:-2px;top:-4px;border:5px solid transparent;border-inline-start-color:#C87A45}
.zz-sim{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;align-items:end}
.zz-sim label{display:grid;gap:4px;font-size:12px;color:var(--mu)}
.zz-sim select,.zz-sim input{font:inherit;font-size:14px;border:1px solid #E6E2D6;border-radius:10px;padding:8px 10px;background:#fff;color:var(--ink)}
.zz-fmt{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.zz-fmt span{border-radius:10px;padding:10px 14px;background:var(--soft);font:700 16px ui-monospace,monospace;text-align:center}
.zz-fmt em{font-style:normal;color:#b9b5a6;font-size:20px}
.zz-fmt small{display:block;font:400 11px Almarai,sans-serif;color:var(--mu)}
.zz-out{margin-top:12px;font:700 22px ui-monospace,monospace;color:#8f4718}
.zz-nt{display:grid}
.zz-nt>div{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #E6E2D6}
.zz-nt b{font-size:13.5px}
.zz-nt small{display:block;color:var(--mu);font-size:12px}
@media (max-width:900px){.zz-lad>div{grid-template-columns:1fr}}
.v2g .zz-chips button{border:1px solid #E6E2D6;border-radius:99px;padding:5px 11px;font:inherit;font-size:12.5px;background:#fff;color:var(--ink);cursor:pointer}.v2g .zz-chips button.on{background:#8f4718;color:#fff;border-color:#8f4718}.v2g .zz-chips button:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.v2g .zz-sim select,.v2g .zz-sim input{width:100%;min-width:0;box-sizing:border-box}.zz-sim{grid-template-columns:repeat(auto-fit,minmax(130px,1fr))}.zz-flow+.zz-sw{margin-top:16px}.zz-lad+.dk-tip,.zz-sim+.zz-lad{margin-top:14px}
@media (max-width:700px){.zz-flow>span{display:none}.zz-flow>div{flex:1 1 100%}}

/* The ERP's own additions: the real QR picture in a tag, and pills that keep their size in a fleet card. */
.zz-qr img{width:62px;height:62px;display:block}
.zz-fleet .zz-bd .pill{justify-self:start}
/* On a phone: the timer of a job sits above its steps, and a line's pill and button move under its words. */
@media (max-width:700px){.zz-job{grid-template-columns:1fr}.zz-tm{padding:14px}.v2g .dk-l li{flex-wrap:wrap}.v2g .dk-l li>div,.v2g .dk-l li>.dk-tap{flex:1 1 calc(100% - 52px)}.v2g .dk-l li>.pill{margin-inline-start:46px}}
`;
