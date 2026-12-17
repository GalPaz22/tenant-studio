import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {withShipiSearchRules} from './shipi-search-rules.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const profile=withShipiSearchRules(base.profile);validateHooks(profile.hooks,profile.hookData);
const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
const products=await hooks.transformProducts(p.productCards.map(c=>({...c})));assert.equal(products.length,p.productCards.length);
const index=buildSearchIndex(products,'shipi-tab'),get=createIndexRetriever(products,{...profile},index);
for(const q of ['טאב S10 אולטרה','Galaxy Tab S10 Ultra']){const r=get(await hooks.rewriteQuery(q));console.log(q,r.matches.length);assert.ok(r.matches.length>=5);}
hooks.close();
if(!process.argv.includes('--apply')){console.log('dry run ok');process.exit(0);}
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'shipi',{client:c});console.log('head',head.digest,head.revision);
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-tab-ultra-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'חיפוש טאבלט סמסונג: "טאב S10 אולטרה" מזוהה כדגם טאב כולל וריאנט אולטרה',changes:['hooks']});
 p.productCards=products;p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
 p.events??=[];p.events.push({at,text:'תיקון זיהוי טאבלטים סמסונג (טאב S10 אולטרה)'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'shipi',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
