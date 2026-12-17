// Local harness for the Yasha takeover plugin (../yasha-takeover/semantix-search): a saved copy of the live results
// page with the store's own theme CSS/JS (proxied once through /live/… and cached in fixtures/cache), the plugin's
// assets injected and everything else local, so nothing reaches production:
//   /api/*                          mocked Semantix API; /api/search answers from fixtures/results.json (studio rev 5)
//   /?wc-ajax=semantix_cards&ids=   the plugin's card endpoint, answered with the store's real cards (fixtures/cards.json,
//                                   cut from the live site's own listing pages, i.e. what its content-product renders)
//   /?s=<query>&post_type=product   results page; /events lists what the plugin sent
// The shadow plugin installed on the live site is stripped from the saved page (its inline config); LiteSpeed's
// combined bundle also carries its scripts, which stand down because ours load first.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const here=dirname(fileURLToPath(import.meta.url)),plugin=resolve(here,'../yasha-takeover/semantix-search'),port=Number(process.env.PORT)||4402;
const host='yashas-wood.co.il',assetUrl=/https?:(\\?\/){2}yashas-wood\.co\.il(\\?\/)(wp-content|wp-includes)/g,local=(m,a,b,dir)=>'/live'+b+dir;
const keepSrc=/jquery|litespeed\/js|wp-content\/themes|woocommerce\/assets/;
const dropInline=/gtag|dataLayer|fbq|googletagmanager|Semantix|clarity|hotjar|ttq|recaptcha|sbjs|wc_order_attribution|creditguard/;
const types={css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf'};
const events=[];
let storefront=null;const defaults=async()=>storefront??=await (async()=>{await import('dotenv/config');const {storefrontDefaults}=await import('../../core/takeover-control.mjs');const project=JSON.parse(await readFile(resolve(here,'../../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json'),'utf8'));return storefrontDefaults(project);})();
const results=()=>JSON.parse(readFileSync(resolve(here,'fixtures','results.json'),'utf8'));
async function live(path){
 if(!/^\/(wp-content|wp-includes)\//.test(path))return null;
 const ext=(/\.([a-z0-9]+)(?:\?|$)/i.exec(path)?.[1]||'').toLowerCase(),type=types[ext];if(!type)return null;
 const file=resolve(here,'fixtures','cache',createHash('sha1').update(path).digest('hex')+'.'+ext);
 let data;try{data=await readFile(file);}catch{
  const r=await fetch('https://'+host+path,{headers:{'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36',Referer:'https://'+host+'/'}});if(!r.ok)return null;
  data=Buffer.from(await r.arrayBuffer());await mkdir(dirname(file),{recursive:true});await writeFile(file,data);}
 return {type,data:/css|javascript/.test(type)?data.toString('utf8').replace(assetUrl,local):data};
}
const clean=html=>html
 .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g,(m,attrs,code)=>{const src=/\ssrc="([^"]+)"/.exec(attrs);if(/type="(application\/ld\+json|text\/template)"/.test(attrs))return m;return src?(keepSrc.test(src[1])?m:''):(dropInline.test(code)?'':m);})
 .replace(/<link[^>]+(preconnect|dns-prefetch|prefetch|preload)[^>]*>/g,'').replace(/<noscript>[\s\S]*?<\/noscript>/g,'')
 .replace(/https:(\\?\/){2}yashas-wood\.co\.il\\?\/wp-admin\\?\/admin-ajax\.php/g,'/native-ajax')
 .replace(/(<form[^>]+action=")https:\/\/yashas-wood\.co\.il\/?"/g,'$1/"').replace(assetUrl,local);
const inject=`<script>window.SemantixWooTracking={apiBase:'/api',apiKey:'local-qa-site-key',serverCartTracking:true,nativeClickTracking:true,productIdPrefix:''};</script>
<script src="/plugin/assets/semantix-commerce.js"></script><script src="/plugin/assets/semantix-config.js"></script>`;
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/live/')){const hit=await live(u.pathname.slice(5)+u.search);if(!hit){res.statusCode=404;return res.end();}res.writeHead(200,{'Content-Type':hit.type,'Cache-Control':'max-age=3600'});return res.end(hit.data);}
 if(u.pathname.startsWith('/plugin/')){const file=resolve(plugin,u.pathname.slice(8));if(!file.startsWith(plugin+'/assets/')){res.statusCode=404;return res.end();}res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(await readFile(file));}
 if(u.pathname==='/events')return json(res,events);
 if(u.pathname.startsWith('/api/')){
  let body='';for await(const c of req)body+=c;let data={};try{data=body?JSON.parse(body):{};}catch{}events.push({path:u.pathname,data,at:Date.now()});
  // Pages of 12 with the module's pagination shape; the token is "<query>|<offset>".
  const page=(query,offset)=>{const all=results()[query]||[],next=offset+12;return {products:all.slice(offset,next),total:all.length,pagination:{hasMore:next<all.length,nextToken:next<all.length?query+'|'+next:null}};};
  if(u.pathname==='/api/search')return json(res,page(String(data.query||'').trim(),0));
  if(u.pathname==='/api/search/load-more'){const [query,offset]=String(u.searchParams.get('token')||'').split('|');return json(res,page(query,Number(offset)||0));}
  // Suggestions come from production's yashas-wood module (read-only GET) so typing shows real rows.
  if(u.pathname==='/api/autocomplete'){const {apiKey,endpoint}=await defaults();const r=await fetch(new URL(endpoint).origin+'/autocomplete'+u.search,{headers:{'X-API-Key':apiKey}});return json(res,await r.json(),r.status);}
  return json(res,{});
 }
 if(u.searchParams.get('wc-ajax')==='semantix_cards'){
  events.push({path:'cards',ids:u.searchParams.get('ids'),at:Date.now()});
  const cards=JSON.parse(await readFile(resolve(here,'fixtures','cards.json'),'utf8')),out={};
  for(const id of String(u.searchParams.get('ids')||'').split(','))if(cards[id])out[id]=cards[id];
  // Cookie sx_slow_cards=1 delays the cards past the engine's 2.5 s limit, to see the template fallback.
  if(u.searchParams.has('slow')||/(?:^|; )sx_slow_cards=1/.test(req.headers.cookie||''))await new Promise(r=>setTimeout(r,4000));
  return json(res,{cards:out});
 }
 if(u.pathname==='/native-ajax'){events.push({path:'native-ajax'});return json(res,{});}
 const page=clean(await readFile(resolve(here,'fixtures','results.html'),'utf8')).replace('</head>',inject+'</head>');
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(page);
}catch(e){res.statusCode=500;res.end(String(e.stack||e));}}).listen(port,'127.0.0.1',()=>console.log('yasha harness http://127.0.0.1:'+port));
