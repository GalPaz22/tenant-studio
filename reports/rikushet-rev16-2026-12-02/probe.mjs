import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile} from 'node:fs/promises';
import {createDraftRuntime} from '../rikushet-alternatives-2026-11-18/module/engine/runtime.mjs';
import {loadEdition,mergeLive,manifest} from '../rikushet-alternatives-2026-11-18/module/search.mjs';
import {hash} from '../../core/hash.mjs';
const p=JSON.parse(await readFile('data/5abfb35b-d727-4424-a8b1-ad3dc1940a59.json','utf8')),next=p.revisions.at(-1);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const db=c.db('rikushet'),col=db.collection('semantix_module'),head=await col.findOne({_id:'rikushet:head'}),edition=await loadEdition(col,head);
const rows=await db.collection('products').find({},{projection:{_id:0}}).toArray();await c.close();
const cards=mergeLive(edition.snapshot.productCards,rows,edition.profile,manifest.tenantId);
for(const id of ['10101800008','10101800010','1800000001','01800000001'])console.log(id,JSON.stringify(cards.filter(x=>String(x.id)===id).map(x=>({hidden:x.hidden,stock:x.stockStatus,type:x.productType,tags:x.tags?.slice(0,8),cat:x.categories}))));
const prof=structuredClone(next.profile);prof.hooks.rerank={...prof.hooks.rerank,code:'function rerank(m){return m.map(x=>x.id)}'};
const rt=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(prof)},{number:16,profile:prof});await rt.search.ready?.();
for(const q of ['צימידן','תיק נסיעות | צ׳ימידן']){const r=await rt.search({query:q,limit:24});console.log(q,JSON.stringify(r.metadata,null,0).slice(0,1500));}
process.exit(0);
