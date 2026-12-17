import 'dotenv/config';import {MongoClient} from 'mongodb';import fs from 'node:fs';
const S='/private/tmp/claude-501/s/654802364291/scratchpad/';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const apiKey=(await c.db('users').collection('users').findOne({dbName:'carmella',platform:'woocommerce'},{projection:{apiKey:1}})).apiKey;
const head=await c.db('carmella').collection('semantix_module').findOne({_id:'carmella:head'},{projection:{revision:1,digest:1}});
// purchases intent: products clicked/carted from each search
const from=new Date('2026-12-13T17:45:00Z');const dt={$convert:{input:{$ifNull:['$timestamp','$created_at']},to:'date',onError:null,onNull:null}};
const want={};const norm=s=>String(s||'').trim().replace(/[​-‏]/g,'').replace(/\s+/g,' ');
for(const col of ['product_clicks','cart'])for await(const r of c.db('carmella').collection(col).find({$expr:{$gte:[dt,from]}},{projection:{search_query:1,product_id:1,product_name:1,event_type:1}})){const k=norm(r.search_query);if(!k||!r.product_id)continue;if(r.event_type&&r.event_type!=='add_to_cart')continue;(want[k]??={})[r.product_id]={name:r.product_name,kind:col};}
await c.close();
const list=JSON.parse(fs.readFileSync(S+'carm-queries.json'));console.log('rev',head.revision,'queries',list.length);
const out=[];let i=0;
async function one(g){const t=Date.now();try{const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':apiKey},body:JSON.stringify({query:g.q,modern:true,limit:50}),signal:AbortSignal.timeout(90000)});const b=await r.json();const m=b.products||b.matches||(Array.isArray(b)?b:[]);
 const ids=m.map(p=>String(p.id));const w=want[g.q]||{};const wantIds=Object.keys(w);
 out.push({q:g.q,n:g.n,status:r.status,ms:Date.now()-t,count:m.length,alt:m.filter(p=>p.matchQuality==='alternative').length,closest:!!b.metadata?.closestFallback,llm:!!b.metadata?.llmUsed,fe:b.metadata?.functionErrors?.length||0,top:m.slice(0,8).map(p=>(p.matchQuality==='alternative'?'~':'')+(p.title||p.name)),want:wantIds.map(id=>({id,name:w[id].name,kind:w[id].kind,rank:ids.indexOf(id)}))});}catch(e){out.push({q:g.q,n:g.n,err:e.message});}}
const queue=[...list];await Promise.all(Array.from({length:5},async()=>{while(queue.length){await one(queue.shift());if(++i%100===0){console.log(i);fs.writeFileSync(S+'carm-replay.json',JSON.stringify(out));}}}));
fs.writeFileSync(S+'carm-replay.json',JSON.stringify(out));console.log('done',out.length);
