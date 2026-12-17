// Read only: 14 days of Steimatzky searches whose term has a curated alternative (rev 33 and rev 42), by A/B arm.
//   node scripts/steimatzky-alt-revenue.mjs [days=14]
import 'dotenv/config';
import {readFile,writeFile} from 'node:fs/promises';
import {MongoClient} from 'mongodb';
import {proveSearchLinks,proveOrders} from '../core/rollout-report.mjs';
const days=Number(process.argv[2])||14,since=new Date(Date.now()-days*864e5);
const norm=s=>String(s||'').toLowerCase().replace(/[֑-ׇ"'׳״’”“`]/g,'').replace(/\s+/g,' ').trim();
const p=JSON.parse(await readFile(new URL('../data/319319f4-d92b-442c-a3c5-20e27c8e2060.json',import.meta.url),'utf8'));
const r42=p.revisions.at(-1).profile,r41=p.revisions.find(r=>r.number===41).profile;
const old=new Set(r41.scopedAliases.map(a=>norm(a.term)));
const REV33=['אליאס','אליאס משחק','משחק אליאס','alias','דיקסיט','dixit','ספלנדור','splendor','jujutsu kaisen','ג׳וג׳וטסו קאיסן','blue lock','attack on titan','berserk','death note','onyx storm','מר הפקרה','ספרים ברוסית','שם קוד','משחק שם קוד','שם קוד משחק'].map(norm);
const group=new Map();
for(const a of r42.scopedAliases){const k=norm(a.term);if(a.id.startsWith('alias-rev42-'))group.set(k,'rev42');}
for(const k of REV33)group.set(k,'rev33');
for(const k of Object.keys(r42.queryAliases)){const n=norm(k);if(!group.has(n)&&!old.has(n)&&Object.keys(r41.queryAliases).every(x=>norm(x)!==n))group.set(n,'rev42');}
const c=new MongoClient(process.env.MONGODB_URI);await c.connect();const db=c.db('steimatzky');
const win=extra=>({$or:[{timestamp:{$gte:since}},{timestamp:{$gte:since.toISOString()}}],...extra});
const proj={_id:0,session_id:1,visit_id:1,search_id:1,search_link:1,click_id:1,event_id:1,searchMode:1,card_path:1,order_id:1,items:1,event_type:1,total_price:1,query:1,search_query:1,timestamp:1,created_at:1,ab_tests:1,product_url:1,product_id:1,product_name:1,deliveredProducts:1,user_agent:1};
const rows=(n,x)=>db.collection(n).find(win(x)).project(proj).toArray();
const [queries,clicks,confirmed,orders]=await Promise.all([rows('queries',{session_id:{$ne:'studio-audit-20261014'}}),rows('product_clicks'),rows('tracking_events',{event_type:'add_to_cart_confirmed'}),rows('checkout_events',{event_type:'checkout_completed'})]);
await c.close();
const arm=r=>String(r.ab_tests?.semantix_takeover||'').startsWith('semantix')?'semantix':'native';
const bot=r=>/bot|crawl|spider|headless/i.test(r.user_agent||'');
const {proofs,searches}=proveSearchLinks({queries,clicks,confirmed});
const proven=proveOrders({orders,clicks,confirmed,proofs});
const make=()=>({searches:0,visitors:new Set(),withResults:0,clickers:new Set(),adders:new Set(),orders:0,revenue:0,items:[]});
const out={rev33:{semantix:make(),native:make()},rev42:{semantix:make(),native:make()}};
const termOf=new Map();
for(const q of queries){if(bot(q))continue;const g=group.get(norm(q.query));if(!g)continue;const b=out[g][arm(q)];b.searches++;b.visitors.add(q.session_id);if((q.deliveredProducts||[]).length)b.withResults++;if(q.search_id)termOf.set(q.search_id,{g,arm:arm(q),term:norm(q.query),session:q.session_id});}
for(const k of clicks){const t=termOf.get(k.search_id);if(t&&proofs.get(k)?.proven)out[t.g][t.arm].clickers.add(k.session_id);}
for(const a of confirmed){const t=termOf.get(a.search_id);if(t&&proofs.get(a)?.proven)out[t.g][t.arm].adders.add(a.session_id);}
const lines=[];
for(const [o,pr] of proven){if(pr.typed)continue;for(const it of pr.items){const t=termOf.get(it.search_id);if(!t)continue;const b=out[t.g][t.arm];b.orders++;b.revenue+=it.value||0;b.items.push({term:t.term,name:it.name||it.id,value:it.value});}}
const fmt=b=>({searches:b.searches,visitors:b.visitors.size,pctWithResults:b.searches?Math.round(100*b.withResults/b.searches):0,clickers:b.clickers.size,adders:b.adders.size,provenOrderItems:b.orders,provenRevenue:Math.round(b.revenue*100)/100});
const res={days,terms:{rev33:[...group].filter(([,g])=>g==='rev33').length,rev42:[...group].filter(([,g])=>g==='rev42').length},totalSearches:queries.length,orders:orders.length,provenOrders:[...proven.values()].filter(x=>!x.typed).length,rev33:{semantix:fmt(out.rev33.semantix),native:fmt(out.rev33.native)},rev42:{semantix:fmt(out.rev42.semantix),native:fmt(out.rev42.native)},topTerms:{}};
for(const g of ['rev33','rev42']){const m=new Map();for(const q of queries){if(bot(q)||group.get(norm(q.query))!==g)continue;const k=norm(q.query);const o=m.get(k)||{v:new Set()};o.v.add(q.session_id);m.set(k,o);}res.topTerms[g]=[...m].map(([t,o])=>({t,v:o.v.size})).sort((a,b)=>b.v-a.v).slice(0,15);}
res.sampleOrders=[...out.rev33.semantix.items,...out.rev33.native.items,...out.rev42.semantix.items,...out.rev42.native.items].slice(0,25);
await writeFile(new URL('../reports/steimatzky-alt-revenue-2026-11-22.json',import.meta.url),JSON.stringify(res,null,2));
console.log(JSON.stringify(res,null,1));
