// Read-only Mongo analysis. Stores query aggregates and anonymous visit examples locally.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir, writeFile, readFile} from 'node:fs/promises';
import {readRollout} from '../core/takeover-control.mjs';

const end=new Date(), start=new Date('2026-10-31T22:00:00Z'), recent=new Date(+end-7*864e5);
const out=new URL('../reports/shipi-chatbot-opportunity-2026-11-30/',import.meta.url);
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const sid=r=>String(r.session_id||r.sessionId||'');
const at=r=>+new Date(r.timestamp||r.created_at);
const bot=r=>/bot\b|bot\/|crawl|spider|headless|lighthouse|facebookexternalhit|bingpreview|ahrefs|semrush/i.test(r.user_agent||'')||/^(studio|audit|test|preview)[-_:]/i.test(sid(r));
const privateQuery=q=>/@|(?:\d[\s-]?){9,}/.test(q);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let queries,clicks,rollout;
try{
 await c.connect(); const db=c.db('shipi');
 const get=async(name,projection)=>{const rows=await db.collection(name).aggregate([
  {$match:{$expr:{$and:[{$gte:[{$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}},start]},{$lt:[{$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}},end]}]}}},
  {$project:{_id:0,...projection}},{$limit:100001}
 ],{maxTimeMS:60000}).toArray(); if(rows.length>100000)throw Error('Source truncated: '+name); return rows;};
 const shared={session_id:1,sessionId:1,timestamp:1,created_at:1,user_agent:1};
 const project=JSON.parse(await readFile(new URL('../data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json',import.meta.url),'utf8'));
 [queries,clicks,rollout]=await Promise.all([
  get('queries',{...shared,query:1,searchEngine:1,searchMode:1,searchPhase:1,isComplex:1,zero_results:1,resultCount:1,deliveredIds:1,deliveredProducts:1,fullMatch:1,searchStatus:1}),
  get('product_clicks',{...shared,search_query:1,source:1,product_id:1}),
  readRollout(project,{client:c})
 ]);
}finally{await c.close()}
const blocked=new Set([...Object.keys(rollout.pins||{}),...[...queries,...clicks].filter(bot).map(sid)].filter(Boolean));
const eligible=r=>!bot(r)&&!blocked.has(sid(r));
const rows=queries.filter(r=>eligible(r)&&norm(r.query)).sort((a,b)=>at(a)-at(b));
const clickRows=clicks.filter(eligible);
const groups=new Map(), browsers=new Map();
for(const r of rows){
 const q=norm(r.query);let g=groups.get(q);
 if(!g){g={query:privateQuery(q)?'[numeric identifier or private query]':q,events:0,sessions:new Set(),recentEvents:0,zero:0,measured:0,complex:0,engines:{},phases:{},matchedClickEvents:0,clickedSessions:new Set()};groups.set(q,g)}
 g.events++;if(sid(r))g.sessions.add(sid(r));if(at(r)>=+recent)g.recentEvents++;
 if(typeof r.zero_results==='boolean'){g.measured++;g.zero+=Number(r.zero_results)}
 g.complex+=Number(r.isComplex===true);g.engines[r.searchEngine||'unknown']=(g.engines[r.searchEngine||'unknown']||0)+1;g.phases[r.searchPhase||'unknown']=(g.phases[r.searchPhase||'unknown']||0)+1;
 if(sid(r)){if(!browsers.has(sid(r)))browsers.set(sid(r),[]);browsers.get(sid(r)).push(r)}
}
// Strong click evidence: injected results, same browser and query, returned product, within 30 minutes.
const pid=v=>String(v??'').replace(/^woo_product_/,'');
for(const r of clickRows){
 if(r.source!=='inject'||!sid(r))continue;
 const q=norm(r.search_query),g=groups.get(q);if(!g)continue;
 const match=[...(browsers.get(sid(r))||[])].reverse().find(x=>norm(x.query)===q&&at(x)<=at(r)&&at(r)-at(x)<=30*60e3);
 const ids=new Set([...(match?.deliveredIds||[]),...(match?.deliveredProducts||[]).map(p=>typeof p==='object'?p.id||p.product_id:p)].map(pid));
 if(match&&ids.has(pid(r.product_id))){g.matchedClickEvents++;g.clickedSessions.add(sid(r))}
}
const visits=[];
for(const rs of browsers.values()){
 let v=null,last=0;
 for(const r of rs){
  if(!v||at(r)-last>30*60e3){v={startedAt:new Date(at(r)).toISOString(),recent:at(r)>=+recent,events:0,queries:[],zeroEvents:0};visits.push(v)}
  const q=norm(r.query);v.events++;if(v.queries.at(-1)!==q)v.queries.push(privateQuery(q)?'[numeric identifier or private query]':q);v.zeroEvents+=Number(r.zero_results===true);last=at(r);
 }
}
const serial=[...groups.values()].map(g=>({...g,sessions:g.sessions.size,clickedSessions:g.clickedSessions.size})).sort((a,b)=>b.events-a.events);
const browserActivity=[...browsers.values()].map(rs=>({events:rs.length,distinctQueries:new Set(rs.map(r=>norm(r.query))).size})).sort((a,b)=>b.events-a.events);
const focusedVisits=visits.filter(v=>v.queries.length>=2&&v.queries.length<=10&&v.queries.some(q=>/דונגל|בצד אחד|למאק|macos|לצילום אוכל|לפודקאסט|לריצה|מומלץ|שיכלול/.test(q)));
const counts=rs=>({events:rs.length,browserSessions:new Set(rs.map(sid).filter(Boolean)).size,distinctQueries:new Set(rs.map(r=>norm(r.query))).size,withoutSession:rs.filter(r=>!sid(r)).length,explicitZero:rs.filter(r=>r.zero_results===true).length,measuredZero:rs.filter(r=>typeof r.zero_results==='boolean').length,complex:rs.filter(r=>r.isComplex===true).length});
const r={generatedAt:end.toISOString(),timezone:'Asia/Jerusalem',window:{from:start.toISOString(),to:end.toISOString(),recentFrom:recent.toISOString()},sources:{queries:queries.length,clicks:clicks.length,truncated:false},excluded:{botOrPinnedSessions:blocked.size,queryEvents:queries.length-rows.length},totals:counts(rows),recent:counts(rows.filter(r=>at(r)>=+recent)),visits:{all:visits.length,multiDistinct:visits.filter(v=>new Set(v.queries).size>=2).length,threePlusDistinct:visits.filter(v=>new Set(v.queries).size>=3).length},browserActivity:browserActivity.slice(0,15),queries:serial,focusedVisits,visitExamples:visits.filter(v=>new Set(v.queries).size>=2).sort((a,b)=>b.queries.length-a.queries.length).slice(0,100),limitations:['Search events and browser identifiers are not unique people; a visit is split after 30 minutes without a recorded search.','Known bot/test browsers and current pinned identifiers excluded; unmarked manual tests and bots can remain.','Empty deliveredProducts is not treated as zero; only explicit zero_results is used.','Click evidence covers injected same-product results only; missing clicks are not proof of failure or abandonment.','Long queries, refinements and device compatibility do not themselves prove demand for a chatbot.','No production writes, storefront searches or model calls. Numeric identifiers and potential private query strings are redacted in saved outputs.']};
await mkdir(out,{recursive:true});await writeFile(new URL('activity.json',out),JSON.stringify(r,null,2));
console.log(JSON.stringify({window:r.window,totals:r.totals,recent:r.recent,visits:r.visits,browserActivity:r.browserActivity,focusedVisits,top:serial.slice(0,15).map(g=>({query:g.query,events:g.events,sessions:g.sessions}))},null,2));
