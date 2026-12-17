import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const db=c.db('woo-beautics-shop-co-il');
const s='vis-1796632090965-rxgrtprc4';
for(const n of ['tracking_events','product_clicks','cart','queries','experiment_exposures']){const d=await db.collection(n).find({$or:[{session_id:s},{sessionId:s}]}).sort({_id:-1}).limit(3).toArray();for(const x of d)console.log('\n==',n,JSON.stringify(x).slice(0,600));}
const recent=await db.collection('tracking_events').find({}).sort({timestamp:-1}).limit(3).toArray();for(const x of recent)console.log('\n## recent',JSON.stringify(x).slice(0,500));
const carts=await db.collection('cart').find({}).sort({_id:-1}).limit(2).toArray();for(const x of carts)console.log('\n## cart',JSON.stringify(x).slice(0,500));
await c.close();
