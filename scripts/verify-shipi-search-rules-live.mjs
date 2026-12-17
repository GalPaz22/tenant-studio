import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {shipiPolicy} from './shipi-search-rules.mjs';
import {normalize} from '../core/core.mjs';
const folder=new URL('../reports/shipi-search-rules-2026-11-01/',import.meta.url);
const verification=JSON.parse(await readFile(new URL('verification.json',folder),'utf8'));
assert.ok(verification.publication,'Rules have not been published');
const policy=shipiPolicy({data:verification.profile.hookData,normalize});
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let apiKey,head;
try{await client.connect();const user=await client.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});apiKey=user.apiKey;head=await client.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1,digest:1}});assert.equal(head.digest,verification.publication.digest);}finally{await client.close();}
const headers={'Content-Type':'application/json','X-API-Key':apiKey,'X-Semantix-Preview':'dashboard'};
const queries=['כיסוי אייפון 17','כיסוי שקוף 17 פרו','כיסוי כתום לאייפון 15','ארנק אייפון 17','כיסוי מקלדת לאייפד A16','כבל 5 מטר','פוקו','xiaomi','רצועת אפל','כיסוי מקורי לאייפון 15 פרו מקס','אוטרבוקס','כיסוי מאג סייף','פאוור באנק','כבל סמסונג'];
const report={at:new Date().toISOString(),revision:head.revision,digest:head.digest,previewHeader:true,searches:[],autocomplete:[]};
for(const query of queries){
 const start=Date.now();const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query,modern:true,limit:12}),signal:AbortSignal.timeout(120000)});
 const body=await r.json(),matches=body.products||body.matches||[],tenant=r.headers.get('x-semantix-tenant');
 assert.equal(r.status,200,query);assert.equal(tenant,'shipi@'+head.revision,'Server did not load published revision');assert.ok(!body.metadata?.functionErrors?.length,'Function failed: '+query);assert.ok(matches.length,'Empty results: '+query);
 const req=policy.request(query);for(const p of matches)assert.ok(policy.accept(p,query,req),'Unwanted match: '+query+' / '+p.title);
 if(['פוקו','xiaomi'].includes(query))assert.equal(matches[0].specifications.shipiSearch.kind,'phone','Brand must lead with its own device');
 const result={query,tenant,total:body.total??body.pagination?.totalAvailable,ms:Date.now()-start,phase:body.metadata?.phase,llmUsed:body.metadata?.llmUsed,top:matches.slice(0,4).map(p=>({id:p.id,title:p.title||p.name}))};report.searches.push(result);console.log(JSON.stringify(result));
 await writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));
}
for(const query of ['כיסוי אייפון 17','כיסוי מקלדת לאייפד A16','כבל 5 מטר','פוקו']){
 const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)});const body=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'shipi@'+head.revision);assert.ok(Array.isArray(body)&&body.length);for(const p of body)assert.ok(policy.accept(p,query),'Unwanted autocomplete match: '+query+' / '+p.title);report.autocomplete.push({query,returned:body.length,passed:true});
}
report.passed=true;await writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,revision:head.revision,searches:report.searches.length,autocomplete:report.autocomplete.length}));
