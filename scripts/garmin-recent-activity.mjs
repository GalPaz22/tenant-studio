// Read-only review. Persist aggregate results and redacted, anonymous examples only.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {mergeIdentities} from '../tmp/semantix-real-analytics/lib/dashboard-profiles.js';
import {parseTime,orderTotal} from '../core/dashboard/analytics/events.js';

const DAY=864e5, GAP=1800000, TO=process.env.GARMIN_REVIEW_TO?Date.parse(process.env.GARMIN_REVIEW_TO):Date.now(), FROM=TO-7*DAY, PRE=FROM-7*DAY, LOAD=PRE-DAY;
const iso=t=>t?new Date(t).toISOString():null;
const time=r=>parseTime(r.timestamp)??parseTime(r.created_at)??parseTime(r.received_at);
const sid=r=>String(r.session_id||r.sessionId||'').trim();
const pid=v=>String(v??'').replace(/^woo_product_/,'');
const clean=v=>String(v??'').replace(/[®™]/g,' ').normalize('NFKD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').trim();
const norm=v=>clean(v).toLowerCase();
const safe=v=>String(v??'').replace(/https?:\/\/\S+/g,'[קישור]').replace(/\S+@\S+/g,'[מייל]').replace(/(?:\+?\d[\s().-]*){9,}/g,'[מספר]').replace(/sess[-_][\w-]+|vis-[\w-]+/g,'[מזהה]').slice(0,1300);
const contactLike=v=>/\S+@\S+|(?:\+?\d[\s().-]*){9,}|https?:\/\//.test(String(v||''));
const healthLike=v=>/טראומ|חרד|דיכאו|דכאו|ptsd|נפשי|מחלה|תרופ/i.test(String(v||''));
const pct=(a,b)=>b?+(100*a/b).toFixed(2):null;
const round=n=>+n.toFixed(2);
const unique=a=>[...new Set(a)];
const hist=a=>Object.fromEntries([...a.reduce((m,k)=>m.set(k,(m.get(k)||0)+1),new Map())].sort((a,b)=>b[1]-a[1]));
const quant=(a,q)=>{a=a.filter(Number.isFinite).sort((a,b)=>a-b);return a.length?a[Math.floor((a.length-1)*q)]:null;};
const stats=a=>({n:a.filter(Number.isFinite).length,p50:quant(a,.5),p90:quant(a,.9),p95:quant(a,.95)});
const lines=r=>[r.cart_items,r.products,r.items,r.line_items].find(a=>Array.isArray(a)&&a.length)||[];
const localDay=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
const modelName=name=>{const t=clean(name),m=t.match(/\b(?:fenix|forerunner|venu|vivoactive|instinct|lily|tactix|enduro|cirqa|hrm|edge|index|varia)\b.*$/i);return safe(m?m[0]:t).slice(0,160);};
function intent(q){q=norm(q);if(/רצוע|quickfit|quick release|strap|ultrafit/.test(q))return 'רצועות';if(/hrm|דופק/.test(q))return 'דופק וחיישנים';if(/מטען|כבל|מגן|charger|cable/.test(q))return 'אביזרים אחרים';if(/אחריות|תיקון|מעבדה|שירות|תקלה|הוראות|סניף|טלפון|עדכון|סנכרון/.test(q))return 'שירות ותפעול';for(const f of ['fenix','forerunner','venu','vivoactive','instinct','lily','tactix','enduro','cirqa','edge','index','varia'])if(q.includes(f))return f;return /פניקס|פיניקס/.test(q)?'fenix':/פורראנר|פוררנר/.test(q)?'forerunner':/ריצה|שחי|צליל|רכיב|ספורט|שעון|כושר|נשים|גבר|קטן|מפות|לווינ/.test(q)?'צורך או תכונה':'אחר';}
const rawDate={$ifNull:['$timestamp',{$ifNull:['$created_at','$received_at']}]};
const dt={$convert:{input:rawDate,to:'date',onError:null,onNull:null}};
const range=(a,b)=>({$expr:{$and:[{$gte:[dt,new Date(a)]},{$lt:[dt,new Date(b)]}]}});
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
try{
 await client.connect();const db=client.db('garmin'),sources={};
 const fetch=async(name,filter,projection,cap=160000)=>{const rows=await db.collection(name).find(filter,{projection,maxTimeMS:60000}).limit(cap+1).toArray();if(rows.length>cap)throw Error(name+' row cap exceeded');sources[name]={loaded:rows.length};return rows;};
 const base={_id:1,session_id:1,sessionId:1,timestamp:1,created_at:1,received_at:1,source:1,event_type:1};
 const [rawQueries,rawClicks,rawCarts,rawCommerce,rawConvos,identities,catalog]=await Promise.all([
  fetch('queries',range(LOAD,TO),{...base,query:1,zero_results:1,elapsedMs:1,searchEngine:1,searchMode:1,searchPhase:1,searchStatus:1,search_started_at:1,searchRevision:1,fullMatch:1,llmUsed:1,cached:1,resultCount:1,resultsCount:1,native_result_count:1,deliveredCount:{$cond:[{$isArray:'$deliveredIds'},{$size:'$deliveredIds'},{$cond:[{$isArray:'$deliveredProducts'},{$size:'$deliveredProducts'},null]}]},deliveredProducts:{$slice:6}}),
  fetch('product_clicks',range(LOAD,TO),{...base,event_id:1,product_id:1,product_name:1,search_query:1}),
  fetch('cart',range(LOAD,TO),{...base,product_id:1,product_name:1,quantity:1,price:1,search_query:1}),
  fetch('checkout_events',{$or:[{event_type:'checkout_completed'},range(LOAD,TO)]},{...base,order_id:1,order_total:1,total_price:1,currency:1,status:1,financial_status:1,payment_status:1,cart_items:1,products:1,items:1,line_items:1,search_query:1,'customer.email':1,'customer.phone':1},200000),
  fetch('concierge_conversations',{$or:[{created_at:{$gte:new Date(LOAD)}},{updated_at:{$gte:new Date(LOAD)}}]},{...base,conversation_id:1,query:1,reason:1,updated_at:1,turns:1,estimated_cost_usd:1,transcript:1,feedback:1},30000),
  fetch('session_identities',{}, {_id:0,session_id:1,email:1,phone:1,source:1,order_ids:1,created_at:1,updated_at:1},50000),
  fetch('products',{}, {_id:0,id:1,name:1,price:1,stockStatus:1,stock_status:1,hidden:1,notInStore:1,url:1,sku:1},15000),
 ]);
 const internal=new Set(identities.filter(r=>/@semantix\.co\.il$/i.test(r.email||'')).map(sid));
 const excluded=s=>internal.has(s)||/^(?:qa|test|codex|smoke|probe|benchmark)[-_]/i.test(s);
 const valid=s=>/^(?:sess[-_]|vis-)/.test(s)&&!excluded(s);
 const validRow=r=>!excluded(sid(r));
 const cat=new Map(catalog.map(p=>[pid(p.id),p]));
 const shape=s=>!s?'missing':/^sess-/.test(s)?'sess-browser':/^sess_/.test(s)?'sess-underscore':/^vis-/.test(s)?'vis-browser':'other';
 const zero=r=>r.zero_results===true?true:r.zero_results===false?false:Number.isFinite(r.deliveredCount??r.resultCount??r.resultsCount??r.native_result_count)?(r.deliveredCount??r.resultCount??r.resultsCount??r.native_result_count)===0:null;
 const qmap=new Map();for(const r of rawQueries.filter(validRow).sort((a,b)=>time(a)-time(b))){const started=parseTime(r.search_started_at);const key=started?sid(r)+'|'+norm(r.query)+'|'+started:String(r._id);qmap.set(key,r);}
 const queries=[...qmap.values()], clicks=rawClicks.filter(validRow),carts=rawCarts.filter(r=>validRow(r)&&(!r.event_type||r.event_type==='add_to_cart'));
 const orderMap=new Map();
 for(const r of rawCommerce.filter(r=>r.event_type==='checkout_completed'&&r.order_id).sort((a,b)=>time(a)-time(b))){
  const id=String(r.order_id);if(!orderMap.has(id))orderMap.set(id,{id,t:time(r),events:[],sessions:new Set(),r});const o=orderMap.get(id);o.events.push(r);if(sid(r))o.sessions.add(sid(r));
  if(lines(r).length&&!lines(o.r).length)o.r=r;if(r.currency)o.currency=r.currency;if(orderTotal(r)!==null)o.total=orderTotal(r);
 }
 const allOrders=[...orderMap.values()].filter(o=>o.t<TO&&![...o.sessions].some(excluded)),orders=allOrders.filter(o=>o.t>=LOAD&&o.t<TO);
 for(const o of orders){o.items=lines(o.r).map(l=>({id:pid(l.product_id??l.id),name:l.product_name||l.name||cat.get(pid(l.product_id??l.id))?.name||'',quantity:Number(l.quantity)||1}));o.basketSignatures=unique(o.events.filter(r=>lines(r).length).map(r=>lines(r).map(l=>pid(l.product_id??l.id)+':'+(Number(l.quantity)||1)).sort().join('|')));o.amounts=unique(o.events.map(orderTotal).filter(n=>n!==null));}
 const convos=rawConvos.filter(r=>valid(sid(r))&&parseTime(r.created_at)<TO).map(r=>({...r,transcript:(r.transcript||[]).filter(t=>(parseTime(t.finished_at)??parseTime(t.at)??0)<TO)}));
 // Events reconstruct approximate visits using a 30-minute inactivity gap, not persistent browser IDs as visits.
 const events=[];for(const [rows,kind]of [[queries,'search'],[clicks,'click'],[carts,'cart']])for(const r of rows){const t=time(r),s=sid(r);if(valid(s)&&t>=LOAD&&t<TO)events.push({s,t,kind,r,pid:pid(r.product_id)});}
 for(const o of orders)for(const s of o.sessions)if(valid(s))events.push({s,t:o.t,kind:'purchase',o});
 for(const c of convos){const t=parseTime(c.created_at);if(t>=LOAD&&t<TO)events.push({s:sid(c),t,kind:'concierge',c});}
 const byVisitor=Map.groupBy(events,e=>e.s);
 for(const ee of byVisitor.values()){ee.sort((a,b)=>a.t-b.t);let last=-Infinity,v=0;for(const e of ee){if(e.t-last>GAP)v++;e.visit=v;last=e.t;}}
 const afterFor=(s,t,win=DAY)=>(byVisitor.get(s)||[]).filter(e=>e.t>=t&&e.t<t+win);
 const firstAnswer=c=>{const tt=c.transcript||[];return parseTime(tt[0]?.finished_at)??parseTime(tt[0]?.at)??parseTime(c.created_at);};
 const typed=c=>(c.transcript||[]).some(t=>String(t.message||'').trim());
 const cRows=convos.map((c,i)=>{
  const s=sid(c),anchor=firstAnswer(c),created=parseTime(c.created_at),ee=byVisitor.get(s)||[],v=ee.find(e=>e.c===c)?.visit;
  const after=afterFor(s,anchor),same=after.filter(e=>e.visit===v),before=ee.filter(e=>e.t<anchor&&e.t>=anchor-DAY);
  const pp=[];for(const t of c.transcript||[])for(const p of t.products||[]){const id=pid(p.product_id??p.id);if(id)pp.push({id,at:parseTime(t.finished_at)??parseTime(t.at)??anchor,name:p.name||p.title||cat.get(id)?.name||''});}
  const matches=e=>e.kind==='purchase'?e.o.items.some(i=>pp.some(p=>p.id===i.id&&p.at<=e.t)):pp.some(p=>p.id===e.pid&&p.at<=e.t);
  const count=ee=>Object.fromEntries(['click','cart','purchase'].map(k=>[k,ee.some(e=>e.kind===k)]));
  return {c,label:'C'+String(i+1).padStart(4,'0'),s,anchor,created,typed:typed(c),products:pp,
   mature24h:anchor<=TO-DAY,sameVisit:count(same),within24h:count(after),recommended24h:count(after.filter(matches)),
   recommendedSameVisit:count(same.filter(matches)),cartBefore:before.some(e=>e.kind==='cart'),orderBefore:before.some(e=>e.kind==='purchase'),
   afterOrders:unique(after.filter(e=>e.kind==='purchase').map(e=>e.o)),
   errors:(c.transcript||[]).filter(t=>t.error).length,
  };
 });
 function cohortStats(rows){const browserGroups=Map.groupBy(rows,r=>r.s);const mature=[...browserGroups.values()].filter(rs=>rs.every(r=>r.mature24h));return {conversations:rows.length,browsers:browserGroups.size,typedConversations:rows.filter(r=>r.typed).length,typedBrowsers:new Set(rows.filter(r=>r.typed).map(r=>r.s)).size,
  sameVisitBrowsers:Object.fromEntries(['click','cart','purchase'].map(k=>[k,[...browserGroups.values()].filter(rs=>rs.some(r=>r.sameVisit[k])).length])),
  mature24hBrowsers:mature.length,mature24hOutcomes:Object.fromEntries(['click','cart','purchase'].map(k=>[k,mature.filter(rs=>rs.some(r=>r.within24h[k])).length])),
  recommendedSameVisitBrowsers:Object.fromEntries(['click','cart','purchase'].map(k=>[k,[...browserGroups.values()].filter(rs=>rs.some(r=>r.recommendedSameVisit[k])).length])),
  conversationsWithProducts:rows.filter(r=>r.products.length).length,conversationsWithErrors:rows.filter(r=>r.errors).length,
  browsersCartBefore:[...browserGroups.values()].filter(rs=>rs.some(r=>r.cartBefore)).length,
 };}
 function period(from,to){
  const within=t=>t>=from&&t<to,qs=queries.filter(r=>within(time(r))),cl=clicks.filter(r=>within(time(r))),ca=carts.filter(r=>within(time(r))),oo=orders.filter(o=>within(o.t)),cc=cRows.filter(r=>within(r.created));
  const qg=Map.groupBy(qs,r=>norm(r.query)), cq=new Set(qs.map(sid).filter(valid));
  const topQueries=[...qg].filter(([q])=>q&&!contactLike(q)&&!healthLike(q)).map(([q,rs])=>({query:q,searches:rs.length,browsers:new Set(rs.map(sid).filter(valid)).size,zero:rs.filter(r=>zero(r)===true).length,elapsedMs:stats(rs.map(r=>Number(r.elapsedMs))),intent:intent(q)})).sort((a,b)=>b.searches-a.searches);
  const searchVisitors=[...Map.groupBy(qs.filter(r=>valid(sid(r))),sid)].map(([s,rs])=>{
   const t=Math.min(...rs.map(time)),ee=byVisitor.get(s)||[],anchor=ee.find(e=>e.kind==='search'&&e.t===t),af=afterFor(s,t),same=af.filter(e=>e.visit===anchor?.visit);
   return {mature:t<=TO-DAY,hasConcierge:cc.some(c=>c.s===s),click:same.some(e=>e.kind==='click'),cart:same.some(e=>e.kind==='cart'),purchase:same.some(e=>e.kind==='purchase'),purchase24h:af.some(e=>e.kind==='purchase')};
  });
  const productMap=new Map();for(const o of oo)for(const l of o.items){let p=productMap.get(l.id);if(!p){p={id:l.id,name:modelName(l.name),orders:new Set(),units:0};productMap.set(l.id,p);}p.orders.add(o.id);p.units+=l.quantity;}
  const money=[...Map.groupBy(oo,o=>o.currency||'UNKNOWN')].map(([currency,a])=>({currency,orders:a.length,withAmount:a.filter(o=>o.total!==undefined).length,gross:round(a.reduce((s,o)=>s+(o.total||0),0))}));
  const cohort=cohortStats(cc), mature=searchVisitors.filter(v=>v.mature);
  return {window:{from:iso(from),to:iso(to)},search:{events:qs.length,browsers:cq.size,missingOrOtherId:qs.filter(r=>!valid(sid(r))).length,knownResults:qs.filter(r=>zero(r)!==null).length,zeroResults:qs.filter(r=>zero(r)===true).length,zeroRate:pct(qs.filter(r=>zero(r)===true).length,qs.filter(r=>zero(r)!==null).length),flagCountConflicts:qs.filter(r=>r.zero_results===false&&r.deliveredCount===0).length,elapsedMs:stats(qs.map(r=>Number(r.elapsedMs))),byIntent:hist(qs.map(r=>intent(r.query))),byEngine:hist(qs.map(r=>r.searchEngine||'unknown')),byPhase:hist(qs.map(r=>r.searchPhase||'unknown')),byRevision:hist(qs.map(r=>String(r.searchRevision||'unknown'))),byStatus:hist(qs.map(r=>r.searchStatus||'unknown')),topQueries:topQueries.slice(0,25),topZeroQueries:topQueries.filter(r=>r.zero).sort((a,b)=>b.zero-a.zero).slice(0,20),ids:hist(qs.map(r=>shape(sid(r)))),sameVisitSearchBrowsers:{click:searchVisitors.filter(r=>r.click).length,cart:searchVisitors.filter(r=>r.cart).length,purchase:searchVisitors.filter(r=>r.purchase).length},mature24hSearchBrowsers:mature.length,mature24hSearchBuyerBrowsers:mature.filter(v=>v.purchase24h).length},
   clicks:{events:cl.length,browsers:new Set(cl.map(sid).filter(valid)).size,sources:hist(cl.map(r=>r.source||'unknown')),ids:hist(cl.map(r=>shape(sid(r))))},
   cart:{rawEvents:ca.length,browsers:new Set(ca.map(sid).filter(valid)).size,sources:hist(ca.map(r=>r.source||'unknown')),ids:hist(ca.map(r=>shape(sid(r))))},
   purchases:{uniqueOrders:oo.length,rawCompletedEvents:rawCommerce.filter(r=>r.event_type==='checkout_completed'&&within(time(r))&&validRow(r)).length,ordersWithSeveralEvents:oo.filter(o=>o.events.length>1).length,withBrowserFormat:oo.filter(o=>[...o.sessions].some(s=>/^sess-/.test(s))).length,withAnyTrackedSearchInPrior24h:oo.filter(o=>[...o.sessions].some(s=>(byVisitor.get(s)||[]).some(e=>e.kind==='search'&&e.t<=o.t&&e.t>=o.t-DAY))).length,withOrderContact:oo.filter(o=>o.events.some(r=>r.customer?.email||r.customer?.phone)).length,withItems:oo.filter(o=>o.items.length).length,withStatus:oo.filter(o=>o.events.some(r=>r.status||r.financial_status||r.payment_status)).length,money,basketConflicts:oo.filter(o=>o.basketSignatures.length>1).length,amountConflicts:oo.filter(o=>o.amounts.length>1).length,containingBundle:oo.filter(o=>o.items.some(l=>/NeuroBrave|תוכנית טיפולים/i.test(l.name))).length,topProducts:[...productMap.values()].map(p=>({...p,orders:p.orders.size})).sort((a,b)=>b.orders-a.orders).slice(0,20)},
   concierge:{...cohort,byReason:hist(cc.map(r=>r.c.reason||'unspecified')),typed:cohortStats(cc.filter(r=>r.typed)),openingOnly:cohortStats(cc.filter(r=>!r.typed)),reachAmongSearchers:{searchers:cq.size,withConversation:[...cq].filter(s=>cc.some(r=>r.s===s)).length,withShopperMessage:[...cq].filter(s=>cc.some(r=>r.s===s&&r.typed)).length},turnLatencyMs:stats(cc.flatMap(r=>(r.c.transcript||[]).map(t=>Number(t.ms)))),recordedCostUSD:round(cc.reduce((s,r)=>s+(Number(r.c.estimated_cost_usd)||0),0)),stopReasons:hist(cc.flatMap(r=>(r.c.transcript||[]).map(t=>String(t.stopped||'none')))),openingIntents:hist(cc.map(r=>intent(r.c.query))),
    typedConversationThemes:Object.fromEntries(Object.entries({budget:/מחיר|שקל|תקציב|זול|₪|מבצע/,availability:/מלאי|בחנות|בחנויות|סניף|יחזור|יחזרו/,comparison:/השווא|הבדל|לעומת|מול/,bands:/רצועה|רצועות|רצועת|\bband\b|\bstrap\b/i}).map(([k,rx])=>[k,cc.filter(r=>r.typed&&(r.c.transcript||[]).some(t=>rx.test(t.message||''))).length])),
   },
   welcomeSeedSensitivity:{defaultSeed:'שעון ספורט',exactSeedEvents:qs.filter(r=>norm(r.query)==='שעון ספורט').length,exactSeedBrowsers:new Set(qs.filter(r=>norm(r.query)==='שעון ספורט').map(sid).filter(valid)).size,exactSeedLoggedSources:hist(qs.filter(r=>norm(r.query)==='שעון ספורט').map(r=>r.source||'missing')),eventsExcludingExactSeed:qs.filter(r=>norm(r.query)!=='שעון ספורט').length,browsersExcludingExactSeed:new Set(qs.filter(r=>norm(r.query)!=='שעון ספורט').map(sid).filter(valid)).size,latencyExcludingExactSeedMs:stats(qs.filter(r=>norm(r.query)!=='שעון ספורט').map(r=>Number(r.elapsedMs)))},
   closestAlternativeQueries:[...Map.groupBy(qs.filter(r=>r.searchPhase==='closest-alternatives'&&!contactLike(r.query)&&!healthLike(r.query)),r=>norm(r.query))].map(([query,a])=>({query,n:a.length,results:(a.at(-1).deliveredProducts||[]).map(p=>modelName(typeof p==='string'?p:p.name||p.title||'')).slice(0,3)})).sort((a,b)=>b.n-a.n).slice(0,15),
  };
 }
 const current=period(FROM,TO),previous=period(PRE,FROM);
 const usableIdentities=identities.filter(r=>valid(sid(r))&&parseTime(r.created_at)<TO),profiles=mergeIdentities(usableIdentities),old=mergeIdentities(usableIdentities.filter(r=>parseTime(r.created_at)<Date.parse('2026-11-21T19:52:27.705Z')));
 const profileRows=profiles.map(p=>{const ss=new Set(p.sessions),ids=new Set(p.orderIds),own=allOrders.filter(o=>ids.has(o.id)||[...o.sessions].some(s=>ss.has(s)));const pq=queries.filter(q=>ss.has(sid(q)));return {orders:own.length,directOrders:own.filter(o=>o.events.some(r=>r.customer?.email&&String(r.customer.email).trim().toLowerCase()===p.email)).length,recentOrders:own.filter(o=>o.t>=FROM).length,searches:pq.filter(q=>time(q)>=FROM).length,chats:cRows.filter(c=>c.created>=FROM&&ss.has(c.s)).length,first:p.firstSeen,last:p.lastSeen};});
 const profileSummary={identityRows:usableIdentities.length,profiles:profiles.length,buyerProfiles:profileRows.filter(p=>p.orders).length,nonBuyerProfiles:profileRows.filter(p=>!p.orders).length,withMultipleRecordedOrders:profileRows.filter(p=>p.orders>1).length,withMultipleDirectContactOrders:profileRows.filter(p=>p.directOrders>1).length,withPurchaseThisWeek:profileRows.filter(p=>p.recentOrders).length,withSearchThisWeek:profileRows.filter(p=>p.searches).length,withConciergeThisWeek:profileRows.filter(p=>p.chats).length,firstIdentityAt:iso(Math.min(...usableIdentities.map(r=>parseTime(r.created_at)).filter(Boolean))),newSincePriorSnapshot:profileRows.filter(p=>parseTime(p.first)>Date.parse('2026-11-21T19:52:27.705Z')).length,priorSnapshot:{at:'2026-11-21T19:52:27.705Z',reportedAllProfiles:289,reportedBuyerProfiles:281,reconstructedProfilesNowExcludingKnownInternal:old.length},newDaily:hist(usableIdentities.map(r=>localDay(parseTime(r.created_at))))};
 const daily=[];for(let start=PRE;start<TO;start+=DAY){const end=Math.min(start+DAY,TO);daily.push({from:iso(start),to:iso(end),searches:queries.filter(r=>time(r)>=start&&time(r)<end).length,orders:orders.filter(o=>o.t>=start&&o.t<end).length,conversations:cRows.filter(c=>c.created>=start&&c.created<end).length,typedConversations:cRows.filter(c=>c.created>=start&&c.created<end&&c.typed).length});}
 const changedQueries=unique([...current.search.topQueries,...previous.search.topQueries].map(r=>r.query)).map(query=>({query,current:queries.filter(r=>time(r)>=FROM&&norm(r.query)===query).length,previous:queries.filter(r=>time(r)>=PRE&&time(r)<FROM&&norm(r.query)===query).length})).sort((a,b)=>(b.current-b.previous)-(a.current-a.previous));
 const recRows=cRows.filter(c=>c.created>=FROM);
 const examples=recRows.filter(r=>r.typed&&!contactLike(r.c.query)&&!healthLike(r.c.query)).sort((a,b)=>Number(b.recommendedSameVisit.purchase)-Number(a.recommendedSameVisit.purchase)||Number(b.sameVisit.purchase)-Number(a.sameVisit.purchase)||(b.c.transcript?.length||0)-(a.c.transcript?.length||0)).slice(0,16).map(r=>({label:r.label,at:iso(r.created),query:safe(r.c.query),reason:r.c.reason,turns:r.c.transcript?.length,cartBefore:r.cartBefore,orderBefore:r.orderBefore,sameVisit:r.sameVisit,recommendedSameVisit:r.recommendedSameVisit,mature24h:r.mature24h,turnsExcerpt:(r.c.transcript||[]).slice(0,10).map(t=>({at:t.at,finishedAt:t.finished_at,opening:t.opening,shopper:healthLike(t.message)?'[תוכן אישי הושמט]':safe(t.message).slice(0,600),assistant:healthLike(t.reply)?'[תוכן אישי הושמט]':safe(t.reply).slice(0,1000),products:(t.products||[]).map(p=>modelName(p.name||p.title||cat.get(pid(p.product_id??p.id))?.name||'')),error:t.error?safe(t.error):null,stopped:t.stopped||null,ms:t.ms})),purchasesAfter:r.afterOrders.map(o=>({afterMinutes:round((o.t-r.anchor)/60000),currency:o.currency||'UNKNOWN',gross:o.total,items:o.items.map(l=>modelName(l.name))}))}));
 const errors=recRows.filter(r=>r.errors).slice(0,15).map(r=>({label:r.label,query:safe(r.c.query),reason:r.c.reason,errors:(r.c.transcript||[]).filter(t=>t.error).map(t=>safe(t.error))}));
 const report={snapshotAt:iso(TO),timezone:'Asia/Jerusalem',current,previous,profiles:profileSummary,changedQueries:changedQueries.slice(0,20),daily,sources,dataQuality:{knownInternalBrowserIds:internal.size,excludedRows:Object.fromEntries([['queries',rawQueries],['clicks',rawClicks],['cart',rawCarts],['conversations',rawConvos]].map(([k,a])=>[k,a.filter(r=>excluded(sid(r))).length])),queriesDeduplicated:rawQueries.filter(validRow).length-queries.length,sessionIdShapesAllCommerce:hist(rawCommerce.filter(r=>time(r)>=PRE).map(r=>shape(sid(r)))),cartNotDeduplicatedAcrossTrackers:true,checkoutCompletedWithoutOrderId:rawCommerce.filter(r=>r.event_type==='checkout_completed'&&!r.order_id&&time(r)>=PRE).length},examples,errors,
 limitations:['Rolling equal 7-day windows to the snapshot; current calendar day is partial.','Browser IDs are not people; 30-minute visits are reconstructed only from observed events. Different ID formats are not merged except aliases recorded against the same order.','Known internal semantix.co.il and explicit QA/test IDs excluded; unidentified internal usage may remain.','Orders deduplicated across all loaded historical completion events using first observed timestamp. Recorded completion does not verify paid, fulfillment or refunds.','Currency is inherited only from another event with the same order ID; unknown currency is not assumed ILS.','Opening conversations are not proof the shopper read them. Typed engagement requires an actual transcript.message.','Post-concierge purchases, even matching recommended products, are associations rather than incremental impact. Some customers had cart activity before the conversation.','24-hour follow-up uses only mature browser cohorts for rates; same-visit outcomes can be reported for all observed visits.','Raw cart events come from multiple trackers and are not equivalent to unique items or successful cart additions.','Examples omit contacts, order IDs and browser IDs; they are selected examples, not a random sample.','Profiles use email-first dashboard matching and available tracked orders; first seen is not first-ever purchase.'],};
 assert.ok(current.purchases.uniqueOrders<=current.purchases.rawCompletedEvents);
 assert.ok(current.concierge.typedConversations<=current.concierge.conversations);
 assert.ok(current.concierge.sameVisitBrowsers.purchase<=current.concierge.browsers);
 assert.equal(profileSummary.buyerProfiles+profileSummary.nonBuyerProfiles,profileSummary.profiles);
 const dir='reports/garmin-recent-activity-2026-11-25';await mkdir(dir,{recursive:true});
 await writeFile(dir+'/analysis.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({snapshotAt:report.snapshotAt,current,previous,profiles:profileSummary,changedQueries:report.changedQueries,dataQuality:report.dataQuality,errors},null,2));
}catch(e){console.error(e.name+': '+e.message.replace(/mongodb[^\s]+/g,'[redacted]'));process.exitCode=1;}finally{await client.close();}
