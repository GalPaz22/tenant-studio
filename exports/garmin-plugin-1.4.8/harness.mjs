// Local harness for the Garmin WooCommerce plugin (~/Desktop/garmin-plugin): a stand-in search page that loads the
// plugin's own assets against a mocked Semantix API, so the results takeover and the advisor can be seen without a
// WordPress install. Queries: "מרתון" opens the advisor (server trigger), "zzz" finds nothing (page-side trigger),
// an empty query shows the bare page (rotating placeholders in the search box), "fail" finds nothing and the advisor is refused (falls back to the results), anything else is a plain search.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const plugin=process.env.GARMIN_PLUGIN_DIR||resolve(import.meta.dirname,'garmin-plugin'),port=Number(process.env.PORT)||4394;
// 1.4.0: the eight watches carry real garmin.products spec sheets (harness-specs.json), so a comparison runs the
// server's own compareSpecs (SEMANTIX_SERVER_DIR, the dashboard-server checkout with concierge-compare.mjs).
const specs=JSON.parse(await readFile(resolve(import.meta.dirname,'harness-specs.json'),'utf8'));
const serverDir=process.env.SEMANTIX_SERVER_DIR||'/Users/galpaz/Desktop/dashboard-server-garmin-followups';
const {compareSpecs}=await import(resolve(serverDir,'concierge-compare.mjs')),{garminSpecs}=await import(resolve(serverDir,'tenants/garmin/specs.mjs'));
const names=specs.map(p=>p.name.replace(/^שעון ספורט\s*[-–]?\s*/,''));
const svg=n=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#f3f3f1"/><circle cx="150" cy="150" r="78" fill="#1b1f24"/><text x="150" y="158" font-family="Arial" font-size="20" fill="#fff" text-anchor="middle">${n.split(' ')[0]}</text></svg>`);
const products=names.map((name,i)=>({id:String(1000+i),name,price:specs[i].price,regularPrice:i%3?undefined:1299+i*350,onSale:false,url:'/product/'+(1000+i),image:svg(name),stockStatus:i===2?'outofstock':'instock',specialLabel:i===1}));
const cards=ids=>ids.map(i=>({product_id:products[i].id,name:products[i].name,price:products[i].price,...(products[i].regularPrice?{regular_price:products[i].regularPrice}:{}),in_stock:true,url:products[i].url,image:products[i].image,...(i===0?{match_reason:'קל, עם תוכניות אימון מובנות למרתון'}:{})}));
const comparison=ids=>{const idx=ids.map(id=>products.findIndex(p=>p.id===String(id))).filter(i=>i>=0);
 return {products:cards(idx).map((c,k)=>({...c,in_stock:idx[k]!==3,match_reason:undefined})),...compareSpecs(idx.map(i=>specs[i]),garminSpecs)};};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const body=req=>new Promise(r=>{let b='';req.on('data',c=>b+=c);req.on('end',()=>{try{r(JSON.parse(b||'{}'))}catch{r({})}});});
