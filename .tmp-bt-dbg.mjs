import {readFile} from 'node:fs/promises';import {createDraftRuntime} from './runtime.mjs';import {patch,patchRewrite,ALIASES} from './.tmp-bt-sw.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const r2=structuredClone(p.revisions.at(-1));
r2.profile.hooks.rerank.code=patch(r2.profile.hooks.rerank.code);r2.profile.hooks.rewriteQuery.code=patchRewrite(r2.profile.hooks.rewriteQuery.code);Object.assign(r2.profile.queryAliases,ALIASES);
const {hash}=await import('./core/hash.mjs');const B=createDraftRuntime({...p,productCardsProfileHash:hash(r2.profile)},r2);
for(const q of process.argv.slice(2)){const res=await B.search({query:q,limit:6});console.log(q,JSON.stringify({...res,matches:res.matches.map(m=>m.title)}).slice(0,900));}
process.exit(0);
