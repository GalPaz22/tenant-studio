// Read-only telemetry inspection. Outputs aggregates/schema only, no customer identifiers.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile} from 'node:fs/promises';
import {readRollout} from '../core/takeover-control.mjs';
const project=JSON.parse(await readFile(new URL('../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json',import.meta.url),'utf8'));
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,retryWrites:false});
const from=new Date('2026-10-01T00:00:00Z'),to=new Date('2026-11-25T10:18:29Z');
try{
 await client.connect();const db=client.db('yashas-wood'),rollout=await readRollout(project,{client});
 console.log(JSON.stringify({store:'yashas-wood',at:to.toISOString(),rollout:{percent:rollout.percent,consistent:rollout.consistent,updatedAt:rollout.updatedAt,pins:Object.keys(rollout.pins||{}).length}}));
 for(const name of ['queries','product_clicks','product_click_events','cart','checkout_events','tracking_events']){
  const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
  const groups=await db.collection(name).aggregate([{$match:{$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]}}},{$group:{_id:{event:'$event_type',engine:'$searchEngine',mode:'$searchMode',source:'$source',arm:'$ab_tests.semantix_takeover'},n:{$sum:1},first:{$min:date},last:{$max:date},withBrowser:{$sum:{$cond:[{$ne:[{$ifNull:['$session_id','$sessionId']},null]},1,0]}},withSearchId:{$sum:{$cond:[{$ne:[{$ifNull:['$search_id',null]},null]},1,0]}},withVisitId:{$sum:{$cond:[{$ne:[{$ifNull:['$visit_id',null]},null]},1,0]}}}},{$sort:{n:-1}},{$limit:200}],{maxTimeMS:30000}).toArray();
  const latest=await db.collection(name).findOne({},{sort:{_id:-1}});
  console.log(JSON.stringify({collection:name,groups,latestFields:Object.keys(latest||{}),itemFields:Object.keys(latest?.line_items?.[0]||latest?.items?.[0]||{}),deliveredProductFields:Object.keys(latest?.deliveredProducts?.[0]||{}),amountType:typeof latest?.total_price,currency:latest?.currency||null}));
 }
}finally{await client.close()}
