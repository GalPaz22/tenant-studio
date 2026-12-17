// Lookalike leads: stores shaped like a reference store (AYO: Shopify, ~2,700 products, Tranco rank 1.7M-3.4M).
// For every not-yet-audited store in the prospect pool it reads the catalog size with one or two light requests
// (Shopify product sitemaps, WooCommerce Store API total, else the sitemap's product URLs), keeps the stores whose
// catalog and traffic fit the profile, writes data/prospects/lookalikes.json and, with --queue, puts them at the front
// of the running prospect server's audit queue (http://127.0.0.1:4180).
//   node scripts/lookalike-leads.mjs [--min 500] [--max 8000] [--min-rank 400000] [--parallel 4] [--queue] [--source pool|shopify-il]
// --source shopify-il: the Israeli Shopify stores from scripts/storecensus-israel.mjs (any domain); their traffic rank is
// read from Tranco's API for the stores that fit, and stores in the top 400K are left out as too well known.
import {readFile,writeFile} from 'node:fs/promises';
import {pageFetcher,isShop} from '../core/prospect.mjs';

const argv=process.argv.slice(2),flag=(k,d)=>{const i=argv.indexOf('--'+k);return i<0?d:argv[i+1]&&!argv[i+1].startsWith('--')?Number(argv[i+1]):true;};
const MIN=flag('min',500),MAX=flag('max',8000),MIN_RANK=flag('min-rank',400000),PARALLEL=flag('parallel',4),QUEUE=argv.includes('--queue');
const GAP=Number(flag('gap',1000)),rateLimited=[];
const HOSTS=argv.includes('--hosts')?argv[argv.indexOf('--hosts')+1]:null;
const SOURCE=HOSTS?'hosts':argv[argv.indexOf('--source')+1]==='shopify-il'?'shopify-il':'pool',OUT_FILE=SOURCE==='pool'?'lookalikes.json':SOURCE==='hosts'?'lookalikes-hosts.json':'lookalikes-shopify.json';
const DIR='data/prospects',NOT=/\.(ac|gov|muni|idf|k12|net)\.il$/i;
const readJson=async(f,d)=>{try{return JSON.parse(await readFile(f,'utf8'));}catch{return d;}};
const get=pageFetcher(undefined,{timeoutMs:20000});
const wait=ms=>new Promise(r=>setTimeout(r,ms));

const locs=t=>(String(t).match(/<loc>[^<]+<\/loc>/g)||[]).map(l=>l.slice(5,-6).replace(/&amp;/g,'&'));
// Shopify answers one small public file with the store's country, currency and published product count.
// Shopify rate-limits a caller across all its stores, so a 429 means wait and try again, not "no store".
async function shopifyMeta(host){
 for(let attempt=0;attempt<4;attempt++){
  const r=await fetch(`https://${host}/meta.json`,{headers:{'user-agent':'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',accept:'application/json'},redirect:'follow',signal:AbortSignal.timeout(20000)})
   .then(async x=>({status:x.status,text:await x.text()})).catch(()=>null);
  if(r?.status===429){await wait(30000*(attempt+1));continue;}
  if(r?.status!==200)return null;
  try{const j=JSON.parse(r.text);if(!Number.isFinite(j.published_products_count))return null;
   return {platform:'shopify',products:j.published_products_count,collections:j.published_collections_count??null,country:j.country||null,currency:j.currency||null,name:j.name||null,city:j.city||null,via:'meta'};}catch{return null;}
 }
 return {rateLimited:true};
}
async function catalogSize(host,platform){
 const o=`https://${host}`;
 if(platform==='shopify'){const m=await shopifyMeta(host);if(m&&!m.rateLimited)return m;if(m?.rateLimited)return m;}
 if(!platform||platform==='woocommerce'){
  try{const r=await get(`${o}/wp-json/wc/store/v1/products?per_page=1`,{json:true});
   if(r.status===200&&r.text.trim().startsWith('[')){
    // The total is in a header the page fetcher does not return; the page count of per_page=100 is read instead.
    const p=await get(`${o}/wp-json/wc/store/v1/products?per_page=100&page=1`,{json:true});const n=JSON.parse(p.text).length;
    if(n<100)return {platform:'woocommerce',products:n,via:'store-api'};
    for(const page of [50,20,10,5,2]){await wait(800);const q=await get(`${o}/wp-json/wc/store/v1/products?per_page=100&page=${page}`,{json:true}).catch(()=>null);
     if(q?.status===200){const k=JSON.parse(q.text).length;if(k>0)return {platform:'woocommerce',products:(page-1)*100+k,via:'store-api',atLeast:k===100};}}
    return {platform:'woocommerce',products:100,via:'store-api',atLeast:true};
   }
  }catch{}
 }
 try{
  const sm=await get(`${o}/sitemap.xml`);if(sm.status!==200)return null;
  const all=locs(sm.text),prodMaps=all.filter(u=>/sitemap_products_\d|product-sitemap|sitemap.*product/i.test(u));
  if(prodMaps.length){let n=0;for(const u of prodMaps.slice(0,6)){await wait(800);const x=await get(u).catch(()=>null);if(x?.status===200)n+=(x.text.match(/<url>/g)||[]).length;}
   return {platform:/sitemap_products_/.test(prodMaps[0])?'shopify':/product-sitemap/.test(prodMaps[0])?'woocommerce':platform||null,products:n,via:'sitemap'};}
  const n=all.filter(u=>/\/(products?|items|product-page|p)\/[^/]+/i.test(u)).length;
  return n?{platform:platform||null,products:n,via:'sitemap-urls'}:null;
 }catch{return null;}
}

