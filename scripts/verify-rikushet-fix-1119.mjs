import 'dotenv/config';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createDraftRuntime} from '../reports/rikushet-alternatives-2026-11-18/module/engine/runtime.mjs';
import {createHookRunner} from '../reports/rikushet-alternatives-2026-11-18/module/engine/core/tenant-hooks.mjs';
import {hash} from '../core/hash.mjs';
import {withRikushetSearchFix} from './rikushet-search-fix-1119.mjs';
const folder='reports/rikushet-search-fix-2026-11-19',id='5abfb35b-d727-4424-a8b1-ad3dc1940a59',p=JSON.parse(await readFile('data/'+id+'.json','utf8'));
let input;try{input=JSON.parse(await readFile(folder+'/input.json','utf8'));}catch{}
const base=input?.edition.profile||p.revisions.at(-1).profile,cards=input?.cards||p.productCards,profile=withRikushetSearchFix(base),revision=(input?.head.revision||p.revisions.at(-1).number)+1;
const rt=createDraftRuntime({...p,productCards:cards,productCardsProfileHash:hash(profile)},{number:revision,profile});await rt.search.ready?.();assert.equal(rt.functionError,null);
const offline=process.argv.includes('--offline'),report={at:new Date().toISOString(),source:input?'live-catalog':'local-catalog',base:input?.head||{revision:p.revisions.at(-1).number},revision,profile,checks:[],suggestions:[]};
const fast=['תרמי','טרמי','שעון','טבע נאות','שק שינה','חולצה תרמית','מכנס תרמי','גרביים','כפפות','לדרמן','osprey','פנס ראש','תרמי לנשים','תרמי גברים','ביגוד תרמי'];
const rest=['בקבוק תרמי','טבע נאות שחר נשים','מוצילה','נעליים','גז פלפל','תיק גב לואה','דרגות','שקיות חימום','צופים','lowa','zxqv999999'];
const knownFastMissing=new Set(['דרגות','שקיות חימום','צופים','lowa','zxqv999999']);
try{
 for(const query of [...fast,...(offline?[]:rest)]){
  const start=Date.now(),r=await rt.search({query,limit:50}),matches=[...r.matches];let cursor=r.nextCursor;
  while(cursor){const next=await rt.search({cursor,limit:50});matches.push(...next.matches);cursor=next.nextCursor;}
  assert.ok(!r.metadata?.functionErrors?.length,query);assert.ok(matches.every(x=>!x.hidden),query+' hidden');assert.ok(matches.every(x=>x.matchQuality!=='alternative'));
  if(knownFastMissing.has(query))assert.equal(matches.length,0,query);else assert.ok(matches.length,query+' empty');
  if(fast.includes(query)){assert.equal(r.metadata?.llmUsed,false,query+' still uses a model');}
  if(['תרמי','טרמי'].includes(query)){assert.match(matches[0].title,/חולצ/);assert.ok(matches.slice(0,6).some(p=>/מכנס/.test(p.title)));assert.ok(matches.slice(0,6).some(p=>/גרב/.test(p.title)));const firstDrink=matches.findIndex(p=>/בקבוק|תרמוס/.test(p.title));if(firstDrink>=0)assert.ok(matches.slice(firstDrink).every(p=>!/חולצ|מכנס|גרב/.test(p.title)));}
  if(query==='חולצה תרמית')assert.ok(matches.every(p=>/חולצ/.test(p.title)));
  if(query==='מכנס תרמי')assert.ok(matches.every(p=>/מכנס/.test(p.title)));
  if(query==='בקבוק תרמי')assert.ok(matches.every(p=>/בקבוק/.test(p.title)));
  if(query==='תרמי לנשים')assert.ok(matches.every(p=>/נשים|יוניסקס|יונסיקס|unisex/i.test(p.title)&&!/תרמיל|מיקרופליז/.test(p.title)),query);
  if(query==='תרמי גברים')assert.ok(matches.every(p=>/גברים|יוניסקס|יונסיקס|unisex/i.test(p.title)&&!/תרמיל|מיקרופליז/.test(p.title)),query);
  const row={query,total:matches.length,ms:Date.now()-start,status:r.status,phase:r.metadata?.phase,llmUsed:r.metadata?.llmUsed,top:matches.slice(0,12).map(p=>({id:p.id,title:p.title})),ids:matches.map(p=>p.id)};report.checks.push(row);console.log(JSON.stringify({query,total:row.total,ms:row.ms,phase:row.phase,top:row.top.slice(0,6)}));
 }
 for(const query of ['תרמי','טרמי','בקבוק תרמי','חולצה תרמית','שעון','טבע נאות','שק שינה','דרגות','שקיות חימום','צופים','lowa','מוצילה']){const r=await rt.suggest(query,{limit:8});assert.ok(r.matches.every(p=>!p.hidden));if(['תרמי','טרמי'].includes(query))assert.match(r.matches[0]?.title||'',/חולצ/);if(['דרגות','שקיות חימום','צופים','lowa'].includes(query))assert.equal(r.matches.length,0,query);report.suggestions.push({query,total:r.total,top:r.matches.map(p=>({id:p.id,title:p.title}))});}
 let baseline;try{baseline=JSON.parse(await readFile(folder+'/baseline-live.json','utf8'));}catch{}
 if(baseline){report.retainedBaselineProducts=[];for(const before of baseline.checks){const after=report.checks.find(x=>x.query===before.query);if(!after)continue;const relevant=p=>before.query==='מכנס תרמי'?/מכנס/.test(p.title):before.query==='חולצה תרמית'?/חולצ/.test(p.title):before.query==='בקבוק תרמי'?/בקבוק/.test(p.title):true;const expected=before.top.filter(relevant),lost=expected.filter(x=>!after.ids.includes(x.id));assert.deepEqual(lost,[],'Lost relevant baseline result: '+before.query);report.retainedBaselineProducts.push({query:before.query,checked:expected.length,lost:lost.length,rejectedWrongProductType:before.top.filter(x=>!relevant(x))});}}
 report.passed=true;await writeFile(folder+(offline?'/offline-verification.json':'/verification.json'),JSON.stringify(report,null,2));
}finally{createHookRunner(profile.hooks,profile.hookData,{tenant:id})?.close();}
process.exit(0);
