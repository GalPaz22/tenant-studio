// Read-only purchase audit. Only aggregate counts and public product metadata leave memory.
import 'dotenv/config';
import {MongoClient} from 'mongodb';
import {mkdir, writeFile} from 'node:fs/promises';
import {mergeIdentities} from '../tmp/semantix-real-analytics/lib/dashboard-profiles.js';
import {parseTime} from '../core/dashboard/analytics/events.js';
import assert from 'node:assert/strict';

const clean=v=>String(v||'').replace(/[®™]/g,' ').normalize('NFKD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').trim();
const pid=v=>String(v??'').replace(/^woo_product_/,'');
const email=v=>String(v||'').trim().toLowerCase();
const phone=v=>String(v||'').replace(/\D/g,'').replace(/^972/,'0');
const sid=r=>String(r.session_id||r.sessionId||'');
const lines=r=>[r.cart_items,r.products,r.items].find(a=>Array.isArray(a)&&a.length)||[];
const when=r=>parseTime(r.timestamp)??parseTime(r.created_at)??0;
const unique=a=>[...new Set(a)];
const hist=a=>Object.fromEntries([...a.reduce((m,k)=>m.set(k,(m.get(k)||0)+1),new Map())].sort((a,b)=>b[1]-a[1]));

export function classifyDevice(rawName, product={}) {
  const name=clean(rawName||product.name), lower=name.toLowerCase();
  const bundle=/neurobrave|תוכנית טיפולים/i.test(name);
  const categories=(product.categories||[]).map(c=>typeof c==='string'?c:c.name||'');
  if(/^שירות\b|^שירות /.test(name))return {kind:'service',model:null,bundle};
  if(/\b(edge|tacx|inreach|varia|index|gpsmap|echomap|etrex|cirqa)\b|טריינר/i.test(name) && !/\b(fenix|forerunner|venu|vivoactive|instinct|tactix)\b/i.test(name))return {kind:'other-device',model:null,bundle};
  const accessory=/^(?:רצוע|מטען|כבל|מגן|תושבת|ערכת רצוע|סולל)|\b(?:quickfit|quick release|ultrafit|watch band|charger|charging cable|replacement)\b/i.test(name)
    || (!bundle && categories.some(c=>/רצועות|אביזרים|מטענים/.test(c)));
  if(accessory)return {kind:'accessory',model:null,bundle};
  if(/^(?:רצועת דופק|hrm)/i.test(name))return {kind:'accessory',model:null,bundle};
  // A mention in a compatible accessory title must never establish a purchased watch.
  const m=lower.match(/\b(fenix|forerunner|venu|vivoactive|vivosmart|vivofit|instinct|lily|enduro|epix|marq|descent|tactix|quatix|approach|d2|swim)\b/);
  if(m) {
    const tail=lower.slice(m.index), family=m[1];
    const canonical={fenix:'Fenix',forerunner:'Forerunner',venu:'Venu',vivoactive:'Vivoactive',vivosmart:'Vivosmart',vivofit:'Vivofit',instinct:'Instinct',lily:'Lily',enduro:'Enduro',epix:'Epix',marq:'MARQ',descent:'Descent',tactix:'Tactix',quatix:'Quatix',approach:'Approach',d2:'D2',swim:'Swim'}[family];
    const suffix=tail.slice(family.length).match(/^\s*(?:(sq|mk|gen)\s*)?(\d{1,3})([sx])?\b(?:\s*(pro|plus))?(?:\s*(music|tactical|solar|amoled|active))?/i);
    let model=suffix?canonical+' '+[suffix[1],suffix[2]+(suffix[3]||''),suffix[4],suffix[5]].filter(Boolean).join(' '):null;
    if(family==='venu' && /^venu\s*x1\b/.test(tail))model='Venu X1';
    // Size/display are separate fields; not every title identifies all compatibility details.
    const size=name.match(/\b(\d{2})\s*mm\b/i)?.[1]||null;
    const display=/\bmicroled\b/i.test(name)?'MicroLED':/\bamoled\b/i.test(name)?'AMOLED':/\bsolar\b/i.test(name)?'Solar':null;
    const catalogModels=(product.attributes||[]).filter(a=>a.slug==='pa_model'||a.name==='דגם').flatMap(a=>a.options||[]).map(clean);
    const base=canonical.toLowerCase()+' '+(suffix?[suffix[1],suffix[2]+(suffix[3]||'')].filter(Boolean).join(' '):'');
    const catalogModelConflict=catalogModels.length>0 && !catalogModels.some(cm=>cm.toLowerCase().startsWith(base));
    return {kind:'watch',family:canonical,model,bundle,sizeMm:size,display,sku:product.sku||null,catalogModelConflict};
  }
  if(/\b(edge|tacx|inreach|varia|index|gpsmap|echomap|etrex)\b/i.test(name))return {kind:'other-device',model:null,bundle};
  return {kind:'unclassified',model:null,bundle};
}

