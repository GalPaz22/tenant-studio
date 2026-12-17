import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {withShipiSearchRules} from './shipi-search-rules.mjs';
import {withNewestFirst} from './apply-shipi-newest-first.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
// Shipi 30.11: model numbers glued to a Hebrew prefix ("כיסוי ל18", "כיסוי ל26") and bare Galaxy numbers
// are read as models, so they are answered lexically instead of by the slow model path.
const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const profile=withNewestFirst(withShipiSearchRules(base.profile),base.profile.hookData.newest);validateHooks(profile.hooks,profile.hookData);
const tail=c=>c.slice(c.indexOf('const shipi=shipiPolicy(ctx);'));assert.equal(tail(profile.hooks.rerank.code),tail(base.profile.hooks.rerank.code),'rerank body changed');
const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
const products=await hooks.transformProducts(p.productCards.map(c=>({...c})));assert.equal(products.length,p.productCards.length);
const index=buildSearchIndex(products,'shipi-bare'),get=createIndexRetriever(products,{...profile},index);
const byId=new Map(products.map(x=>[String(x.id),x]));
for(const [q,model] of [['כיסוי ל18','iphone18'],['כיסוי ל26','galaxys26'],['מגן מסך ל17','iphone17'],['כיסוי 26','galaxys26'],['כיסוי ל26 אולטרה','galaxys26ultra']]){
 const rq=await hooks.rewriteQuery(q),ids=await hooks.rerank(get(rq).matches,rq);
 console.log(q,'|',rq,'|',ids.length);assert.ok(ids.length>=10,q);
 for(const x of ids.slice(0,8))assert.ok(x.specifications.shipiSearch.models.some(m=>m.startsWith(model)),q+' / '+x.title);
}
hooks.close();
if(!process.argv.includes('--apply')){console.log('dry run ok');process.exit(0);}
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'shipi',{client:c});console.log('head',head.digest,head.revision);
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-bare-models-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'מספר דגם צמוד לאות יחס ("כיסוי ל18", "כיסוי ל26") ומספר גלקסי חשוף מזוהים כדגם',changes:['hooks']});
 p.productCards=products;p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
 p.events??=[];p.events.push({at,text:'זיהוי דגם במספר צמוד (ל18, ל26)'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'shipi',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
