// Local demo of the bottle scan on the live Mano Vino site: the site is served through this origin with
// dist/semantix-manovino-scan.js injected, and POST /manovino/bottle-scan is the real route (dashboard-server worktree,
// SCAN_SERVER) against the store's catalog and bottle_images. Read-only: scan logs stay in this process (GET /__scan/log),
// and the site's analytics and live Semantix tracker are taken out of its pages.
//   node exports/manovino-cdn/build-scan.mjs && node exports/manovino-cdn/scan-harness.mjs → http://localhost:4411/?semantix_scan=1
//   HOST=0.0.0.0 … to try it from a phone on the same Wi-Fi (http://<this Mac's IP>:4411/?semantix_scan=1).
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const HERE=new URL('./',import.meta.url),PORT=Number(process.env.PORT)||4411,SITE='https://www.manovino.co.il';
const SERVER=process.env.SCAN_SERVER||'/Users/galpaz/Desktop/dashboard-server-manovino-scan';
// Packages (and .env) from the main checkout: a worktree's tracked node_modules can be incomplete.
const DEPS=process.env.SCAN_DEPS||'/Users/galpaz/Desktop/dashboard-server';
(await import(DEPS+'/node_modules/dotenv/lib/main.js')).default.config({path:DEPS+'/.env'});
const express=(await import(DEPS+'/node_modules/express/index.js')).default;
const {MongoClient}=await import(DEPS+'/node_modules/mongodb/lib/index.js');
const {createBottleScan}=await import(SERVER+'/tenants/manovino/bottle-scan.mjs');
const mongo=await new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000}).connect();
const log=[];
const scans={insertOne:async d=>{log.push(d);return {};},updateOne:async(q,u)=>{const d=log.find(x=>x.scan_id===q.scan_id);if(d)(d.events||(d.events=[])).push(...u.$push.events.$each);return {};}};
const db=new Proxy(mongo.db('manoVino'),{get(d,m){if(m!=='collection')return Reflect.get(d,m);return c=>c==='bottle_scans'?scans:d.collection(c);}});
const OpenAI=(await import(DEPS+'/node_modules/openai/index.mjs')).default;
const openai=new OpenAI({apiKey:process.env.OPENAI_API_KEY});
// The same embedding server.js uses for products.embedding (getQueryEmbedding).
const embedText=async text=>{try{return (await openai.embeddings.create({model:'text-embedding-3-large',input:text})).data[0]?.embedding||null;}catch(e){console.error('embedding',e.message);return null;}};
const scanner=createBottleScan({getDb:async()=>db,embedText});
scanner.index().then(i=>console.log('index',i.entries.length,'of',i.inStock,'in stock'));
const api=express();api.use(express.json({limit:'1mb'}));
api.use((req,res,next)=>{req.store={dbName:'manoVino'};next();});
api.post('/manovino/bottle-scan',scanner.handler);
api.post('/manovino/bottle-scan/event',scanner.event);
api.get('/log',(req,res)=>res.json(log));
const TRACKERS=/rough-lab-9118|flashyapp|googletagmanager|googleoptimize|barilliance|fbq\(|connect\.facebook|hotjar|clarity\.ms|tiktok|gtag\(/;
function rewrite(html){
 html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,s=>TRACKERS.test(s)&&!/function (addToCart|GiftAddedStepAlert)\b/.test(s)?'':s);
 html=html.split(SITE).join('').split('https://manovino.co.il').join('');
 return html.replace(/<\/head>/i,'<script async src="/__scan/bundle.js" data-api="/__scan" data-key="harness"></script></head>');
}
const raw=req=>new Promise(r=>{const c=[];req.on('data',x=>c.push(x));req.on('end',()=>r(Buffer.concat(c)));});
createServer(async(req,res)=>{
 try{
  if(req.url==='/__scan/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(new URL('dist/semantix-manovino-scan.js',HERE)));}
  if(req.url.startsWith('/__scan/')){req.url=req.url.slice(7);return api(req,res);}
  const body=req.method==='GET'||req.method==='HEAD'?undefined:await raw(req);
  const headers={'user-agent':req.headers['user-agent']||'Mozilla/5.0','accept':req.headers.accept||'*/*','accept-language':'he-IL,he;q=0.9'};
  if(req.headers.cookie)headers.cookie=req.headers.cookie;if(req.headers['content-type'])headers['content-type']=req.headers['content-type'];
  const r=await fetch(SITE+req.url,{method:req.method,headers,body,redirect:'manual'});
  const out={'Cache-Control':'no-store'},type=r.headers.get('content-type')||'';if(type)out['Content-Type']=type;
  const loc=r.headers.get('location');if(loc)out.Location=loc.replace(SITE,'').replace('https://manovino.co.il','');
  const cookies=r.headers.getSetCookie?.()||[];if(cookies.length)out['Set-Cookie']=cookies.map(c=>c.replace(/;\s*domain=[^;]*/i,'').replace(/;\s*secure/i,''));
  const buf=Buffer.from(await r.arrayBuffer());
  res.writeHead(r.status,out);res.end(type.includes('text/html')?rewrite(buf.toString('utf8')):buf);
 }catch(e){console.error(req.url,e.message);res.writeHead(502).end('upstream: '+e.message);}
}).listen(PORT,process.env.HOST||'127.0.0.1',()=>console.log('Mano Vino bottle scan demo on http://localhost:'+PORT+'/?semantix_scan=1'+(process.env.HOST?' (listening on '+process.env.HOST+')':'')));
