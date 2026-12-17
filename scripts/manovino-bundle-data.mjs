import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
const dir='reports/manovino-missed-bundles-2026-11-21';
const from=new Date('2026-11-07T22:00:00.000Z'),to=new Date();
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
try{
 await c.connect();const db=c.db('manoVino');
 const [events,products,cartCounts]=await Promise.all([
  db.collection('checkout_events').find({},{projection:{event_type:1,session_id:1,sessionId:1,order_id:1,timestamp:1,created_at:1,total_price:1,order_total:1,total:1,cart_value:1,currency:1,products:1,cart_items:1,completion_source:1,order_submitted:1},maxTimeMS:30000}).toArray(),
  db.collection('products').find({},{projection:{id:1,name:1,Name:1,url:1,price:1,Price:1,stockStatus:1,Offers:1,specialSales:1,ExtraCategories:1,updatedAt:1},maxTimeMS:30000}).toArray(),
  db.collection('cart').aggregate([{$match:{$expr:{$and:[{$gte:[{$convert:{input:'$timestamp',to:'date',onError:null,onNull:null}},from]},{$lt:[{$convert:{input:'$timestamp',to:'date',onError:null,onNull:null}},to]}]}}},{$group:{_id:'$event_type',events:{$sum:1},first:{$min:'$timestamp'},last:{$max:'$timestamp'}}}],{maxTimeMS:30000}).toArray()
 ]);
 const anonymous=events.map(({session_id,sessionId,_id,...r})=>({...r,sessionHash:createHash('sha256').update('manovino-bundle-audit|'+String(session_id||sessionId||'')).digest('hex').slice(0,20)}));
 const data={snapshotAt:to.toISOString(),window:{from:from.toISOString(),to:to.toISOString(),label:'2026-11-08 00:00 Asia/Jerusalem through snapshot'},events:anonymous,products,cartCounts};
 await mkdir(dir,{recursive:true});await writeFile(dir+'/source-data.json',JSON.stringify(data,null,2));
 console.log(JSON.stringify({snapshotAt:data.snapshotAt,window:data.window,checkoutEvents:events.length,products:products.length,cartCounts,offerExamples:products.filter(p=>p.Offers).slice(0,2).map(p=>({id:p.id,Offers:p.Offers,specialSales:p.specialSales,updatedAt:p.updatedAt}))},null,2).slice(0,5500));
}finally{await c.close();}
