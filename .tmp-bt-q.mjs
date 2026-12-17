import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const r=p.revisions.at(-1);
const A=createDraftRuntime(p,r);await A.search.ready?.();
const qs=process.argv.slice(2);
for(const q of qs){const t=Date.now();const res=await A.search({query:q,limit:10});
 console.log('\n##',q,res.plan?.mode||res.mode||'',res.route||'',JSON.stringify(res.debug||res.plan||{}).slice(0,200),Date.now()-t+'ms');
 for(const m of (res.matches||res.products||res.results||[]).slice(0,8))console.log('  ',(m.title||m.name||'').slice(0,70));}
process.exit(0);
