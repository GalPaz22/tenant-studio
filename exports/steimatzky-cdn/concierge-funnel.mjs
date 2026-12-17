// What the concierge led to: real conversations since a moment, then the same visitor's clicks on its cards (source "ai",
// logged since bundle 66c7d4cf6fb4, 04.11 10:27 UTC), adds of a book it offered, and orders holding one. Read only.
//   node exports/steimatzky-cdn/concierge-funnel.mjs [since=2026-11-04T10:27:00Z]
// Matching: same session_id, after the conversation started; an offered book is its address's SKU (card url, the add's
// card_path, the order item id). The pinned operator browser and probe sessions are left out.
import {MongoClient,ObjectId} from 'mongodb';
import dotenv from 'dotenv';
dotenv.config({path:new URL('../../.env',import.meta.url).pathname});
const since=new Date(process.argv[2]||'2026-11-04T10:27:00Z'),now=new Date(),H=36e5;
const TEST=/vis-test-mvi1cthh|ro-test|probe/;
const client=new MongoClient(process.env.MONGODB_URI);await client.connect();
const db=client.db('steimatzky'),inWindow={$or:[{timestamp:{$gte:since}},{timestamp:{$gte:since.toISOString()}}]};
const conv=(await db.collection('concierge_conversations').find({_id:{$gte:ObjectId.createFromTime(Math.floor(since/1000))}}).sort({_id:1}).toArray()).filter(r=>!TEST.test(r.session_id||''));
const sessions=[...new Set(conv.map(r=>r.session_id))];
const [clicks,adds,orders,searchers]=await Promise.all([
 db.collection('product_clicks').find({session_id:{$in:sessions},...inWindow}).toArray(),
 db.collection('tracking_events').find({session_id:{$in:sessions},event_type:'add_to_cart_confirmed',...inWindow}).toArray(),
 db.collection('checkout_events').find({session_id:{$in:sessions},event_type:'checkout_completed',...inWindow}).toArray(),
 db.collection('queries').distinct('session_id',inWindow)]);
const aiClicksAll=await db.collection('product_clicks').countDocuments({source:'ai',...inWindow,session_id:{$not:TEST}});
await client.close();

const ts=r=>new Date(r.timestamp||r.created_at||r.received_at);
const sku=u=>{try{return decodeURIComponent(new URL(u,'https://x').pathname).split('/').filter(Boolean).pop()||'';}catch{return '';}};
const rows=conv.map(r=>{
 const t=new Date(r.created_at||r._id.getTimestamp()),s=r.session_id,offered=(r.transcript||[]).flatMap(m=>m.products||[]);
 const skus=new Set(offered.map(p=>sku(p.url)).filter(Boolean)),hour=x=>x.session_id===s&&ts(x)>t&&ts(x)<=new Date(+t+H);
 const cardClicks=clicks.filter(x=>hour(x)&&x.source==='ai'&&skus.has(sku(x.product_url)));
 return {r,offered:offered.length,replied:Number(r.turns)>1,cardClicks,
  addOffered:adds.filter(x=>hour(x)&&skus.has(sku(x.card_path||x.product_url))),
  addAny:adds.filter(hour),
  orderOffered:orders.filter(o=>o.session_id===s&&ts(o)>t&&(o.items||[]).some(i=>skus.has(String(i.id))))};
});
const n=rows.length,count=f=>rows.filter(f).length,pct=k=>n?(100*k/n).toFixed(1)+'%':'-';
console.log(`Steimatzky concierge ${since.toISOString()} → ${now.toISOString()} (${((now-since)/H).toFixed(1)} h)`);
console.log(`conversations ${n} · visitors ${sessions.length} · cards offered ${rows.reduce((a,o)=>a+o.offered,0)} · cost $${conv.reduce((a,r)=>a+(Number(r.estimated_cost_usd)||0),0).toFixed(3)}`);
console.log(`replied ${count(o=>o.replied)} (${pct(count(o=>o.replied))})`);
console.log(`clicked a concierge card ${count(o=>o.cardClicks.length)} (${pct(count(o=>o.cardClicks.length))}) · card clicks logged in window (source ai) ${aiClicksAll}`);
console.log(`added an offered book ${count(o=>o.addOffered.length)} (${pct(count(o=>o.addOffered.length))}) · added anything within 1 h ${count(o=>o.addAny.length)} (${pct(count(o=>o.addAny.length))})`);
console.log(`order holding an offered book ${count(o=>o.orderOffered.length)} · value of those orders ₪${rows.flatMap(o=>o.orderOffered).reduce((a,o)=>a+(Number(o.total_price)||0),0).toFixed(2)} (whole orders)`);
const by={};for(const o of rows){const b=by[o.r.reason]??={conversations:0,cardClick:0,addOffered:0,order:0};b.conversations++;if(o.cardClicks.length)b.cardClick++;if(o.addOffered.length)b.addOffered++;if(o.orderOffered.length)b.order++;}
console.log('by reason',JSON.stringify(by));
console.log(`Semantix-arm searchers in window ${searchers.length}; concierge reached ${(100*sessions.length/Math.max(1,searchers.length)).toFixed(1)}% of them`);
for(const o of rows.filter(o=>o.cardClicks.length||o.addOffered.length||o.orderOffered.length))
 console.log(`  ${o.r.reason} "${o.r.query}" → clicks: ${o.cardClicks.map(x=>x.product_name).join(' / ')||'-'} | adds: ${o.addOffered.map(x=>x.card_path).join(' ')||'-'} | orders: ${o.orderOffered.map(x=>x.order_id+' ₪'+x.total_price).join(' ')||'-'}`);
