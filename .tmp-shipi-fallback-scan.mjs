import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const user=await c.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});
const date={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
const rows=await c.db('shipi').collection('queries').aggregate([{$match:{$expr:{$gte:[date,new Date(Date.now()-14*864e5)]}}},{$project:{q:{$trim:{input:{$toLower:{$ifNull:['$query','']}}}}}},{$match:{q:{$ne:''}}},{$group:{_id:'$q',n:{$sum:1}}},{$sort:{n:-1}},{$limit:500}],{maxTimeMS:120000}).toArray();
await c.close();
const out=[];let i=0;
async function w(){for(;;){const k=i++;if(k>=rows.length)return;const q=rows[k]._id;
 try{const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':user.apiKey,'X-Semantix-Preview':'dashboard'},body:JSON.stringify({query:q,modern:true,limit:12}),signal:AbortSignal.timeout(60000)});const b=await r.json();const m=b.products||[];
 out[k]={q,n:rows[k].n,total:b.pagination?.totalAvailable??m.length,phase:b.metadata?.phase,fallback:!!b.metadata?.closestFallback,ranked:!!b.metadata?.rankedByModel,always:!!b.metadata?.alwaysResults,top:m.slice(0,4).map(p=>p.name)};}catch(e){out[k]={q,error:e.message};}}}
await Promise.all([w(),w(),w(),w()]);
await writeFile(process.argv[2],JSON.stringify(out,null,1));
const fb=out.filter(o=>o.fallback);console.log('queries',out.length,'searches',out.reduce((s,o)=>s+o.n,0),'fallback',fb.length,'searches',fb.reduce((s,o)=>s+o.n,0),'zero',out.filter(o=>o.total===0).length,'errors',out.filter(o=>o.error).length);
