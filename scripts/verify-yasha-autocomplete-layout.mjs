import 'dotenv/config';
import {mkdir,writeFile} from 'node:fs/promises';
import {MongoClient} from 'mongodb';

// Read-only verification: autocomplete and full search share the saved layouts.
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
try{
 await client.connect();
 const user=await client.db('users').collection('users').findOne({dbName:'yashas-wood','semantix.enabled':true},{projection:{apiKey:1}});
 if(!user?.apiKey)throw Error('Storefront identity unavailable');
 const rules=await client.db('control_plane').collection('rules').find({dbName:'yashas-wood',status:'active',merchantQuery:{$type:'string'}}).toArray();
 const rows=await client.db('yashas-wood').collection('products').find({},{projection:{_id:1,id:1,hidden:1,notInStore:1,catalog_visibility:1,status:1,stockStatus:1,stock_status:1}}).toArray();
 const byId=new Map();for(const row of rows)for(const id of [row._id,row.id].filter(x=>x!=null))byId.set(String(id),row);
 const resolve=p=>[p._id,p.id].filter(x=>x!=null).flatMap(x=>[String(x),String(x).split(':').pop()]).map(x=>byId.get(x)).find(Boolean);
 const base=process.env.SEARCH_SERVICE_URL||'https://api.semantix-ai.com',headers={'x-api-key':user.apiKey,'x-semantix-preview':'dashboard'};
 const health=await fetch(new URL('/health',base),{signal:AbortSignal.timeout(10000)}).then(r=>r.json());
 const results=[];
 for(const rule of rules){
  const fullResponse=await fetch(new URL('/search',base),{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify({query:rule.merchantQuery,modern:true,limit:50}),signal:AbortSignal.timeout(60000)});
  if(!fullResponse.ok)throw Error('Full search returned '+fullResponse.status);
  const full=await fullResponse.json(),fullIds=new Set(full.products.map(p=>String(resolve(p)?._id||'')));
  const expected=(rule.patch.pinnedResults?.[0]?.productIds||[]).map(String).filter(id=>{
   const row=byId.get(id);return row&&row.hidden!==true&&row.notInStore!==true&&row.catalog_visibility!=='hidden'&&(!row.status||['ACTIVE','active','publish','published'].includes(row.status))&&((row.stockStatus||row.stock_status)!=='outofstock'||fullIds.has(id));
  });
  for(const limit of [8,24]){
   const url=new URL('/autocomplete',base);url.searchParams.set('query',rule.merchantQuery);url.searchParams.set('limit',String(limit));
   const response=await fetch(url,{headers,signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error('Autocomplete returned '+response.status);
   const products=await response.json();if(!Array.isArray(products))throw Error('Unexpected autocomplete response');
   const ids=products.map(p=>String(resolve(p)?._id||'')),pins=expected.slice(0,limit);
   const orderMatches=pins.every((id,i)=>ids[i]===id),excludedFound=ids.filter(id=>(rule.patch.excludedProductIds||[]).includes(id));
   const shape=products.every(p=>p.source==='products'&&typeof p.suggestion==='string'&&p.suggestion===p.name);
   results.push({query:rule.merchantQuery,limit,engine:response.headers.get('x-semantix-tenant'),products:products.length,expectedPins:pins.length,orderMatches,excludedFound,shape,first:products.slice(0,3).map(p=>p.name),pass:orderMatches&&!excludedFound.length&&shape&&products.length<=limit&&ids.every(Boolean)&&new Set(ids).size===ids.length});
  }
 }
 const report={checkedAt:new Date().toISOString(),revision:health.revision,results,pass:results.length>0&&results.every(r=>r.pass)};
 await mkdir('reports/yasha-autocomplete-layout-2026-11-30',{recursive:true});
 await writeFile('reports/yasha-autocomplete-layout-2026-11-30/live.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report,null,2));process.exitCode=report.pass?0:1;
}finally{await client.close();}
