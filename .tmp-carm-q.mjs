import 'dotenv/config';import {MongoClient} from 'mongodb';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);await c.connect();
const apiKey=(await c.db('users').collection('users').findOne({dbName:'carmella',platform:'woocommerce'},{projection:{apiKey:1}})).apiKey;await c.close();
for(const q of process.argv.slice(2)){const r=await fetch('https://api.semantix-ai.com/search',{method:'POST',headers:{'Content-Type':'application/json','X-API-Key':apiKey},body:JSON.stringify({query:q,modern:true,limit:50})});const b=await r.json();const m=b.products||[];
console.log('##',q,m.length,r.headers.get('x-semantix-tenant'),JSON.stringify({route:b.metadata?.route,closest:b.metadata?.closestFallback,llm:b.metadata?.llmUsed}));console.log(m.slice(0,+process.env.TOP||12).map((p,i)=>(i+1)+'.'+(p.matchQuality==='alternative'?'~':'')+p.id+' '+String(p.title).replace(/\s+/g,' ').slice(0,40)).join(' | '));}
