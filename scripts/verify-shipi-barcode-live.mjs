import 'dotenv/config';
import {MongoClient} from 'mongodb';
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let apiKey,head,cards;
try{await client.connect();apiKey=(await client.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}})).apiKey;
 head=await client.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1}});
 cards=await client.db('shipi').collection('products').find({sku:{$regex:'^\\d{12,13}$'},stockStatus:'instock',hidden:{$ne:true}},{projection:{id:1,sku:1,name:1}}).limit(6).toArray();}finally{await client.close();}
console.log('head revision',head.revision,'samples',cards.length);
const headers={'Content-Type':'application/json','X-API-Key':apiKey,'X-Semantix-Preview':'dashboard'};
let miss=0;
for(const c of cards)for(const n of [13,6,4]){const q=c.sku.slice(-n);const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query:q,modern:true,limit:12}),signal:AbortSignal.timeout(120000)});
 const t=await r.text();let b;try{b=JSON.parse(t)}catch{console.log(q,r.status,'non-json',t.slice(0,80));miss++;continue}
 const ms=b.products||b.matches||[],pos=ms.findIndex(p=>String(p.id)===String(c.id));if(pos<0)miss++;
 console.log(q,r.status,r.headers.get('x-semantix-tenant'),'returned',ms.length,pos<0?'MISS':'HIT@'+pos);}
console.log('misses',miss);
