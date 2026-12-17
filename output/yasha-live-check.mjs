// After the Render deploy (and after the switch): does production answer Yasha's searches from the yashas-wood module?
// Reads the store's site key and endpoint the way the studio does; prints only headers and titles.
import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {storefrontDefaults} from '../core/takeover-control.mjs';
const project=JSON.parse(await readFile(new URL('../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json',import.meta.url),'utf8'));
const {apiKey,endpoint}=await storefrontDefaults(project),base=new URL(endpoint).origin;
const health=await fetch(base+'/health').then(r=>r.json()).catch(e=>({error:e.message}));
console.log('health',JSON.stringify(health).slice(0,300));
for(const query of ['מיטה','שרפרף','משלוח','0037']){
 const t=Date.now(),r=await fetch(base+'/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':apiKey},body:JSON.stringify({query,modern:true,limit:12})});
 const data=await r.json().catch(()=>null),products=Array.isArray(data)?data:data?.products||[];
 console.log(`[${query}] ${r.status} ${Date.now()-t}ms tenant=${r.headers.get('x-semantix-tenant')||'-'} decision=${r.headers.get('x-semantix-decision')||'-'} n=${products.length} | ${products.slice(0,3).map(p=>p.name||p.title).join(' | ')}`);
}
