import 'dotenv/config';
import {MongoClient} from 'mongodb';
const c=await new MongoClient(process.env.MONGODB_URI).connect();
const r=await c.db('manoVino').collection('products').findOne({id:141458});
for(const [k,v] of Object.entries(r)){if(['embedding'].includes(k)){console.log(k,v.length);continue;}console.log(k,JSON.stringify(v)?.slice(0,160));}
await c.close();
