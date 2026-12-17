import 'dotenv/config';
import {readFile} from 'node:fs/promises';
import {refreshLiveFields} from './existing-client.mjs';
const p=JSON.parse(await readFile('data/2b3f29d3-1caf-4193-a527-d7da17bbae85.json','utf8'));
const snap=new Map(p.catalog.products.map(x=>[String(x.id),structuredClone(x)]));
await refreshLiveFields(p);const cnt={},ex={};
for(const x of p.catalog.products){const o=snap.get(String(x.id));if(!o)continue;for(const k of ['price','regularPrice','stockStatus','hidden','status','url','image','categories','collections']){if(JSON.stringify(o[k])!==JSON.stringify(x[k])){cnt[k]=(cnt[k]||0)+1;ex[k]??=[o[k],x[k]];}}}
console.log(cnt);console.log(JSON.stringify(ex,null,1).slice(0,1500));
const st={};for(const x of p.catalog.products){const o=snap.get(String(x.id));if(o&&o.stockStatus!==x.stockStatus){const k=o.stockStatus+'→'+x.stockStatus+(x.hidden?' (hidden)':'');st[k]=(st[k]||0)+1;}}console.log(st);
const hid={};for(const x of p.catalog.products){const o=snap.get(String(x.id));if(o&&o.hidden!==x.hidden){const k=o.hidden+'→'+x.hidden;hid[k]=(hid[k]||0)+1;}}console.log(hid);
const crawl=JSON.parse(await (await import('node:fs/promises')).readFile('/private/tmp/claude-501/s/489205505379/scratchpad/crawl.json','utf8'));
const byId=new Map(p.catalog.products.map(x=>[String(x.id),x]));
const bad=crawl.found.filter(([id])=>!byId.get(id)||byId.get(id).hidden);console.log('site-listed hidden or missing after refresh',bad.length,bad.slice(0,10));
console.log('shown after',p.catalog.products.filter(x=>!x.hidden).length,'cards',p.productCards.length,'shown cards',p.productCards.filter(x=>!x.hidden).length);
