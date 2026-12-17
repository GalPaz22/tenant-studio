import 'dotenv/config';
import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const q=c.db('shipi').collection('queries');
const rows=await q.find({timestamp:{$gte:new Date(Date.now()-3*864e5)},llmUsed:true}).sort({_id:-1}).toArray();
console.log('llm searches',rows.length,'keys',Object.keys(rows[0]).join(','));
const g={};for(const r of rows){const k=r.searchPhase+'|calls'+r.llmCalls+'|'+(r.failureReason||'ok');(g[k]??=[]).push(r.elapsedMs);}
for(const[k,v]of Object.entries(g).sort((a,b)=>b[1].length-a[1].length)){v.sort((a,b)=>a-b);console.log(k.padEnd(60),v.length,'p50',v[v.length>>1],'p90',v[Math.floor(v.length*.9)]);}
const m={};for(const r of rows)for(const x of r.models||[])m[x]=(m[x]||0)+1;console.log('models',JSON.stringify(m));
console.log(JSON.stringify(rows.find(r=>r.llmCalls>=3),null,0).slice(0,2500));
await c.close();
