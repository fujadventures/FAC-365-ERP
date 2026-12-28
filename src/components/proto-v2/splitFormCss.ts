/* Wide two-column form window (PageForm.side): fields on the left, a live
   summary panel on the right. Used by Organization · Requests (New request,
   approved by the owner on 28 Dec 2026). Only `.mdl.split` is touched, so
   every other form window keeps the design's look. */
export const splitFormCss = `
.mdl.split{width:min(1060px,100%)}
.mdl.split>header{padding:18px 24px 14px;border-bottom:1px solid var(--line)}
.mdl.split .mb.sb{display:flex;padding:0;overflow:hidden;flex:1;min-height:0}
.mdl.split .sm-main{flex:1;min-width:0;overflow-y:auto;padding:6px 24px 22px}
.mdl.split .sm-side{flex:none;width:318px;overflow-y:auto;padding:18px;display:flex;flex-direction:column;gap:12px;background:#F5F4EE;border-left:1px solid var(--line)}
.mdl.split fieldset+fieldset{border-top:1px solid var(--line);padding-top:6px}
.mdl.split legend{color:var(--sun);font-weight:800}
.mdl.split .ff input,.mdl.split .ff select,.mdl.split .ff textarea{background:#F5F4EE;border-color:var(--line);border-radius:12px}
.mdl.split .ff input:focus,.mdl.split .ff select:focus,.mdl.split .ff textarea:focus{background:#fff}
.mdl.split>footer .btn-primary{background:var(--ocean)!important;border-color:var(--ocean)!important;color:#fff!important;box-shadow:none!important;text-shadow:none}
.mdl.split>footer .btn-primary::before{display:none}
.mdl.split>footer .btn-primary:hover{background:var(--ocean-dk)!important;border-color:var(--ocean-dk)!important}
.mdl.split>footer{justify-content:flex-end}
.sf-hint{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:12px;color:#4a4944}
.sf-hint i{flex:none;width:8px;height:8px;border-radius:999px;background:var(--ocean)}
.sf-chips{display:flex;flex-wrap:wrap;gap:6px}
.sf-chip{display:inline-flex;align-items:center;min-height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--line);background:#fff;color:var(--ocean);font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.sf-chip:hover{background:#E1EAEF}
.sf-chip:focus-visible,.sf-seg button:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(0,81,114,.28)}
.sf-warn{display:flex;gap:8px;align-items:flex-start;padding:10px 12px;border-radius:12px;background:#F1EAC7;color:#7E5200;font-size:13px;line-height:1.5}
.sf-seg{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
.sf-seg button{min-height:42px;border-radius:12px;border:1px solid var(--line);background:#fff;color:#4a4944;font:inherit;font-size:13px;font-weight:600;cursor:pointer}
.sf-seg button:hover{background:#F5F4EE}
.sf-seg button[aria-pressed=true]{font-weight:800}
.sf-seg .low[aria-pressed=true]{background:#EEF0EA;border-color:var(--moss);color:var(--moss)}
.sf-seg .medium[aria-pressed=true]{background:#E1EAEF;border-color:var(--ocean);color:var(--ocean)}
.sf-seg .high[aria-pressed=true]{background:#F1EAC7;border-color:#7E5200;color:#7E5200}
.sf-seg .urgent[aria-pressed=true]{background:#F8DDD9;border-color:var(--crit);color:var(--crit)}
.sf-foot{display:flex;justify-content:space-between;gap:12px;font-size:12px;line-height:1.5;color:#5D5C56}
.sf-foot span:last-child{flex:none}
.sf-card{display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:14px;border:1px solid var(--line);background:#fff}
.sf-t{margin:0;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--sun)}
.sf-title{font-size:15px;font-weight:800;line-height:1.4;color:var(--ink);overflow-wrap:anywhere}
.sf-title.empty{color:#7a776c}
.sf-pills{display:flex;flex-wrap:wrap;gap:6px}
.sf-pill{display:inline-flex;padding:4px 10px;border-radius:999px;background:#E1EAEF;color:var(--ocean-dk);font-size:12px;font-weight:700}
.sf-pill.low{background:#EEF0EA;color:var(--moss)}.sf-pill.high{background:#F1EAC7;color:#7E5200}.sf-pill.urgent{background:#F8DDD9;color:var(--crit)}
.sf-facts{margin:0;display:flex;flex-direction:column;gap:8px;font-size:13px}
.sf-facts div{display:flex;justify-content:space-between;gap:10px}
.sf-facts dt{color:#5D5C56}
.sf-facts dd{margin:0;font-weight:700;text-align:end;overflow-wrap:anywhere}
.sf-route{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.sf-route li{display:flex;gap:12px}
.sf-rail{display:flex;flex-direction:column;align-items:center}
.sf-n{width:28px;height:28px;border-radius:999px;display:flex;align-items:center;justify-content:center;background:#E1EAEF;color:var(--ocean);font-size:12px;font-weight:800}
.sf-n.done{background:var(--ocean);color:#fff}
.sf-line{flex:1;width:2px;min-height:12px;background:var(--line)}
.sf-step{display:flex;flex-direction:column;gap:2px;padding-bottom:10px}
.sf-step b{font-size:13px;color:var(--ink)}
.sf-step span{font-size:12px;color:#5D5C56;line-height:1.45}
.sf-ready{display:flex;align-items:center;justify-content:space-between}
.sf-ready span{font-size:12px;font-weight:800;color:var(--ocean)}
.sf-bar{height:8px;border-radius:999px;background:var(--line);overflow:hidden}
.sf-bar span{display:block;height:100%;border-radius:999px;background:var(--ocean)}
.sf-checks{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:9px}
.sf-checks li{display:flex;align-items:center;gap:8px;font-size:13px;color:#7a776c}
.sf-checks li.ok{color:var(--ink)}
.sf-ck{flex:none;width:18px;height:18px;border-radius:999px;border:2px solid #C9C5B8;background:#fff;color:#fff;display:flex;align-items:center;justify-content:center}
.sf-checks li.ok .sf-ck{border-color:#1F6E43;background:#1F6E43}
@media (max-width:900px){.mdl.split .sm-side{display:none}}
@media (max-width:620px){.mdl.split .fg{grid-template-columns:1fr}.sf-seg{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
