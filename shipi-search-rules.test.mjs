import {test} from 'node:test';
import assert from 'node:assert/strict';
import {withShipiSearchRules} from './scripts/shipi-search-rules.mjs';
import {createHookRunner,validateHooks} from './core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from './core/search-index.mjs';

export function fixtureProfile(){return withShipiSearchRules({productTypes:{cases:{queryAliases:['כיסוי','מגן','כיסויים'],categories:[]},cables:{queryAliases:['כבל','כבלים'],categories:[]},straps:{queryAliases:['רצועת','רצועה'],categories:[]}},colors:{},finishes:{},tagDefinitions:{},queryAliases:{},rankingRules:[],pipeline:{partialWords:true},hooks:{transformProduct:{code:'function transformProduct(product,ctx){return product;}'},rewriteQuery:{code:'function rewriteQuery(query,ctx){return query;}'},rerank:{code:'function rerank(matches,query,ctx){return matches.map(p=>p.id);}'}},hookData:{}});}
export const futureFixtures=[
 ['כיסוי אייפון 17 רגיל','כיסוי לאייפון 17 חדש','כיסוי לאייפון 17 פרו חדש','cases'],
 ['כיסוי אייפון 19 פרו','כיסוי לאייפון 19 פרו חדש','כיסוי לאייפון 19 פרו מקס חדש','cases'],
 ['כיסוי אייפון 17 פרו','כיסוי לאייפון 18 פרו / אייפון 17 פרו חדש','כיסוי לאייפון 18 פרו מקס / אייפון 17 פרו מקס חדש','cases'],
 ['כיסוי אייפון 14 רגיל','כיסוי לאייפון 13/14/15 חדש','כיסוי לאייפון 14 פרו חדש','cases'],
 ['כיסוי אייפון 14','כיסוי לאייפון 12 עד 15 חדש','כיסוי לאייפון 16 חדש','cases'],
 ['כיסוי אייפון 17 פרו מקס','כיסוי לאייפון 17 פרו / פרו מקס חדש','כיסוי לאייפון 17 פרו חדש','cases'],
 ['כיסוי גלקסי S26 רגיל','כיסוי לגלקסי S26 חדש','כיסוי לגלקסי S26 אולטרה חדש','cases'],
 ['כיסוי גלקסי S27 FE','כיסוי לגלקסי S27FE חדש','כיסוי לגלקסי S27 חדש','cases'],
 ['כיסוי גלקסי S27 פלוס','כיסוי לגלקסי S27 Plus חדש','כיסוי לגלקסי S27 חדש','cases'],
 ['טאב S10 אולטרה','מגן מסך לגלקסי טאב S10 אולטרה חזק','כיסוי ספר לגלקסי טאב S9/S10 FE שחור','screen'],
 ['טאב S10 אולטרה','כיסוי ספר לגלקסי טאב S9/S10 ULTRA שחור','מגן מסך לגלקסי S10 אולטרה חזק',null],
 ['כיסוי מקלדת לאייפד A16','כיסוי ומקלדת לאייפד A16 חדש','כיסוי לאייפד A16 עם מקום לעט חדש','cases'],
 ['מקלדת A18','כיסוי ומקלדת לאייפד A18 חדש','כיסוי לאייפד A18 עם מקום לעט חדש',null],
 ['כיסוי glaxy tab a9+','כיסוי ל-Samsung Galaxy Tab A9 Plus / A11 Plus חדש','כיסוי ל-Samsung Galaxy Tab A9 חדש','cases'],
 ['כיסוי galaxy tab a11 plus','כיסוי ל-Samsung Galaxy Tab A9 Plus / A11 Plus חדש','כיסוי ל-Samsung Galaxy Tab A11 חדש','cases'],
 ['כיסוי אייפד פרו 11','כיסוי לאייפד פרו 11 חדש','כיסוי לאייפד אייר 11 חדש','cases'],
 ['כיסוי ארנק אייפון 17','כיסוי ספר לאייפון 17 עם מקום לכרטיסים חדש','כיסוי לאייפון 17 חדש','cases'],
 ['כבל 5 מטר','כבל HDMI באורך 5 מטר חדש','כבל HDMI באורך 1.5 מטר חדש','cables'],
 ['כבל 5 מטר','כבל USB באורך 500cm חדש','כבל USB באורך 50cm חדש','cables'],
 ['כבל 1.8 מטר','כבל USB באורך 180 ס״מ חדש','כבל USB באורך 18 מטר חדש','cables'],
 ['כיסוי כתום אייפון 17','כיסוי לאייפון 17 כתום חדש','כיסוי לאייפון 17 שחור חדש','cases'],
 ['כיסוי אדום יין אייפון 17','כיסוי לאייפון 17 אדום יין חדש','כיסוי לאייפון 17 אדום חדש','cases'],
 ['כיסוי מקורי אייפון 17','כיסוי מקורי לאייפון 17 Apple חדש','כיסוי מקורי לאייפון 17 OtterBox חדש','cases'],
 ['רצועת אפל','רצועה לשעון אפל חדשה','שרוך חדש לסמארטפון מתאים לאפל','straps'],
 ['פוקו','טלפון סלולרי שיאומי POCO X12 חדש','טלפון סלולרי Samsung Galaxy S27 חדש',null],
 ['xiaomi','טלפון סלולרי POCO X12 חדש','עט טאץ לאייפד Target חדש',null],
 ['אייפון 17 פרו 256','אייפון 17 פרו 256GB חדש','אייפון 17 256GB חדש',null],
 ['אייפון 17 פרו 256','אייפון 17 פרו 256GB חדש','אייפון 17 פרו 512GB חדש',null],
];
const card=(id,title,productType,specifications={})=>({id,title,productType,specifications,categories:[],tags:[],colors:[],finishes:[],price:50,stockStatus:'instock',hidden:false});

