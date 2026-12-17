import {readFileSync} from 'node:fs';
const s=readFileSync('exports/manovino-cdn/worker-upload/manoVino.js','utf8');
const key=s.match(/SEARCH_KEY\s*:\s*['"]([^'"]+)/)[1];
const qs=process.argv.slice(2);
for(const q of qs){const t=Date.now();const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':key},body:JSON.stringify({query:q,context:'wine store',modern:true,session_id:'qa_sync_check'})});
const j=await r.json();const list=j.products||j.results||j;console.log(q,r.status,Date.now()-t+'ms',(Array.isArray(list)?list:[]).slice(0,3).map(p=>(p.id||p._id)+' '+(p.name||p.title)));}
