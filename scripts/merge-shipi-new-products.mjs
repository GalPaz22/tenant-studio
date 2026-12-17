// Shipi: add cards for products that the site scan found and the catalog lacks, keyed to their live Mongo ids.
// Dry run by default; --apply backs up, saves and publishes.
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {createCrawlDb} from '../core/crawl-store.mjs';
import {mergeCrawl} from '../core/site-crawler.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {createHookRunner} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),profile=p.revisions.at(-1).profile;
const crawl=createCrawlDb(),state=await crawl.store.read(id);await crawl.close();
assert.ok(Object.keys(state.products).length>16000,'crawl state incomplete');
const clone=structuredClone(p),before=new Set(p.productCards.map(c=>String(c.id)));
const counts=mergeCrawl(clone,state,p.scraper?.status==='active'?p.scraper.spec:null);console.log(counts);
const fresh=clone.productCards.filter(c=>!before.has(String(c.id))),freshRaw=clone.catalog.products.filter(r=>String(r.source)==='site-crawl'&&!p.catalog.products.some(o=>String(o.id)===String(r.id)));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();
 const rows=await c.db('shipi').collection('products').find({notInStore:{$ne:true}},{projection:{id:1,url:1}}).toArray();
 const norm=u=>String(u||'').replace(/\/$/,'').toLowerCase(),byUrl=new Map(rows.map(r=>[norm(r.url),String(r.id)]));
 const liveIds=new Set(rows.map(r=>String(r.id)));
 const map=new Map(),keep=[];
 for(const x of fresh){const live=byUrl.get(norm(x.url));if(!live||before.has(live)){console.log('skip (no live row / already carded):',x.title.slice(0,60));continue;}map.set(x.id,live);x.id=live;keep.push(x);}
 for(const r of freshRaw)if(map.has(r.id))r.id=map.get(r.id);
 console.log('new cards',keep.length,'of',fresh.length);
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const cards=await hooks.transformProducts(keep);
 const all=[...p.productCards,...cards],index=buildSearchIndex(all,'shipi-new-'+Date.now()),get=createIndexRetriever(all,{...profile,tenantId:id},index);
 for(const q of ['כיסוי a37','כיסוי לגלקסי A37']){const rq=await hooks.rewriteQuery(q),r=get(rq),ids=(await hooks.rerank(r.matches,rq)).map(m=>String(m.id));console.log(q,ids.length,'new among them',ids.filter(i=>cards.some(k=>k.id===i)).length);}
 hooks.close();
 if(!process.argv.includes('--apply')){console.log(cards.map(k=>k.id+' '+k.title.slice(0,50)).join('\n'));console.log('dry run ok');process.exit(0);}
 const head=await readPublished(p,'shipi',{client:c});console.log('head',head.digest,head.revision);
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 await copyFile(file,resolve(root,'data/backups',id+'.before-new-products-'+Date.now()+'.json'));
 const at=new Date().toISOString();
 p.productCards=all;p.catalog.products.push(...freshRaw.filter(r=>keep.some(k=>k.id===r.id)));p.searchIndex=index;delete p.vectorIndex;p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
 p.events??=[];p.events.push({at,text:`נוספו ${cards.length} מוצרים חדשים מהסריקה`});
 await createStore(resolve(root,'data')).save(p);
 console.log(JSON.stringify(await publishModule(p,'shipi',{client:c})));
}finally{await c.close();}
