import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {shipiPolicy} from './shipi-search-rules.mjs';
import {normalize} from '../core/core.mjs';
const folder=new URL('../reports/shipi-collection-search-2026-11-01/',import.meta.url);
const verification=JSON.parse(await readFile(new URL('verification.json',folder),'utf8'));
assert.ok(verification.publication,'Rules have not been published');
const policy=shipiPolicy({data:verification.profile.hookData,normalize});
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let apiKey,head;
try{await client.connect();const user=await client.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});apiKey=user.apiKey;head=await client.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'},{projection:{revision:1,digest:1}});assert.equal(head.digest,verification.publication.digest);}finally{await client.close();}
const headers={'Content-Type':'application/json','X-API-Key':apiKey,'X-Semantix-Preview':'dashboard'};
const report={at:new Date().toISOString(),revision:head.revision,digest:head.digest,previewHeader:true,searches:[],autocomplete:[],legacy:[],functionErrors:[]};
const save=()=>writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));
async function request(query,modern=true){
 for(let attempt=0;attempt<4;attempt++){
  const start=Date.now(),r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query,...(modern?{modern:true}:{}),limit:12}),signal:AbortSignal.timeout(120000)});
  const raw=await r.text(),tenant=r.headers.get('x-semantix-tenant');
  if((tenant!=='shipi@'+head.revision||r.status===502)&&attempt<3){console.log(JSON.stringify({query,status:r.status,tenant,retry:true}));await new Promise(resolve=>setTimeout(resolve,10000));continue;}
  assert.equal(r.status,200,query+' / '+raw.slice(0,100));assert.equal(tenant,'shipi@'+head.revision);return {body:JSON.parse(raw),tenant,ms:Date.now()-start};
 }
}
for(const query of ['מיקרופון קריוקי','מיקרופון לקריוקי','מיקרופונים לקריוקי','מיקרפון karaoke','מסכי מחשב','מסך מחשב','כיסויים','כיסויים עד 100000','מיקרופונים','אוזניות ומיקרופונים','גלאקסי ווטש','galaxy watch','גלקסי וואטש','galaxy watch9','גלקסי ווטש 9','אפל ווטש','Apple Watch Series 11','כיסוי אייפון 18','כיסוי אייפון 17','כיסוי אייפון 18 פרו','כבל סמסונג','מעמד לטאבלט','רינג תאורה','רמקול jbl','פוקו','zxqv999999']){
 const {body,tenant,ms}=await request(query),matches=body.products||body.matches||[];
 report.searches.push({query,tenant,total:body.total??body.pagination?.totalAvailable,returned:matches.length,ms,metadata:body.metadata,top:matches.slice(0,4).map(p=>({id:p.id,title:p.title||p.name,type:p.productType,matchQuality:p.matchQuality,models:p.specifications?.shipiSearch?.models}))});await save();console.log(JSON.stringify(report.searches.at(-1)));
 assert.ok(matches.length,'Empty results: '+query);if(body.metadata?.functionErrors?.length)report.functionErrors.push({query,errors:body.metadata.functionErrors});
 if(body.metadata?.closestFallback){assert.equal(body.metadata.fullMatch,false);assert.equal(body.metadata.alwaysResults,true);assert.ok(matches.every(p=>p.matchQuality==='alternative'));}
 else for(const p of matches)assert.ok(policy.accept(p,query),'Unwanted direct match: '+query+' / '+p.title);
 if(query==='כיסוי אייפון 17')assert.ok(matches[0].specifications.shipiSearch.models.includes('iphone17'),'Regular model first');
 if(query==='פוקו')assert.equal(matches[0].specifications.shipiSearch.kind,'phone');
 if(['גלאקסי ווטש','galaxy watch','גלקסי וואטש','אפל ווטש'].includes(query))assert.match(matches[0].productType,/שעונ|watch/i,'Watch devices first');
}
for(const query of ['מיקרופון קריוקי','מיקרופון לקריוקי','מסכי מחשב','כיסויים','אוזניות ומיקרופונים','גלאקסי ווטש','galaxy watch9','אפל ווטש','כיסוי אייפון 18','zxqv999999']){
 const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)}),rows=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'shipi@'+head.revision);assert.ok(Array.isArray(rows)&&rows.length,'Empty autocomplete: '+query);
 for(const p of rows)if(!policy.accept(p,query)||query==='zxqv999999')assert.equal(p.matchQuality,'alternative','Autocomplete alternatives: '+query);
 report.autocomplete.push({query,returned:rows.length,passed:true,top:rows.slice(0,3).map(p=>({id:p.id,title:p.title,matchQuality:p.matchQuality}))});await save();console.log(JSON.stringify(report.autocomplete.at(-1)));
}
for(const query of ['מיקרופון לקריוקי','מסכי מחשב','גלאקסי ווטש','zxqv999999']){
 const {body:rows}=await request(query,false);assert.ok(Array.isArray(rows)&&rows.length);for(const p of rows)if(query==='zxqv999999')assert.equal(p.matchQuality,'alternative');else assert.ok(policy.accept(p,query),'Legacy identity: '+query);report.legacy.push({query,returned:rows.length,passed:true});
}
report.identityChecksPassed=true;report.nonemptyChecksPassed=true;report.engineBudgetPending=report.functionErrors.length>0;report.passed=report.functionErrors.length===0;await save();assert.equal(report.functionErrors.length,0,'Hook errors: '+JSON.stringify(report.functionErrors));console.log(JSON.stringify({passed:true,revision:head.revision,searches:report.searches.length,autocomplete:report.autocomplete.length,legacy:report.legacy.length}));
