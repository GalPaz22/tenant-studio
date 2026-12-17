// Runs the production edition + live rows locally and shows, per query, what the engine finds before and after Rikushet's rerank.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {createDraftRuntime} from '../rikushet-alternatives-2026-11-18/module/engine/runtime.mjs';
import {loadEdition,mergeLive,manifest} from '../rikushet-alternatives-2026-11-18/module/search.mjs';
import {hash} from '../../core/hash.mjs';
import {readFile} from 'node:fs/promises';
const p=JSON.parse(await readFile('data/5abfb35b-d727-4424-a8b1-ad3dc1940a59.json','utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const db=c.db('rikushet'),col=db.collection('semantix_module'),head=await col.findOne({_id:'rikushet:head'}),edition=await loadEdition(col,head);
const rows=await db.collection('products').find({},{projection:{_id:0}}).toArray();await c.close();
const cards=mergeLive(edition.snapshot.productCards,rows,edition.profile,manifest.tenantId);
const run=async profile=>{const rt=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(profile)},{number:head.revision,profile});await rt.search.ready?.();return rt;};
const noRerank=structuredClone(edition.profile);noRerank.hooks.rerank={...noRerank.hooks.rerank,code:'function rerank(matches){return matches.map(m=>m.id);}'};
const a=await run(edition.profile),b=await run(noRerank);
for(const q of process.argv.slice(2)){for(const [name,rt] of [['live',a],['noRerank',b]]){const r=await rt.search({query:q,limit:24});console.log(name,JSON.stringify(q),'phase',r.metadata?.phase,'llm',r.metadata?.llmUsed,'rewritten',r.metadata?.rewrittenQuery??r.metadata?.query,'→',r.matches.slice(0,8).map(m=>m.id+' '+m.title+' '+m.price).join(' ; '));}}
process.exit(0);
