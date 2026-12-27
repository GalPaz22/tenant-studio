// Carmella: bring the local project up to the store's Mongo rows (live fields + cards for new products, transformed by
// the live revision's hooks so they carry carmellaSearch tags like the rest), then publish the same revision.
//   node scripts/carmella-new-products.mjs          dry run: counts + test searches for the new products
//   node scripts/carmella-new-products.mjs --save   backup and save locally only (then carmella-client-report.mjs --apply publishes once)
//   node scripts/carmella-new-products.mjs --apply  backup, save, publish to carmella.semantix_module
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {applyLiveRows,LIVE_PROJECTION} from '../existing-client.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {createHookRunner} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';

const root=resolve(new URL('../',import.meta.url).pathname),id='f9100ae3-1498-4d25-b3fe-68c6ea8a1767',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),profile=p.revisions.at(-1).profile,before=new Set(p.productCards.map(c=>String(c.id)));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();
 const docs=await c.db('carmella').collection('products').find({},{projection:LIVE_PROJECTION,maxTimeMS:60000}).toArray();
 const counts=applyLiveRows(p,docs);console.log(JSON.stringify(counts));
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const fresh=p.productCards.filter(k=>!before.has(String(k.id))),done=await hooks.transformProducts(fresh),byId=new Map(done.map(k=>[String(k.id),k]));
 p.productCards=p.productCards.map(k=>byId.get(String(k.id))||k);
 const index=buildSearchIndex(p.productCards,'carmella-new-'+Date.now()),get=createIndexRetriever(p.productCards,{...profile,tenantId:id},index);
 for(const k of done){const q=k.title.replace(/\(.*?\)|[\d.]+\s*(גרם|גר'|מ"ל|ק"ג|ס"מ)?|מבית.*|סדרת.*|[-–*\/]/g,' ').split(/\s+/).filter(Boolean).slice(0,3).join(' ').replace(/\s+/g,' ').trim(),rq=await hooks.rewriteQuery(q),ids=(await hooks.rerank(get(rq).matches,rq)).map(m=>String(m.id));
  console.log(k.id,k.hidden?'hidden':'visible',!!k.specifications?.carmellaSearch,JSON.stringify(q),'rank',ids.indexOf(String(k.id)));}
 hooks.close();
 if(!process.argv.includes('--apply')&&!process.argv.includes('--save')){console.log('dry run ok, new cards',done.length);process.exit(0);}
 const head=await readPublished(p,'carmella',{client:c});console.log('head',head.revision,head.digest);assert.equal(head.revision,p.revisions.at(-1).number,'live revision differs from local');
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-new-products-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString();p.searchIndex=index;p.updatedAt=at;p.events??=[];p.events.push({text:`נוספו ${done.length} מוצרים חדשים מהחנות`,at});p.events=p.events.slice(-100);
 await createStore(resolve(root,'data')).save(p);
 if(!process.argv.includes('--apply')){console.log(JSON.stringify({backup,saved:true}));process.exit(0);}
 const pub=await publishModule(p,'carmella',{client:c});console.log(JSON.stringify({backup,revision:pub.revision,digest:pub.digest,previous:pub.previous,products:pub.products}));
}finally{await c.close();}
process.exit(0);