test('Shipi recurring guards cover future models, explicit multi-model compatibility, subtype, units, maker and color',async()=>{
 const profile=fixtureProfile();validateHooks(profile.hooks,profile.hookData);const hooks=createHookRunner(profile.hooks,profile.hookData);
 try{
  for(const [i,[query,yes,no,type]] of futureFixtures.entries()){
   const wrong=card('wrong-'+i,no,type);wrong.description='מתאים גם '+yes; // generic prose must never establish compatibility
   const products=await hooks.transformProducts([card('yes-'+i,yes,type),wrong]);
   const get=createIndexRetriever(products,profile,buildSearchIndex(products,'future'));
   const q=await hooks.rewriteQuery(query),r=get(q),ids=r.matches.map(p=>p.id);
   assert.ok(ids.includes('yes-'+i),query+' / positive / '+JSON.stringify(r.plan));assert.ok(!ids.includes('wrong-'+i),query+' / wrong literal');
   const semantic=await hooks.rerank(products,q);assert.equal(semantic.length,1,query+' / final fallback guard');assert.equal(semantic[0].id,'yes-'+i);
  }
 }finally{hooks.close();}
});

test('Shipi rules use structured source fields and remain idempotent without changing commercial fields',async()=>{
 const profile=fixtureProfile(),hooks=createHookRunner(profile.hooks,profile.hookData);
 try{const source=card('structured','כיסוי מגן חדש','cases',{compatibleModels:['iPhone 22 Pro'],color:'orange',hasKeyboard:true});
  const [p]=await hooks.transformProducts([source]),again=await hooks.transformProducts([p]);assert.deepEqual(again,[p]);
  for(const key of ['id','title','price','stockStatus','hidden'])assert.equal(p[key],source[key]);
  assert.equal((await hooks.rerank([p],await hooks.rewriteQuery('כיסוי מקלדת אייפון 22 פרו כתום'))).length,1);
 }finally{hooks.close();}
});

test('canonical vocabulary unifies spacing, transliteration and two-word color typos',async()=>{
 const profile=fixtureProfile(),hooks=createHookRunner(profile.hooks,profile.hookData);
 try{for(const [a,b]of [['מאג סייף','magsafe'],['פאוור באנק','סוללת גיבוי'],['אוטרבוקס','otterbox'],['אגום יים','אדום יין']])assert.equal(await hooks.rewriteQuery(a),await hooks.rewriteQuery(b));}
 finally{hooks.close();}
});

test('hard predicates preserve availability, budgets, structured unit fields and stable device-first ranking',async()=>{
 const profile=fixtureProfile(),hooks=createHookRunner(profile.hooks,profile.hookData);
 try{
  const valid=card('yes','כבל USB חדש','cables',{length_cm:500});
  const list=await hooks.transformProducts([valid,{...valid,id:'hidden',hidden:true},{...valid,id:'sold',stockStatus:'outofstock'},{...valid,id:'expensive',price:100}, {...valid,id:'backorder',stockStatus:'onbackorder'}]);
  const retrieve=createIndexRetriever(list,profile,buildSearchIndex(list,'commerce'));
  assert.deepEqual(new Set(retrieve(await hooks.rewriteQuery('כבל 5 מטר עד 60')).matches.map(p=>p.id)),new Set(['yes','backorder']));
  const phones=await hooks.transformProducts([card('accessory','כיסוי לשיאומי POCO X12 חדש','cases'),card('device','טלפון סלולרי POCO X12 חדש',null)]);
  assert.equal((await hooks.rerank(phones,await hooks.rewriteQuery('xiaomi')))[0].id,'device');
 }finally{hooks.close();}
});

