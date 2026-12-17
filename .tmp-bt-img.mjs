import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const col=c.db('woo-beautics-shop-co-il').collection('products');
for(const id of ['woo_product_195585','woo_product_195587','woo_product_196464']){const d=await col.findOne({id},{projection:{name:1,image:1,images:1,'raw.images':1,'raw.permalink':1,'raw.status':1,'raw.catalog_visibility':1,'raw.purchasable':1,'raw.price':1,'raw.stock_status':1,url:1,lastSeenAt:1,updatedAt:1}});console.log(JSON.stringify(d).slice(0,700));}
await c.close();
const p=JSON.parse(await (await import('node:fs/promises')).readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));
for(const id of ['woo_product_195585','woo_product_196464']){const x=p.productCards.find(y=>y.id===id);console.log(id,x?.image,x?.url,x?.stockStatus,x?.price);}
