import test from 'node:test';import assert from 'node:assert/strict';import {ObjectId} from 'mongodb';
import {checkedLayout,saveSearchLayout,readSearchLayout} from './core/dashboard/merchandising/search-layout.js';import {configureDashboardStorage} from './core/dashboard/core/db.js';
const matches=(row,q)=>Object.entries(q).every(([key,value])=>{if(key==='$or')return value.some(part=>matches(row,part));const actual=key.split('.').reduce((v,k)=>v?.[k],row);if(value?.$type)return typeof actual===value.$type;return Array.isArray(actual)?actual.includes(value):actual===value;});
const id=n=>n.toString(16).padStart(24,'0'),body=()=>({query:'  סרום  לפנים ',productIds:[id(1)],excludedProductIds:[id(2)],revision:null,by:'owner'});
test('query layout requires canonical identities, disjoint lists and explicit optimistic revision',()=>{
 assert.equal(checkedLayout(body()).query,'סרום לפנים');
 for(const delta of [{revision:undefined},{productIds:['foreign']},{excludedProductIds:[id(1)]},{productIds:Array(51).fill(id(1))},{query:''}])assert.throws(()=>checkedLayout({...body(),...delta}));
});
function fixture(){
 const rules=[],audits=[],rows=[1,2,3].map(n=>({_id:new ObjectId(id(n)),id:n,name:'Product '+n,stockStatus:'instock'}));let failAudit=false;
 const client={startSession:()=>({async withTransaction(fn){const before=rules.map(x=>({...x})),oldAudit=audits.length;try{await fn();}catch(e){rules.splice(0,rules.length,...before);audits.splice(oldAudit);throw e;}},async endSession(){}}),db(name){return {collection(collection){
  if(name==='own'&&collection==='products')return {find(q){const selected=q._id?.$in?rows.filter(p=>q._id.$in.some(x=>String(x)===String(p._id))):rows;return {async toArray(){return selected;}};}};
  if(collection==='catalog_change_audits')return {async insertOne(row){if(failAudit)throw Error('Audit down');audits.push(row);}};
  if(collection==='rules')return {async createIndex(){},async findOne(q){return rules.find(x=>matches(x,q))||null;},async insertOne(row){rules.push({...row,_id:new ObjectId()});},async updateOne(q,update){const n=rules.findIndex(x=>String(x._id)===String(q._id)&&x.updatedAt===q.updatedAt);if(n<0)return {matchedCount:0};rules[n]={...rules[n],...update.$set};return {matchedCount:1};}};
  throw Error('Unexpected tenant/collection: '+name+'.'+collection);
 }};}};
 return {client,rules,rows,audits,failAudit(){failAudit=true;}};
}
test('save scopes products to store, rejects stale edits and atomically records query-only removals',async()=>{
 const f=fixture(),originalFetch=globalThis.fetch;globalThis.fetch=async()=>Response.json({features:{}});configureDashboardStorage({mongo:f.client,redis:null});try{
  const first=await saveSearchLayout({dbName:'own',apiKey:'fixture'},body());assert.equal(first.saved,true);assert.equal(first.published,false);assert.deepEqual(f.rules[0].patch.excludedProductIds,[id(2)]);assert.equal(f.rules[0].condition.matchType,'exact');assert.equal(f.audits.length,1);
  await assert.rejects(()=>saveSearchLayout({dbName:'own',apiKey:'fixture'},body()),{status:409});
  await assert.rejects(()=>saveSearchLayout({dbName:'own',apiKey:'fixture'},{...body(),revision:first.revision,productIds:[id(999)]}),/אינו שייך/);
  const snapshot=await readSearchLayout({dbName:'own'},'סרום לפנים',[{id:'tenant:1'},{id:3}]);assert.deepEqual(snapshot.products.map(p=>p._id),[id(1),id(3)]);assert.equal(snapshot.excludedProducts[0]._id,id(2));
  f.failAudit();await assert.rejects(()=>saveSearchLayout({dbName:'own',apiKey:'fixture'},{...body(),revision:first.revision,productIds:[],excludedProductIds:[]}),/Audit down/);assert.equal(f.rules[0].status,'active');
 }finally{configureDashboardStorage(null);globalThis.fetch=originalFetch;}
});

