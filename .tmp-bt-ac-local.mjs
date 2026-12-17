import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';import {patch} from './.tmp-bt-nf.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const r=p.revisions.at(-1);
const r2=structuredClone(r);r2.profile.hooks.rerank.code=patch(r2.profile.hooks.rerank.code);
const {hash}=await import('./core/hash.mjs');const A=createDraftRuntime(p,r),B=createDraftRuntime({...p,productCardsProfileHash:hash(r2.profile)},r2);let n=0;
for(const q of process.argv.slice(2)){const a=(await A.suggest(q,{limit:8})).matches.map(x=>x.title),b=(await B.suggest(q,{limit:8})).matches.map(x=>x.title);
 if(a.slice(0,5).join()!==b.slice(0,5).join()){n++;console.log('\n##',q,'\n old',a.slice(0,5).map(s=>s.slice(0,45)),'\n new',b.slice(0,5).map(s=>s.slice(0,45)));}else console.log('==',q,'|',b.slice(0,2).map(s=>s.slice(0,40)).join(' / '));}
console.log('changed',n);process.exit(0);