test('generation-only requests cover the series, regular leads, and unavailable exact requests keep closest candidates',async()=>{
 const profile=fixtureProfile(),hooks=createHookRunner(profile.hooks,profile.hookData);
 try{for(const generation of [17,18,23]){
  const products=await hooks.transformProducts([card('max','כיסוי לאייפון '+generation+' פרו מקס','cases'),card('pro','כיסוי לאייפון '+generation+' פרו','cases'),card('base','כיסוי לאייפון '+generation,'cases'),card('other','כיסוי לאייפון '+(generation+1),'cases')]);
  const get=createIndexRetriever(products,profile,buildSearchIndex(products,'series'));
  const q=await hooks.rewriteQuery('כיסוי אייפון '+generation),r=await hooks.rerank(get(q).matches,q);assert.equal(r[0].id,'base');assert.deepEqual(new Set(r.map(p=>p.id)),new Set(['base','pro','max']));
  const explicit=await hooks.rewriteQuery('כיסוי אייפון '+generation+' פרו');assert.deepEqual(get(explicit).matches.map(p=>p.id),['pro']);
  const regular=await hooks.rewriteQuery('כיסוי אייפון '+generation+' רגיל');assert.deepEqual(get(regular).matches.map(p=>p.id),['base']);
  const absent=await hooks.rewriteQuery('כיסוי אייפון 99 פרו');assert.ok((await hooks.rerank(products,absent)).length);
  const noBase=get(q).matches.filter(p=>p.id!=='base');assert.equal((await hooks.rerank(noBase,q)).length,2);
 }}finally{hooks.close();}
});

// A rollback/rebuild may clear an ambiguous category-based type; the source title restores it by the same vocabulary.
test('source title restores missing product types using tenant vocabulary, with specific phrases first',async()=>{
 const base=fixtureProfile();base.productTypes.stands={queryAliases:['מעמד','סטנד'],titleAliases:[],categories:[]};base.productTypes.chargers={queryAliases:['מטען'],titleAliases:['מעמד טעינה'],categories:[]};base.productTypes.speakers={queryAliases:['רמקול'],titleAliases:[],categories:[]};base.productTypes.projectors={queryAliases:[],titleAliases:['מקרן'],categories:[]};
 const profile=withShipiSearchRules(base),hooks=createHookRunner(profile.hooks,profile.hookData);
 try{const products=await hooks.transformProducts([card('stand','מעמד שולחני לטאבלט חדש',null),card('charge','מעמד טעינה אלחוטי חדש',null),card('case','כיסוי לאייפון 18 פרו',null),card('cable','כבל USB חדש','cases'),card('soundbar','מקרן קול JBL חדש','speakers')]);
 assert.deepEqual(products.map(p=>p.productType),['stands','chargers','cases','cables','speakers']);const get=createIndexRetriever(products,profile,buildSearchIndex(products,'rebuild'));assert.deepEqual(get(await hooks.rewriteQuery('מעמד לטאבלט')).matches.map(p=>p.id),['stand']);
 }finally{hooks.close();}
});

test('Camera-protector glass titles ("מגן זכוכית ... למצלמות") and a bare 26 + אולטרה find the S26 Ultra guard',async()=>{
 const profile=fixtureProfile();
 profile.productTypes['מגני מצלמה']={queryAliases:['מגן מצלמה','מגני מצלמה'],categories:['מגני מצלמה']};
 const full=withShipiSearchRules(profile);full.hookData.currentModels={iphone:'17',galaxy:'s26'};
 const hooks=createHookRunner(full.hooks,full.hookData);
 try{
  const mk=(id,title)=>card(id,title,'מגני מצלמה');
  const products=await hooks.transformProducts([mk('u26','מגן זכוכית שקוף למצלמות לגלקסי S26 אולטרה בעיצוב קעור'),mk('b26','מגן זכוכית שקוף למצלמות לגלקסי S26 בעיצוב קעור'),mk('u25','מגן מצלמה לגלקסי S25 אולטרה')]);
  const get=createIndexRetriever(products,full,buildSearchIndex(products,'cam'));
  for(const q of ['מגן מצלמה 26 אולטרה','מגן מצלמה S26 אולטרה']){
   const rq=await hooks.rewriteQuery(q),ids=(await hooks.rerank(get(rq).matches,rq)).map(p=>p.id);
   assert.equal(ids[0],'u26',q);assert.ok(!ids.includes('u25'),q);
  }
 }finally{hooks.close();}
});
