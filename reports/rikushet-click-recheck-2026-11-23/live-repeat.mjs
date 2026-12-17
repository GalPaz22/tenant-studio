import { MongoClient } from 'mongodb';
import { writeFile } from 'node:fs/promises';
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000,retryWrites:false});
try {
 await client.connect();
 const account=await client.db('users').collection('users').findOne({username:'rikushet'},{projection:{_id:0,apiKey:1,'credentials.siteConfig.selectors':1,'credentials.siteConfig.replace':1}});
 const db=client.db('rikushet');
 const count=await db.collection('products').countDocuments({});
 const gasProducts=await db.collection('products').find({$or:[{sku:{$in:['15158800001','15110800013']}},{id:{$in:['15158800001','15110800013']}}]},{projection:{_id:0,id:1,sku:1,name:1,title:1}}).limit(10).toArray();
 const response=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'content-type':'application/json','x-api-key':account.apiKey,'x-semantix-preview':'dashboard'},body:JSON.stringify({query:'כירת גז',modern:true,limit:24}),signal:AbortSignal.timeout(60000)});
 const b=await response.json();
 const out={at:new Date().toISOString(),catalogCount:count,gasProducts,selectors:account.credentials?.siteConfig?.selectors,httpStatus:response.status,tenant:response.headers.get('x-semantix-tenant'),status:b.status,total:b.total,metadata:b.metadata,products:(b.products||b.matches||[]).map(p=>({id:p.id,name:p.title||p.name}))};
 await writeFile(new URL('live-repeat.json',import.meta.url),JSON.stringify(out,null,2),{mode:0o600});console.log(JSON.stringify(out,null,2));
}finally{await client.close();}
