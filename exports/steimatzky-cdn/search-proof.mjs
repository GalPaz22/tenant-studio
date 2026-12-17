// Is a click or an add to cart really from a search? Reads the stored rows of the last N hours and checks every link
// the way the rollout report does (proveSearchLinks in core/rollout-report.mjs). Read only.
//   node exports/steimatzky-cdn/search-proof.mjs [hours=24]
import {MongoClient} from 'mongodb';
import dotenv from 'dotenv';
import {proveSearchLinks,proveOrders} from '../../core/rollout-report.mjs';
dotenv.config({path:new URL('../../.env',import.meta.url).pathname});
const hours=Number(process.argv[2])||24,since=new Date(Date.now()-hours*36e5);
const client=new MongoClient(process.env.MONGODB_URI);await client.connect();
const db=client.db('steimatzky'),fields={_id:0,session_id:1,visit_id:1,search_id:1,search_link:1,click_id:1,event_id:1,searchMode:1,card_path:1,order_id:1,items:1,event_type:1,total_price:1,query:1,search_query:1,product_id:1,product_name:1,product_url:1,timestamp:1,created_at:1,received_at:1};
const inWindow=extra=>({$or:[{timestamp:{$gte:since}},{timestamp:{$gte:since.toISOString()}}],...extra}),rows=(name,extra)=>db.collection(name).find(inWindow(extra)).project(fields).toArray();
const [queries,clicks,confirmed,orders]=await Promise.all([rows('queries'),rows('product_clicks'),rows('tracking_events',{event_type:'add_to_cart_confirmed'}),rows('checkout_events',{event_type:'checkout_completed'})]);
await client.close();
const {proofs,searches}=proveSearchLinks({queries,clicks,confirmed});
const tally=list=>{const t={total:list.length,linkFieldMissing:0,none:0,typed:0,claimed:0,proven:0,failures:{}};for(const r of list){if(!r.search_link){t.linkFieldMissing++;continue;}if(r.search_link==='none'){t.none++;continue;}const p=proofs.get(r);if(p.proven&&p.typed){t.typed++;continue;}t.claimed++;if(p.proven)t.proven++;else t.failures[p.failure]=(t.failures[p.failure]||0)+1;}return t;};
console.log(`last ${hours} h: ${queries.length} searches, ${new Set(queries.map(r=>r.visit_id).filter(Boolean)).size} visits with a search`);
console.log('clicks',tally(clicks));console.log('confirmed adds',tally(confirmed));
const byId=new Map(clicks.map(r=>[r.event_id,r]));
const ordered=proveOrders({orders,clicks,confirmed,proofs}),shown=[...ordered];
console.log('orders',{total:orders.length,withLooseSearchId:orders.filter(r=>r.search_id).length,proven:shown.filter(([,p])=>!p.typed).length,typed:shown.filter(([,p])=>p.typed).length,provenValue:Math.round(shown.filter(([,p])=>!p.typed).reduce((n,[,p])=>n+p.value,0)*100)/100});
for(const [o,p] of shown.slice(-5))console.log(`  order ${o.order_id} visitor ${o.session_id}: ${p.items.map(i=>`${i.name||i.id} ← "${searches.get(i.search_id)?.query}"`).join(', ')}`);
console.log('sample chains:');
for(const r of confirmed.filter(r=>proofs.get(r)?.proven&&r.search_link==='clicked_result').slice(-5)){
 const k=byId.get(r.click_id),s=searches.get(r.search_id);
 console.log(`  visitor ${r.session_id} visit ${r.visit_id}: "${s.query}" ${new Date(s.at).toISOString()} → click ${r.click_id} ${k.product_name||k.product_id} → add ${r.created_at||r.timestamp}`);
}
