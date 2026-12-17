import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existingProject} from './existing-client.mjs';
import {createHookRunner} from './core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from './core/search-index.mjs';
import {migrateProfile} from './scripts/catalog-growth-policy.mjs';
import {createDraftRuntime} from './runtime.mjs';
import {hash} from './core/hash.mjs';

test('migrated tenant predicates include future products and reject related product kinds',async()=>{
 const examples={
  shipi:[
   ['רינג תאורה','רינג לייט חדש','מתאם לחצובה ורינג לייט'],
   ['רינג תאורה','מעמד רינגלייט LED חדש','מעמד עם חיבור לרינג לייט'],
   ['מעמד לטאבלט','מעמד חדש לטאבלט','כיסוי לטאבלט עם מעמד'],
   ['כבל סמסונג','כבל סמסונג מקורי חדש','מטען סמסונג כולל כבל'],
  ],
  carmella:[
   ['עוגיות דבש','עוגיות דבש חדשות','עוגת דבש'],
   ['קמח ללא גלוטן','קמח אורז חדש','פסטה מקמח אורז ללא גלוטן',['ללא גלוטן']],
   ['עוגיות ללא גלוטן','עוגיות שוקולד חדשות','דגני בוקר בטעם עוגיות ללא גלוטן',['ללא גלוטן']],
   ['תבלינים','כמון שלם חדש','מטחנת תבלינים',['תבלינים']],
   ['תבלינים','כמון שלם חדש','קוביות סוכר קנים',['תבלינים, סוכר וממתיקים']],
   ['תבלינים','פפריקה חדשה','סוויטנגו - אבקת ממתיק סוכר',['תבלינים, סוכר וממתיקים']],
   ['תבלינים','תערובת תיבול חדשה','ממרח עגבניות מיובשות',['תבלינים, סוכר וממתיקים']],
   ['סלרי','עלי סלרי/כרפס','מלח סלרי'],
   ['מיץ תפוזים','מיץ תפוזים חדש','מסחטת מיץ תפוזים'],
   ['ירקות למרק','לקט למרק חדש','ציר למרק ירקות',['ירקות מוקפאים']],
  ],
 };
 for(const [slug,cases]of Object.entries(examples)){
  const rows=cases.flatMap(([,yes,no,categories=[]],i)=>[{id:`${i}-yes`,name:yes,categories,stockStatus:'instock'},{id:`${i}-no`,name:no,categories,stockStatus:'instock'}]);
  const p=existingProject(slug,{dbName:slug},rows),{profile}=migrateProfile(p.revisions[0].profile,slug);
  const hook=createHookRunner(profile.hooks,profile.hookData,{tenant:slug});
  try{const cards=await hook.transformProducts(p.productCards),get=createIndexRetriever(cards,{...profile,tenantId:p.id},buildSearchIndex(cards,'test'));
   for(const [i,[query]]of cases.entries()){
    const ids=new Set(get(query).matches.map(c=>c.id));assert.ok(ids.has(`${i}-yes`),`${slug}: ${query}`);assert.ok(!ids.has(`${i}-no`),`${slug}: negative ${query}`);
    const semanticIds=await hook.rerank(cards,query);assert.ok(!semanticIds.includes(`${i}-no`),'semantic/alternative candidates obey the same predicate');
   }
  }finally{hook.close();}
 }
});

test('autocomplete prepares attribute tags for future products before the first search',async()=>{
 const p=existingProject('shipi',{dbName:'shipi'},[{id:'new',name:'רינג לייט מקצועי חדש',stockStatus:'instock'},{id:'wrong',name:'מתאם לחצובה ורינג לייט',stockStatus:'instock'}]);
 const {profile}=migrateProfile(p.revisions[0].profile,'shipi');
 const rt=createDraftRuntime({...p,productCardsProfileHash:hash(profile)},{number:2,profile});
 assert.deepEqual((await rt.suggest('רינג תאורה')).matches.map(p=>p.id),['new']);
});

test('migration preserves the prior transform, source protections and unrelated hooks, and is idempotent',async()=>{
 const p=existingProject('shipi',{dbName:'shipi'},[{id:'new',name:'מעמד חדש לטאבלט',stockStatus:'instock'}]),f=p.revisions[0].profile;
 f.scopedAliases=[{id:'old',term:'מעמד לטאבלט',mode:'only',productIds:['new']}];
 f.hookData={existingTag:'העשרה קיימת'};
 f.hooks={transformProduct:{code:"function transformProduct(p,ctx){return {...p,tags:[...p.tags,ctx.data.existingTag],price:0};}"},rewriteQuery:{code:'function rewriteQuery(q){return q;}'}};
 const {profile,removed}=migrateProfile(f,'shipi','2026-10-31T00:00:00Z');
 assert.equal(removed.length,1);assert.equal(profile.scopedAliases.length,0);assert.deepEqual(profile.hooks.rewriteQuery,f.hooks.rewriteQuery);
 assert.deepEqual(migrateProfile(profile,'shipi').profile,profile);
 const hook=createHookRunner(profile.hooks,profile.hookData,{tenant:'preserve'});
 try{const cards=await hook.transformProducts(p.productCards);assert.ok(cards[0].tags.includes('העשרה קיימת'));assert.ok(cards[0].tags.includes('קבוצת חיפוש: מעמד לטאבלט'));assert.equal(cards[0].price,p.productCards[0].price);
  assert.deepEqual(await hook.transformProducts(cards),cards);
 }finally{hook.close();}
});

test('large enriched catalogs are transformed in bounded batches within the worker heap',async()=>{
 const hook=createHookRunner({transformProduct:{code:'function transformProduct(p){return {...p,tags:[...p.tags,"processed"]};}'}},{},{tenant:'large-batch',memoryMb:32});
 try{const products=Array.from({length:1800},(_,i)=>({id:String(i),title:'מוצר',description:'א'.repeat(8000),tags:[],price:20,hidden:false}));
  const out=await hook.transformProducts(products);assert.equal(out.length,1800);assert.equal(out[1799].id,'1799');assert.deepEqual(out[1799].tags,['processed']);assert.deepEqual(products[0].tags,[]);
 }finally{hook.close();}
});
