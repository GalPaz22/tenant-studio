import { MongoClient } from 'mongodb';import {readFile,appendFile,writeFile} from 'node:fs/promises';
const dir=new URL('./',import.meta.url),list=JSON.parse(await readFile(new URL('distinct.json',dir)));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const key=(await c.db('users').collection('users').findOne({username:'rikushet'},{projection:{apiKey:1}})).apiKey;await c.close();
const out=new URL('replay.jsonl',dir);await writeFile(out,'');let i=0;
async function one(){while(i<list.length){const {q,n}=list[i++];const t=Date.now();let row={q,n};
 try{const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'content-type':'application/json','x-api-key':key,'x-semantix-preview':'dashboard'},body:JSON.stringify({query:q,modern:true,limit:24}),signal:AbortSignal.timeout(45000)});
  const b=await r.json(),ps=b.products||b.matches||[],m=b.metadata||{};
  row={...row,http:r.status,rev:r.headers.get('x-semantix-tenant'),status:b.status,total:ps.length,phase:m.phase,cand:m.candidateCount,verified:m.verifiedCount,closest:m.closestFallback,reason:m.failureReason,llm:m.llmUsed,top:ps.slice(0,4).map(p=>(p.title||p.name||'').slice(0,40)),ms:Date.now()-t};}
 catch(e){row.err=e.message}
 await appendFile(out,JSON.stringify(row)+'\n');}}
await Promise.all([one(),one(),one()]);console.log('done',i);
