import 'dotenv/config';
import {MongoClient} from 'mongodb';
const qs=process.argv.slice(2);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const user=await c.db('users').collection('users').findOne({dbName:'woo-beautics-shop-co-il',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});
const prods=c.db('woo-beautics-shop-co-il').collection('products');
const hits=await prods.find({$or:[{name:/russian|ראשיין/i}]},{projection:{name:1,stockStatus:1,hidden:1,id:1,status:1,lastSeenAt:1}}).toArray();
console.log(hits);
await c.close();
const headers={'Content-Type':'application/json','X-API-Key':user.apiKey};
for(const q of qs){const t=Date.now();const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query:q,modern:true,limit:12})});const b=await r.json();const m=b.products||b.matches||[];
console.log(q,r.status,r.headers.get('x-semantix-tenant'),Date.now()-t,'ms',b.metadata?.phase,m.length,m.slice(0,10).map(p=>p.id+' '+(p.title||p.name)));}
