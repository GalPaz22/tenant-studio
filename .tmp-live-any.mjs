import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
const [,,inFile,outFile,limitArg]=process.argv;
const qs=JSON.parse(await readFile(inFile,'utf8')).slice(0,+limitArg||600);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const user=await c.db('users').collection('users').findOne({dbName:process.env.DBN,apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});await c.close();
const headers={'Content-Type':'application/json','X-API-Key':user.apiKey,'X-Semantix-Preview':'dashboard'};
const res=[];let i=0;
async function w(){for(;;){const k=i++;if(k>=qs.length)return;const q=qs[k];const t=Date.now();
 try{const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query:q.query,modern:true,limit:12}),signal:AbortSignal.timeout(90000)});const b=await r.json();const m=b.products||b.matches||[];
 res[k]={...q,status:r.status,tenant:r.headers.get('x-semantix-tenant'),total:b.total??b.pagination?.totalAvailable??m.length,ms:Date.now()-t,phase:b.metadata?.phase,top:m.slice(0,8).map(p=>p.title||p.name)};}
 catch(e){res[k]={...q,error:e.message,ms:Date.now()-t};}
 if(k%50===0)console.log(k,q.query,res[k].total,res[k].ms);}}
await Promise.all([w(),w(),w(),w()]);
await writeFile(outFile,JSON.stringify(res,null,1));console.log('done',res.filter(r=>r.error).length,'errors');
