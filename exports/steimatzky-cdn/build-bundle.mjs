// Builds the one file Steimatzky's page loads: dist/semantix-steimatzky.js = this demo's configuration + the engine.
//   node exports/steimatzky-cdn/build-bundle.mjs
// One request, no configuration round trip before the engine starts, and the shared engine file on the CDN (every
// other store) is left as it is. The whole install is one tag (in GTM or the theme):
//   <script async src="https://steimatzky-semantix.pages.dev/steimatzky/semantix.js"></script>
// The store's site key is built in (SITE_KEY); data-key on the tag or an earlier window.SemantixSettings.apiKey still
// win over it. The pre-paint hide (prepaint.js) runs first in the file, before the engine. The server can still steer it:
// the store's remote siteConfig is read in the background (kept 5 minutes) and two of its keys apply from the next
// page view (a first visit waits up to 1 s for it) — abTests (the studio's rollout split) and features.disabled
// (switch-off). Everything else stays as built. No time limit: a slow search keeps the store's loader (theme.css) up
// instead of sending the shopper to the store's own, slower search; only a failed or empty search goes there.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {BOOT} from '../../core/takeover-export.mjs';

// Steimatzky's public site key (user steimatzky; it is printed on every page anyway).
const SITE_KEY=process.env.STEIMATZKY_SITE_KEY||'fe68c9a09570036a82b98343434rggggf45';
const HERE=new URL('./',import.meta.url),ENGINE=process.env.ENGINE_FILE||'/Users/galpaz/Desktop/semantix-cdn/semantix-engine.min.js';
const ENDPOINTS={siteConfig:'/site-config',search:'/search',fastSearch:'/fast-search',productClick:'/product-click',searchToCart:'/search-to-cart',zeroSearch:'/zero-search',logQuery:'/log-query',autocomplete:'/autocomplete'};
const inline=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(new RegExp('\\u2028','g'),'\\u2028').replace(new RegExp('\\u2029','g'),'\\u2029');
const swap=(text,from,to)=>{if(text.split(from).length!==2)throw Error('BOOT changed; not found: '+from.slice(0,60));return text.replace(from,()=>to);};

const config=JSON.parse(await readFile(new URL('siteConfig.json',HERE),'utf8'));
// Production settings: shoppers get Semantix (no shadow), no console logging, no consent bar.
config.features={...config.features,shadowMode:false,disabled:false};
config.debug={enabled:false};
config.behavior={...config.behavior,fallbackMs:0};
// The results-page loader in the store's green (its ring itself comes from theme.css).
config.replace={...config.replace,loader:{...(config.replace?.loader||{}),color:'#095d0e'}};
// Enter opens the store's home page with ?sx_q= (it answers in ~0.1 s, the results page in ~5 s): a loader, then the
// full Semantix results there. The store's own results page and search are never requested.
config.autocomplete={...config.autocomplete,searchInPage:true,resultsShell:{path:'/',param:'sx_q',native:'/catalogsearch/result/'}};
config.consent={...config.consent,enabled:false};
// "הראשון בסדרה": the search marks the volume to start from (seriesFirst); the engine hides the label on every other card.
{const t=config.nativeCard.cardTemplate,at='<div class="stampa"></div>';if(t.split(at).length!==2)throw Error('card template changed; series label not placed');
 config.nativeCard.cardTemplate=t.replace('</style>','  .semantix-series-first:not([data-enabled="true"]){display:none !important}\n  </style>').replace(at,at+'\n        <div class="semantix-series-first" data-enabled="{{seriesFirst}}" style="font-size:12px;font-weight:600;color:#095d0e;text-align:center;margin:4px 0;">הראשון בסדרה</div>');}
// Add to cart on the results cards, as on the store's own grid: the engine replays the product page's form. The button
// is the store's own markup, so its CSS gives the round cart that slides up over the cover on hover (none on touch).
// The extra drawer padding is the 16px under our cover, which the store's cards don't have.
// Out of stock: no "חסר זמנית" badge; the button stays and opens the product page (data-semantix-atc-oos).
// Only the main form that holds the page's own button: related products print forms of their own before it, and on some
// pages the main form belongs to another edition. Anything else opens the product page.
config.addToCart={...config.addToCart,mode:'engine',formSelector:'#product_addtocart_form:has(#product-addtocart-button)'};
{const t=config.nativeCard.cardTemplate,at='<!-- Stock status -->';if(t.split(at).length!==2)throw Error('card template changed; add-to-cart button not placed');
 config.nativeCard.cardTemplate=t.replace('</style>','  .product-item.semantix-product-card[data-stock-status] .semantix-outofstock{display:none!important}\n  .semantix-product-card .drawer{padding-bottom:30px}\n  .semantix-product-card .tocart[aria-busy="true"]{opacity:.6}\n  </style>').replace(at,'<div class="drawer"><div class="product-item-addtocart product_addtocart"><button type="button" class="action primary tocart" title="הוספה לסל" data-semantix-atc data-semantix-atc-url="{{url}}" data-semantix-atc-oos="{{outOfStock}}" aria-label="הוספה לסל {{name}}" lang="he"><span>הוספה לסל</span></button></div></div>\n\n        '+at);}
