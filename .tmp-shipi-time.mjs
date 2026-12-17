import {readFile} from 'node:fs/promises';
import {setup} from './.tmp-shipi-diag.mjs';
import {build} from './scripts/apply-shipi-tiers.mjs';
const p=JSON.parse(await readFile('data/a6e8f510-d27c-4776-95e6-3f7c5d3db2dc.json','utf8'));
const qs=['apple','אפל','סמסונג','מגן','כיסוי','אייפון','magsafe','מגנט','מסך','otterbox','airpods','כיסוי לאייפון 17'];
for(const [name,prof] of [['old',undefined],['new',build(p.revisions.at(-1).profile)]]){
 const s=await setup(prof);
 for(const q of qs){const t=Date.now();try{const r=await s.run(q);console.log(name,q,r.list.length,Date.now()-t+'ms');}catch(e){console.log(name,q,'ERR',e.message,Date.now()-t+'ms');}}
 s.hooks.close();
}
