import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readPage} from '../manovino-stock-refresh/stock-refresh.mjs';
const url='https://www.manovino.co.il/shop/wines/germany/?ItemID=63588';
const r=await readPage(url);console.log(r);
if(r.kind!=='product'||r.id!=='63588')process.exit(1);
const c=await new MongoClient(process.env.MONGODB_URI).connect();const now=new Date();const s=r.inStock?'instock':'outofstock';
console.log(await c.db('manoVino').collection('products').updateOne({id:63588},{$set:{url,price:r.price,stockStatus:s,stock_status:s,lastSeenAt:now,updatedAt:now}}));
await c.close();
