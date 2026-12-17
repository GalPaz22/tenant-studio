// Local harness for the Beautics WooCommerce plugin (./semantix-beautics): saved copies of the live home page and
// a live product-search page (./fixtures), with the store's own theme CSS/JS, the plugin's assets injected and the
// Semantix API mocked. Third-party and tracking scripts are dropped and the theme's own suggestion endpoint is
// pointed at /native-ajax here, so nothing reaches production; GET /native-ajax-count lists the admin-ajax actions the
// theme asked for (its suggestions are action matat_autocomplete_search) and the clicks the plugin reported.
// The store's static files (CSS, JS, images) are fetched once through /live/<host>/… and kept in fixtures/cache.
//   /            home page: type in the header search to see the dropdown
//   /?s=בייס      results page: Semantix cards (all-searches mode) in the theme's grid; "zzz" finds nothing;
//                 add &legacy=1 to render with the 1.7.2 card template (a template saved before sales existed)
//                 each result carries the store labels of its saved card as merchant badges, as the module returns them
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const here=dirname(fileURLToPath(import.meta.url)),plugin=resolve(here,'semantix-beautics'),port=Number(process.env.PORT)||4393;
const keepSrc=/jquery|themes\/vibes|slick|flickity|bootstrap|underscore|wp-util|lazyload|jquery-blockui|js-cookie/;
const dropInline=/gtag|dataLayer|fbq|googletagmanager|Semantix|clarity|hotjar|ttq|mylo|affwp|recaptcha|sbjs|wc_order_attribution/;
const nativeCalls=[],clicks=[];
const hosts=['www.beautics-shop.co.il','beautics-shop.b-cdn.net'],assetUrl=/https?:(\\?\/){2}(www\.beautics-shop\.co\.il|beautics-shop\.b-cdn\.net)(\\?\/)(wp-content|wp-includes)/g,local=(m,a,host,b,dir)=>'/live/'.replace(/\//g,b)+host+b+dir;
const types={css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',avif:'image/avif',gif:'image/gif',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf'};
const live=async(host,path)=>{
 if(!hosts.includes(host)||!/^\/(wp-content|wp-includes)\//.test(path))return null;
 const ext=(/\.([a-z0-9]+)(?:\?|$)/i.exec(path)?.[1]||'').toLowerCase(),type=types[ext];if(!type)return null;
 const file=resolve(here,'fixtures','cache',createHash('sha1').update(host+path).digest('hex')+'.'+ext);
 let data;try{data=await readFile(file);}catch{
  const r=await fetch('https://'+host+path,{headers:{'User-Agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126 Safari/537.36',Referer:'https://www.beautics-shop.co.il/'}});if(!r.ok)return null;
  data=Buffer.from(await r.arrayBuffer());await mkdir(dirname(file),{recursive:true});await writeFile(file,data);}
 return {type,data:/css|javascript/.test(type)?data.toString('utf8').replace(assetUrl,local):data};
};
const clean=html=>html
 .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/g,(m,attrs,code)=>{const src=/\ssrc="([^"]+)"/.exec(attrs);if(/type="(application\/ld\+json|text\/template)"/.test(attrs))return m;return src?(keepSrc.test(src[1])?m:''):(dropInline.test(code)?'':m);})
 .replace(/<link[^>]+(preconnect|dns-prefetch|prefetch|preload)[^>]*>/g,'').replace(/<noscript>(?:(?!<\/noscript>)[\s\S])*?googletagmanager[\s\S]*?<\/noscript>/g,'')
 .replace(/https:(\\?\/){2}www\.beautics-shop\.co\.il\\?\/wp-admin\\?\/admin-ajax\.php/g,'/native-ajax')
 .replace(/(<form role="search" action=")[^"]*"/g,'$1/"').replace(assetUrl,local);
const fixture=async name=>clean(await readFile(resolve(here,'fixtures',name),'utf8'));
const decode=s=>s.replace(/&#(\d+);/g,(m,n)=>String.fromCodePoint(+n)).replace(/&quot;/g,'"').replace(/&amp;/g,'&');
// Mock catalog from the cards on the saved results page; the first of every three gets a sale price.
const catalog=async()=>{
 const html=await readFile(resolve(here,'fixtures','results.html'),'utf8'),out=[];
 for(const card of html.split('<div class="product-col">').slice(1)){
  const id=/post-(\d+)/.exec(card)?.[1],name=/<a href="[^"]+" title="([^"]+)"/.exec(card)?.[1],url=/<a href="([^"]+)" title=/.exec(card)?.[1],image=/normal-image">\s*<img[^>]+?src="(https[^"]+)"/.exec(card)?.[1]?.replace(assetUrl,local);
  const amounts=[...card.matchAll(/<\/span>([\d,]+\.\d\d)<\/bdi>/g)].map(m=>Number(m[1].replace(/,/g,'')));
  if(!id||!name||!amounts.length||out.some(p=>p.id==='woo_product_'+id))continue;
  const price=Math.min(...amounts),i=out.length,labels=[...card.matchAll(/class="custom-label">([^<]+)</g)].map(m=>decode(m[1]).trim());
  out.push({_id:'mongo'+id,id:'woo_product_'+id,name:decode(name),url,image,price,...(i%3===0?{regularPrice:Math.round(price*1.4)+0.9}:{}),specialLabel:i===1?['default']:[],stockStatus:i===2||i===3?'outofstock':'instock',badges:labels.map((text,k)=>({text,kind:'merchant',order:k+1,source:'label-scan'}))});
 }
 return out;
};
const page=async(q,legacy,cards)=>{
 const php=await readFile(legacy?resolve(here,'../beautics-mobile/semantix-beautics/semantix-beautics.php'):resolve(plugin,'semantix-beautics.php'),'utf8'),card=php.match(/<<<HTML\n([\s\S]*?)\nHTML;/)[1].replaceAll("{$bag}","/live/wp-content/themes/vibes/assets/images/shopping-bag.svg");
 const ac={apiBase:'/api',apiKey:'test',selector:'.header-search-form input, input[name="s"]',minChars:2,debounce:200,maxHeight:450,widthMode:'match',fixedWidth:400,offset:8,currency:'₪',priceDecimals:'2',saleLabelText:'מבצע',clickAction:'url',newTab:0,headerLabel:'גולשים חיפשו',searchUrl:'/?post_type=product',silenceNative:process.env.NATIVE==='1'?0:1,nativeHide:'.header-search-drop',trackClicks:1,clickSource:'ai_search',platform:'woocommerce'};
 const search={apiBase:'/api',apiKey:'test',query:q,context:'',contentSelector:'.shop-products-holder',cardTemplate:card,storeCardsUrl:process.env.CARDS==='none'?'':'/?wc-ajax=semantix_cards'+(cards?'&harness='+cards:''),storeCardsTimeout:3000,gridClass:'shop-products-row product_col_count_4',priceDecimals:'2',specialLabelTemplates:{default:'<span class="custom-label">10 ב399 ש״ח</span>'},storeLabelTemplate:'<span class="custom-label semantix-store-label">{{text}}</span>',saleLabelText:'מבצע',stockLabelText:'אזל מהמלאי',fallbackImage:'/plugin/assets/semantix-no-image.png',trackClicks:1,clickSource:'ai_search',userId:'',platform:'woocommerce',loadingText:'מחפש מוצרים...',noResultsText:'לא נמצאו מוצרים',loadMoreText:'טען עוד תוצאות',resultsCountText:'נמצאו {count} תוצאות',nativeZero:0,conversationLogUrl:''};
 const json=o=>JSON.stringify(o).replace(/</g,'\\u003c');
 const foryou={server:'/pe',apiKey:'test',delay:Number(process.env.FY_DELAY??800)};
 let tags=`<link rel="stylesheet" href="/foryou/assets/foryou.css"><script>window.SemantixForYou=${json(foryou)}</script><script src="/foryou/assets/foryou.js"></script><link rel="stylesheet" href="/plugin/assets/semantix-autocomplete.css"><script>window.SemantixAC=${json(ac)}</script><script src="/plugin/assets/semantix-autocomplete.js"></script>`;
 if(q)tags+=`<link rel="stylesheet" href="/plugin/assets/semantix-search.css"><link rel="stylesheet" href="/plugin/assets/semantix-beautics.css"><script>window.SemantixSearch=${json(search)}</script><script src="/plugin/assets/semantix-search.js"></script>`;
 // 1.20.0 page views: semantix-profile.js with the page facts WordPress would give (PROFILE_CONSENT=1 → Consent Mode gate).
 tags+=`<script>window.SemantixProfile=${json({apiBase:'/api',apiKey:'test',consent:Number(process.env.PROFILE_CONSENT||0),page:q?{type:'search',query:q}:{type:'home'}})}</script><script src="/plugin/assets/semantix-profile.js"></script>`;
 let head='';
 if(q){// the plugin's wp_head block (1.17.0): hide the native grid + start /search early
  const block=php.match(/\?>\n(<style id="semantix-bt-pending">[\s\S]*?<\/script>)\n\t<\?php/)?.[1]||'';
  head=block.replace(/<\?php echo \$selector;[^?]*\?>/,'.shop-products-holder').replace(/<\?php echo wp_json_encode\( \$early \); \?>/,json({apiBase:'/api',apiKey:'test',query:q,context:''}));}
 return (await fixture(q?'results.html':'home.html')).replace(/<head>/,'<head>'+head).replace(/<\/body>/,tags+'</body>');
};
// Cut one product-col out of the saved page: up to its own closing tag (div depth back to 0).
const balance=h=>{let d=0;const re=/<(\/?)div\b[^>]*>/g;let m;while((m=re.exec(h))){d+=m[1]?-1:1;if(d===0)return h.slice(0,re.lastIndex);}return h;};
const cardCalls=[],beacons=[];
const body=req=>new Promise(r=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch{r({})}});});
const send=(res,data,type='application/json')=>res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'}).end(typeof data==='string'?data:JSON.stringify(data));
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 try{
  if(u.pathname.startsWith('/plugin/assets/')){const file=resolve(plugin,'.'+u.pathname.slice(7));if(!file.startsWith(plugin))return res.writeHead(403).end();return res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css':file.endsWith('.png')?'image/png':'text/javascript','Cache-Control':'no-store'}).end(await readFile(file));}
  if(u.pathname.startsWith('/foryou/assets/')){const dir=resolve(here,'../beautics-foryou/beautics-foryou/assets'),file=resolve(dir,u.pathname.slice(15));if(!file.startsWith(dir))return res.writeHead(403).end();return res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'}).end(await readFile(file));}
  if(u.pathname.startsWith('/live/')){const [,,host,...rest]=u.pathname.split('/'),hit=await live(host,'/'+rest.join('/')+u.search);return hit?res.writeHead(200,{'Content-Type':hit.type,'Cache-Control':'max-age=3600'}).end(hit.data):res.writeHead(404).end();}
  if(u.pathname==='/native-ajax'){let raw='';for await(const c of req)raw+=c;nativeCalls.push(new URLSearchParams(raw).get('action')||u.searchParams.get('action')||'?');return send(res,{total:0,result:'',url:'#'});}
  if(u.pathname==='/native-ajax-count')return send(res,{nativeCalls,clicks});
  if(u.pathname==='/api/autocomplete'){
   const q=(u.searchParams.get('query')||'').trim(),list=await catalog();
   const hits=/zzz/.test(q)?[]:[...list.filter(p=>p.name.includes(q)),...list.filter(p=>!p.name.includes(q))].slice(0,7);
   // Shape of the production endpoint, plus the id/regularPrice it sends once the server change is deployed.
   return send(res,hits.map((p,i)=>({suggestion:p.name,score:95-i,source:'products',url:'/product/'+p.id,price:p.price,image:p.image,id:p.id,...(p.regularPrice?{regularPrice:p.regularPrice}:{})})));
  }
  // A query with "cx" opens the concierge (as the server's metadata.concierge does live).
  if(u.pathname==='/api/search'){const b=await body(req);const cx=/cx/.test(b.query||'');return send(res,{products:/zzz/.test(b.query||'')?[]:await catalog(),pagination:{hasMore:false},metadata:cx?{concierge:{reason:'semantic_fallback',query:b.query,conversation_id:'cx-harness-1',product_ids:[]}}:{}});}
  if(u.pathname==='/api/concierge/chat'){
   const b=await body(req),list=(await catalog()).slice(0,4);
   res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'});
   const ev=(e,d)=>res.write('event: '+e+'\ndata: '+JSON.stringify(d)+'\n\n'),wait=ms=>new Promise(r=>setTimeout(r,ms));
   ev('meta',{conversation_id:'cx-harness-1'});await wait(500);
   ev('tool_end',{tool:'present_products',products:list.map(p=>({product_id:p.id,name:p.name,price:p.price,image:p.image,url:'/product/'+p.id,match_reason:'מתאים לבסיס גמיש ועמיד'}))});
   for(const w of (b.message?'הבנתי, הנה עוד כמה אפשרויות שיתאימו לך.':'בחרתי לך ארבעה בסיסים שמתאימים למה שחיפשת. **הבסיס הגמיש** הוא הכי פופולרי.').split(' ')){ev('text',{text:w+' '});await wait(40);}
   return res.end();
  }
  if(u.pathname==='/api/profile/beacon'){let raw='';for await(const c of req)raw+=c;try{beacons.push(JSON.parse(raw))}catch{beacons.push({bad:raw})}return res.writeHead(204).end();}
  if(u.pathname==='/profile-beacons')return send(res,beacons);
  if(u.pathname==='/api/product-click'){clicks.push(await body(req));return res.writeHead(204).end();}
  // Promotion engine: discover is read-only, so PE_KEY=<key> proxies it to the real server; signals never leave.
  if(u.pathname==='/pe/promotions/discover'){
   const b=await body(req);
   if(process.env.PE_KEY){const r=await fetch((process.env.PE_BASE||'https://promotion-engine-nnsk.onrender.com')+'/promotions/discover',{method:'POST',headers:{'content-type':'application/json','x-api-key':process.env.PE_KEY},body:JSON.stringify(b)});return send(res,await r.json());}
   const list=await catalog();return send(res,{hasSignals:u.searchParams.has('p'),personalized:true,products:list.map(p=>({...p,originalPrice:p.regularPrice??p.price,category:[p.id.length%2?'מניקור ופדיקור':'טיפוח העור'],softCategory:[]}))});
  }
  if(u.pathname==='/pe/pe/signal'){clicks.push({pe:await body(req)});return send(res,{ok:true});}
  if(u.pathname.startsWith('/api/'))return send(res,{});
  if(u.pathname.startsWith('/product/'))return send(res,'<meta charset="utf-8"><p dir="rtl">עמוד מוצר (הדמיה): '+u.pathname.slice(9)+'. <a href="/">חזרה</a></p>','text/html');
  // The store's own cards (plugin semantix-beautics-cards): the real Vibes cards from the saved results page, by id.
  // Page ?cards=off → 500 (template fallback), ?cards=slow → 5 s (timeout → template); env CARDS / CARDS_DELAY=ms do the same for every page, CARDS_MISSING=<id> leaves one out (default 210633).
  if(u.pathname==='/'&&u.searchParams.get('wc-ajax')==='semantix_cards'){
   cardCalls.push(u.search);
   const mode=u.searchParams.get('harness')||process.env.CARDS||'';
   if(mode==='off')return res.writeHead(500).end('off');
   if(mode==='slow'||process.env.CARDS_DELAY)await new Promise(r=>setTimeout(r,Number(process.env.CARDS_DELAY)||5000));
   const html=await fixture('results.html'),blocks={},missing=process.env.CARDS_MISSING??'210633';
   for(const part of html.split('<div class="product-col">').slice(1)){const id=/post-(\d+)/.exec(part)?.[1];if(id&&!blocks[id])blocks[id]=('<div class="product-col">'+part).replace(/<\/div>\s*(<\/div>\s*)*$/,m=>m).split(/(?=<div class="product-col">)/)[0];}
   const ids=(u.searchParams.get('ids')||'').split(',').filter(Boolean),cards={};
   for(const id of ids){if(id!==missing&&blocks[id])cards[id]=balance(blocks[id]);}
   return send(res,{cards,order:Object.keys(cards).map(Number),missing:ids.filter(i=>!cards[i]).map(Number),version:'harness'});
  }
  if(u.pathname==='/cards-calls')return send(res,cardCalls);
  if(u.pathname==='/')return send(res,await page(u.searchParams.get('s')||'',u.searchParams.has('legacy'),u.searchParams.get('cards')||''),'text/html');
  res.writeHead(404).end();
 }catch(e){res.writeHead(500).end(String(e.stack||e.message));}
}).listen(port,'127.0.0.1',()=>console.log('beautics plugin harness: http://localhost:'+port+'/  ·  http://localhost:'+port+'/?s=בייס&post_type=product'));
