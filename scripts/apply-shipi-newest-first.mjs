import {readFile,copyFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {validateHooks} from '../core/tenant-hooks.mjs';
import {hash} from '../core/hash.mjs';
import {createStore} from '../store.mjs';

// Shipi: results are ordered newest to oldest (whole list). WooCommerce ids grow with creation
// time, so "new" = numeric id >= hookData.newest.fromId. Only reorders inside consecutive blocks of `block`
// results, so an exact match never drops far below a loosely related new product.
export const NEWEST_END='return list.map(p=>p.id);';
export function withNewestFirst(profile,{fromId,block=12}){
 const next=structuredClone(profile),code=next.hooks.rerank.code;
 assert.equal(code.split(NEWEST_END).length,2,'rerank ending changed');
 // 01.12: newest first inside each relevance tier (see TIERS in shipi-search-rules.mjs), so a newer case never
 // outranks the product the shopper named.
 const step="const nw=ctx.data.newest;if(nw){const num=p=>/^\\d+$/.test(String(p.id))?Number(p.id):-1;list=list.map((p,i)=>({p,i,t:tiers.get(p)||0,n:num(p)})).sort((a,b)=>a.t-b.t||b.n-a.n||a.i-b.i).map(x=>x.p);}";
 next.hooks.rerank.code=code.includes('ctx.data.newest')?code.replace(/const nw=ctx\.data\.newest;.*?list=out;\}|const nw=ctx\.data\.newest;if\(nw\)\{.*?\.map\(x=>x\.p\);\}/s,step):code.replace(NEWEST_END,step+NEWEST_END);
 next.hookData={...next.hookData,newest:{fromId,block}};
 return next;
}
export const newestFromId=(cards,share=.05)=>{const ids=cards.filter(c=>!c.hidden).map(c=>Number(c.id)).filter(Number.isFinite).sort((a,b)=>a-b);return ids[Math.floor(ids.length*(1-share))];};

if(import.meta.url===`file://${process.argv[1]}`){
 const root=resolve(new URL('../',import.meta.url).pathname),id='a6e8f510-d27c-4776-95e6-3f7c5d3db2dc',file=resolve(root,'data',id+'.json');
 const p=JSON.parse(await readFile(file,'utf8')),base=p.revisions.at(-1);
 const profile=withNewestFirst(base.profile,{fromId:newestFromId(p.productCards)});validateHooks(profile.hooks,profile.hookData);
 console.log('fromId',profile.hookData.newest.fromId);
 if(process.argv.includes('--apply')){
  await mkdir(resolve(root,'data/backups'),{recursive:true});await copyFile(file,resolve(root,'data/backups',id+'.before-newest-first-r'+base.number+'-'+Date.now()+'.json'));
  const at=new Date().toISOString(),number=base.number+1;
  p.revisions.push({number,profile,createdAt:at,note:'כל התוצאות מסודרות מהחדש לישן (לפי מזהה WooCommerce)',changes:['hooks','hookData']});
  p.productCardsProfileHash=hash(profile);p.mongoPolicyDirty=true;p.updatedAt=at;
  (p.events||=[]).push({at,text:'חיפוש: מוצרים חדשים קודם (לפי מזהה WooCommerce)'});
  await createStore(resolve(root,'data')).save(p);console.log('saved revision',number);
 }
}
