import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const db=c.db('woo-beautics-shop-co-il');const cols=(await db.listCollections().toArray()).map(x=>x.name);console.log(cols.join(' '));
for(const n of cols.filter(n=>/event|track|search_log|queries|click/i.test(n))){const d=await db.collection(n).find({}).sort({_id:-1}).limit(1).toArray();console.log('\n==',n,JSON.stringify(d[0]).slice(0,900));}
await c.close();
