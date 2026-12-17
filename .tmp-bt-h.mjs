import {readFile} from 'node:fs/promises';import {createHookRunner} from './core/tenant-hooks.mjs';import {patch,patchRewrite} from './.tmp-bt-sw.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const pr=structuredClone(p.revisions.at(-1).profile);
pr.hooks.rewriteQuery.code=patchRewrite(pr.hooks.rewriteQuery.code);
const h=createHookRunner(pr.hooks,pr.hookData,{tenant:'x'});
for(const q of ['primer','premium bass','bace'])console.log(q,'->',await h.rewriteQuery(q).catch(e=>'ERR '+e.message));process.exit(0);
