// Local demo of the Semantix takeover on the live Steimatzky site: the site is served through this origin with the
// local engine injected; search comes from the studio's saved Steimatzky project, and the fields the card template
// needs (offer id, sale price, printed/digital labels) are read from the store's product collection. Read-only:
// nothing is written to the site, to production configuration or to the database.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {rolloutTest} from '../../core/takeover-control.mjs';
const ROOT='/Users/galpaz/Desktop/tenant-studio',HERE=ROOT+'/exports/steimatzky-cdn',PORT=4391;
(await import(ROOT+'/node_modules/dotenv/lib/main.js')).default.config({path:ROOT+'/.env'});
const {createDraftRuntime}=await import(ROOT+'/runtime.mjs'),{retiredRows,feedCategories}=await import(ROOT+'/core/core.mjs'),{hash}=await import(ROOT+'/core/catalog.mjs'),{enginePage,engineSuggestions}=await import(ROOT+'/core/takeover-preview.mjs');
const {MongoClient}=await import(ROOT+'/node_modules/mongodb/lib/index.js');
const https=(await import('node:https')).default,{scrapeAgent,scrapeExit}=await import(ROOT+'/core/egress.mjs');
// Every request to the store goes out through STUDIO_SCRAPE_PROXY when it is set (.env), like the studio's scrapers;
// with it set there is no direct fallback.
function upstream(url,{method='GET',headers={},body}={}){
 return new Promise((ok,fail)=>{
  const req=https.request(url,{method,headers,agent:scrapeAgent()},res=>{const c=[];res.on('data',x=>c.push(x));res.on('error',fail);
   res.on('end',()=>ok({status:res.statusCode,type:String(res.headers['content-type']||''),location:res.headers.location||null,cookies:res.headers['set-cookie']||[],body:Buffer.concat(c)}));});
  req.setTimeout(30000,()=>req.destroy(Error('store timeout')));req.on('error',fail);req.end(body);
 });
}
const p=JSON.parse(await readFile(ROOT+'/data/319319f4-d92b-442c-a3c5-20e27c8e2060.json','utf8')),rev=structuredClone(p.revisions.at(-1));
const SITE='https://www.steimatzky.co.il',ME='http://localhost:'+PORT;
const mongo=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000});
const products=mongo.connect().then(c=>c.db('steimatzky').collection('products'));
// As the production module does (mergeLive): price, stock and visibility come from the store's rows, and an out-of-stock
// row the store has retired (no price, or missed by the latest catalog sync) is hidden (core retiredRows).
// Out-of-stock products are shown after the in-stock ones here (SX_OUT_OF_STOCK=hide|last|show, default last) — a
// local setting only: the studio revision, and with it production, keeps its own pipeline.outOfStock.
{
 const rows=await (await products).find({},{projection:{_id:0,id:1,specialLabel:1,productTypes:1,customAttributes:1,price:1,regularPrice:1,regular_price:1,stockStatus:1,stock_status:1,hidden:1,notInStore:1,catalog_visibility:1,lastSeenAt:1,pageCheck:1},maxTimeMS:30000}).toArray();
 const retired=retiredRows(rows),live=new Map(rows.map(r=>[String(r.id),r])),num=v=>v==null||v===''||!Number.isFinite(Number(v))?null:Number(v);let gone=0;
 p.productCards=p.productCards.flatMap(c=>{const r=live.get(String(c.id));if(!r){gone++;return [];}
  const hidden=r.hidden===true||r.notInStore===true||r.catalog_visibility==='hidden'||retired(r);
  return [{...c,categories:c.categories?.length?c.categories:feedCategories(r),price:num(r.price)??c.price,regularPrice:num(r.regularPrice??r.regular_price)??c.regularPrice,stockStatus:r.stockStatus||r.stock_status||c.stockStatus,hidden}];});
 rev.profile.pipeline={...rev.profile.pipeline,outOfStock:process.env.SX_OUT_OF_STOCK||'last',seriesOrder:true};
 const n=k=>p.productCards.filter(k).length;
 console.log('live rows',rows.length,'· not in store',gone,'· in stock',n(c=>!c.hidden&&c.stockStatus==='instock'),'· out of stock shown',n(c=>!c.hidden&&c.stockStatus==='outofstock'&&c.price>0),'· retired (hidden)',n(c=>c.hidden),'· outOfStock',rev.profile.pipeline.outOfStock);
}
const rt=createDraftRuntime({...p,productCardsProfileHash:hash(rev.profile)},rev),events=[];
// The production search returns these fields with every product; the studio's cards do not keep them.
async function enrich(list){
 try{
  const docs=await (await products).find({id:{$in:list.map(x=>x.id)}},{projection:{_id:0,id:1,offerId:1,salePrice:1,price:1,onSale:1,specialLabel:1}}).toArray(),by=new Map(docs.map(d=>[d.id,d]));
  return list.map(x=>{const d=by.get(x.id);return d?{...x,offerId:d.offerId,salePrice:d.salePrice,onSale:d.onSale===true,specialLabel:d.specialLabel||null}:x;});
 }catch(e){console.error('enrich',e.message);return list;}
}
const local=u=>typeof u==='string'?u.replace(SITE,ME):u;
// Demo only: through this proxy the site refuses original and outdated image paths, and serves the resized copies
// under the cache folder its own pages use today; product images are pointed there.
let imageCache='7de3bd51a14570365ea4a3b182c00065';
const image=u=>typeof u==='string'?local(u).replace(/\/pub\/media\/catalog\/product\/(?:cache\/[a-f0-9]+\/)?/,'/pub/media/catalog/product/cache/'+imageCache+'/'):u;
// The demo's settings are pinned and the store's own Semantix tag (it may load one through its tag manager) is
// stopped at the loader's "already ran" guard, so nothing on this page talks to the production search service.
const TAG=`<script>(function(){var s={apiBase:'/__sx',apiKey:'harness',endpoints:{siteConfig:'/site-config',search:'/search',fastSearch:'/fast-search',productClick:'/product-click',searchToCart:'/search-to-cart',zeroSearch:'/zero-search',autocomplete:'/autocomplete'},siteConfig:__CFG__};window.__semantix_loader_ran=true;window.__semantix_engine_loaded=true;try{Object.defineProperty(window,'SemantixSettings',{configurable:false,get:function(){return s;},set:function(){}});}catch(e){window.SemantixSettings=s;}})();</script><script src="/__sx/engine.js"></script>`;
const raw=req=>new Promise(r=>{const c=[];req.on('data',x=>c.push(x));req.on('end',()=>r(Buffer.concat(c)));});
const body=async req=>{try{return JSON.parse((await raw(req)).toString()||'{}')}catch{return {}}};
const jar=new Map(); // the site's own cookies (session, form key), kept here so its pages behave as in a browser
// The site refuses this machine's address on pages its CDN has not cached (403), which is most search pages. For
// those the demo serves the frame of a results page the CDN does have, with the shopper's words in place of the
// original ones; Semantix replaces the product grid in it either way. Native results are therefore NOT shown here.
const FRAME_QUERY='הארי פוטר';let frame=null;
const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
async function resultsFrame(q){
 if(!frame){const r=await upstream(SITE+'/catalogsearch/result/?q='+encodeURIComponent(FRAME_QUERY),{headers:{'User-Agent':'Mozilla/5.0','Accept':'text/html','Accept-Language':'he-IL,he;q=0.9'}});if(r.status!==200)return null;frame=r.body.toString('utf8');}
 let t=frame;
 for(const [from,to] of [[esc(FRAME_QUERY),esc(q)],[FRAME_QUERY,esc(q)],[encodeURIComponent(FRAME_QUERY),encodeURIComponent(q)],[encodeURIComponent(FRAME_QUERY).replace(/%20/g,'+'),encodeURIComponent(q)]])t=t.split(from).join(to);
 return t;
}
async function proxy(req,res,u){
 // Test knobs (cookies): ?__slow=<ms> delays this harness's search and suggestion answers (fallback test);
 // ?__split=<0-100> makes its /site-config carry the studio's rollout split with that share for Semantix.
 for(const [param,name] of [['__slow','sx_slow'],['__split','sx_split'],['__lean','sx_lean'],['__slowsearch','sx_slowsearch']])if(u.searchParams.has(param)){const v=u.searchParams.get(param);u.searchParams.delete(param);res.writeHead(302,{'Set-Cookie':name+'='+(/^\d+$/.test(v)?v:'')+'; Path=/; SameSite=Lax','Location':u.pathname+u.search});return res.end();}
 // ?__pin=<visitor id> (empty clears): that visitor is pinned to Semantix in the rollout split, as the studio writes it.
 if(u.searchParams.has('__pin')){const v=u.searchParams.get('__pin');u.searchParams.delete('__pin');res.writeHead(302,{'Set-Cookie':'sx_pin='+(/^[A-Za-z0-9._:-]+$/.test(v)?v:'')+'; Path=/; SameSite=Lax','Location':u.pathname+u.search});return res.end();}
 if(u.searchParams.has('__bundle')){const on=u.searchParams.get('__bundle')==='1';u.searchParams.delete('__bundle');res.writeHead(302,{'Set-Cookie':'sx_bundle='+(on?'1':'0')+'; Path=/; SameSite=Lax','Location':u.pathname+u.search});return res.end();}
 const headers={'User-Agent':req.headers['user-agent']||'Mozilla/5.0','Accept':req.headers.accept||'*/*','Accept-Language':'he-IL,he;q=0.9'};
 for(const h of ['content-type','x-requested-with'])if(req.headers[h])headers[h]=req.headers[h];
 if(jar.size)headers.Cookie=[...jar].map(([k,v])=>k+'='+v).join('; ');
 const b=['GET','HEAD'].includes(req.method)?undefined:await raw(req);
 const r=await upstream(SITE+u.pathname+u.search,{method:req.method,headers,body:b&&b.length?b:undefined});
 for(const c of r.cookies){const m=/^([^=;]+)=([^;]*)/.exec(c);if(m)jar.set(m[1],m[2]);}
 let type=r.type,status=r.status,html=null;
 if(status===403&&u.pathname.startsWith('/catalogsearch/result')&&(html=await resultsFrame(u.searchParams.get('q')||''))){status=200;type='text/html; charset=UTF-8';console.log('frame served for',u.searchParams.get('q'));}
 const out={'Content-Type':type,'Cache-Control':/text\/html|json/.test(type)?'no-store':'public, max-age=600'};const loc=r.location;if(loc)out.Location=loc.replace(SITE,ME);
 if(/text\/html|javascript|json|text\/css/.test(type)){
  let t=(html??r.body.toString('utf8')).split(SITE).join(ME).split('https:\\/\\/www.steimatzky.co.il').join('http:\\/\\/localhost:'+PORT);
  if(/text\/html/.test(type)){const m=/catalog\/product\/cache\/([a-f0-9]{32})\//.exec(t);if(m)imageCache=m[1];}
  t=t.split('www.googletagmanager.com').join('gtm.invalid');
  // Cookie sx_bundle=1 (set with ?__bundle=1, cleared with ?__bundle=0): the page loads the production bundle
  // (dist/semantix-steimatzky.js, build-bundle.mjs) the way the store's tag will, answered by this harness — and, as in
  // production, without the studio's advisor.
  const bundle=/(?:^|;\s*)sx_bundle=1/.test(req.headers.cookie||'');
  if(/text\/html/.test(type))t=t.replace('</head>',()=>(bundle?'<script async src="/__sx/bundle.js" data-key="harness" data-api="/__sx"></script>':TAG.replace('__CFG__',()=>cfgText)+advisorTag(u))+'</head>');
  res.writeHead(status,out);return res.end(t);
 }
 res.writeHead(status,out);res.end(r.body);
}
// The shopper advisor (concierge) of the studio's demo, beside the engine: the same page script, answered by the
// running studio (STUDIO, its open demo routes). On a results page it opens in place of the grid when the studio
// decides so (advisory query, nothing found, sold out); otherwise the engine's results stay as they are.
const STUDIO='http://localhost:'+(process.env.STUDIO_PORT||4320)+'/demo/'+p.id+'/__semantix/concierge';
function advisorTag(u){
 const q=u.pathname.startsWith('/catalogsearch/result')?String(u.searchParams.get('q')||'').trim():'';
 const cfg={id:p.id,prefix:'',name:p.name||'steimatzky',hosts:[],mode:'native',concierge:true,api:'/__sx',...(q?{search:{query:q,engine:true}}:{})};
 return `<script>window.__SEMANTIX_DEMO__=${JSON.stringify(cfg).replace(/</g,'\\u003c')};</script><script src="/__sx/demo-overlay.js"></script>`;
}
// Product cards on their way to the page: links inside this origin, images through its image cache.
const advised=e=>e.products?{...e,products:e.products.map(x=>({...x,url:typeof x.url==='string'?x.url.replace('/demo/'+p.id,'')||'/':x.url,image:image(x.image)}))}:e;
async function advisor(req,res,path){
 const r=await fetch(STUDIO+path,{method:'POST',headers:{'Content-Type':'application/json'},body:await raw(req)});
 res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'application/json','Cache-Control':'no-store','X-Accel-Buffering':'no'});
 if(path!=='/stream'||!r.body){return res.end(await r.text());}
 const decoder=new TextDecoder();let buffer='';
 for await(const chunk of r.body){buffer+=decoder.decode(chunk,{stream:true});for(let i;(i=buffer.indexOf('\n'))>=0;buffer=buffer.slice(i+1)){const line=buffer.slice(0,i).trim();if(line)res.write(JSON.stringify(advised(JSON.parse(line)))+'\n');}}
 res.end();
}
let cfgText='{}';
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 cfgText=(await readFile(HERE+'/siteConfig.json','utf8')).replace(/<\/script/gi,'<\\/script');
 if(!u.pathname.startsWith('/__sx/'))return proxy(req,res,u).catch(e=>{res.writeHead(502);res.end(String(e));});
 u.pathname=u.pathname.slice(5);
 const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
 const page=async r=>{const out=enginePage(r,local);out.products=(await enrich(out.products)).map(x=>({...x,image:image(x.image)}));return out;};
 try{
  if(u.pathname==='/engine.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile('/Users/galpaz/Desktop/semantix-cdn/semantix-engine.min.js'));}
  if(u.pathname==='/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(HERE+'/dist/semantix-steimatzky.js'));}
  if(u.pathname==='/demo-overlay.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(ROOT+'/public/demo-overlay.js'));}
  if(req.method==='POST'&&(u.pathname==='/concierge/decide'||u.pathname==='/concierge/stream'))return await advisor(req,res,u.pathname.slice('/concierge'.length));
  const knob=name=>{const m=new RegExp('(?:^|;\\s*)'+name+'=(\\d+)').exec(req.headers.cookie||'');return m?Number(m[1]):null;};
  if(u.pathname==='/site-config'){const c=JSON.parse(await readFile(HERE+'/siteConfig.json','utf8')),split=knob('sx_split');
   const pin=/(?:^|;\s*)sx_pin=([A-Za-z0-9._:-]+)/.exec(req.headers.cookie||'')?.[1];
   if(split!==null)c.abTests={...(c.abTests||{}),semantix_takeover:rolloutTest(split,{by:'harness',pins:pin?{[pin]:'semantix'}:{}})};return json(c);}
  if(knob('sx_slow')&&['/search','/fast-search','/autocomplete'].includes(u.pathname))await new Promise(r=>setTimeout(r,knob('sx_slow')));
  // ?__slowsearch=<ms>: only the full search is slow (suggestions answer at once), as with a slow model in production.
  if(knob('sx_slowsearch')&&['/search','/fast-search'].includes(u.pathname))await new Promise(r=>setTimeout(r,knob('sx_slowsearch')));
  if(u.pathname==='/events')return json(events.slice(-40));
  if(u.pathname==='/search'||u.pathname==='/fast-search'){const b=await body(req);events.push({at:Date.now(),kind:u.pathname,query:b.query});return json(await page(await rt.search({query:String(b.query||'').slice(0,200),limit:Math.min(Number(b.limit)||24,48)})));}
  if(u.pathname==='/search/load-more'||u.pathname==='/search/auto-load-more'){events.push({at:Date.now(),kind:u.pathname});return json(await page(await rt.search({cursor:String(u.searchParams.get('token')||''),limit:24})));}
  if(u.pathname==='/autocomplete'){const q=String(u.searchParams.get('query')||'').trim();if(q.length<2)return json([]);events.push({at:Date.now(),kind:'autocomplete',query:q});const r=await rt.suggest(q,{limit:Math.min(Number(u.searchParams.get('limit'))||10,24)});
   const rows=engineSuggestions(r.matches,local),full=await enrich(enginePage(r,local).products),by=new Map(full.map(x=>[x.id,x]));
   // ?__lean=1: rows shaped like production's /autocomplete for this store (suggestion, url, price, image; no id).
   if(knob('sx_lean'))return json(rows.map(x=>({suggestion:x.suggestion,source:'products-prefix',url:x.url,price:String(x.price??''),image:image(x.image)})));
   return json(rows.map(x=>({...by.get(x.id),...x,image:image(x.image)})));}
  if(req.method==='POST'){events.push({at:Date.now(),kind:u.pathname,body:await body(req)});return res.writeHead(204).end();}
  json({error:'not found'},404);
 }catch(e){json({error:e.message},500);}
}).listen(PORT,'127.0.0.1',()=>{const exit=scrapeExit();console.log('steimatzky harness on '+ME+' ·',p.productCards.length,'products · store requests go '+(exit.proxied?'through '+exit.kind+' proxy '+exit.host+':'+exit.port:'out directly (STUDIO_SCRAPE_PROXY is not set)'));});
