import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {appsDir} from './core/shopify-apps.mjs';
import {engineDir} from './core/takeover-preview.mjs';
import {REFINEMENTS_RUNTIME,buildRefinementCatalog,patchResultsRefinements} from './core/results-refinements.mjs';
import {buildShopifyTakeover} from './core/takeover-export.mjs';
const ui=vm.runInNewContext(REFINEMENTS_RUNTIME+';({refinementLabel,resultRefinementOptions,filterRefinementProducts})');
test('shopper options exclude internal tags and merge duplicate labels',()=>{
 const products=[{id:'1',collections:['כוסות קפה','אירוח והגשה'],tags:['DCVIP10','__label:!New','032802','קרמיקה','כוסות קפה','40% הנחה לחברי מועדון'],categories:['Uncategorized']},{id:'2',tags:['קרמיקה']}];
 const options=ui.resultRefinementOptions(products,'כוסות');
 assert.equal(options.length,3);assert.equal(options[0].label,'כוסות קפה');assert.equal(options.find(o=>o.label==='כוסות קפה').count,1);
 assert.equal(options.find(o=>o.label==='קרמיקה').count,2);
 assert.equal(ui.refinementLabel('<img src=x onerror=alert(1)>כוסות'),'');
});
test('refinements filter exact metadata within the existing result set and intersect multiple selections',()=>{
 const results=[{id:'1',tags:['קרמיקה'],collections:['כוסות קפה']},{id:'2',tags:['זכוכית'],collections:['כוסות קפה']},{id:'3',tags:['קרמיקה'],collections:['כוסות שתייה קלה']}];
 const filter=(keys,catalog)=>Array.from(ui.filterRefinementProducts(results,new Set(keys),catalog),p=>p.id);
 assert.deepEqual(filter([]),['1','2','3']);
 assert.deepEqual(filter(['קרמיקה']),['1','3']);
 assert.deepEqual(filter(['קרמיקה','כוסות קפה']),['1']);
 assert.deepEqual(filter(['קרמיקה לבנה']),[],'no keyword broadening or new query');
 const compact=[{id:'store:1'},{id:'2'}];
 assert.deepEqual(Array.from(ui.filterRefinementProducts(compact,new Set(['קרמיקה']),{'1':{tags:['קרמיקה']},'outside-search':{tags:['קרמיקה']}}),p=>p.id),['store:1'],'catalog metadata cannot add products outside the original results');
});
test('pending search jobs suppress duplicates, cancel superseded requests and enforce a deadline',()=>{
 let next=0;const timers=new Map();
 const controller=vm.runInNewContext(REFINEMENTS_RUNTIME+';({beginResultsSearch})',{
  cfg:{replace:{searchTimeoutMs:1000}},AbortController,
  setTimeout:fn=>{const id=++next;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)
 });
 const first=controller.beginResultsSearch('כוסות');
 assert.equal(controller.beginResultsSearch('כוסות'),first,'pending duplicate reuses its request');
 const second=controller.beginResultsSearch('סדינים');
 assert.equal(first.controller.signal.aborted,true);assert.equal(second.controller.signal.aborted,false);
 assert.equal(timers.size,2,'superseded request timers are cleared');
 [...timers.values()][0]();assert.equal(second.timedOut,true);assert.equal(second.controller.signal.aborted,true);
});
test('compact API cards receive public taxonomy by id, without credentials or customer data',()=>{
 const project={apiKey:'private',catalog:{products:[{id:'1',tags:['קרמיקה','DCVIP10'],collections:['כוסות קפה'],customerEmail:'private@example.com'}]},productCards:[{id:'store:1',categories:['כוסות שתייה קלה']}]};
 const catalog=buildRefinementCatalog(project);
 assert.deepEqual(Object.keys(catalog),['1']);assert.ok(!JSON.stringify(catalog).includes('private'));assert.ok(!JSON.stringify(catalog).includes('DCVIP'));
 const options=ui.resultRefinementOptions([{id:'store:1'}],'כוסות',catalog);
 assert.equal(options.length,3);
});
test('only Fox Home opts in automatically; taxonomy changes update the export version and input config is not mutated',()=>{
 const project={url:'https://www.foxhome.co.il',takeover:{siteConfig:{platform:'shopify',features:{fullReplace:true},replace:{scope:'main'}}},productCards:[{id:'1',tags:['קרמיקה']}]};
 const original=JSON.stringify(project);const output=buildShopifyTakeover(project,{engine:'window.SemantixSettings;'});
 assert.equal(JSON.stringify(project),original);
 const asset='extensions/semantix-search/assets/semantix-refinements.json';
 assert.ok(output.files[asset]);assert.match(output.files['extensions/semantix-search/blocks/semantix-search.liquid'],/refinementSrc:/);
 project.productCards[0].tags.push('זכוכית');assert.notEqual(buildShopifyTakeover(project,{engine:'window.SemantixSettings;'}).manifest.version,output.manifest.version);
 project.url='https://other.example';assert.equal(buildShopifyTakeover(project,{engine:'window.SemantixSettings;'}).files[asset],undefined);
 project.url='https://foxhome.co.il';project.takeover.siteConfig.replace.refinements={enabled:false};assert.equal(buildShopifyTakeover(project,{engine:'window.SemantixSettings;'}).files[asset],undefined);
});
test('existing app and current CDN engines accept the patch once and remain valid JavaScript',t=>{
 const paths=[join(appsDir(),'foxhome/extensions/semantix-search/assets/semantix-engine.js'),...(engineDir()?[join(engineDir(),'semantix-engine.min.js')]:[])].filter(existsSync);
 if(!paths.length)return t.skip('No local engine available');
 for(const path of paths){
  const source=readFileSync(path,'utf8');const patched=patchResultsRefinements(source);new vm.Script(patched);assert.equal(patchResultsRefinements(patched),patched);
  assert.equal((patched.match(/function resultsRefinementsEnabled\(/g)||[]).length,1);
 }
});
