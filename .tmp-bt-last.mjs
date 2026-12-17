import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:12000});await c.connect();
const rows=await c.db('woo-beautics-shop-co-il').collection('queries').find({query:{$in:['primer','led','soft','sun2','שיוף']}}).sort({_id:-1}).limit(5).project({query:1,searchEngine:1,cached:1,searchPhase:1,timestamp:1,deliveredProducts:{$slice:2}}).toArray();
for(const r of rows)console.log(r.timestamp,r.query,r.searchEngine,r.cached,r.searchPhase,r.deliveredProducts);await c.close();
