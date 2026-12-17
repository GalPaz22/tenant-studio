import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchWooCatalog,catalogChanges} from './core/woo-catalog-feed.mjs';
import {createCatalogSync} from './core/catalog-sync.mjs';
import {productRoutes} from './core/dashboard/api/routes/products.js';
import {configureDashboardStorage} from './core/dashboard/core/db.js';

const raw=id=>({id,name:'מוצר '+id,permalink:'https://shop.example/product/'+id,price:'12',regular_price:'15',stock_status:'instock',images:[],tags:[],categories:[]});
const product=id=>({id:String(id),name:'מוצר '+id,url:'https://shop.example/product/'+id,price:12,regularPrice:15,stockStatus:'instock',status:'publish',images:[],tags:[],categories:[],specifications:{},description:'תיאור',sku:'',sourceContentHash:'content-'+id,catalog_visibility:'visible',onSale:false});
const feed=products=>({products,complete:true,scope:'all-published-products',source:'fixture'});

function pageSource(rows,{publicIds=rows.map(r=>r.id),failPage,duplicate=false}={}){
 const calls=[];
 const fetchSource=async(input,options)=>{
  const u=new URL(input),n=Number(u.searchParams.get('page'));calls.push({u,options});
  if(failPage===n)throw Error('Source HTTP 503');
  const list=u.pathname.includes('/wp/v2/')?publicIds.map(id=>({id})):rows;
  const slice=list.slice((n-1)*100,n*100).map(r=>({...r}));if(duplicate&&n===2&&slice.length)slice[0]=list[0];
  return {body:JSON.stringify(slice),headers:{'x-wp-total':String(list.length),'x-wp-totalpages':String(Math.ceil(list.length/100))}};
 };
 return {fetchSource,calls};
}
test('Woo full feed exhausts pages, preserves backorders and rejects incomplete/filtered inventories',async()=>{
 const rows=Array.from({length:251},(_,i)=>raw(i+1));rows[0].stock_status='onbackorder';rows[1].stock_status='outofstock';
 const source=pageSource(rows),result=await fetchWooCatalog({url:'https://shop.example',key:'read-key',secret:'read-secret'},source);
 assert.equal(result.products.length,251);assert.equal(result.products[0].stockStatus,'onbackorder');assert.equal(result.products[1].stockStatus,'outofstock');
 assert.ok(source.calls.every(c=>c.options.headers.Authorization&&c.u.searchParams.get('status')==='publish'));
 assert.equal(source.calls.length,4,'all pages plus the final inventory stability check');
 await assert.rejects(fetchWooCatalog({url:'https://shop.example'},pageSource(rows,{publicIds:[...rows.map(r=>r.id),999]})),/מסתיר חלק/);
 await assert.rejects(fetchWooCatalog({url:'https://shop.example',key:'k',secret:'s'},pageSource(rows,{duplicate:true})),/כפולים/);
 await assert.rejects(fetchWooCatalog({url:'https://shop.example',key:'k',secret:'s'},{...pageSource(rows,{failPage:2}),sleep:async()=>{}}),/503/);
 const publicResult=await fetchWooCatalog({url:'https://shop.example'},pageSource(rows));assert.equal(publicResult.source,'woocommerce-public-verified');
});
test('catalog diff preserves native IDs, operator choices and AI; unchanged rows are not written and external drift is corrected',()=>{
 const before=[{_id:'a',id:'woo_product_1',hidden:true,boost:3,description1:'AI',embedding:[1]},{_id:'b',id:'woo_product_2'}];
 const first=catalogChanges(before,[product(1),product(3)],{runId:'r'});
 assert.deepEqual(first.counts,{fetched:2,added:1,updated:1,unchanged:0,removed:1});
 const update=first.writes[0].updateOne;assert.deepEqual(update.filter,{_id:'a'});assert.equal(update.update.$set.hidden,undefined);assert.equal(update.update.$set.boost,undefined);assert.equal(update.update.$set.description1,undefined);
 assert.equal(first.writes[1].updateOne.update.$setOnInsert.id,'woo_product_3');
 const old={...before[0],...update.update.$set};
 assert.equal(catalogChanges([old],[product(1)]).writes.length,0);
 assert.equal(catalogChanges([{...old,price:999}],[product(1)]).counts.updated,1);
 assert.equal(catalogChanges([{...old,notInStore:true}],[product(1)]).writes[0].updateOne.update.$set.notInStore,false);
 assert.throws(()=>catalogChanges([{id:1},{id:'woo_product_1'}],[]),/כפולים/);
});