test('dashboard-only saves, edits and reset activate through durable rules without Redis or deployment',async()=>{
 const f=fixture();configureDashboardStorage({mongo:f.client,redis:null});const seen=[];
 const options={request:async(url,init)=>{seen.push({url,init});return Response.json({features:{queryLayoutDatabases:['own']}});}};
 try{
  const store={dbName:'own',apiKey:'fixture'};
  const first=await saveSearchLayout(store,body(),options);assert.equal(first.published,true);assert.equal(first.activation,'automatic');assert.equal(first.maxDelaySeconds,15);
  const edited=await saveSearchLayout(store,{...body(),productIds:[id(3),id(1)],revision:first.revision},options);
  assert.equal(edited.activation,'automatic');assert.deepEqual(f.rules[0].patch.pinnedResults[0].productIds,[id(3),id(1)]);
  const reset=await saveSearchLayout(store,{...body(),productIds:[],excludedProductIds:[],revision:edited.revision},options);
  assert.equal(reset.published,true);assert.equal(f.rules[0].status,'disabled');assert.equal(f.audits.length,3);
  assert.equal(seen.length,3);assert.ok(seen.every(({url,init})=>url.pathname==='/health'&&init.redirect==='error'&&init.method===undefined));
 }finally{configureDashboardStorage(null);}
});

test('an old engine or another database cannot acknowledge automatic layout activation',async()=>{
 const f=fixture();configureDashboardStorage({mongo:f.client,redis:null});try{
  const result=await saveSearchLayout({dbName:'own',apiKey:'fixture'},body(),{request:async()=>Response.json({features:{querySearchLayouts:true,queryLayoutDatabases:['another']}})});
  assert.equal(result.saved,true);assert.equal(result.published,false);assert.equal(result.activation,undefined);
 }finally{configureDashboardStorage(null);}
});


test('search demo edits through any grouped phrase preserve the shared order, queries and exclusions',async()=>{
 const f=fixture();configureDashboardStorage({mongo:f.client,redis:null});
 const options={request:async()=>Response.json({features:{queryLayoutDatabases:['own']}})};
 const store={dbName:'own',apiKey:'fixture'};
 try{
  const first=await saveSearchLayout(store,body(),options);
  const queries=['סרום לפנים','סרום','face serum'];
  f.rules[0].condition.patterns=queries;
  f.rules[0].patch.pinnedResults=queries.map(query=>({...f.rules[0].patch.pinnedResults[0],query}));
  const snapshot=await readSearchLayout(store,'face serum',[{id:1}]);
  assert.equal(snapshot.revision,first.revision);assert.deepEqual(snapshot.pins,[id(1)]);assert.deepEqual(snapshot.excludedProductIds,[id(2)]);
  const saved=await saveSearchLayout(store,{...body(),query:'face serum',productIds:[id(3),id(1)],revision:snapshot.revision},options);
  assert.equal(f.rules.length,1);assert.equal(f.rules[0].merchantQuery,'סרום לפנים');
  assert.deepEqual(f.rules[0].condition.patterns,queries);
  assert.ok(f.rules[0].patch.pinnedResults.every(pin=>pin.matchType==='exact'&&JSON.stringify(pin.productIds)===JSON.stringify([id(3),id(1)])));
  const primary=await readSearchLayout(store,'סרום לפנים',[]);
  assert.equal(primary.revision,saved.revision);assert.deepEqual(primary.pins,[id(3),id(1)]);
  await assert.rejects(()=>saveSearchLayout(store,{...body(),query:'סרום',revision:first.revision},options),{status:409});
  assert.deepEqual(f.rules[0].patch.excludedProductIds,[id(2)]);
 }finally{configureDashboardStorage(null);}
});
