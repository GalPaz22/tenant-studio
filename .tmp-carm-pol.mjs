import fs from 'node:fs';
const D=process.env.DS;const {normalize}=await import(D+'/tenants/carmella/engine/core/core.mjs');
const p=JSON.parse(fs.readFileSync(D+'/tenants/carmella/profile.json'));
const src=fs.readFileSync('scripts/carmella-r25/policy.js','utf8');const pol=new Function(src+'\nreturn carmellaPolicy;')()({data:p.hookData,normalize});
for(const q of process.argv.slice(2))console.log(q,'→',pol.rewrite(q),'| norm',normalize(q));
// self-alias guard
const ra=p.hookData.catalogSearchRules.requestAliases;for(const [k,v] of Object.entries(ra)){const a=' '+normalize(k)+' ',b=' '+normalize(v)+' ';if(b.includes(a))console.log('SELF-CONTAINING',k,v);}
