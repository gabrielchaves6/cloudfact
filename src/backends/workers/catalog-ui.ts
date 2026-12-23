export const CATALOG_STYLE = String.raw`<style>
/* Dark catalog controls. */
html,body,body *{scrollbar-width:none}
::-webkit-scrollbar{display:none}
#cf-tabs,#cf-bar,#cf-machines,.cf-note,#cf-toast{font-size:13px}
#cf-tabs,#cf-bar,.cf-places,.cf-tabs-link,.cf-place,.cf-row,.cf-host-head,.cf-host-actions,.cf-wrap{display:flex;align-items:center;gap:8px}
#cf-tabs{margin-right:auto;gap:4px}
@media(scripting:enabled){body[data-control="1"]:not(.cf-links-loaded) main .card[data-vis=private]{display:none!important}}
header:has(#cf-tabs) .brand{flex:none;margin-right:14px}
.cf-tabs-link,.cf-place,.cf-link,.cf-arch,.cf-button,.cf-item,.cf-iconbtn{font:inherit;color:inherit;cursor:pointer;border:0;background:none;padding:0;text-decoration:none}
.cf-tabs-link,.cf-button{gap:7px;padding:7px 11px;border:1px solid transparent;border-radius:8px;color:#a4a4a0;white-space:nowrap}
.cf-tabs-link[aria-current],.cf-button{background:#1c1c1c;border-color:#303030;color:var(--ink)}
.cf-tabs-link:hover,.cf-button:hover{background:#252525;color:var(--ink)}
.cf-count{color:#a8a8a2;font-size:12px;font-weight:400;font-variant-numeric:tabular-nums}
.cf-tabs-link[aria-current] .cf-count,.cf-place[aria-selected=true] .cf-count{color:#ddd}
#cf-bar{margin:0 28px 10px;border-bottom:1px solid var(--line);justify-content:space-between;flex-wrap:wrap;gap:8px}
.cf-places{gap:22px;max-width:100%;overflow-x:auto}
.cf-place{position:relative;flex:none;gap:7px;min-height:46px;white-space:nowrap;color:#a4a4a0}
.cf-place:hover,.cf-place[aria-selected=true]{color:var(--ink)}
.cf-place[aria-selected=true]{font-weight:500}
.cf-place[aria-selected=true]::after{content:"";position:absolute;inset:auto 0 0;height:2px;border-radius:2px 2px 0 0;background:currentColor}
#cf-bar .cf-place:focus-visible{outline-offset:-2px}
.cf-place svg,.cf-tabs-link svg,.cf-link svg,.cf-arch svg,.cf-iconbtn svg,.cf-button svg{display:block;flex:none}
.cf-state{position:relative}
#cf-filter-state{font-size:12.5px;min-height:32px;gap:10px;padding:5px 9px 5px 12px;background:#171717;color:#d5d5d1}
#cf-filter-state:hover,#cf-filter-state[aria-expanded=true]{border-color:#494947;background:#202020;color:var(--ink)}
#cf-filter-state svg{color:#aaa}
#cf-filter-state[aria-expanded=true] svg{transform:rotate(180deg)}
#cf-state-options{position:absolute;z-index:4;top:calc(100% + 6px);right:0;width:min(200px,calc(100vw - 32px));max-height:min(260px,65dvh);overflow:auto;overscroll-behavior:contain;padding:5px;background:#191919;border:1px solid #343434;border-radius:12px;box-shadow:0 12px 36px #0008,0 2px 6px #0004}
#cf-state-options [role=option]{display:flex;align-items:center;gap:10px;min-height:36px;border-radius:7px;padding:7px 10px;color:#c7c7c2;cursor:pointer;outline:none}
#cf-state-options [role=option]:is(:hover,:focus-visible){background:#2b2b2b;color:var(--ink)}
#cf-state-options [role=option]:focus-visible{box-shadow:inset 0 0 0 1px #767672}
#cf-state-options [aria-selected=true]{color:var(--ink);font-weight:500}
#cf-state-options [role=option] svg{margin-left:auto;visibility:hidden}
#cf-state-options [aria-selected=true] svg{visibility:visible}
.cf-row{flex-wrap:wrap}
.cf-health{display:inline-flex;align-items:center;gap:5px;font:inherit;font-size:11.5px;line-height:1.4;padding:2px 7px;border-radius:6px;background:#252525;color:#bdbdb9;white-space:nowrap}
.cf-health::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
[data-health=expired] .cf-health,#cf-renew-all{background:#302719;border-color:#524023;color:#efd19a}
[data-health=unavailable] .cf-health{color:#ffb7af;background:#342422}
.cf-health[hidden],.card .cf-renew[hidden],.card .actions button[hidden]{display:none!important}
.cf-renew{color:#efd19a}
.cf-renew:disabled,.card [data-power]:disabled{cursor:default;opacity:.55}
body.list #cloudfacts .actions .cf-renew{grid-column:2;grid-row:1}
#cf-renew-all{font-size:12.5px;min-height:31px;padding:5px 10px}
#cf-refresh{position:relative;width:36px;height:36px;flex:none;padding:0;color:#c7c7c2;background:transparent;border-color:transparent}
#cf-refresh:is(:hover,:focus-visible){background:#1c1c1c;border-color:#303030;color:var(--ink)}
#cf-refresh:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
#cf-refresh svg{width:18px;height:18px}
#cf-refresh::after{content:attr(aria-label);position:absolute;right:calc(100% + 7px);top:50%;transform:translateY(-50%);font-size:12px;font-weight:400;line-height:1.5;padding:5px 9px;border:1px solid #393939;border-radius:7px;background:#222;color:var(--ink);box-shadow:0 4px 14px #0006;pointer-events:none;visibility:hidden}
#cf-refresh:focus-visible::after{visibility:visible}
@media(hover:hover){#cf-refresh:hover::after{visibility:visible;transition:visibility 0s .25s}}
#cf-refresh[aria-busy=true] svg,#cf-bar [aria-busy=true] svg,.cf-renew[aria-busy=true] svg{animation:cf-spin 1s linear infinite}
@keyframes cf-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){#cf-refresh[aria-busy=true] svg,#cf-bar [aria-busy=true] svg,.cf-renew[aria-busy=true] svg{animation:none}}
#cf-bar .cf-reset{font-size:12px;color:var(--muted)}
.cf-note{margin:1px 28px 10px;color:#b8b8b2}
.cf-note.is-error{color:#ffb2a5}
#cf-tabs a:focus-visible,#cf-bar button:focus-visible,.cf-arch:focus-visible,.cf-link:focus-visible,#cf-machines :focus-visible,#cf-toast button:focus-visible{outline:2px solid #d6d6d0;outline-offset:2px}
.cf-arch,.cf-iconbtn{padding:4px;border-radius:5px;color:#9c9c97;display:inline-grid;place-items:center;line-height:1}
.cf-arch:hover,.cf-iconbtn:hover{background:#292929;color:var(--ink)}
.cf-arch:disabled,.cf-button:disabled{opacity:.5;cursor:default}
.cf-button{display:inline-flex;justify-content:center;align-items:center;min-height:34px}
.cf-button.primary{color:#161616;background:var(--ink);font-weight:500}
.cf-button.primary:hover{background:#ddd}
#cloudfacts .card .actions:has(.cf-arch){grid-template-columns:24px 24px 34px 24px 24px}
#cloudfacts .actions .cf-arch{grid-column:4;grid-row:1}
body.list #cloudfacts .actions>[data-remove]{grid-column:5}
body.list #cloudfacts .actions>[data-creds]{grid-column:1/-1;grid-row:2}
.card .title a:has(.cf-favicon){display:flex;align-items:center;gap:10px;min-width:0}
.cf-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.cf-favicon{width:20px;height:20px;border-radius:5px;flex:none;display:grid;place-items:center;overflow:hidden;background:var(--cf-tint,#252525);color:var(--cf-fg,#ccc);position:relative;font-size:10px;font-weight:500;letter-spacing:.01em;line-height:1}
.cf-favicon::before{content:attr(data-monogram)}
.cf-favicon img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.cf-favicon.loaded{background:none}
.cf-favicon.loaded::before{content:none}
.card.off .cf-favicon{opacity:.6}
.cf-link{color:#adada8;display:inline-flex;align-items:center;gap:5px;font-size:12.5px;text-align:left;border-radius:3px}
.cf-link:hover{color:#fff;text-decoration:underline;text-underline-offset:3px}
.cf-exclude,.cf-exclude-group,body.cf-machines-open>nav,body.cf-machines-open>footer,body.cf-machines-open #cf-bar,body.cf-machines-open .cf-note,body.cf-machines-open #q,body.cf-machines-open #cf-refresh,body.cf-custom-empty #empty,#cf-top [hidden],#cf-machines [hidden],#cf-extra-empty[hidden],#cf-toast[hidden],#cf-machines[hidden]{display:none!important}
#cf-extra-empty{grid-column:1/-1;text-align:center;padding:56px 10px;color:var(--muted)}
#cf-toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;max-width:calc(100vw - 28px);width:max-content;padding:11px 14px;border:1px solid #444;border-radius:11px;color:#f5f5ef;background:#222;box-shadow:0 6px 28px #0008;z-index:10}
#cf-toast [data-undo]{color:#ecede8;text-decoration:underline;text-underline-offset:3px}
#cf-machines{margin:10px auto 52px;padding:0 28px;max-width:1230px}
#cf-machines h2,#cf-machines h3,#cf-machines p{margin:0;text-transform:none;letter-spacing:normal}
#cf-machines h2{color:var(--ink);font-weight:500;font-size:24px}
#cf-machines h3{font-size:16px;font-weight:500;line-height:1.3;overflow-wrap:anywhere}
#cf-machines p,#cf-machines small{color:#a7a7a1;font-size:13px;line-height:1.55}
#cf-machines .cf-section{display:flex;align-items:center;justify-content:space-between;gap:14px;margin:24px 0 16px}
#cf-machines .cf-feedback{color:#ffb8ae;min-height:0}
.cf-hosts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px;align-items:start}
.cf-host{border:1px solid #2e2e2e;background:var(--surface);padding:18px;border-radius:14px;min-width:0}
.cf-host-head{gap:12px;align-items:flex-start}
.cf-host-icon{border:1px solid #353535;border-radius:11px;background:#202020;display:grid;place-items:center;width:40px;height:40px;flex:none}
.cf-host-icon svg{width:21px;height:21px}
.cf-badge,.cf-host-status{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:#a6a6a0}
.cf-host-status::before{content:"";width:7px;height:7px;border-radius:50%;background:#777}
.cf-live{color:#9ed0b0}
.cf-live::before{background:#78c095}
.cf-badge{background:#232b25;color:#b9ddc2;padding:3px 8px;border-radius:6px;white-space:nowrap;margin-left:auto}
.cf-host .cf-wrap,.cf-host-actions{flex-wrap:wrap}
#cf-machines .cf-desc{margin:14px 0}
#cf-machines .cf-cap{color:#dbdcd5;display:flex;align-items:flex-start;gap:7px;font-size:13px;padding:2px 0}
.cf-cap svg{flex:none;margin-top:2px;color:#8bbc9b}
.cf-host-actions{margin-top:16px;gap:6px}
.cf-host details{border-top:1px solid #303030;padding-top:13px;margin-top:16px}
.cf-host summary,#cf-machines .cf-help summary{cursor:pointer;color:#d7d7cf}
.cf-host summary:hover,#cf-machines .cf-help summary:hover{color:white}
.cf-item{display:flex;align-items:center;text-align:left;width:100%;gap:9px;margin-top:7px;padding:6px;border-radius:6px}
.cf-item:hover{background:#212121}
.cf-item .cf-count{margin-left:auto;white-space:nowrap}
#cf-machines .cf-help{margin-top:20px;padding:15px 18px;border:1px solid var(--line);border-radius:12px}
#cf-machines .cf-help p{margin-top:12px}
#cf-machines .cf-help code{display:block;overflow-wrap:anywhere;white-space:pre-wrap;margin:10px 0;color:#e2e2db}
@media(max-width:1190px){header:has(#cf-tabs){flex-wrap:wrap;gap:9px}#cf-tabs{order:5;flex-basis:100%}header:has(#cf-tabs) .brand{flex:1;margin:0}}
@media(max-width:760px){
 #cf-bar{border-bottom:0;gap:10px}
 #cf-bar .cf-row{width:100%;justify-content:flex-end}
 #cf-bar .cf-row:not(:has(> :not([hidden]))){display:none}
 #cf-bar .cf-reset{margin-right:auto}
 .cf-places{width:100%;border-bottom:1px solid var(--line)}
 #cf-state-options [role=option]{min-height:42px}
}
@media(max-width:650px){
 #cf-machines{padding-left:16px;padding-right:16px}
 #cf-bar,.cf-note{margin-left:16px;margin-right:16px}
 .cf-tabs-link{padding:7px 9px;gap:5px;font-size:12px}
 #cf-tabs{gap:2px;overflow:auto}
 .cf-places{gap:clamp(10px,3vw,20px);justify-content:space-between}
 .cf-place{font-size:12px;gap:5px;min-height:42px}
 #cf-machines .cf-section{align-items:flex-start;flex-wrap:wrap}
}
@media(max-width:450px){
 header:has(#cf-refresh){grid-template-columns:minmax(0,1fr) auto auto}
 #cf-tabs{grid-column:1/-1;grid-row:3;width:100%}
 #cf-tabs .cf-tabs-link{padding:7px 6px}
 #cf-tabs svg{width:14px}
 body.cf-machines-open #cf-profile{grid-column:3;grid-row:1}
 body.cf-machines-open #cf-tabs{grid-row:2}
 .cf-host{padding:15px}
}
@media(max-width:380px){#cf-tabs svg,.cf-place:not([data-place=all]) svg{display:none}}

button.cf-favicon{border:0;padding:0;cursor:pointer;outline:0;box-shadow:0 0 0 1px #ffffff0a}
button.cf-favicon:hover,button.cf-favicon:focus-visible{box-shadow:0 0 0 2px #151515,0 0 0 3px #aaa}
.card .title:has(.cf-favicon){overflow:visible;gap:10px}
.card .title:has(.cf-favicon)>a{min-width:0}
#cloudfacts .actions .cf-arch[hidden]{display:none}
.cf-highlight{background:#292927}
.cf-default{padding:15px 18px;border:1px solid #313130;border-radius:12px;background:#161616;display:flex;align-items:center;gap:7px 18px;flex-wrap:wrap;margin:14px 0}
.cf-default p{width:100%}
.cf-default>div{font-size:14px;font-weight:500}
.cf-default button{color:#c0dcca}
.cf-default button:disabled{color:#888}
#cf-picker{color:var(--ink,#f5f5ef);background:#151515;border:1px solid #383836;border-radius:18px;width:min(422px,calc(100vw - 24px));max-height:calc(100dvh - 32px);padding:23px;font:inherit;box-shadow:0 16px 80px #0008;text-align:left;overscroll-behavior:contain;box-sizing:border-box}
#cf-picker::backdrop{background:#000a;backdrop-filter:blur(4px)}
body:has(#cf-picker[open]){overflow:hidden}
#cf-picker p,#cf-picker h2,#cf-picker h3{margin:0;line-height:1.45;letter-spacing:normal;text-transform:none}
#cf-picker p{font-size:12.5px;color:#aaa9a4}
#cf-picker h2{color:var(--ink);font-size:17px;font-weight:500}
#cf-picker h3{font-size:13px;font-weight:500;margin:20px 0 10px}
#cf-picker :focus-visible{outline:2px solid #fff;outline-offset:2px}
#cf-picker .cf-favicon{width:32px;height:32px;border-radius:8px;font-size:13px}
.cf-picker-head,.cf-original,.cf-picker-actions{display:flex;gap:12px;align-items:center}
.cf-picker-head>div{min-width:0;flex:1}
#cf-picker .cf-picker-head .cf-favicon{width:44px;height:44px;font-size:17px;border-radius:11px}
#cf-picker .cf-original,#cf-picker .cf-swatch{cursor:pointer;appearance:none;background:#1c1c1b;color:inherit;font:inherit;border:1px solid #333332;border-radius:11px;padding:12px;text-align:left}
#cf-picker .cf-original{width:100%;margin-top:20px}
#cf-picker .cf-original strong{font-weight:500;font-size:14px}
#cf-picker .cf-original p{margin-top:2px;font-size:12px}
#cf-picker .cf-tick{margin-left:auto;width:17px;height:17px;flex:none;border:1px solid #62625f;border-radius:50%;display:grid;place-items:center}
#cf-picker .cf-tick svg{width:13px;height:13px;visibility:hidden}
#cf-picker .cf-original[aria-pressed=true] .cf-tick{color:#141414;background:#d9ebdc;border-color:#d9ebdc}
#cf-picker .cf-original[aria-pressed=true] .cf-tick svg{visibility:visible}
#cf-picker .cf-symbols{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:7px}
#cf-picker .cf-swatch{padding:7px;display:grid;place-items:center;aspect-ratio:1;min-width:0}
#cf-picker .cf-swatch img{width:100%;height:auto;display:block;pointer-events:none}
#cf-picker .cf-original:hover,#cf-picker .cf-swatch:hover{background:#262625;border-color:#5d5d5a}
#cf-picker [aria-pressed=true]{background:#202823;border-color:#87a38d}
#cf-picker .cf-upload{width:100%;margin-top:10px;font-size:13px}
#cf-picker .cf-picker-hint{margin-top:12px}
#cf-picker .cf-picker-error:not(:empty){color:#f7ab99;margin-top:10px}
.cf-picker-actions{justify-content:flex-end;padding-top:17px;border-top:1px solid #30302e;margin-top:18px;font-size:13px}
.cf-picker-actions button{min-width:86px}
@media(max-width:1000px){
 body.list:has(#cf-tabs) main{display:block;overflow:visible}
 body.list:has(#cf-tabs) .table-head{display:flex;flex-wrap:wrap;gap:3px 12px;padding:0}
 body.list #cloudfacts{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
 body.list #cloudfacts .card{display:block;min-width:0;padding:14px}
 body.list #cloudfacts .meta{display:flex;flex-wrap:wrap;gap:9px 12px}
 body.list #cloudfacts .title{width:100%;font-size:15px}
 body.list #cloudfacts .summary{width:100%;display:flex;flex-wrap:wrap;gap:8px 12px}
 body.list #cloudfacts .cell-origin{order:-1}
 body.list #cloudfacts .when{order:2;font-size:12px}
 body.list #cloudfacts .actions{display:flex;align-items:center;flex-wrap:wrap;gap:9px;order:3;margin-left:auto}
 body.list #cloudfacts .meta>:is(.confirm,.creds,.project-editor,.power-msg,.hintline){order:4;width:100%}
 body.list #cloudfacts .meta .no-project{display:none}
 .column-filter-box{max-width:calc(100vw - 32px)}
 .cf-tabs-link{min-height:32px}
}
@media(max-width:390px){#cf-picker{padding:18px}#cf-picker .cf-swatch{padding:5px}#cf-picker .cf-symbols{gap:5px}}
@media(max-width:600px){
 body.list:has(#cf-tabs) main{padding-left:16px;padding-right:16px}
 #cf-tabs{max-width:100%}
 .cf-tabs-link{padding-left:6px;padding-right:6px}
 body.list #cloudfacts .actions :is(.cf-arch,[data-remove],[data-copy],[data-project-edit]){min-width:28px;min-height:30px}
}
@media(max-width:520px){
 #cf-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));overflow:visible}
 #cf-tabs .cf-tabs-link{flex-direction:column;justify-content:center;gap:2px;min-height:44px;padding:5px 0;font-size:clamp(11px,3.1vw,12px)}
 #cf-tabs svg{display:none}
 #cf-tabs .cf-count{font-size:11px}
}
#cf-machines .cf-item{scroll-margin-top:158px}
#cf-tabs a:hover{color:var(--ink)}

</style>`;

