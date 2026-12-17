import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const db=c.db('carmella');
const pats=process.argv.slice(2);
for(const p of pats){const rows=await db.collection('products').find({$or:[{name:{$regex:p}},{title:{$regex:p}}]},{projection:{id:1,name:1,title:1,hidden:1,stockStatus:1,stock_status:1,catalog_visibility:1,boost:1}}).limit(8).toArray();
 console.log('## '+p,rows.length);for(const r of rows){const t=(await db.collection('products').findOne({_id:r._id},{projection:{meta_data:1}}))?.meta_data?.find?.(m=>m.key==='title_txt')?.value;console.log(r.id,JSON.stringify(r.name||r.title).slice(0,60),'| site:',String(t||'').slice(0,50),'| hidden',r.hidden,r.stockStatus||r.stock_status,r.catalog_visibility,r.boost||'');}}
await c.close();
