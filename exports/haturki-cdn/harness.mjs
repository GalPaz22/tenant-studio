// Local check of the production bundle on the live Haturki site: pages go through this origin with
// dist/semantix-haturki.js as the store's tag would load it, answered by the studio's saved Haturki project.
// Static files and images stay on the store, so only pages pass here (the store reacts to volume from one address).
// Read-only: nothing is written to the site, to production configuration or to the database.
//   ?__split=<0-100>  the share for Semantix in this harness's /site-config (default 100)
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {rolloutTest} from '../../core/takeover-control.mjs';
const ROOT='/Users/galpaz/Desktop/tenant-studio',HERE=ROOT+'/exports/haturki-cdn',PORT=Number(process.argv[2])||4397;
(await import(ROOT+'/node_modules/dotenv/lib/main.js')).default.config({path:ROOT+'/.env'});
const {createDraftRuntime}=await import(ROOT+'/runtime.mjs'),{hash}=await import(ROOT+'/core/catalog.mjs'),{enginePage,engineSuggestions}=await import(ROOT+'/core/takeover-preview.mjs');
const https=(await import('node:https')).default,{scrapeAgent,scrapeExit}=await import(ROOT+'/core/egress.mjs');
function upstream(url,{method='GET',headers={},body}={}){
 return new Promise((ok,fail)=>{
  const req=https.request(url,{method,headers,agent:scrapeAgent()},res=>{const c=[];res.on('data',x=>c.push(x));res.on('error',fail);
   res.on('end',()=>ok({status:res.statusCode,type:String(res.headers['content-type']||''),location:res.headers.location||null,cookies:res.headers['set-cookie']||[],body:Buffer.concat(c)}));});
  req.setTimeout(30000,()=>req.destroy(Error('store timeout')));req.on('error',fail);req.end(body);
 });
}
const p=JSON.parse(await readFile(ROOT+'/data/5d6b22bb-881d-4fdd-b23e-7771ab46f9f3.json','utf8')),rev=structuredClone(p.revisions.at(-1));
const SITE='https://www.haturki.com',ME='http://localhost:'+PORT;
const rt=createDraftRuntime({...p,productCardsProfileHash:hash(rev.profile)},rev),events=[];
const local=u=>typeof u==='string'?u.replace(SITE,ME):u;
const raw=req=>new Promise(r=>{const c=[];req.on('data',x=>c.push(x));req.on('end',()=>r(Buffer.concat(c)));});
const body=async req=>{try{return JSON.parse((await raw(req)).toString()||'{}')}catch{return {}}};
const jar=new Map();
// Pages link here; /pub/ (static files, images) stays on the store.
const rewrite=t=>t.split(SITE+'/').join(ME+'/').split(ME+'/_next/').join(SITE+'/_next/').split('https:\\/\\/www.haturki.com\\/').join('http:\\/\\/localhost:'+PORT+'\\/').split('http:\\/\\/localhost:'+PORT+'\\/_next\\/').join('https:\\/\\/www.haturki.com\\/_next\\/').split(SITE).join(ME);
// The store's own data APIs (regions, products, facets) refuse a localhost origin (CORS), so the page's fetch to them is routed
// through /__px/<host>/..., GET only: nothing is ever written to the store's backend from here.
const PX=['haturki-rms.youleap.com','youleap-haturki.s3.eu-west-1.amazonaws.com'];
const SHIM='<script>(function(){var H='+JSON.stringify(PX)+',of=window.fetch;window.fetch=function(i,o){try{var u=new URL(String(i&&i.url||i),location.href);if(H.indexOf(u.host)>-1&&(!o||!o.method||/^get$/i.test(o.method))&&!(i&&i.method&&!/^get$/i.test(i.method))){var h={};if(o&&o.headers)try{new Headers(o.headers).forEach(function(v,k){h[k]=v;});}catch(e){}return of.call(this,"/__px/"+u.host+u.pathname+u.search,{headers:h});}}catch(e){}return of.apply(this,arguments);};})();</script>';
async function pxy(req,res,u){
 const m=/^\/__px\/([^/]+)(\/.*)?$/.exec(u.pathname);
 if(!m||!PX.includes(m[1])||req.method!=='GET'){res.writeHead(403);return res.end('blocked');}
 const h={'User-Agent':req.headers['user-agent']||'Mozilla/5.0','Accept':req.headers.accept||'*/*'};
 for(const k of ['x-medusa-access-token','x-publishable-api-key','authorization'])if(req.headers[k])h[k]=req.headers[k];
 const r=await upstream('https://'+m[1]+(m[2]||'/')+u.search,{headers:h});
 res.writeHead(r.status,{'Content-Type':r.type,'Cache-Control':'no-store'});res.end(r.body);
}
async function proxy(req,res,u){
 if(u.searchParams.has('__split')){const v=u.searchParams.get('__split');u.searchParams.delete('__split');res.writeHead(302,{'Set-Cookie':'sx_split='+(/^\d+$/.test(v)?v:'')+'; Path=/; SameSite=Lax','Location':u.pathname+u.search});return res.end();}
 const headers={'User-Agent':req.headers['user-agent']||'Mozilla/5.0','Accept':req.headers.accept||'*/*','Accept-Language':'he-IL,he;q=0.9'};
 for(const h of ['content-type','x-requested-with'])if(req.headers[h])headers[h]=req.headers[h];
 if(jar.size)headers.Cookie=[...jar].map(([k,v])=>k+'='+v).join('; ');
 const b=['GET','HEAD'].includes(req.method)?undefined:await raw(req);
 const r=await upstream(SITE+u.pathname+u.search,{method:req.method,headers,body:b&&b.length?b:undefined});
 for(const c of r.cookies){const m=/^([^=;]+)=([^;]*)/.exec(c);if(m)jar.set(m[1],m[2]);}
 const out={'Content-Type':r.type,'Cache-Control':/text\/html|json/.test(r.type)?'no-store':'public, max-age=600'};if(r.location)out.Location=r.location.replace(SITE,ME);
 if(/text\/html|json/.test(r.type)){
  // Next streams the page as length-prefixed flight rows: the body must stay byte-identical, so no URL rewriting here.
  let t=r.body.toString('utf8');
  if(/text\/html/.test(r.type))t=t.replace(/<head[^>]*>/,m=>m+SHIM);
  if(/text\/html/.test(r.type))t=t.replace('</head>',()=>'<script async src="/__sx/bundle.js" data-key="harness" data-api="/__sx"></script><link rel="stylesheet" href="/__sx/concierge.css"><script async src="/__sx/concierge.js"></script></head>');
  res.writeHead(r.status,out);return res.end(t);
 }
 res.writeHead(r.status,out);res.end(r.body);
}

