import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';import {patch,patchRewrite,ALIASES} from './.tmp-bt-sw.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const r=p.revisions.at(-1);
const r2=structuredClone(r);r2.profile.hooks.rerank.code=patch(r2.profile.hooks.rerank.code);r2.profile.hooks.rewriteQuery.code=patchRewrite(r2.profile.hooks.rewriteQuery.code);Object.assign(r2.profile.queryAliases,ALIASES);
const {createHookRunner}=await import('./core/tenant-hooks.mjs');createHookRunner(r2.profile.hooks,r2.profile.hookData,{tenant:'check'});const {hash}=await import('./core/hash.mjs');const A=createDraftRuntime(p,r),B=createDraftRuntime({...p,productCardsProfileHash:hash(r2.profile)},r2);
const norm=s=>String(s||'').toLowerCase().replace(/[׳״'"’()\[\]\-–_.,:;!?\/|]+/g,' ').replace(/\s+/g,' ').trim();
let qs=process.argv.slice(2);
if(process.env.F){const rows=JSON.parse(await readFile(process.env.F,'utf8'));const c=new Map();for(const x of rows){const k=norm(x.query);if(k&&k.split(' ').length===1&&/^[a-zא-ת]{3,}$/.test(k))c.set(k,(c.get(k)||0)+1);}qs=[...c].sort((a,b)=>b[1]-a[1]).map(x=>x[0]);}
let n=0;const T=q=>Promise.race([q,new Promise(r=>setTimeout(()=>r({matches:[],timeout:1}),15000))]);
for(const q of qs){const a=(await T(A.search({query:q,limit:12}))).matches.map(x=>x.title),b=(await T(B.search({query:q,limit:12}))).matches.map(x=>x.title);
 if(a.slice(0,6).join()!==b.slice(0,6).join()){n++;console.log('\n##',q,'\n old',a.slice(0,5).map(s=>s.slice(0,42)),'\n new',b.slice(0,5).map(s=>s.slice(0,42)));}else if(!process.env.F)console.log('==',q,'|',b.slice(0,3).map(s=>s.slice(0,40)).join(' / '));}
console.log('\nchanged',n,'of',qs.length);process.exit(0);
