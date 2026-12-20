/**
 * House button system (17 Dec 2026) for pages drawn inside a shadow root
 * (ProtoV2 / ProtoView). Mirrors src/styles/fac-ref-buttons.css: the approved
 * Home dashboard language — flat pills, Desert Sunset primary, white
 * secondary with a sand line, Excel/PDF tiles, Almarai 700.
 */
export const refButtonsCss = `
.btn{font-family:"Almarai",system-ui,sans-serif!important;border-radius:999px!important;font-weight:700!important;font-size:13px!important;letter-spacing:0;text-shadow:none!important;background-image:none!important}
.btn-sm,.btn-xs{font-size:12px!important}
.btn-primary,.btn-accent{color:#fff!important;background:#A85622!important;border-color:#A85622!important;box-shadow:none!important}
.btn-primary:hover,.btn-accent:hover{background:#8E4619!important;border-color:#8E4619!important}
.btn-secondary{color:#22201A!important;background:#fff!important;border-color:#E4E1D8!important;box-shadow:none!important}
.btn-secondary:hover{background:#F5F3EE!important;border-color:#D6D1C3!important}
.btn-ok,.btn-success{color:#fff!important;background:#4B471A!important;border-color:#4B471A!important;box-shadow:none!important}
.btn-danger{color:#A32A22!important;background:#fff!important;border-color:rgba(163,42,34,.35)!important;box-shadow:none!important}
.btn-icon{color:#22201A!important;background:#fff!important;border-color:#E4E1D8!important;box-shadow:none!important}
.btn-excel,.btn-pdf{color:#22201A!important;background:#fff!important;border-color:#E4E1D8!important;box-shadow:none!important}
.btn-excel svg{background:#4B471A!important;color:#fff!important;border-radius:999px}
.btn-pdf svg{background:#A32A22!important;color:#fff!important;border-radius:999px}
.btn .count.is-alert{color:#fff;background:#A85622}
.btn-primary .count{background:rgba(255,255,255,.22)!important;color:#fff!important}
.btn:focus-visible{outline:2px solid #005172!important;outline-offset:2px}
.seg .btn{background:transparent!important;color:#5F5B51!important;box-shadow:none!important;border-color:transparent!important}
.seg .btn.on,.seg .btn.is-active{color:#fff!important;background:#A85622!important}
.tabs2 button.on,.tabs2 span.on{color:#8E4619!important;border-color:#A85622!important}
.rbtn{min-height:34px!important;border-radius:999px!important;font-family:"Almarai",system-ui,sans-serif!important;font-weight:700!important;font-size:12px!important;color:#22201A!important;border:1px solid #E4E1D8!important;background:#fff!important;box-shadow:none!important}
.rbtn:hover{background:#F5F3EE!important;border-color:#D6D1C3!important}
.pn.act .ai2{background:rgba(255,255,255,.08)!important;border:1px solid rgba(255,255,255,.16)!important;color:#fff!important}
.pn.act .ai2 :is(b,small,span){color:#fff!important}.pn.act .ai2 small{opacity:.82}
.pn.act .ai2 .btn{background:#fff!important;color:#22201A!important;border-color:#fff!important}
.pn.act .ah a{color:#fff!important}
main > .head{flex-wrap:wrap!important;align-items:flex-end!important;row-gap:12px}
main > .head > .hf{margin-inline-start:auto!important;justify-content:flex-end!important;flex-wrap:wrap}
`;
