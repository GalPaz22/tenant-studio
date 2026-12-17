import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const rev=p.revisions.at(-1);
const A=createDraftRuntime(p,rev);await A.search.ready?.();
for(const q of process.argv.slice(2)){const t=Date.now();const res=await A.search({query:q,limit:10});const m=res.matches||res.products||[];console.log('##',q,'|',res.metadata?.phase,m.length,Date.now()-t+'ms |',m.slice(0,5).map(x=>x.title).join(' || '));}
process.exit(0);
