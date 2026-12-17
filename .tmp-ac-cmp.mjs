import {readFile} from 'node:fs/promises';
const {createDraftRuntime:N}=await import('./runtime.mjs'),{createDraftRuntime:O}=await import('./.tmp-runtime-old.mjs');
const [,,id,...qs]=process.argv;const p=JSON.parse(await readFile('data/'+id+'.json','utf8'));const r=p.revisions.at(-1);
const A=O(structuredClone(p),r),B=N(p,r);let n=0;
for(const q of qs){const a=(await A.suggest(q,{limit:8})).matches.map(x=>x.title),b=(await B.suggest(q,{limit:8})).matches.map(x=>x.title);
 if(a.join()!==b.join()){n++;console.log('\n##',q,'\n old',a.slice(0,5).map(s=>s.slice(0,45)),'\n new',b.slice(0,5).map(s=>s.slice(0,45)));}else console.log('==',q);}
console.log('changed',n,'of',qs.length);process.exit(0);
