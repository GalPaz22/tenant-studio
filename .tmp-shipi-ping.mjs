import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const u=await c.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});await c.close();
for(let i=0;i<40;i++){const t=Date.now();let s,ten;try{const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':u.apiKey,'X-Semantix-Preview':'dashboard'},body:JSON.stringify({query:'אייר טאג',modern:true,limit:3}),signal:AbortSignal.timeout(30000)});s=r.status;ten=r.headers.get('x-semantix-tenant');}catch(e){s=e.message}
console.log(new Date().toISOString().slice(11,19),s,ten,Date.now()-t+'ms');if(s===200&&ten==='shipi@33')break;await new Promise(r=>setTimeout(r,10000));}
