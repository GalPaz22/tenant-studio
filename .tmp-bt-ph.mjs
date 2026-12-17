import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const col=c.db('woo-beautics-shop-co-il').collection('products');
const rows=await col.find({image:/woocommerce-placeholder/i},{projection:{id:1,name:1,image:1,images:1,stockStatus:1,hidden:1}}).toArray();
const withReal=rows.filter(r=>(r.images||[]).some(u=>!/woocommerce-placeholder/i.test(typeof u==='string'?u:u?.src)));
console.log('placeholder main',rows.length,'with real gallery image',withReal.length,'instock',rows.filter(r=>r.stockStatus==='instock').length);
console.log(withReal.slice(0,5).map(r=>r.name));
await c.close();
