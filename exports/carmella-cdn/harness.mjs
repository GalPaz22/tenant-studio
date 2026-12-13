// Local stand-in for the Semantix production API, for trying the engine on the live Carmella site from a browser:
// search comes from the studio's saved Carmella project, the engine from the local semantix-cdn checkout.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const ROOT='/Users/galpaz/Desktop/tenant-studio';
(await import(ROOT+'/node_modules/dotenv/lib/main.js')).default.config({path:ROOT+'/.env'});
const {createDraftRuntime}=await import(ROOT+'/runtime.mjs'),{hash}=await import(ROOT+'/core/catalog.mjs'),{enginePage,engineSuggestions}=await import(ROOT+'/core/takeover-preview.mjs');
const p=JSON.parse(await readFile(ROOT+'/data/f9100ae3-1498-4d25-b3fe-68c6ea8a1767.json','utf8')),rev=p.revisions.at(-1);
const rt=createDraftRuntime({...p,productCardsProfileHash:hash(rev.profile)},rev),events=[];
const body=req=>new Promise(r=>{let s='';req.on('data',c=>s+=c);req.on('end',()=>{try{r(JSON.parse(s||'{}'))}catch{r({})}});});
const SITE='https://www.carmella.co.il',ME='http://localhost:4390';
// --bundle: the page loads dist/semantix-carmella.js as the store's tag would (build-bundle.mjs first);
// ?__split=<0-100> sets this harness's /site-config share for Semantix (default 100).
const BUNDLE=process.argv.includes('--bundle'),{rolloutTest}=BUNDLE?await import(ROOT+'/core/takeover-control.mjs'):{};
// The demo's settings are pinned and the store's own Semantix tag (it may load one through its tag manager) is
// stopped at the loader's "already ran" guard, so nothing on this page talks to the production search service.
const TAG=`<script>(function(){var s={apiBase:'/__sx',apiKey:'harness',endpoints:{siteConfig:'/site-config',search:'/search',fastSearch:'/fast-search',productClick:'/product-click',searchToCart:'/search-to-cart',zeroSearch:'/zero-search',autocomplete:'/autocomplete'},siteConfig:__CFG__};window.__semantix_loader_ran=true;window.__semantix_engine_loaded=true;try{Object.defineProperty(window,'SemantixSettings',{configurable:false,get:function(){return s;},set:function(){}});}catch(e){window.SemantixSettings=s;}})();</script><script src="/__sx/engine.js"></script>`;
const raw=req=>new Promise(r=>{const c=[];req.on('data',x=>c.push(x));req.on('end',()=>r(Buffer.concat(c)));});
// The live site served from this origin, so the engine and its API are same-origin with the page; nothing is written
// to the site (the shop's cart lives in the browser).
async function proxy(req,res,u){
 if(u.searchParams.has('__split')){const v=u.searchParams.get('__split');u.searchParams.delete('__split');res.writeHead(302,{'Set-Cookie':'sx_split='+(/^\d+$/.test(v)?v:'')+'; Path=/; SameSite=Lax','Location':u.pathname+u.search});return res.end();}
 const headers={'User-Agent':req.headers['user-agent']||'Mozilla/5.0','Accept':req.headers.accept||'*/*','Accept-Language':'he-IL,he;q=0.9'};
 for(const h of ['content-type','x-requested-with'])if(req.headers[h])headers[h]=req.headers[h];
 const b=['GET','HEAD'].includes(req.method)?undefined:await raw(req);
 const r=await fetch(SITE+u.pathname+u.search,{method:req.method,headers,body:b&&b.length?b:undefined,redirect:'manual'});
 const type=r.headers.get('content-type')||'';
 const out={'Content-Type':type,'Cache-Control':'no-store'};const loc=r.headers.get('location');if(loc)out.Location=loc.replace(SITE,ME);
 if(/text\/html|javascript|json|text\/css/.test(type)){
  let t=(await r.text()).split(SITE).join(ME).split('https:\\/\\/www.carmella.co.il').join('http:\\/\\/localhost:4390');
  t=t.split('www.googletagmanager.com').join('gtm.invalid');
  if(/text\/html/.test(type))t=t.replace('</head>',BUNDLE?'<script async src="/__sx/bundle.js" data-key="harness" data-api="/__sx"></script></head>':TAG.replace('__CFG__',await readFile(ROOT+'/exports/carmella-cdn/siteConfig.json','utf8'))+'</head>');
  res.writeHead(r.status,out);return res.end(t);
 }
 res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));
}
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 if(!u.pathname.startsWith('/__sx/'))return proxy(req,res,u).catch(e=>{res.writeHead(502);res.end(String(e));});
 u.pathname=u.pathname.slice(5);
 res.setHeader('Access-Control-Allow-Origin',req.headers.origin||'*');res.setHeader('Access-Control-Allow-Headers','Content-Type, X-API-Key');res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');res.setHeader('Access-Control-Allow-Private-Network','true');
 if(req.method==='OPTIONS')return res.writeHead(204).end();
 const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(v));};
 try{
  if(u.pathname==='/engine.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile('/Users/galpaz/Desktop/semantix-cdn/semantix-engine.min.js'));}
  if(u.pathname==='/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(ROOT+'/exports/carmella-cdn/dist/semantix-carmella.js'));}
  if(BUNDLE&&u.pathname==='/site-config'){const m=/(?:^|;\s*)sx_split=(\d+)/.exec(req.headers.cookie||'');const t=rolloutTest(m?Number(m[1]):100,{by:'harness',pins:{'vis-test-carmella':'semantix'}});t.variants[0].features={shadowMode:false};return json({abTests:{semantix_takeover:t}});}
  if(u.pathname==='/site-config')return json(JSON.parse(await readFile(ROOT+'/exports/carmella-cdn/siteConfig.json','utf8')));
  if(u.pathname==='/events')return json(events.slice(-40));
  if(u.pathname==='/search'||u.pathname==='/fast-search'){const b=await body(req);events.push({at:Date.now(),kind:u.pathname,query:b.query});const r=await rt.search({query:String(b.query||'').slice(0,200),limit:Math.min(Number(b.limit)||24,48)});return json(enginePage(r,x=>x));}
  if(u.pathname==='/search/load-more'||u.pathname==='/search/auto-load-more'){events.push({at:Date.now(),kind:u.pathname});const r=await rt.search({cursor:String(u.searchParams.get('token')||''),limit:24});return json(enginePage(r,x=>x));}
  if(u.pathname==='/autocomplete'){const q=String(u.searchParams.get('query')||'').trim();if(q.length<2)return json([]);events.push({at:Date.now(),kind:'autocomplete',query:q});const r=await rt.suggest(q,{limit:24});return json(engineSuggestions(r.matches,x=>x));}
  if(req.method==='POST'){events.push({at:Date.now(),kind:u.pathname,body:await body(req)});return res.writeHead(204).end();}
  json({error:'not found'},404);
 }catch(e){json({error:e.message},500);}
}).listen(4390,'127.0.0.1',()=>console.log('carmella harness on http://127.0.0.1:4390 ·',p.productCards.length,'products',BUNDLE?'· bundle':'· engine'));
