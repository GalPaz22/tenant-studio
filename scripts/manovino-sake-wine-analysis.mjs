// Read-only purchase analysis; saves order evidence without personal details.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir='reports/manovino-sake-wine-2026-11-22';
const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:15000});
const lineId=l=>String(l.product_id??l.id??'');
const lines=r=>r.products?.length?r.products:r.cart_items||[];
const time=r=>+new Date(r.timestamp||r.created_at);
const accessory=/כוס|כוסות|קנקן|קראף|תיבת|תיק|חולצה|פורצלן/;
const sakeName=/סאקה|\bsake\b/i;
try {
 await client.connect();const db=client.db('manoVino');
 const [events,products,project,publicCatalog]=await Promise.all([
  db.collection('checkout_events').find({event_type:'checkout_completed'},{projection:{_id:0,event_type:1,order_id:1,timestamp:1,created_at:1,products:1,cart_items:1,status:1,financial_status:1,payment_status:1},maxTimeMS:30000}).toArray(),
  db.collection('products').find({},{projection:{_id:0,id:1,name:1,title:1,tags:1,categories:1,ExtraCategories:1,url:1},maxTimeMS:30000}).toArray(),
  readFile('data/2b3f29d3-1caf-4193-a527-d7da17bbae85.json','utf8').then(JSON.parse),
  readFile('reports/manovino-missed-bundles-2026-11-21/live-promotions.json','utf8').then(JSON.parse)
 ]);
 const cards=new Map((project.productCards||[]).map(p=>[String(p.id),p]));
 const catalog=new Map(products.map(p=>[String(p.id),{...cards.get(String(p.id)),...p}]));
 const publicProducts=new Map(publicCatalog.products.map(p=>[String(p.id),p]));
 const enrich=l=>{const id=lineId(l),p=catalog.get(id)||cards.get(id)||publicProducts.get(id)||{},name=l.product_name||l.name||p.name||p.title||id;let tags=p.tags||[];
  // The saved public site supplies four newer wines absent from the DB catalog.
  if(!tags.length&&/\/wines\//.test(p.url||''))tags=['יין',...(/שרדונה/.test(name)?['יין לבן']:/רוזה/.test(name)?['יין רוזה']:[])];
  // This cider has erroneous wine tags in the local catalog.
  if(/סיידר/.test(name))tags=tags.filter(t=>!/^יין(?:\s|$)/.test(t));
  const isSake=!accessory.test(name)&&(sakeName.test(name)||tags.includes('סאקה'));return {id,name,quantity:Number(l.quantity),tags,isSake,isWine:!isSake&&!accessory.test(name)&&tags.some(t=>/^יין(?:\s|$)/.test(t)),categories:p.categories,ExtraCategories:p.ExtraCategories,url:p.url,hasCatalog:catalog.has(id)||cards.has(id)||publicProducts.has(id)};};
 const byOrder=new Map();let missingOrderId=0;
 for(const r of events.sort((a,b)=>time(a)-time(b))){if(!r.order_id){missingOrderId++;continue;}const key=String(r.order_id);if(!byOrder.has(key))byOrder.set(key,[]);byOrder.get(key).push(r);}
 const rejectedStatus=/unpaid|pending|cancel|refund|failed|declined|void/i;
 const excluded=[];const conflicts=[];
 const orders=[...byOrder].flatMap(([orderId,rows])=>{
  if(rows.some(r=>[r.status,r.financial_status,r.payment_status].some(s=>s&&rejectedStatus.test(String(s))))){excluded.push(orderId);return [];}
  const signatures=new Set(rows.map(r=>JSON.stringify(lines(r).map(l=>[lineId(l),Number(l.quantity)]).sort())));if(signatures.size>1)conflicts.push(orderId);
  const first=rows[0],best=rows.find(r=>lines(r).length)||first;return [{orderId,at:new Date(time(first)).toISOString(),items:lines(best).map(enrich),rawEvents:rows.length}];
 });
 const sakeOrders=orders.filter(o=>o.items.some(l=>l.isSake));
 const mixed=sakeOrders.filter(o=>o.items.some(l=>l.isWine));
 const wineMap=new Map(),sakeMap=new Map(),wineTypes=new Map();
 for(const o of mixed){
  for(const [map,test] of [[wineMap,l=>l.isWine],[sakeMap,l=>l.isSake]])for(const l of o.items.filter(test)){const p=map.get(l.id)||{id:l.id,name:l.name,tags:l.tags,orders:new Set(),units:0};p.orders.add(o.orderId);p.units+=l.quantity;map.set(l.id,p);}
  for(const type of new Set(o.items.filter(l=>l.isWine).flatMap(l=>l.tags.filter(t=>/^יין\s/.test(t)))))wineTypes.set(type,(wineTypes.get(type)||0)+1);
 }
 const aggregate=map=>[...map.values()].map(p=>({...p,orders:p.orders.size})).sort((a,b)=>b.orders-a.orders||b.units-a.units||a.id.localeCompare(b.id));
 assert.equal(new Set(mixed.map(o=>o.orderId)).size,mixed.length);
 assert(mixed.every(o=>o.items.some(l=>l.isSake)&&o.items.some(l=>l.isWine)));
 assert(sakeOrders.every(o=>o.items.every(l=>Number.isInteger(l.quantity)&&l.quantity>0)));
 const report={snapshotAt:new Date().toISOString(),source:'manoVino.checkout_events joined with products and the local catalog',window:{first:orders[0]?.at,last:orders.at(-1)?.at},rawCompletedEvents:events.length,uniqueOrders:orders.length,duplicateEvents:events.length-byOrder.size-missingOrderId,missingOrderId,excludedOrderIds:excluded,conflictingDuplicateOrderIds:conflicts,sakeOrders:sakeOrders.length,sakeAndWineOrders:mixed.length,sakeWithoutWineOrders:sakeOrders.length-mixed.length,percentageOfSakeOrdersWithWine:Math.round(1000*mixed.length/sakeOrders.length)/10,wineTypes:Object.fromEntries([...wineTypes].sort((a,b)=>b[1]-a[1])),wines:aggregate(wineMap),sakesInMixedOrders:aggregate(sakeMap),sakeOrderEvidence:sakeOrders,limitations:['Recorded checkout completion is not independent payment confirmation.','Counts are distinct order IDs, not unique people; one person may have multiple orders.','Catalog sake tags include accessories, which are explicitly excluded by product name. Sake name matching also covers drinks with missing or erroneous tags.','Wine ranking counts each product once per order; a mixed order may contain several wines.']};
 await mkdir(dir,{recursive:true});await writeFile(dir+'/analysis.json',JSON.stringify(report,null,2));
 const date=t=>new Intl.DateTimeFormat('he-IL',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(t));
 await writeFile(dir+'/wines.txt',[
  `מנו וינו — סאקה ויין באותה הזמנה`,
  `תקופה: ${date(report.window.first)} עד ${date(report.window.last)}`,
  `${report.sakeAndWineOrders} הזמנות עם סאקה ויין מתוך ${report.sakeOrders} הזמנות עם סאקה (${report.percentageOfSakeOrdersWithWine}%).`,
  'הספירה לפי הזמנות ייחודיות, אחרי הסרת דיווחים כפולים. נתוני השלמת הזמנה מהאתר, ללא אימות תשלום נפרד.',
  'כל יין נספר פעם אחת להזמנה. הזמנה יכולה לכלול כמה יינות. אביזרים וסיידר לא נכללו.',
  '',
  ...report.wines.map((p,i)=>`${i+1}. ${p.name} — ${p.orders} הזמנות, ${p.units} יחידות (מזהה מוצר: ${p.id})`)
 ].join('\n')+'\n');
 console.log(JSON.stringify({...report,wines:report.wines.slice(0,11),wineProducts:report.wines.length,sakesInMixedOrders:undefined,sakeOrderEvidence:undefined},null,2));
} finally {await client.close();}
