import {createRequire} from 'module';import fs from 'fs';
const require=createRequire('/Users/galpaz/Desktop/dashboard-server/');
const {MongoClient}=require('mongodb');require('dotenv').config({path:'/Users/galpaz/Desktop/dashboard-server/.env'});
const c=await new MongoClient(process.env.MONGODB_URI).connect();const db=c.db('garmin');
const START=new Date('2026-10-31T22:00:00Z'),PRE=new Date('2026-10-24T14:51:00Z'),NOW=new Date(),B0=new Date(PRE-14*864e5),H=24*36e5;
const sid=d=>d.session_id||d.sessionId;const T=d=>new Date(d.timestamp||d.created_at);
const norm=q=>String(q||'').toLocaleLowerCase('he').replace(/\s+/g,' ').trim();
const conv=await db.collection('concierge_conversations').find({created_at:{$gte:START}}).toArray();
const cs=new Map();
for(const d of conv){const s=d.session_id;if(!s)continue;const e=cs.get(s)||{t0:d.created_at,queries:new Set(),reasons:new Set(),presented:new Set(),typed:false,turns:0};
 if(d.created_at<e.t0)e.t0=d.created_at;e.queries.add(norm(d.query));e.reasons.add(d.reason||'shopper');for(const t of d.transcript||[]){for(const p of t.products||[])e.presented.add(String(p.product_id));if(t.message)e.typed=true;e.turns++;}cs.set(s,e);}
const all=s=>({$or:[{session_id:{$in:s}},{sessionId:{$in:s}}]});
const range=(a,b)=>({$or:[{timestamp:{$gte:a,$lt:b}},{created_at:{$gte:a,$lt:b}}]});
// load events in both periods
const load=async(col,extra={})=>(await db.collection(col).find({...extra,created_at:{$gte:B0}}).project({session_id:1,sessionId:1,timestamp:1,created_at:1,product_id:1,cart_items:1,order_total:1,order_id:1,event_type:1,source:1}).toArray());
const clicks=(await db.collection('product_clicks').find({timestamp:{$gte:B0}}).project({session_id:1,sessionId:1,timestamp:1,product_id:1,source:1}).toArray());
const carts=await load('cart');const orders=(await load('checkout_events',{event_type:'checkout_completed'}));
const queries=await db.collection('queries').find({timestamp:{$gte:B0}}).project({session_id:1,sessionId:1,timestamp:1,query:1}).toArray();
const by=(arr)=>{const m=new Map();for(const d of arr){const s=sid(d);if(!s)continue;(m.get(s)||m.set(s,[]).get(s)).push(d)}return m};
const C=by(clicks),K=by(carts),O=by(orders),Q=by(queries);
const after=(m,s,t0,win=H)=>(m.get(s)||[]).filter(d=>{const t=T(d);return t>=t0&&t-t0<=win});
const outcome=(s,t0,presented)=>{const cl=after(C,s,t0),ca=after(K,s,t0),or=after(O,s,t0,7*864e5);
 return {click:cl.length>0,card:presented?cl.some(d=>presented.has(String(d.product_id))):false,cart:ca.length>0,cartPresented:presented?ca.some(d=>presented.has(String(d.product_id))):false,order:or.length>0,
  revenue:or.reduce((a,o)=>a+(+o.order_total||0),0),orderPresented:presented?or.some(o=>(o.cart_items||[]).some(i=>presented.has(String(i.product_id)))):false,revPresented:presented?or.filter(o=>(o.cart_items||[]).some(i=>presented.has(String(i.product_id)))).reduce((a,o)=>a+(+o.order_total||0),0):0}};
