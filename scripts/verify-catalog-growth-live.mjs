import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const queries={shipi:['רינג תאורה','מעמד לטאבלט','כבל סמסונג'],carmella:['קמח ללג','עוגיות ללג','תבלינים','סלרי','מיץ תפוזים','ירקות למרק']};
const expectedTag=q=>'קבוצת חיפוש: '+({'קמח ללג':'קמח ללא גלוטן','עוגיות ללג':'עוגיות ללא גלוטן'}[q]||q);
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:8000});
const report={at:new Date().toISOString(),searches:[]};
try{
 await c.connect();
 for(const [slug,list]of Object.entries(queries)){
  const user=await c.db('users').collection('users').findOne({dbName:slug,apiKey:{$type:'string',$ne:''}},{projection:{apiKey:1}});
  const head=await c.db(slug).collection('semantix_module').findOne({_id:slug+':head'},{projection:{revision:1}});
  assert.ok(user?.apiKey);
  for(const query of list){
   const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':user.apiKey},body:JSON.stringify({query,modern:true,limit:12}),signal:AbortSignal.timeout(90000)});
   assert.equal(r.status,200,slug+' '+query);
   const body=await r.json(),products=body.products||body.matches||[];
   const tenant=r.headers.get('x-semantix-tenant');
   assert.equal(tenant,slug+'@'+head.revision,'Production has not loaded the new revision');
   assert.ok(products.length,'No results for '+query);
   assert.ok(products.every(p=>p.tags?.includes(expectedTag(query))),'A result does not satisfy the new product predicate');
   assert.ok(!body.metadata?.functionErrors?.length,'Tenant function failed');
   const result={slug,query,tenant,total:body.total??body.pagination?.totalAvailable,returned:products.length,phase:body.metadata?.phase,top:products.slice(0,4).map(p=>({id:p.id,title:p.title||p.name}))};
   report.searches.push(result);console.log(JSON.stringify(result));
  }
  const query=list[0];
  const r=await fetch('https://api.semantix-ai.com/autocomplete?'+new URLSearchParams({query,limit:'8'}),{headers:{'X-API-Key':user.apiKey},signal:AbortSignal.timeout(60000)});
  const body=await r.json();assert.equal(r.status,200);assert.equal(r.headers.get('x-semantix-tenant'),slug+'@'+head.revision);
  assert.ok(Array.isArray(body)&&body.length&&body.every(p=>p.tags?.includes(expectedTag(query))),'Autocomplete did not apply the tenant predicate');
 }
 report.passed=true;
 await writeFile(resolve('reports/catalog-growth-2026-10-31/live-verification.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({passed:true,liveSearches:report.searches.length,autocompleteChecks:2}));
}finally{await c.close();}
