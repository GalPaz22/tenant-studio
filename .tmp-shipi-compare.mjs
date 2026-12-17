import {readFile,writeFile} from 'node:fs/promises';
import {setup} from './.tmp-shipi-diag.mjs';
import {build} from './scripts/apply-shipi-tiers.mjs';
const [,,inFile,outFile]=process.argv;
const qs=JSON.parse(await readFile(inFile,'utf8')).slice(0,600);
const p=JSON.parse(await readFile('data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json','utf8'));
const tail=c=>c.slice(c.indexOf('const shipi=shipiPolicy(ctx);'));
const nb=build(p.revisions.at(-1).profile),ob=p.revisions.at(-1).profile;
console.log('rewriteQuery body same',tail(nb.hooks.rewriteQuery.code)===tail(ob.hooks.rewriteQuery.code),'transform body same',tail(nb.hooks.transformProduct.code)===tail(ob.hooks.transformProduct.code));
const A=await setup(),B=await setup(nb);
const out=[];const t0=Date.now();
for(const q of qs){const a=await A.run(q.query),b=await B.run(q.query);out.push({query:q.query,sessions:q.sessions,clicked:q.clicked,old:{rq:a.rq,n:a.list.length,top:a.list.slice(0,6).map(x=>x.title)},new:{rq:b.rq,n:b.list.length,top:b.list.slice(0,6).map(x=>x.title)}});}
console.log('ms per query',(Date.now()-t0)/qs.length/2);
await writeFile(outFile,JSON.stringify(out,null,1));A.hooks.close();B.hooks.close();
const changed=out.filter(x=>x.old.top.slice(0,3).join()!==x.new.top.slice(0,3).join());
console.log('changed top3',changed.length,'count changed',out.filter(x=>x.old.n!==x.new.n).length);