// concierge sessions
const rows=[...cs].map(([s,e])=>({s,...e,...outcome(s,e.t0,e.presented)}));
const rate=(arr,k)=>arr.length?arr.filter(r=>r[k]).length/arr.length:0;
const pct=x=>(100*x).toFixed(1)+'%';
const summary=(name,arr)=>({group:name,sessions:arr.length,click:pct(rate(arr,'click')),cart:pct(rate(arr,'cart')),order:pct(rate(arr,'order')),orders:arr.filter(r=>r.order).length,revenue:Math.round(arr.reduce((a,r)=>a+r.revenue,0))});
// baseline: same queries, before concierge
const firstSearch=(from,to,want)=>{const m=new Map();for(const d of queries){const t=T(d);if(t<from||t>=to)continue;const q=norm(d.query);if(want&&!want.has(q))continue;const s=sid(d);if(!s)continue;const e=m.get(s);if(!e||t<e.t0)m.set(s,{t0:t,q})}return m};
const cq=new Set(rows.flatMap(r=>[...r.queries]).filter(Boolean));
const base=[...firstSearch(B0,PRE,cq)].map(([s,e])=>({s,q:e.q,...outcome(s,e.t0)}));
const sameNow=[...firstSearch(START,NOW,cq)].filter(([s])=>!cs.has(s)).map(([s,e])=>({s,q:e.q,...outcome(s,e.t0)}));
const allBefore=[...firstSearch(B0,PRE)].map(([s,e])=>({s,...outcome(s,e.t0)})),allAfter=[...firstSearch(START,NOW)].map(([s,e])=>({s,...outcome(s,e.t0)}));
// indirect standardisation against the baseline rate of each session's own query
const stdz=(ref)=>{const qr=new Map();for(const r of ref){const v=qr.get(r.q)||{n:0,click:0,cart:0,order:0};v.n++;v.click+=r.click;v.cart+=r.cart;v.order+=r.order;qr.set(r.q,v)}const m=rows.filter(r=>[...r.queries].some(q=>qr.get(q)));const res={matched:m.length};for(const k of ['click','cart','order']){let e=0,o=0;for(const r of m){const v=[...r.queries].map(q=>qr.get(q)).filter(Boolean);const n=v.reduce((a,x)=>a+x.n,0);e+=v.reduce((a,x)=>a+x[k],0)/n;o+=r[k];}let p=0,t=Math.exp(-e);for(let i=0;i<o;i++){p+=t;t*=e/(i+1);}res[k]={observed:o,expected:+e.toFixed(1),ratio:+(o/(e||1e-9)).toFixed(2),p_over:+(1-p).toFixed(3)};}return res};
const qrate=new Map();for(const r of base){const v=qrate.get(r.q)||{n:0,cart:0,order:0};v.n++;v.cart+=r.cart;v.order+=r.order;qrate.set(r.q,v)}
const matched=rows.filter(r=>[...r.queries].some(q=>qrate.get(q)?.n>=1));
let expCart=0,expOrder=0,obsCart=0,obsOrder=0;for(const r of matched){const v=[...r.queries].map(q=>qrate.get(q)).filter(Boolean);const n=v.reduce((a,x)=>a+x.n,0);expCart+=v.reduce((a,x)=>a+x.cart,0)/n;expOrder+=v.reduce((a,x)=>a+x.order,0)/n;obsCart+=r.cart;obsOrder+=r.order;}
const z=(o,e,n)=>{const p=e/n;return ((o-e)/Math.sqrt(n*p*(1-p)||1)).toFixed(2)};
const out={period:{from:START,to:NOW,baselineFrom:B0},
 table:[summary('קונסיירז׳ נפתח',rows),summary('  מתוכם הלקוח כתב',rows.filter(r=>r.typed)),summary('  מתוכם לא כתב',rows.filter(r=>!r.typed)),summary('אותן שאילתות, 14 יום לפני 24.10',base),summary('אותן שאילתות, מאז 1.11, בלי קונסיירז׳',sameNow),summary('כל מחפש, 14 יום לפני 24.10',allBefore),summary('כל מחפש, מאז 1.11',allAfter)],
 byReason:['out_of_stock','non_literal','no_results','shopper'].map(k=>summary(k,rows.filter(r=>r.reasons.has(k)))).filter(x=>x.sessions),
 attribution:{cardClick:rows.filter(r=>r.card).length,cartPresented:rows.filter(r=>r.cartPresented).length,orderPresented:rows.filter(r=>r.orderPresented).length,revenuePresented:Math.round(rows.reduce((a,r)=>a+r.revPresented,0))},
 vsBefore:stdz(base),vsNowWithout:stdz(sameNow),standardised:{matchedSessions:matched.length,of:rows.length,cart:{observed:obsCart,expected:+expCart.toFixed(1),z:z(obsCart,expCart,matched.length)},order:{observed:obsOrder,expected:+expOrder.toFixed(1),z:z(obsOrder,expOrder,matched.length)}},
 coverage:{ordersTotalSinceStart:orders.filter(o=>T(o)>=START).length,ordersWithDashId:orders.filter(o=>T(o)>=START&&/^sess-/.test(sid(o)||'')).length,conversationsSinceStart:conv.length,conversationsWithoutSession:conv.filter(d=>!d.session_id).length},
 daily:Object.entries(conv.reduce((m,d)=>{const k=d.created_at.toISOString().slice(0,10);m[k]=(m[k]||0)+1;return m},{})).sort()};
fs.writeFileSync(process.argv[2],JSON.stringify(out,null,1));console.log(JSON.stringify(out,null,1).slice(0,6000));
await c.close();
