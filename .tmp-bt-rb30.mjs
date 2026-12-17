import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
import {createHookRunner} from './core/tenant-hooks.mjs';import {createDraftRuntime} from './runtime.mjs';import {hash} from './core/hash.mjs';
export function patchRewrite(code){
  assert.ok(code.includes('/*english-words-1208*/')&&!code.includes('/*russian-1209*/'));
  return code.replace("  return q.trim();\n}", "  /*russian-1209*/\n  var ru = { 'ראשן': 'ראשיין', 'ראשין': 'ראשיין', 'רשיין': 'ראשיין', 'רשין': 'ראשיין', 'רשן': 'ראשיין', 'ראשאן': 'ראשיין', 'רשאן': 'ראשיין', 'ראשיאן': 'ראשיין', 'רושן': 'ראשיין', 'russain': 'russian', 'rusian': 'russian', 'russin': 'russian', 'rushan': 'russian', 'rusain': 'russian' };\n  q = q.replace(/(\\s)([^\\s]+)(?=\\s)/g, function (m, sp, w) { return typeof ru[w] === 'string' ? sp + ru[w] : m; });\n  return q.trim();\n}");
}
if(import.meta.url===`file://${process.argv[1]}`){
const p=JSON.parse(await readFile('data/b553bbf7-58f9-4412-b0d9-9a11fad0697b.json','utf8'));const base=p.revisions.at(-1);
const profile=structuredClone(base.profile);profile.hooks.rewriteQuery={...profile.hooks.rewriteQuery,code:patchRewrite(profile.hooks.rewriteQuery.code)};
const h=createHookRunner(profile.hooks,profile.hookData,{tenant:p.id});
for(const q of ['ראשן בייס','ראשן','רשיין בייס','russain base','ראשון','primer','ראש להחלקת הבייס','בייס ראשן'])console.log(q,'→',await h.rewriteQuery(q));
h.close?.();
const rev={...base,number:31,profile};p.revisions.push(rev);p.productCardsProfileHash=hash(profile);
const A=createDraftRuntime(p,rev);await A.search.ready?.();
for(const q of process.argv.slice(2)){const res=await A.search({query:q,limit:10});const m=res.matches||res.products||[];console.log('##',q,m.length,m.slice(0,4).map(x=>x.title));}
process.exit(0);}
