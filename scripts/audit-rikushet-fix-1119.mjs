import 'dotenv/config';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
import {hash} from '../core/hash.mjs';
import {loadEdition,mergeLive,manifest} from '../reports/rikushet-alternatives-2026-11-18/module/search.mjs';
const folder='reports/rikushet-search-fix-2026-11-19',id='5abfb35b-d727-4424-a8b1-ad3dc1940a59';
const p=JSON.parse(await readFile('data/'+id+'.json','utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await c.connect();const db=c.db('rikushet'),col=db.collection('semantix_module'),head=await col.findOne({_id:'rikushet:head'}),edition=await loadEdition(col,head);
 assert.equal(head.revision,p.revisions.at(-1).number,'Local and production revisions differ');assert.equal(hash(edition.profile),hash(p.revisions.at(-1).profile));
 const rows=await db.collection('products').find({},{projection:{_id:0},maxTimeMS:30000}).limit(10001).batchSize(1000).toArray();assert.ok(rows.length<10001);
 const cards=mergeLive(edition.snapshot.productCards,rows,edition.profile,manifest.tenantId);
 const input={at:new Date().toISOString(),head,edition,cards,projectHash:hash(p),projectId:id};
 await writeFile(folder+'/input.json',JSON.stringify(input,null,2));
 const catalog={total:cards.length,thermal:cards.filter(x=>/תרמ|טרמ/.test(x.title)).map(x=>({id:x.id,title:x.title,hidden:x.hidden,stock:x.stockStatus})),missing:cards.filter(x=>/שקיות חימום|שקית חימום|מחממי ידיים|דרגות|צופים/.test(x.title)).map(x=>({id:x.id,title:x.title}))};
 await writeFile(folder+'/catalog.json',JSON.stringify(catalog,null,2));
 console.log(JSON.stringify({revision:head.revision,digest:head.digest,total:cards.length,thermalTitles:[...new Set(catalog.thermal.filter(x=>!x.hidden).map(x=>x.title))],missing:catalog.missing}));
 const u=await c.db('users').collection('users').findOne({username:'rikushet'},{projection:{apiKey:1}}),baseline={at:new Date().toISOString(),revision:head.revision,checks:[]};
 for(const query of ['תרמי','טרמי','חולצה תרמית','מכנס תרמי','בקבוק תרמי','שעון','טבע נאות','שק שינה','שקיות חימום','דרגות']){
  const start=Date.now(),r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'content-type':'application/json','x-api-key':u.apiKey,'x-semantix-preview':'dashboard'},body:JSON.stringify({query,modern:true,limit:24}),signal:AbortSignal.timeout(60000)});
  assert.equal(r.status,200);const body=await r.json(),matches=body.products||body.matches||[];
  const row={query,total:body.total,ms:Date.now()-start,tenant:r.headers.get('x-semantix-tenant'),status:body.status,phase:body.metadata?.phase,metadata:body.metadata,top:matches.slice(0,12).map(x=>({id:x.id,title:x.title||x.name}))};baseline.checks.push(row);console.log(JSON.stringify({query,ms:row.ms,phase:row.phase,top:row.top.slice(0,6)}));await writeFile(folder+'/baseline-live.json',JSON.stringify(baseline,null,2));
 }
}finally{await c.close();}
