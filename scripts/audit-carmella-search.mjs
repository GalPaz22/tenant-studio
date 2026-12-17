// Read-only production audit. Writes aggregates and local replay results only.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

export const out=new URL('../reports/carmella-search-rules-2026-11-01/',import.meta.url);
export const file=new URL('../data/f9100ae3-1498-4d25-b3fe-68c6ea8a1767.json',import.meta.url);
const norm=v=>String(v||'').toLowerCase().trim().replace(/\s+/g,' ');
export async function collect(){
 await mkdir(out,{recursive:true});
 const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
 try{
  await client.connect();const db=client.db('carmella'),to=new Date(),from=new Date(+to-30*864e5),recent=new Date(+to-3*864e5),sources={};
  const groups=new Map(),daily=new Map(),telemetry=new Map();
  const get=q=>{q=norm(q);if(!q||q.length>300)return null;if(!groups.has(q))groups.set(q,{query:q,searches:0,sessions:new Set(),recentSearches:0,zero:0,measured:0,clicks:0,carts:0,clickProducts:new Map(),cartProducts:new Map(),timings:[],llm:0,phases:{}});return groups.get(q);};
  const bump=(t,k)=>{const d=new Date(t).toISOString().slice(0,10);if(!daily.has(d))daily.set(d,{day:d,searches:0,clicks:0,carts:0,purchases:0});daily.get(d)[k]++;};
  const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
  const filter={$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]}};
  const projection={_id:0,query:1,search_query:1,session_id:1,sessionId:1,timestamp:1,created_at:1,product_id:1,product_name:1,event_type:1,elapsedMs:1,searchEngine:1,searchMode:1,searchPhase:1,llmUsed:1,cached:1,resultCount:1,zero_results:1,delivered:{$cond:[{$isArray:'$deliveredProducts'},{$size:'$deliveredProducts'},null]}};
  for(const [name,kind] of [['queries','searches'],['product_clicks','clicks'],['cart','carts'],['checkout_events','purchases']]){
   const rows=await db.collection(name).aggregate([{$match:filter},{$sort:{_id:1}},{$limit:100001},{$project:projection}],{maxTimeMS:60000}).toArray();
   sources[name]={rows:Math.min(rows.length,100000),truncated:rows.length>100000};
   for(const r of rows.slice(0,100000)){
    const t=new Date(r.timestamp||r.created_at);if(!Number.isFinite(+t))continue;
    if(kind==='carts'&&r.event_type&&r.event_type!=='add_to_cart')continue;
    if(kind==='purchases'&&r.event_type&&r.event_type!=='checkout_completed')continue;
    bump(t,kind);const g=get(kind==='searches'?r.query:r.search_query);if(!g)continue;
    if(kind==='searches'){
     g.searches++;if(r.session_id||r.sessionId)g.sessions.add(r.session_id||r.sessionId);if(t>=recent)g.recentSearches++;
     // /log-query intentionally passes products=[] even for successful native searches.
     // Its explicit flag wins; an unflagged empty array from an unknown engine is not evidence of zero results.
     if(typeof r.zero_results==='boolean'){g.measured++;if(r.zero_results)g.zero++;}
     else if(typeof r.resultCount==='number'){g.measured++;if(!r.resultCount)g.zero++;}
     else if(typeof r.delivered==='number'&&(r.delivered>0||r.searchEngine)){g.measured++;if(!r.delivered)g.zero++;}
     if(Number.isFinite(r.elapsedMs))g.timings.push(r.elapsedMs);if(r.llmUsed)g.llm++;
     const phase=r.searchPhase||'unknown';g.phases[phase]=(g.phases[phase]||0)+1;
     const engine=r.searchEngine||'unknown';const key=engine+' / '+phase;
     if(!telemetry.has(key))telemetry.set(key,{engine,phase,searches:0,zero:0,llm:0,cached:0,timings:[]});
     const m=telemetry.get(key);m.searches++;m.zero+=r.zero_results===true||r.zero_results===undefined&&!!r.searchEngine&&r.delivered===0?1:0;m.llm+=r.llmUsed?1:0;m.cached+=r.cached?1:0;if(Number.isFinite(r.elapsedMs))m.timings.push(r.elapsedMs);
    }else if(kind==='clicks'||kind==='carts'){
     g[kind]++;const map=g[kind==='clicks'?'clickProducts':'cartProducts'];const id=String(r.product_id||'');if(id){const v=map.get(id)||{id,title:r.product_name||null,events:0};v.events++;map.set(id,v);}
    }
   }
  }
  const percentile=(xs,p)=>xs.length?[...xs].sort((a,b)=>a-b)[Math.min(xs.length-1,Math.floor(xs.length*p))]:null;
  const metrics=xs=>({samples:xs.length,p50:percentile(xs,.5),p95:percentile(xs,.95),max:xs.length?Math.max(...xs):null});
  const queries=[...groups.values()].map(g=>({...g,sessions:g.sessions.size,timings:metrics(g.timings),clickProducts:[...g.clickProducts.values()].sort((a,b)=>b.events-a.events).slice(0,10),cartProducts:[...g.cartProducts.values()].sort((a,b)=>b.events-a.events).slice(0,10)})).sort((a,b)=>b.searches-a.searches||b.clicks-a.clicks);
  const zeros=await db.collection('zero_searches').aggregate([{$match:{$expr:{$and:[{$gte:[{$convert:{input:'$last_seen',to:'date',onError:null,onNull:null}},from]},{$lt:[{$convert:{input:'$last_seen',to:'date',onError:null,onNull:null}},to]}]}}},{$group:{_id:'$query',records:{$sum:1},hits:{$sum:'$hits'},recoveries:{$sum:'$recovered_count'},lastSeen:{$max:'$last_seen'}}},{$sort:{hits:-1}},{$limit:200}],{maxTimeMS:30000}).toArray();
  const head=await db.collection('semantix_module').findOne({_id:'carmella:head'});
  const zeroEvidence=await db.collection('queries').aggregate([{$match:filter},{$group:{_id:{engine:{$ifNull:['$searchEngine','unknown']},zeroFlag:{$ifNull:['$zero_results','missing']},emptyProductArray:{$eq:[{$cond:[{$isArray:'$deliveredProducts'},{$size:'$deliveredProducts'},null]},0]}},events:{$sum:1}}}],{maxTimeMS:30000}).toArray();
  const report={at:to.toISOString(),window:{from:from.toISOString(),to:to.toISOString(),recentFrom:recent.toISOString()},head,sources,distinctQueries:queries.length,totals:queries.reduce((a,g)=>({searches:a.searches+g.searches,clicks:a.clicks+g.clicks,carts:a.carts+g.carts,zero:a.zero+g.zero,measured:a.measured+g.measured}),{searches:0,clicks:0,carts:0,zero:0,measured:0}),zeroEvidence,perDay:[...daily.values()].sort((a,b)=>a.day.localeCompare(b.day)),telemetry:[...telemetry.values()].map(m=>({...m,timings:metrics(m.timings)})),queries,zeroSearches:zeros.map(({_id,...v})=>({query:_id,...v})),limitations:['Event counts are not unique shoppers or conversion rates. Session counts are unique within each query, not summed across queries.','Explicit zero_results takes precedence over deliveredProducts; native /log-query passes an empty product array even on successful searches. Unflagged empty arrays from unknown engines are unmeasured.','Historical zero results mix engines and revisions; current replay must establish whether a problem remains.','zero_searches counters can span beyond the window; last_seen is filtered but hits are cumulative.','No raw session IDs or personal data are saved. No production searches or database writes.']};
  await writeFile(new URL('activity.json',out),JSON.stringify(report,null,2));
  console.log(JSON.stringify({window:report.window,head,sources,totals:report.totals,distinctQueries:queries.length,top:queries.slice(0,45).map(g=>({query:g.query,n:g.searches,s:g.sessions,recent:g.recentSearches,zero:g.zero,clicks:g.clicks,carts:g.carts})),recentTop:[...queries].sort((a,b)=>b.recentSearches-a.recentSearches).slice(0,25).map(g=>({query:g.query,n:g.recentSearches})),telemetry:report.telemetry,perDay:report.perDay},null,2));
 }finally{await client.close();}
}

if(process.argv.includes('--collect'))await collect();
