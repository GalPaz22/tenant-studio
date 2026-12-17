// Production /autocomplete for Yasha's key, the way the engine calls it.
import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {storefrontDefaults} from '../core/takeover-control.mjs';
const p=JSON.parse(await readFile(new URL('../data/3f506890-504c-4878-93e8-6d832c4b3fb4.json',import.meta.url),'utf8'));
const {apiKey,endpoint}=await storefrontDefaults(p),base=new URL(endpoint).origin;
for(const q of ['שרפ','מיטה','מגדל ל']){
 const t=Date.now(),r=await fetch(base+'/autocomplete?query='+encodeURIComponent(q),{headers:{'X-API-Key':apiKey,Origin:'https://yashas-wood.co.il'}});
 const body=await r.text();let rows;try{rows=JSON.parse(body);}catch{}
 console.log(`[${q}] ${r.status} ${Date.now()-t}ms tenant=${r.headers.get('x-semantix-tenant')||'-'} acao=${r.headers.get('access-control-allow-origin')||'-'} rows=${Array.isArray(rows)?rows.length:'?'} | ${Array.isArray(rows)?rows.slice(0,3).map(x=>x.name||x.suggestion).join(' | '):body.slice(0,120)}`);
}
const pre=await fetch(base+'/autocomplete?query=x',{method:'OPTIONS',headers:{Origin:'https://yashas-wood.co.il','Access-Control-Request-Method':'GET','Access-Control-Request-Headers':'x-api-key'}});
console.log('preflight',pre.status,pre.headers.get('access-control-allow-origin'),pre.headers.get('access-control-allow-headers'));
