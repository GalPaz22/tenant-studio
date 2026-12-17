// Read-only store research. Only aggregate and anonymized results are persisted.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir,readFile,writeFile} from 'node:fs/promises';

const dir='reports/manovino-buyer-research-2026-11-21';
const normEmail=v=>String(v||'').trim().toLowerCase();
const normPhone=v=>{let s=String(v||'').replace(/\D/g,'');if(s.startsWith('972'))s='0'+s.slice(3);return s;};
const sid=r=>String(r.session_id||r.sessionId||'');
const ts=r=>new Date(r.timestamp||r.created_at||r.updated_at||0).getTime();
const iso=t=>t?new Date(t).toISOString():null;
const round=n=>Math.round(n*100)/100;
const sum=a=>a.reduce((n,v)=>n+v,0);
const quant=(a,q)=>{a=[...a].filter(Number.isFinite).sort((x,y)=>x-y);return a.length?a[Math.floor((a.length-1)*q)]:null;};
const stats=a=>({n:a.length,min:quant(a,0),p25:quant(a,.25),median:quant(a,.5),p75:quant(a,.75),p90:quant(a,.9),max:quant(a,1),mean:a.length?round(sum(a)/a.length):null});
const hist=a=>Object.fromEntries([...a.reduce((m,k)=>m.set(k,(m.get(k)||0)+1),new Map())].sort((a,b)=>b[1]-a[1]));
const lines=r=>(r.products?.length?r.products:r.cart_items)||[];
const value=r=>Number(r.total_price??r.order_total??r.total)||0;
const basket=r=>lines(r).map(l=>String(l.product_id??l.id)+':'+(Number(l.quantity)||1)).sort().join('|');
const c=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
try{
 await c.connect();const db=c.db('manoVino');
 const [identities,events,products]=await Promise.all([
  db.collection('session_identities').find({},{projection:{session_id:1,email:1,phone:1,first_name:1,source:1,order_ids:1,created_at:1,updated_at:1},maxTimeMS:30000}).toArray(),
  db.collection('checkout_events').find({},{projection:{event_type:1,session_id:1,sessionId:1,timestamp:1,created_at:1,customer:1,order_id:1,order_submitted:1,completion_source:1,status:1,financial_status:1,payment_status:1,cart_value:1,total_price:1,order_total:1,total:1,currency:1,products:1,cart_items:1},maxTimeMS:30000}).toArray(),
  db.collection('products').find({},{projection:{id:1,name:1,title:1,price:1,stockStatus:1,hidden:1,notInStore:1,url:1,categories:1,tags:1,softCategory:1,softCategories:1,keywords:1},maxTimeMS:30000}).toArray()
 ]);
 const project=JSON.parse(await readFile('data/2b3f29d3-1caf-4193-a527-d7da17bbae85.json','utf8'));
 const cards=new Map((project.productCards||[]).map(p=>[String(p.id),p]));
 const catalog=new Map(products.map(p=>[String(p.id),{...cards.get(String(p.id)),...p}]));
 const active=p=>!!p&&!p.hidden&&!p.notInStore&&!/\/inactive\//i.test(p.url||'')&&/^in_?stock$/i.test(p.stockStatus||'');
 const groups=[],byEmail=new Map(),byPhone=new Map(),bySession=new Map();
 const ensure=r=>{const e=normEmail(r.email),p=normPhone(r.phone),s=sid(r);if(!e&&!p)return null;
  let g=byEmail.get(e)||byPhone.get(p)||bySession.get(s);
  if(!g){g={active:true,emails:new Set(),phones:new Set(),sessions:new Set(),sources:new Set(),identityTimes:[],orderIds:new Set()};groups.push(g);}
  for(const other of [byEmail.get(e),byPhone.get(p),bySession.get(s)])if(other&&other!==g&&other.active){for(const k of ['emails','phones','sessions','sources','orderIds'])for(const v of other[k])g[k].add(v);g.identityTimes.push(...other.identityTimes);other.active=false;}
  if(e)g.emails.add(e);if(p)g.phones.add(p);if(s)g.sessions.add(s);if(r.source)g.sources.add(r.source);if(r.created_at)g.identityTimes.push(+new Date(r.created_at));for(const id of r.order_ids||[])g.orderIds.add(String(id));
  for(const v of g.emails)byEmail.set(v,g);for(const v of g.phones)byPhone.set(v,g);for(const v of g.sessions)bySession.set(v,g);return g;
 };
 identities.forEach(ensure);events.filter(r=>r.customer).forEach(r=>ensure({...r.customer,session_id:sid(r),source:r.event_type||'event'}));
 const profiles=groups.filter(g=>g.active),sessions=[...new Set(profiles.flatMap(g=>[...g.sessions]))];
 const [carts,clicks,queries]=await Promise.all([
  db.collection('cart').find({session_id:{$in:sessions}},{projection:{session_id:1,event_type:1,timestamp:1,created_at:1,product_id:1,product_name:1,quantity:1,price:1},maxTimeMS:30000}).toArray(),
  db.collection('product_clicks').find({session_id:{$in:sessions}},{projection:{session_id:1,timestamp:1,created_at:1,product_id:1,search_query:1},maxTimeMS:30000}).toArray(),
  db.collection('queries').find({session_id:{$in:sessions}},{projection:{session_id:1,timestamp:1,created_at:1,query:1},maxTimeMS:30000}).toArray()
 ]);
 const rawCompleted=events.filter(r=>r.event_type==='checkout_completed');
 const dedup=new Map();let missingOrderId=0;
 for(const r of [...rawCompleted].sort((a,b)=>ts(a)-ts(b))){if(!r.order_id){missingOrderId++;continue;}const id=String(r.order_id),old=dedup.get(id);if(!old||(!old.customer&&r.customer))dedup.set(id,r);}
 const orders=[...dedup.values()].sort((a,b)=>ts(a)-ts(b));
 const now=Date.now(),from=Math.min(...events.map(ts).filter(t=>t>0)),to=Math.max(...events.map(ts));
 const directMatch=(g,r)=>!!r.customer&&((normEmail(r.customer.email)&&g.emails.has(normEmail(r.customer.email)))||(normPhone(r.customer.phone)&&g.phones.has(normPhone(r.customer.phone))));
 const own=(g,r)=>g.sessions.has(sid(r))||directMatch(g,r)||(r.order_id&&g.orderIds.has(String(r.order_id)));
 const info=[],intervals=[],coOccurrences=new Map(),boughtProducts=new Map();
 for(const g of profiles){
  const os=orders.filter(r=>own(g,r));const strong=os.filter(r=>directMatch(g,r));
  const uniqProducts=new Set(os.flatMap(r=>lines(r).map(x=>String(x.product_id??x.id))));
  const last=os.at(-1),first=os[0],lt=last?ts(last):0;
  const after=(rows,ms=30*60e3)=>lt?rows.filter(r=>g.sessions.has(sid(r))&&ts(r)>lt+ms):[];
  const postQueries=after(queries),postClicks=after(clicks),postCarts=after(carts);
  const starts=events.filter(r=>r.event_type==='checkout_initiated'&&own(g,r)&&ts(r)>lt+30*60e3);
  for(let i=1;i<os.length;i++)intervals.push(round((ts(os[i])-ts(os[i-1]))/864e5));
  const units=sum(os.flatMap(r=>lines(r).map(l=>Number(l.quantity)||1)));
  const spend=sum(os.map(value));
  const lastProducts=last?lines(last).map(l=>{const id=String(l.product_id??l.id),p=catalog.get(id);return{id,name:l.product_name||l.name||p?.name||p?.title||id,quantity:Number(l.quantity)||1,recordedUnitPrice:Number(l.price)||null,catalogPrice:Number(p?.price)||null,available:active(p),tags:p?.tags||[],softCategory:p?.softCategory||p?.specifications?.softCategory||null};}):[];
  const tags=[...new Set(lastProducts.flatMap(p=>p.tags))];
  info.push({profile:'buyer-'+String(info.length+1).padStart(3,'0'),contact:{email:g.emails.size>0,phone:g.phones.size>0},sources:[...g.sources],sessions:g.sessions.size,orders:os.length,directContactOrders:strong.length,sessionOrIdentityOnlyOrders:os.length-strong.length,recordedSpend:round(spend),units,uniqueProducts:uniqProducts.size,firstObservedOrderAt:first?iso(ts(first)):null,lastObservedOrderAt:iso(lt),daysSinceLastOrder:lt?round((now-lt)/864e5):null,lastBasketSize:lastProducts.length,lastBasketUnits:sum(lastProducts.map(p=>p.quantity)),lastOrderTotal:last?value(last):null,lastProducts,lastTags:tags,postPurchase:{searches:postQueries.length,clicks:postClicks.length,cartEvents:postCarts.length,checkoutStarts:starts.length,repeatOfLastBasket:starts.some(r=>basket(r)&&basket(r)===basket(last))},hasAvailableReorder:lastProducts.some(p=>p.available),allLastProductsAvailable:lastProducts.length>0&&lastProducts.every(p=>p.available)});
 }
 for(const o of orders){const ids=[...new Set(lines(o).map(x=>String(x.product_id??x.id)))];
  for(const l of lines(o)){const id=String(l.product_id??l.id),p=catalog.get(id),x=boughtProducts.get(id)||{id,name:l.product_name||l.name||p?.name||p?.title||id,orderIds:new Set(),units:0,available:active(p),tags:p?.tags||[]};x.orderIds.add(String(o.order_id));x.units+=Number(l.quantity)||1;boughtProducts.set(id,x);}
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const key=[ids[i],ids[j]].sort().join('|');coOccurrences.set(key,(coOccurrences.get(key)||0)+1);}
 }
 const topProducts=[...boughtProducts.values()].map(p=>({...p,orders:p.orderIds.size,orderIds:undefined})).sort((a,b)=>b.orders-a.orders);
 const perDay=new Map();for(const o of orders){const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(ts(o));const x=perDay.get(day)||{day,orders:0,withContact:0,recordedRevenue:0};x.orders++;if(o.customer?.email||o.customer?.phone)x.withContact++;x.recordedRevenue+=value(o);perDay.set(day,x);}
 const buyers=info.filter(p=>p.orders>0),knownIds=new Set(profiles.flatMap(g=>orders.filter(r=>own(g,r)).map(r=>String(r.order_id))));
 const productCoverage=lines=>({lines:lines.length,withCatalog:lines.filter(l=>catalog.has(String(l.product_id??l.id))).length,withTags:lines.filter(l=>(catalog.get(String(l.product_id??l.id))?.tags||[]).length>0).length});
 const allLines=orders.flatMap(lines);
 const contactTimes=identities.map(x=>+new Date(x.created_at)).filter(Number.isFinite);
 const summary={snapshotAt:new Date(now).toISOString(),eventWindow:{from:iso(from),to:iso(to)},identityCaptureWindow:{first:iso(Math.min(...contactTimes)),last:iso(Math.max(...contactTimes))},identityRows:identities.length,identitySources:hist(identities.map(x=>x.source||'unknown')),identifiedProfiles:profiles.length,identifiedBuyerProfiles:buyers.length,identifiedNonBuyerProfiles:info.length-buyers.length,eventTypes:hist(events.map(x=>x.event_type||'unknown')),completedEvents:rawCompleted.length,uniqueRecordedOrders:orders.length,duplicateCompletedEvents:rawCompleted.length-orders.length-missingOrderId,missingOrderId,ordersLinkedToKnownProfiles:knownIds.size,ordersWithDirectContact:orders.filter(r=>r.customer?.email||r.customer?.phone).length,recordedRevenue:round(sum(orders.map(value))),orderValue:stats(orders.map(value)),orderUnits:stats(orders.map(o=>sum(lines(o).map(l=>Number(l.quantity)||1)))),uniqueItemsPerOrder:stats(orders.map(o=>new Set(lines(o).map(l=>String(l.product_id??l.id))).size)),buyerOrderDistribution:hist(buyers.map(p=>String(p.orders))),buyersWithMultipleOrders:buyers.filter(p=>p.orders>=2).length,buyersWithMultipleDirectContactOrders:buyers.filter(p=>p.directContactOrders>=2).length,observedInterOrderDays:stats(intervals),buyersWithMultipleSessions:buyers.filter(p=>p.sessions>=2).length,buyersWithPostPurchaseSearch:buyers.filter(p=>p.postPurchase.searches).length,buyersWithPostPurchaseClick:buyers.filter(p=>p.postPurchase.clicks).length,buyersWithPostPurchaseCart:buyers.filter(p=>p.postPurchase.cartEvents).length,buyersWithPostPurchaseCheckout:buyers.filter(p=>p.postPurchase.checkoutStarts).length,buyersWithRepeatedPriorBasket:buyers.filter(p=>p.postPurchase.repeatOfLastBasket).length,buyersWithAtLeastOneAvailableReorder:buyers.filter(p=>p.hasAvailableReorder).length,buyersWithAllLastItemsAvailable:buyers.filter(p=>p.allLastProductsAvailable).length,lastBasketUnits:stats(buyers.map(p=>p.lastBasketUnits)),buyersWithSixOrMoreUnits:buyers.filter(p=>p.lastBasketUnits>=6).length,buyersWithAllSameProduct:buyers.filter(p=>p.lastBasketSize===1).length,buyerLastTags:hist(buyers.flatMap(p=>p.lastTags)),catalog:{products:products.length,available:products.filter(active).length,purchaseLineCoverage:productCoverage(allLines)},paymentStatusCoverage:{status:orders.filter(o=>o.status).length,financialStatus:orders.filter(o=>o.financial_status).length,paymentStatus:orders.filter(o=>o.payment_status).length},customerFieldKeys:hist(events.filter(o=>o.customer).flatMap(o=>Object.keys(o.customer))),matureCohorts:[7,14,30].map(days=>({days,buyers:buyers.filter(p=>now-+new Date(p.firstObservedOrderAt)>=days*864e5).length})),knownBuyerRecordedSpend:round(sum(buyers.map(p=>p.recordedSpend))),identityConflictProfiles:profiles.filter(g=>g.emails.size>1||g.phones.size>1).length};
 const pairs=[...coOccurrences].filter(([,n])=>n>=5).sort((a,b)=>b[1]-a[1]).slice(0,20).map(([key,both])=>{const [a,b]=key.split('|'),pa=boughtProducts.get(a),pb=boughtProducts.get(b);return{a:{id:a,name:pa?.name,orders:pa?.orderIds.size},b:{id:b,name:pb?.name,orders:pb?.orderIds.size},bothOrders:both,confidenceAtoB:round(both/pa.orderIds.size),lift:round(both*orders.length/(pa.orderIds.size*pb.orderIds.size))};});
 const report={summary,perDay:[...perDay.values()].map(x=>({...x,recordedRevenue:round(x.recordedRevenue)})),topProducts:topProducts.slice(0,25),frequentBasketPairs:pairs,buyers,limitations:['Recorded browser checkout completion is not payment verification. No refund or fulfillment source is joined.','Observed order counts and value are tracking coverage, not all store sales or profit.','Contact capture started recently; first observed purchase is not necessarily the customer first purchase.','Session-linked historical orders are weaker identity evidence than matching order contacts.','Catalog availability is a database snapshot, not a transactional stock check.','Unit prices may be list prices; order discounts are not allocated to lines.','No marketing permissions or unsubscribe state are present in the projected customer identity fields.','Short observation windows cannot estimate long-term retention, purchase cadence or lifetime value.']};
 await mkdir(dir,{recursive:true});await writeFile(dir+'/data-audit.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify({summary,topProducts:report.topProducts.slice(0,10),frequentBasketPairs:pairs.slice(0,5),repeatExamples:buyers.filter(p=>p.orders>=2).map(({lastProducts,...p})=>p).slice(0,8)},null,2));
}finally{await c.close();}
