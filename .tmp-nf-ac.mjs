import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const u=await c.db('users').collection('users').findOne({dbName:'woo-beautics-shop-co-il',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});await c.close();
for(const q of process.argv.slice(2)){const r=await fetch('https://api.semantix-ai.com/autocomplete?query='+encodeURIComponent(q)+'&prices=1',{headers:{'X-API-Key':u.apiKey}});const b=await r.json();
const list=Array.isArray(b)?b:(b.products||b.suggestions||b.results||[]);console.log(`\n## ${q} ${r.status} ${r.headers.get('x-semantix-tenant')||''} n=${list.length}`);for(const x of list.slice(0,8))console.log('  ',x.suggestion||x.title||x.name||x.text||JSON.stringify(x).slice(0,100));
if(!list.length)console.log(JSON.stringify(b).slice(0,300));}
