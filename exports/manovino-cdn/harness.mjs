// Local demo of the concierge on the live Mano Vino site: the site is served through this origin with dist/semantix-manovino.js
// injected, and /concierge/decide + /concierge/chat are the real routes (dashboard-server worktree, CONCIERGE_SERVER) run
// here against the store's catalog, with gemini-3.5-flash-lite. Read-only: conversations are kept in memory instead of
// concierge_conversations, product clicks are logged here, and the site's analytics and live Semantix tracker are taken
// out of its pages so nothing from the demo reaches the store's reports.
//   node exports/manovino-cdn/build-bundle.mjs && node exports/manovino-cdn/harness.mjs → http://localhost:4396/AISearch/?q=...
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const HERE=new URL('./',import.meta.url),PORT=Number(process.env.PORT)||4396,SITE='https://www.manovino.co.il';
const SERVER=process.env.CONCIERGE_SERVER||'/Users/galpaz/Desktop/dashboard-server-manovino-concierge';
(await import(SERVER+'/node_modules/dotenv/lib/main.js')).default.config({path:SERVER+'/.env'});
const express=(await import(SERVER+'/node_modules/express/index.js')).default;
const {MongoClient}=await import(SERVER+'/node_modules/mongodb/lib/index.js');
const OpenAI=(await import(SERVER+'/node_modules/openai/index.mjs')).default;
const {mountConcierge}=await import(SERVER+'/concierge.mjs');

const mongo=await new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000}).connect();
// Every collection is the store's own, except the conversation log, which stays in this process.
const log=new Map(),conversations={createIndex:async()=>{},updateOne:async(q,u)=>{const k=q.conversation_id;log.set(k,{...(log.get(k)||{}),...(u.$set||{})});return {};},findOne:async q=>log.get(q.conversation_id)||null,find:()=>({sort(){return this;},limit(){return this;},project(){return this;},toArray:async()=>[...log.values()]}),aggregate:()=>({toArray:async()=>[]})};
const client=new Proxy(mongo,{get(t,k){if(k!=='db')return Reflect.get(t,k);return name=>{const db=t.db(name);return new Proxy(db,{get(d,m){if(m!=='collection')return Reflect.get(d,m);return c=>c==='concierge_conversations'?conversations:d.collection(c);}});};}});
const openai=new OpenAI({apiKey:process.env.OPENAI_API_KEY});
const deps={getMongoClient:async()=>client,getRedis:()=>null,getConciergeSettings:async s=>s,
 getQueryEmbedding:async text=>{try{return (await openai.embeddings.create({model:'text-embedding-3-large',input:text})).data[0]?.embedding||null;}catch(e){console.error('embedding',e.message);return null;}}};
// The store as server.js builds it from the manoVino user, with the rollout open to everyone here.
const STORE={dbName:'manoVino',products:'products',context:'',conciergeRollout:{enabled:true},conciergeEnabled:false};
const api=express();api.use(express.json({limit:'1mb'}));
api.use((req,res,next)=>{req.store=STORE;next();});
const events=[];
api.post('/search-to-cart',(req,res)=>{events.push({kind:'search-to-cart',...(req.body&&req.body.document)});console.log('search-to-cart',JSON.stringify(req.body));res.json({ok:true});});
api.post('/product-click',(req,res)=>{events.push({kind:'product-click',...req.body});console.log('product-click',JSON.stringify(req.body));res.json({ok:true});});
api.use((req,res,next)=>{if(req.path==='/concierge/decide'){const t=Date.now(),json=res.json.bind(res);res.json=v=>{console.log('decide',JSON.stringify(req.body.query),req.body.idle?'(idle)':'','→',v.open?v.trigger.reason:'closed',(Date.now()-t)+'ms');events.push({kind:'decide',query:req.body.query,idle:req.body.idle,shown:(req.body.shown||[]).length,answer:v});return json(v);};}next();});
mountConcierge(api,deps);
api.get('/events',(req,res)=>res.json(events));

// The site's pages, with the demo's tag in and the trackers out.
const TRACKERS=/rough-lab-9118|flashyapp|googletagmanager|googleoptimize|barilliance|fbq\(|connect\.facebook|hotjar|clarity\.ms|tiktok|gtag\(/;
function rewrite(html){
 // The site's addToCart and GiftAddedStepAlert sit in scripts that also call fbq( / gtag(; the concierge's cart button uses them: kept.
 html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,s=>TRACKERS.test(s)&&!/function (addToCart|GiftAddedStepAlert)\b/.test(s)?'':s);
 html=html.split(SITE).join('').split('https://manovino.co.il').join('');
 const tag='<script async src="/__mv/bundle.js" data-api="/__mv" data-key="harness"'+(process.env.IDLE_MS?' data-idle-ms="'+process.env.IDLE_MS+'"':'')+'></script>';
 return html.replace(/<\/head>/i,tag+'</head>');
}
const raw=req=>new Promise(r=>{const c=[];req.on('data',x=>c.push(x));req.on('end',()=>r(Buffer.concat(c)));});
createServer(async(req,res)=>{
 try{
  if(req.url==='/__mv/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(new URL('dist/semantix-manovino.js',HERE)));}
  if(req.url.startsWith('/__mv/')){req.url=req.url.slice(5);return api(req,res);}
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
}).listen(PORT,'127.0.0.1',()=>console.log('Mano Vino concierge demo on http://localhost:'+PORT+'/AISearch/?q=%D7%99%D7%99%D7%9F%20%D7%90%D7%93%D7%95%D7%9D%20%D7%9C%D7%A1%D7%98%D7%99%D7%99%D7%A7'));