const page=async q=>{
 const php=await readFile(resolve(plugin,'garmin-plugin.php'),'utf8'),card=php.match(/<<<'HTML'\n([\s\S]*?)\nHTML;/)[1];
 const cfg={apiBase:'/api',apiKey:'test',query:q,cardTemplate:card,trackClicks:'0',platform:'woocommerce',loadingText:'מחפש מוצרים...',noResultsText:'לא נמצאו מוצרים',loadMoreText:'טען עוד תוצאות',resultsCountText:'נמצאו {count} תוצאות',specialLabelTemplate:'',saleLabelText:'מבצע',
  conciergeEnabled:'1',conciergeRephrase:'1',conciergeColor:'#111111',conciergeKicker:'Garmin Concierge',conciergeHeading:'בוא נמצא את מה שבאמת מתאים לך',conciergeIntroText:'בודק בשבילך את הקטלוג ומתאים המלצה.',conciergePlaceholder:'אפשר לדייק אותי כאן…',conciergeResultsBtnText:'לכל התוצאות',conciergeBackBtnText:'→ חזרה ליועץ',conciergeThinkingText:'בודק את הקטלוג בשבילך',conciergeResultCountText:'{count} תוצאות מתאימות',conciergeHintText:'אפשר ללחוץ על מוצר לפרטים',conciergeErrorText:'היועץ לא זמין כרגע',conciergeConnectErrorText:'היועץ לא זמין כרגע, אפשר לנסות שוב.'};
 return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Garmin plugin harness</title>
<script src="https://cdn.tailwindcss.com"></script><link rel="stylesheet" href="/assets/semantix-search.css"><link rel="stylesheet" href="/assets/semantix-autocomplete.css">
<style>body{margin:0;font-family:Arial,Helvetica,sans-serif;background:#fff}header.site{background:#000;color:#fff;padding:14px 24px;display:flex;gap:16px;align-items:center}header.site form{flex:1;display:flex}header.site input{flex:1;padding:9px 12px;border:0;border-radius:4px;font:inherit;color:#000}footer.site{background:#111;color:#999;padding:30px;text-align:center}h2{font-weight:800;font-size:40px;text-align:center}button{font-weight:700}</style></head>
<body><header class="site"><strong>GARMIN</strong><form action="/"><input name="s" value="${q.replace(/[&<"]/g,'')}" placeholder="חיפוש"></form></header><main id="main"></main><footer class="site">footer</footer>
<script>window.SemantixSearch=${JSON.stringify(cfg).replace(/</g,'\\u003c')}</script><script src="/assets/semantix-search.js"></script><script>window.SemantixAC=${JSON.stringify({apiBase:'/api',apiKey:'test',selector:'input[name="s"]',searchUrl:'/',currency:'₪',headerLabel:'גולשים חיפשו',placeholders:['שעון ספורט לחיילים','שעון צלילה מתקדם','שעון שאפשר לשלם איתו'],placeholderInterval:'3000'})}</script><script src="/assets/semantix-autocomplete.js"></script></body></html>`;
};
const beacons=[];
createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x');
 try{
  if(u.pathname.startsWith('/assets/')){res.writeHead(200,{'Content-Type':u.pathname.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-store'});return res.end(await readFile(resolve(plugin,'.'+u.pathname)));}
  if(u.pathname==='/api/profile/beacon'){let raw='';for await(const c of req)raw+=c;try{beacons.push(JSON.parse(raw));}catch{}return res.writeHead(204).end();}
  if(u.pathname==='/api/profile/beacons')return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(beacons));
  if(u.pathname==='/profile-test'){const ctx={type:'product',product:{id:'80949',name:'Forerunner®170 – שחור/צהוב',price:1499,sku:'010-03113-10',in_stock:true},categories:[{slug:'running-watches',name:'שעוני ריצה'},{slug:'garmin-watches',name:'שעוני גרמין'}]};
   return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(`<!doctype html><html dir="rtl"><head><meta charset="utf-8"><title>Forerunner 170 - Garmin</title><script>window.dataLayer=[];function gtag(){dataLayer.push(arguments)}gtag('consent','default',{analytics_storage:'denied'});</script></head><body class="single-product postid-80949">
