import {readFile} from 'node:fs/promises';
import {createHookRunner,validateHooks} from '../core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from '../core/search-index.mjs';
const id='b553bbf7-58f9-4412-b0d9-9a11fad0697b';
const p=JSON.parse(await readFile(new URL('../data/'+id+'.json',import.meta.url),'utf8')),base=p.revisions.at(-1),profile=base.profile;
console.log('rev',base.number,'cards',p.productCards.length);
validateHooks(profile.hooks,profile.hookData);const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:id});
const products=p.productCards.map(c=>({...c}));
const index=buildSearchIndex(products,'b'),get=createIndexRetriever(products,{...profile},index);
for(const q of process.argv.slice(2)){const rq=await hooks.rewriteQuery(q);const r=get(rq);const list=await hooks.rerank(r.matches,rq);
 console.log('\n'+q,'->',rq,'n='+list.length);const by=new Map(r.matches.map(m=>[m.id,m]));
 for(const x of list.slice(0,8)){const m=typeof x==='string'?by.get(x):x;console.log('  ',m?.id,(m?.title||'').slice(0,60),'|',(m?.categories||[]).slice(0,3).join(','),m?.stockStatus);}}
hooks.close();
