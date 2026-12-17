// Read-only audit. No customer, browser or order identifiers are persisted.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir, writeFile} from 'node:fs/promises';
import {mergeIdentities} from '../tmp/semantix-real-analytics/lib/dashboard-profiles.js';
import {parseTime} from '../core/dashboard/analytics/events.js';

const client = new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI || process.env.MONGODB_URI, {serverSelectionTimeoutMS:12000});
const sid = r => String(r.session_id || r.sessionId || '');
const time = r => parseTime(r.timestamp) ?? parseTime(r.created_at) ?? 0;
const iso = t => t ? new Date(t).toISOString() : null;
const items = r => r.cart_items || r.products || r.items || [];
const pid = v => String(v ?? '').replace(/^woo_product_/, '');
const email = v => String(v || '').trim().toLowerCase();
const phone = v => String(v || '').replace(/\D/g, '').replace(/^972/, '0');
const histogram = a => Object.fromEntries([...a.reduce((m,k)=>m.set(k,(m.get(k)||0)+1),new Map())].sort((a,b)=>b[1]-a[1]));
const family = name => {
  name=String(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if (/hrm|דופק/i.test(name)) return 'חיישני דופק';
  if (/^(רצוע|.*(?:quickfit|quick.?release|strap))/i.test(name)) return 'רצועות';
  if (/^(מטען|כבל|מגן|תושבת)|cable|charger/i.test(name)) return 'אביזרים אחרים';
  for (const f of ['Fenix','Forerunner','Venu','Vivoactive','Vivosmart','Instinct','Epix','Lily','Enduro','MARQ','Descent','Edge','Tacx']) if (new RegExp(f,'i').test(name)) return f;
  if (/רצוע|strap|quickfit|quick.?release/i.test(name)) return 'רצועות';
  return 'אחר / לא סווג';
};
try {
  await client.connect();
  const db = client.db('garmin');
  const [identities, completions, catalog] = await Promise.all([
    db.collection('session_identities').find({}, {projection:{_id:0,session_id:1,email:1,phone:1,source:1,order_ids:1,created_at:1,updated_at:1},maxTimeMS:30000}).toArray(),
    db.collection('checkout_events').find({event_type:'checkout_completed'}, {projection:{_id:0,session_id:1,sessionId:1,order_id:1,customer:1,timestamp:1,created_at:1,cart_items:1,products:1,items:1,currency:1,status:1,financial_status:1,payment_status:1},maxTimeMS:30000}).toArray(),
    db.collection('products').find({}, {projection:{_id:0,id:1,name:1,stockStatus:1,stock_status:1,hidden:1},maxTimeMS:30000}).toArray(),
  ]);
  const profiles = mergeIdentities(identities);
  const sessions = [...new Set(profiles.flatMap(p=>p.sessions))];
  const [queries, clicks, carts, chats] = await Promise.all([
    ...['queries','product_clicks','cart'].map(name=>db.collection(name).find({session_id:{$in:sessions}}, {projection:{_id:0,session_id:1,timestamp:1,created_at:1,query:1,product_id:1,event_type:1},maxTimeMS:30000}).toArray()),
    db.collection('concierge_conversations').find({session_id:{$in:sessions}}, {projection:{_id:0,session_id:1,created_at:1,updated_at:1},maxTimeMS:30000}).toArray(),
  ]);
  const byProduct = new Map(catalog.map(p=>[pid(p.id),p]));
  const byOrder = new Map();
  const orderSessions = new Map();
  for (const r of completions.sort((a,b)=>time(a)-time(b))) {
    if (!r.order_id) continue;
    const id = String(r.order_id);
    if (!orderSessions.has(id)) orderSessions.set(id,new Set());
    if (sid(r)) orderSessions.get(id).add(sid(r));
    const old = byOrder.get(id);
    if (!old || (!old.customer && r.customer)) byOrder.set(id,r);
  }
  const orders = [...byOrder.values()];
  const owners = new Map();
  const rows = profiles.map((p,index)=> {
    const ss = new Set(p.sessions), oi = new Set(p.orderIds);
    const own = orders.filter(o => oi.has(String(o.order_id)) || [...orderSessions.get(String(o.order_id))].some(s=>ss.has(s)));
    for (const o of own) {const id=String(o.order_id);if(!owners.has(id))owners.set(id,new Set());owners.get(id).add(index);}
    const direct = own.filter(o => (p.email && email(o.customer?.email)===p.email) || (p.phone && phone(o.customer?.phone)===phone(p.phone)));
    const last = own.at(-1), lastAt = last ? time(last) : 0;
    const ownRows = a => a.filter(r=>ss.has(sid(r)));
    const post = a => ownRows(a).filter(r=>lastAt && time(r)>lastAt+30*60000);
    const names = own.flatMap(o=>items(o).map(l=>l.product_name||l.name||byProduct.get(pid(l.product_id??l.id))?.name||''));
    return {orders:own.length,directOrders:direct.length,hasEmail:!!p.email,hasPhone:!!p.phone,
      searches:ownRows(queries).length,clicks:ownRows(clicks).length,carts:ownRows(carts).length,chats:ownRows(chats).length,
      postSearches:post(queries).length,postClicks:post(clicks).length,postCarts:post(carts).length,
      families:[...new Set(names.map(family))],lastAt,
    };
  });
  const buyers = rows.filter(p=>p.orders>0);
  const linkedOrders = orders.filter(o=>owners.has(String(o.order_id)));
  const productCounts = new Map();
  for (const o of linkedOrders) {
    const seen = new Set();
    for (const line of items(o)) {
      const id=pid(line.product_id??line.id), p=byProduct.get(id);
      const name=line.product_name||line.name||p?.name||'[שם חסר]';
      if(seen.has(id))continue;seen.add(id);
      const v=productCounts.get(id)||{name,family:family(name),orders:0,catalogMatched:!!p};v.orders++;productCounts.set(id,v);
    }
  }
  const times = identities.map(r=>parseTime(r.created_at)).filter(Boolean);
  const report = {
    snapshotAt:new Date().toISOString(),identityRows:identities.length,profiles:profiles.length,
    identityCaptureFirst:iso(Math.min(...times)),identitySources:histogram(identities.map(p=>p.source||'unknown')),
    buyers:buyers.length,profilesWithoutRecordedOrders:rows.length-buyers.length,
    withEmail:rows.filter(p=>p.hasEmail).length,withPhone:rows.filter(p=>p.hasPhone).length,
    rawCompletionEvents:completions.length,uniqueRecordedOrders:orders.length,ordersLinkedToProfiles:linkedOrders.length,
    ordersLinkedToMultipleProfiles:[...owners.values()].filter(s=>s.size>1).length,
    orderWindow:{from:iso(Math.min(...orders.map(time).filter(Boolean))),to:iso(Math.max(...orders.map(time)))},
    linkedOrderWindow:{from:iso(Math.min(...linkedOrders.map(time).filter(Boolean))),to:iso(Math.max(...linkedOrders.map(time)))},
    linkedOrdersContainingTreatmentBundle:linkedOrders.filter(o=>items(o).some(l=>/NeuroBrave|תוכנית טיפולים/i.test(l.product_name||l.name||byProduct.get(pid(l.product_id??l.id))?.name||''))).length,
    buyersWithMultipleOrders:buyers.filter(p=>p.orders>1).length,buyersWithMultipleDirectContactOrders:buyers.filter(p=>p.directOrders>1).length,
    linkedOrdersWithDirectContact:linkedOrders.filter(o=>email(o.customer?.email)||phone(o.customer?.phone)).length,
    buyerSignals:{search:buyers.filter(p=>p.searches).length,click:buyers.filter(p=>p.clicks).length,cart:buyers.filter(p=>p.carts).length,chat:buyers.filter(p=>p.chats).length},
    buyersWithPostPurchaseActivity:{search:buyers.filter(p=>p.postSearches).length,click:buyers.filter(p=>p.postClicks).length,cart:buyers.filter(p=>p.postCarts).length},
    buyerFamilies:histogram(buyers.flatMap(p=>p.families)),topLinkedProducts:[...productCounts.values()].sort((a,b)=>b.orders-a.orders).slice(0,15),
    linkedOrdersWithItems:linkedOrders.filter(o=>items(o).length).length,
    linkedOrdersWithStatus:linkedOrders.filter(o=>o.status||o.financial_status||o.payment_status).length,
    linkedCurrency:histogram(linkedOrders.map(o=>o.currency||'unknown')),
    identityFieldNames:await db.collection('session_identities').aggregate([{$project:{fields:{$map:{input:{$objectToArray:'$$ROOT'},as:'f',in:'$$f.k'}}}},{$unwind:'$fields'},{$group:{_id:'$fields'}}],{maxTimeMS:20000}).toArray().then(a=>a.map(x=>x._id)),
    limitations:['Uses dashboard email-first profile merge; phone-only and email profiles may be duplicated.','Shared browser or shared order associations can link multiple profiles; counts are associations, not proven owners.','Browser completions are not verified paid or fulfilled orders.','Post-purchase signals mean observed activity >30 minutes after latest linked order; not confirmed abandonment.','Families are approximate product-name classifications, not ownership, sport or preference claims.','No contact identifiers, order IDs or browser IDs exported.'],
  };
  const dir='reports/garmin-buyer-research-2026-11-21';
  await mkdir(dir,{recursive:true});
  await writeFile(dir+'/data-audit.json',JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify(report,null,2));
} catch(e) {
  console.error(e.name+': '+e.message.replace(/mongodb[^\s]+/g,'[redacted]'));
  process.exitCode=1;
} finally {await client.close();}
