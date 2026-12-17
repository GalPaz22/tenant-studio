// Read-only production audit. Writes aggregates and local replay results only.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

export const out=new URL('../reports/shipi-search-audit-2026-11-01/',import.meta.url);
export const file=new URL('../data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json',import.meta.url);
const norm=v=>String(v||'').toLowerCase().trim().replace(/\s+/g,' ');
export async function collect(){
 await mkdir(out,{recursive:true});
 const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
 try{
  await client.connect();const db=client.db('shipi'),to=new Date(),from=new Date(+to-30*864e5),recent=new Date(+to-3*864e5),sources={};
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
  const head=await db.collection('semantix_module').findOne({_id:'shipi:head'});
  const zeroEvidence=await db.collection('queries').aggregate([{$match:filter},{$group:{_id:{engine:{$ifNull:['$searchEngine','unknown']},zeroFlag:{$ifNull:['$zero_results','missing']},emptyProductArray:{$eq:[{$cond:[{$isArray:'$deliveredProducts'},{$size:'$deliveredProducts'},null]},0]}},events:{$sum:1}}}],{maxTimeMS:30000}).toArray();
  const report={at:to.toISOString(),window:{from:from.toISOString(),to:to.toISOString(),recentFrom:recent.toISOString()},head,sources,distinctQueries:queries.length,totals:queries.reduce((a,g)=>({searches:a.searches+g.searches,clicks:a.clicks+g.clicks,carts:a.carts+g.carts,zero:a.zero+g.zero,measured:a.measured+g.measured}),{searches:0,clicks:0,carts:0,zero:0,measured:0}),zeroEvidence,perDay:[...daily.values()].sort((a,b)=>a.day.localeCompare(b.day)),telemetry:[...telemetry.values()].map(m=>({...m,timings:metrics(m.timings)})),queries,zeroSearches:zeros.map(({_id,...v})=>({query:_id,...v})),limitations:['Event counts are not unique shoppers or conversion rates. Session counts are unique within each query, not summed across queries.','Explicit zero_results takes precedence over deliveredProducts; native /log-query passes an empty product array even on successful searches. Unflagged empty arrays from unknown engines are unmeasured.','Historical zero results mix engines and revisions; current replay must establish whether a problem remains.','zero_searches counters can span beyond the window; last_seen is filtered but hits are cumulative.','No raw session IDs or personal data are saved. No production searches or database writes.']};
  await writeFile(new URL('activity.json',out),JSON.stringify(report,null,2));
  console.log(JSON.stringify({window:report.window,head,sources,totals:report.totals,distinctQueries:queries.length,top:queries.slice(0,45).map(g=>({query:g.query,n:g.searches,s:g.sessions,recent:g.recentSearches,zero:g.zero,clicks:g.clicks,carts:g.carts})),recentTop:[...queries].sort((a,b)=>b.recentSearches-a.recentSearches).slice(0,25).map(g=>({query:g.query,n:g.recentSearches})),telemetry:report.telemetry,perDay:report.perDay},null,2));
 }finally{await client.close();}
}
if(process.argv.includes('--collect'))await collect();

