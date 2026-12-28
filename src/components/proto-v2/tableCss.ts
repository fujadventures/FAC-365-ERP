/*
 * Table standard (Dec 2026): filter chips above every table, row buttons
 * (view, edit, download, delete), row selection with a bulk bar, sortable
 * headers and real pages. Same visual language as the design's .chip / .rbtn.
 */
export const tableCss = `
.tb{flex-wrap:wrap;row-gap:8px}
.fchip{position:relative;display:inline-flex;align-items:center;gap:4px;border:1px solid var(--line,#ECE9E1);border-radius:9px;padding:0 8px 0 10px;height:32px;font-size:12px;font-weight:500;background:#fff;color:#3C3625;cursor:pointer}
.fchip select{appearance:none;-webkit-appearance:none;border:0;background:transparent;font:inherit;color:inherit;padding:0 2px;max-width:150px;field-sizing:content;cursor:pointer;outline:none}
.fchip.on{border-color:#005172;background:#EAF2F5;color:#004461}
.fchip:focus-within{border-color:#005172;box-shadow:0 0 0 3px rgba(0,81,114,.15)}
.btn .cnt{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#005172;color:#fff;font-size:12px;font-weight:700;margin-inline-start:4px}
.fpanel{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px 14px;padding:14px;margin:0 0 12px;border:1px solid #ECE9E1;border-radius:14px;background:#FBFAF7}
.fpanel label{display:flex;flex-direction:column;gap:4px;font-size:12px;color:#5D5C56;font-weight:600}
.fpanel select,.fpanel input{height:34px;border:1px solid #E2DED3;border-radius:9px;padding:0 10px;font:inherit;font-size:13px;color:#27251F;background:#fff}
.fpanel .fpa{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:6px;border-top:1px solid #ECE9E1}
.fpanel .vw{display:inline-flex;align-items:center;gap:2px;border:1px solid #E2DED3;border-radius:999px;background:#fff;font-size:12px}
.fpanel .vw button{all:unset;cursor:pointer;padding:5px 10px;border-radius:999px}
.fpanel .vw button:focus-visible{outline:2px solid #005172}
.fpanel .vw .vx{padding:5px 8px;color:#8E2A22}
.bulk{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:8px 12px;margin:0 0 10px;border-radius:12px;background:#EAF2F5;border:1px solid #C9DCE4;font-size:13px;color:#004461}
.bulk b{font-weight:700;margin-inline-end:6px}
.t th.cb,.t td.cb,.tp .t td.cb:first-child{width:36px;min-width:0;padding-inline:10px 0}
/* Text columns keep a readable width; the table scrolls sideways instead of squeezing them. */
.t td.ref+td{width:24%;min-width:170px}
/* Pages that lead with the title and put the ref second (IT: Issue, Ticket): the title gets the room. */
.t.tf td.ref+td{width:auto;min-width:0}
.t.tf td.cb+td{width:28%;min-width:180px}
/* Eight or more columns: tighter cells, so the row buttons stay in view. */
.tp .t.tf.many th,.tp .t.tf.many td{padding-inline:5px}
.t.tf.many td.cb+td{width:auto;min-width:120px}
.t.tf.many .rbtn{width:26px}
/* A page with one panel: the panel takes the full row, no empty half (design: IT Problems). */
.rgrid>.pn:only-child{grid-column:1/-1}
.t td.ref{font-size:13px}
.tp .t th,.tp .t td{padding-inline:8px}
.tp .t td.ra.acts{padding-inline:4px 8px}
.t td.ra.acts>.rbtn,.t td.ra.acts>button{margin-left:0}
.acts .rbtn{width:28px;height:28px}
.t input[type=checkbox]{width:16px;height:16px;accent-color:#005172;cursor:pointer;vertical-align:middle}
.t th.sortable{cursor:pointer;user-select:none;white-space:nowrap}
.t th.sortable:hover{color:#27251F}
.t th.sortable .si{display:inline-block;margin-inline-start:4px;opacity:.35;font-size:12px}
.t th.sortable[aria-sort=ascending] .si,.t th.sortable[aria-sort=descending] .si{opacity:1;color:#005172}
.t tr.sel td{background:#F2F7F9}
.t td.ra.acts{white-space:nowrap;width:1%}
.t td.ra.acts>.rbtn,.t td.ra.acts>button{display:inline-flex;justify-content:center;vertical-align:middle;margin-left:2px}
.t td.ref{white-space:nowrap}
.acts .rbtn{width:30px;height:30px;color:#5D5C56}
.acts .rbtn:hover{background:#F1EFE9;color:#27251F}
.acts .rbtn.del:hover{background:#F8E4E1;color:#8E2A22}
.acts .rbtn[aria-disabled=true]{opacity:.35;cursor:not-allowed}
.acts .rbtn:focus-visible{outline:2px solid #005172;outline-offset:1px}
.pg2 .pgs{display:flex;align-items:center;gap:8px}
.pg2 select{height:30px;border:1px solid #E2DED3;border-radius:8px;padding:0 6px;font:inherit;font-size:12.5px;background:#fff}
.undo{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:60;display:flex;align-items:center;gap:14px;padding:10px 12px 10px 16px;border-radius:12px;background:#27251F;color:#fff;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.2)}
.undo button{all:unset;cursor:pointer;font-weight:700;color:#F4C9A8;padding:4px 8px;border-radius:6px}
.undo button:focus-visible{outline:2px solid #F4C9A8}
/* Table / Cards / Board switch: the design draws it with spans, the ERP needs real buttons. */
.seg2 button{all:unset;cursor:pointer;padding:5px 11px;border-radius:8px;font-size:12px;color:#5a5750}
.seg2 button.on{background:#fff;color:#005172;font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.08)}
.seg2 button:focus-visible{outline:2px solid #005172}
.cfm{max-width:440px}
.cfm .mb p{font-size:14px;line-height:1.5;color:#3C3625;margin:0}
`;

