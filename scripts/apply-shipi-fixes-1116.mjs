// Shipi 16.11: query shapes seen in live traffic that returned junk or too few products.
// Dry run prints before/after for each query; --apply saves a revision and publishes the module (ask first).
import 'dotenv/config';
import {readFile,copyFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {MongoClient} from 'mongodb';
import {createStore} from '../store.mjs';
import {publishModule,readPublished} from '../core/module-publish.mjs';
import {withShipiSearchRules} from './shipi-search-rules.mjs';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
import {hash} from '../core/hash.mjs';
const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
export const PHRASES=[
 // "מגן פרטיות/זכוכית" is a screen protector, not a case (the bare word מגן types the query as a case)
 {pattern:'(^|\\s)מגן\\s+(?=פרטיות|זכוכית|מחוסמת)',to:'$1מגן מסך '},
 // a watch screen protector: the title says "Apple Watch 40 mm", never "שעון"
 {pattern:'(^|\\s)(?:מגן|מגני|מדבקת)\\s+מסך\\s+[לב]?שעון(?=\\s|$)',to:'$1מגן מסך watch'},
 {pattern:'(^|\\s)אייפל(?=\\s|$)',to:'$1apple'},
 // JBL Xtreme is spelled "extreme" / "אקסטרים" by shoppers
 {pattern:'(^|\\s)(?:jbl|גי בי אל)\\s+(?:extreme|אקסטרים|אקסטריים)(?=\\s|$)',to:'$1jbl xtreme'},
 {pattern:'(^|\\s)(?:extreme|אקסטרים|אקסטריים)\\s+jbl(?=\\s|$)',to:'$1jbl xtreme'},
 // Ultra exists only on the tablets for S8-S10
 {pattern:'(?<!טאב)(?<!tab)(^|\\s)(s(?:8|9|10))\\s*(?:ultra|אולטרה)(?=\\s|$)',to:'$1טאב $2 אולטרה'},
 {pattern:'(^|\\s)שרשרת\\s+לד(?:ים)?(?=\\s|$)',to:'$1סרט לד'},
 {pattern:'(^|\\s)סי\\s*ל?\\s*סי(?=\\s|$)',to:'$1usb c'},
];
const QUERIES=['מגן פרטיות אייפון 18 פרו','מגן מסך לשעון 40','מגן מסך לשעון 40 אייפל','אקסטרים jbl','jbl extreme','S10 אולטרה','S10 ULTRA','טאב S10 ULTRA','שרשרת לד','כבל סי לסי 2 מטר','מגן זכוכית לאייפד a16','מגן שעון 40','גלקסי S10','S24 ultra'];
const source=await readFile(file,'utf8'),p=JSON.parse(source),base=p.revisions.at(-1);
const oldVocab=base.profile.hookData.shipiSearchRules.vocabulary;
const vocab={...structuredClone(oldVocab),phrases:[...oldVocab.phrases.filter(x=>!PHRASES.some(n=>n.pattern===x.pattern)),...PHRASES]};
const run=async(profile,label)=>{
 validateHooks(profile.hooks,profile.hookData);const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
 const products=await hooks.transformProducts(p.productCards.map(c=>({...c})));
 const index=buildSearchIndex(products,'shipi-fix'),get=createIndexRetriever(products,{...profile},index);
 const out={};
 for(const q of QUERIES){const rq=await hooks.rewriteQuery(q);const r=get(rq);const list=await hooks.rerank(r.matches,rq);out[q]={n:list.length,top:list.slice(0,4).map(x=>(x.title||'').slice(0,60))};}
 return {out,products,index,hooks};
};
const before=await run(withShipiSearchRules(base.profile),'before');before.hooks.close();
const profile=withShipiSearchRules(base.profile,vocab);
const after=await run(profile,'after');
for(const q of QUERIES){console.log('\n'+q);console.log('  before n='+before.out[q].n,JSON.stringify(before.out[q].top.slice(0,3)));console.log('  after  n='+after.out[q].n,JSON.stringify(after.out[q].top));}
after.hooks.close();
if(!process.argv.includes('--apply')){console.log('\ndry run ok');process.exit(0);}
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{await c.connect();const head=await readPublished(p,'shipi',{client:c});console.log('head',head.digest,head.revision);
 if(hash(await readFile(file,'utf8'))!==hash(source))throw Error('Project changed');
 const backup=resolve(root,'data/backups',id+'.before-fixes-1116-r'+base.number+'-'+Date.now()+'.json');await copyFile(file,backup);
 const at=new Date().toISOString(),number=base.number+1;
 p.revisions.push({number,profile,createdAt:at,note:'תיקוני חיפוש 16.11: מגן פרטיות/זכוכית, מגן מסך לשעון, JBL Xtreme, S10 אולטרה, שרשרת לד, סי לסי',changes:['hooks']});
 p.productCards=after.products;p.productCardsProfileHash=hash(profile);p.searchIndex=after.index;p.mongoPolicyDirty=true;p.updatedAt=at;
 p.events??=[];p.events.push({at,text:'תיקוני חיפוש 16.11 (מגן פרטיות, מגן מסך לשעון, JBL Xtreme, S10 אולטרה)'});
 await createStore(resolve(root,'data')).save(p);
 const pub=await publishModule(p,'shipi',{client:c});console.log(JSON.stringify({pub,backup,number}));
}finally{await c.close();}