<header><nav><a href="/product-category/watches/">שעונים</a></nav></header>
<h1>Forerunner 170</h1><div class="woocommerce-product-gallery"><a href="#img"><img alt="" width="80" height="80"></a></div>
<form class="variations_form"><table class="variations"><tr><td><select name="attribute_pa_colour"><option value="">בחר</option><option value="black">שחור</option></select></td></tr></table>
<button type="button" class="single_add_to_cart_button js-add-to-cart-button" data-product_id="80949">הוספה לסל</button></form>
<a href="#" class="stock">לבדיקת מלאי בסניפי הרשת</a>
<div class="woocommerce-tabs"><a href="#spec" id="spec">מפרט טכני</a></div>
<a href="tel:03-1234567">התקשרו</a> <a href="/product/forerunner-265/">Forerunner 265</a> <a href="https://www.youtube.com/watch?v=1">וידאו</a>
<p class="nothing">טקסט רגיל</p><div style="height:2000px"></div>
<button id="accept" onclick="gtag('consent','update',{analytics_storage:'granted'})">אישור עוגיות</button>
<script>window.SemantixProfile=${JSON.stringify({apiBase:'/api',apiKey:'test',consent:'1',page:ctx})}</script><script src="/assets/semantix-profile.js"></script></body></html>`);}
  if(u.pathname==='/api/autocomplete')return res.writeHead(200,{'Content-Type':'application/json'}).end('[]');
  // 1.4.8: early intent. "מפות"/"טיול" = advice (search takes 6 s), "קקק" = unclear; else closed.
  if(u.pathname==='/api/concierge/intent'){
   const {query=''}=await body(req);await wait(700);
   const reason=/מפות|טיול/.test(query)?'consultative':/קקק/.test(query)?'unclear':null;
   return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(reason?{open:true,trigger:{reason,query,product_ids:[],early:true}}:{open:false}));
  }
  if(u.pathname==='/api/search'){
   const {query=''}=await body(req);await wait(/מפות|טיול|קקק/.test(query)?6000:500);
   const none=/zzz|fail/.test(query),advice=/מרתון/.test(query);
   return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({products:none?[]:products,pagination:{hasMore:false},metadata:advice?{concierge:{enabled:true,should_open:true,display:'auto',reason:'non_literal',query,conversation_id:'cnv_harness',opener:'החיפוש שלך לא ממש נפתר בשורת חיפוש. ספר לי מה אתה מחפש ואעזור לצמצם.',product_ids:[]}}:{}}));
  }
  if(u.pathname==='/api/concierge/chat'){
   const b=await body(req);
   if(/fail/.test(b.trigger?.query||''))return res.writeHead(403,{'Content-Type':'application/json'}).end('{"error":"concierge_disabled"}');
   res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache'});
   const sse=(e,d)=>res.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`),follow=!!b.message;
   sse('meta',{conversation_id:b.conversation_id||'cnv_harness'});await wait(600);
   sse('tool_start',{tool:'search_catalog',query:b.message||b.trigger?.query});await wait(900);sse('tool_end',{tool:'search_catalog',products:[],count:18});await wait(700);
   if(Array.isArray(b.compare)){const c=comparison(b.compare);sse('comparison',c);await wait(900);
    const t='ה-**'+c.products[0].name+'** קל וקטן יותר, וה-**'+c.products[1].name+'** מחזיק יותר סוללה. לריצות ארוכות הייתי הולך על השני.';
    for(const w of t.split(/(?<= )/)){sse('text',{text:w});await wait(35);}sse('done',{});return res.end();}
   if(/שוו|מול/.test(b.message||'')){sse('tool_start',{tool:'compare_products'});await wait(700);sse('comparison',comparison(['1000','1001','1002']));await wait(500);
    const t='שלושתם שעוני ריצה, ההבדל בגודל ובסוללה: ה-**fēnix 8** מחזיק הכי הרבה, ה-**Forerunner 570** הכי קל.';
    for(const w of t.split(/(?<= )/)){sse('text',{text:w});await wait(35);}sse('done',{});return res.end();}
   if(/שגיאה/.test(b.message||'')){sse('error',{message:'אירעה תקלה זמנית. אפשר לנסות שוב.'});return res.end();}
   if(/ריסט/.test(b.message||'')){sse('text',{text:'טיוטה שנזרקת'});await wait(500);sse('text_reset',{});await wait(500);}
   if(/טקסט/.test(b.message||'')){sse('text',{text:'הטקסט מגיע לפני הכרטיסים. '});await wait(400);}
   sse('tool_start',{tool:'present_products'});await wait(500);sse('tool_end',{tool:'present_products',products:cards(follow?[4,7]:[0,1,4,3])});
   const text=follow?'בתקציב הזה הייתי הולך על **Garmin Forerunner 165** — כל מה שצריך לריצה, במחיר נוח. אם חשוב לך גם שימוש יומיומי, ה-**Vivoactive 6** מתאים יותר.':'למרתון ראשון הייתי מתחיל מ-**Garmin Forerunner 265**: קל, מסך AMOLED ותוכניות אימון מובנות. אם תרצה מפות וסוללה ארוכה יותר — **Forerunner 965**.\nמה התקציב שלך?';
   for(const w of text.split(/(?<= )/)){sse('text',{text:w});await wait(35);}
   await wait(300);sse('suggestions',{items:follow?['מה ההבדל ביניהם?','יש בצבע אחר?','משהו זול יותר']:['עד 1,500 ₪','עד 2,500 ₪','מעל 3,000 ₪']});
   sse('done',{});return res.end();
  }
  if(u.pathname==='/'||u.pathname.startsWith('/product/'))return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(u.pathname==='/'?await page(u.searchParams.get('s')||''):'<meta charset="utf-8"><p dir="rtl">עמוד מוצר (הדמיה). <a href="javascript:history.back()">חזרה</a></p>');
  res.writeHead(404).end();
 }catch(e){res.writeHead(500).end(String(e.message));}
}).listen(port,'127.0.0.1',()=>console.log('garmin plugin harness: http://localhost:'+port+'/?s=שעון למרתון ראשון'));
