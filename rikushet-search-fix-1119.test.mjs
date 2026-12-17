import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {rikushetThermalOrder,rikushetThermalVocabulary,withRikushetSearchFix} from './scripts/rikushet-search-fix-1119.mjs';
import {createHookRunner,validateHooks} from './core/tenant-hooks.mjs';
const items=[{id:'bottle',title:'בקבוק תרמי'},{id:'pants',title:'מכנס תרמי'},{id:'shirt',title:'חולצה תרמית'},{id:'shirt2',title:'חולצה תרמית Olympus'},{id:'socks',title:'גרב תרמולייט'},{id:'thermos',title:'תרמוס נירוסטה'}];
test('broad thermal search exposes shirts, pants and socks before drinkware without dropping products',()=>{
 for(const q of ['תרמי','טרמי','תרמית','טרמיות']){const r=rikushetThermalOrder(items,q);assert.deepEqual(r.slice(0,3).map(p=>p.id),['shirt','pants','socks']);assert.equal(r.length,items.length);assert.deepEqual(new Set(r.map(p=>p.id)),new Set(items.map(p=>p.id)));}
 assert.deepEqual(rikushetThermalOrder(items,'ביגוד תרמי').map(p=>p.id),['shirt','pants','socks','shirt2']);
});
test('explicit product requests retain their product type, while unrelated and budget queries keep their ordering',()=>{
 for(const [q,ids] of [['בקבוק תרמי',['bottle']],['מכנס תרמי',['pants']],['חולצה תרמית',['shirt','shirt2']],['גרביים תרמיות',['socks']]])assert.deepEqual(rikushetThermalOrder(items,q).map(p=>p.id),ids);
 for(const q of ['תרמי עד 100','תרמיל','שעון','טבע נאות'])assert.deepEqual(rikushetThermalOrder(items,q),items);
});
test('real hook preserves existing guards, deduplication and other query ordering',async()=>{
 const p=JSON.parse(await readFile('data/5abfb35b-d727-4424-a8b1-ad3dc1940a59.json','utf8')),base=p.revisions.find(r=>r.number===9).profile,profile=withRikushetSearchFix(base),old=createHookRunner(base.hooks,base.hookData,{tenant:p.id}),next=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id});
 try{
  validateHooks(profile.hooks,profile.hookData);assert.equal(profile.hookData.rikushetSearchRules.strictAlternatives,true);
  for(const q of ['שעון','טבע נאות','שק שינה','נעליים','מוצילה'])assert.deepEqual((await next.rerank(items,q)).map(p=>p.id),(await old.rerank(items,q)).map(p=>p.id));
  assert.equal((await next.rerank(items,'תרמי'))[0].id,'shirt');
  for(const [q,bad,good] of [['דרגות','תיק לצבא','דרגות סמל'],['שקיות חימום','חולצה תרמית','שקיות חימום לידיים'],['צופים','תרמיל טיולים','חולצת חאקי לצופים'],['lowa','תיק גב לואה','נעלי LOWA לטיולים']])assert.deepEqual((await next.rerank([{id:'bad',title:bad},{id:'good',title:good}],q)).map(p=>p.id),['good']);
 }finally{old.close();next.close();}
});
test('thermal vocabulary is sourced from title and never turns a backpack or a fleece into thermal wear',()=>{
 const women=rikushetThermalVocabulary({title:'חולצה תרמית נשים | ACTION'});assert.ok(women.tags.includes('תרמי'));assert.ok(women.tags.includes('לנשים'));assert.ok(!women.tags.includes('לגברים'));
 for(const title of ['תרמיל טיולים לנשים','חולצת מיקרופליז לנשים','בקבוק תרמי'])assert.equal(rikushetThermalVocabulary({title}).tags,undefined);
 const list=[...items,{id:'backpack',title:'תרמיל לנשים'},{id:'fleece',title:'חולצת מיקרופליז לנשים'}];assert.deepEqual(rikushetThermalOrder(list,'תרמי לנשים').map(p=>p.id),['shirt','pants','socks','shirt2']);
});