// The shopper concierge (demo only): the studio decides and answers (its open demo routes); product links stay on this origin.
const STUDIO='http://localhost:'+(process.env.STUDIO_PORT||4320)+'/demo/'+p.id+'/__semantix/concierge';
const advised=e=>e.products?{...e,products:e.products.map(x=>({...x,url:typeof x.url==='string'?local(x.url):x.url}))}:e;
async function advisor(req,res,path){
 const r=await fetch(STUDIO+path,{method:'POST',headers:{'Content-Type':'application/json'},body:await raw(req)});
 res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'application/json','Cache-Control':'no-store','X-Accel-Buffering':'no'});
 if(path!=='/stream'||!r.body)return res.end(await r.text());
 const decoder=new TextDecoder();let buffer='';
 for await(const chunk of r.body){buffer+=decoder.decode(chunk,{stream:true});for(let i;(i=buffer.indexOf('\n'))>=0;buffer=buffer.slice(i+1)){const line=buffer.slice(0,i).trim();if(line)res.write(JSON.stringify(advised(JSON.parse(line)))+'\n');}}
 res.end();
}
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 if(u.pathname.startsWith('/__px/'))return pxy(req,res,u).catch(e=>{res.writeHead(502);res.end(String(e));});
 if(!u.pathname.startsWith('/__sx/'))return proxy(req,res,u).catch(e=>{res.writeHead(502);res.end(String(e));});
 u.pathname=u.pathname.slice(5);
 const json=(v,code=200)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v));};
 try{
  if(u.pathname==='/concierge.js'||u.pathname==='/concierge.css'){res.writeHead(200,{'Content-Type':u.pathname.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(HERE+u.pathname));}
  // Demo rule: the concierge opens only for "דה פייל" (The Pale, a rosé the store does not carry). Decided here, not by a model.
  if(req.method==='POST'&&u.pathname==='/concierge/decide'){
   const b=await body(req),query=String(b.query||'').replace(/[\u200e\u200f]/g,'').trim();
   if(!/^(?:דה|ה|the)\s*(?:פייל|פאל|pale)(?:\s+(?:רוזה|rose|rosé))?$/i.test(query.replace(/\s+/g,' ')))return json({open:false});
   return json({open:true,trigger:{enabled:true,should_open:true,display:'auto',reason:'merchant_policy',query,opener:'',product_ids:[]}});
  }
  if(req.method==='POST'&&u.pathname==='/concierge/stream')return await advisor(req,res,'/stream');
  if(u.pathname==='/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(HERE+'/dist/semantix-haturki.js'));}
  if(u.pathname==='/site-config'){const m=/(?:^|;\s*)sx_split=(\d+)/.exec(req.headers.cookie||''),c=JSON.parse(await readFile(HERE+'/siteConfig.json','utf8'));c.abTests={...(c.abTests||{}),semantix_takeover:rolloutTest(m?Number(m[1]):100,{by:'harness'})};return json(c);}
  if(u.pathname==='/events')return json(events.slice(-60));
  if(u.pathname==='/search'||u.pathname==='/fast-search'){const b=await body(req);events.push({at:Date.now(),kind:u.pathname,query:b.query});return json(enginePage(await rt.search({query:String(b.query||'').slice(0,200),limit:Math.min(Number(b.limit)||24,48)}),local));}
  if(u.pathname==='/search/load-more'||u.pathname==='/search/auto-load-more'){events.push({at:Date.now(),kind:u.pathname});return json(enginePage(await rt.search({cursor:String(u.searchParams.get('token')||''),limit:24}),local));}
  if(u.pathname==='/autocomplete'){const q=String(u.searchParams.get('query')||'').trim();if(q.length<2)return json([]);events.push({at:Date.now(),kind:'autocomplete',query:q});const r=await rt.suggest(q,{limit:Math.min(Number(u.searchParams.get('limit'))||10,24)}),full=enginePage(r,local).products,by=new Map(full.map(x=>[x.id,x]));return json(engineSuggestions(r.matches,local).map(x=>({...by.get(x.id),...x})));}
  if(req.method==='POST'){events.push({at:Date.now(),kind:u.pathname,body:await body(req)});return res.writeHead(204).end();}
  json({error:'not found'},404);
 }catch(e){json({error:e.message},500);}
}).listen(PORT,'127.0.0.1',()=>{const exit=scrapeExit();console.log('haturki harness on '+ME+' ·',p.productCards.length,'products · store requests go '+(exit.proxied?'through '+exit.kind+' proxy '+exit.host+':'+exit.port:'out directly (STUDIO_SCRAPE_PROXY is not set)'));});
