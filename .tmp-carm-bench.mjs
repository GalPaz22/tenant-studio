import fs from 'node:fs';
const D=process.env.DS;const {normalize}=await import(D+'/tenants/carmella/engine/core/core.mjs');
const p=JSON.parse(fs.readFileSync(D+'/tenants/carmella/profile.json')),s=JSON.parse(fs.readFileSync(D+'/tenants/carmella/snapshot.json'));
const src=fs.readFileSync('scripts/carmella-r25/policy.js','utf8');const pol=new Function(src+'\nreturn carmellaPolicy;')()({data:p.hookData,normalize});
const cards=s.productCards.map(pol.transform);const qs=fs.readFileSync(process.argv[2],'utf8').split('\n').filter(Boolean).slice(0,400);
let worst=[0,''],tot=0;for(const q of qs){const w=normalize(q).split(' ')[0].slice(0,3);const m=cards.filter(c=>normalize(c.title).includes(w)).slice(0,500);const t=performance.now();pol.rerank(m,q);const d=performance.now()-t;tot+=d;if(d>worst[0])worst=[d,q,m.length];}
console.log('avg ms',(tot/qs.length).toFixed(2),'worst',worst);
