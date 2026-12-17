// Read-only 24h vs previous 24h. Export aggregate metrics and anonymous, redacted examples.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {parseTime,orderTotal} from '../core/dashboard/analytics/events.js';
const DAY=864e5,WIN=1800000,TO=process.env.GARMIN_PERFORMANCE_TO?Date.parse(process.env.GARMIN_PERFORMANCE_TO):Date.now(),FROM=TO-DAY,PRE=FROM-DAY,LOAD=PRE-DAY;
const time=r=>parseTime(r.timestamp)??parseTime(r.created_at)??parseTime(r.received_at);
const sid=r=>String(r.session_id||r.sessionId||'').trim(),pid=v=>String(v??'').replace(/^woo_product_/,'');
const norm=v=>String(v||'').replace(/[®™]/g,' ').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
const unique=a=>[...new Set(a)],round=n=>+n.toFixed(2),pct=(n,d)=>d?round(100*n/d):null,iso=t=>new Date(t).toISOString();
const hist=a=>Object.fromEntries([...a.reduce((m,k)=>m.set(k,(m.get(k)||0)+1),new Map())].sort((a,b)=>b[1]-a[1]));
const qtile=(a,q)=>{a=a.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?a[Math.floor((a.length-1)*q)]:null;};
const stats=a=>({n:a.filter(Number.isFinite).length,p50:qtile(a,.5),p90:qtile(a,.9),p95:qtile(a,.95),max:a.filter(Number.isFinite).length?Math.max(...a.filter(Number.isFinite)):null});
const redact=v=>String(v||'').replace(/https?:\/\/\S+/g,'[קישור]').replace(/\S+@\S+/g,'[מייל]').replace(/(?:\+?\d[\s().-]*){9,}/g,'[מספר]').replace(/(?:sess[-_]|vis-)[\w-]+/g,'[מזהה]').slice(0,1300);
const safeQuery=v=>!(/\S+@\S+|(?:\+?\d[\s().-]*){9,}|https?:\/\//.test(String(v||'')))&&!/טראומ|דיכאו|דכאו|חרד|ptsd|נפשי/i.test(String(v||''));
const safeText=v=>safeQuery(v)?redact(v):'[תוכן אישי הושמט]';
const itemLines=r=>[r.cart_items,r.products,r.items,r.line_items].find(a=>Array.isArray(a)&&a.length)||[];
const dateExpr={$convert:{input:{$ifNull:['$timestamp',{$ifNull:['$created_at','$received_at']}]},to:'date',onError:null,onNull:null}};
const dateRange=(a,b)=>({$expr:{$and:[{$gte:[dateExpr,new Date(a)]},{$lt:[dateExpr,new Date(b)]}]}});
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
try{
 await client.connect();const db=client.db('garmin'),sources={};
 const get=async(name,filter,projection,cap=100000)=>{const r=await db.collection(name).find(filter,{projection,maxTimeMS:60000}).limit(cap+1).toArray();if(r.length>cap)throw Error(name+' exceeds cap');sources[name]=r.length;return r;};
 const common={_id:1,session_id:1,sessionId:1,timestamp:1,created_at:1,received_at:1,source:1,event_type:1};
 const [rawQ,rawC,rawK,rawO,rawCx,identities,products]=await Promise.all([
  get('queries',dateRange(LOAD,TO),{...common,query:1,search_started_at:1,searchEngine:1,searchRevision:1,searchPhase:1,searchStatus:1,elapsedMs:1,zero_results:1,resultCount:1,resultsCount:1,native_result_count:1,deliveredProducts:{$slice:8},deliveredCount:{$cond:[{$isArray:'$deliveredIds'},{$size:'$deliveredIds'},{$cond:[{$isArray:'$deliveredProducts'},{$size:'$deliveredProducts'},null]}]}}),
  get('product_clicks',dateRange(LOAD,TO),{...common,product_id:1,product_name:1,event_id:1,search_query:1}),
  get('cart',dateRange(LOAD,TO),{...common,product_id:1,product_name:1,search_query:1}),
  get('checkout_events',{event_type:'checkout_completed'},{...common,order_id:1,order_total:1,total_price:1,currency:1,cart_items:1,products:1,items:1,line_items:1,status:1,financial_status:1},200000),
  get('concierge_conversations',{$or:[{created_at:{$gte:new Date(LOAD)}},{updated_at:{$gte:new Date(LOAD)}}]}, {...common,conversation_id:1,updated_at:1,query:1,reason:1,transcript:1,turns:1,estimated_cost_usd:1,feedback:1},20000),
  get('session_identities',{}, {_id:0,session_id:1,email:1},50000),
  get('products',{}, {_id:0,id:1,name:1,stockStatus:1,stock_status:1,hidden:1,notInStore:1,price:1},15000),
 ]);
 const internal=new Set(identities.filter(r=>/@semantix\.co\.il$/i.test(r.email||'')).map(sid));
 const excluded=s=>internal.has(s)||/^(?:qa|test|codex|probe|smoke|benchmark)[-_]/i.test(s);
 const valid=s=>/^(?:sess[-_]|vis-)/.test(s)&&!excluded(s);
 const qMap=new Map();for(const r of rawQ.filter(r=>!excluded(sid(r))).sort((a,b)=>time(a)-time(b))){const t=parseTime(r.search_started_at);qMap.set(t?sid(r)+'|'+norm(r.query)+'|'+t:String(r._id),r);}const queries=[...qMap.values()];
 const autoKnown=r=>r.source==='welcome',seed=r=>norm(r.query)==='שעון ספורט',coreQ=r=>!autoKnown(r)&&!seed(r);
 const clicks=rawC.filter(r=>!excluded(sid(r))),carts=rawK.filter(r=>!excluded(sid(r))&&(!r.event_type||r.event_type==='add_to_cart'));
 const catalog=new Map(products.map(p=>[pid(p.id),p]));
 const ordersMap=new Map();for(const r of rawO.sort((a,b)=>time(a)-time(b))){if(!r.order_id||time(r)>=TO)continue;const id=String(r.order_id);if(!ordersMap.has(id))ordersMap.set(id,{id,t:time(r),r,sessions:new Set(),events:[]});const o=ordersMap.get(id);if(sid(r))o.sessions.add(sid(r));o.events.push(r);if(!itemLines(o.r).length&&itemLines(r).length)o.r=r;if(r.currency)o.currency=r.currency;if(orderTotal(r)!==null)o.total=orderTotal(r);}
 const orders=[...ordersMap.values()].filter(o=>o.t>=LOAD&&o.t<TO&&![...o.sessions].some(excluded));for(const o of orders)o.items=itemLines(o.r).map(p=>({id:pid(p.product_id??p.id),name:p.product_name||p.name||catalog.get(pid(p.product_id??p.id))?.name||''}));
 const cx=rawCx.filter(c=>valid(sid(c))&&parseTime(c.created_at)<TO).map(c=>({...c,transcript:(c.transcript||[]).filter(t=>(parseTime(t.finished_at)??parseTime(t.at)??0)<TO)}));
 const bySession=new Map();const add=e=>{if(!valid(e.s))return;if(!bySession.has(e.s))bySession.set(e.s,[]);bySession.get(e.s).push(e);};
 for(const [rr,kind]of [[queries,'search'],[clicks,'click'],[carts,'cart']])for(const r of rr)add({s:sid(r),t:time(r),kind,pid:pid(r.product_id),r});
 for(const o of orders)for(const s of o.sessions)add({s,t:o.t,kind:'purchase',o});
 for(const a of bySession.values())a.sort((a,b)=>a.t-b.t);
 const typed=c=>c.transcript.some(t=>String(t.message||'').trim());
 const results=r=>(r.deliveredProducts||[]).map(p=>({id:pid(typeof p==='object'?p.product_id??p.id:''),name:redact(typeof p==='string'?p:p.name||p.title||'')}));
 const zero=r=>typeof r.zero_results==='boolean'?r.zero_results:Number.isFinite(r.deliveredCount)?r.deliveredCount===0:null;
 const outcome=(s,at,shown=[])=>{
  const events=bySession.get(s)||[],after=events.filter(e=>e.t>=at&&e.t<at+WIN),before=events.filter(e=>e.t<at&&e.t>=at-WIN);
  const matches=e=>e.kind==='purchase'?e.o.items.some(i=>shown.some(p=>p.id===i.id&&p.at<=e.t)):shown.some(p=>p.id===e.pid&&p.at<=e.t);
  return {click:after.some(e=>e.kind==='click'),cart:after.some(e=>e.kind==='cart'),purchase:after.some(e=>e.kind==='purchase'),matchedClick:after.some(e=>e.kind==='click'&&matches(e)),matchedCart:after.some(e=>e.kind==='cart'&&matches(e)),matchedPurchase:after.some(e=>e.kind==='purchase'&&matches(e)),cartBefore:before.some(e=>e.kind==='cart'),purchaseBefore:before.some(e=>e.kind==='purchase'),orders:unique(after.filter(e=>e.kind==='purchase').map(e=>e.o))};
 };
 const cxRows=cx.map((c,i)=>{const at=parseTime(c.transcript[0]?.finished_at)??parseTime(c.transcript[0]?.at)??parseTime(c.created_at);const shown=c.transcript.flatMap(t=>(t.products||[]).map(p=>({id:pid(p.product_id??p.id),at:parseTime(t.finished_at)??parseTime(t.at)??at}))).filter(p=>p.id);return {c,label:'C'+String(i+1).padStart(3,'0'),s:sid(c),created:parseTime(c.created_at),at,typed:typed(c),shown,...outcome(sid(c),at,shown)};});
 const period=(from,to)=>{
  const inTurn=t=>{const at=parseTime(t.finished_at)??parseTime(t.at);return at!==null&&at>=from&&at<to;};
  const qs=queries.filter(r=>time(r)>=from&&time(r)<to),qcore=qs.filter(coreQ),cc=cxRows.filter(r=>r.created>=from&&r.created<to).map(r=>({...r,typed:r.c.transcript.some(t=>String(t.message||'').trim()&&(parseTime(t.finished_at)??parseTime(t.at)??0)<to)})),tt=cx.flatMap(c=>c.transcript.filter(inTurn));
  const matureQ=[...Map.groupBy(qcore.filter(r=>valid(sid(r))&&time(r)<=to-WIN),sid)].map(([s,a])=>({s,...outcome(s,Math.min(...a.map(time)))}));
  const matureCx=cc.filter(r=>r.at<=to-WIN),groups=Map.groupBy(matureCx,r=>r.s);
  const cgStats=rows=>{const gg=Map.groupBy(rows,r=>r.s);return {browsers:gg.size,...Object.fromEntries(['click','cart','purchase','matchedClick','matchedCart','matchedPurchase','cartBefore'].map(k=>[k,[...gg.values()].filter(a=>a.some(r=>r[k])).length]))};};
  const latency=rs=>stats(rs.map(r=>typeof r.elapsedMs==='number'?r.elapsedMs:NaN));
  const critical=tt.filter(t=>t.error&&!/aborted/i.test(String(t.error))),aborted=tt.filter(t=>t.stopped==='aborted'||/aborted/i.test(String(t.error||'')));
  const phase=Object.entries(hist(qcore.map(r=>r.searchPhase||'unknown'))).map(([name,n])=>({name,n,latencyMs:latency(qcore.filter(r=>(r.searchPhase||'unknown')===name))}));
  const qg=Map.groupBy(qcore.filter(r=>safeQuery(r.query)),r=>norm(r.query));
  return {window:{from:iso(from),to:iso(to)},search:{rawRequests:qs.length,knownWelcomeRequests:qs.filter(autoKnown).length,defaultSeedRequests:qs.filter(seed).length,seedSource:hist(qs.filter(seed).map(r=>r.source||'missing')),requestsExcludingWelcomeAndSeed:qcore.length,browsers:new Set(qcore.map(sid).filter(valid)).size,latencyMs:latency(qcore),allRequestLatencyMs:latency(qs),over3s:qcore.filter(r=>r.elapsedMs>3000).length,over5s:qcore.filter(r=>r.elapsedMs>5000).length,emptyResults:qcore.filter(r=>zero(r)===true).length,missingResultMeasure:qcore.filter(r=>zero(r)===null).length,closestAlternatives:qcore.filter(r=>r.searchPhase==='closest-alternatives').length,status:hist(qcore.map(r=>r.searchStatus||'unknown')),revisions:hist(qcore.map(r=>String(r.searchRevision||'unknown'))),phases:phase,
    followup30m:{eligibleBrowsers:matureQ.length,clicked:matureQ.filter(r=>r.click).length,cartEvent:matureQ.filter(r=>r.cart).length,purchased:matureQ.filter(r=>r.purchase).length},
    topQueries:[...qg].map(([query,a])=>({query,n:a.length,browsers:new Set(a.map(sid).filter(valid)).size,latencyMs:latency(a)})).sort((a,b)=>b.n-a.n).slice(0,15),
    alternatives:[...Map.groupBy(qcore.filter(r=>r.searchPhase==='closest-alternatives'&&safeQuery(r.query)),r=>norm(r.query))].map(([query,a])=>({query,n:a.length,results:results(a.at(-1)).slice(0,4)})).sort((a,b)=>b.n-a.n).slice(0,20),
    slowest:qcore.filter(r=>safeQuery(r.query)).sort((a,b)=>b.elapsedMs-a.elapsedMs).slice(0,8).map(r=>({query:redact(r.query),ms:r.elapsedMs,phase:r.searchPhase,results:results(r).slice(0,2)})),
   },concierge:{newConversations:cc.length,activeConversations:cx.filter(c=>c.transcript.some(inTurn)).length,browsers:new Set(cc.map(r=>r.s)).size,typedConversations:cc.filter(r=>r.typed).length,typedBrowsers:new Set(cc.filter(r=>r.typed).map(r=>r.s)).size,turns:tt.length,latencyMs:stats(tt.map(t=>typeof t.ms==='number'?t.ms:NaN)),openingLatencyMs:stats(tt.filter(t=>t.opening).map(t=>Number(t.ms))),shopperReplyLatencyMs:stats(tt.filter(t=>!t.opening).map(t=>Number(t.ms))),withProducts:cc.filter(r=>r.shown.length).length,abortedTurns:aborted.length,errorTurnsExcludingAborts:critical.length,errorTypes:hist(critical.map(t=>redact(t.error))),stopReasons:hist(tt.map(t=>String(t.stopped||'none'))),reasons:hist(cc.map(r=>r.c.reason||'unspecified')),followup30m:cgStats(matureCx),typedFollowup30m:cgStats(matureCx.filter(r=>r.typed)),pendingConversations:cc.length-matureCx.length,recordedCostUSD:round(cc.reduce((s,r)=>s+(Number(r.c.estimated_cost_usd)||0),0))},orders:{uniqueRecordedOrders:orders.filter(o=>o.t>=from&&o.t<to).length}};
 };
 const current=period(FROM,TO),previous=period(PRE,FROM),currentCx=cxRows.filter(c=>c.created>=FROM);
 const excerpts=currentCx.filter(r=>r.typed&&safeQuery(r.c.query)).sort((a,b)=>Number(b.matchedPurchase)-Number(a.matchedPurchase)||Number(b.purchase)-Number(a.purchase)||b.c.transcript.length-a.c.transcript.length).slice(0,15).map(r=>({label:r.label,at:iso(r.created),query:redact(r.c.query),typed:r.typed,mature30m:r.at<=TO-WIN,outcomes30m:{click:r.click,cart:r.cart,purchase:r.purchase,matchedClick:r.matchedClick,matchedCart:r.matchedCart,matchedPurchase:r.matchedPurchase,cartBefore:r.cartBefore,purchaseBefore:r.purchaseBefore},turns:r.c.transcript.map(t=>({opening:!!t.opening,shopper:safeText(t.message).slice(0,650),assistant:safeText(t.reply).slice(0,1100),products:(t.products||[]).map(p=>redact(p.name||p.title||catalog.get(pid(p.product_id??p.id))?.name||'')),ms:t.ms,error:t.error?redact(t.error):null,stopped:t.stopped||null})),ordersAfter:r.orders.map(o=>({afterMinutes:round((o.t-r.at)/60000),total:o.total,currency:o.currency||'UNKNOWN',items:o.items.map(p=>redact(p.name))}))}));
 const anomalies=currentCx.filter(r=>r.c.transcript.some(t=>t.error||t.stopped==='aborted')).map(r=>({label:r.label,query:redact(r.c.query),turns:r.c.transcript.filter(t=>t.error||t.stopped==='aborted').map(t=>({ms:t.ms,error:t.error?redact(t.error):null,stopped:t.stopped}))}));
 const report={snapshotAt:iso(TO),timezone:'Asia/Jerusalem',current,previous,excerpts,anomalies,sources,quality:{knownInternalBrowsers:internal.size,excludedSearchRows:rawQ.filter(r=>excluded(sid(r))).length,excludedConversations:rawCx.filter(r=>excluded(sid(r))).length,queryRowsDeduplicated:rawQ.filter(r=>!excluded(sid(r))).length-queries.length},limitations:['Equal rolling 24-hour cohorts; current calendar day is partial.','Search timing is the recorded server elapsedMs, concierge timing is recorded turn ms, not end-to-end page loading or time to first token.','Exact default welcome seed is excluded as a sensitivity check: source is not consistently persisted, so this is not a definitive human-search count.','Only recorded requests and conversations are visible; absence of logged errors is not an availability guarantee.','Follow-up is limited to 30 minutes; cohorts exclude anchors with less than 30 minutes of observation at each cohort end.','Browser identifiers are not unique people. Multiple tracker formats are not merged except aliases observed on the same deduplicated order.','Cart events may include client-side click tracking, not confirmed successful basket changes.','Product matches and purchases after advice are associations, not causal lift. Completed checkout is not verified payment, fulfillment or refunds.','Known internal domain and explicitly named QA/test IDs excluded; unidentified internal traffic may remain.','Selected excerpts illustrate behavior and are not a random quality sample. No contacts, order IDs, or browser IDs exported.']};
 for(const p of [current,previous]){assert.equal(p.search.phases.reduce((s,r)=>s+r.n,0),p.search.requestsExcludingWelcomeAndSeed);assert.ok(p.concierge.typedBrowsers<=p.concierge.browsers);assert.ok(p.concierge.followup30m.matchedPurchase<=p.concierge.followup30m.purchase);}
 const dir='reports/garmin-performance-2026-11-26';await mkdir(dir,{recursive:true});await writeFile(dir+'/analysis.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({snapshotAt:report.snapshotAt,current,previous,anomalies,quality:report.quality},null,2));
}catch(e){console.error(e.name+': '+e.message.replace(/mongodb[^\s]+/g,'[redacted]'));process.exitCode=1;}finally{await client.close();}
