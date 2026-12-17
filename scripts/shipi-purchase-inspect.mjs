// Read-only source inspection. Prints schema and aggregates, never customer identifiers.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile} from 'node:fs/promises';
import {readRollout} from '../core/takeover-control.mjs';
const p=JSON.parse(await readFile(new URL('../data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json',import.meta.url),'utf8'));
const rollout=await readRollout(p);
console.log(JSON.stringify({at:new Date().toISOString(),rollout:{percent:rollout.percent,updatedAt:rollout.updatedAt,consistent:rollout.consistent,pins:Object.keys(rollout.pins||{}).length}}));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await c.connect(); const db=c.db('shipi');const cutoff=new Date(Date.now()-30*864e5);
 for(const n of ['queries','product_clicks','product_click_events','cart','checkout_events','tracking_events']){
  const rows=await db.collection(n).aggregate([
   {$match:{$expr:{$gte:[{$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}},cutoff]}}},
   {$group:{_id:{type:'$event_type',engine:'$searchEngine',mode:'$searchMode',arm:'$ab_tests.semantix_takeover'},n:{$sum:1},min:{$min:'$timestamp'},max:{$max:'$timestamp'}}}
  ],{maxTimeMS:30000}).toArray();
  const latest=await db.collection(n).findOne({},{sort:{_id:-1}});
  console.log(JSON.stringify({collection:n,groups:rows,latestFields:Object.keys(latest||{}),itemFields:Object.keys(latest?.items?.[0]||latest?.line_items?.[0]||{})}));
  if(n==='checkout_events')console.log(JSON.stringify({purchaseExample:{currency:latest.currency,total_price:latest.total_price,line_items:latest.line_items}}));
 }
 const t=new Date(Date.now()-8*864e5);
 for(const name of ['queries','product_clicks','cart','checkout_events']){
  const shape=await db.collection(name).aggregate([{$match:{$expr:{$gte:[{$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}},t]}}},{$group:{_id:{source:'$source',platform:'$platform',link:'$search_link',zero:'$zero_results',status:'$financial_status'},n:{$sum:1},withSession:{$sum:{$cond:[{$ne:[{$ifNull:['$session_id','']},'']},1,0]}},withQuery:{$sum:{$cond:[{$ne:[{$ifNull:['$search_query','$query']},'']},1,0]}}}}],{maxTimeMS:30000}).toArray();
  console.log(JSON.stringify({shape:name,groups:shape}));
 }
}finally{await c.close()}
