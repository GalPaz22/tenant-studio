import 'dotenv/config';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {MongoClient} from 'mongodb';
import {normalize} from '../core/core.mjs';

const folder=new URL('../reports/steimatzky-orthography-2026-11-02/',import.meta.url),catalog=JSON.parse(await readFile(new URL('catalog-verification.json',folder),'utf8'));
const health=await (await fetch('https://api.semantix-ai.com/health',{signal:AbortSignal.timeout(15000)})).json();
if(process.env.STEIMATZKY_EXPECT_COMMIT)assert.ok(health.revision.startsWith(process.env.STEIMATZKY_EXPECT_COMMIT),'Waiting for engine deployment: '+health.revision);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000,readPreference:'secondaryPreferred'});let key;
try{await c.connect();key=(await c.db('users').collection('users').findOne({dbName:'steimatzky'},{projection:{apiKey:1}})).apiKey;}finally{await c.close();}
const headers={'Content-Type':'application/json','X-API-Key':key,'X-Semantix-Preview':'dashboard'},brief=p=>({id:p.id,title:p.title||p.name,stockStatus:p.stockStatus});
const report={at:new Date().toISOString(),engineRevision:health.revision,profileRevision:catalog.revision,search:[],autocomplete:[],regressions:[]};
const target='online:iw:IL:010500295',probes=['אישה בורחת מבשורה','אשה בורחת מבשורה','אישה בורחת','אשה בורחת','אישה בורחת מיבשורה'];
for(const query of probes)for(const endpoint of ['search','fast-search']){
  const start=Date.now(),r=await fetch('https://api.semantix-ai.com/'+endpoint,{method:'POST',headers,body:JSON.stringify({query,modern:true,limit:12}),signal:AbortSignal.timeout(60000)}),b=await r.json(),matches=b.products||b.matches||b;
  assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'steimatzky@'+catalog.revision);assert.equal(matches[0]?.id,target,endpoint+': '+query);
  if(query.startsWith('אישה'))assert.equal(b.metadata.llmUsed,false);
  const row={query,endpoint,total:b.total,ms:Date.now()-start,tenant:r.headers.get('x-semantix-tenant'),metadata:b.metadata,top:matches.slice(0,3).map(brief)};report.search.push(row);console.log(JSON.stringify({query,endpoint,total:b.total,phase:b.metadata?.phase,ms:row.ms}));
}
const variants=catalog.variants.filter(v=>!v.beforeFound&&v.afterFound&&v.spelling?.source==='catalog-orthography').slice(0,8);
for(const {query,title,id} of [...probes.map(query=>({query,id:target})),...variants,{query:'אשה בלי רשיון',title:'אישה בלי רישיון'}]){
  const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)}),matches=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'steimatzky@'+catalog.revision);assert.ok(Array.isArray(matches));assert.ok(matches.some(p=>id?p.id===id:normalize(p.title||p.name)===normalize(title)),query);
  report.autocomplete.push({query,tenant:r.headers.get('x-semantix-tenant'),returned:matches.length,top:matches.slice(0,3).map(brief)});console.log(JSON.stringify({query,endpoint:'autocomplete',returned:matches.length}));
}
for(const query of ['לגו','קטאן','harry potter','מנגה','קלפים ללא גבולות']){
  const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)}),matches=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'steimatzky@'+catalog.revision);assert.ok(matches.length);report.regressions.push({query,returned:matches.length,top:matches.slice(0,3).map(brief)});
}
report.passed=true;await writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,engineRevision:report.engineRevision,search:report.search.length,autocomplete:report.autocomplete.length,regressions:report.regressions.length}));
