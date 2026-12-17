import {MongoClient} from 'mongodb';import {readFile} from 'node:fs/promises';
const E='/Users/galpaz/Desktop/dashboard-server/tenants/garmin-semantix/';
const {mergeLive,loadEdition}=await import(E+'search.mjs'),{createDraftRuntime}=await import(E+'engine/runtime.mjs'),{createHookRunner}=await import(E+'engine/core/tenant-hooks.mjs'),{createSearchService}=await import(E+'engine/core/semantic.mjs'),{generate}=await import(E+'engine/core/gemini.mjs'),{buildSearchIndex,createIndexRetriever}=await import(E+'engine/core/search-index.mjs'),{applyRanking}=await import(E+'engine/core/ranking.mjs'),{hash}=await import(E+'engine/core/hash.mjs');
const c=new MongoClient(process.env.MONGODB_URI);await c.connect();const db=c.db('garmin');
const head=await db.collection('semantix_module').findOne({_id:'garmin-semantix:head'});const ed=await loadEdition(db.collection('semantix_module'),head);
const rows=await db.collection('products').find({}).toArray();
let profile=ed.profile;
const over=process.env.RERANK&&await readFile(process.env.RERANK,'utf8');
if(over)profile={...profile,hooks:{...profile.hooks,rerank:{...profile.hooks.rerank,code:over}}};
const cards=mergeLive(ed.snapshot.productCards,rows,profile,'garmin-semantix');
const rt=createDraftRuntime({id:'garmin-semantix',url:'https://www.garmin.co.il/',platform:'woocommerce',productCards:cards,productCardsProfileHash:hash(profile),catalog:{products:[]},storeContext:ed.snapshot.storeContext},{number:ed.revision,profile});
const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:'garmin'});
const t0=Date.now();
for(const q of process.argv.slice(2)){const r=await rt.search({query:q,limit:8});console.log('\n#',q,'total',r.total,r.metadata?.phase||'');for(const p of r.matches.slice(0,8))console.log('  ',p.stockStatus,p.price,(p.title||'').slice(0,80))}
await c.close();process.exit(0);
