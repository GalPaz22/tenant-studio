// usage: node lpairs.mjs <moduleDir> a/b ...   (local engine, boost-sorted like production)
import 'dotenv/config';import {MongoClient} from 'mongodb';
const args=process.argv.slice(2),dir=args.shift(),verbose=args.includes('-v');const pairs=args.filter(a=>!a.startsWith('-')).map(s=>s.split('/'));
const {createTenantSearch,createRowLoader}=await import(dir+'/tenants/carmella/search.mjs');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();const db=c.db('carmella');
const boosts=new Map();for await(const r of db.collection('products').find({boost:{$gt:0}},{projection:{id:1,boost:1}}))boosts.set(String(r.id),r.boost);
const search=createTenantSearch({loadRows:createRowLoader()});
const run=async query=>{const r=await search({collection:db.collection('products'),moduleStore:null,request:{query,limit:50}});return r.matches.map((p,i)=>({...p,i,b:boosts.get(String(p.id))||0})).sort((a,b)=>b.b-a.b||a.i-b.i);};
let same=0;for(const [a,b] of pairs){const A=await run(a),B=await run(b);const sb=new Set(B.map(p=>p.id));const both=A.filter(p=>sb.has(p.id)).length;const eq=both===A.length&&both===B.length;if(eq)same++;
 const top=(X)=>X.slice(0,6).map(p=>(p.matchQuality==='alternative'?'~':'')+p.title.slice(0,20)).join(' | ');
 console.log(`${eq?'=':'≠'} ${a} ${A.length}(${A.filter(p=>p.matchQuality==='alternative').length}alt) / ${b} ${B.length}(${B.filter(p=>p.matchQuality==='alternative').length}alt) shared ${both}`);
 if(verbose||!eq){console.log('   '+a+': '+top(A));console.log('   '+b+': '+top(B));}}
console.log(`\n${same}/${pairs.length} identical`);await c.close();process.exit(0);
