import {randomUUID} from 'node:crypto';
import {getMongo} from './dashboard/core/db.js';
import {invalidateDashboardReports} from './dashboard/api/routes/dashboard.js';
import {clearSearchCache} from './dashboard/optimization/boosts.js';
import {validateWooCredentials} from './store-credentials.mjs';
import {fetchWooCatalog,catalogChanges,CATALOG_SOURCE_FIELDS} from './woo-catalog-feed.mjs';

const LEASE_MS=120000,DEFAULT_INTERVAL=15;
const interval=n=>{if(!Number.isInteger(n)||n<5||n>10080)throw Error('תדירות הסנכרון חייבת להיות בין 5 ל־10080 דקות');return n;};
const publicState=d=>({enabled:d?.enabled===true,intervalMinutes:d?.intervalMinutes||DEFAULT_INTERVAL,status:d?.status||'idle',runId:d?.runId||null,phase:d?.phase||null,progress:d?.progress||null,startedAt:d?.startedAt||null,finishedAt:d?.finishedAt||null,nextAt:d?.nextAt||null,lastSuccess:d?.lastSuccess||null,error:d?.error||null,connectionConfigured:!!d?.connection,leaseUntil:d?.leaseUntil||null});

// Shared durable state and leases: timers may run on multiple cloud instances.
// The browser only queues work. Closing it does not own or cancel a run.
export function createCatalogSync({database=getMongo,fetchCatalog=fetchWooCatalog,now=()=>new Date(),clearCache=clearSearchCache,invalidate=invalidateDashboardReports}={}){
 const owner=randomUUID();let ticking=false,stopped=false,timer=null;
 const state=async()=> (await database()).db('control_plane').collection('catalog_sync');
 async function target(dbName){
  const client=await database(),docs=await client.db('users').collection('users').find({dbName}).limit(50).toArray();
  const user=docs.find(u=>u.platform==='woocommerce');
  if(!user)throw Object.assign(Error('סנכרון הקטלוג זמין כרגע לחנויות WooCommerce'),{status:400});
  const credentials=user.credentials||{},saved=await (await state()).findOne({_id:dbName});
  const url=user.wooSiteUrl||credentials.wooUrl||credentials.wooSiteUrl;
  if(!url)throw Error('לחנות חסרה כתובת מקור לסנכרון');
  const connection=saved?.connection||{url,key:credentials.wooKey,secret:credentials.wooSecret};
  if(new URL(connection.url).hostname.replace(/^www\./,'')!==new URL(url).hostname.replace(/^www\./,''))throw Error('כתובת חיבור הסנכרון אינה תואמת לחנות');
  return {client,user,connection,collection:user.collections?.products||'products'};
 }
 async function status(dbName){
  const row=await (await state()).findOne({_id:dbName});
  return publicState(row);
 }
 async function configure(dbName,input){
  const {connection}=await target(dbName),patch={};
  if(input.enabled!==undefined){if(typeof input.enabled!=='boolean')throw Error('הגדרת סנכרון אוטומטי אינה תקינה');patch.enabled=input.enabled;}
  if(input.intervalMinutes!==undefined)patch.intervalMinutes=interval(input.intervalMinutes);
  if(input.key!==undefined||input.secret!==undefined)patch.connection=validateWooCredentials({url:input.url||connection.url,key:input.key,secret:input.secret},connection.url);
  if(!Object.keys(patch).length)throw Error('לא נשלחו הגדרות סנכרון');
  if(input.enabled===true)patch.nextAt=now();
  await (await state()).updateOne({_id:dbName},{$set:{...patch,configuredAt:now()},...(patch.intervalMinutes===undefined?{$setOnInsert:{intervalMinutes:DEFAULT_INTERVAL}}:{})},{upsert:true});
  return status(dbName);
 }
 async function queue(dbName){
  await target(dbName);
  const col=await state(),at=now();
  try{
   const d=await col.findOneAndUpdate({_id:dbName,$or:[{status:{$nin:['queued','running']}},{status:'running',leaseUntil:{$lte:at}}]},{$set:{status:'queued',runId:randomUUID(),phase:'queued',progress:null,error:null,queuedAt:at},$setOnInsert:{enabled:false,intervalMinutes:DEFAULT_INTERVAL}},{upsert:true,returnDocument:'after'});
   return publicState(d);
  }catch(error){if(error.code!==11000)throw error;return status(dbName);}
 }
 async function run(dbName){
  const col=await state(),at=now();
  const claimed=await col.findOneAndUpdate({_id:dbName,$and:[{$or:[{leaseUntil:{$exists:false}},{leaseUntil:{$lte:at}}]},{$or:[{status:'queued'},{status:'running'},{enabled:true,nextAt:{$lte:at},status:{$ne:'queued'}}]}]},{$set:{owner,leaseUntil:new Date(+at+LEASE_MS),status:'running',phase:'fetching',startedAt:at,finishedAt:null,error:null,runId:randomUUID()}},{returnDocument:'after'});
  if(!claimed)return;
  let lost=false;
  const own={_id:dbName,owner,runId:claimed.runId,status:'running'};
  const update=async patch=>{const r=await col.updateOne(own,{$set:{...patch,leaseUntil:new Date(+now()+LEASE_MS)}});if(!r.matchedCount){lost=true;throw Error('ריצת הסנכרון הועברה לשרת אחר');}};
  const heartbeat=setInterval(()=>update({}).catch(()=>{lost=true;}),30000);heartbeat.unref();
  const check=()=>{if(lost||stopped)throw Error('ריצת הסנכרון נעצרה; ניתן לנסות שוב');};
  try{
   const {client,connection,collection}=await target(dbName);
   const fetched=await fetchCatalog(connection,{onProgress:async progress=>{check();await update({phase:progress.phase,progress});}});
   check();
   if(!fetched.complete||fetched.scope!=='all-published-products')throw Error('מקור הקטלוג לא אישר כיסוי מלא');
   const products=client.db(dbName).collection(collection);
   const existing=await products.find({},{projection:{id:1,catalogSyncHash:1,...Object.fromEntries(CATALOG_SOURCE_FIELDS.map(k=>[k,1]))}}).limit(100001).toArray();
   if(existing.length>100000)throw Error('הקטלוג חרג ממגבלת 100,000 מוצרים');
   // A transient empty/filtered response must never retire most of a store.
   const live=existing.filter(p=>!p.notInStore).length;
   if(live>=20&&fetched.products.length<live/2)throw Error(`המקור החזיר ${fetched.products.length} מתוך ${live} מוצרים קיימים. העדכון נעצר לבדיקה`);
   const {writes,counts}=catalogChanges(existing,fetched.products,{at:now(),runId:claimed.runId});
   await update({phase:'saving',dirty:true,progress:{fetched:counts.fetched,total:counts.fetched,saved:0}});
   for(let i=0;i<writes.length;i+=500){check();await update({phase:'saving'});await products.bulkWrite(writes.slice(i,i+500),{ordered:false});await update({progress:{fetched:counts.fetched,total:counts.fetched,saved:Math.min(writes.length,i+500)}});}
   check();
   const module=client.db(dbName).collection('semantix_module');
   // Publish the invalidation only after the complete traversal and all writes.
   // Also re-notify after a previous partial write/restart, even with zero diffs.
   const head=await module.findOne({_id:'catalog:head'});
   const changed=writes.length>0||!head||claimed.dirty===true;
   await update({phase:'notifying'});
   if(changed)await module.updateOne({_id:'catalog:head'},{$set:{catalogVersion:claimed.runId,updatedAt:now(),products:counts.fetched}},{upsert:true});
   invalidate(dbName);
   const cacheCleared=changed?await clearCache(dbName):null;
   const finished=now(),lastSuccess={...counts,source:fetched.source,scope:fetched.scope,at:finished,durationMs:+finished-+at,cacheCleared,catalogVersion:changed?claimed.runId:head.catalogVersion};
   const settings=await col.findOne(own,{projection:{intervalMinutes:1}});
   await col.updateOne(own,{$set:{status:'completed',phase:'completed',finishedAt:finished,lastSuccess,error:null,nextAt:new Date(+finished+(settings?.intervalMinutes||DEFAULT_INTERVAL)*60000)},$unset:{owner:'',leaseUntil:'',dirty:''}});
  }catch(error){
   // Do not leak upstream bodies, URLs carrying keys, or connection details.
   const message=/^(Mongo|BSON)/.test(error.name||'')?'אירעה שגיאה במסד הנתונים; הריצה תנסה שוב':String(error.message||'סנכרון הקטלוג נכשל').replace(/(?:ck_|cs_)[A-Za-z0-9]+/g,'[redacted]').slice(0,500);
   await col.updateOne(own,{$set:{status:'failed',phase:'failed',finishedAt:now(),error:message,nextAt:new Date(+now()+5*60000)},$unset:{owner:'',leaseUntil:''}});
  }finally{clearInterval(heartbeat);}
 }
 async function tick(){
  if(ticking||stopped)return;ticking=true;
  try{
   const col=await state(),at=now();
   const jobs=await col.find({$or:[{status:'queued'},{status:'running',leaseUntil:{$lte:at}},{enabled:true,nextAt:{$lte:at}}]},{projection:{_id:1}}).limit(10).toArray();
   // Bound cross-store work; each store's page reader is separately bounded.
   for(let i=0;i<jobs.length;i+=2)await Promise.all(jobs.slice(i,i+2).map(j=>run(j._id)));
  }finally{ticking=false;}
 }
 function start(){if(timer)return;stopped=false;state().then(col=>Promise.all([col.createIndex({enabled:1,nextAt:1}),col.createIndex({status:1,leaseUntil:1})])).catch(()=>console.error('[catalog-sync] index initialization failed'));timer=setInterval(()=>tick().catch(()=>console.error('[catalog-sync] scheduler failed')),10000);timer.unref();}
 function stop(){stopped=true;clearInterval(timer);timer=null;}
 return {status,configure,queue,tick,run,start,stop};
}
