import 'dotenv/config';
import {readFile,writeFile} from 'node:fs/promises';
import {MongoClient} from 'mongodb';
import assert from 'node:assert/strict';
import {shipiSale} from './shipi-sale-search.mjs';

const folder=new URL('../reports/shipi-search-2026-11-18/',import.meta.url);
const verification=JSON.parse(await readFile(new URL('verification.json',folder),'utf8'));
assert.ok(verification.publication,'Publish before live verification');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
let apiKey,head;
try{await c.connect();const user=await c.db('users').collection('users').findOne({dbName:'shipi',apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});apiKey=user.apiKey;head=await c.db('shipi').collection('semantix_module').findOne({_id:'shipi:head'});assert.equal(head.digest,verification.publication.digest);}finally{await c.close();}
const headers={'Content-Type':'application/json','X-API-Key':apiKey,'X-Semantix-Preview':'dashboard'};
const regressions=['כיסוי אייפון 17','כיסוי אייפון 18','כיסוי אייפון 17 פרו','כיסוי שקוף 17 פרו','כיסוי כתום לאייפון 15','מגן מצלמה 26 אולטרה','מגן מצלמה S26 אולטרה','כבל 5 מטר','כבל סמסונג','מעמד לטאבלט','רינג תאורה','מקל סלפי','רמקול jbl','פוקו','xiaomi','רצועת אפל','כיסוי מקלדת לאייפד A16','מיקרופון לקריוקי','מסכי מחשב','גלאקסי ווטש','אפל ווטש','כיסוי מאג סייף','טאב S10 אולטרה','jbl extreme','מגן פרטיות אייפון 18 פרו'];
const promos=[...shipiSale.aliases,'BLACK FRIDAY','בלאק-פריידי','׳בלאק נובמבר׳'];
const recent=verification.recentQueries.filter(x=>typeof x.query==='string'&&x.query.length>1).slice(0,20).map(x=>x.query);
const planned=[...new Set([...promos,...regressions,...recent,'7290106564930','564930'])];
const report=process.argv.includes('--retry-failed')?JSON.parse(await readFile(new URL('live-verification.json',folder),'utf8')):{at:new Date().toISOString(),revision:head.revision,previewHeader:true,searches:[],autocomplete:[],passed:false};
assert.equal(report.revision,head.revision);
const queries=planned.filter(q=>!report.searches.some(x=>x.query===q&&x.passed));
const sourceIds=new Set(verification.sourceProducts.map(x=>String(x.id)));
const save=()=>writeFile(new URL('live-verification.json',folder),JSON.stringify(report,null,2));
// A module rebuild runs in the background; wait with a few read-only preview probes for this edition.
for(let attempt=0;attempt<12;attempt++){
 const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query:'בלאק נובמבר',modern:true,limit:24}),signal:AbortSignal.timeout(60000)});
 await r.arrayBuffer();console.log(JSON.stringify({stage:'load-edition',attempt,status:r.status,tenant:r.headers.get('x-semantix-tenant')}));if(r.headers.get('x-semantix-tenant')==='shipi@'+head.revision)break;
 if(attempt===11)throw Error('Server did not load the new revision');
 await new Promise(r=>setTimeout(r,5000));
}
for(const query of queries){
 report.searches=report.searches.filter(x=>x.query!==query);
 const start=Date.now();let response,body;
 try{
  response=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers,body:JSON.stringify({query,modern:true,limit:24}),signal:AbortSignal.timeout(60000)});
  body=await response.json();const matches=body.products||body.matches||[];
  assert.equal(response.status,200);assert.equal(response.headers.get('x-semantix-tenant'),'shipi@'+head.revision);
  assert.ok(!body.metadata?.functionErrors?.length,JSON.stringify(body.metadata.functionErrors));assert.ok(matches.length,'No products');
  if(promos.includes(query)){
   assert.equal(body.total??body.pagination?.totalAvailable,matches.length);
   assert.ok(matches.length>0&&matches.length<=sourceIds.size);
   assert.ok(matches.every(x=>sourceIds.has(String(x.id).split(':').pop())),'Product outside the live source category');
   assert.ok(matches.every(x=>!x.hidden&&['instock','onbackorder'].includes(x.stockStatus)),'Unavailable product');
   assert.ok(matches.every(x=>x.categories.includes(shipiSale.category)),'Wrong campaign');
   assert.equal(body.metadata?.llmUsed,false,'Campaign lookup must be deterministic');
  }
  if(query==='מגן מצלמה 26 אולטרה')assert.ok(matches.every(x=>x.specifications?.shipiSearch?.models.includes('galaxys26ultra')));
  if(['7290106564930','564930'].includes(query))assert.ok(matches.some(x=>String(x.id).split(':').pop()==='125077'),'SKU lookup lost its product');
  report.searches.push({query,passed:true,status:response.status,ms:Date.now()-start,total:body.total??body.pagination?.totalAvailable,phase:body.metadata?.phase,closestFallback:body.metadata?.closestFallback||false,top:matches.slice(0,3).map(x=>({id:x.id,title:x.title||x.name,categories:x.categories}))});
 }catch(e){report.searches.push({query,passed:false,status:response?.status,ms:Date.now()-start,error:e.message,metadata:body?.metadata});}
 console.log(JSON.stringify({...report.searches.at(-1),top:undefined}));await save();
}
for(const query of ['בלאק נובמבר','בלאק פריידי','מבצעים','black friday','כיסוי אייפון 17','כבל 5 מטר','פוקו']){
 if(report.autocomplete.some(x=>x.query===query&&x.passed))continue;
 report.autocomplete=report.autocomplete.filter(x=>x.query!==query);
 try{const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)});const b=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'shipi@'+head.revision);assert.ok(Array.isArray(b)&&b.length);if(promos.includes(query))assert.ok(b.every(x=>x.categories.includes(shipiSale.category)));report.autocomplete.push({query,returned:b.length,passed:true});}
 catch(e){report.autocomplete.push({query,passed:false,error:e.message});}await save();
}
const r=await fetch('https://shipi.co.il/?'+new URLSearchParams({s:'בלאק נובמבר',post_type:'product'}),{redirect:'manual',signal:AbortSignal.timeout(30000)});
report.wordpressRedirect={status:r.status,location:r.headers.get('location'),active:r.status===302&&r.headers.get('location')?.includes('/product-category/'+shipiSale.slug)};
await r.arrayBuffer();report.passed=report.searches.every(x=>x.passed)&&report.autocomplete.every(x=>x.passed);report.enginePassed=report.passed;report.endToEndPassed=report.enginePassed&&report.wordpressRedirect.active;await save();
console.log(JSON.stringify({passed:report.passed,revision:head.revision,searches:report.searches.length,autocomplete:report.autocomplete.length,wordpressRedirect:report.wordpressRedirect}));
assert.ok(report.passed,'See live-verification.json for failures');
