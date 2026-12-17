import 'dotenv/config';
import assert from 'node:assert/strict';
import {MongoClient} from 'mongodb';
import {readFile,writeFile} from 'node:fs/promises';
const folder='reports/rikushet-search-fix-2026-11-19',pub=JSON.parse(await readFile(folder+'/publication.json','utf8')),baseline=JSON.parse(await readFile(folder+'/baseline-live.json','utf8'));
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await c.connect();const u=await c.db('users').collection('users').findOne({username:'rikushet'},{projection:{apiKey:1}}),head=await c.db('rikushet').collection('semantix_module').findOne({_id:'rikushet:head'});
 assert.equal(head.digest,pub.publication.digest);const headers={'content-type':'application/json','x-api-key':u.apiKey,'x-semantix-preview':'dashboard'},API='https://api.semantix-ai.com',report={at:new Date().toISOString(),revision:head.revision,digest:head.digest,preview:true,searches:[],autocomplete:[],legacy:[]};
 const search=async(query,modern=true)=>{const start=Date.now(),r=await fetch(API+'/search',{method:'POST',headers,body:JSON.stringify({query,modern,limit:24}),signal:AbortSignal.timeout(60000)});assert.equal(r.status,200,query);return {body:await r.json(),tenant:r.headers.get('x-semantix-tenant'),ms:Date.now()-start};};
 let ready=false;for(let i=0;i<12;i++){const r=await search('תרמי');if(r.tenant==='rikushet@'+head.revision){ready=true;break;}console.log(JSON.stringify({waitingForRevision:head.revision,current:r.tenant}));await new Promise(r=>setTimeout(r,3000));}assert.equal(ready,true,'Running server has not loaded the new edition');
 for(const query of ['תרמי','טרמי','חולצה תרמית','מכנס תרמי','בקבוק תרמי','תרמי לנשים','תרמי גברים','ביגוד תרמי','שעון','טבע נאות','שק שינה','מוצילה','לדרמן','נעליים','פנס ראש','osprey','גז פלפל','תיק גב לואה','דרגות','שקיות חימום','צופים','lowa']){
  const r=await search(query),b=r.body,m=b.products||b.matches||[];assert.equal(r.tenant,'rikushet@'+head.revision);assert.ok(!b.metadata?.functionErrors?.length,query);assert.equal(b.metadata?.strictAlternatives,true);assert.ok(m.every(p=>!p.hidden&&p.matchQuality!=='alternative'));
  if(['תרמי','טרמי','ביגוד תרמי','תרמי לנשים','תרמי גברים'].includes(query)){assert.match(m[0]?.title||m[0]?.name||'',/חולצ/);assert.ok(m.slice(0,6).some(p=>/מכנס/.test(p.title||p.name)));assert.equal(b.metadata?.llmUsed,false);}
  if(['שעון','טבע נאות','שק שינה','חולצה תרמית','מכנס תרמי','לדרמן','נעליים','פנס ראש','osprey'].includes(query))assert.equal(b.metadata?.llmUsed,false,query);
  if(['דרגות','שקיות חימום','צופים','lowa'].includes(query))assert.equal(m.length,0,query);else assert.ok(m.length,query);
  if(query==='בקבוק תרמי')assert.ok(m.every(p=>/בקבוק/.test(p.title||p.name)));
  if(query==='תרמי לנשים')assert.ok(m.every(p=>/נשים|יוניסקס|יונסיקס|unisex/i.test(p.title||p.name)&&!/תרמיל|מיקרופליז/.test(p.title||p.name)));
  const row={query,tenant:r.tenant,total:b.total,returned:m.length,ms:r.ms,phase:b.metadata?.phase,llmUsed:b.metadata?.llmUsed,status:b.status,top:m.slice(0,8).map(p=>({id:p.id,title:p.title||p.name}))};report.searches.push(row);console.log(JSON.stringify(row));await writeFile(folder+'/live-verification.json',JSON.stringify(report,null,2));
 }
 for(const query of ['תרמי','טרמי','תרמי לנשים','בקבוק תרמי','שעון','טבע נאות','שק שינה','דרגות','שקיות חימום','צופים','lowa']){
  const r=await fetch(API+'/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers,signal:AbortSignal.timeout(60000)});assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),'rikushet@'+head.revision);const rows=await r.json();assert.ok(Array.isArray(rows));if(['תרמי','טרמי','תרמי לנשים'].includes(query))assert.match(rows[0]?.title||rows[0]?.name||'',/חולצ/);if(['דרגות','שקיות חימום','צופים','lowa'].includes(query))assert.equal(rows.length,0);report.autocomplete.push({query,total:rows.length,top:rows.slice(0,4).map(p=>p.title||p.name)});
 }
 for(const query of ['תרמי','שעון','דרגות']){const r=await search(query,false);assert.equal(r.tenant,'rikushet@'+head.revision);assert.ok(Array.isArray(r.body));if(query==='דרגות')assert.equal(r.body.length,0);else assert.ok(r.body.length);report.legacy.push({query,returned:r.body.length});}
 report.comparison=baseline.checks.filter(x=>['תרמי','שעון','טבע נאות','שק שינה','חולצה תרמית','מכנס תרמי'].includes(x.query)).map(x=>{const after=report.searches.find(y=>y.query===x.query);return {query:x.query,beforeMs:x.ms,afterMs:after.ms,beforePhase:x.phase,afterPhase:after.phase};});
 report.passed=true;await writeFile(folder+'/live-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,revision:head.revision,searches:report.searches.length,autocomplete:report.autocomplete.length,legacy:report.legacy.length,comparison:report.comparison},null,2));
}finally{await c.close();}
