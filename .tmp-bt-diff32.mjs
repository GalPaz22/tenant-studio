import {readFile} from 'node:fs/promises';import {createHookRunner} from './core/tenant-hooks.mjs';import {patchRewrite} from './.tmp-bt-rb32.mjs';
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const hooks=p.revisions.at(-1).profile.hooks;
const a=createHookRunner(hooks,{},{tenant:p.id});const b=createHookRunner({...hooks,rewriteQuery:{...hooks.rewriteQuery,code:patchRewrite(hooks.rewriteQuery.code)}},{},{tenant:p.id});
const qs=JSON.parse(await readFile(process.argv[2],'utf8'));let n=0;
for(const {query} of qs){const x=await a.rewriteQuery(query),y=await b.rewriteQuery(query);if(x!==y){n++;console.log(JSON.stringify(query),':',JSON.stringify(x),'→',JSON.stringify(y));}}
console.log('changed',n,'of',qs.length);process.exit(0);
