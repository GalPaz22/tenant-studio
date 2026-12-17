import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHookRunner,validateHooks} from './core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from './core/search-index.mjs';
import {withNewestFirst,newestFromId} from './scripts/apply-shipi-newest-first.mjs';

const file='data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json';
test('Shipi orders every result newest to oldest, non-numeric ids last',async()=>{
 const p=JSON.parse(await readFile(file,'utf8')),base=p.revisions.at(-1).profile;
 const profile=withNewestFirst(base,{fromId:1});validateHooks(profile.hooks,profile.hookData);
 const run=createHookRunner(profile.hooks,profile.hookData,{tenant:'shipi-newest'});
 try{
  const m=(id,title)=>({id:String(id),title,categories:[],collections:[],tags:[],specifications:{},price:50,popularity:1,description:''});
  const matches=[m(1000,'כבל טעינה א'),m(5000,'כבל טעינה ב'),m('crawl:x','כבל טעינה ג'),m(3000,'כבל טעינה ד'),m(9000,'כבל טעינה ה')];
  assert.deepEqual((await run.rerank(matches,'כבל טעינה')).map(x=>String(x.id)),['9000','5000','3000','1000','crawl:x']);
 }finally{run.close()}
});

test('Shipi "מגן אייפון" returns its whole result list newest first',{timeout:240000},async()=>{
 const p=JSON.parse(await readFile(file,'utf8')),base=p.revisions.at(-1).profile;
 const profile=withNewestFirst(base,{fromId:1}),run=createHookRunner(profile.hooks,profile.hookData,{tenant:'shipi-newest-real'});
 try{
  const products=await run.transformProducts(p.productCards),retrieve=createIndexRetriever(products,profile,buildSearchIndex(products,'newest'));
  const q=await run.rewriteQuery('מגן אייפון'),matches=await run.rerank(retrieve(q).matches,q);
  const nums=matches.map(x=>/^\d+$/.test(String(x.id))?Number(x.id):-1);
  assert.ok(nums.length>50,'results: '+nums.length);
  assert.deepEqual(nums,[...nums].sort((a,b)=>b-a));
  console.log('מגן אייפון',nums.length,'results; first',matches.slice(0,5).map(x=>x.id+' '+x.title.slice(0,40)));
 }finally{run.close()}
});