export const CATALOG_UI = String.raw`<script>
(() => {
'use strict';
const one=(s,root=document)=>root.querySelector(s), many=(s,root=document)=>[...root.querySelectorAll(s)];
const header=one('body>header'), main=one('body>main');
if(!header || !main || !one('#q') || !one('header .tools') || one('#cf-tabs'))return;
const draw={
 all:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 expired:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
 archive:'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
 restore:'M3 3h18v4H3zM5 7v14h14V7M12 17v-7m-3 3 3-3 3 3',
 machines:'M3 4h18v6H3zM3 14h18v6H3zM6 7h.1M6 17h.1',
 cloudflare:'M6.5 18.5a4.5 4.5 0 0 1-.6-8.96A6.2 6.2 0 0 1 18 10a4.3 4.3 0 0 1-.5 8.5z',
 vm:'M3 4h18v13H3zM8 21h8M12 17v4',
 ssh:'M5 6l6 6-6 6M13 18h7',
 down:'m6 9 6 6 6-6',
 close:'M6 6l12 12M18 6 6 18',check:'m5 12 4 4L19 6',refresh:'M21 12a9 9 0 1 1-3-6.7l3 3M21 3v5.5h-5.5',
 unknown:'M9 8a3 3 0 1 1 4 2.8c-1 .5-1 1.2-1 2.2m0 4h.1M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0'
};
const icon=k=>'<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+draw[k]+'"/></svg>';
function el(tag,cls,text){
 const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;
}
function button(cls,text,click){
 const b=el('button',cls,text);b.type='button';b.onclick=click;return b;
}
function label(n,text){n.title=text;n.setAttribute('aria-label',text);return n}
const items=()=>many('main .card[data-name]');
const tabs=el('div','','');tabs.id='cf-tabs';tabs.setAttribute('role','navigation');tabs.setAttribute('aria-label','CloudFacts');
const sections={catalog:['all','Catálogo'],expired:['expired','Expirados'],archive:['archive','Arquivados'],machines:['machines','Máquinas']};
for(const [id,[symbol,title]] of Object.entries(sections)){
 const a=el('a','cf-tabs-link');a.href='#'+id;a.dataset.tab=id;a.innerHTML=icon(symbol)+title+' <span class="cf-count"></span>';tabs.append(a);
}
header.insertBefore(tabs,one('.tools',header));
const top=el('div');top.id='cf-top';header.after(top);
const bar=el('div');bar.id='cf-bar';
bar.innerHTML='<div class="cf-places" role="tablist" aria-label="Hospedagem"></div><div class="cf-row"><button class="cf-link cf-reset" hidden>Limpar filtros</button></div>';
const places=one('.cf-places',bar);
const results=el('div');results.id='cf-results';results.setAttribute('role','tabpanel');
main.before(results);results.append(main);
const note=el('div','cf-note');note.hidden=true;
const warning=el('div','cf-note is-error');warning.hidden=true;warning.setAttribute('role','status');
const machines=el('div');machines.id='cf-machines';machines.hidden=true;
const empty=el('p');empty.id='cf-extra-empty';empty.hidden=true;main.append(empty);
top.append(bar,warning,note,machines);
const toast=el('div');toast.id='cf-toast';toast.hidden=true;toast.setAttribute('role','status');document.body.append(toast);
let timer;
function inform(message,undo){
 clearTimeout(timer);toast.replaceChildren(el('span','',message));toast.hidden=false;
 if(undo){const b=button('cf-link','Desfazer',()=>{toast.hidden=true;undo()});b.dataset.undo='';toast.append(b)}
 const close=label(button('cf-iconbtn','',()=>toast.hidden=true),'Fechar');close.innerHTML=icon('close');toast.append(close);
 timer=setTimeout(()=>{toast.hidden=true},undo?8000:5500);
}
const originFilter=one('[data-filter="origin"]'), query=one('#q');
const resetLinks=button('cf-button','',()=>renewVisible());resetLinks.id='cf-renew-all';resetLinks.hidden=true;
const reload=button('cf-button','',()=>checkLinks(true));reload.id='cf-refresh';reload.innerHTML=icon('refresh');
reload.setAttribute('aria-label','Atualizar');query.after(reload);
const states={all:'Todos os links',on:'Links ligados',off:'Links desligados',unavailable:'Indisponíveis',unknown:'Sem confirmação'};
const stateMenu=el('div','cf-state');
const state=button('cf-button','',()=>options.hidden?openState():closeState());
state.id='cf-filter-state';state.setAttribute('aria-haspopup','listbox');state.setAttribute('aria-expanded','false');
const options=el('div');options.id='cf-state-options';options.hidden=true;
options.setAttribute('role','listbox');options.setAttribute('aria-label','Estado do link');
state.setAttribute('aria-controls',options.id);
stateMenu.append(state,options);one('.cf-row',bar).append(resetLinks,stateMenu);
for(const [value,title] of Object.entries(states)){
 const option=el('div','',title);option.tabIndex=-1;option.dataset.value=value;option.setAttribute('role','option');
 option.insertAdjacentHTML('beforeend',icon('check'));
 option.onclick=()=>{setState(value);closeState(true);render()};
 options.append(option);
}
function setState(value){
 state.value=value;state.textContent=states[value];state.insertAdjacentHTML('beforeend',icon('down'));
 state.setAttribute('aria-label','Estado do link, '+states[value]);
 for(const option of options.children)option.setAttribute('aria-selected',String(option.dataset.value===value));
}
function openState(){
 options.hidden=false;state.setAttribute('aria-expanded','true');
 one('[aria-selected=true]',options).focus();
}
function closeState(restore=false){
 options.hidden=true;state.setAttribute('aria-expanded','false');
 if(restore)state.focus();
}
setState('all');
stateMenu.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!options.hidden){e.preventDefault();closeState(true);return}
 if(e.target===state){
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();openState()}
  return;
 }
 if(e.key==='Enter'||e.key===' '){e.preventDefault();e.target.click();return}
 const list=[...options.children], i=list.indexOf(e.target);
 const next={ArrowDown:Math.min(i+1,list.length-1),ArrowUp:Math.max(i-1,0),Home:0,End:list.length-1}[e.key];
 if(next!==undefined){e.preventDefault();list[next].focus()}
});
function dismissState(e){if(!options.hidden&&!stateMenu.contains(e.target))closeState()}
document.addEventListener('click',dismissState);
document.addEventListener('focusin',dismissState);
const links=new WeakMap(),renewing=new Set();
let refreshing=false,batch=false,linksLoaded=false,linksVerified=false,expiryTimer;
const locations={all:'Todos',cloudflare:'Cloudflare',vm:'VM',ssh:'SSH',unknown:'Outro'};
let place=originFilter?.value==='*'?'all':originFilter?.value||'all', mode='catalog', archiveReady=false, archiveFailed=false;
let allowed=new Set(), archived=new Set(), inventory=null, machineError=false, checking=false, saving=false;
let pendingPicker=null;
const activeWrites=new Set();
const loc=card=>card.dataset.origin||'unknown';
const hasExpired=card=>Date.parse(links.get(card)?.expiresAt)<=Date.now();
function sectionFor(card){
 if(archived.has(card.dataset.name))return 'archive';
 if(!linksLoaded&&card.dataset.vis==='private')return 'pending';
 return hasExpired(card)?'expired':'catalog';
}
function watchExpiry(){
 clearTimeout(expiryTimer);
 const now=Date.now();
 const next=items().reduce((soonest,card)=>{
  const at=Date.parse(links.get(card)?.expiresAt);
  return at>now?Math.min(soonest,at):soonest;
 },Infinity);
 if(Number.isFinite(next))expiryTimer=setTimeout(()=>{render();watchExpiry()},Math.min(next-now+1,2147483647));
}
function status(card){
 const live=links.get(card);
 if(card.classList.contains('off')||live?.state==='stopped')return 'off';
 if(live?.state==='unavailable')return 'unavailable';
 if(hasExpired(card))return 'expired';
 if(live?.state==='unknown'||(card.dataset.switch!=='1'&&!live))return 'unknown';
 return 'on';
}
async function request(route,body) {
 const resp=await fetch('/.cloudfact/'+route,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',headers:{'x-cloudfact':'1',...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 const data=await resp.json().catch(()=>({}));
 if(!resp.ok) throw Error(resp.status===401?'Sua sessão expirou. Atualize a página.':data.message||'Não foi possível salvar. Tente novamente.');
 return data;
}
const colors=[['#28253b','#c6bcfd'],['#213239','#96d8e3'],['#382a21','#e4bc94'],['#26342e','#9edab4'],['#362530','#e3a8c3'],['#202f47','#a9c7ef']];
function paint(node,name,src) {
 const hash=[...name].reduce((v,c)=>(v*31+c.charCodeAt(0))>>>0,0);
 const pair=colors[hash%colors.length];
 node.classList.remove('loaded');node.replaceChildren();
 node.style.setProperty('--cf-fg',pair[1]);node.style.setProperty('--cf-tint',pair[0]);
 node.dataset.monogram=name.split(/[-_.]+/).map(w=>w[0]).join('').slice(0,2).toUpperCase()||'?';
 if(!src || !/^data:image\/(png|jpeg|webp|gif|x-icon|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(src))return;
 const img=el('img');img.alt='';img.onload=()=>{if(img.parentNode===node)node.classList.add('loaded')};img.onerror=()=>img.remove();
 node.append(img);img.src=src;
}
const nativeIcon=c=>inventory?.icons?.[c.dataset.name]||inventory?.icons?.['project:'+c.dataset.project];
const chosen=c=>inventory?.selected?.[c.dataset.name];
const currentIcon=c=>chosen(c)||nativeIcon(c);
const count=(root,n)=>one('.cf-count',root).textContent=n;
function go(target){
 if(location.hash==='#'+target) showSection();
 else location.hash=target;
}
const setPlace=v=>{
 place=v;
 if(originFilter) {originFilter.value=v==='all'?'*':v;originFilter.dispatchEvent(new Event('change',{bubbles:true}))}
 render();
};
for(const [id,title] of Object.entries(locations)){
 const b=button('cf-place','',()=>setPlace(id));b.dataset.place=id;
 b.id='cf-place-'+id;b.setAttribute('role','tab');b.setAttribute('aria-controls',results.id);
 b.innerHTML=icon(id)+(id==='all'?'':title)+' <span class="cf-count"></span>';
 places.append(b);
}
places.addEventListener('keydown',e=>{
 const visible=many('[role=tab]:not([hidden])',places), i=visible.indexOf(e.target);
 const next={ArrowRight:(i+1)%visible.length,ArrowLeft:(i+visible.length-1)%visible.length,Home:0,End:visible.length-1}[e.key];
 if(i<0||next===undefined)return;
 e.preventDefault();visible[next].focus();visible[next].click();
});
function clearFilters(){
 query.value='';query.dispatchEvent(new Event('input',{bubbles:true}));
 for(const field of many('[data-filter]')){
  field.value=field.tagName==='INPUT'?'':'*';
  field.dispatchEvent(new Event(field.tagName==='INPUT'?'input':'change',{bubbles:true}));
 }
 const all=one('body>nav button[data-project="*"]');if(all)all.click();
 setState('all');place='all';render();
}
one('.cf-reset',bar).onclick=clearFilters;
originFilter?.addEventListener('change',()=>{place=originFilter.value==='*'?'all':originFilter.value;render()});
function jump(card){
 clearFilters();query.value=card.dataset.name;query.dispatchEvent(new Event('input',{bubbles:true}));
 const target=sectionFor(card);
 go(target==='pending'?'catalog':target);
}
function setupCard(card) {
 const name=card.dataset.name, title=one('.title',card), actions=one('.actions',card);
 const anchor=one('.title a',card);
 if(!anchor||!actions)return;
 const favicon=label(button('cf-favicon','',()=>pickIcon(card)),'Escolher ícone de '+name);
 title.prepend(favicon);
 const tag=el('span','cf-health');tag.hidden=true;title.append(tag);
 const renew=label(button('cf-iconbtn cf-renew','',()=>renewOne(card)),'Renovar link de '+name);
 renew.innerHTML=icon('refresh');renew.hidden=true;actions.prepend(renew);
 anchor.addEventListener('click',e=>{
  if(status(card)==='expired'){e.preventDefault();inform('Link expirado. Clique em renovar para gerar outro.');renew.focus();}
 });
 paint(favicon,name,currentIcon(card));
 const move=button('cf-arch','',()=>toggleArchive(card,!archived.has(name)));
 move.hidden=true;actions.insertBefore(move,one('[data-remove]',actions));
 const where=one('.cell-origin',card);
 const link=button('cf-link','',()=>showHost(card));
 link.dataset.hostFor=name;
 if(where){link.append(...where.childNodes);where.append(link)}
 else {link.innerHTML=icon(loc(card))+locations[loc(card)];one('.sub',card)?.append(link)}
 label(link,'Ver onde '+name+' está hospedado');
}
function paintStatus(card){
 const tag=one('.cf-health',card);
 if(!tag)return;
 const live=links.get(card), kind=status(card), name=card.dataset.name;
 const text={off:'Desligado',expired:'Expirado',unavailable:'Indisponível',unknown:'Sem confirmação'}[kind]||'';
 const title=live?.state==='stopped'?'O túnel está parado na máquina de origem.':
   kind==='unavailable'?'A máquina não conseguiu alcançar o serviço.':
   live?.expiresAt?(kind==='expired'?'Expirou em ':'Válido até ')+new Date(live.expiresAt).toLocaleString('pt-BR'):text;
 if(card.dataset.health!==kind){
  card.dataset.health=kind;tag.hidden=!text;tag.textContent=text;
 }
 tag.title=title;
 const copy=one('.actions [data-copy]',card), renew=one('.cf-renew',card);
 const expired=kind==='expired';
 if(copy)copy.hidden=expired;
 renew.hidden=!expired;
 renew.disabled=batch||refreshing||renewing.has(card);
 renew.setAttribute('aria-busy',String(renewing.has(card)));
 if(expired)renew.title='Renovar link de '+name+' · '+title;
 const power=one('[data-power]',card);
 if(power){
  const stopped=live?.state==='stopped'||live?.state==='unavailable';
  if(stopped){
   power.disabled=true;power.dataset.blocked='1';power.setAttribute('aria-checked','false');
   label(power,title);
  }else if(power.dataset.blocked){
   delete power.dataset.blocked;power.disabled=false;
   const on=!card.classList.contains('off');power.setAttribute('aria-checked',String(on));
   label(power,(on?'Desligar ':'Ligar ')+name);
  }
 }
}
function updateLink(card,link){
 if(link?.href){
  const anchor=one('.title a',card);
  const target=new URL(link.href);
  if(card.dataset.vis!=='private'||!anchor||new URL(anchor.href).origin!==target.origin||
     !target.hash.startsWith('#key='))throw Error('Endereço inválido para este CloudFact.');
  anchor.href=target.href;
  const copy=one('.actions [data-copy]',card);if(copy)copy.dataset.copy=target.href;
 }
 links.set(card,link);
}
async function checkLinks(manual){
 if(refreshing||batch||renewing.size)return;
 refreshing=true;reload.setAttribute('aria-busy','true');warning.hidden=true;render();
 try{
  const result=await request('state?live=1');
  if(!result.deploys)throw Error('Não foi possível atualizar o status.');
  // Only a user-initiated refresh can replace the page. Initial loads must never loop.
  const version=document.body.dataset.cfVersion;
  if(manual&&version&&result.catalogVersion&&result.catalogVersion!==version){
   if(!activeWrites.size&&!one('dialog[open],.project-editor:not([hidden])')){
    location.reload();return;
   }
   inform('Nova versão disponível. Clique em Atualizar depois de terminar a edição.');
  }
  for(const card of items()){
   const entry=result.deploys[card.dataset.name];
   if(entry?.removed){card.remove();continue;}
   if(typeof entry?.on==='boolean'){
    card.dataset.switch='1';
    if(typeof setOff==='function')setOff(card,!entry.on);
    else card.classList.toggle('off',!entry.on);
   }
   let live=entry?.link;
   if(!result.verified&&!live&&links.get(card)?.expiresAt)live=links.get(card);
   if(entry?.error&&live?.state!=='stopped')live={state:'unavailable'};
   if(!live&&(!entry||loc(card)==='vm'||loc(card)==='ssh'||(!result.verified&&card.dataset.vis==='private')))live={state:'unknown'};
   updateLink(card,live);
  }
  linksVerified=!!result.verified;
  if(!linksVerified){
   warning.textContent='A VM não respondeu. Só foi possível confirmar os controles da Cloudflare.';
   warning.hidden=false;
  }
 }catch(e){
  linksVerified=false;warning.textContent=manual?e.message:'Falha na atualização';warning.hidden=false;
 }finally{
  refreshing=false;linksLoaded=true;reload.removeAttribute('aria-busy');render();watchExpiry();
  document.body.classList.add('cf-links-loaded');
 }
}
async function renewOne(card,bulk=false){
 if(refreshing||renewing.has(card)||status(card)!=='expired'||(!bulk&&batch))return false;
 const name=card.dataset.name;
 renewing.add(card);render();
 try{
  const result=await request('renew',{name,expiresAt:links.get(card).expiresAt});
  if(result.name!==name||!result.link?.href||!(Date.parse(result.link.expiresAt)>Date.now()))throw Error('Não foi possível confirmar a renovação.');
  updateLink(card,result.link);
  if(!bulk){
   inform('Link de '+name+' renovado até '+new Date(result.link.expiresAt).toLocaleString('pt-BR')+'.');
   if(mode==='expired')one('[data-tab="expired"]',tabs).focus({preventScroll:true});
   else one('.title a',card)?.focus();
  }
  return true;
 }catch(err){if(!bulk)inform(err.message);return false}
 finally{renewing.delete(card);render();watchExpiry()}
}
async function renewVisible(){
 if(mode!=='expired'||refreshing||batch||renewing.size)return;
 const rows=items().filter(c=>!c.hidden&&!c.classList.contains('cf-exclude')&&status(c)==='expired');
 if(!rows.length)return;
 batch=true;let ok=0;
 resetLinks.setAttribute('aria-busy','true');
 try{
  for(const [i,card] of rows.entries()){
   resetLinks.textContent='Renovando '+(i+1)+' de '+rows.length;
   if(await renewOne(card,true))ok++;
  }
  inform(ok+' de '+rows.length+' links renovados.'+(ok<rows.length?' Atualize o status para conferir os restantes.':''));
 }finally{batch=false;resetLinks.removeAttribute('aria-busy');render()}
}
async function toggleArchive(card,value){
 const name=card.dataset.name;
 if(activeWrites.has(name)||!allowed.has(name))return;
 activeWrites.add(name);render();
 try{
  const result=await request('archive',{name,archived:value});
  if(result.archived!==value)throw Error('O servidor não confirmou a alteração.');
  if(value)archived.add(name);else archived.delete(name);
  inform(value?name+' foi arquivado. O link não mudou.':name+' voltou ao catálogo.',()=>toggleArchive(card,!value));
 }catch(err){inform(err.message)}
 finally{activeWrites.delete(name);render()}
}
let archiveRead=0;
async function loadArchive(){
 const revision=++archiveRead;
 try{
  const data=await request('archive');
  if(revision!==archiveRead||activeWrites.size)return;
  archived=new Set(data.archived);allowed=new Set(data.archivable);archiveFailed=false;archiveReady=true;
 }catch{archiveFailed=true;archiveReady=false}
 render();
}
function render(){
 const cards=items(), groups={catalog:[],expired:[],archive:[],pending:[]};
 for(const card of cards)groups[sectionFor(card)].push(card);
 const selected=groups[mode]||[], members=new Set(selected);
 for(const tab of ['catalog','expired','archive']){
  const ready=tab==='archive'?archiveReady:linksLoaded;
  count(one('[data-tab="'+tab+'"]'),ready?(tab==='expired'&&!linksVerified&&!groups.expired.length?'–':groups[tab].length):'');
 }
 for(const b of many('.cf-place',bar)){
  const key=b.dataset.place, total=selected.filter(c=>key==='all'||loc(c)===key).length;
  if(key==='all')b.setAttribute('aria-label',locations.all+' '+total);
  b.setAttribute('aria-selected',String(place===key));b.tabIndex=place===key?0:-1;count(b,total);
  if(place===key)results.setAttribute('aria-labelledby',b.id);
  b.hidden=key!=='all'&&place!==key&&!cards.some(c=>loc(c)===key);
 }
 let visible=0;
 let expired=0;
 for(const card of cards){
  const name=card.dataset.name, saved=archived.has(name);
  const exclude=!members.has(card)||(place!=='all'&&loc(card)!==place)||(!stateMenu.hidden&&state.value!=='all'&&status(card)!==state.value);
  if(!exclude&&!card.hidden)visible++;
  if(!exclude&&!card.hidden&&status(card)==='expired')expired++;
  paintStatus(card);
  card.classList.toggle('cf-exclude',exclude);
  const b=one('.cf-arch',card);
  if(b){
   b.hidden=!archiveReady||!allowed.has(name);
   b.disabled=activeWrites.has(name);
   if(b.dataset.archived!==String(saved)){
    b.dataset.archived=String(saved);b.innerHTML=icon(saved?'restore':'archive');
    label(b,(saved?'Restaurar ':'Arquivar ')+name);
   }
  }
 }
 resetLinks.hidden=mode!=='expired'||(!expired&&!batch);
 resetLinks.disabled=refreshing||!!renewing.size||batch;
 if(!batch)resetLinks.textContent='Renovar expirados ('+expired+')';
 reload.disabled=refreshing||!!renewing.size||batch;
 for(const s of many('main section'))s.classList.toggle('cf-exclude-group',!one('.card:not(.cf-exclude):not([hidden])',s));
 const filtered=place!=='all'||(!stateMenu.hidden&&state.value!=='all')||query.value.trim()||one('.filter-button[aria-pressed=true]')||one('body>nav button[aria-pressed=true]:not([data-project="*"])');
 one('.cf-reset',bar).hidden=!filtered;
 note.hidden=!archiveFailed && mode!=='archive';
 note.classList.toggle('is-error',archiveFailed);
 note.textContent=archiveFailed?'Arquivo indisponível. As ações de arquivamento estão suspensas.':'Arquivar organiza a lista. Os links e serviços mantêm o estado anterior.';
 document.body.classList.toggle('cf-custom-empty',!visible);
 empty.hidden=visible>0;
 empty.textContent=mode==='expired'&&!linksLoaded?'Verificando os links…':
  mode==='expired'&&!groups.expired.length?(linksVerified?'Nenhum link expirado.':'Não foi possível confirmar os vencimentos. Clique em Atualizar para tentar de novo.'):
  mode==='archive'&&!groups.archive.length&&!filtered?'Nenhum Cloudfact arquivado.':'Nenhum Cloudfact corresponde aos filtros.';
 if(mode==='machines') renderMachines();
}
function showSection(){
 pendingPicker=null;
 const id=location.hash.slice(1);
 mode=Object.hasOwn(sections,id)?id:'catalog';
 closeState();stateMenu.hidden=mode==='expired';
 const on=mode==='machines';if(!on)targetName='';
 document.body.classList.toggle('cf-machines-open',on);machines.hidden=!on;results.hidden=on;
 for(const link of many('[data-tab]',tabs)){
  if(link.dataset.tab===mode)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 render();
 if(on)loadMachines();
 window.scrollTo(0,0);
}

let targetName='',machineMessage='';
function showHost(card){
 targetName=card.dataset.name;go('machines');
}
function refreshIcons(){
 for(const card of items()){
  const b=one('.cf-favicon',card);if(!b)continue;
  paint(b,card.dataset.name,currentIcon(card));
 }
}
async function loadMachines(update){
 if(checking||saving)return;
 checking=true;saving=!!update;machineMessage='';
 if(mode==='machines')renderMachines();
 try{
  const next=await request('machines',update);
  if(!Array.isArray(next.machines))throw Error();
  inventory=next;machineError=false;
  count(one('[data-tab="machines"]'),next.machines.filter(m=>m.connected).length);
  refreshIcons();
  if(update)inform(update.id?'Máquina padrão salva.':'Seleção automática restaurada.');
 }catch{
  machineError=true;count(one('[data-tab="machines"]'),'');
  machineMessage=update?'Não foi possível confirmar a alteração. Atualize as máquinas.':'Não foi possível consultar a VM. Atualize para confirmar o estado das máquinas.';
 }finally{checking=false;saving=false;if(mode==='machines')renderMachines();
  const card=pendingPicker;pendingPicker=null;
  if(card&&card.isConnected){if(machineError)inform('A VM está indisponível. Tente de novo em instantes.');else pickIcon(card)}
 }
}
function renderMachines(){
 const expanded=new Set(many('details[open]',machines).map(d=>d.dataset.id));
 const cloud={id:'cloudflare',kind:'cloudflare',label:'Cloudflare',apps:items().filter(c=>loc(c)==='cloudflare').map(c=>c.dataset.name)};
 const hosts=inventory?.machines||[];
 const heading=el('div','cf-section'),left=el('div');
 const def=hosts.find(h=>h.id===inventory?.preferred);
 left.append(el('h2','','Máquinas'),el('p','',checking?'Consultando a VM…':machineError?'Conexão sem confirmação':inventory?'Verificado às '+new Date(inventory.checkedAt).toLocaleTimeString('pt-BR'):''));
 const reload=button('cf-button','',()=>loadMachines());reload.innerHTML=icon('refresh')+' Atualizar';reload.disabled=checking;
 heading.append(left,reload);
 machines.replaceChildren(heading);
 if(machineMessage)machines.append(el('p','cf-feedback',machineMessage));
 const line=el('div','cf-default'),auto=button('cf-link','Usar seleção automática',()=>loadMachines({id:null}));
 auto.disabled=checking||machineError;
 line.append(el('div','','Padrão para novos apps · '+(inventory?(inventory.preferred?def?.label||'Máquina indisponível':'Automático (VM)'):'—')));
 if(inventory?.preferred)line.append(auto);
 line.append(el('p','','Aplica-se a novos apps expostos pelo Cloudfact nesta VM. A escolha explícita de um destino tem prioridade. Sites estáticos e apps já publicados continuam onde estão.'));
 machines.append(line);
 const caps={publish:'Publicar apps e controlar links',projects:'Organizar projetos e ícones',remove:'Excluir publicações',forward:'Encaminhar a porta do app via SSH'};
 let focused;
 function hostCard(h){
  const isCloud=h.kind==='cloudflare', isVM=h.kind==='vm', entry=el('article','cf-host');
  const head=el('div','cf-host-head'),badge=el('span','cf-host-icon'), name=el('div');
  badge.innerHTML=icon(h.kind);
  name.append(el('h3','',(isVM?'VM · ':isCloud?'':'SSH · ')+h.label));
  if(isCloud)name.append(el('small','','Hospedagem direta'));
  else name.append(el('span','cf-host-status'+(h.connected&&!machineError?' cf-live':''),machineError?'Sem confirmação':h.connected?'Conectada':'Desconectada'));
  head.append(badge,name);
  if(!isCloud&&inventory.preferred===h.id)head.append(el('span','cf-badge','Padrão'));
  const desc=isCloud?'Arquivos servidos diretamente pela Cloudflare. Funcionam com a VM desligada.':isVM?'Esta VM gerencia o catálogo. Os apps abaixo dependem dos serviços que rodam nela.':'O Cloudfact usa um túnel até a máquina remota. O painel não abre um terminal remoto.';
  entry.append(head,el('p','cf-desc',desc));
  for(const key of h.permissions||[]){
   if(!caps[key])continue;
   const cap=el('p','cf-cap');cap.innerHTML=icon('check');cap.append(caps[key]);entry.append(cap);
  }
  if(!isCloud&&inventory.preferred!==h.id){
   const actions=el('div','cf-host-actions'),make=button('cf-button','Definir como padrão',()=>loadMachines({id:h.id}));
   make.disabled=!h.connected||checking||machineError;
   actions.append(make);entry.append(actions);
  }
  const cards=items().filter(c=>h.apps.includes(c.dataset.name));
  const list=el('details');list.dataset.id=h.id;
  list.open=expanded.has(h.id)||h.apps.includes(targetName);
  list.append(el('summary','',cards.length+' '+(cards.length===1?'Cloudfact':'Cloudfacts')));
  for(const c of cards){
   const item=button('cf-item','',()=>jump(c)), fav=el('span','cf-favicon');
   paint(fav,c.dataset.name,currentIcon(c));
   item.append(fav,el('span','cf-name',c.dataset.name),el('span','cf-count',archived.has(c.dataset.name)?'Arquivado':hasExpired(c)?'Expirado':status(c)==='off'?'Desligado':''));
   if(c.dataset.name===targetName){item.classList.add('cf-highlight');focused=item}
   list.append(item);
  }
  entry.append(list);return entry;
 }
 const grid=el('div','cf-hosts');
 for(const host of hosts)grid.append(hostCard(host));
 grid.append(hostCard(cloud));machines.append(grid);
 const help=el('details','cf-help');help.dataset.id='help';help.open=expanded.has('help');
 help.append(el('summary','','Como conectar outra máquina?'),el('p','','Na VM, use uma conexão SSH já configurada para expor a porta do app remoto. A máquina passa a aparecer aqui quando o túnel estiver ativo.'),el('code','','cloudfact expose <porta> --ssh <alias> --name <nome>'));
 machines.append(help);
 if(focused&&!checking){requestAnimationFrame(()=>{if(focused.isConnected)focused.focus()})}
}

const symbols=[
 ['Bússola','#6050db','M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 8l-2.5 5.5L8 16l2.5-5.5Z'],
 ['Relâmpago','#bf6918','M14 2 4 14h7l-1 8 10-12h-7z'],
 ['Mensagem','#098568','M20 12a8 8 0 0 1-11.4 7.2L4 20l.9-4.3A8 8 0 1 1 20 12M9 12h.1M12 12h.1M15 12h.1'],
 ['Gráfico','#1667b8','M5 5v14h15M9 14v-3m4 3V6m4 8V9'],
 ['Estrela','#c04d76','m12 3 2.7 5.6 6.2.9-4.5 4.4 1.1 6.2-5.5-3-5.5 3 1.1-6.2-4.5-4.4 6.2-.9z'],
 ['Terminal','#44454a',draw.ssh],
 ['Pasta','#9563bc','M3 7V5h7l2 3h9v11H3z'],
 ['Música','#be4c36','M10 17V6l10-2v11m-10 2a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0m10-2a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0'],
 ['Nuvem','#117f99',draw.cloudflare],
 ['Cadeado','#4553aa','M5 10h14v10H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v2'],
 ['Coração','#c03f58','M12 20 4 12C-1 5 8 1 12 7c4-6 13-2 8 5z'],
 ['Código','#267551','m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16']
];
function png(drawPixels){
 const c=el('canvas');c.width=c.height=64;const ctx=c.getContext('2d');drawPixels(ctx);
 return c.toDataURL('image/png');
}
function tile(color,d){
 return png(ctx=>{
  ctx.scale(64/24,64/24);ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(0,0,24,24,5.6);ctx.fill();
  ctx.translate(2,2);ctx.scale(20/24,20/24);ctx.strokeStyle='white';ctx.lineWidth=2;
  ctx.lineJoin=ctx.lineCap='round';ctx.stroke(new Path2D(d));
 });
}
async function uploaded(file){
 if(!file||file.size>2097152||!['image/png','image/jpeg','image/webp','image/svg+xml'].includes(file.type))throw Error('Use PNG, JPEG, WebP ou SVG de até 2 MB.');
 const img=new Image(),url=URL.createObjectURL(file);
 try{
  img.src=url;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h||w*h>16777216)throw Error();
  const ratio=64/Math.max(w,h);
  return png(ctx=>{ctx.imageSmoothingQuality='high';ctx.drawImage(img,(64-w*ratio)/2,(64-h*ratio)/2,w*ratio,h*ratio)});
 }catch{throw Error('Não conseguimos ler a imagem. Tente uma imagem menor ou outro formato.')}
 finally{URL.revokeObjectURL(url)}
}
function pickIcon(c){
 if(!inventory||machineError){
  pendingPicker=c;
  if(!checking)loadMachines();
  return;
 }
 const name=c.dataset.name, initial=chosen(c)||null, auto=nativeIcon(c);
 const useTab=inventory.workers.includes(name);
 if(!inventory.editable.includes(name)){inform('Este item não permite alterações pelo catálogo.');return}
 const dlg=el('dialog');dlg.id='cf-picker';dlg.setAttribute('aria-labelledby','cf-pick-title');
 const heading=el('div','cf-picker-head'), preview=el('span','cf-favicon'), title=el('div');
 const h=el('h2','','Ícone do Cloudfact');h.id='cf-pick-title';title.append(h,el('p','cf-name',name));
 const close=label(button('cf-iconbtn','',()=>dlg.close()),'Fechar');close.innerHTML=icon('close');
 heading.append(preview,title,close);
 const original=button('cf-original','',()=>select(null)),thumb=el('span','cf-favicon');
 paint(thumb,name,auto);
 const desc=el('div');desc.append(el('strong','','Usar favicon do projeto'),el('p','',auto?'Segue o ícone original do projeto.':'Sem favicon detectado. Usamos as iniciais no catálogo.'));
 const tick=el('span','cf-tick');tick.innerHTML=icon('check');original.append(thumb,desc,tick);
 const choices=el('div','cf-symbols');
 const upload=button('cf-button cf-upload','Enviar imagem',()=>file.click());
 const file=el('input');file.type='file';file.hidden=true;file.accept='image/png,image/jpeg,image/webp,image/svg+xml';
 const hint=el('p','cf-picker-hint',useTab?'O ícone escolhido aparece no catálogo e na aba do navegador ao abrir o app.':'Este túnel não tem um endereço Cloudfact gerenciado. O ícone aparece só no catálogo.');
 const error=el('p','cf-picker-error');error.setAttribute('role','alert');
 const actions=el('div','cf-picker-actions'),cancel=button('cf-button','Cancelar',()=>dlg.close()),save=button('cf-button primary','Salvar',commit);
 actions.append(cancel,save);
 dlg.append(heading,original,el('h3','','Personalizar'),choices,upload,file,hint,error,actions);
 let busy=false, value=initial;
 const tiles=new Map();
 function addTile(v,labelText){
  const b=label(button('cf-swatch','',()=>select(v)),labelText);const img=el('img');img.alt='';img.src=v;b.append(img);choices.append(b);tiles.set(v,b);
 }
 for(const [labelText,color,d] of symbols)addTile(tile(color,d),labelText);
 if(initial&&!tiles.has(initial))addTile(initial,'Imagem atual');
 function select(v){
  value=v;paint(preview,name,v||auto);error.textContent='';
  original.setAttribute('aria-pressed',String(v===null));for(const [k,b] of tiles)b.setAttribute('aria-pressed',String(v===k));
  save.disabled=busy||v===initial;
 }
 function lock(on){
  busy=on;for(const b of many('button',dlg))b.disabled=on;
  save.disabled=on||value===initial;
 }
 file.onchange=async()=>{
  if(!file.files.length)return;
  lock(true);
  try{
   const v=await uploaded(file.files[0]);
   if(!tiles.has(v))addTile(v,'Imagem enviada');select(v);
  }catch(e){error.textContent=e.message}
  finally{file.value='';lock(false)}
 };
 async function commit(){
  if(busy||value===initial)return;
  lock(true);error.textContent='';save.textContent='Salvando…';
  try{
   const saved=await request('icon',{name,icon:value});
   if(saved.name!==name||saved.applied!==useTab)throw Error('Não foi possível confirmar a alteração.');
   if(value)inventory.selected[name]=value;else delete inventory.selected[name];
   refreshIcons();dlg.close();
   inform(value?'Ícone de '+name+' atualizado.':'Favicon original restaurado.');
  }catch(e){error.textContent=e.message}
  finally{lock(false);save.textContent='Salvar'}
 }
 select(initial);document.body.append(dlg);
 dlg.onclose=()=>dlg.remove();dlg.oncancel=e=>{if(busy)e.preventDefault()};
 dlg.onclick=e=>{if(e.target!==dlg||busy)return;const b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close()};
 dlg.showModal();
}
items().forEach(setupCard);
const observer=new MutationObserver(mutations=>{
 if(!mutations.some(m=>m.type==='attributes'?m.target.matches('.card'):Array.from(m.removedNodes).some(n=>n.matches?.('.card'))))return;
 if(mutations.some(m=>m.attributeName==='data-project'))refreshIcons();
 render();
});
observer.observe(main,{subtree:true,attributes:true,attributeFilter:['hidden','class','data-switch','data-project'],childList:true});
window.addEventListener('hashchange',showSection);
query.addEventListener('input',()=>render());
showSection();loadMachines();loadArchive();checkLinks(false);
})();
</script>`;
