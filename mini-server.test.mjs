import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,symlink,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import express from 'express';
import {buildMiniServer,slugOf} from './mini-server.mjs';
import {existingProject} from './existing-client.mjs';
import {validateRankingRule} from './core/ranking.mjs';

// A tiny in-memory stand-in for the Mongo driver calls the module makes.
function fakeDb(rows,{fail=()=>false}={}){
 const sessions=new Map();
 const products={find:()=>({limit:()=>({batchSize:()=>({toArray:async()=>{if(fail())throw Error('mongo down');return rows.map(r=>({...r}));},close:async()=>{}})})})};
 const store={createIndex:async()=>{},insertMany:async docs=>{for(const d of docs)sessions.set(d._id,structuredClone(d));},findOne:async({_id})=>structuredClone(sessions.get(_id)??null)};
 return {collection:name=>name==='products'?products:store};
}

test('a tenant mini server plugs into a dashboard-server-shaped app behind its flag, with live stock and paging',async()=>{
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dashboard-'));
 const rows=[{id:'s1',name:'רוטב עגבניות שרי',categories:['רטבים'],stockStatus:'instock',price:12},
  ...Array.from({length:14},(_,i)=>({id:'v'+i,name:`עגבניה ${i}`,categories:['ירקות'],stockStatus:'instock',price:5+i}))];
 const p=existingProject('carmella',{dbName:'carmella-db',collection:'products'},rows);
 p.revisions[0].profile={...p.revisions[0].profile,rankingRules:[validateRankingRule({label:'fresh',field:'categories',values:['ירקות']})],pipeline:{...p.revisions[0].profile.pipeline,expansion:'off',pageSize:4}};
 p.productCards=p.productCards.map(c=>c.id.endsWith('v3')?{...c,specifications:{...c.specifications,taste:'מתוק'}}:c);
 try{
  const {manifest,files}=buildMiniServer(p);assert.equal(manifest.slug,slugOf(p));assert.equal(manifest.dbName,'carmella-db');
  for(const [name,content] of Object.entries(files)){await mkdir(dirname(join(dir,name)),{recursive:true});await writeFile(join(dir,name),content);}
  // DASHBOARD_NODE_MODULES=<dashboard-server>/node_modules checks the module against the real server's dependencies.
  await symlink(process.env.DASHBOARD_NODE_MODULES||join(root,'node_modules'),join(dir,'node_modules'));
  // Live Mongo differs from the snapshot: s1 is cheaper, v1 went out of stock, n1 is new.
  // Live Mongo also carries the feed's label fields, and v2 was taken out of the catalog (visibility "hidden").
  const live=[...rows.map(r=>r.id==='s1'?{...r,price:9}:r.id==='v1'?{...r,stockStatus:'outofstock'}:r.id==='v2'?{...r,catalog_visibility:'hidden'}:r.id==='v3'?{...r,offerId:333,salePrice:6,specialLabel:{printed:{enabled:true,value:8},digital:{enabled:true,value:3}}}:r),{id:'n1',name:'עגבניה חדשה',categories:['ירקות'],stockStatus:'instock',price:7}];
  const {createSemantixTenants}=await import(pathToFileURL(join(dir,'tenants/semantix-registry.mjs')).href);
  let userSwitch=null,merchandising=null;const db=fakeDb(live),tenants=createSemantixTenants({getDb:async name=>(assert.equal(name,'carmella-db'),db),merchandise:(req,matches)=>merchandising?merchandising(req,matches):matches});
  const app=express();app.use(express.json());app.use((req,_res,next)=>{req.store={dbName:req.get('X-Store'),semantix:userSwitch};next();});
  app.post('/search',tenants.search,(_req,res)=>res.json({legacy:true}));app.get('/search/load-more',tenants.loadMore,(_req,res)=>res.json({legacy:true}));
  app.get('/autocomplete',tenants.autocomplete,(_req,res)=>res.json([{legacy:true}]));
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  const post=(body,store='carmella-db')=>fetch(base+'/search',{method:'POST',headers:{'Content-Type':'application/json','X-Store':store},body:JSON.stringify(body)}).then(r=>r.json());
  try{
   assert.deepEqual(await post({query:'עגבניות',modern:true}),{legacy:true},'off by default: the existing pipeline answers');
   const suggest=(q,store='carmella-db')=>fetch(base+'/autocomplete?query='+encodeURIComponent(q),{headers:{'X-Store':store}}).then(r=>r.json());
   assert.deepEqual(await suggest('עגב'),[{legacy:true}],'off by default: the existing autocomplete answers');
   process.env.SEMANTIX_TENANTS=manifest.slug;assert.deepEqual(await post({query:'עגבניות',modern:true}),{legacy:true},'env does not switch a module on');delete process.env.SEMANTIX_TENANTS;
   userSwitch={module:manifest.slug,enabled:true};
   assert.deepEqual(await post({query:'עגבניות',modern:true},'someone-else'),{legacy:true},'other stores are untouched');
   const r=await post({query:'עגבניות',limit:10,modern:true});
   assert.equal(r.metadata.searchEngine,'semantix-'+manifest.slug);assert.deepEqual(r.metadata.ranking,['fresh']);
   assert.ok(!r.products.some(x=>x.id.endsWith('v1')),'live stock hides a product that went out of stock');
   assert.ok(!r.products.some(x=>x.id.endsWith('v2')),'a product whose catalog visibility is hidden is not returned');
   assert.ok(r.products.some(x=>x.title==='עגבניה חדשה')||r.pagination.hasMore,'a new product is searchable');
   assert.equal(r.products.at(-1)?.categories?.[0]==='רטבים'||r.pagination.hasMore,true);
   assert.equal(r.products.find(x=>x.id.endsWith('v3'))?.specifications?.taste,'מתוק','enriched snapshot fields are kept');
   assert.ok(r.pagination.nextToken.startsWith(manifest.tokenPrefix));
   const more=await fetch(base+'/search/load-more?token='+encodeURIComponent(r.pagination.nextToken)+'&limit=10',{headers:{'X-Store':'carmella-db'}}).then(x=>x.json());
   const all=[...r.products,...more.products];assert.equal(all.length,r.total);assert.equal(new Set(all.map(x=>x.id)).size,all.length);
   assert.equal(all.find(x=>x.id.endsWith('s1')).price,9,'live price');assert.equal(all.find(x=>x.id.endsWith('v3')).specialLabel.printed.value,8,'label fields ride along in search results');assert.equal(all.at(-1).id.endsWith('s1'),true,'the sauce ranks after fresh tomatoes');
   const paged=await post({query:'עגבניות',modern:true});assert.equal(paged.products.length,4,'no limit from the storefront: the tenant page size');
   const next=await fetch(base+'/search/load-more?token='+encodeURIComponent(paged.pagination.nextToken),{headers:{'X-Store':'carmella-db'}}).then(x=>x.json());assert.equal(next.products.length,4,'load-more pages use it too');
   const bad=await fetch(base+'/search/load-more?token='+manifest.tokenPrefix+'nope',{headers:{'X-Store':'carmella-db'}});assert.equal(bad.status,410);
   // Suggestions follow the module: an unfinished word is completed from the catalog, live stock and rules apply,
   // rows keep the storefront's shape, and what the module cannot answer goes to the existing autocomplete.
   const typed=await suggest('עגב');assert.ok(typed.length>=4&&typed.every(x=>x.source==='products'&&x.suggestion&&x.id&&x.suggestion.includes('עגבני')));
   assert.ok(!typed.some(x=>x.id.endsWith('v1')),'a product that went out of stock is not suggested');assert.ok(!typed.some(x=>x.id.endsWith('v2')));
   const labelled=(await suggest('עגבניה 3')).find(x=>x.id.endsWith('v3'));assert.equal(labelled.offerId,333);assert.equal(labelled.salePrice,6);assert.equal(labelled.specialLabel.digital.value,3,'label fields ride along in suggestions');assert.equal(typed[0].description,undefined);
   assert.ok((await suggest('עגבניה חד')).some(x=>x.suggestion==='עגבניה חדשה'),'the last word may be unfinished');
   const wide=await fetch(base+'/autocomplete?limit=24&query='+encodeURIComponent('עגבניות'),{headers:{'X-Store':'carmella-db'}}).then(r=>r.json());
   assert.equal(wide.at(-1).id.endsWith('s1'),true,'ranking rules order suggestions too: the sauce comes after fresh tomatoes');
   assert.deepEqual(await suggest('zzzqqq'),[{legacy:true}]);assert.deepEqual(await suggest('עגב','someone-else'),[{legacy:true}]);
   let arranged,calls=0;merchandising=async(req,matches)=>{assert.equal(req.body.query,'עגבניות');calls++;arranged=[...matches].reverse().slice(1);return arranged;};
   const edited=await post({query:'עגבניות',modern:true,limit:4});
   assert.deepEqual(edited.products.map(p=>p.id),arranged.slice(0,4).map(p=>p.id));assert.equal(edited.total,arranged.length);
   merchandising=()=>assert.fail('Existing cursors must keep their saved order');
   const editedMore=await fetch(base+'/search/load-more?token='+encodeURIComponent(edited.pagination.nextToken)+'&limit=50',{headers:{'X-Store':'carmella-db'}}).then(r=>r.json());
   assert.deepEqual([...edited.products,...editedMore.products].map(p=>p.id),arranged.map(p=>p.id));assert.equal(calls,1);
   merchandising=async(req,matches)=>{assert.equal(req.method,'GET');assert.equal(req.query.query,'עגבניות');arranged=[...matches].reverse().slice(1);return arranged;};
   const editedSuggestions=await suggest('עגבניות');assert.deepEqual(editedSuggestions.map(p=>p.id),arranged.slice(0,8).map(p=>p.id));
   merchandising=async()=>[];assert.deepEqual(await suggest('עגבניות'),[],'an intentionally cleared autocomplete cannot fall through to legacy');
   assert.deepEqual(await suggest('zzzqqq'),[{legacy:true}],'an unhandled empty query retains legacy fallback');
  }finally{server.close();}
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('export writes the module into a local dashboard-server, verifies it loads, backs up the previous version and never overwrites foreign folders',async()=>{
 const {exportToDashboard,dashboardStatus}=await import('./core/dashboard-export.mjs');
 const published=[],publish=async(proj,slug)=>{published.push(slug);return {revision:proj.revisions.at(-1).number};};
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dash-local-')),backups=join(dir,'..',`${dir.split('/').pop()}-backups`);
 try{
  await mkdir(join(dir,'tenants/garmin'),{recursive:true});await writeFile(join(dir,'server.js'),'// server');await symlink(process.env.DASHBOARD_NODE_MODULES||join(root,'node_modules'),join(dir,'node_modules'));
  assert.deepEqual(await dashboardStatus(dir),{dir,found:true,wired:false,autocompleteWired:false,userField:false});
  const p=existingProject('carmella',{dbName:'carmella-db'},[{id:'1',name:'עגבניה',categories:['ירקות'],stockStatus:'instock'}]);
  const first=await exportToDashboard(p,{dir,backups,publish});assert.equal(first.verified.ok,true,first.verified.error);assert.equal(first.backup,null);assert.match(first.enable,/semantix:\{module:"carmella",enabled:true\}/);
  assert.deepEqual(published,['carmella'],'the data is published to the store database');assert.equal(existsSync(join(dir,'tenants/carmella/snapshot.json')),false,'no catalog data on disk or in git');
  const {codeStatus}=await import('./core/dashboard-export.mjs'),exported={...p,dashboardExport:{slug:'carmella'}};
  assert.equal((await codeStatus(exported,{dir})).engineChanged,false,'freshly exported code matches the studio');
  await writeFile(join(dir,'tenants/carmella/engine/runtime.mjs'),'// older engine');
  const stale=await codeStatus(exported,{dir});assert.equal(stale.action,'export');assert.deepEqual(stale.changedFiles,['engine/runtime.mjs']);
  const second=await exportToDashboard(p,{dir,backups,publish});assert.ok(second.backup,'previous version moved to backups');
  const garmin=existingProject('garmin',{dbName:'garmin'},[{id:'1',name:'שעון',stockStatus:'instock'}]);
  await writeFile(join(dir,'tenants/garmin/routes.mjs'),'// hand-written');
  const g=await exportToDashboard(garmin,{dir,backups,publish});assert.equal(g.slug,'garmin-semantix','a hand-written tenant keeps its folder; the module takes its own name');assert.equal(g.verified.ok,true,g.verified.error);
  assert.equal(await readFile(join(dir,'tenants/garmin/routes.mjs'),'utf8'),'// hand-written');
  assert.equal((await exportToDashboard({...garmin,dashboardExport:{slug:g.slug}},{dir,backups,publish})).slug,'garmin-semantix','stable across exports');
  await writeFile(join(dir,'server.js'),"import {createSemantixTenants} from './tenants/semantix-registry.mjs';app.post('/search',semantixTenants.search);app.get('/x',semantixTenants.loadMore)");assert.equal((await dashboardStatus(dir)).wired,true);
 }finally{await rm(dir,{recursive:true,force:true});await rm(backups,{recursive:true,force:true});}
});

test('production control: a Mongo switch overrides env, rolls out by share, has a kill switch, and failures fall back to the existing search',async()=>{
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dashboard-ctl-'));
 const p=existingProject('shop',{dbName:'shop-db'},[{id:'1',name:'עגבניה',categories:['ירקות'],stockStatus:'instock'}]);
 p.revisions[0].profile={...p.revisions[0].profile,pipeline:{...p.revisions[0].profile.pipeline,expansion:'off'}};
 try{
  const {manifest,files}=buildMiniServer(p);for(const [name,content] of Object.entries(files)){await mkdir(dirname(join(dir,name)),{recursive:true});await writeFile(join(dir,name),content);}
  await symlink(process.env.DASHBOARD_NODE_MODULES||join(root,'node_modules'),join(dir,'node_modules'));
  let user=null,down=false,clock=1e12;const db=fakeDb([{id:'1',name:'עגבניה',categories:['ירקות'],stockStatus:'instock'}]);
  const users={collection:()=>({find:()=>({toArray:async()=>user?[{username:'shop',dbName:'shop-db',semantix:user}]:[]})})};
  const {createSemantixTenants}=await import(pathToFileURL(join(dir,'tenants/semantix-registry.mjs')).href+'?ctl');
  const tenants=createSemantixTenants({getDb:async name=>{if(name==='users')return users;if(down)throw Error('mongo down');return db;},now:()=>clock,breaker:{failures:2,windowMs:60000,coolMs:300000}});
  const app=express();app.use(express.json());app.use((req,_res,next)=>{req.store={dbName:req.get('X-Store')||'shop-db',semantix:user};next();});
  app.post('/search',tenants.search,(_req,res)=>res.json({legacy:true}));app.get('/semantix/status',(req,res)=>tenants.statusRoute(req,res));
  const server=app.listen(0);await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
  const search=(session='a')=>fetch(base+'/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'עגבניה',modern:true,session_id:session})}).then(r=>r.json());
  const engine=r=>r.legacy?'legacy':r.metadata?.searchEngine;
  try{
   assert.equal(engine(await search()),'legacy','no field on the user: off');
   user={module:manifest.slug,enabled:true};assert.equal(engine(await search()),'semantix-'+manifest.slug,'the user field switches the module on');
   const why=async()=>(await fetch(base+'/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query:'עגבניה',modern:true,session_id:'a'})})).headers.get('X-Semantix-Decision');
   assert.equal(await why(),manifest.slug+' on','the decision is visible on the response');
   user={module:'someone-else',enabled:true};assert.equal(engine(await search()),'legacy','a field naming another module does not');
   assert.equal(await why(),manifest.slug+' off:user-other-module');user={module:manifest.slug,enabled:false};assert.equal(await why(),manifest.slug+' off:enabled-false');user={module:'someone-else',enabled:true};
   user={module:manifest.slug,enabled:false};assert.equal(engine(await search()),'legacy','enabled:false switches it off');
   user={module:manifest.slug,enabled:true,percent:50};const served=new Set();for(let i=0;i<40;i++)served.add(engine(await search('s'+i)));assert.deepEqual([...served].sort(),['legacy','semantix-'+manifest.slug],'50% rollout splits sessions');
   assert.equal(engine(await search('same')),engine(await search('same')),'a session stays on one side');
   user={module:manifest.slug,enabled:true,percent:100};process.env.SEMANTIX_OFF='1';assert.notEqual(engine(await search()),'legacy','environment does not override the user switch');delete process.env.SEMANTIX_OFF;
   down=true;assert.equal(engine(await search()),'legacy','a failure falls back to the existing search');await search();
   down=false;assert.equal(engine(await search()),'legacy','the circuit stays open after repeated failures');
   clock+=301000;assert.equal(engine(await search()),'semantix-'+manifest.slug,'and closes after the cool-down');
   assert.equal((await fetch(base+'/semantix/status')).status,404,'status is hidden without the admin token');
   process.env.SEMANTIX_ADMIN_TOKEN='t';const st=await (await fetch(base+'/semantix/status',{headers:{'X-Semantix-Admin':'t'}})).json();
   const t=st.tenants[0];assert.equal(t.slug,manifest.slug);assert.deepEqual(t.users.map(u=>[u.username,u.enabled,u.matchesDb]),[['shop',true,true]]);assert.equal(t.fellBack,2);assert.ok(t.served>0);assert.equal(t.lastError.message,'mongo down');
  }finally{server.close();delete process.env.SEMANTIX_ADMIN_TOKEN;}
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('the studio writes the switch onto every key-holding user of the store (the ones search requests come from)',async()=>{
 const {setControl,readControl,userFilter}=await import('./core/production-control.mjs');
 // Garmin's real shape: the store user and a staff user have API keys; a studio login without a key never reaches /search.
 const docs=[{name:'garmin',dbName:'garmin',apiKey:'k1',platform:'woocommerce'},{username:'garmin',dbName:'garmin'},{name:'Ophir',dbName:'garmin',apiKey:'k2'},{name:'other',dbName:'other',apiKey:'k3'}];
 const matches=f=>d=>Object.entries(f).every(([k,v])=>v&&typeof v==='object'?typeof d[k]==='string'&&d[k]!=='':d[k]===v);
 const users={countDocuments:async f=>docs.filter(matches(f)).length,updateMany:async(f,{$set})=>{const hit=docs.filter(matches(f));hit.forEach(d=>Object.assign(d,$set));return {modifiedCount:hit.length};},
  find:f=>({limit:()=>({toArray:async()=>docs.filter(matches(f))})})};
 const client={db:()=>({collection:()=>users})},garmin={existingClient:{username:'garmin',dbName:'garmin'}};
 const w=await setControl(garmin,'garmin-semantix',{enabled:true,percent:25},{client,revision:9});
 assert.equal(w.users,2);assert.deepEqual(docs.map(d=>d.semantix?.module||null),['garmin-semantix',null,'garmin-semantix',null]);
 const r=await readControl(garmin,{client});assert.equal(r.consistent,true);assert.equal(r.control.enabled,true);assert.equal(r.users.length,2);
 docs[2].semantix={...docs[2].semantix,enabled:false};const mixed=await readControl(garmin,{client});assert.equal(mixed.consistent,false);assert.equal(mixed.control.enabled,false);
 assert.deepEqual(userFilter({dashboardExport:{dbName:'garmin'}}),{dbName:'garmin',apiKey:{$type:'string',$ne:''}});assert.throws(()=>userFilter({}),/users\.users/);
 await assert.rejects(setControl({existingClient:{dbName:'missing'}},'x',{enabled:true},{client}),/לא נמצא משתמש/);
 await assert.rejects(setControl(garmin,'x',{enabled:'yes'},{client}),/enabled/);
});

// An in-memory stand-in for the semantix_module collection (the calls publishModule and the module make).
function fakeModuleCollection(){
 const docs=new Map(),match=(d,f)=>Object.entries(f).every(([k,v])=>v&&typeof v==='object'&&'$nin' in v?!v.$nin.includes(d[k]):d[k]===v);
 return {docs,reads:0,fail:false,
  async findOne(f){this.reads++;if(this.fail)throw Error('mongo down');return structuredClone(docs.get(f._id)??null);},
  async replaceOne(f,doc){docs.set(f._id,{_id:f._id,...doc});},
  async deleteMany(f){for(const [id,d] of docs)if(match(d,f))docs.delete(id);},
  find(f){return {toArray:async()=>{if(this.fail)throw Error('mongo down');return [...docs.values()].filter(d=>match(d,f)).map(d=>({...d,data:Buffer.from(d.data)}));}};}};
}

test('approved revisions are published to the store database and the running module switches to them without a deploy',async()=>{
 const {publishModule,readPublished,editionKey}=await import('./core/module-publish.mjs');
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dash-pub-'));
 const rows=[{id:'1',name:'עגבניה',categories:['ירקות'],stockStatus:'instock',price:5,ItemID:1,Makat:'M-1',CustomFields:[{Name:'נפח',ItemValue:'1 ק"ג'}],embedding:[0.1,0.2],mendelsonUrl:'https://other.example/p'},{id:'2',name:'רוטב עגבניות',categories:['רטבים'],stockStatus:'instock',price:9}];
 const p=existingProject('shop',{dbName:'shop-db'},rows);
 p.revisions[0].profile={...p.revisions[0].profile,pipeline:{...p.revisions[0].profile.pipeline,expansion:'off'}};
 const col=fakeModuleCollection(),client={db:name=>(assert.equal(name,'shop-db'),{collection:c=>(assert.equal(c,'semantix_module'),col)})};
 try{
  // As the export writes it: code only, no profile.json / snapshot.json.
  const {manifest,files}=buildMiniServer(p);for(const [name,content] of Object.entries(files)){if(/\/(snapshot|profile)\.json$/.test(name))continue;await mkdir(dirname(join(dir,name)),{recursive:true});await writeFile(join(dir,name),content);}
  await symlink(process.env.DASHBOARD_NODE_MODULES||join(root,'node_modules'),join(dir,'node_modules'));
  const {createTenantSearch,mergeLive}=await import(pathToFileURL(join(dir,'tenants',manifest.slug,'search.mjs')).href);
  // Live rows: an out-of-stock product without a price, or one the latest catalog sync missed, is served hidden.
  const sync=[{...rows[0],stockStatus:'outofstock',lastSeenAt:'2026-10-14T08:00:00Z'},{...rows[1],stockStatus:'outofstock',lastSeenAt:'2026-10-07T08:00:00Z'}];
  assert.deepEqual(mergeLive(p.productCards,sync,p.revisions[0].profile,p.id).map(c=>c.hidden),[false,true]);
  // WooCommerce's popular flag and sales follow the live rows: no new edition needed.
  const popular=mergeLive(p.productCards,[{...rows[0],isWooPopular:false},{...rows[1],isWooPopular:true,total_sales:40}],p.revisions[0].profile,p.id);
  assert.deepEqual(popular.map(c=>c.tags.includes('isWooPopular')),[false,true]);assert.equal(popular[1].popularity,40);
  assert.equal(mergeLive(popular,[{...rows[0],isWooPopular:false},{...rows[1],isWooPopular:false}],p.revisions[0].profile,p.id)[1].tags.includes('isWooPopular'),false);
  let clock=0;const search=createTenantSearch({loadRows:async()=>rows,now:()=>clock}),products={};
  const ask=q=>search({collection:products,moduleStore:col,request:{query:q,limit:10}});
  await assert.rejects(ask('עגבניה'),/No published module data/,'nothing published: the registry falls back to the existing search');
  const first=await publishModule(p,manifest.slug,{client});assert.equal(first.revision,1);assert.equal(first.unchanged,false);
  assert.equal((await publishModule(p,manifest.slug,{client})).unchanged,true,'publishing the same edition writes nothing');
  clock+=30000;const r1=await ask('עגבניה');assert.equal(r1.metadata.revision,1);assert.equal(r1.matches[0].id.endsWith(':1')||r1.matches[0].id==='1',true);
  const hit=r1.matches[0];assert.equal(hit.ItemID,1);assert.equal(hit.Makat,'M-1');assert.equal(hit.price,5,'the engine card wins on a clash');
  assert.equal(['CustomFields','embedding','mendelsonUrl'].some(k=>k in hit),false,'only the listed source fields are sent');
  // An approved change in the studio: sauces first.
  const before=editionKey(p);p.revisions.push({number:2,profile:{...p.revisions[0].profile,rankingRules:[validateRankingRule({label:'sauces',field:'categories',values:['רטבים']})]}});assert.notEqual(editionKey(p),before);
  const second=await publishModule(p,manifest.slug,{client});assert.equal(second.previous,first.digest);
  assert.equal((await ask('עגבניה')).metadata.revision,1,'the head is checked at most every 30 s');
  // The new edition is built in the background: the request that finds it is still answered by revision 1, without waiting.
  clock+=30000;assert.equal((await ask('עגבניה')).metadata.revision,1,'no shopper waits for the rebuild');await new Promise(r=>setTimeout(r,50));
  let r2;for(let i=0;i<100;i++){r2=await ask('עגבניה');if(r2.metadata.revision===2)break;await new Promise(r=>setTimeout(r,5));}assert.equal(r2.metadata.revision,2,'picked up without a deploy');assert.deepEqual(r2.metadata.ranking,['sauces']);assert.match(String(r2.matches[0].id),/2$/);
  const reads=col.reads;await ask('עגבניה');await ask('רוטב');assert.equal(col.reads,reads,'searches between checks do not touch the module collection');
  assert.deepEqual([...col.docs.values()].filter(d=>d.kind==='part').map(d=>d.digest).sort(),[first.digest,second.digest].sort(),'the previous edition is kept for readers mid-switch');
  p.revisions.push({number:3,profile:p.revisions[0].profile});await publishModule(p,manifest.slug,{client});
  assert.equal([...col.docs.values()].some(d=>d.digest===first.digest),false,'older editions are cleaned up');
  col.fail=true;clock+=30000;assert.equal((await ask('עגבניה')).metadata.revision,2,'a failed check keeps serving the edition in memory');
  col.fail=false;assert.equal((await readPublished(p,manifest.slug,{client})).revision,3);
  // Catalog rows: only the first load makes a search wait; expired rows answer at once and are refreshed in the background.
  const {createRowLoader}=await import(pathToFileURL(join(dir,'tenants',manifest.slug,'search.mjs')).href);
  let loads=0,t=0,gate=null;const cursor={toArray:async()=>{loads++;if(loads>1)await new Promise(r=>{gate=r;});return [{id:loads}];},close:async()=>{}};cursor.limit=cursor.batchSize=cursor.sort=cursor.project=()=>cursor;const coll={find:()=>cursor};
  const loadRows=createRowLoader({ttlMs:1000,now:()=>t});
  assert.deepEqual(await loadRows(coll),[{id:1}]);t=2000;
  assert.deepEqual(await loadRows(coll),[{id:1}],'expired rows answer at once');assert.equal(loads,2,'and are refreshed in the background');
  gate();await new Promise(r=>setTimeout(r,0));assert.deepEqual(await loadRows(coll),[{id:2}]);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('a completed catalog sync refreshes text, stock, new and removed products within seconds without a new edition',async()=>{
 const {publishModule}=await import('./core/module-publish.mjs');
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dash-catalog-sync-'));
 let live=[{id:'1',name:'עגבניה',categories:['ירקות'],stockStatus:'instock',price:5},{id:'2',name:'מלפפון',categories:['ירקות'],stockStatus:'instock',price:4}];
 const p=existingProject('fresh',{dbName:'fresh-db'},live);p.revisions[0].profile.pipeline.expansion='off';
 const col=fakeModuleCollection(),client={db:()=>({collection:()=>col})};
 try{
  const {manifest,files}=buildMiniServer(p);for(const [name,content] of Object.entries(files)){if(/\/(snapshot|profile)\.json$/.test(name))continue;await mkdir(dirname(join(dir,name)),{recursive:true});await writeFile(join(dir,name),content);}
  await symlink(join(root,'node_modules'),join(dir,'node_modules'));await publishModule(p,manifest.slug,{client});
  const {createTenantSearch,createRowLoader}=await import(pathToFileURL(join(dir,'tenants',manifest.slug,'search.mjs')).href);
  let clock=0,reads=0;
  const products={find(){reads++;const cursor={toArray:async()=>structuredClone(live),close:async()=>{}};cursor.limit=cursor.batchSize=()=>cursor;return cursor;}};
  const search=createTenantSearch({loadRows:createRowLoader({now:()=>clock}),now:()=>clock});
  const ask=q=>search({collection:products,moduleStore:col,request:{query:q,limit:10}});
  const suggest=q=>search.suggest({collection:products,moduleStore:col,query:q,limit:10});
  assert.equal((await ask('מלפפון')).matches.length,1);
  live=[{...live[0],name:'פלפל אדום',description:'פלפל מהחנות',sourceContentHash:'changed',price:11},{...live[1],notInStore:true},{id:'3',name:'חציל',stockStatus:'instock',price:6,sourceContentHash:'new'}];
  col.docs.set('catalog:head',{_id:'catalog:head',catalogVersion:'sync-1'});clock=15001;
  await suggest('חציל');await new Promise(r=>setTimeout(r,0));await suggest('חציל');await new Promise(r=>setTimeout(r,50));
  assert.equal((await ask('חציל')).matches.length,1);assert.equal((await suggest('מלפפון')).matches.length,0,'removed product is not suggested');
  const changed=(await ask('פלפל')).matches.find(m=>String(m.id).endsWith('1'));assert.equal(changed.title,'פלפל אדום');assert.equal(changed.price,11);
  assert.equal((await ask('פלפל')).metadata.revision,1);assert.equal(reads,2,'one full read per catalog version');
  // Changing just the approved profile must not lose fresh source text when
  // the loader holds slim rows against the older snapshot.
  p.revisions.push({number:2,profile:{...p.revisions[0].profile,name:'עדכון כללים'}});await publishModule(p,manifest.slug,{client});clock=45002;
  await ask('פלפל');await new Promise(r=>setTimeout(r,50));assert.equal((await ask('פלפל')).matches[0].title,'פלפל אדום');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('the catalog version check holds no search, and a sync finishing during a read is read again',async()=>{
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dash-catalog-check-'));
 const p=existingProject('held',{dbName:'held-db'},[{id:'1',name:'עגבניה',stockStatus:'instock',price:5}]);
 try{
  const {manifest,files}=buildMiniServer(p);for(const [name,content] of Object.entries(files)){if(/\/(snapshot|profile)\.json$/.test(name))continue;await mkdir(dirname(join(dir,name)),{recursive:true});await writeFile(join(dir,name),content);}
  await symlink(join(root,'node_modules'),join(dir,'node_modules'));
  const {createRowLoader}=await import(pathToFileURL(join(dir,'tenants',manifest.slug,'search.mjs')).href);
  let clock=0,reads=0,head={catalogVersion:'a'},holdCheck=false,holdRead=false,openCheck=()=>{},openRead=()=>{};
  const tick=()=>new Promise(r=>setTimeout(r,5));
  const products={find(){const read=++reads;const cursor={toArray:async()=>{if(read===3)await new Promise(r=>openRead=r);return [{id:'1',price:read}];},close:async()=>{}};cursor.limit=cursor.batchSize=()=>cursor;return cursor;}};
  const store={findOne:async()=>{if(holdCheck)await new Promise(r=>openCheck=r);return head;}};
  const load=createRowLoader({now:()=>clock}),first=await load(products,store);assert.equal(first.catalogVersion,'a');
  head={catalogVersion:'b'};holdCheck=true;clock=15001;
  assert.equal(await load(products,store),first,'an open check holds no search');assert.equal(reads,1);
  holdCheck=false;openCheck();await tick();assert.equal(reads,2);assert.equal((await load(products,store)).catalogVersion,'b');
  clock=43300000;await load(products,store);await tick();assert.equal(reads,3);head={catalogVersion:'c'};clock+=15001;await load(products,store);await tick();
  openRead();await tick();assert.equal((await load(products)).catalogVersion,'b','rows are labelled with the version they were read after');
  await tick();assert.equal(reads,4);assert.equal((await load(products)).catalogVersion,'c');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('between builds the module holds slim rows and no parsed edition cards, and hashes the catalog once per load',async()=>{
 const {publishModule}=await import('./core/module-publish.mjs');
 const root=fileURLToPath(new URL('.',import.meta.url)),dir=await mkdtemp(join(tmpdir(),'dash-slim-'));
 const rows=[{id:'1',name:'עגבניה',description:'עגבניה אדומה מהשדה',specifications:{origin:'ישראל'},categories:['ירקות'],stockStatus:'instock',price:5,ItemID:11},
  {id:'2',name:'רוטב עגבניות',description:'רוטב ביתי',categories:['רטבים'],stockStatus:'instock',price:9},
  {id:'3',name:'מלפפון',description:'מלפפון פריך',categories:['ירקות'],stockStatus:'instock',price:4}];
 const p=existingProject('slim',{dbName:'slim-db'},rows);
 p.revisions[0].profile={...p.revisions[0].profile,pipeline:{...p.revisions[0].profile.pipeline,expansion:'off'}};
 const col=fakeModuleCollection(),client={db:()=>({collection:()=>col})};
 try{
  const {manifest,files}=buildMiniServer(p);for(const [name,content] of Object.entries(files)){if(/\/(snapshot|profile)\.json$/.test(name))continue;await mkdir(dirname(join(dir,name)),{recursive:true});await writeFile(join(dir,name),content);}
  await symlink(process.env.DASHBOARD_NODE_MODULES||join(root,'node_modules'),join(dir,'node_modules'));
  const {createTenantSearch,createRowLoader}=await import(pathToFileURL(join(dir,'tenants',manifest.slug,'search.mjs')).href);
  // A new product the published edition has no card for yet: it must keep its text to be processed at build time.
  const live=[...rows,{id:'4',name:'חציל',description:'חציל לקלייה',categories:['ירקות'],stockStatus:'instock',price:6}];
  let finds=0;const products={find:()=>{finds++;const cursor={toArray:async()=>live.map(r=>({...r})),close:async()=>{}};cursor.limit=cursor.batchSize=()=>cursor;return cursor;}};
  let editionReads=0;const find=col.find.bind(col);col.find=f=>(editionReads++,find(f));
  await publishModule(p,manifest.slug,{client});
  let clock=0;const loadRows=createRowLoader({now:()=>clock}),search=createTenantSearch({loadRows,now:()=>clock});
  const ask=q=>search({collection:products,moduleStore:col,request:{query:q,limit:10}});
  const hit=(await ask('עגבניה')).matches.find(m=>String(m.id).endsWith('1'));assert.equal(hit.ItemID,11);assert.equal(hit.price,5);
  assert.equal((await ask('חציל')).matches.length,1,'a product added since the edition is searchable');
  const cached=await loadRows(products),byId=Object.fromEntries(cached.map(r=>[r.id,r]));
  assert.deepEqual(byId['1'],{id:'1',stockStatus:'instock',price:5,categories:['ירקות'],ItemID:11},'covered rows keep live fields, source fields and taxonomy memberships');
  assert.equal(byId['4'].description,'חציל לקלייה','a row the edition lacks keeps its text');
  // The next edition drops product 3: its slimmed row is read again in full before the build, so it stays searchable.
  p.productCards=p.productCards.filter(c=>!String(c.id).endsWith('3'));p.revisions.push({number:2,profile:p.revisions[0].profile});
  await publishModule(p,manifest.slug,{client});clock+=30000;
  assert.equal(finds,1);await ask('מלפפון');await new Promise(r=>setTimeout(r,50));
  for(let i=0;i<100&&finds<2;i++){await ask('מלפפון');await new Promise(r=>setTimeout(r,5));}
  assert.equal(finds,2,'the build reloaded the catalog');
  const r=await ask('מלפפון');assert.equal(r.metadata.revision,2);assert.equal(r.matches.length,1);assert.equal(r.matches[0].name??r.matches[0].title,'מלפפון');
  // Twice a day the live rows are folded in: the edition's cards were let go after its build, so they are downloaded again.
  assert.equal(editionReads,2,'each edition was downloaded once');live[1]={...live[1],price:7};clock+=43200000;
  await ask('רוטב');await new Promise(r=>setTimeout(r,20));await ask('רוטב');await new Promise(r=>setTimeout(r,50));
  assert.equal(editionReads,3,'the live rebuild read the edition again');
  assert.equal((await ask('רוטב')).matches.find(m=>String(m.id).endsWith('2')).price,7,'and serves the new price');
  // A caller's own rows are never changed, and the fingerprint reads them once per array, not on every search.
  let reads=0;const mine=live.map(row=>{const copy={...row};delete copy.price;Object.defineProperty(copy,'price',{enumerable:true,get(){reads++;return row.price;}});return copy;});
  const plain=createTenantSearch({loadRows:async()=>mine,now:()=>clock}),askPlain=q=>plain({collection:products,moduleStore:col,request:{query:q,limit:10}});
  await askPlain('עגבניה');const after=reads;for(let i=0;i<5;i++)await askPlain('רוטב');
  assert.equal(reads,after,'repeat searches do not hash the rows again');assert.equal(mine[0].description,'עגבניה אדומה מהשדה');
 }finally{await rm(dir,{recursive:true,force:true});}
});
