import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir,writeFile} from 'node:fs/promises';

const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:12000});
const email=v=>String(v||'').trim().toLowerCase();
const phone=v=>{let s=String(v||'').replace(/\D/g,'');if(s.startsWith('972'))s='0'+s.slice(3);return s;};
const time=r=>{const t=r.timestamp||r.created_at;return t?new Date(t).getTime():r._id?.getTimestamp?.().getTime()||0;};
const sid=r=>String(r.session_id||r.sessionId||'');
const basket=r=>(r?.products||r?.cart_items||[]).map(x=>String(x.product_id||x.id)+':'+(Number(x.quantity)||1)).sort().join('|');
try {
 await client.connect();const db=client.db('manoVino');
 const [identities,orders]=await Promise.all([
  db.collection('session_identities').find({},{projection:{session_id:1,email:1,phone:1,first_name:1,source:1,order_ids:1,created_at:1,updated_at:1},maxTimeMS:20000}).toArray(),
  db.collection('checkout_events').find({},{projection:{event_type:1,session_id:1,sessionId:1,timestamp:1,created_at:1,customer:1,order_id:1,order_submitted:1,completion_source:1,status:1,financial_status:1,payment_status:1,cart_value:1,total_price:1,total:1,currency:1,products:1,cart_items:1},maxTimeMS:20000}).toArray()
 ]);
 const groups=[],byEmail=new Map(),byPhone=new Map(),bySession=new Map();
 const ensure=(r)=>{
  const e=email(r.email),p=phone(r.phone),s=sid(r);if(!e&&!p)return;
  let g=byEmail.get(e)||byPhone.get(p)||bySession.get(s);
  if(!g){g={active:true,emails:new Set(),phones:new Set(),names:new Set(),sessions:new Set(),sources:new Set(),orderIds:new Set()};groups.push(g);}
  for(const other of [byEmail.get(e),byPhone.get(p),bySession.get(s)])if(other&&other!==g&&other.active){for(const k of ['emails','phones','names','sessions','sources','orderIds'])for(const v of other[k])g[k].add(v);other.active=false;}
  if(e)g.emails.add(e);if(p)g.phones.add(p);if(r.first_name)g.names.add(r.first_name);if(s)g.sessions.add(s);if(r.source)g.sources.add(r.source);for(const id of r.order_ids||[])g.orderIds.add(String(id));
  for(const v of g.emails)byEmail.set(v,g);for(const v of g.phones)byPhone.set(v,g);for(const v of g.sessions)bySession.set(v,g);
 };
 for(const r of identities)ensure(r);
 for(const r of orders)if(r.customer)ensure({...r.customer,session_id:sid(r),source:'checkout_customer'});
 const profiles=groups.filter(g=>g.active),sessions=[...new Set(profiles.flatMap(g=>[...g.sessions]))];
 const carts=await db.collection('cart').find({$or:[{session_id:{$in:sessions}},{sessionId:{$in:sessions}}]},{projection:{event_type:1,session_id:1,sessionId:1,timestamp:1,created_at:1,product_id:1,product_name:1,quantity:1,price:1,search_query:1},maxTimeMS:25000}).toArray();
 const now=Date.now(),cutoff=now-30*864e5;
 const summary={snapshotAt:new Date(now).toISOString(),dbName:'manoVino',windowDays:30,identityRows:identities.length,contactProfiles:profiles.length,checkoutEvents:orders.length,matchedCartEvents:carts.length,candidates:0,sameBasketManualReview:0,tooRecent:0,purchasedOrAmbiguous:0,noRecentCart:0,hasCartProfiles:0,hasCheckoutProfiles:0};
 const result=[];
 for(const g of profiles){
  const own=r=>g.sessions.has(sid(r))||(r.customer&&((email(r.customer.email)&&g.emails.has(email(r.customer.email)))||(phone(r.customer.phone)&&g.phones.has(phone(r.customer.phone)))));
  const os=orders.filter(own),done=os.filter(r=>r.event_type==='checkout_completed'||r.order_id).sort((a,b)=>time(b)-time(a));
  const cs=carts.filter(r=>own(r)&&(!r.event_type||r.event_type==='add_to_cart')).sort((a,b)=>time(b)-time(a));
  const starts=os.filter(r=>r.event_type==='checkout_initiated').sort((a,b)=>time(b)-time(a));
  if(cs.length)summary.hasCartProfiles++;if(starts.length)summary.hasCheckoutProfiles++;
  const lastCompleted=time(done[0]||{}),latestCart=time(cs[0]||{}),latestStart=time(starts[0]||{}),latestIntent=Math.max(latestCart,latestStart);
  if(latestIntent<cutoff){summary.noRecentCart++;continue;}
  // Suppress a purchase and near-simultaneous tracking events conservatively.
  if(lastCompleted&&latestIntent<=lastCompleted+30*60e3){summary.purchasedOrAmbiguous++;continue;}
  const recentCarts=cs.filter(r=>time(r)>Math.max(cutoff,lastCompleted+30*60e3));
  const start=starts.find(r=>time(r)>Math.max(cutoff,lastCompleted+30*60e3));
  const ageHours=(now-latestIntent)/36e5;
  const products=[...new Map(recentCarts.map(r=>[String(r.product_id),{id:r.product_id,name:r.product_name,at:new Date(time(r)).toISOString()}])).values()];
  const o={name:[...g.names].join(' / '),email:[...g.emails][0]||null,phone:[...g.phones][0]||null,sessionCount:g.sessions.size,lastIntentAt:new Date(latestIntent).toISOString(),ageHours:Math.round(ageHours*10)/10,lastCartAt:latestCart?new Date(latestCart).toISOString():null,lastCheckoutAt:start?new Date(time(start)).toISOString():null,checkoutValue:start?.cart_value??null,checkoutItems:start?.products||start?.cart_items||[],cartEventsSinceLastPurchase:recentCarts.length,products,recordedCompletedOrders:new Set([...done.map(r=>String(r.order_id||r._id)),...g.orderIds]).size,lastCompletedAt:lastCompleted?new Date(lastCompleted).toISOString():null,lastCompletedOrderId:done[0]?.order_id||null,sources:[...g.sources],classification:ageHours<1?'wait_active_or_recent':'candidate_no_later_recorded_order'};
  if(start&&done[0]&&basket(start)&&basket(start)===basket(done[0])&&!recentCarts.length){o.classification='manual_review_same_basket_as_prior_order';o.previousOrderTotal=done[0].total_price??done[0].total??null;summary.sameBasketManualReview++;}
  else if(ageHours<1)summary.tooRecent++;else summary.candidates++;
  result.push(o);
 }
 result.sort((a,b)=>String(b.lastIntentAt).localeCompare(String(a.lastIntentAt)));
 const report={summary,limitations:['Checkout completion is browser gtag_purchase, not a verified payment status.','Cart events record additions, not a verified current cart; removals and final quantities are unavailable.','Contact profiles may miss anonymous or cross-device purchases.','Candidate means no later recorded checkout completion across matched email, phone and sessions; it does not prove nonpayment.'],candidates:result};
 await mkdir('reports/manovino-cart-2026-11-20',{recursive:true});await writeFile('reports/manovino-cart-2026-11-20/audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
} finally {await client.close();}
