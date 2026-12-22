// Builds the one file Carmella's page loads: dist/semantix-carmella.js = this configuration + the engine.
//   node exports/carmella-cdn/build-bundle.mjs
// Same shape as exports/rikushet-cdn/build-bundle.mjs: one tag (in the theme's <head> or a tag manager), no
// configuration round trip before the engine starts, and the shared engine file on the CDN is left as it is:
//   <script async src="https://carmella-semantix.pages.dev/carmella/semantix.js"></script>
// Carmella draws its results from a Vuex store, so there is no card template: the engine puts the site's own product
// objects (ajax.php?getProductById) into the store and the site renders them (replace.scope "store").
// The site key comes from CARMELLA_SITE_KEY or the store's user document (dbName carmella, platform woocommerce; read
// only, never printed). The server can still steer the built file: abTests (the studio's rollout split) and
// features.disabled apply from the next page view. The old siteConfig on that user document is ignored on purpose.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {BOOT} from '../../core/takeover-export.mjs';

const ROOT='/Users/galpaz/Desktop/tenant-studio',HERE=new URL('./',import.meta.url),ENGINE='/Users/galpaz/Desktop/semantix-cdn/semantix-engine.min.js';
const require=createRequire(ROOT+'/x.js');
async function siteKey(){
 if(process.env.CARMELLA_SITE_KEY)return process.env.CARMELLA_SITE_KEY;
 require('dotenv').config({path:ROOT+'/.env'});
 const {MongoClient}=require('mongodb'),c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000});
 try{
  await c.connect();
  // Three documents carry dbName carmella; the store's own one is the one with the platform (the others are logins).
  const u=await c.db('users').collection('users').findOne({dbName:'carmella',platform:'woocommerce'},{projection:{apiKey:1}});
  if(!u?.apiKey)throw Error('no apiKey on the carmella store user');
  return u.apiKey;
 }finally{await c.close();}
}
const SITE_KEY=await siteKey();
const ENDPOINTS={siteConfig:'/site-config',search:'/search',fastSearch:'/fast-search',productClick:'/product-click',searchToCart:'/search-to-cart',zeroSearch:'/zero-search',logQuery:'/log-query',autocomplete:'/autocomplete'};
const inline=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(new RegExp('\\u2028','g'),'\\u2028').replace(new RegExp('\\u2029','g'),'\\u2029');
const swap=(text,from,to)=>{if(text.split(from).length!==2)throw Error('BOOT changed; not found: '+from.slice(0,60));return text.replace(from,()=>to);};

