import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {withShipiSearchRules} from './shipi-search-rules.mjs';
import {withNewestFirst} from './apply-shipi-newest-first.mjs';
import {createHookRunner,validateHooks,MAX_HOOK_SOURCE} from '../core/tenant-hooks.mjs';
import {buildSearchIndex} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
// Shipi 01.12 (popular-search review): newest-first works inside relevance tiers instead of over the whole list,
// a bare "iPad" means any iPad, Anker/Logitech Hebrew names, and recurring misspellings.
const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
export const words={'אירפודס':'איירפודס','ארפודס':'איירפודס','איירפוד':'איירפודס','אירפוד':'איירפודס','otter':'otterbox','dou':'duo','משקפים':'משקפיים','אוטו':'רכב','סלולר':'לטלפון'};
export const phrases=[
 {pattern:'(^|\\s)air\\s+pods?(?=\\s|$)',to:'$1airpods'},
 {pattern:'(^|\\s)[לב]?אייר\\s*טאג(?:ים)?(?=\\s|$)',to:'$1airtag'},
 {pattern:'(^|\\s)otter\\s+box(?=\\s|$)',to:'$1otterbox'},
 {pattern:'(^|\\s)(אייפון|iphone)\\s+ה?מתקפל(?=\\s|$)',to:'$1$2 duo'},
 {pattern:'(?<!(?:אייפון|iphone|instax)\\s*)(^|\\s)(1[23])\\s*(?:mini|מיני)(?=\\s|$)',to:'$1אייפון $2 מיני'},
 {pattern:'(^|\\s)מגן\\s+מלא\\s+(?=ל?(?:מצלמ|עדש))',to:'$1מגן '},
];
export function build(base){
 const prof=structuredClone(base),v=prof.hookData.shipiSearchRules.vocabulary;
 v.words={...v.words,...words};const have=new Set(v.phrases.map(x=>x.pattern));v.phrases=[...v.phrases,...phrases.filter(x=>!have.has(x.pattern))];
 const profile=withNewestFirst(withShipiSearchRules(prof),base.hookData.newest);validateHooks(profile.hooks,profile.hookData);
 for(const [k,h] of Object.entries(profile.hooks))assert.ok(h.code.length<=MAX_HOOK_SOURCE,k+' too long');
 return profile;
}
if(import.meta.url===`file://${process.argv[1]}`){
 const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
 const profile=build(base.profile);console.log(Object.fromEntries(Object.entries(profile.hooks).map(([k,h])=>[k,h.code.length])));
 if(!process.argv.includes('--apply')){console.log('dry run ok');process.exit(0);}
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const products=await hooks.transformProducts(p.productCards.map(c=>({...c})));hooks.close();assert.equal(products.length,p.productCards.length);
 const index=buildSearchIndex(products,'shipi-tiers');
 const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
 try{await c.connect();const head=await readPublished(p,'shipi',{client:c});console.log('head',head.digest,head.revision);assert.equal(head.revision,base.number,'published head is not the local revision');
  assert.equal(hash(await readFile(file,'utf8')),hash(source),'Project changed');
  const backup=resolve(root,'data/backups',id+'.before-tiers-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
  const at=new Date().toISOString(),number=base.number+1;
  p.revisions.push({number,profile,createdAt:at,note:'חדש קודם בתוך כל רמת רלוונטיות (המוצר עצמו לפני אביזרים לו); אייפד כללי; אנקר/לוגיטק; תיקוני כתיב',changes:['hooks','hookData']});
  p.productCards=products;p.productCardsProfileHash=hash(profile);p.searchIndex=index;p.mongoPolicyDirty=true;p.updatedAt=at;
  (p.events??=[]).push({at,text:'חיפוש: המוצר שנחפש לפני אביזרים לו, חדש קודם בתוך כל רמה'});
  await createStore(resolve(root,'data')).save(p);
  const pub=await publishModule(p,'shipi',{client:c});console.log(JSON.stringify({pub,backup,number}));
 }finally{await c.close();}
}
