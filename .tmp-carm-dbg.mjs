import 'dotenv/config';import {MongoClient} from 'mongodb';import fs from 'node:fs';import {normalize} from './core/core.mjs';
const D=process.env.DS;const {loadEdition}=await import(D+'/tenants/carmella/search.mjs');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const store=c.db('carmella').collection('semantix_module');
const head=await store.findOne({_id:'carmella:head'});const e=await loadEdition(store,head);const s=e.snapshot;
const src=fs.readFileSync('scripts/carmella-r25/policy.js','utf8');const carmellaPolicy=new Function(src+'\nreturn carmellaPolicy;')();
const pol=carmellaPolicy({data:e.profile.hookData,normalize});
const ids=process.argv[2].split(',');const qs=process.argv.slice(3);
for(const q of qs){const r=pol.request(q);console.log('Q',q,'rewrite=',pol.rewrite(q),JSON.stringify({natural:r.natural,kind:r.kind,req:r.required}));}
for(const id of ids){const card=s.productCards.find(p=>String(p.id)===id);if(!card){console.log(id,'NO CARD');continue;}const t=pol.transform(card);console.log(id,card.title,'|',JSON.stringify(card.categories),'| kind',t.specifications.carmellaSearch.kind,'| primary',t.specifications.carmellaSearch.primary);for(const q of qs)console.log('  accept',q,pol.accept(t,pol.request(q)));}
await c.close();
