import 'dotenv/config';
import {writeFile,mkdir} from 'node:fs/promises';
import {MongoClient} from 'mongodb';

// Read-only check of the customer's saved layouts against all live result pages.
// The preview header keeps diagnostic searches out of shopper analytics.
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await client.connect();
 const store=await client.db('users').collection('users').findOne({dbName:'yashas-wood','semantix.enabled':true},{projection:{apiKey:1}});
 if(!store?.apiKey)throw Error('Storefront identity unavailable');
 const rules=await client.db('control_plane').collection('rules').find({dbName:'yashas-wood',status:'active',merchantQuery:{$type:'string'}}).toArray();
 const rows=await client.db('yashas-wood').collection('products').find({},{projection:{_id:1,id:1,name:1,hidden:1,notInStore:1,catalog_visibility:1,status:1,stockStatus:1,stock_status:1}}).toArray();
 const byId=new Map();for(const row of rows)for(const id of [row._id,row.id].filter(id=>id!=null))byId.set(String(id),row);
 const resolve=p=>[p._id,p.id].filter(id=>id!=null).flatMap(id=>[String(id),String(id).split(':').pop()]).map(id=>byId.get(id)).find(Boolean);
 const base=process.env.SEARCH_SERVICE_URL||'https://api.semantix-ai.com';
 const health=await fetch(new URL('/health',base),{signal:AbortSignal.timeout(10000)}).then(r=>r.json());
 const publicationResponse=await fetch(new URL('/rules/publication',base),{headers:{'x-api-key':store.apiKey},signal:AbortSignal.timeout(10000)});
 const publication=publicationResponse.ok?await publicationResponse.json():{available:false,status:publicationResponse.status};
 const results=[];
 for(const rule of rules){
  const response=await fetch(new URL('/search',base),{method:'POST',headers:{'content-type':'application/json','x-api-key':store.apiKey,'x-semantix-preview':'dashboard'},body:JSON.stringify({query:rule.merchantQuery,modern:true,limit:5}),signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw Error('Search returned '+response.status);
  let body=await response.json(),products=[...body.products],pages=1;
  while(body.pagination?.nextToken&&pages<20){
   const url=new URL('/search/load-more',base);url.searchParams.set('token',body.pagination.nextToken);url.searchParams.set('limit','5');
   const next=await fetch(url,{headers:{'x-api-key':store.apiKey,'x-semantix-preview':'dashboard'},signal:AbortSignal.timeout(60000)});
   if(!next.ok)throw Error('Pagination returned '+next.status);body=await next.json();products.push(...body.products);pages++;
  }
  const delivered=products.map(p=>String(resolve(p)?._id||''));
  const excluded=rule.patch.excludedProductIds||[],excludedFound=delivered.filter(id=>excluded.includes(id));
  const expected=(rule.patch.pinnedResults?.[0]?.productIds||[]).filter(id=>{const row=byId.get(String(id));return row&&row.hidden!==true&&row.notInStore!==true&&row.catalog_visibility!=='hidden'&&(!row.status||['ACTIVE','active','publish','published'].includes(row.status))&&((row.stockStatus||row.stock_status)!=='outofstock'||delivered.includes(String(row._id)));});
  const orderMatches=expected.every((id,i)=>delivered[i]===String(id));
  results.push({query:rule.merchantQuery,savedAt:rule.updatedAt,engine:response.headers.get('x-semantix-tenant'),pages,products:products.length,expectedPins:expected.length,orderMatches,excludedFound,duplicates:delivered.length-new Set(delivered).size,first:products.slice(0,4).map(p=>p.name||p.title),pass:orderMatches&&!excludedFound.length&&delivered.every(Boolean)&&new Set(delivered).size===delivered.length});
 }
 const automaticActivation=health.features?.queryLayoutDatabases?.includes('yashas-wood')===true;
 const report={checkedAt:new Date().toISOString(),revision:health.revision,automaticActivation,publication,results,pass:automaticActivation&&results.length>0&&results.every(r=>r.pass)};
 await mkdir('reports/yasha-dashboard-order-2026-11-29',{recursive:true});
 await writeFile('reports/yasha-dashboard-order-2026-11-29/live.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));
 process.exitCode=report.pass?0:1;
}finally{await client.close();}
