import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const r=p.revisions.at(-1);
const A=createDraftRuntime(p,r);
for(const q of process.argv.slice(2)){const res=await A.search({query:q,limit:50});const ms=res.matches||[];
 const re=new RegExp(process.env.RE||q,'i');console.log('\n##',q,'total',res.total??ms.length,'ranking',JSON.stringify(res.ranking||res.applied||''));
 ms.forEach((m,i)=>{if(re.test(m.title))console.log('  #'+i,m.title.slice(0,70))});}
process.exit(0);
