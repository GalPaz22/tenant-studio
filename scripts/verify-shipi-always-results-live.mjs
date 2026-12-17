import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {shipiPolicy} from './shipi-search-rules.mjs';
import {normalize} from '../core/core.mjs';
const folder=new URL('../reports/shipi-search-family-fallback-2026-11-01/',import.meta.url);
const verification=JSON.parse(await readFile(new URL('verification.json',folder),'utf8'));
assert.ok(verification.publication,'Rules have not been published');
const policy=shipiPolicy({data:verification.profile.hookData,normalize});
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let apiKey,head;
try{await client.connect();const user=await client.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});apiKey=user.apiKey;head=await client.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1,digest:1}});assert.equal(head.digest,verification.publication.digest);}finally{await client.close();}
const headers={'Content-Type':'application/json','X-API-Key':apiKey,'X-Semantix-Preview':'dashboard'};
const queries=['כיסוי אייפון 18','כיסוי אייפון 17','כיסוי אייפון 18 פרו','כיסוי אייפון 18 פרו מקס','כיסוי אייפון 18 רגיל','כיסוי אייפון 99 פרו','zxqv999999','סוני אוזניות קשת','פילים מעופפים','כבל 5 מטר','כיסוי מקלדת לאייפד A16','פוקו','כיסוי לאייפון 18 בלי ארנק'];
const report={at:new Date().toISOString(),revision:head.revision,digest:head.digest,previewHeader:true,searches:[],autocomplete:[]};
for(const query of queries){
 const start=Date.now(),r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query,modern:true,limit:12}),signal:AbortSignal.timeout(120000)});
 const raw=await r.text();if(!r.headers.get('content-type')?.includes('json'))throw Error(JSON.stringify({query,status:r.status,type:r.headers.get('content-type'),body:raw.slice(0,500)}));const body=JSON.parse(raw),matches=body.products||body.matches||[],tenant=r.headers.get('x-semantix-tenant');
 const result={query,tenant,status:r.status,total:body.total??body.pagination?.totalAvailable,returned:matches.length,ms:Date.now()-start,metadata:body.metadata,message:body.message,top:matches.slice(0,4).map(p=>({id:p.id,title:p.title||p.name,matchQuality:p.matchQuality,models:p.specifications?.shipiSearch?.models}))};report.searches.push(result);console.log(JSON.stringify(result));await writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));
 assert.equal(r.status,200,query);assert.equal(tenant,'shipi@'+head.revision,'Server has not loaded revision');assert.ok(!body.metadata?.functionErrors?.length,'Function failed: '+query);assert.ok(matches.length,'Empty results: '+query);
 if(body.metadata?.closestFallback){assert.equal(body.metadata.fullMatch,false);assert.equal(body.metadata.alwaysResults,true,'Engine deployment has not loaded');assert.ok(matches.every(p=>p.matchQuality==='alternative'));}
 else for(const p of matches)assert.ok(policy.accept(p,query),'Unwanted direct match: '+query+' / '+p.title);
 if(query==='כיסוי אייפון 18 רגיל')assert.equal(body.metadata?.alwaysResults,true,'Missing exact model must be an alternative');
 if(query==='כיסוי אייפון 17')assert.ok(matches[0].specifications.shipiSearch.models.includes('iphone17'),'Regular must rank first');
 if(query==='פוקו')assert.equal(matches[0].specifications.shipiSearch.kind,'phone');
}
for(const query of ['כיסוי אייפון 18','כיסוי אייפון 17','כיסוי אייפון 18 רגיל','כיסוי אייפון 18 פרו מקס','zxqv999999','כיסוי מקלדת לאייפד A16','כבל 5 מטר']){
 const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)});const body=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'shipi@'+head.revision);assert.ok(Array.isArray(body)&&body.length,'Empty autocomplete: '+query);
 for(const p of body)if(!policy.accept(p,query)||query==='zxqv999999')assert.equal(p.matchQuality,'alternative','Autocomplete must label alternatives');
 report.autocomplete.push({query,returned:body.length,passed:true,top:body.slice(0,3).map(p=>({id:p.id,title:p.title,matchQuality:p.matchQuality}))});console.log(JSON.stringify(report.autocomplete.at(-1)));
}
report.legacy=[];for(const query of ['כיסוי אייפון 18','zxqv999999']){
 const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query,limit:12}),signal:AbortSignal.timeout(120000)}),rows=await r.json();assert.equal(r.status,200);assert.ok(Array.isArray(rows)&&rows.length);if(query==='zxqv999999')assert.ok(rows.every(p=>p.matchQuality==='alternative'));report.legacy.push({query,returned:rows.length,passed:true});
}
report.passed=true;await writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,revision:head.revision,searches:report.searches.length,autocomplete:report.autocomplete.length}));
