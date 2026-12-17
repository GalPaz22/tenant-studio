// Beautics 09.12 (all-stores search sweep): "shemax" (24 shoppers / 14 days) showed one vacuum and "bellagio" one sold-out
// set, because a variant SKU in the store is that very word, so the engine took the brand for a product code. A bare
// query that is such a word is now searched as a word (all Shemax products, the whole Bellagio collection).
// Dry run prints before/after; --apply saves a revision and publishes.
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='b553bbf7-58f9-4412-b0d9-9a11fad0697b',file=resolve(root,'data',id+'.json');
// Letter-only SKUs in the store that are also a word in the titles of two or more products (checked 09.12 against Mongo).
export const WORD_SKUS=['bellagio','shemax','tokyo','victoria','vintage','elizabeth','paradise','heaven','sofia'];
const MARK='/*word-skus-1209*/';
export function build(base){
 const profile=structuredClone(base),h=profile.hooks.rewriteQuery;
 if(h.code.includes(MARK))return profile;
 const block=`  ${MARK}\n  var wordSku = ${JSON.stringify(Object.fromEntries(WORD_SKUS.map(w=>[w,1])))};\n  var bare = q.trim();\n  if (wordSku[bare] === 1) return bare + ' ' + bare;\n  return q.trim();\n}`;
 assert.equal(h.code.match(/  return q\.trim\(\);\n\}\s*$/)?.length,1,'rewriteQuery ending changed');
 h.code=h.code.replace(/  return q\.trim\(\);\n\}\s*$/,block);
 validateHooks(profile.hooks,profile.hookData);return profile;
}
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1),profile=build(base.profile);
const before=createHookRunner(base.profile.hooks,base.profile.hookData,{tenant:id}),after=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
for(const q of ['shemax','SHEMAX','Bellagio','שואב shemax','tokyo 3','fixer','מק"ט 9219','ne'])console.log(JSON.stringify(q),'=>',JSON.stringify(await before.rewriteQuery(q)),'->',JSON.stringify(await after.rewriteQuery(q)));
before.close();after.close();
if(!process.argv.includes('--apply')){console.log('rev',base.number,'dry run ok');process.exit(0);}
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'tenant-b553bbf7',{client:c});console.log('head',head.digest,head.revision);assert.equal(head.revision,base.number,'published head is not the local revision');
 assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
 const backup=resolve(root,'data/backups',id+'.before-word-skus-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'מותג שהוא גם מק״ט (shemax, bellagio) נחפש כמילה',changes:['hooks']});
 p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
 (p.events??=[]).push({at,text:'חיפוש: shemax ו-bellagio מראים את כל המוצרים ולא מוצר אחד לפי מק״ט'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'tenant-b553bbf7',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