const match=(row,query)=>Object.entries(query).every(([k,v])=>{
 if(k==='$or')return v.some(q=>match(row,q));if(k==='$and')return v.every(q=>match(row,q));
 const x=row[k];if(v&&typeof v==='object'&&!(v instanceof Date))return Object.entries(v).every(([op,n])=>op==='$nin'?!n.includes(x):op==='$ne'?x!==n:op==='$exists'?(x!==undefined)===n:op==='$lte'?x!==undefined&&x<=n:false);
 return x instanceof Date||v instanceof Date?+x===+v:x===v;
});
function fixture(){
 const tables=new Map(),writes=[];
 const rows=name=>{if(!tables.has(name))tables.set(name,[]);return tables.get(name);};
 const client={db(name){return {collection(collection){
  const data=rows(name+'.'+collection);
  const apply=(filter,update,upsert)=>{
   let row=data.find(r=>match(r,filter)),insert=false;
   if(!row&&upsert){if(data.some(r=>r._id===filter._id&&filter._id!==undefined))throw Object.assign(Error('duplicate'),{code:11000});row={_id:filter._id||'id-'+data.length,...(filter.id!==undefined?{id:filter.id}:{})};data.push(row);insert=true;}
   if(!row)return null;
   Object.assign(row,structuredClone(update.$set||{}),...(insert?[structuredClone(update.$setOnInsert||{})]:[]));for(const k of Object.keys(update.$unset||{}))delete row[k];return row;
  };
  return {
   find(q={}){let found=data.filter(r=>match(r,q));return {project(){return this;},sort(){return this;},skip(n){found=found.slice(n);return this;},maxTimeMS(){return this;},limit(n){found=found.slice(0,n);return this;},async toArray(){return structuredClone(found);}};},
   async countDocuments(q={}){return data.filter(r=>match(r,q)).length;},
   async findOne(q){return structuredClone(data.find(r=>match(r,q))||null);},
   async findOneAndUpdate(q,u,o={}){return structuredClone(apply(q,u,o.upsert));},
   async updateOne(q,u,o={}){return {matchedCount:apply(q,u,o.upsert)?1:0};},
   async bulkWrite(ops){writes.push(...ops);for(const {updateOne:o} of ops)apply(o.filter,o.update,o.upsert);},
  };
 }};}};
 rows('users.users').push({dbName:'shop',platform:'woocommerce',wooSiteUrl:'https://shop.example',credentials:{wooKey:'key',wooSecret:'secret'}});
 return {rows,writes,database:async()=>client,client};
}
const service=(f,extra={})=>createCatalogSync({...f,clearCache:async()=>true,invalidate:()=>{},...extra});
test('durable queue survives a new worker; manual/automatic runs share one lease and publish only complete changes',async()=>{
 const f=fixture(),one=service(f),p=product(1);let calls=0,release;
 const two=service(f,{fetchCatalog:async()=>{calls++;await new Promise(r=>{release=r;});return feed([p]);}});
 await one.queue('shop');const pending=two.tick();while(!release)await new Promise(r=>setImmediate(r));
 assert.equal((await one.status('shop')).status,'running');await one.queue('shop');await one.tick();assert.equal(calls,1);
 release();await pending;
 assert.equal((await one.status('shop')).lastSuccess.added,1);assert.equal(f.rows('shop.semantix_module')[0]._id,'catalog:head');
 assert.equal(f.rows('shop.products').length,1);
 const three=service(f,{fetchCatalog:async()=>feed([p])});await three.queue('shop');await three.tick();
 assert.equal((await three.status('shop')).lastSuccess.unchanged,1);assert.equal(f.writes.length,1);
 await assert.rejects(one.queue('foreign'),/WooCommerce/);assert.equal(f.rows('foreign.products').length,0);
});
test('failed partial reads leave products intact, settings redact credentials, timed runs work without a browser',async()=>{
 const f=fixture();let t=new Date('2026-11-01T00:00:00Z');
 const sync=service(f,{now:()=>t,fetchCatalog:async()=>{throw Error('Source HTTP 503');}});
 const settings=await sync.configure('shop',{enabled:true,intervalMinutes:15,key:'ck_'+'a'.repeat(32),secret:'cs_'+'b'.repeat(32)});
 assert.equal(settings.connection,undefined);assert.ok(!JSON.stringify(settings).includes('ck_'));
 await sync.tick();assert.equal((await sync.status('shop')).status,'failed');assert.equal(f.writes.length,0);assert.equal(f.rows('shop.semantix_module').length,0);
 t=new Date(+t+6*60000);
 const recovered=service(f,{now:()=>t,fetchCatalog:async()=>feed([product(1)])});await recovered.tick();assert.equal((await recovered.status('shop')).status,'completed');
 await recovered.configure('shop',{enabled:false});t=new Date(+t+86400000);await recovered.tick();assert.equal(f.writes.length,1);
});
test('a complete but unexpectedly empty feed cannot retire a populated store',async()=>{
 const f=fixture();f.rows('shop.products').push(...Array.from({length:30},(_,i)=>({_id:String(i),id:i+1})));
 const sync=service(f,{fetchCatalog:async()=>feed([])});await sync.queue('shop');await sync.tick();
 assert.equal((await sync.status('shop')).status,'failed');assert.match((await sync.status('shop')).error,/נעצר לבדיקה/);assert.equal(f.writes.length,0);
});
test('a worker reclaims an expired lease and publishes invalidation left dirty by a crashed writer',async()=>{
 const f=fixture(),p=product(1),write=catalogChanges([],[p],{runId:'crashed'}).writes[0].updateOne.update;
 f.rows('shop.products').push({_id:'old',...write.$setOnInsert,...write.$set});
 f.rows('shop.semantix_module').push({_id:'catalog:head',catalogVersion:'previous'});
 f.rows('control_plane.catalog_sync').push({_id:'shop',status:'running',owner:'dead-worker',leaseUntil:new Date(0),dirty:true,enabled:false});
 const sync=service(f,{fetchCatalog:async()=>feed([p])});await sync.tick();
 const status=await sync.status('shop');assert.equal(status.status,'completed');assert.equal(status.lastSuccess.unchanged,1);
 assert.notEqual(f.rows('shop.semantix_module')[0].catalogVersion,'previous');assert.equal(f.writes.length,0);
});
test('dashboard inventory excludes retired products and shows source categories of newly synced products',async()=>{
 const f=fixture(),handlers=new Map();
 f.rows('shop.products').push({_id:'live',id:1,name:'חדש',categories:['טיפוח']},{_id:'gone',id:2,name:'הוסר',notInStore:true});
 configureDashboardStorage({mongo:f.client,redis:null});
 try{
  await productRoutes({get:(path,fn)=>handlers.set(path,fn),put:()=>{}});
  const result=await handlers.get('/dashboard/products')({query:{},customerStore:{dbName:'shop'}},{});
  assert.equal(result.total,1);assert.equal(result.stats.total,1);assert.deepEqual(result.products[0].category,['טיפוח']);
 }finally{configureDashboardStorage(null);}
});
