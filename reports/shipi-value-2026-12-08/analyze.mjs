import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {writeFile} from 'node:fs/promises';
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI);
await c.connect();const db=c.db('shipi');
const DAY=864e5;
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const sid=r=>String(r.session_id||r.sessionId||'');
const at=r=>+new Date(r.timestamp||r.created_at);
const bot=r=>/bot\b|bot\/|crawl|spider|headless|lighthouse|facebookexternalhit|ahrefs|semrush/i.test(r.user_agent||'')||/^(studio|audit|test|preview)[-_:]|vis-test/i.test(sid(r));
const pid=v=>String(v??'').replace(/^woo_product_/,'').trim();
const all=async n=>db.collection(n).find({},{projection:{deliveredProducts:0,search_results:0,tier2_results:0}}).toArray();
const [Q,K,A,O]=await Promise.all(['queries','product_clicks','cart','checkout_events'].map(all));
const qd=await db.collection('queries').find({},{projection:{deliveredIds:1}}).toArray();const ids=new Map(qd.map(q=>[String(q._id),q.deliveredIds||[]]));
await c.close();
const END=Date.parse('2026-12-08T12:00:00Z');
const periods={
 native:{from:Date.parse('2026-10-21T11:15:00Z'),to:Date.parse('2026-10-22T08:45:00Z'),isQ:q=>!q.searchEngine,clickSrc:'woocommerce-shadow'},
 semantix:{from:Date.parse('2026-11-16T06:31:31Z'),to:END-DAY,isQ:q=>/^shipi@/.test(q.searchEngine||''),clickSrc:'inject'}
};
const orders=new Map();for(const o of O){if(o.event_type!=='checkout_completed'||!o.order_id)continue;if(/cancel|refund|fail|pending/i.test(o.status||''))continue;if(!orders.has(o.order_id))orders.set(o.order_id,o);}
const uniqO=[...orders.values()].filter(o=>!bot(o));
const res={};
for(const [name,p] of Object.entries(periods)){
 const qs=Q.filter(q=>p.isQ(q)&&at(q)>=p.from&&at(q)<p.to&&sid(q)&&!bot(q)&&norm(q.query));
 const searches=new Map();for(const q of qs.sort((a,b)=>at(a)-at(b))){const k=sid(q)+'|'+norm(q.query);if(!searches.has(k))searches.set(k,{s:sid(q),q:norm(q.query),t:at(q),zero:q.zero_results===true||(q.zero_results==null&&!(q.deliveredProducts?.length)&&false),raw:q});}
 // zero via deliveredProducts length for native (field projected away) -> refetch below
 const ks=K.filter(k=>k.source===p.clickSrc&&!bot(k)), as=A.filter(a=>!bot(a)), os=uniqO;
 const idx=(rows)=>{const m=new Map();for(const r of rows){const k=sid(r)+'|'+norm(r.search_query);if(!m.has(k))m.set(k,[]);m.get(k).push(r);}return m;};
 const Ki=idx(ks),Ai=idx(as),Oi=idx(os);
 let n=0,cl=0,ca=0,pu=0,rev=0;const buyers=new Set(),searchers=new Set(),clickers=new Set(),carters=new Set();const purchased=[];
 const within=(rows,t)=>(rows||[]).filter(r=>at(r)>=t-60e3&&at(r)-t<=DAY);
 for(const [k,s] of searches){n++;searchers.add(s.s);
  if(within(Ki.get(k),s.t).length){cl++;clickers.add(s.s);}
  if(within(Ai.get(k),s.t).length){ca++;carters.add(s.s);}
  const ob=within(Oi.get(k),s.t);if(ob.length){pu++;buyers.add(s.s);for(const o of ob){if(!purchased.some(x=>x.order_id===o.order_id)){purchased.push({order_id:o.order_id,total:+o.total_price||0,q:s.q,t:o.timestamp,items:(o.line_items||[]).map(i=>({id:pid(i.product_id),name:i.name,price:+i.price,qty:+i.quantity}))});}}}
 }
 rev=purchased.reduce((a,o)=>a+o.total,0);
 // site-wide orders in period (all orders, searched or not)
 const siteOrders=os.filter(o=>at(o)>=p.from&&at(o)<p.to+DAY);
 res[name]={from:new Date(p.from).toISOString(),to:new Date(p.to).toISOString(),days:(p.to-p.from)/DAY,searches:n,searchers:searchers.size,clickRate:cl/n,cartRate:ca/n,purchaseRate:pu/n,searcherClick:clickers.size/searchers.size,searcherCart:carters.size/searchers.size,searcherBuy:buyers.size/searchers.size,buyers:buyers.size,searchOrders:purchased.length,searchRevenue:rev,aov:rev/purchased.length,siteOrders:siteOrders.length,siteRevenue:siteOrders.reduce((a,o)=>a+(+o.total_price||0),0),
  zeroRate:qs.filter(q=>q.zero_results===true).length/qs.length,queriesRaw:qs.length};
 res[name].purchased=purchased;
 res[name].searchKeys=[...searches.values()].map(s=>({q:s.q,t:s.t,s:s.s}));
}
await writeFile('analysis.json',JSON.stringify(res,null,1));
for(const [k,v] of Object.entries(res)){const {purchased,searchKeys,...x}=v;console.log(k,JSON.stringify(x,null,1));}
