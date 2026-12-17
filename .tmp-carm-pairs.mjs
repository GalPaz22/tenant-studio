import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const key=(await c.db('users').collection('users').findOne({dbName:'carmella',platform:'woocommerce'})).apiKey;await c.close();
const q=async query=>{const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':key,'X-Semantix-Preview':'dashboard'},body:JSON.stringify({query,modern:true,limit:50})});const b=await r.json();return {rev:r.headers.get('x-semantix-tenant'),m:b.products,md:b.metadata};};
const pairs=process.argv.slice(2).map(s=>s.split('/'));
for(const [a,b] of pairs){const A=await q(a),B=await q(b);const sa=new Set(A.m.map(p=>p.id)),sb=new Set(B.m.map(p=>p.id));const both=[...sa].filter(x=>sb.has(x)).length;
 console.log(`\n## ${a} ${A.m.length} (${A.m.filter(p=>p.matchQuality==='alternative').length}alt) vs ${b} ${B.m.length} (${B.m.filter(p=>p.matchQuality==='alternative').length}alt) | shared ${both} | ${A.rev}`);
 console.log('  '+a+':',A.m.slice(0,8).map(p=>(p.matchQuality==='alternative'?'~':'')+p.name.slice(0,22)).join(' | '));
 console.log('  '+b+':',B.m.slice(0,8).map(p=>(p.matchQuality==='alternative'?'~':'')+p.name.slice(0,22)).join(' | '));}
