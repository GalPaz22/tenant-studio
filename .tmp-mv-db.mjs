import 'dotenv/config';
import {MongoClient} from 'mongodb';
const c=await new MongoClient(process.env.MONGODB_URI||process.env.MONGO_URI).connect();
const col=c.db('manoVino').collection('products');
console.log('total',await col.countDocuments(),'shown',await col.countDocuments({hidden:{$ne:true},notInStore:{$ne:true}}));
const ids=(await col.find({},{projection:{id:1}}).toArray()).map(r=>Number(r.id)).sort((a,b)=>b-a);console.log('max ids',ids.slice(0,10));
console.log(await col.find({}).sort({_id:-1}).limit(3).project({id:1,name:1,url:1,createdAt:1,updatedAt:1,embedding:{$size:{$ifNull:['$embedding',[]]}}}).toArray());
const one=await col.findOne({hidden:{$ne:true},embedding:{$exists:true}});console.log(Object.keys(one).join(','));
await c.close();