/** Cards, Board, Calendar, Timeline and Heatmap views behind the design's view switch. */
export const viewCss = `
.wfs li:nth-last-child(n+7),.wfs li:nth-last-child(n+7)~li{min-width:0}
.k6{align-content:center;column-gap:8px}
.k6 .k6l{padding-right:6px;-webkit-line-clamp:3}
.btn:disabled{opacity:.55;cursor:not-allowed}
input:disabled,select:disabled,textarea:disabled{background:#F5F3EE;color:var(--mute);cursor:not-allowed}
.k6 .k6v.long{font-size:16px;line-height:1.55;white-space:normal}
.k6 .yoy{white-space:normal;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.fnote>svg{flex:none}
.fnote+.fg{margin-top:12px}
.clamp2{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;min-width:118px;overflow-wrap:anywhere}
.t.wide th.sortable{white-space:normal}
.tp .t.wide th,.tp .t.wide td{padding-inline:6px}
.t.wide .pgb{width:52px}
@media(max-width:560px){.row.k6row{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
.pv-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px}
.pv-card{cursor:pointer;display:flex;flex-direction:column;gap:12px;margin:0}
.pv-img{width:100%;height:150px;object-fit:cover;border-radius:10px;background:var(--line)}
.pv-card:hover{border-color:var(--ocean)}
.pv-card:focus-visible,.kc:focus-visible,.pv-lab:focus-visible,.pv-ev:focus-visible,.pv-cell:focus-visible{outline:2px solid var(--ocean);outline-offset:1px}
.pv-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.pv-top b{display:block;font-size:14px;line-height:1.35}
.pv-top small{font-size:12px;color:var(--mute)}
.pv-top .pill{flex:none}
.pv-card dl{margin:0;display:grid;gap:6px;font-size:13px}
.pv-card dl div{display:flex;justify-content:space-between;gap:12px}
.pv-card dt{color:var(--mute)}
.pv-card dd{margin:0;font-weight:500;text-align:end}
.pv-bar{display:flex;align-items:center;gap:10px;font-size:12px}
.pv-bar>div{flex:1;height:7px;border-radius:5px;background:var(--line);overflow:hidden}
.pv-bar i{display:block;height:100%;background:var(--ocean);border-radius:5px}
.kc{text-align:start}
.cday .pv-ev,.cday>span.pv-ev{all:unset;box-sizing:border-box;display:block;width:100%;padding:3px 6px;border-radius:6px;font-size:12px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cday button.pv-ev{cursor:pointer}
.cday{min-width:0}
.cg{grid-template-columns:repeat(7,minmax(0,1fr))}
.pv-ev.ok,.pv-cell.ok{background:#EDEFE0;color:var(--moss)}
.pv-ev.at,.pv-cell.at{background:#FBEBDD;color:#7A3B13}
.pv-ev.in,.pv-cell.in{background:#E3EFF4;color:#004461}
.pv-ev.cr,.pv-cell.cr{background:#F8E4E1;color:var(--crit)}
.pv-ev.nu,.pv-cell.nu,.pv-cell{background:#F1EFE9;color:#4A4841}
.pv-tl{overflow-x:auto}
.pv-tl-in{min-width:860px}
.pv-row{display:grid;grid-template-columns:230px 1fr;gap:14px;align-items:center;border-bottom:1px solid var(--line);min-height:46px}
.pv-row>div{position:relative;height:46px}
.pv-axis,.pv-axis>div{min-height:28px;height:28px}
.pv-axis small{position:absolute;top:7px;font-size:12px;color:var(--mute);white-space:nowrap}
.pv-lab{all:unset;display:block;min-width:0;padding:6px 0}
button.pv-lab{cursor:pointer}
.pv-lab b{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv-lab small{display:block;font-size:12px;color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv-row em{position:absolute;top:0;bottom:0;border-inline-start:2px dashed var(--sun)}
.pv-row i{position:absolute;top:15px;height:16px;border-radius:6px;background:var(--ocean);overflow:hidden}
.pv-row i.ok{background:var(--moss)}.pv-row i.at{background:var(--sun)}.pv-row i.cr{background:var(--crit)}.pv-row i.nu{background:#989488}
.pv-row i u{position:absolute;inset:0 auto 0 0;background:rgba(0,0,0,.28)}
.pv-row s{position:absolute;top:16px;width:13px;height:13px;margin-inline-start:-6px;transform:rotate(45deg);border-radius:3px;background:var(--ocean);border:2px solid #fff;box-shadow:0 0 0 1px var(--line)}
.pv-row s.ok{background:var(--moss)}.pv-row s.at{background:var(--sun)}.pv-row s.cr{background:var(--crit)}.pv-row s.nu{background:#989488}
.pv-heat{width:100%;border-collapse:separate;border-spacing:4px;font-size:13px}
.pv-heat th{font-size:12px;font-weight:600;color:var(--mute);text-align:center;padding:4px}
.pv-heat tbody th{text-align:start;color:var(--ink);font-size:13px;width:200px}
.pv-cell{all:unset;box-sizing:border-box;display:block;width:100%;min-height:40px;padding:10px 6px;border-radius:8px;text-align:center;font-weight:600;font-size:13px}
button.pv-cell{cursor:pointer}
/* Employee profile (Dec 2026) */
main>.head:has(.ep-av){flex-wrap:wrap!important}
main>.head:has(.ep-av)>.ht{flex:1 1 380px;min-width:0}
.ep-av{width:84px;height:84px;border-radius:24px;background:rgba(0,81,114,.10);color:var(--ocean);display:grid;place-items:center;font-size:26px;font-weight:800;position:relative;flex:none}
.ep-av img{width:100%;height:100%;object-fit:cover;border-radius:24px}
.ep-av button,.ep-av label{all:unset;box-sizing:border-box;position:absolute;right:-6px;bottom:-6px;width:32px;height:32px;border-radius:50%;background:#fff;border:1px solid var(--line);display:grid;place-items:center;color:var(--ocean);cursor:pointer}
.ep-av label:focus-within,.ep-av button:focus-visible{outline:2px solid var(--ocean);outline-offset:1px}
.ep-av input{position:absolute;inset:0;opacity:0;cursor:pointer}
.ep-con{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:8px;font-size:13px;font-weight:700}
.ep-con a{display:inline-flex;gap:6px;align-items:center;color:var(--ocean);text-decoration:none}
.ep-con a:hover{text-decoration:underline}
.pn.ep-facts{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));padding:14px 4px!important;margin:0 0 16px!important}
.ep-facts div{padding:2px 14px;border-inline-start:1px solid var(--line);min-width:0}
.ep-facts div:first-child{border:0}
.ep-facts small{display:block;font-size:12px;color:var(--mute);margin-bottom:5px}
.ep-facts b{display:block;font-size:13px;line-height:1.4;overflow-wrap:anywhere}
.pn.ep-todo{display:flex;align-items:center;gap:14px;padding:12px 16px!important;margin:0 0 16px!important}
.ep-todo .ep-bar{flex:0 0 230px;margin:0}
.ep-chips{display:flex;gap:8px;flex-wrap:wrap}
.ep-todo .ep-chips{margin-inline-start:auto;justify-content:flex-end}
.ep-bar{margin:0 0 12px;font-size:13px}
.ep-bar div{display:flex;justify-content:space-between;gap:10px;margin-bottom:6px}
.ep-bar i,.ep-ach i{flex:1;height:7px;min-width:60px;border-radius:5px;background:var(--line);overflow:hidden;display:block}
.ep-bar u,.ep-ach u{display:block;height:100%;background:var(--ocean);border-radius:5px}
.ep-bar u.at,.ep-ach u.at{background:var(--sun)}
.ep-bar u.cr,.ep-ach u.cr{background:var(--crit)}
.ep-ach{display:flex;gap:8px;align-items:center}
.tabs2.ep-tabs{margin-bottom:14px;background:#fff;border:1px solid var(--line);border-radius:16px;padding:0 8px}
.ep-tabs button{padding:11px 8px;font-size:13px;white-space:nowrap}
.ep-tabs button:focus-visible{outline:2px solid var(--ocean);outline-offset:-2px;border-radius:8px}
.ep-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:14px}
.ep-g>.pn{margin:0;min-width:0}
.ep-g .s2{grid-column:span 2}
.ep-g .s3{grid-column:1/-1}
.ep-pd{margin:0;display:grid;gap:11px;font-size:13px}
.ep-pd div{display:flex;justify-content:space-between;gap:12px}
.ep-pd dt{color:var(--mute);flex:none}
.ep-pd dd{margin:0;font-weight:700;text-align:end;overflow-wrap:anywhere;min-width:0}
.ep-pd dd.no{font-weight:400;color:var(--mute)}
.ep-tw{overflow-x:auto}
.ep-t{width:100%;border-collapse:collapse;font-size:13px}
.ep-t thead{display:table-header-group!important}
.ep-t tr{display:table-row!important}
.ep-t th{font-size:12px;font-weight:600;color:var(--mute);text-align:start;padding:8px 6px;border-bottom:1px solid var(--line);white-space:nowrap}
.ep-t td{padding:9px 6px;border-bottom:1px solid #F1EFE9;vertical-align:middle}
.ep-t tbody tr:last-child td{border:0}
.ep-t .n{text-align:end;white-space:nowrap}
.ep-l{list-style:none;margin:0;padding:0;display:grid;gap:12px;font-size:13px}
.ep-l.w{grid-template-columns:repeat(3,minmax(0,1fr))}
.ep-l li{display:flex;justify-content:space-between;gap:10px;align-items:center;min-width:0}
.ep-l li>div{min-width:0;overflow-wrap:anywhere}
.ep-l .pill{flex:none}
.ep-l small,.ep-org small{display:block;font-size:12px;color:var(--mute);margin-top:3px}
.ep-mini{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:14px}
.ep-mini div{background:#F5F3EE;border-radius:12px;padding:9px 4px;text-align:center;font-size:12px;color:#5D5C56}
.ep-mini b{display:block;font-size:17px;color:var(--ink);margin-bottom:2px}
.ep-tr{display:flex;gap:12px;align-items:flex-end;height:118px}
.ep-tr div{flex:1;text-align:center;font-size:12px;color:var(--mute)}
.ep-tr b{display:block;color:var(--ink);margin-bottom:4px}
.ep-tr i{display:block;border-radius:6px 6px 0 0;background:#B9CFD8;margin-bottom:6px}
.ep-tr div:last-child i{background:var(--ocean)}
.ep-org{display:grid;gap:12px;font-size:13px}
.ep-org>*{display:flex;gap:2px;align-items:center}
.ep-org .me{padding-inline-start:20px}
.ep-org .sub{padding-inline-start:40px}
.ep-org button{all:unset;display:flex;align-items:center;cursor:pointer}
.ep-org button:hover b{text-decoration:underline}
.ep-org button:focus-visible,.ep-lk:focus-visible{outline:2px solid var(--ocean);outline-offset:2px;border-radius:8px}
.ep-lk{all:unset;cursor:pointer;color:var(--ocean);font-weight:700;font-size:13px;display:inline-block;margin-top:13px}
.ep-lk:hover{text-decoration:underline}
.ph .ep-pa{margin-inline-start:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.ep-pick{max-height:300px;overflow:auto;margin-top:12px}
@media(max-width:1100px){.ep-g,.ep-l.w{grid-template-columns:minmax(0,1fr)}.ep-g .s2,.ep-g .s3{grid-column:auto}}
@media(max-width:900px){.pn.ep-facts{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:12px}.pn.ep-todo{flex-direction:column;align-items:stretch}.ep-todo .ep-bar{flex:none}.ep-todo .ep-chips{margin:0;justify-content:flex-start}}
/* The wide form with a side column (New request). */
.mdl.rq{width:min(1160px,100%);height:min(1000px,calc(100vh - 40px));overflow:hidden}
.rq>header{align-items:center;padding:16px 24px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.rq>header h2{margin:0;line-height:1.2}
.rq>header small,.rq-hp{font-size:12px;color:var(--mute)}
.rq>header>div{flex:1;min-width:170px}
.rq-ic{flex:none;width:40px;height:40px;border-radius:12px;background:rgba(0,81,114,.08);color:var(--ocean);display:grid;place-items:center}
.rq-b{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1fr) 320px}
.rq-m{padding:18px 24px;overflow:auto;display:flex;flex-direction:column;gap:14px}
.rq-m>*{flex:none}
.rq-s{background:#f7f6f2;border-inline-start:1px solid var(--line);padding:18px;overflow:auto;display:flex;flex-direction:column;gap:12px}
.rq-s section{border:1px solid var(--line);border-radius:14px;padding:16px;background:#fff;flex:none}
.rq h3{margin:0;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--mute)}
.rq hr{border:0;border-top:1px solid var(--line);margin:2px 0;width:100%}
.rq-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 16px;align-items:start}
.rq-g.t{grid-template-columns:repeat(3,minmax(0,1fr))}
.rq-g .wide{grid-column:1/-1}
.rq-hp{display:flex;gap:6px;align-items:center;margin:0}
.rq-hp i{width:8px;height:8px;border-radius:50%;background:var(--moss);flex:none}
.rq-hp span:last-child:not(:first-child){margin-inline-start:auto}
.rq-l{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:22px}
.rq-pk{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-height:42px;padding:8px 12px;border:1px solid #DAD7CB;border-radius:11px;background:#fff;font-size:14px;font-weight:700}
.rq-pk.e{color:var(--mute);font-weight:400}
.ff.bad .rq-pk,.ff.bad .rq-in{border-color:var(--crit)}
.rq-pk:focus-visible,.rq-ch:focus-visible,.rq-it:focus-visible,.rq-seg input:focus-visible+span,.rq .xb:focus-visible{outline:2px solid var(--ocean);outline-offset:2px}
.rq-pan{border:1px solid var(--ocean);border-radius:14px;padding:12px;background:#fff;display:grid;gap:10px}
.rq-pan .rq-ls{max-height:300px;overflow:auto;display:grid;gap:4px}
.rq-pan h4{margin:8px 0 2px;font-size:12px;color:var(--mute);display:flex;justify-content:space-between}
.rq-its{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
.rq-it{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:40px;padding:8px 12px;border:1px solid var(--line);border-radius:11px;font-size:13px;font-weight:700;overflow-wrap:anywhere}
.rq-it small{font-weight:400;font-size:12px;color:var(--mute);text-align:end}
.rq-it:hover,.rq-it.on{border-color:var(--ocean);background:rgba(0,81,114,.06)}
.rq-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.rq-ch{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;min-height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--line);font-size:12px;font-weight:700;background:#fff;max-width:100%}
button.rq-ch{cursor:pointer}
button.rq-ch:hover,.rq-ch.on{border-color:var(--ocean);background:rgba(0,81,114,.08);color:var(--ocean)}
.rq-seg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.rq-seg label{position:relative;display:block;cursor:pointer}
.ff .rq-seg input{position:absolute;inset:0;opacity:0;width:100%;min-height:0;height:100%;padding:0;cursor:pointer}
.rq-seg span{min-height:42px;border:1px solid var(--line);border-radius:12px;display:grid;place-items:center;font-size:13px;font-weight:700;color:#4a4944}
.rq-seg input:checked+span{color:var(--ocean);border-color:var(--ocean);background:rgba(0,81,114,.08)}
.rq-in{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:42px;border:1px solid #DAD7CB;border-radius:11px;padding:5px 8px;background:#fff}
.ff .rq-in select{flex:1 1 130px;width:auto;border:0;min-height:30px;padding:2px 4px;box-shadow:none;background:transparent}
.rq-in:focus-within{border-color:var(--ocean);box-shadow:0 0 0 3px rgba(0,81,114,.15)}
.rq-fs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.rq .drop{margin:0;flex-direction:row;justify-content:flex-start;text-align:start;gap:14px;background:#fbfaf6}
.rq .drop.over{border-color:var(--ocean);background:rgba(0,81,114,.06)}
.rq .drop b,.rq .drop small{display:block}
.rq .drop:focus-within{outline:2px solid var(--ocean);outline-offset:2px}
.ff .drop input{position:absolute;width:1px;height:1px;min-height:0;padding:0;opacity:0}
.rq-f{display:flex;align-items:center;gap:10px;border:1px solid var(--line);border-radius:14px;padding:10px 12px;font-size:13px;min-width:0}
.rq-f>i{flex:none;min-width:36px;height:34px;padding:0 5px;border-radius:9px;background:rgba(142,42,34,.09);color:var(--crit);display:grid;place-items:center;font:700 12px inherit;font-style:normal;font-size:12px;font-weight:700}
.rq-f div{flex:1;min-width:0;overflow-wrap:anywhere}
.rq-f small{display:block;font-size:12px;color:var(--mute)}
.rq-kv{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:5px 0}
.rq-kv span{color:var(--mute);flex:none}
.rq-kv b{text-align:end;overflow-wrap:anywhere;min-width:0}
.rq-t{display:block;margin:8px 0;font-size:15px;overflow-wrap:anywhere}
.rq-rt{list-style:none;margin:10px 0 0;padding:0}
.rq-rt li{display:flex;gap:12px;font-size:13px;line-height:1.35}
.rq-rt li>i{font-style:normal;display:flex;flex-direction:column;align-items:center}
.rq-rt u{text-decoration:none;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;background:rgba(0,81,114,.1);color:var(--ocean)}
.rq-rt li:first-child u{background:var(--ocean);color:#fff}
.rq-rt li:not(:last-child)>i:after{content:"";flex:1;width:2px;min-height:10px;background:var(--line)}
.rq-rt div{padding-bottom:10px;min-width:0;overflow-wrap:anywhere}
.rq-rt li:last-child div{padding:0}
.rq-rt small{display:block;font-size:12px;color:var(--mute)}
.rq-rt small.aw{color:#8a4519;font-weight:700}
.rq-bar{height:8px;border-radius:9px;background:var(--line);overflow:hidden;margin:10px 0 6px}
.rq-bar b{display:block;height:100%;background:var(--ocean);border-radius:9px}
.rq-ck{display:flex;gap:8px;align-items:center;font-size:13px;padding:4px 0}
.rq-ck u{width:18px;height:18px;border-radius:50%;border:2px solid #8b8778;display:grid;place-items:center;color:#fff;box-sizing:border-box;flex:none}
.rq-ck.y u{background:var(--moss);border-color:var(--moss)}
.rq .rnote{margin:0;align-items:center;flex-wrap:wrap}
.rq .rnote>span{flex:1 1 240px;overflow-wrap:anywhere}
.rq .rnote label{display:flex;gap:8px;align-items:center;font-weight:700;cursor:pointer;min-height:32px}
.rq .rnote input{width:18px;height:18px;accent-color:var(--ocean)}
.rq>footer>.rq-hp{margin-inline-end:auto}
@media(max-width:900px){.rq-b{display:block;overflow:auto}.rq-m,.rq-s{overflow:visible}.rq-s{border-inline-start:0;border-top:1px solid var(--line)}}
@media(max-width:600px){.rq-g,.rq-g.t,.rq-fs,.rq-its{grid-template-columns:minmax(0,1fr)}.rq-m{padding:16px}.rq>header,.rq>footer{padding:12px 16px}.rq>header>div{min-width:0;flex-basis:calc(100% - 60px)}.rq>header .btn{order:3}.rq-ic{display:none}.rq>footer>.rq-hp{flex-basis:100%}.rq>footer .btn{flex:1}.ov:has(>.rq){padding:0}.mdl.rq{height:100dvh;max-height:none;border-radius:0}}
`;
