import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
const A=JSON.parse(await readFile('analysis.json','utf8')).semantix;
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const db=c.db('shipi');
const from=new Date(A.from);
const K=await db.collection('product_clicks').find({source:'inject',timestamp:{$gte:from}},{projection:{session_id:1,product_id:1,search_query:1,timestamp:1}}).toArray();
const Q=await db.collection('queries').find({searchEngine:/^shipi@/,timestamp:{$gte:from}},{projection:{session_id:1,query:1,deliveredIds:1,searchMode:1,searchPhase:1,llmUsed:1,timestamp:1}}).toArray();
await c.close();
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const key=(s,q)=>s+'|'+norm(q);
const qmap=new Map();for(const q of Q){const k=key(q.session_id,q.query);(qmap.get(k)||qmap.set(k,[]).get(k)).push(q);}
const kmap=new Map();for(const k of K){const kk=key(k.session_id,k.search_query);(kmap.get(kk)||kmap.set(kk,[]).get(kk)).push(k);}
let strictOrders=0,strictValue=0;const strictTerms=[];const modes={};
const sessOf=new Map();for(const s of A.searchKeys)sessOf.set(s.q+'#'+s.t,s.s);
// need session per purchased order: re-derive from searchKeys by query text
for(const o of A.purchased){
 const cands=A.searchKeys.filter(s=>s.q===o.q);let hit=null;
 for(const s of cands){const ks=kmap.get(key(s.s,o.q))||[];const qs=qmap.get(key(s.s,o.q))||[];const delivered=new Set(qs.flatMap(q=>q.deliveredIds||[]).map(String));
  const items=o.items.filter(i=>ks.some(k=>String(k.product_id)===i.id)&&delivered.has(i.id));
  if(items.length){hit={items,mode:qs[0]?.searchMode||'?',phase:qs[0]?.searchPhase||'?'};break;}}
 if(hit){strictOrders++;const v=hit.items.reduce((a,i)=>a+i.price*i.qty,0);strictValue+=v;modes[hit.mode]=(modes[hit.mode]||0)+v;strictTerms.push({q:o.q,order:o.order_id,value:v,items:hit.items.map(i=>i.name),mode:hit.mode,phase:hit.phase,total:o.total});}
}
console.log({strictOrders,strictValue,modes,terms:new Set(A.purchased.map(o=>o.q)).size});
await writeFile('strict.json',JSON.stringify({strictOrders,strictValue,modes,strictTerms},null,1));