const config=JSON.parse(await readFile(new URL('siteConfig.json',HERE),'utf8'));
// Production settings: shoppers in the Semantix group get Semantix (no shadow), no console logging, no consent bar.
// Every visitor starts as a silent observer (shadowMode): nothing on the page is hidden, dimmed or replaced until the
// split puts the visitor in the Semantix group, whose variant turns shadowMode off (in the server's test too).
config.features={...config.features,shadowMode:true,disabled:false};
config.debug={enabled:false};
config.behavior={...config.behavior,fallbackMs:0};
config.consent={...config.consent,enabled:false};
// WooCommerce's thank-you page; Carmella's checkout is custom, so this is unseen on a real order yet.
config.orderTracking={...config.orderTracking,pages:['/order-received'],orderSelector:'.woocommerce-order-overview__order strong, .order-number, .order_number',totalSelector:'.woocommerce-order-overview__total .amount, .order-total .amount'};
// Built-in split = what a visitor gets when the server's answer is late or missing: the store's own search (shadow),
// except the demo browser (22.12, user): the page waits one second for the server, and a slower answer left the demo on
// the store's own search. The server's test still replaces this whole block when it arrives in time.
config.abTests={...(config.abTests||{}),semantix_takeover:{enabled:true,sticky:false,fallback:true,updatedBy:'build-bundle',variants:[{id:'semantix',weight:0,features:{shadowMode:false}},{id:'native',weight:100,features:{shadowMode:true}}],pins:{'vis-gal-fe5d4ad08dd4':'semantix'}}};
// While Semantix answers a search the store's own results stay hidden, not dimmed: shoppers saw the old list (18
// products for "מים") turn into ours (24) a second later. The engine marks that wait with #semantix-store-wait and the
// first page load with #semantix-antiflicker (kept up to replace.revealTimeoutMs, since the shop's product objects are
// read one by one); a loader line stands in the results area meanwhile. The native group is revealed by the engine
// as soon as it starts, so it never waits.
const WAIT=`(function(){try{var C=S.siteConfig,g=[].concat((C.selectors||{}).resultsGrid||[]).filter(Boolean);if(!g.length)return;
var w=['#semantix-store-wait','#semantix-antiflicker'],t=JSON.stringify(String((C.replace||{}).loadingText||''));
var css=w.map(function(x){return g.map(function(s){return 'html:has('+x+') '+s;}).join(',');}).join(',')+'{visibility:hidden!important}';
css+=w.map(function(x){return g.map(function(s){return 'html:has('+x+') '+s.split(' ')[0]+'::before';}).join(',');}).join(',')+'{content:'+t+';display:block;text-align:center;padding:48px 16px;font-size:18px;opacity:.75}';
var st=document.createElement('style');st.id='semantix-wait-hide';st.textContent=css;(document.head||document.documentElement).appendChild(st);}catch(e){}})();`;
const engine=await readFile(ENGINE,'utf8');
// Carmella's own header suggestion list, answered by Semantix (native-suggest.js, siteConfig.nativeSuggest).
const native=await readFile(new URL('native-suggest.js',HERE),'utf8');
if(!engine.includes('window.SemantixSettings'))throw Error('engine file not found');
if(!engine.includes('function storeScopeEnabled'))throw Error('engine has no store scope (replace.scope "store")');
// The engine dims the store's grid when the app navigates to a new search (store scope) even for a visitor in the
// store's own group, and the shadow run never undims it: the dim is for the Semantix group only.
const DIM_FROM="try { const q = getQuery(); if (q && q !== LAST_Q && storeScopeEnabled()) storeDim(true); } catch {}";
const DIM_TO="try { const q = getQuery(); if (q && q !== LAST_Q && storeScopeEnabled() && cfg.features?.shadowMode !== true && window.SemantixSettings?.siteConfig?.features?.shadowMode !== true) storeDim(true); } catch {}";
const engineText=swap(engine,DIM_FROM,DIM_TO);
const version=createHash('sha256').update(inline(config)).update(engineText).update(native).update(WAIT).update(SITE_KEY).digest('hex').slice(0,12);

let boot=BOOT;
boot=swap(boot,"var s=document.createElement('script');s.src=S.engineSrc;s.async=false;document.head.appendChild(s);","engine();");
boot=swap(boot,"function merge(over){","function merge(over){var o={};if(over&&over.abTests&&typeof over.abTests==='object')o.abTests=over.abTests;if(over&&over.features&&over.features.disabled===true)o.features={disabled:true};over=o;");
boot=swap(boot,"var timer=setTimeout(start,2000);","var timer=setTimeout(start,1000);");
// A remembered server answer is used only while it is fresh (5 minutes). An older one waits for the server like a first
// visit, so a returning shopper never gets a split that the server has since changed (e.g. 100% → 0%).
boot=swap(boot,"if(kept&&kept.key===S.apiKey&&kept.cfg){merge(kept.cfg);start();if(Date.now()-kept.ts>TTL)refresh(null);}","if(kept&&kept.key===S.apiKey&&kept.cfg&&Date.now()-kept.ts<=TTL){merge(kept.cfg);start();}");

const out=`/*! Semantix search · carmella.co.il · ${version} · built ${new Date().toISOString()} */
(function(){
if(window.__semantix_bundle_ran||window.__semantix_engine_v5)return;window.__semantix_bundle_ran=true;
var me=document.currentScript,T=window.SemantixSettings||{},key=(me&&me.getAttribute('data-key'))||T.apiKey||${inline(SITE_KEY)};
window.__semantix_loader_ran=true;window.__semantix_engine_loaded=true;
var S={apiBase:((me&&me.getAttribute('data-api'))||T.apiBase||'https://api.semantix-ai.com').replace(/\\/+$/,''),apiKey:key,version:${inline(version)},endpoints:${inline(ENDPOINTS)},siteConfig:${inline(config)}};
try{Object.defineProperty(window,'SemantixSettings',{configurable:false,get:function(){return S;},set:function(){}});}catch(e){window.SemantixSettings=S;}
function engine(){
${engineText}
}
${boot}
${WAIT}
${native}
try{nativeSuggest(S);}catch(e){}
})();
`;
await mkdir(new URL('dist/',HERE),{recursive:true});
await writeFile(new URL('dist/semantix-carmella.js',HERE),out);
await mkdir(new URL('upload/carmella/',HERE),{recursive:true});
await writeFile(new URL('upload/carmella/semantix.js',HERE),out);
console.log('dist/semantix-carmella.js',(out.length/1024).toFixed(0)+' KB','version',version);
