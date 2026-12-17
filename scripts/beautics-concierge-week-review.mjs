// Read-only review of the exact reach cohort. Export no identities, order IDs or shopper messages.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
import {parseTime,isPurchase,orderTotal} from '../core/dashboard/analytics/events.js';
const reach=JSON.parse(await readFile('reports/beautics-concierge-reach-2026-11-20.json','utf8'));
const from=new Date(reach.window.from),to=new Date(reach.window.to),DAY=864e5;
const sid=r=>String(r.session_id||r.sessionId||'').trim(),pid=v=>String(v??'').replace(/^woo_product_/,'');
const time=r=>parseTime(r.timestamp)??parseTime(r.created_at)??parseTime(r.received_at);
const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const pct=(n,d)=>d?+(100*n/d).toFixed(2):null;
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
try{
 await c.connect();const db=c.db('woo-beautics-shop-co-il');
 const convos=await db.collection('concierge_conversations').find({created_at:{$gte:from,$lt:to},session_id:/^vis-/},{projection:{_id:0,session_id:1,created_at:1,query:1,reason:1,turns:1,estimated_cost_usd:1,transcript:1,feedback:1}}).sort({created_at:1}).limit(201).maxTimeMS(30000).toArray();
 if(convos.length>200)throw Error('Conversation limit');
 const ids=[...new Set(convos.map(sid))],filter={$or:[{session_id:{$in:ids}},{sessionId:{$in:ids}}]},sources={};
 const common={_id:0,session_id:1,sessionId:1,timestamp:1,created_at:1,received_at:1,source:1,event_type:1,product_id:1,product_name:1};
 const specs=[['queries',{...common,query:1,zero_results:1,deliveredIds:1,deliveredProducts:1,searchPhase:1,searchStatus:1,fullMatch:1},'search'],['product_clicks',{...common,search_query:1},'click'],['cart',{...common,search_query:1},'cart'],['checkout_events',{...common,search_query:1,order_id:1,order_total:1,total_price:1,currency:1,status:1,financial_status:1,items:1,line_items:1,cart_items:1},'commerce']];
 const events=[],orders=new Set();
 for(const [name,projection,kind]of specs){
  const rows=await db.collection(name).find(filter,{projection}).limit(100001).maxTimeMS(45000).toArray();if(rows.length>100000)throw Error(name+' truncated');sources[name]={rows:rows.length};
  rows.sort((a,b)=>(time(a)||0)-(time(b)||0));
  for(const r of rows){const t=time(r);if(t<+from-DAY||t>=+to||t===null)continue;let k=kind;
   if(k==='cart'&&(!(r.source==='woocommerce_add_to_cart')||(r.event_type&&r.event_type!=='add_to_cart')))continue;
   if(k==='commerce'){if(isPurchase(r)&&r.order_id&&!/cancel|refund|fail|unpaid/i.test(r.financial_status||r.status||'')){const id=String(r.order_id);if(orders.has(id))continue;orders.add(id);k='purchase';}else if(r.event_type==='checkout_initiated')k='checkout';else continue;}
   events.push({s:sid(r),t,kind:k,pid:pid(r.product_id),raw:r});
  }
 }
 const firstAt=r=>parseTime(r.transcript?.[0]?.finished_at)??parseTime(r.transcript?.[0]?.at)??parseTime(r.created_at);
 for(const r of convos)events.push({s:sid(r),t:firstAt(r),kind:'concierge',c:r});
 const byVisitor=Map.groupBy(events,e=>e.s);
 for(const ev of byVisitor.values()){ev.sort((a,b)=>a.t-b.t);let last=-Infinity,visit=0;for(const e of ev){if(e.t-last>1800000)visit++;e.visit=visit;last=e.t;}}
 const lines=r=>(r.items??r.line_items??r.cart_items??[]).map(p=>({id:pid(p.product_id??p.id),name:p.product_name||p.name||null}));
 const rows=convos.map((r,i)=>{
  const ev=byVisitor.get(sid(r)),anchor=firstAt(r),visit=ev.find(e=>e.c===r).visit;
  const after=ev.filter(e=>e.t>=anchor&&e.t<anchor+DAY),same=after.filter(e=>e.visit===visit),before=ev.filter(e=>e.t<anchor&&e.t>=anchor-DAY);
  const products=[];for(const t of r.transcript||[])for(const p of t.products||[])if(!products.some(x=>x.id===pid(p.product_id??p.id)))products.push({id:pid(p.product_id??p.id),name:p.name||p.title,shownAt:parseTime(t.finished_at)??parseTime(t.at)??anchor});
  const pids=new Set(products.map(p=>p.id));
  const recEvents=after.filter(e=>{if(e.kind==='purchase')return lines(e.raw).some(p=>products.some(x=>x.id===p.id&&x.shownAt<=e.t));return products.some(p=>p.id===e.pid&&p.shownAt<=e.t);});
  const trigger=ev.filter(e=>e.kind==='search'&&norm(e.raw.query)===norm(r.query)&&Math.abs(e.t-parseTime(r.created_at))<300000).sort((a,b)=>Math.abs(a.t-parseTime(r.created_at))-Math.abs(b.t-parseTime(r.created_at)))[0];
  return {label:'C'+String(i+1).padStart(2,'0'),at:r.created_at,query:r.query,reason:r.reason,turns:r.turns,mature24h:anchor<=+to-DAY,followupHours:+Math.min(24,(+to-anchor)/36e5).toFixed(2),cost:r.estimated_cost_usd||0,
   transcript:(r.transcript||[]).map(t=>({opening:t.opening,ms:t.ms,error:t.error||null,stopped:t.stopped||false,hasShopperMessage:!!t.message,reply:String(t.reply||'').slice(0,1800),tools:(t.tools||[]).map(v=>typeof v==='string'?v:{name:v.name||v.tool,ok:v.ok,error:v.error})})),products:products.map(({shownAt,...p})=>p),
   triggerSearch:trigger?{zero:trigger.raw.zero_results,phase:trigger.raw.searchPhase,fullMatch:trigger.raw.fullMatch,products:trigger.raw.deliveredProducts,ids:trigger.raw.deliveredIds}:null,
   sameVisit:{click:same.some(e=>e.kind==='click'),cart:same.some(e=>e.kind==='cart'),purchase:same.some(e=>e.kind==='purchase')},
   within24h:{click:after.some(e=>e.kind==='click'),cart:after.some(e=>e.kind==='cart'),purchase:after.some(e=>e.kind==='purchase')},
   recommendedWithin24h:{click:recEvents.some(e=>e.kind==='click'),cart:recEvents.some(e=>e.kind==='cart'),purchase:recEvents.some(e=>e.kind==='purchase')},
   recommendedCartBefore:before.some(e=>e.kind==='cart'&&pids.has(e.pid)),
   actions:recEvents.map(e=>({kind:e.kind,afterMinutes:+((e.t-anchor)/60000).toFixed(2),product:e.raw.product_name||null,source:e.raw.source,sameVisit:e.visit===visit,alreadyCarted:e.kind==='cart'?before.some(b=>b.kind==='cart'&&b.pid===e.pid):undefined})),
   purchases:after.filter(e=>e.kind==='purchase').map(e=>({afterMinutes:+((e.t-anchor)/60000).toFixed(2),sameVisit:e.visit===visit,gross:orderTotal(e.raw),currency:e.raw.currency,source:e.raw.source,items:lines(e.raw).map(p=>({...p,recommended:pids.has(p.id)}))})),
  };
 });
 const visitors=[...Map.groupBy(convos,sid)].map(([s,cc])=>{const ev=byVisitor.get(s),first=cc.reduce((a,b)=>firstAt(a)<firstAt(b)?a:b),at=firstAt(first),visit=ev.find(e=>e.c===first).visit,after=ev.filter(e=>e.t>=at&&e.t<at+DAY),same=after.filter(e=>e.visit===visit);return {mature24h:at<=+to-DAY,sameVisit:Object.fromEntries(['click','cart','purchase'].map(k=>[k,same.some(e=>e.kind===k)])),within24h:Object.fromEntries(['click','cart','purchase'].map(k=>[k,after.some(e=>e.kind===k)])),cartBefore:ev.some(e=>e.kind==='cart'&&e.t<at&&e.t>=at-DAY)};});
 const mature=visitors.filter(v=>v.mature24h),counts=vv=>Object.fromEntries(['click','cart','purchase'].map(k=>[k,vv.filter(v=>v[k]).length]));
 const summary={conversations:rows.length,uniqueBrowsers:visitors.length,byReason:Object.fromEntries([...Map.groupBy(rows,r=>r.reason)].map(([k,v])=>[k,v.length])),shopperContinuation:rows.filter(r=>r.turns>1||r.transcript.some(t=>t.hasShopperMessage)).length,errors:rows.filter(r=>r.transcript.some(t=>t.error)).map(r=>({label:r.label,query:r.query,errors:r.transcript.map(t=>t.error).filter(Boolean)})),aborted:rows.filter(r=>r.transcript.some(t=>t.stopped==='aborted')).length,stopReasons:Object.fromEntries([...Map.groupBy(rows,r=>r.transcript[0]?.stopped||'unknown')].map(([k,v])=>[k,v.length])),conversationsWithProducts:rows.filter(r=>r.products.length).length,totalCostUSD:+rows.reduce((s,r)=>s+r.cost,0).toFixed(5),matureBrowsers:mature.length,pendingBrowsers:visitors.length-mature.length,browserSameVisit:counts(visitors.map(v=>v.sameVisit)),matureBrowserWithin24h:counts(mature.map(v=>v.within24h)),sameVisitPurchaseRate:pct(visitors.filter(v=>v.sameVisit.purchase).length,visitors.length),mature24hPurchaseRate:pct(mature.filter(v=>v.within24h.purchase).length,mature.length),browsersCartBefore:visitors.filter(v=>v.cartBefore).length,conversationsWithRecommendedActions:Object.fromEntries(['click','cart','purchase'].map(k=>[k,rows.filter(r=>r.recommendedWithin24h[k]).length])),browsersWithRecommendedActions:Object.fromEntries(['click','cart','purchase'].map(k=>[k,new Set(rows.flatMap((r,i)=>r.recommendedWithin24h[k]?[sid(convos[i])]:[])).size]))};
 const result={at:new Date(),window:reach.window,outcomesObservedUntil:to,summary,sources,conversations:rows,limitations:['Same exact weekly cohort as reach report; latest conversations have less than 24h followup.','Users are persistent browser IDs, visits approximate 30-minute inactivity groups from tracked events.','Post-concierge purchases and product matches are associations, not evidence of causal lift or card-origin attribution.','Cart attribution uses successful WooCommerce server hook only; orders deduplicated in memory.','No browser IDs, actual conversation IDs, order IDs, customer contact data or shopper messages exported. Assistant responses are bounded excerpts.']};
 await writeFile('reports/beautics-concierge-week-review-2026-11-20.json',JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify({summary,conversations:rows.map(r=>({label:r.label,query:r.query,reason:r.reason,reply:r.transcript.map(t=>t.reply.slice(0,650)),error:r.transcript.map(t=>t.error).filter(Boolean),products:r.products.map(p=>p.name),sameVisit:r.sameVisit,recActions:r.recommendedWithin24h}))},null,2));
}finally{await c.close();}
