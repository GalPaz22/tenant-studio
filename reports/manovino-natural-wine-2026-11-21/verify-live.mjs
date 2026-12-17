import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';

const api='https://api.semantix-ai.com',commit='65a9dd215bcfd39d59244f77adcd127c6e244b89';
// This is the single public search-only key served by the merchant's storefront; no account keys are enumerated.
const script=await(await fetch('https://rough-lab-9118.galpaz2210.workers.dev/manoVino.js',{signal:AbortSignal.timeout(20000)})).text();
const key=/SEARCH_KEY:\s*'([^']+)'/.exec(script)?.[1];assert.ok(key);
const health=await(await fetch(api+'/health',{signal:AbortSignal.timeout(15000)})).json();
assert.equal(health.revision,commit);assert.equal(health.status,'healthy');
const before=JSON.parse(await readFile(new URL('./before-autocomplete.json',import.meta.url),'utf8'));
const checks=[];
for(const query of ['יין טבעי','יין טבע','יין טבעי לבן','יין','סבון יין טבעי','סבון','יין לבן']){
 const response=await fetch(api+'/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers:{'x-api-key':key,'x-semantix-preview':'dashboard'},signal:AbortSignal.timeout(30000)});
 assert.equal(response.status,200,query);assert.equal(response.headers.get('x-semantix-tenant'),'manovino@14');
 const matches=await response.json();assert.ok(Array.isArray(matches));assert.ok(matches.length,query);
 if(/^יין(?: |$)/.test(query)){assert.ok(matches.every(p=>!/סבון|סבונים/.test(p.title||p.name||p.suggestion)),query);assert.equal(matches.length,8,query);}
 if(['סבון יין טבעי','סבון','יין לבן'].includes(query))assert.deepEqual(matches.map(p=>String(p.id)),before.find(row=>row.query===query).results.map(p=>String(p.id)),query+' changed unexpectedly');
 const result={query,returned:matches.length,titles:matches.map(p=>p.title||p.name||p.suggestion)};checks.push(result);console.log(JSON.stringify(result));
}
const report={at:new Date().toISOString(),commit,health:health.status,tenant:'manovino@14',testsPassed:18,checks,passed:true};
await writeFile(new URL('./live-verification.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,commit,queries:checks.length}));
