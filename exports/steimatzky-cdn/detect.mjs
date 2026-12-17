// Runs the studio's takeover detection for Steimatzky against the live site and writes the result beside this file
// (nothing is saved to the project or to production).
import {readFile,writeFile} from 'node:fs/promises';
const ROOT='/Users/galpaz/Desktop/tenant-studio';
const {detectTakeover}=await import(ROOT+'/core/search-takeover.mjs'),{fetchOrigin}=await import(ROOT+'/core/site-mirror.mjs');
const p=JSON.parse(await readFile(ROOT+'/data/319319f4-d92b-442c-a3c5-20e27c8e2060.json','utf8'));
async function fetchPage(url){
 let current=url;
 for(let i=0;i<5;i++){const r=await fetchOrigin(current,{accept:'text/html,application/xhtml+xml'});
  if(r.status>=300&&r.status<400&&r.headers.location){current=new URL(r.headers.location,current).href;continue;}
  return r.status===200?{status:200,text:r.body.toString('utf8'),url:current}:null;}
 return null;
}
const result=await detectTakeover({url:p.url,products:p.productCards,fetchPage,onEvent:async e=>console.log(e.type==='step'?`${e.ok?'✓':'✗'} ${e.name}: ${String(e.detail).slice(0,160)}`:'  '+e.text)});
await writeFile(new URL('./detected.json',import.meta.url),JSON.stringify(result.siteConfig,null,1));
console.log('warnings',result.report?.warnings);
