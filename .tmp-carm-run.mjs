// usage: node run.mjs <moduleDir> [--prod] [--boost] queries...
import 'dotenv/config';import {MongoClient} from 'mongodb';
const args=process.argv.slice(2),dir=args.shift(),prod=args.includes('--prod'),boost=args.includes('--boost'),json=args.includes('--json');let qs=args.filter(a=>!a.startsWith('--'));
if(qs.length===1&&qs[0].endsWith('.txt'))qs=(await import('node:fs')).readFileSync(qs[0],'utf8').split('\n').map(s=>s.trim()).filter(Boolean);
const {createTenantSearch,createRowLoader}=await import(dir+'/tenants/carmella/search.mjs');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const db=c.db('carmella');
const boosts=new Map();if(boost)for await(const r of db.collection('products').find({boost:{$gt:0}},{projection:{id:1,boost:1}}))boosts.set(String(r.id),r.boost);
const search=createTenantSearch({loadRows:createRowLoader()});const out=[];
for(const query of qs){const t=Date.now();let r;try{r=await search({collection:db.collection('products'),moduleStore:prod?db.collection('semantix_module'):null,request:{query,limit:50}});}catch(e){console.log('ERR',query,e.message);continue;}
 let m=r.matches.map((p,i)=>({...p,i,b:boosts.get(String(p.id))||0}));if(boost)m=m.sort((a,b)=>b.b-a.b||a.i-b.i);
 out.push({query,n:m.length,ids:m.map(p=>p.id),titles:m.map(p=>(p.matchQuality==='alternative'?'~':'')+p.title)});
 if(!json){console.log(`\n## ${query} | rev ${r.metadata.revision} | ${m.length} | ${Date.now()-t}ms | ${r.metadata.route||''} llm=${r.metadata.llmUsed} closest=${!!r.metadata.closestFallback}`);m.slice(0,+process.env.TOP||20).forEach((p,i)=>console.log(i+1,p.id,p.b||'',p.matchQuality==='alternative'?'~':'',p.title));}}
if(json){if(process.env.OUT)(await import("node:fs")).writeFileSync(process.env.OUT,JSON.stringify(out));else console.log(JSON.stringify(out));}
await c.close();process.exit(0);