const [ranked,crawl,pipeline,audits]=await Promise.all([readJson(DIR+'/ranked.json',{sites:{}}),readJson(DIR+'/stores.json',{stores:{}}),readJson(DIR+'/pipeline.json',{}),
 import('node:fs').then(fs=>new Set(fs.readdirSync(DIR+'/audits').map(f=>f.replace(/\.json$/,''))))]);
const pool=new Map();
for(const s of Object.values(ranked.sites)){const h=s.movedTo||s.host;if(s.store&&isShop(s)&&!NOT.test(h)&&s.rank>=MIN_RANK)pool.set(h,{host:h,rank:s.rank,platform:s.platform});}
for(const s of Object.values(crawl.stores)){if(s.productUrls<20||NOT.test(s.host))continue;const r=pool.get(s.host);if(r)continue;
 // Not in Tranco's top million: less traffic than the band above, like AYO itself.
 if(Object.values(ranked.sites).some(x=>x.host===s.host&&x.rank<MIN_RANK))continue;
 pool.set(s.host,{host:s.host,rank:null,platform:Object.entries(s.hints||{}).sort((a,b)=>b[1]-a[1])[0]?.[0]==='product'?'woocommerce':null});}
if(SOURCE==='shopify-il'){pool.clear();const il=await readJson(DIR+'/shopify-il.json',{stores:{}});
 const known=new Set(Object.values(ranked.sites).map(s=>s.movedTo||s.host));
 for(const s of Object.values(il.stores))if(!known.has(s.host))pool.set(s.host,{host:s.host,rank:null,platform:'shopify',category:s.category});}
