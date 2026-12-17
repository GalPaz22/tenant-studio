import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {build as buildTiers} from './apply-shipi-tiers.mjs';
import {createHookRunner} from '../core/tenant-hooks.mjs';
import {buildSearchIndex} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
// Shipi 09.12 (all-stores search sweep): "מגן לאייפד 13" (18 shoppers) found nothing: 13" and 12.9" iPads are Pro or Air only,
// so a size without the family now matches both. Everything else is rebuilt from the same sources as rev 33.
const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const profile=buildTiers(base.profile);
const changed=Object.keys(profile.hooks).filter(k=>profile.hooks[k].code!==base.profile.hooks[k].code);
console.log('rev',base.number,'hooks changed:',changed,'hookData same:',hash(profile.hookData)===hash(base.profile.hookData));
const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
const products=await hooks.transformProducts(p.productCards.map(c=>({...c})));
for(const q of ['מגן לאייפד 13','אייפד 13','ipad 12.9','מגן לאייפד פרו 13','אייפד 11'])console.log(q,'=>',await hooks.rewriteQuery(q));
const tagged=products.filter(x=>(x.tags||[]).includes('sxguard0modelipadstandard13')).length;console.log('tagged ipadstandard13',tagged);
if(!process.argv.includes('--apply')){hooks.close();console.log('dry run ok');process.exit(0);}
hooks.close();assert.equal(products.length,p.productCards.length);
const index=buildSearchIndex(products,'shipi-ipad-size');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'shipi',{client:c});console.log('head',head.digest,head.revision);assert.equal(head.revision,base.number,'published head is not the local revision');
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-ipad-size-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'אייפד 13 / 12.9 בלי פרו או אייר = שניהם',changes:['hooks']});
 p.productCards=products;p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
 (p.events??=[]).push({at,text:'חיפוש: "אייפד 13" מוצא אייפד פרו 13 ואייר 13'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'shipi',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
