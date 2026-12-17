import 'dotenv/config';
import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
const from=new Date('2026-11-11T22:00:00Z'),to=new Date();
const date={$convert:{input:{$ifNull:['$received_at',{$ifNull:['$created_at','$timestamp']}]},to:'date',onError:null,onNull:null}};
const window={$expr:{$and:[{$gte:[date,from]},{$lt:[date,to]}]}};
try {
 await c.connect(); const db=c.db('rikushet');
 const out={at:to,from};
 const user=await c.db('users').collection('users').findOne({username:'rikushet'},{projection:{_id:0,semantix:1,'credentials.siteConfig.abTests':1}});
 const cfg=user?.credentials?.siteConfig?.abTests?.semantix_takeover;
 out.config={enabled:cfg?.enabled,sticky:cfg?.sticky,updatedAt:cfg?.updatedAt,variants:cfg?.variants,pinnedBrowsers:Object.keys(cfg?.pins||{}).length,module:user?.semantix};
 for(const [collection,extra] of [['queries',{}],['product_clicks',{}],['cart',{}],['tracking_events',{event_type:{$in:['add_to_cart_confirmed','ab_exposure']}}],['checkout_events',{}]]) {
  const match={...window,...extra};
  const [types,fields,coverage]=await Promise.all([
   db.collection(collection).aggregate([{$match:match},{$group:{_id:{type:'$event_type',arm:'$ab_tests.semantix_takeover'},n:{$sum:1}}},{$sort:{n:-1}}],{maxTimeMS:30000}).toArray(),
   db.collection(collection).aggregate([{$match:match},{$project:{keys:{$map:{input:{$objectToArray:'$$ROOT'},as:'x',in:'$$x.k'}}}},{$unwind:'$keys'},{$group:{_id:'$keys',n:{$sum:1}}},{$sort:{n:-1}}],{maxTimeMS:30000}).toArray(),
   db.collection(collection).aggregate([{$match:match},{$group:{_id:null,n:{$sum:1},searchId:{$sum:{$cond:[{$ifNull:['$search_id',false]},1,0]}},visitId:{$sum:{$cond:[{$ifNull:['$visit_id',false]},1,0]}},link:{$sum:{$cond:[{$in:['$search_link',['results_page','typed_results','autocomplete','clicked_result']]},1,0]}},items:{$sum:{$cond:[{$gt:[{$cond:[{$isArray:'$items'},{$size:'$items'},0]},0]},1,0]}},min:{$min:date},max:{$max:date}}}],{maxTimeMS:30000}).toArray()
  ]);
  out[collection]={types,fields,coverage};
 }
 out.orderItems=await db.collection('checkout_events').aggregate([{$match:{...window,event_type:'checkout_completed'}},{$project:{_id:0,arm:'$ab_tests.semantix_takeover',items:{$slice:[{$ifNull:['$items',[]]},5]},currency:1}},{$match:{'items.0':{$exists:true}}},{$limit:5}],{maxTimeMS:30000}).toArray();
 console.log(JSON.stringify(out,null,2));
} finally {await c.close();}
