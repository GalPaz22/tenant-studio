// Read-only production evidence; exports aggregates and public catalog fields.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir,writeFile} from 'node:fs/promises';

const folder='reports/beautics-search-2026-11-18';
await mkdir(folder,{recursive:true});
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
const to=new Date(),from=new Date(+to-30*864e5),recent=new Date(+to-7*864e5);
const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ');
const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
const filter={$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]}};
const groups=new Map(),days=new Map(),engines=new Map(),sources={};
const get=q=>{q=norm(q);if(!q)return null;if(!groups.has(q))groups.set(q,{query:q,searches:0,recent:0,sessions:new Set(),zero:0,measured:0,clicks:0,carts:0,timings:[],phases:{},lastSeen:null,chosen:new Map()});return groups.get(q);};
const quant=(a,q)=>a.length?[...a].sort((a,b)=>a-b)[Math.floor((a.length-1)*q)]:null;
const timing=a=>({samples:a.length,p50:quant(a,.5),p95:quant(a,.95),max:a.length?Math.max(...a):null});
try{
 await c.connect();const db=c.db('woo-beautics-shop-co-il');
 for(const [name,kind] of [['queries','searches'],['product_clicks','clicks'],['cart','carts']]){
  const rows=await db.collection(name).aggregate([{$match:filter},{$sort:{_id:1}},{$limit:200001},{$project:{_id:0,query:1,search_query:1,timestamp:1,created_at:1,session_id:1,sessionId:1,zero_results:1,resultCount:1,searchEngine:1,searchRevision:1,searchPhase:1,searchStatus:1,elapsedMs:1,llmUsed:1,cached:1,event_type:1,source:1,product_id:1,product_name:1,delivered:{$cond:[{$isArray:'$deliveredProducts'},{$size:'$deliveredProducts'},null]}}}],{maxTimeMS:60000}).toArray();
  sources[name]={rows:Math.min(rows.length,200000),truncated:rows.length>200000};
  for(const r of rows.slice(0,200000)){
   if(kind==='carts'&&r.event_type&&r.event_type!=='add_to_cart')continue;
   const t=new Date(r.timestamp||r.created_at),day=t.toISOString().slice(0,10);if(!days.has(day))days.set(day,{day,searches:0,clicks:0,carts:0,zero:0,measured:0});days.get(day)[kind]++;
   const g=get(kind==='searches'?r.query:r.search_query);if(!g)continue;
   if(kind==='searches'){
    g.searches++;if(t>=recent)g.recent++;if(r.session_id||r.sessionId)g.sessions.add(String(r.session_id||r.sessionId));if(!g.lastSeen||t>new Date(g.lastSeen))g.lastSeen=t.toISOString();
    const count=typeof r.zero_results==='boolean'?(r.zero_results?0:1):typeof r.resultCount==='number'?r.resultCount:typeof r.delivered==='number'&&(r.delivered>0||r.searchEngine)?r.delivered:null;
    if(count!==null){g.measured++;days.get(day).measured++;if(count===0){g.zero++;days.get(day).zero++;}}
    if(Number.isFinite(r.elapsedMs))g.timings.push(r.elapsedMs);
    const phase=r.searchPhase||'unknown';g.phases[phase]=(g.phases[phase]||0)+1;
    const key=[r.searchEngine||'unknown',r.searchRevision||'',phase].join('/');if(!engines.has(key))engines.set(key,{key,searches:0,recent:0,zero:0,measured:0,llm:0,cached:0,timings:[]});
    const e=engines.get(key);e.searches++;if(t>=recent)e.recent++;if(count!==null){e.measured++;if(count===0)e.zero++;}if(r.llmUsed)e.llm++;if(r.cached)e.cached++;if(Number.isFinite(r.elapsedMs))e.timings.push(r.elapsedMs);
   }else{g[kind]++;const id=String(r.product_id||'');if(id){const p=g.chosen.get(id)||{id,title:r.product_name,clicks:0,carts:0};p[kind]++;g.chosen.set(id,p);}}
  }
 }
 const heads=await db.collection('semantix_module').find({kind:'head'},{projection:{_id:1,slug:1,revision:1,digest:1,products:1,publishedAt:1,previous:1}}).toArray();
 const catalog=await db.collection('products').find({},{projection:{_id:0,id:1,name:1,title:1,url:1,image:1,price:1,regularPrice:1,currency:1,status:1,hidden:1,stockStatus:1,categories:1,tags:1,colors:1,badges:1,specialLabel:1,'raw.sku':1,fetchedAt:1}}).limit(20001).toArray();
 if(catalog.length>20000)throw Error('Catalog safety limit');
 const queries=[...groups.values()].map(g=>({...g,sessions:g.sessions.size,timings:timing(g.timings),chosen:[...g.chosen.values()].sort((a,b)=>b.clicks+b.carts-a.clicks-a.carts).slice(0,8)})).sort((a,b)=>b.searches-a.searches);
 const report={at:to,window:{from,to,recent},sources,heads,catalog:{total:catalog.length,visibleInStock:catalog.filter(p=>!p.hidden&&p.stockStatus==='instock').length,stocks:Object.fromEntries([...Map.groupBy(catalog,p=>p.stockStatus||'unknown')].map(([k,v])=>[k,v.length]))},totals:queries.reduce((a,g)=>{for(const k of ['searches','zero','measured','clicks','carts'])a[k]+=g[k];return a;},{searches:0,zero:0,measured:0,clicks:0,carts:0}),engines:[...engines.values()].map(e=>({...e,timings:timing(e.timings)})),perDay:[...days.values()],queries,limitations:['Counts are events, not conversion rates. Query session counts must not be summed.','Explicit zero_results wins over empty deliveredProducts. Unflagged empty arrays without an engine are unknown.','Historical logs mix engine versions; verify current searches separately.','No raw identities or source database writes. UTC day buckets.']};
 await writeFile(folder+'/activity.json',JSON.stringify(report,null,2));
 await writeFile(folder+'/catalog.json',JSON.stringify(catalog));
 console.log(JSON.stringify({...report,queries:queries.slice(0,35),perDay:report.perDay.slice(-8)},null,2));
}finally{await c.close();}