// "/checkout/" also matched the mini-cart's /checkout/cart/init on every page: 176,816 "checkout" events in four days with
// no order behind them. A purchase is the thank-you page (the engine's orderTracking), not a request.
config.clickTracking={...config.clickTracking,cartInterceptor:{...config.clickTracking?.cartInterceptor,checkoutPatterns:[]}};
// The store's custom checkout (Idus_Checkout payment.js) lands on /checkout/index/success, not Magento's onepage page.
config.orderTracking={...config.orderTracking,pages:['/checkout/index/success','/checkout/onepage/success','/checkout/success']};
// Built-in split = what a visitor gets when the server's answer is late or missing: the store's own search (shadow),
// Semantix only for the pinned operator browser. The studio's split from the server still replaces it.
// 09.11: the built split carries the server's own weights (read from the live /site-config at build time, or SPLIT=20 for
// 20% Semantix), so a visitor whose configuration came late is still in the group the visitor hash gives under the real
// split, and is shown that group's engine (17% of identified searches were excluded as "<variant>:fallback", all shown
// the store's search). The value keeps its ":fallback" mark; semantix_takeover_meta (below) says what really happened.
// Changing the split in the studio means rebuilding this file: until then first page views follow the built weights.
// PRIVATE=<visitor id,...> (13.12): the file does nothing at all unless this browser is one of those visitors (by
// ?semantix_vid=<id> once, then its stored id): no search, no tracking, no concierge for anyone else. Those visitors
// always get Semantix: the built split is 100% and the server's split is not read.
const PRIVATE=(process.env.PRIVATE||'').split(',').map(v=>v.trim()).filter(Boolean);
const SPLIT=PRIVATE.length?100:process.env.SPLIT!==undefined?Number(process.env.SPLIT):await (async()=>{const r=await fetch('https://api.semantix-ai.com/site-config',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':SITE_KEY}});
 const v=(await r.json())?.abTests?.semantix_takeover;if(!v?.enabled||!Array.isArray(v.variants))throw Error('live split not readable; pass SPLIT=<semantix %>');return Number(v.variants.find(x=>x.id==='semantix')?.weight);})();
if(!(SPLIT>=0&&SPLIT<=100))throw Error('bad split '+SPLIT);
config.abTests={...(config.abTests||{}),semantix_takeover:{enabled:true,sticky:false,fallback:true,updatedBy:'build-bundle',variants:[{id:'semantix',weight:SPLIT},{id:'native',weight:100-SPLIT,features:{shadowMode:true}}],pins:{'vis-test-mvi1cthh-a80a16':'semantix',...Object.fromEntries(PRIVATE.map(v=>[v,'semantix']))}}};
let engine=await readFile(ENGINE,'utf8');
// Measurement (09.11): every payload's ab_tests carries semantix_takeover_meta beside the group, as separate fields:
// a = the group the hash assigned, s = the engine actually shown, c = where the configuration came from (cache / server /
// built) with r = why it was the built one (timeout / error), ms = the configuration's response time (late = when it came
// after the timeout), t = when this page view started (performance.timeOrigin): a search row and a click or add on the
// same results page share it, so a click made before the background search request is still on that search's page.
// Readers that look only at ab_tests.semantix_takeover are unaffected.
engine=swap(engine,`  function abTestPayloadFields() {
    return Object.keys(ASSIGNED_AB_VARIANTS).length ? { ab_tests: { ...ASSIGNED_AB_VARIANTS } } : {};
  }`,`  function abTestPayloadFields() {
    if (!Object.keys(ASSIGNED_AB_VARIANTS).length) return {};
    const t = { ...ASSIGNED_AB_VARIANTS }, v = t.semantix_takeover;
    if (v) {
      const I = window.SemantixSettings?.configInfo || {}, f = cfg.features || {};
      t.semantix_takeover_meta = ["a=" + String(v).split(":")[0], "s=" + (f.disabled === true || f.shadowMode === true ? "native" : "semantix"), "c=" + (I.source || "unknown"),
        I.reason ? "r=" + I.reason : "", "ms=" + Math.round(I.ms || 0), I.lateMs ? "late=" + Math.round(I.lateMs) : "", "t=" + Math.round(performance.timeOrigin || 0)].filter(Boolean).join(";");
    }
    return { ab_tests: t };
  }`);
// The pre-paint script (hide the results grid / show the spinner on /?sx_q=), see prepaint.js.
const prepaint=(await readFile(new URL('prepaint.js',HERE),'utf8')).split('\n').filter(l=>!l.startsWith('//')).join('\n').trim();
if(!prepaint.includes('semantix-antiflicker'))throw Error('pre-paint script not found in prepaint.js');
// The store's own loader in place of Semantix's spinners, see theme.css.
const theme=(await readFile(new URL('theme.css',HERE),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*\n\s*/g,'').trim();
// The concierge beside the results, see concierge.js.
// NO_CONCIERGE=1 builds without it (a change shipped before the concierge is).
const withConcierge=process.env.NO_CONCIERGE!=='1';
const concierge=withConcierge?(await readFile(new URL('concierge.js',HERE),'utf8')).split('\n').filter(l=>!l.startsWith('//')).join('\n').trim():'';
if(withConcierge&&!concierge.startsWith('function semantixConcierge(S){'))throw Error('concierge script not found in concierge.js');
const conciergeCss=withConcierge?(await readFile(new URL('concierge.css',HERE),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*\n\s*/g,'').trim():'';
// Printed or digital before the card's cart button adds a book sold in both, see edition.js.
const edition=(await readFile(new URL('edition.js',HERE),'utf8')).split('\n').filter(l=>!l.startsWith('//')).join('\n').trim();
if(!edition.startsWith('function semantixEdition(){'))throw Error('edition script not found in edition.js');
if(!engine.includes('data-semantix-atc-form'))throw Error('engine lacks data-semantix-atc-form (edition choice)');
const editionCss=(await readFile(new URL('edition.css',HERE),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s*\n\s*/g,'').trim();
if(!engine.includes('window.SemantixSettings'))throw Error('engine file not found');
const version=createHash('sha256').update(inline(config)).update(engine).update(prepaint).update(theme).update(concierge).update(conciergeCss).update(edition).update(editionCss).update(SITE_KEY).update(PRIVATE.join(',')).digest('hex').slice(0,12);

let boot=BOOT;
// The engine is in this file: start() runs it instead of adding a script.
boot=swap(boot,"var s=document.createElement('script');s.src=S.engineSrc;s.async=false;document.head.appendChild(s);","engine();");
// Only the server's switches apply over the built configuration.
boot=swap(boot,"function merge(over){","function merge(over){var o={};if("+(PRIVATE.length?"false&&":"")+"over&&over.abTests&&typeof over.abTests==='object')o.abTests=over.abTests;if(over&&over.features&&over.features.disabled===true)o.features={disabled:true};over=o;");
// A first visit waits up to 1 s for the server's answer, so the A/B split set in the studio holds from the very first
// page view (the results area stays hidden meanwhile); without an answer by then the built configuration starts.
boot=swap(boot,"var timer=setTimeout(start,2000);","var timer=setTimeout(start,1000);");
// Where this page's configuration came from and how long it took (S.configInfo, read by semantix_takeover_meta).
boot=swap(boot,"var kept=null;","var t0=Date.now(),I=S.configInfo={source:'built',reason:'',ms:0};var kept=null;");
boot=swap(boot,"{merge(kept.cfg);start();","{I.source='cache';I.age=Date.now()-kept.ts;merge(kept.cfg);start();");
boot=swap(boot,"var timer=setTimeout(start,1000);refresh(function(cfg){clearTimeout(timer);if(!started&&cfg)merge(cfg);start();});",
 "var timer=setTimeout(function(){if(!started){I.reason='timeout';I.ms=Date.now()-t0;}start();},1000);refresh(function(cfg){var ms=Date.now()-t0;clearTimeout(timer);if(!started){I.ms=ms;if(cfg){merge(cfg);I.source='server';}else I.reason='error';}else I.lateMs=ms;start();});");

const out=`/*! Semantix search · steimatzky.co.il · ${version} · built ${new Date().toISOString()} */
(function(){${PRIVATE.length?`
// Private: only these visitors (${PRIVATE.length}); every other browser stops here, before anything runs or is sent.
try{var ALLOW=${inline(PRIVATE)},pv=new URLSearchParams(location.search).get('semantix_vid'),lv=null;try{lv=localStorage.getItem('semantix_visitor_id');}catch(e){}
if(ALLOW.indexOf(pv)<0&&!(pv==null&&ALLOW.indexOf(lv)>=0))return;}catch(e){return;}`:''}
// Runs once; an older Semantix loader that already ran does not stop it (this file takes over from it).
if(window.__semantix_bundle_ran||window.__semantix_engine_v5)return;window.__semantix_bundle_ran=true;
var me=document.currentScript,T=window.SemantixSettings||{},key=(me&&me.getAttribute('data-key'))||T.apiKey||${inline(SITE_KEY)};
// Pre-paint: before anything else, so content Semantix is about to replace is hidden as early as this file runs.
try{${prepaint}}catch(e){}
try{var th=document.createElement('style');th.id='semantix-steimatzky-theme';th.textContent=${inline(theme+editionCss+conciergeCss)};document.head.appendChild(th);}catch(e){}
// The store's older Semantix tag, if it still runs, stops at the loader's "already ran" guard.
window.__semantix_loader_ran=true;window.__semantix_engine_loaded=true;
var S={apiBase:((me&&me.getAttribute('data-api'))||T.apiBase||'https://api.semantix-ai.com').replace(/\\/+$/,''),apiKey:key,version:${inline(version)},endpoints:${inline(ENDPOINTS)},siteConfig:${inline(config)}};
try{Object.defineProperty(window,'SemantixSettings',{configurable:false,get:function(){return S;},set:function(){}});}catch(e){window.SemantixSettings=S;}
try{${edition}
semantixEdition();}catch(e){}
${withConcierge?concierge+'\ntry{semantixConcierge(S);}catch(e){}\n':''}function engine(){
${engine}
}
${boot}
})();
`;
// CONCIERGE_ONLY=1 (13.12, with PRIVATE): the store's own search stays as it is and the engine is left out entirely
// (no search, autocomplete, cards or tracking); only the concierge runs, reading the store's results page.
const CONCIERGE_ONLY=process.env.CONCIERGE_ONLY==='1';
if(CONCIERGE_ONLY&&(!PRIVATE.length||!withConcierge))throw Error('CONCIERGE_ONLY needs PRIVATE and the concierge');
const conciergeOnly=`/*! Semantix concierge · steimatzky.co.il · ${createHash('sha256').update(concierge).update(conciergeCss).update(PRIVATE.join(',')).digest('hex').slice(0,12)} · built ${new Date().toISOString()} */
(function(){
// Private: only these visitors (${PRIVATE.length}); every other browser stops here, before anything runs or is sent.
var ALLOW=${inline(PRIVATE)};
try{var pv=new URLSearchParams(location.search).get('semantix_vid'),lv=null;try{lv=localStorage.getItem('semantix_visitor_id');}catch(e){}
if(ALLOW.indexOf(pv)>=0){try{localStorage.setItem('semantix_visitor_id',pv);}catch(e){}}
else if(pv!=null||ALLOW.indexOf(lv)<0)return;}catch(e){return;}
if(window.__semantix_concierge_ran)return;window.__semantix_concierge_ran=true;
var me=document.currentScript,T=window.SemantixSettings||{};
try{var th=document.createElement('style');th.id='semantix-steimatzky-concierge';th.textContent=${inline(conciergeCss)};document.head.appendChild(th);}catch(e){}
var S={apiBase:((me&&me.getAttribute('data-api'))||T.apiBase||'https://api.semantix-ai.com').replace(/\\/+$/,''),apiKey:(me&&me.getAttribute('data-key'))||T.apiKey||${inline(SITE_KEY)},endpoints:${inline(ENDPOINTS)}};
${concierge}
try{semantixConcierge(S);}catch(e){}
})();
`;
await mkdir(new URL('dist/',HERE),{recursive:true});
await writeFile(new URL('dist/semantix-steimatzky.js',HERE),CONCIERGE_ONLY?conciergeOnly:out);
if(CONCIERGE_ONLY){console.log('dist/semantix-steimatzky.js (concierge only)',(conciergeOnly.length/1024).toFixed(0)+' KB');process.exit(0);}
console.log('dist/semantix-steimatzky.js',(out.length/1024).toFixed(0)+' KB','version',version);
