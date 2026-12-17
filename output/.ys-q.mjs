import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {storefrontDefaults} from '/Users/galpaz/Desktop/tenant-studio/core/takeover-control.mjs';
const project=JSON.parse(await readFile('/Users/galpaz/Desktop/tenant-studio/data/3f506890-504c-4878-93e8-6d832c4b3fb4.json','utf8'));
const {apiKey,endpoint}=await storefrontDefaults(project),base=new URL(endpoint).origin;
for(const query of process.argv.slice(2)){
 const t=Date.now(),r=await fetch(base+'/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':apiKey},body:JSON.stringify({query,modern:true,limit:20})});
 const data=await r.json().catch(()=>null),products=Array.isArray(data)?data:data?.products||[];
 console.log(`[${query}] ${r.status} ${Date.now()-t}ms tenant=${r.headers.get('x-semantix-tenant')} n=${products.length}\n  `+products.slice(0,20).map(p=>p.name||p.title).join('\n  '));
}
