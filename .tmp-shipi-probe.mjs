import 'dotenv/config';
import {MongoClient} from 'mongodb';
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
await client.connect();
const user=await client.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});
const head=await client.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1,digest:1,publishedAt:1,updatedAt:1}});
console.log('head',JSON.stringify(head));
const cols=await client.db('shipi').listCollections().toArray();console.log(cols.map(c=>c.name).join(' '));
await client.close();
const headers={'Content-Type':'application/json','X-API-Key':user.apiKey};
for(const query of process.argv.slice(2)){
 const start=Date.now();const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query,modern:true,limit:12}),signal:AbortSignal.timeout(120000)});
 const body=await r.json();const m=body.products||body.matches||[];
 console.log(JSON.stringify({query,status:r.status,tenant:r.headers.get('x-semantix-tenant'),ms:Date.now()-start,total:body.total??body.pagination?.totalAvailable,phase:body.metadata?.phase,llm:body.metadata?.llmUsed,top:m.slice(0,8).map(p=>p.title||p.name)}));
}
