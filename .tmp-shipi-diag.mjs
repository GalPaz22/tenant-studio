import {readFile} from 'node:fs/promises';
import {createHookRunner} from './core/tenant-hooks.mjs';
import {buildSearchIndex,createIndexRetriever} from './core/search-index.mjs';
import {applyRanking} from './core/ranking.mjs';
export async function setup(profileOverride){
 const p=JSON.parse(await readFile('data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json','utf8'));
 const profile=profileOverride||p.revisions.at(-1).profile;
 const hooks=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id});
 const products=await hooks.transformProducts(p.productCards.map(c=>({...c})));
 const index=buildSearchIndex(products,'diag'),get=createIndexRetriever(products,{...profile},index);
 const byId=new Map(products.map(x=>[String(x.id),x]));
 async function run(q){const rq=await hooks.rewriteQuery(q),r=get(rq),ranked=applyRanking(r.matches,profile.rankingRules,rq);const ids=await hooks.rerank(ranked.matches,rq);const list=ids.map(x=>byId.get(String(x.id??x))).filter(Boolean);return {q,rq,total:r.total,plan:r.plan,list};}
 return {p,profile,hooks,products,run,byId};
}
if(process.argv[2]){const s=await setup();for(const q of process.argv.slice(2)){const r=await s.run(q);console.log(`\n## ${q} → ${r.rq} total=${r.total} after=${r.list.length}`);for(const x of r.list.slice(0,6))console.log('  ',x.stockStatus,(x.specifications.shipiSearch?.kind||'')+'/'+x.productType,'|',x.title.slice(0,70));}s.hooks.close();}
