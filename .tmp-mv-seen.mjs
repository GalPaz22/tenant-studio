import 'dotenv/config';
import {MongoClient} from 'mongodb';
const c=await new MongoClient(process.env.MONGODB_URI).connect();
const col=c.db('manoVino').collection('products');
console.log(await col.aggregate([{$match:{hidden:{$ne:true},notInStore:{$ne:true}}},{$group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$lastSeenAt'}},n:{$sum:1}}},{$sort:{_id:-1}}]).toArray());
await c.close();
