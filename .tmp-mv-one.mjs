import 'dotenv/config';
import {MongoClient} from 'mongodb';
const c=await new MongoClient(process.env.MONGODB_URI).connect();
console.log(await c.db('manoVino').collection('products').find({id:{$in:[63588,'63588']}}).project({id:1,name:1,url:1,hidden:1,hiddenReason:1,notInStore:1,stockStatus:1,price:1,lastSeenAt:1}).toArray());
await c.close();
