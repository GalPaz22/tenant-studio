// Local demo of the sale popup on the live Mano Vino site: pages are served through this origin with
// dist/semantix-manovino-foryou.js injected and the store's trackers removed. /pe/discover is read from the real promotion
// engine; /pe/signal is swallowed and logged here, so nothing from the demo reaches the store's profiles.
//   node exports/manovino-foryou/build-bundle.mjs && node exports/manovino-foryou/harness.mjs → http://localhost:4397/
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const HERE=new URL('./',import.meta.url),PORT=Number(process.env.PORT)||4397,SITE='https://www.manovino.co.il';
const ENGINE=process.env.PROMO_API||'https://promotion-engine-nnsk.onrender.com';
// /concierge/bundle: the live API by default; CHAT_UPSTREAM=http://localhost:4396/__mv runs it against a local dashboard-server (manovino-cdn harness).
const UPSTREAM=process.env.CHAT_UPSTREAM||'https://api.semantix-ai.com';
const TRACKERS=/rough-lab-9118|flashyapp|googletagmanager|googleoptimize|barilliance|fbq\(|connect\.facebook|hotjar|clarity\.ms|tiktok|gtag\(/;
function rewrite(html){
 html=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,s=>TRACKERS.test(s)?'':s);
 html=html.split(SITE).join('').split('https://manovino.co.il').join('');
 return html.replace(/<\/head>/i,'<script async src="/__mvfy/bundle.js" data-api="/__mvfy" data-chat="/__mvfy" data-delay="'+(process.env.DELAY||1500)+'"></script></head>');
}
const raw=req=>new Promise(r=>{const c=[];req.on('data',x=>c.push(x));req.on('end',()=>r(Buffer.concat(c)));});
createServer(async(req,res)=>{
 try{
  if(req.url==='/__mvfy/bundle.js'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(await readFile(new URL('dist/semantix-manovino-foryou.js',HERE)));}
  if(req.url==='/__mvfy/concierge/bundle'){const b=await raw(req);const r=await fetch(UPSTREAM+'/concierge/bundle',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':req.headers['x-api-key']},body:b});res.writeHead(r.status,{'Content-Type':'application/json'});return res.end(Buffer.from(await r.arrayBuffer()));}
  if(req.url==='/__mvfy/pe/signal'){const b=await raw(req);console.log('signal',b.toString());res.writeHead(200,{'Content-Type':'application/json'});return res.end('{"ok":true}');}
  if(req.url==='/__mvfy/promotions/discover'){const b=await raw(req);const r=await fetch(ENGINE+'/promotions/discover',{method:'POST',headers:{'Content-Type':'application/json','x-api-key':req.headers['x-api-key']},body:b});res.writeHead(r.status,{'Content-Type':'application/json'});return res.end(Buffer.from(await r.arrayBuffer()));}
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
}).listen(PORT,'127.0.0.1',()=>console.log('Mano Vino sale popup demo on http://localhost:'+PORT+'/'));
