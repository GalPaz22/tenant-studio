// Read-only production analysis. Only aggregates and product/query evidence are written.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {allocateMerchandiseCents} from '../tmp/semantix-real-analytics/lib/search-product-money.js';
import {readRollout} from '../core/takeover-control.mjs';
const DAY=864e5, end=new Date(process.env.SHIPI_REPORT_AS_OF||Date.now()), start=new Date('2026-11-16T06:31:31Z'), mature=+end-DAY;
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const pid=v=>String(v??'').replace(/^woo_product_/,'').trim();
const sid=r=>String(r.session_id||r.sessionId||'');
const at=r=>+new Date(r.timestamp||r.created_at);
const bot=r=>/bot\b|bot\/|crawl|spider|headless|lighthouse|facebookexternalhit|bingpreview|ahrefs|semrush/i.test(r.user_agent||'')||/^(studio|audit|test|preview)[-_:]/i.test(sid(r));
const round=n=>Math.round(n*100)/100;
const reportDate=process.env.SHIPI_REPORT_DATE||'2026-11-23';
if(!/^\d{4}-\d{2}-\d{2}$/.test(reportDate))throw Error('Invalid report date');
const out=new URL(`../reports/shipi-purchase-${reportDate}/`,import.meta.url);
const project=JSON.parse(await readFile(new URL('../data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json',import.meta.url),'utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
const projection={session_id:1,sessionId:1,timestamp:1,created_at:1,received_at:1,query:1,search_query:1,search_id:1,visit_id:1,event_id:1,event_type:1,product_id:1,variant_id:1,product_name:1,product_url:1,line_items:1,items:1,order_id:1,total_price:1,currency:1,source:1,platform:1,user_agent:1,searchEngine:1,searchMode:1,searchPhase:1,deliveredProducts:1,deliveredIds:1,zero_results:1,ab_tests:1,financial_status:1,status:1};
let queries,clicks,carts,orders,rollout,sources,head;
try{
 await c.connect();const db=c.db('shipi');rollout=await readRollout(project,{client:c});
 const get=async(name,from)=>{const rows=await db.collection(name).aggregate([{$match:{$expr:{$and:[{$gte:[{$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}},from]},{$lt:[{$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}},end]}]}}},{$project:projection},{$limit:100001}],{maxTimeMS:60000}).toArray();if(rows.length>100000)throw Error('Truncated '+name);return rows;};
 [queries,clicks,carts,orders,head]=await Promise.all([get('queries',new Date('2026-10-01T00:00:00Z')),get('product_clicks',start),get('cart',start),get('checkout_events',start),db.collection('semantix_module').findOne({_id:'shipi:head'},{projection:{_id:0,revision:1,publishedAt:1,digest:1}})]);
 sources={queries:queries.length,product_clicks:clicks.length,cart:carts.length,checkout_events:orders.length,truncated:false};
}finally{await c.close()}
const blocked=new Set([...Object.keys(rollout.pins||{}),...[...queries,...clicks,...carts,...orders].filter(bot).map(sid)].filter(Boolean));
const eligible=r=>sid(r)&&!blocked.has(sid(r))&&!bot(r);
const current=queries.filter(q=>at(q)>=+start&&eligible(q)&&/^shipi@\d+$/.test(q.searchEngine||'')).sort((a,b)=>at(a)-at(b));
const bySession=new Map();for(const q of current){const s=sid(q);if(!bySession.has(s))bySession.set(s,[]);bySession.get(s).push(q);}
const cohort=new Map([...bySession].filter(([,qs])=>at(qs[0])<=mature));
const productIds=q=>new Set([...(q.deliveredIds||[]),...(q.deliveredProducts||[]).map(p=>typeof p==='object'?p.id||p.product_id:p)].map(pid).filter(Boolean));
const searchFor=r=>{const qs=cohort.get(sid(r));if(!qs)return null;const qt=norm(r.search_query);if(!qt)return null;return [...qs].reverse().find(q=>norm(q.query)===qt&&at(q)<=at(r)&&at(r)-at(q)<=DAY&&at(r)-at(qs[0])<=DAY);};
const evidence=[];
for(const k of clicks.filter(eligible)){
 if(k.source!=='inject')continue; // Native category/product grids inherit a stale query cookie.
 const q=searchFor(k);if(!q)continue;const ids=productIds(q),product=pid(k.product_id);
 if(!product||!ids.has(product))continue;
 evidence.push({q,k,product,at:at(k),session:sid(k)});
}
for(const e of evidence)e.cart=carts.filter(eligible).filter(a=>sid(a)===e.session&&pid(a.product_id)===e.product&&norm(a.search_query)===norm(e.q.query)&&at(a)>=e.at&&at(a)-e.at<=DAY&&a.source==='woocommerce_add_to_cart').sort((a,b)=>at(a)-at(b))[0];
const seenOrders=new Map(),conflicts=new Set();let duplicateOrders=0;
const signature=o=>JSON.stringify([sid(o),o.total_price,o.currency,o.line_items]);
for(const o of orders){if(o.event_type!=='checkout_completed'||!o.order_id||o.source!=='woocommerce_paid_order')continue;const key=String(o.order_id),prev=seenOrders.get(key);if(prev){duplicateOrders++;if(signature(prev)!==signature(o))conflicts.add(key);}else seenOrders.set(key,o);}
const unique=[...seenOrders].filter(([id])=>!conflicts.has(id)).map(([,o])=>o);
const historicalZero=new Map();for(const q of queries){if(q.zero_results!==true||at(q)>=+start||!eligible(q))continue;const n=norm(q.query),xs=historicalZero.get(n)||[];xs.push({at:new Date(at(q)).toISOString(),engine:q.searchEngine||'unknown'});historicalZero.set(n,xs);}
const lines=[],searchOrders=[],sessionOrders=[];let invalidMoneyOrders=0;
for(const o of unique){
 const qs=cohort.get(sid(o));if(!eligible(o)||!qs||at(o)<at(qs[0])||at(o)-at(qs[0])>DAY)continue;
 if(/cancel|refund|void|failed|pending|unpaid/i.test(String(o.status||o.financial_status||'')))continue;
 const orderKey=String(o.order_id), normalized={...o,items:o.line_items};const values=allocateMerchandiseCents(normalized);
 if(!values)invalidMoneyOrders++;
 sessionOrders.push(o);
 let matched=false;
 for(const [i,item] of (o.line_items||[]).entries()){
  const product=pid(item.product_id),vid=pid(item.variant_id);
  const touches=evidence.filter(e=>e.session===sid(o)&&e.product===product&&e.at<=at(o)&&at(o)-at(e.q)<=DAY&&(!vid||!e.k.variant_id||pid(e.k.variant_id)===vid)).sort((a,b)=>b.at-a.at);
  const e=touches[0];if(!e)continue;matched=true;
  const hasCart=touches.some(x=>norm(x.q.query)===norm(e.q.query)&&x.cart&&at(x.cart)<=at(o)&&(!vid||!x.cart.variant_id||pid(x.cart.variant_id)===vid));
  lines.push({orderKey,session:sid(o),query:norm(e.q.query),searchAt:at(e.q),engine:e.q.searchEngine,mode:e.q.searchMode||'unknown',product,name:item.name,quantity:item.quantity,currency:o.currency,value:values?values[i]/100:null,hasCart,historicalZero:historicalZero.get(norm(e.q.query))||[],source:e.k.source});
 }
 if(matched)searchOrders.push(o);
}
const sumMoney=rows=>{const by=new Map();for(const r of rows){if(r.value===null)continue;by.set(r.currency,(by.get(r.currency)||0)+r.value);}return [...by].map(([currency,amount])=>({currency,amount:round(amount)}));};
const summary=ls=>({orders:new Set(ls.map(l=>l.orderKey)).size,buyers:new Set(ls.map(l=>l.session)).size,matchedLines:ls.length,quantity:ls.reduce((n,l)=>n+Number(l.quantity||0),0),reportedItemValue:sumMoney(ls),unknownValueLines:ls.filter(l=>l.value===null).length});
const moneyOrders=os=>{const by=new Map();let unknown=0;for(const o of os){if(o.total_price===null||o.total_price===''||!Number.isFinite(Number(o.total_price))||!o.currency){unknown++;continue;}by.set(o.currency,(by.get(o.currency)||0)+Number(o.total_price));}return {amounts:[...by].map(([currency,amount])=>({currency,amount:round(amount)})),unknownOrders:unknown};};
const terms=[...new Set(lines.map(l=>l.query))].map(query=>{const ls=lines.filter(l=>l.query===query);return {query,...summary(ls),modes:[...new Set(ls.map(l=>l.mode))],products:[...new Map(ls.map(l=>[l.product,{id:l.product,name:l.name}])).values()],historicalZero:ls[0].historicalZero};}).sort((a,b)=>(b.reportedItemValue[0]?.amount||0)-(a.reportedItemValue[0]?.amount||0));
const modes=[...new Set(lines.map(l=>l.mode))].map(mode=>({mode,...summary(lines.filter(l=>l.mode===mode))}));
let nativeReplay=null;
try{const scan=JSON.parse(await readFile(new URL('native-scan.json',out),'utf8'));const zero=new Set(scan.results.filter(r=>r.valid&&r.nativeZero).map(r=>r.query));const zeroLines=lines.filter(l=>zero.has(l.query));nativeReplay={complete:scan.complete,checkedTerms:scan.checkedTerms,totalTerms:scan.totalTerms,validTerms:scan.results.filter(r=>r.valid).length,zeroResultTerms:zero.size,purchasedValueOnNativeZeroQueries:summary(zeroLines),terms:terms.filter(t=>zero.has(t.query)),method:scan.method,interpretation:'Observed paid merchandise value linked to queries that return zero products in the current native HTML search. It is not proof of incremental revenue or how the search behaved on the purchase date.'};}catch(e){if(e.code!=='ENOENT')throw e;}
const relevant=queries.filter(q=>at(q)>=+start),cohortSearches=[...cohort.values()].flat().filter(q=>at(q)<=mature);
const r={version:'shipi-paid-order-product-evidence-v1',generatedAt:end.toISOString(),timezone:'Asia/Jerusalem',window:{from:start.toISOString(),matureSearchesUntil:new Date(mature).toISOString(),observedUntil:end.toISOString(),followUpHours:24},rollout:{percent:rollout.percent,consistent:rollout.consistent,updatedAt:rollout.updatedAt},head,sources,
 quality:{noControlGroup:rollout.percent===null,excludedBotOrTestBrowsers:blocked.size,duplicateOrders,conflictingOrders:conflicts.size,invalidMoneyOrders,recordedOrderContext:unique.filter(o=>sid(o)).length/unique.length,queryIds:relevant.filter(q=>q.search_id).length,visitIds:relevant.filter(q=>q.visit_id).length,searchRowsWithoutBrowser:relevant.filter(q=>!sid(q)).length,allCheckoutEvents:orders.length,paidUniqueOrders:unique.length,firstPaidOrderAt:new Date(Math.min(...unique.map(at))).toISOString(),latestPaidOrderAt:new Date(Math.max(...unique.map(at))).toISOString(),allRecordedPaidOrderTotals:moneyOrders(unique),checkoutRowsWithoutBrowser:unique.filter(o=>!sid(o)).length},
 funnel:{matureSearchBrowsers:cohort.size,pendingSearchBrowsers:bySession.size-cohort.size,matureSearchEvents:cohortSearches.length,recordedSearchBrowsers:bySession.size,searchBrowserBuyers:new Set(sessionOrders.map(sid)).size,searchBrowserOrders:sessionOrders.length,searchBrowserPurchaseRate:cohort.size?new Set(sessionOrders.map(sid)).size/cohort.size:null,searchBrowserOrderTotals:moneyOrders(sessionOrders),clickedMatchingProduct:summary(lines),clickedMatchingProductAndServerCart:summary(lines.filter(l=>l.hasCart)),productPurchaseRate:cohort.size?new Set(lines.map(l=>l.session)).size/cohort.size:null},
 recovery:{previouslyZeroExactQuery:summary(lines.filter(l=>l.historicalZero.length)),terms:terms.filter(t=>t.historicalZero.length),incrementalRevenue:null,interpretation:'Historical exact-query zero results show past failures; they do not establish that these orders would not otherwise have occurred. Advanced-mode purchases are not equivalent to previously failed searches.'},nativeReplay,modes,terms,
 dailyPaid: [...new Set(unique.map(o=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(new Date(at(o)))))].sort().map(day=>{const os=unique.filter(o=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jerusalem'}).format(new Date(at(o)))===day);return {day,orders:os.length,...moneyOrders(os)};}),
 method:{attribution:'Same recorded browser session: real Shipi search -> same query click explicitly from injected Semantix results (source=inject) -> product ID present in recorded delivered results -> matching paid-order line within 24h of the first cohort search. Each order line credited once to last eligible click. Cohort first search has full 24h observation. Exact variant conflicts rejected when both sides specify variant.',strongerChain:'Subset additionally requires server WooCommerce successful add of the same product and credited query between click and order.',money:'Reported paid-order line price times quantity, capped proportionally to order total with cent conservation; unrelated basket items and shipping receive no search credit. Currency totals kept separate. Not reconciled against WooCommerce admin, refunds or payment gateway.',limitations:['No randomized native control or before/after comparable purchase baseline. Incremental revenue is not established.','No search_id or visit_id on current events; linkage uses query text, product IDs, browser session and chronological evidence.','Session identifiers are not people, and unknown bots/manual tests may remain. Same browser may return in another session.','Tracking only covers recorded events; missing or blocked events and later refunds are not observable.','Full 24h follow-up is imposed on browser cohorts. Sessions with a recent first search and non-matching product sales are not counted as proven search-item revenue.','Paid event source is woocommerce_paid_order; is_paid guard verified in local exported commerce.php, not independently re-audited on the live plugin.']}};
await mkdir(out,{recursive:true});await writeFile(new URL('data.json',out),JSON.stringify(r,null,2));
console.log(JSON.stringify({...r,terms:r.terms.slice(0,25)},null,2));
