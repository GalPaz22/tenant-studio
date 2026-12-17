import 'dotenv/config';import {MongoClient} from 'mongodb';import {readFile,writeFile} from 'node:fs/promises';
const R=JSON.parse(await readFile('analysis.json','utf8'));
const z=(x1,n1,x2,n2)=>{const p=(x1+x2)/(n1+n2);return (x2/n2-x1/n1)/Math.sqrt(p*(1-p)*(1/n1+1/n2));};
const N=R.native,S=R.semantix;
const zs={perSearchPurchase:z(Math.round(N.purchaseRate*N.searches),N.searches,Math.round(S.purchaseRate*S.searches),S.searches),searcherBuy:z(N.buyers,N.searchers,S.buyers,S.searchers),searchCart:z(Math.round(N.cartRate*N.searches),N.searches,Math.round(S.cartRate*S.searches),S.searches)};
console.log(zs);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const db=c.db('shipi');
const qs=await db.collection('queries').find({searchEngine:/^shipi@/,timestamp:{$gte:new Date(S.from),$lt:new Date(S.to)}},{projection:{elapsedMs:1,searchMode:1,searchPhase:1,llmUsed:1,cached:1}}).toArray();
await c.close();
const el=qs.map(q=>q.elapsedMs).filter(Number.isFinite).sort((a,b)=>a-b);const pct=p=>el[Math.floor(el.length*p)];
const cnt=f=>{const m={};for(const q of qs){const k=f(q)??'?';m[k]=(m[k]||0)+1;}return m;};
const weeks={};for(const o of S.purchased){const d=new Date(o.t);const wk=new Date(Date.UTC(2026,10,16)+Math.floor((d-Date.UTC(2026,10,16))/(7*864e5))*7*864e5).toISOString().slice(0,10);weeks[wk]??={orders:0,rev:0};weeks[wk].orders++;weeks[wk].rev+=o.total;}
const ex={zs,latency:{n:el.length,p50:pct(.5),p90:pct(.9)},phases:cnt(q=>q.searchPhase),llm:cnt(q=>q.llmUsed),weeks};
console.log(JSON.stringify(ex,null,1));await writeFile('extra.json',JSON.stringify(ex,null,1));