export async function replay(){
 const engine='/Users/galpaz/Desktop/dashboard-server/tenants/shipi/';
 const {mergeLive,loadEdition}=await import(engine+'search.mjs');
 const {createDraftRuntime}=await import(engine+'engine/runtime.mjs');
 const {createHookRunner}=await import(engine+'engine/core/tenant-hooks.mjs');
 const {buildSearchIndex,createIndexRetriever}=await import(engine+'engine/core/search-index.mjs');
 const {applyRanking}=await import(engine+'engine/core/ranking.mjs');
 const {hash}=await import(engine+'engine/core/hash.mjs');
 const {createSearchService}=await import(engine+'engine/core/semantic.mjs');
 const {generate}=await import(engine+'engine/core/gemini.mjs');
 const activity=JSON.parse(await readFile(new URL('activity.json',out),'utf8'));
 const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
 let edition,rows,head;
 try{
  await client.connect();const db=client.db('shipi');head=await db.collection('semantix_module').findOne({_id:'shipi:head'});edition=await loadEdition(db.collection('semantix_module'),head);
  rows=await db.collection('products').find({},{projection:{_id:1,id:1,name:1,title:1,sku:1,url:1,permalink:1,image:1,price:1,regularPrice:1,regular_price:1,stockStatus:1,stock_status:1,status:1,hidden:1,notInStore:1,catalog_visibility:1,lastSeenAt:1,pageCheck:1,isWooPopular:1,total_sales:1,categories:1,category:1,tags:1,specifications:1,description:1},maxTimeMS:60000}).limit(60001).toArray();
  if(rows.length>60000)throw Error('Catalog limit');
 }finally{await client.close();}
 const local=JSON.parse(await readFile(file,'utf8'));
 const profileMatches=hash(local.revisions.at(-1).profile)===hash(edition.profile);
 const cards=mergeLive(edition.snapshot.productCards,rows,edition.profile,local.id);
 const p={id:local.id,url:local.url,platform:local.platform,productCards:cards,productCardsProfileHash:hash(edition.profile),catalog:{products:[]},storeContext:edition.snapshot.storeContext,tagAssignments:edition.snapshot.tagAssignments};
 const base=createDraftRuntime(p,{number:edition.revision,profile:edition.profile});
 const profile=base.profile,hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:local.id});
 const started=Date.now(),products=await hooks.transformProducts(base.products),index=buildSearchIndex(products,profile.version),retrieve=createIndexRetriever(products,profile,index);
 const brief=p=>({id:p.id,title:p.title,productType:p.productType,price:p.price,stock:p.stockStatus});
 const lexical=[];
 for(const g of activity.queries){
  const rewritten=await hooks.rewriteQuery(g.query),r=await retrieve(rewritten);
  const ranked=applyRanking(r.matches,profile.rankingRules,rewritten);const matches=await hooks.rerank(ranked.matches,rewritten);
  const ids=new Set(matches.slice(0,12).map(p=>p.id));
  lexical.push({query:g.query,searches:g.searches,sessions:g.sessions,recentSearches:g.recentSearches,rewritten,total:r.total,afterRerank:matches.length,plan:r.plan,top:matches.slice(0,12).map(brief),clickTargets:g.clickProducts.map(t=>({...t,rank:matches.findIndex(p=>p.id===t.id)+1||null,inCatalog:products.some(p=>p.id===t.id),sellable:products.some(p=>p.id===t.id&&!p.hidden&&['instock','onbackorder'].includes(p.stockStatus))}))});
 }
 const report={at:new Date().toISOString(),head,localRevision:local.revisions.at(-1).number,profileMatches,enginePath:engine,engineFingerprints:Object.fromEntries(await Promise.all(['engine/core/semantic.mjs','engine/core/core.mjs','engine/core/search-index.mjs','engine/runtime.mjs','search.mjs'].map(async name=>[name,createHash('sha256').update(await readFile(engine+name)).digest('hex')]))),rows:rows.length,cards:cards.length,sellable:products.filter(p=>!p.hidden&&['instock','onbackorder'].includes(p.stockStatus)).length,prepareMs:Date.now()-started,queries:lexical,methodology:'Published revision and live Mongo commercial fields; exact locally exported Shipi engine. Index-only screening of all historical phrases, then full service replay on selected phrases. No storefront requests or production logging.'};
 await writeFile(new URL('lexical-replay.json',out),JSON.stringify(report,null,2));
 console.log(JSON.stringify({revision:edition.revision,profileMatches,rows:rows.length,cards:cards.length,screened:lexical.length,emptyIndex:lexical.filter(q=>!q.afterRerank).map(q=>q.query),prepareMs:report.prepareMs}));
 if(process.argv.includes('--experiment')){
  const {canonical,violations,constraints,futureCases,aliases}=await import('./shipi-guard-experiment.mjs');
  const comparisons=[];let unchanged=0,changed=0;
  for(const g of activity.queries){
   const q=await hooks.rewriteQuery(canonical(g.query)),r=await retrieve(q),ranked=applyRanking(r.matches,profile.rankingRules,q),before=await hooks.rerank(ranked.matches,q);
   const after=before.filter(p=>!violations(p,q).length),old=lexical.find(x=>x.query===g.query);
   const affected=canonical(g.query)!==g.query||after.length!==before.length;
   if(affected){changed++;comparisons.push({query:g.query,canonical:q,searches:g.searches,sessions:g.sessions,constraints:constraints(q),beforeTotal:old.afterRerank,afterTotal:after.length,beforeTop:old.top,afterTop:after.slice(0,12).map(brief),excluded:before.filter(p=>violations(p,q).length).slice(0,8).map(p=>({...brief(p),violations:violations(p,q)}))});}else unchanged++;
  }
  const future=futureCases().map(t=>({...t,positivePassed:!violations({title:t.yes},t.q).length,negativeRejected:!!violations({title:t.no},t.q).length}));
  if(future.some(t=>!t.positivePassed||!t.negativeRejected))throw Error('Future fixture failed');
  const result={at:new Date().toISOString(),revision:edition.revision,status:'OFFLINE_EXPERIMENT_NOT_APPLIED',scope:'Conservative title-evidence guard demonstration, not a completed production integration. Does not solve missing catalog coverage or brand retrieval. Zero direct matches require explicit unavailable/alternative UI, not silent broadening. Tests are offline fixtures, not independent relevance judgments.',aliases,screened:activity.queries.length,changed,unchanged,comparisons,future};
  await writeFile(new URL('guard-experiment.json',out),JSON.stringify(result,null,2));hooks.close();console.log(JSON.stringify({experiment:true,changed,unchanged,futurePassed:future.length,examples:comparisons.map(q=>({q:q.query,before:q.beforeTotal,after:q.afterTotal}))}));return;
 }
 const probes=['כיסוי מקלדת','כסוי מקלדת','מקל סלפי','רינג','ארנק אייפון 17','כיסוי כתום לאייפון 15','כיסוי שקוף 17 פרו','כיסוי מאג סייף','כיסוי מאגסייף','אייפון 17','אייפון 17 פרו','אייפון 17 פרו 256','xiaomi','שיאומי','פוקו','סאמסונג גלאקסי','סמסונג','כיסוי לשיאומי','כיסוי לפוקו','שיאומי כיסוי','כבל 5 מטר','כבל 3 מטר','כבל 10 מטר','כיסוי ארנק אייפון 17','מגן מסך זכוכית 15','מגן מסך סיליקון 15','אוזניות מקוריות סמסונג','אוזניות מקוריות אפל','מטען לאייפון הישן','מטען אייפון חדש','כיסוי מאגסייף 15','סדרת הגלקסי s24 פלוס','30000mah','32 גיגה','airpods pro 3','מקלדת אייפד','כבל סמסונג','כבל אפל מקורי','אוטרבוקס','מטען גארמין','רצועת אפל','כיסוי ספר','כיסוי ארנק s26','כיסוי ארנק 26','מגן אדום יין','אדום יין','אגום יין','אגום יים','מגן לאייפון 17','כיסוי לאיייפון 17','פאוור באנק','טייפ סי אפל ארוך','רמקול bose','בוסטר','גנרטור','כבל שעון אפל','כיסוי מקלדת לאייפד a16'];
 const queries=[...new Set([...activity.queries.slice(0,35).map(q=>q.query),...probes])];
 const service=createSearchService(products,profile,generate,{...profile.pipeline,maxEntries:4,retrieve,hooks});
 const full=[];let next=0;
 async function worker(){for(;;){const i=next++;if(i>=queries.length)return;const query=queries[i],start=Date.now();try{const r=await service({query,limit:24});const item={query,total:r.total,status:r.status,ms:Date.now()-start,metadata:r.metadata,plan:r.plan,message:r.message,top:r.matches.map(brief)};full.push(item);console.log(JSON.stringify({query,total:r.total,phase:r.metadata?.phase,ms:item.ms,top:item.top.slice(0,3)}));}catch(e){full.push({query,error:e.message,ms:Date.now()-start});console.log(JSON.stringify({query,error:e.message}));}await writeFile(new URL('full-replay.json',out),JSON.stringify({at:new Date().toISOString(),revision:edition.revision,enginePath:engine,totalPlanned:queries.length,complete:full.length===queries.length,results:full},null,2));}}
 await Promise.all([worker(),worker()]);
 hooks.close();console.log(JSON.stringify({finished:true,fullSearches:full.length,errors:full.filter(q=>q.error).length}));
}
if(process.argv.includes('--replay'))await replay();
if(process.argv.includes('--experiment'))await replay();