// --hosts <file>: one host per line (or a CSV whose first column is the host), measured whether audited or not.
if(SOURCE==='hosts'){pool.clear();for(const line of (await readFile(HOSTS,'utf8')).replace(/^\uFEFF/,'').split(/\r?\n/).slice(HOSTS.endsWith('.csv')?1:0)){const h=line.split(',')[0].trim().toLowerCase();if(h)pool.set(h,{host:h,rank:null,platform:null});}}
const todo=[...pool.values()].filter(s=>(SOURCE==='hosts'||!audits.has(s.host))&&!pipeline[s.host]?.excluded);
console.log(`בדיקת קטלוג ל־${todo.length} חנויות (פרופיל: ${MIN}-${MAX} מוצרים, דירוג ${MIN_RANK.toLocaleString()}+ או מחוץ למיליון)`);
const out=[];let done=0;
// A store that fits goes to the audit queue right away (after its traffic check), not at the end of the run.
let trancoAt=0;const admitted=new Set();
async function admit(x){
 if(SOURCE==='shopify-il'&&x.rank==null){
  const gap=1100-(Date.now()-trancoAt);if(gap>0)await wait(gap);trancoAt=Date.now();
  try{const j=await (await fetch(`https://tranco-list.eu/api/ranks/domain/${x.host}`,{signal:AbortSignal.timeout(15000)})).json();x.rank=j.ranks?.[0]?.rank??null;}catch{}
 }
 if(x.rank&&x.rank<MIN_RANK)return;
 const r=await fetch('http://127.0.0.1:4180/api/stores',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:x.host})}).then(r=>r.json()).catch(e=>({error:e.message}));
 if(!r.error){admitted.add(x.host);console.log(`  + ${x.host} · ${x.products} מוצרים · ${x.rank?'#'+x.rank.toLocaleString():'מחוץ למיליון'} → לבדיקה`);}
}
async function worker(){
 while(todo.length){const s=todo.shift();
  const c=await catalogSize(s.host,s.platform==='custom'?null:s.platform).catch(()=>null);done++;
  // Israeli stores only (StoreCensus's Israel list also holds stores abroad).
  if(c?.via==='meta'&&c.country!=='IL'&&c.currency!=='ILS'){await wait(GAP);continue;}
  if(c?.rateLimited){rateLimited.push(s.host);await wait(GAP);continue;}
  if(c){const x={...s,...c,platform:c.platform||s.platform};out.push(x);if(QUEUE&&x.products>=MIN&&x.products<=MAX)await admit(x);}
  if(done%20===0)console.log(`  ${done}… ${out.filter(x=>x.products>=MIN&&x.products<=MAX).length} מתאימות`);
  await wait(GAP);}
}
await Promise.all(Array.from({length:PARALLEL},worker));
// Traffic for stores outside the .il top-million list: Tranco's API, one request a second, only for catalog fits.
if(SOURCE==='shopify-il')for(const x of out.filter(x=>x.products>=MIN&&x.products<=MAX&&x.rank==null&&!QUEUE)){
 try{const j=await (await fetch(`https://tranco-list.eu/api/ranks/domain/${x.host}`,{signal:AbortSignal.timeout(15000)})).json();x.rank=j.ranks?.[0]?.rank??null;}catch{}
 await wait(1100);
}
const fit0=out.filter(x=>!(x.rank&&x.rank<MIN_RANK));
const fit=fit0.filter(x=>x.products>=MIN&&x.products<=MAX).sort((a,b)=>Math.abs(Math.log(a.products/2700))-Math.abs(Math.log(b.products/2700)));
await writeFile(DIR+'/'+OUT_FILE,JSON.stringify({profile:{ref:'thisisayo.com',products:2705,min:MIN,max:MAX,minRank:MIN_RANK},at:new Date().toISOString(),fit,measured:out},null,1));
if(rateLimited.length)console.log(`${rateLimited.length} חנויות לא נמדדו (הגבלת קצב של Shopify), אפשר להריץ שוב`);
console.log(`${fit.length} חנויות בפרופיל מתוך ${out.length} שנמדדו`);
for(const x of fit.slice(0,40))console.log(`  ${x.host} · ${x.platform||'?'} · ${x.products}${x.atLeast?'+':''} מוצרים · ${x.rank?'#'+x.rank.toLocaleString():'מחוץ למיליון'}`);
if(QUEUE&&fit.length){
 // Each store is registered in the leads pipeline (so the agent page lists it) and queued for its search audit.
 let ok=admitted.size;for(const x of fit.filter(x=>!admitted.has(x.host))){const r=await fetch('http://127.0.0.1:4180/api/stores',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({url:x.host})}).then(r=>r.json()).catch(e=>({error:e.message}));if(!r.error)ok++;}
 console.log(`נכנסו לתור הבדיקות: ${ok} מתוך ${fit.length}`);
}