const client=new MongoClient(process.env.STUDIO_DASHBOARD_MONGODB_URI||process.env.MONGODB_URI,{serverSelectionTimeoutMS:12000});
try {
 assert.equal(classifyDevice('Forerunner®170 Music - שחור/צהוב').model,'Forerunner 170 music');
 assert.equal(classifyDevice('Enduro™ 3').model,'Enduro 3');
 assert.equal(classifyDevice('Lily 2 Active - צבע זהב שנהב').model,'Lily 2 active');
 assert.equal(classifyDevice('רצועה 22 מ"מ לסדרת Fenix 5/6/7').kind,'accessory');
 assert.equal(classifyDevice('מטען לשעוני GARMIN').kind,'accessory');
 assert.equal(classifyDevice('באנדל לטריינר Tacx NEO 2T הכולל רצועת דופק').kind,'other-device');
 assert.equal(classifyDevice('צמיד בריאות Cirqa™, שחור').kind,'other-device');
 assert.equal(classifyDevice('תוכנית טיפולים הכוללת סנסור - fēnix® 8 Pro | 47mm').model,'Fenix 8 pro');
 assert.equal(classifyDevice('Venu® 4 (45mm)',{attributes:[{slug:'pa_model',options:['Venu® 3']}]}).catalogModelConflict,true);
 await client.connect();const db=client.db('garmin');
 const [identityRows,events]=await Promise.all([
  db.collection('session_identities').find({},{projection:{_id:0,session_id:1,email:1,phone:1,order_ids:1,source:1,created_at:1,updated_at:1},maxTimeMS:30000}).toArray(),
  db.collection('checkout_events').find({event_type:'checkout_completed'},{projection:{_id:0,order_id:1,session_id:1,sessionId:1,timestamp:1,created_at:1,'customer.email':1,'customer.phone':1,cart_items:1,products:1,items:1},maxTimeMS:30000}).toArray(),
 ]);
 const profiles=mergeIdentities(identityRows), orders=new Map();
 for(const e of events.sort((a,b)=>when(a)-when(b))){
  if(!e.order_id)continue;const id=String(e.order_id);
  if(!orders.has(id))orders.set(id,{id,sessions:new Set(),contacts:[],event:e,signatures:new Set()});
  const o=orders.get(id);if(sid(e))o.sessions.add(sid(e));if(e.customer)o.contacts.push(e.customer);
  if(lines(e).length){o.event=e;o.signatures.add(lines(e).map(l=>pid(l.product_id??l.id)+':'+(Number(l.quantity)||1)).sort().join('|'));}
 }
 const profileOrders=profiles.map(p=>{const ss=new Set(p.sessions),ids=new Set(p.orderIds);return [...orders.values()].filter(o=>ids.has(o.id)||[...o.sessions].some(s=>ss.has(s)));});
 const linked=unique(profileOrders.flat()), productIds=unique(linked.flatMap(o=>lines(o.event).map(l=>pid(l.product_id??l.id))));
 const catalog=await db.collection('products').find({id:{$in:productIds.flatMap(id=>/^\d+$/.test(id)?[id,Number(id)]:[id])}}, {projection:{_id:0,id:1,name:1,categories:1,sku:1,attributes:1},maxTimeMS:30000}).toArray();
 const products=new Map(catalog.map(p=>[pid(p.id),p]));
 const purchased=new Map();
 for(const o of linked)for(const l of lines(o.event)){
  const id=pid(l.product_id??l.id),p=products.get(id),name=l.product_name||l.name||p?.name||'';
  const d=classifyDevice(name,p);const row=purchased.get(id)||{productId:id,name,catalogMatched:!!p,categories:(p?.categories||[]).map(c=>typeof c==='string'?c:c.name),...d,
    catalogModel:(p?.attributes||[]).filter(a=>a.slug==='pa_model'||a.name==='דגם').flatMap(a=>a.options||[]),orders:new Set()};
  row.orders.add(o.id);purchased.set(id,row);
 }
 const directMatch=(p,o)=>o.contacts.some(c=>c.email?email(c.email)===p.email:!!p.phone&&phone(c.phone)===phone(p.phone));
 const rows=profiles.map((p,i)=>{
  const own=profileOrders[i], descriptors=own.flatMap(o=>lines(o.event).map(l=>({order:o,directContact:directMatch(p,o),...purchased.get(pid(l.product_id??l.id))}))),watches=descriptors.filter(d=>d.kind==='watch');
  const models=unique(watches.map(d=>d.model).filter(Boolean));
  return {orders:own.length,watches,models,
    directWatch:watches.some(d=>d.directContact),
    directExactWatch:watches.some(d=>d.model&&d.directContact),
    allKinds:unique(descriptors.map(d=>d.kind)),
    family:unique(watches.map(d=>d.family)),
    deviceVariants:unique(watches.map(d=>d.sku||d.productId)),
  };
 });
 const buyers=rows.filter(p=>p.orders),watchBuyers=buyers.filter(p=>p.watches.length),modelBuyers=watchBuyers.filter(p=>p.models.length);
 const modelNames=unique(modelBuyers.flatMap(p=>p.models));
 const result={snapshotAt:new Date().toISOString(),identityRows:identityRows.length,profiles:profiles.length,buyers:buyers.length,profilesWithoutRecordedOrders:rows.length-buyers.length,
  linkedOrders:linked.length,linkedOrdersWithConflictingBaskets:linked.filter(o=>o.signatures.size>1).length,
  watchBuyers:watchBuyers.length,watchBuyerPctOfBuyers:+(100*watchBuyers.length/buyers.length).toFixed(1),watchBuyersWithDirectOrderContact:watchBuyers.filter(p=>p.directWatch).length,
  watchBuyersWithoutDirectOrderContact:watchBuyers.filter(p=>!p.directWatch).length,
  buyersWithNamedWatchModel:modelBuyers.length,buyersWithDirectContactNamedWatchModel:modelBuyers.filter(p=>p.directExactWatch).length,
  buyersWithExactlyOneNamedModel:modelBuyers.filter(p=>p.models.length===1).length,buyersWithMultipleNamedModels:modelBuyers.filter(p=>p.models.length>1).length,
  buyersWithSingleDeviceSku:watchBuyers.filter(p=>p.deviceVariants.length===1).length,buyersWithMultipleDeviceSkus:watchBuyers.filter(p=>p.deviceVariants.length>1).length,
  watchBuyersViaBundleOnly:watchBuyers.filter(p=>p.watches.every(d=>d.bundle)).length,watchBuyersViaStandaloneOnly:watchBuyers.filter(p=>p.watches.every(d=>!d.bundle)).length,watchBuyersViaBoth:watchBuyers.filter(p=>p.watches.some(d=>d.bundle)&&p.watches.some(d=>!d.bundle)).length,
  buyersWithoutWatch:buyers.filter(p=>!p.watches.length).length,buyersOnlyAccessories:buyers.filter(p=>p.allKinds.length===1&&p.allKinds[0]==='accessory').length,
  buyersWithoutWatchByKinds:hist(buyers.filter(p=>!p.watches.length).map(p=>p.allKinds.sort().join('+'))),
  buyersWithUnclassifiedProduct:buyers.filter(p=>p.allKinds.includes('unclassified')).length,
  watchBuyersWithTitleCatalogModelConflict:watchBuyers.filter(p=>p.watches.some(d=>d.catalogModelConflict)).length,
  watchBuyersWithOnlyOneSkuAndNoTitleCatalogModelConflict:watchBuyers.filter(p=>p.deviceVariants.length===1&&p.watches.every(d=>!d.catalogModelConflict)).length,
  watchBuyersWithSizeInAllWatchTitles:watchBuyers.filter(p=>p.watches.every(d=>d.sizeMm)).length,
  familyBuyers:hist(watchBuyers.flatMap(p=>p.family)),
  models:modelNames.map(model=>({model,buyers:modelBuyers.filter(p=>p.models.includes(model)).length,directContactBuyers:modelBuyers.filter(p=>p.watches.some(d=>d.model===model&&d.directContact)).length})).sort((a,b)=>b.buyers-a.buyers),
  coverage:{purchasedProductIds:purchased.size,catalogMatchedProductIds:[...purchased.values()].filter(p=>p.catalogMatched).length,unclassifiedProductIds:[...purchased.values()].filter(p=>p.kind==='unclassified').length,watchProductsWithSku:[...purchased.values()].filter(p=>p.kind==='watch'&&p.sku).length,watchProductsWithNamedModel:[...purchased.values()].filter(p=>p.kind==='watch'&&p.model).length},
  limitations:['Customer counts follow existing dashboard email-first merging.','A recorded checkout completion is not verified payment, fulfillment or current ownership.','Device models are extracted from purchased item titles; catalog package contents and specifications are not authoritative compatibility checks.','Bundles are counted only when a named watch is in the purchased product title; no health status or motivation is inferred.','One model does not imply one physical unit. SKU differences may reflect color, size or edition.','Model and family rows can overlap when one customer purchased multiple models.','No customer contacts, browser identifiers or order identifiers are persisted.'],
 };
 const dir='reports/garmin-device-audit-2026-11-21';await mkdir(dir,{recursive:true});
 await writeFile(dir+'/summary.json',JSON.stringify(result,null,2)+'\n');
 await writeFile(dir+'/purchased-products.json',JSON.stringify([...purchased.values()].map(({orders,...r})=>({...r,orders:orders.size})),null,2)+'\n');
 console.log(JSON.stringify(result,null,2));
 console.log('REVIEW_REQUIRED '+JSON.stringify([...purchased.values()].filter(p=>p.kind==='unclassified'||p.catalogModelConflict).map(({productId,name,kind,model,catalogModel,orders})=>({productId,name,kind,model,catalogModel,orders:orders.size}))));
}catch(e){console.error(e.name+': '+e.message.replace(/mongodb[^\s]+/g,'[redacted]'));process.exitCode=1;}finally{await client.close();}
