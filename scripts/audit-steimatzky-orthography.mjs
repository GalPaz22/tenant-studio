import 'dotenv/config';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {MongoClient} from 'mongodb';
import {normalize,sellable} from '../core/core.mjs';
import {hash} from '../core/hash.mjs';
import {createIndexRetriever as beforeRetriever,buildSearchIndex as beforeIndex} from '../../dashboard-server/tenants/steimatzky/engine/core/search-index.mjs';
import {createIndexRetriever,buildSearchIndex} from '../tmp/steimatzky-hebrew-spelling-deploy/tenants/steimatzky/engine/core/search-index.mjs';
import {createDraftRuntime} from '../tmp/steimatzky-hebrew-spelling-deploy/tenants/steimatzky/engine/runtime.mjs';
import {mergeLive,loadEdition} from '../tmp/steimatzky-hebrew-spelling-deploy/tenants/steimatzky/search.mjs';

const out=new URL('../reports/steimatzky-orthography-2026-11-02/',import.meta.url);
await mkdir(out,{recursive:true});
const project=JSON.parse(await readFile(new URL('../data/319319f4-d92b-442c-a3c5-20e27c8e2060.json',import.meta.url),'utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:30000,connectTimeoutMS:30000,socketTimeoutMS:120000,maxPoolSize:2,readPreference:'secondaryPreferred'});
let head,edition,rows,activity;
try{
  await c.connect();const db=c.db('steimatzky');head=await db.collection('semantix_module').findOne({_id:'steimatzky:head'});
  edition=await loadEdition(db.collection('semantix_module'),head);
  console.log(JSON.stringify({stage:'edition',revision:head.revision,products:edition.snapshot.productCards.length}));
  rows=await db.collection('products').find({},{projection:{id:1,name:1,title:1,sku:1,url:1,image:1,price:1,regularPrice:1,currency:1,stockStatus:1,status:1,hidden:1,notInStore:1,catalog_visibility:1,lastSeenAt:1,pageCheck:1,categories:1,category:1,tags:1,siteTags:1,productTypes:1,customAttributes:1},maxTimeMS:60000}).limit(60001).batchSize(1000).toArray();assert.ok(rows.length<60001);
  const covered=new Set(edition.snapshot.productCards.flatMap(p=>[String(p.id),String(p.id).split(':').at(-1)])),missing=rows.filter(r=>!covered.has(String(r.id??r._id)));
  if(missing.length){const extra=await db.collection('products').find({_id:{$in:missing.map(r=>r._id)}},{projection:{description:1,short_description:1,specifications:1},maxTimeMS:30000}).toArray(),byId=new Map(extra.map(r=>[String(r._id),r]));for(const r of missing)Object.assign(r,byId.get(String(r._id)));}
  console.log(JSON.stringify({stage:'live-rows',rows:rows.length}));
  activity=await db.collection('queries').aggregate([{$match:{timestamp:{$gte:new Date('2026-10-03T00:00:00Z')},query:{$type:'string'}}},{$group:{_id:'$query',n:{$sum:1}}},{$sort:{n:-1}},{$limit:200}],{maxTimeMS:30000}).toArray();
}finally{await c.close();}
const profile={...edition.profile,tenantId:project.id},products=mergeLive(edition.snapshot.productCards,rows,profile,project.id);
const before=beforeRetriever(products,profile,beforeIndex(products,'before')),after=createIndexRetriever(products,profile,buildSearchIndex(products,'after'));
console.log(JSON.stringify({stage:'indexes-ready',products:products.length,activity:activity.length}));
const brief=p=>({id:p.id,title:p.title,hidden:p.hidden,stockStatus:p.stockStatus});
const report={at:new Date().toISOString(),revision:head.revision,digest:head.digest,rows:rows.length,products:products.length,comparisons:[],variants:[],approved:[],full:[],autocomplete:[]};
const probes=['אישה בורחת מבשורה','אשה בורחת מבשורה','אישה בורחת','אשה בורחת','אישה בורחת מיבשורה','לגו','lego','קטאן','harry potter','the hunger games','תקליט','תקליטים','manga','מנגה','קומיקס','ספר מנגן','אוזניות','east of eden'];
for(const query of new Set([...activity.map(q=>q._id),...probes,...(project.learning?.examples||[]).filter(e=>e.status==='confirmed').map(e=>e.query)])){
  const b=before(query),start=Date.now(),a=after(query),afterIds=new Set(a.matches.map(p=>p.id));
  report.comparisons.push({query,before:b.total,after:a.total,ms:Date.now()-start,spelling:a.plan.spelling,beforeTop:b.matches.slice(0,5).map(brief),afterTop:a.matches.slice(0,5).map(brief),lostAll:b.total>0&&!a.total,lostTop:b.matches.slice(0,12).filter(p=>!afterIds.has(p.id)).map(brief)});
}
for(const e of project.learning?.examples||[]){if(e.status!=='confirmed')continue;const b=before(e.query),a=after(e.query),beforeIds=new Set(b.matches.map(p=>p.id)),afterIds=new Set(a.matches.map(p=>p.id));report.approved.push({query:e.query,missing:(e.includeIds||[]).filter(id=>beforeIds.has(id)&&!afterIds.has(id)),leaks:(e.excludeIds||[]).filter(id=>!beforeIds.has(id)&&afterIds.has(id))});}
const substitutions=[[/אשה/g,'אישה'],[/אישה/g,'אשה'],[/אמא/g,'אימא'],[/אימא/g,'אמא'],[/תכנית/g,'תוכנית'],[/תוכנית/g,'תכנית'],[/צהרים/g,'צהריים'],[/צהריים/g,'צהרים'],[/דויד/g,'דוד'],[/דוד/g,'דויד'],[/איילת/g,'אילת'],[/אילת/g,'איילת']];
for(const p of products.filter(p=>sellable(p,profile))){
  const title=normalize(String(p.title).split(' / ')[0]);if(title.split(' ').length<2)continue;
  for(const [pattern,replacement] of substitutions){const query=title.replace(pattern,replacement);if(query===title||query.length>180)continue;const b=before(query),a=after(query);report.variants.push({id:p.id,title:p.title,query,beforeFound:b.matches.some(x=>x.id===p.id),afterFound:a.matches.some(x=>x.id===p.id),spelling:a.plan.spelling,top:a.matches.slice(0,3).map(brief)});break;}
  if(report.variants.length>=120)break;
}
const rt=createDraftRuntime({id:project.id,url:project.url,platform:project.platform,productCards:products,productCardsProfileHash:hash(edition.profile),catalog:{products:[]},storeContext:edition.snapshot.storeContext},{number:edition.revision,profile:edition.profile});
for(const query of probes.slice(0,5)){
  const start=Date.now(),r=await rt.search({query,limit:12}),suggest=await rt.suggest(query,{limit:8});
  report.full.push({query,total:r.total,metadata:r.metadata,ms:Date.now()-start,top:r.matches.map(brief)});
  report.autocomplete.push({query,total:suggest.total,top:suggest.matches.map(brief)});
  assert.equal(r.matches[0]?.id,'online:iw:IL:010500295');assert.equal(suggest.matches[0]?.id,'online:iw:IL:010500295');
  if(query.startsWith('אישה'))assert.equal(r.metadata.llmUsed,false);
}
report.summary={queries:report.comparisons.length,lostAll:report.comparisons.filter(q=>q.lostAll).map(q=>q.query),changed:report.comparisons.filter(q=>JSON.stringify(q.beforeTop)!==JSON.stringify(q.afterTop)).map(q=>({query:q.query,before:q.before,after:q.after})),approved:report.approved.length,approvedRegressions:report.approved.filter(e=>e.missing.length||e.leaks.length),variants:report.variants.length,variantsBefore:report.variants.filter(e=>e.beforeFound).length,variantsAfter:report.variants.filter(e=>e.afterFound).length,variantRegressions:report.variants.filter(e=>e.beforeFound&&!e.afterFound),full:report.full.length,autocomplete:report.autocomplete.length};
await writeFile(new URL('catalog-verification.json',out),JSON.stringify(report,null,2));console.log(JSON.stringify(report.summary,null,2));
assert.equal(report.summary.lostAll.length,0);assert.equal(report.summary.approvedRegressions.length,0);assert.equal(report.summary.variantRegressions.length,0);
